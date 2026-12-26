const crypto = require('node:crypto');
const prisma = require('../config/prisma');
const ApiError = require('../utils/ApiError');
const auditService = require('./audit.service');
const userService = require('./user.service');
const { hashPassword } = require('../utils/password');
const { sanitizeUser } = require('../utils/sanitize');
const { requireSite } = require('../utils/scope');
const { SITE_ROLES } = require('../constants/roles');
const passwordResetService = require('./passwordReset.service');

const NOT_FOUND = 'There is no tenancy found with that ID.';
const LIVE = ['PENDING', 'ACTIVE'];

const findTenancyOrThrow = async (siteId, id) => {
  const t = await prisma.tenancy.findFirst({ where: { id, siteId } });
  if (!t) throw new ApiError(404, NOT_FOUND);
  return t;
};

const audit = (ctx, req, action, tenancy, details) =>
  auditService.log({
    userId: ctx.user.id,
    action,
    entity: 'Tenancy',
    entityId: tenancy.id,
    details: {
      unitId: tenancy.unitId,
      tenantUserId: tenancy.tenantId,
      ...details,
    },
    reason: details?.reason,
    req,
  });

const setAccess = async (siteId, tenantId, isActive) => {
  if (!isActive) {
    const stillActive = await prisma.tenancy.findFirst({
      where: { siteId, tenantId, status: 'ACTIVE' },
    });
    if (stillActive) return;
  }
  await prisma.membership.updateMany({
    where: { siteId, userId: tenantId, role: SITE_ROLES.TENANT },
    data: { isActive },
  });
};

exports.getTenancies = async ctx => {
  const siteId = requireSite(ctx);
  const [tenancies, units, memberships, vehicles] = await Promise.all([
    prisma.tenancy.findMany({ where: { siteId } }),
    prisma.unit.findMany({ where: { siteId } }),
    prisma.membership.findMany({ where: { siteId }, include: { user: true } }),
    prisma.vehicle.findMany({ where: { siteId } }),
  ]);
  const userById = id => memberships.find(m => m.userId === id)?.user;
  const list = tenancies
    .filter(t => t.status !== 'REJECTED')
    .map(t => {
      const unit = units.find(u => u.id === t.unitId);
      const tenant = userById(t.tenantId);
      const owner = unit?.ownerId ? userById(unit.ownerId) : null;
      return {
        ...t,
        unit: unit ? { id: unit.id, code: unit.code } : null,
        tenant: tenant ? sanitizeUser(tenant) : null,
        owner: owner ? sanitizeUser(owner) : null,
        family: 0,
        cars: vehicles.filter(v => v.ownerId === t.tenantId).length,
      };
    });
  return {
    tenancies: list,
    counts: {
      active: list.filter(t => t.status === 'ACTIVE').length,
      waiting: list.filter(t => t.status === 'PENDING').length,
    },
  };
};

exports.addTenant = async (
  ctx,
  { unitId, firstName, lastName, phone, email },
  req,
) => {
  const siteId = requireSite(ctx);
  const unit = await prisma.unit.findFirst({ where: { id: unitId, siteId } });
  if (!unit) throw new ApiError(404, 'There is no unit found with that ID.');
  const live = await prisma.tenancy.findFirst({
    where: { unitId, status: { in: LIVE } },
  });
  if (live)
    throw new ApiError(
      409,
      'This unit already has a tenant or a tenant waiting approval.',
    );

  let user = await prisma.user.findFirst({ where: { phone } });
  const isNew = !user;
  if (user?.adminLevel)
    throw new ApiError(400, 'This phone belongs to an Elhelb team account.');
  if (user) {
    const otherLive = await prisma.tenancy.findFirst({
      where: { siteId, tenantId: user.id, status: { in: LIVE } },
    });
    if (otherLive)
      throw new ApiError(
        409,
        'This person is already a tenant in this compound.',
      );
    const here = await prisma.membership.findFirst({
      where: { userId: user.id, siteId },
    });
    if (here && here.role !== SITE_ROLES.TENANT) {
      throw new ApiError(
        409,
        'This person already belongs to this compound with another role.',
      );
    }
    if (here)
      await prisma.membership.update({
        where: { id: here.id },
        data: { isActive: true },
      });
    else
      await prisma.membership.create({
        data: {
          userId: user.id,
          siteId,
          role: SITE_ROLES.TENANT,
        },
      });
  } else {
    await userService.checkUniqueFields({ username: phone, phone, email });
    user = await prisma.user.create({
      data: {
        firstName,
        lastName,
        username: phone,
        phone,
        email: email || null,
        password: await hashPassword(crypto.randomBytes(32).toString('hex')),
        memberships: {
          create: { siteId, role: SITE_ROLES.TENANT },
        },
      },
    });
  }

  const now = new Date();
  const tenancy = await prisma.tenancy.create({
    data: {
      siteId,
      unitId,
      tenantId: user.id,
      status: 'ACTIVE',
      confirmedAt: now,
      confirmedById: ctx.user.id,
    },
  });
  await audit(ctx, req, 'TENANT_ADD', tenancy, {
    unitCode: unit.code,
    by: 'management',
  });
  let invited = false;
  try {
    if (isNew)
      invited = (
        await passwordResetService.sendInvite(user.id, req, ctx.user.id)
      ).sent;
  } catch (error) {
    console.error('Tenant invite email failed:', error.message);
  }
  return { ...tenancy, invited };
};

exports.confirm = async (ctx, id, req) => {
  const siteId = requireSite(ctx);
  const t = await findTenancyOrThrow(siteId, id);
  if (t.status !== 'PENDING')
    throw new ApiError(
      409,
      'Only a tenancy waiting approval can be confirmed.',
    );
  const updated = await prisma.tenancy.update({
    where: { id },
    data: {
      status: 'ACTIVE',
      confirmedAt: new Date(),
      confirmedById: ctx.user.id,
    },
  });
  await setAccess(siteId, t.tenantId, true);
  await audit(ctx, req, 'TENANCY_CONFIRM', t, {});
  return updated;
};

exports.reject = async (ctx, id, { reason }, req) => {
  const siteId = requireSite(ctx);
  const t = await findTenancyOrThrow(siteId, id);
  if (t.status !== 'PENDING')
    throw new ApiError(409, 'Only a tenancy waiting approval can be rejected.');
  const updated = await prisma.tenancy.update({
    where: { id },
    data: {
      status: 'REJECTED',
      reason: reason ?? null,
      endedAt: new Date(),
      endedById: ctx.user.id,
    },
  });
  await setAccess(siteId, t.tenantId, false);
  await audit(ctx, req, 'TENANCY_REJECT', t, { reason });
  return updated;
};

exports.end = async (ctx, id, req) => {
  const siteId = requireSite(ctx);
  const t = await findTenancyOrThrow(siteId, id);
  if (t.status !== 'ACTIVE')
    throw new ApiError(409, 'Only an active tenancy can be ended.');
  const updated = await prisma.tenancy.update({
    where: { id },
    data: { status: 'ENDED', endedAt: new Date(), endedById: ctx.user.id },
  });
  await setAccess(siteId, t.tenantId, false);
  await audit(ctx, req, 'TENANCY_END', t, {});
  return updated;
};

exports.reactivate = async (ctx, id, req) => {
  const siteId = requireSite(ctx);
  const t = await findTenancyOrThrow(siteId, id);
  if (t.status !== 'ENDED')
    throw new ApiError(409, 'Only an ended tenancy can be activated again.');
  const live = await prisma.tenancy.findFirst({
    where: { unitId: t.unitId, status: { in: LIVE } },
  });
  if (live)
    throw new ApiError(
      409,
      'This unit already has a tenant or a tenant waiting approval.',
    );
  const updated = await prisma.tenancy.update({
    where: { id },
    data: {
      status: 'ACTIVE',
      confirmedAt: new Date(),
      confirmedById: ctx.user.id,
      endedAt: null,
      endedById: null,
    },
  });
  await setAccess(siteId, t.tenantId, true);
  await audit(ctx, req, 'TENANCY_REACTIVATE', t, {});
  return updated;
};
