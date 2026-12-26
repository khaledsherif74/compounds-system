const crypto = require('node:crypto');
const prisma = require('../config/prisma');
const ApiError = require('../utils/ApiError');
const auditService = require('./audit.service');
const alertService = require('./alert.service');
const fileService = require('./file.service');
const { requireSite } = require('../utils/scope');
const { LIMITS, limitsOf } = require('../utils/householdLimits');
const { PERMISSIONS: P } = require('../constants/permissions');
const { hashPassword } = require('../utils/password');
const userService = require('./user.service');
const passwordResetService = require('./passwordReset.service');

const RELATIONS = Object.freeze([
  'WIFE',
  'HUSBAND',
  'SON',
  'DAUGHTER',
  'FATHER',
  'MOTHER',
  'BROTHER',
  'SISTER',
  'OTHER',
]);
const MONTHS = Object.freeze([1, 2, 3, 6, 12]);
const NOT_FOUND = 'There is no household member with that ID.';

const isStaff = ctx => ctx.permissions.includes(P.UNITS_MANAGE);
const addMonths = (date, months) => {
  const d = new Date(date);
  d.setMonth(d.getMonth() + months);
  return d;
};

const present = (m, now = new Date()) => {
  let state = 'ACTIVE';
  if (m.status === 'REJECTED') state = 'REJECTED';
  else if (m.status === 'PENDING') state = 'WAITING';
  else if (m.pausedAt) state = 'PAUSED';
  else if (m.validUntil && new Date(m.validUntil) <= now) state = 'EXPIRED';
  return { ...m, state, hasAccess: state === 'ACTIVE' };
};

const audit = (ctx, req, action, m, extra = {}) =>
  auditService.log({
    userId: ctx.user.id,
    action,
    entity: 'HouseholdMember',
    entityId: m.id,
    details: { unitId: m.unitId, kind: m.kind, name: m.fullName, ...extra },
    req,
  });

const findUnit = async (ctx, siteId, unitId) => {
  const unit = await prisma.unit.findFirst({ where: { id: unitId, siteId } });
  if (!unit || (!isStaff(ctx) && unit.ownerId !== ctx.user.id))
    throw new ApiError(404, 'There is no unit found with that ID.');
  return unit;
};

const tellOwner = async (ctx, m, approved, reason = null) => {
  const unit = await prisma.unit.findUnique({ where: { id: m.unitId } });
  if (!unit?.ownerId) return;
  await require('./notification.service').decided(m.siteId, unit.ownerId, {
    what: 'NEW_PERSON',
    approved,
    reason,
    subject: m.fullName,
  });
};

const findMember = async (ctx, id) => {
  const siteId = requireSite(ctx);
  const m = await prisma.householdMember.findFirst({ where: { id, siteId } });
  if (!m) throw new ApiError(404, NOT_FOUND);
  await findUnit(ctx, siteId, m.unitId);
  return m;
};

const checkCar = async (siteId, unit, kind, vehicleId) => {
  if (!vehicleId) return null;
  if (kind === 'MAID')
    throw new ApiError(
      400,
      'A maid enters on foot; she cannot be linked to a car.',
    );
  const car = await prisma.vehicle.findFirst({
    where: { id: vehicleId, siteId, ownerId: unit.ownerId ?? '-' },
  });
  if (!car) throw new ApiError(400, 'This car is not a car of this unit.');
  return car.id;
};

const checkShape = ({ kind, relation, canInvite }) => {
  if (kind === 'FAMILY' && !RELATIONS.includes(relation))
    throw new ApiError(400, 'Choose the relation.');
  if (kind !== 'FAMILY' && (relation || canInvite)) {
    throw new ApiError(
      400,
      'Relation and "Can invite guests" are for family members only.',
    );
  }
};

const ensureLogin = async (ctx, m, req) => {
  if (m.userId) return { userId: m.userId, invited: false };
  let user = await prisma.user.findUnique({ where: { phone: m.phone } });
  if (user?.adminLevel)
    throw new ApiError(409, 'This phone belongs to an Elhelb team account.');
  const here = user
    ? await prisma.membership.findFirst({
        where: { userId: user.id, siteId: m.siteId },
      })
    : null;
  if (here)
    throw new ApiError(
      409,
      'This phone already has an account in this compound. Use another phone.',
    );
  const isNew = !user;
  if (user) {
    await prisma.membership.create({
      data: { userId: user.id, siteId: m.siteId, role: 'HOUSEHOLD' },
    });
  } else {
    const [firstName, ...rest] = m.fullName.trim().split(/\s+/);
    const emailFree =
      m.email && !(await prisma.user.findUnique({ where: { email: m.email } }));
    await userService.checkUniqueFields({ username: m.phone, phone: m.phone });
    user = await prisma.user.create({
      data: {
        firstName,
        lastName: rest.join(' ') || '-',
        username: m.phone,
        phone: m.phone,
        email: emailFree ? m.email : null,
        password: await hashPassword(crypto.randomBytes(32).toString('hex')),
        memberships: { create: { siteId: m.siteId, role: 'HOUSEHOLD' } },
      },
    });
  }
  let invited = false;
  try {
    if (isNew)
      invited = (
        await passwordResetService.sendInvite(user.id, req, ctx.user.id)
      ).sent;
  } catch (error) {
    console.error('Household invite email failed:', error.message);
  }
  return { userId: user.id, invited };
};

const dropLogin = async m => {
  if (!m.userId) return;
  await prisma.membership.deleteMany({
    where: { userId: m.userId, siteId: m.siteId, role: 'HOUSEHOLD' },
  });
};

exports.listForOwner = async ctx => {
  const siteId = requireSite(ctx);
  const units = (
    await prisma.unit.findMany({
      where: { siteId, ownerId: ctx.user.id },
      select: { id: true, code: true, householdExtra: true },
    })
  ).map(({ householdExtra, ...u }) => ({
    ...u,
    limits: limitsOf({ householdExtra }),
  }));
  const members = await prisma.householdMember.findMany({
    where: { siteId, unitId: { in: units.map(u => u.id) } },
    orderBy: { createdAt: 'asc' },
    include: {
      vehicle: { select: { id: true, plateLetters: true, plateNumbers: true } },
    },
  });
  return { units, limits: LIMITS, members: members.map(m => present(m)) };
};

exports.listForUnit = async (ctx, unitId) => {
  const siteId = requireSite(ctx);
  const unit = await prisma.unit.findFirst({ where: { id: unitId, siteId } });
  if (!unit) throw new ApiError(404, 'There is no unit found with that ID.');
  const members = await prisma.householdMember.findMany({
    where: { siteId, unitId },
    orderBy: { createdAt: 'asc' },
    include: {
      vehicle: { select: { id: true, plateLetters: true, plateNumbers: true } },
    },
  });
  return { limits: limitsOf(unit), members: members.map(m => present(m)) };
};

exports.add = async (ctx, body, req) => {
  const siteId = requireSite(ctx);
  const staff = isStaff(ctx);
  const unit = await findUnit(ctx, siteId, body.unitId);
  checkShape(body);
  const used = await prisma.householdMember.count({
    where: { unitId: unit.id, kind: body.kind, status: { not: 'REJECTED' } },
  });
  const max = limitsOf(unit)[body.kind];
  if (used >= max) {
    throw new ApiError(
      400,
      `This unit already has ${max} of ${max} (${body.kind.toLowerCase()}). Need more? Request from admin.`,
    );
  }
  fileService.assertSiteFile(siteId, body.idFront);
  fileService.assertSiteFile(siteId, body.idBack);
  const timed = body.kind !== 'FAMILY';
  if (staff && timed && !MONTHS.includes(body.months))
    throw new ApiError(400, 'Choose how many months the approval is valid.');
  const now = new Date();
  let member = await prisma.householdMember.create({
    data: {
      siteId,
      unitId: unit.id,
      kind: body.kind,
      fullName: body.fullName,
      relation: body.kind === 'FAMILY' ? body.relation : null,
      phone: body.phone,
      email: body.email || null,
      isChild: Boolean(body.isChild),
      idFront: body.idFront,
      idBack: body.idBack || null,
      canInvite: body.kind === 'FAMILY' && Boolean(body.canInvite),
      vehicleId: await checkCar(siteId, unit, body.kind, body.vehicleId),
      addedById: ctx.user.id,
      ...(staff
        ? {
            status: 'ACTIVE',
            approvedById: ctx.user.id,
            approvedAt: now,
            validUntil: timed ? addMonths(now, body.months) : null,
          }
        : { status: 'PENDING' }),
    },
  });
  let invited = false;
  if (staff) {
    try {
      const login = await ensureLogin(ctx, member, req);
      invited = login.invited;
      member = await prisma.householdMember.update({
        where: { id: member.id },
        data: { userId: login.userId },
      });
    } catch (error) {
      await prisma.householdMember.delete({ where: { id: member.id } });
      throw error;
    }
  }
  await audit(ctx, req, 'HOUSEHOLD_ADD', member, {
    by: staff ? 'management' : 'owner',
  });
  if (!staff) {
    alertService.notify(siteId, 'approvalRequest', {
      key: member.id,
      subject: `New ${body.kind.toLowerCase()} waiting for an ID check: ${member.fullName} (${unit.code})`,
      lines: [
        `Unit: ${unit.code}`,
        `Added by: ${ctx.user.firstName} ${ctx.user.lastName}`,
        'Open the unit page in the panel to check the ID and approve it.',
      ],
      data: {
        type: 'NEW_PERSON',
        who: body.kind,
        name: member.fullName,
        unit: unit.code,
        unitId: unit.id,
      },
    });
  }
  return { ...present(member), invited };
};

exports.update = async (ctx, id, changes, req) => {
  const m = await findMember(ctx, id);
  const next = { ...m, ...changes };
  checkShape(next);
  if (m.userId && changes.phone && changes.phone !== m.phone) {
    throw new ApiError(
      400,
      'This person already has a login with this phone. Remove and add them again to change it.',
    );
  }
  const unit = await prisma.unit.findUnique({ where: { id: m.unitId } });
  const data = { ...changes };
  if ('vehicleId' in changes)
    data.vehicleId = await checkCar(m.siteId, unit, m.kind, changes.vehicleId);
  if ('email' in changes) data.email = changes.email || null;
  const updated = await prisma.householdMember.update({ where: { id }, data });
  await audit(ctx, req, 'HOUSEHOLD_UPDATE', m, {
    fields: Object.keys(changes),
  });
  return present(updated);
};

exports.setPaused = async (ctx, id, paused, req) => {
  const m = await findMember(ctx, id);
  if (Boolean(m.pausedAt) === paused)
    throw new ApiError(409, paused ? 'Already paused.' : 'Not paused.');
  const updated = await prisma.householdMember.update({
    where: { id },
    data: paused
      ? { pausedAt: new Date(), pausedById: ctx.user.id }
      : { pausedAt: null, pausedById: null },
  });
  await audit(ctx, req, paused ? 'HOUSEHOLD_PAUSE' : 'HOUSEHOLD_RESUME', m);
  return present(updated);
};

exports.remove = async (ctx, id, req) => {
  const m = await findMember(ctx, id);
  await dropLogin(m);
  await prisma.householdMember.delete({ where: { id } });
  await audit(ctx, req, 'HOUSEHOLD_REMOVE', m);
};

exports.approve = async (ctx, id, { months }, req, now = new Date()) => {
  const m = await findMember(ctx, id);
  const timed = m.kind !== 'FAMILY';
  if (timed && !MONTHS.includes(months))
    throw new ApiError(400, 'Choose how many months the approval is valid.');
  if (!timed && months)
    throw new ApiError(400, 'Family members do not need a period.');
  if (m.status === 'REJECTED')
    throw new ApiError(
      409,
      'This person was rejected. The owner must add them again.',
    );
  if (m.status === 'ACTIVE' && !timed && m.userId)
    throw new ApiError(409, 'Already approved.');
  const login = await ensureLogin(ctx, m, req);
  const updated = await prisma.householdMember.update({
    where: { id },
    data: {
      status: 'ACTIVE',
      userId: login.userId,
      approvedById: ctx.user.id,
      approvedAt: now,
      validUntil: timed ? addMonths(now, months) : null,
    },
  });
  await audit(
    ctx,
    req,
    m.status === 'ACTIVE' ? 'HOUSEHOLD_RENEW' : 'HOUSEHOLD_APPROVE',
    m,
    timed ? { months } : {},
  );
  if (m.status === 'PENDING') await tellOwner(ctx, m, true);
  return { ...present(updated, now), invited: login.invited };
};

exports.reject = async (ctx, id, { reason }, req) => {
  const m = await findMember(ctx, id);
  if (m.status !== 'PENDING')
    throw new ApiError(
      409,
      'Only a person waiting for the ID check can be rejected.',
    );
  const updated = await prisma.householdMember.update({
    where: { id },
    data: {
      status: 'REJECTED',
      rejectReason: reason,
      approvedById: ctx.user.id,
      approvedAt: new Date(),
    },
  });
  await audit(ctx, req, 'HOUSEHOLD_REJECT', m, { reason });
  await tellOwner(ctx, m, false, reason);
  return present(updated);
};

exports.present = present;
exports.LIMITS = LIMITS;
exports.RELATIONS = RELATIONS;
exports.MONTHS = MONTHS;
