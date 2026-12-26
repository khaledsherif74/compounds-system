const crypto = require('node:crypto');
const prisma = require('../config/prisma');
const ApiError = require('../utils/ApiError');
const auditService = require('./audit.service');
const { requireSite } = require('../utils/scope');
const { dayInfo } = require('../utils/day');
const { PERMISSIONS } = require('../constants/permissions');

const settingsService = require('./settings.service');
const { present } = require('./household.service');

const passStatus = (pass, now = new Date()) => {
  if (pass.leftAt) return 'LEFT';
  if (pass.arrivedAt) return 'ARRIVED';
  return new Date(pass.validUntil) < now ? 'EXPIRED' : 'NOT_YET';
};

const myUnit = async (ctx, siteId, unitId) => {
  const unit = await prisma.unit.findFirst({ where: { id: unitId, siteId } });
  if (unit && unit.ownerId === ctx.user.id) return unit;
  if (unit) {
    const rent = await prisma.tenancy.findFirst({
      where: { siteId, unitId, tenantId: ctx.user.id, status: 'ACTIVE' },
    });
    if (rent) return unit;
    const member = await prisma.householdMember.findFirst({
      where: { siteId, unitId, userId: ctx.user.id },
    });
    if (member?.canInvite && present(member).hasAccess) return unit;
  }
  throw new ApiError(404, 'There is no unit of yours found with that ID.');
};

exports.createPass = async (
  ctx,
  { unitId, visitorName, visitorPhone, kind },
  req,
) => {
  const siteId = requireSite(ctx);
  // staff (who can see all passes) may register a visitor for any unit, without the owner's daily cap
  const staff = ctx.permissions.includes(PERMISSIONS.VISITORS_VIEW);
  const unit = staff
    ? await prisma.unit.findFirst({ where: { id: unitId, siteId } })
    : await myUnit(ctx, siteId, unitId);
  if (!unit) throw new ApiError(404, 'There is no unit found with that ID.');
  if (!staff && unit.visitorsPaused) {
    throw new ApiError(
      403,
      'Guest passes are paused for this unit. Please contact management.',
    );
  }
  const { day, end } = dayInfo();
  const { visitorsPerOwner: max } = await settingsService.rulesFor(siteId);

  let pass;
  for (let attempt = 0; !pass; attempt += 1) {
    const used = await prisma.visitorPass.count({
      where: { unitId: unit.id, day },
    });
    if (!staff && used >= max) {
      throw new ApiError(
        409,
        `This unit already has ${max} visitor passes today.`,
      );
    }
    try {
      pass = await prisma.visitorPass.create({
        data: {
          siteId,
          unitId: unit.id,
          invitedById: ctx.user.id,
          kind: kind || 'GUEST',
          visitorName,
          visitorPhone: visitorPhone || null,
          code: crypto.randomBytes(16).toString('hex'),
          day,
          slot: used + 1,
          validUntil: end,
        },
      });
    } catch (error) {
      if (error.code !== 'P2002' || attempt >= max + 5) throw error;
    }
  }
  await auditService.log({
    userId: ctx.user.id,
    action: 'VISITOR_PASS_CREATED',
    entity: 'VisitorPass',
    entityId: pass.id,
    details: { unitId: unit.id, kind: pass.kind, visitorName, day },
    req,
  });
  return pass;
};

const shape = (pass, units, users, gates, withCode) => {
  const unit = units.find(u => u.id === pass.unitId);
  const by = users.find(u => u.id === pass.invitedById);
  const out = {
    id: pass.id,
    kind: pass.kind,
    slot: pass.slot,
    visitorName: pass.visitorName,
    invitedBy: by ? `${by.firstName} ${by.lastName}` : null,
    unitCode: unit?.code ?? null,
    day: pass.day,
    validUntil: pass.validUntil,
    arrivedAt: pass.arrivedAt ?? null,
    leftAt: pass.leftAt ?? null,
    gateName: gates.find(g => g.id === pass.arrivedGateId)?.gateName ?? null,
    plateNumber: pass.plateNumber ?? null,
    status: passStatus(pass),
    createdAt: pass.createdAt,
  };
  if (withCode) out.code = pass.code;
  return out;
};

exports.getPasses = async (ctx, { day } = {}) => {
  const siteId = requireSite(ctx);
  const manage = ctx.permissions.includes(PERMISSIONS.VISITORS_VIEW);
  const today = dayInfo().day;
  if (day && day !== today && ctx.scopes?.visitors === 'TODAY') {
    throw new ApiError(403, "You can only see today's visitor passes.");
  }
  const where = { siteId, day: day || today };
  if (!manage) where.invitedById = ctx.user.id;

  const passes = await prisma.visitorPass.findMany({
    where,
    orderBy: { createdAt: 'desc' },
  });
  const ids = key => [...new Set(passes.map(p => p[key]).filter(Boolean))];
  const [units, users, gates] = await Promise.all([
    prisma.unit.findMany({ where: { id: { in: ids('unitId') } } }),
    prisma.user.findMany({
      where: { id: { in: ids('invitedById') } },
      select: { id: true, firstName: true, lastName: true },
    }),
    prisma.gate.findMany({ where: { id: { in: ids('arrivedGateId') } } }),
  ]);
  return {
    day: where.day,
    passes: passes.map(p => shape(p, units, users, gates, !manage)),
  };
};

exports.passStatus = passStatus;
