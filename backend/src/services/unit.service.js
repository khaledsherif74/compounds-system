const prisma = require('../config/prisma');
const ApiError = require('../utils/ApiError');
const settingsService = require('./settings.service');
const auditService = require('./audit.service');
const { requireSite } = require('../utils/scope');
const { sanitizeUser } = require('../utils/sanitize');
const { PERMISSIONS: P } = require('../constants/permissions');
const { DEFAULT_MAX_VEHICLES } = require('../constants/roles');
const { LIMITS, limitsOf } = require('../utils/householdLimits');

const NOT_FOUND = 'There is no unit found with that ID.';
const CODE_TAKEN = 'This unit code is already used in this compound.';
const LIVE = ['PENDING', 'ACTIVE'];
const cleanCode = v => String(v ?? '').trim();

const findUnitOrThrow = async (siteId, id) => {
  const unit = await prisma.unit.findFirst({ where: { id, siteId } });
  if (!unit) throw new ApiError(404, NOT_FOUND);
  return unit;
};

const carLimit = async (siteId, member) =>
  member?.maxVehicles ??
  (await settingsService.rulesFor(siteId)).carsPerUnit ??
  DEFAULT_MAX_VEHICLES;

const assertCodeFree = async (siteId, code, excludeId = null) => {
  const existing = await prisma.unit.findFirst({ where: { siteId, code } });
  if (existing && existing.id !== excludeId)
    throw new ApiError(409, CODE_TAKEN);
};

const findOwnerMembership = async (siteId, membershipId) => {
  const m = await prisma.membership.findFirst({
    where: { id: membershipId, siteId, role: 'OWNER' },
    include: { user: true },
  });
  if (!m)
    throw new ApiError(404, 'There is no owner with that ID in this compound.');
  return m;
};

const person = (user, membership) =>
  user
    ? {
        ...sanitizeUser(user),
        membershipId: membership?.id ?? null,
        isActive: Boolean(user.isActive && (membership?.isActive ?? true)),
      }
    : null;

const audit = (ctx, req, action, unit, details) =>
  auditService.log({
    userId: ctx.user.id,
    action,
    entity: 'Unit',
    entityId: unit.id,
    details,
    req,
  });

const unitCodesOf = async (siteId, userIds) => {
  const ids = [...new Set(userIds.filter(Boolean))];
  const codes = new Map();
  if (!siteId || !ids.length) return codes;
  const [owned, rents] = await Promise.all([
    prisma.unit.findMany({ where: { siteId, ownerId: { in: ids } } }),
    prisma.tenancy.findMany({
      where: { siteId, tenantId: { in: ids }, status: 'ACTIVE' },
      include: { unit: true },
    }),
  ]);
  const add = (id, code) => codes.set(id, [...(codes.get(id) ?? []), code]);
  owned.forEach(u => add(u.ownerId, u.code));
  rents.forEach(t => t.unit && add(t.tenantId, t.unit.code));
  return new Map(
    [...codes].map(([id, list]) => [id, [...new Set(list)].sort().join(', ')]),
  );
};
exports.unitCodesOf = unitCodesOf;

const loadSiteData = async siteId => {
  const [units, memberships, tenancies] = await Promise.all([
    prisma.unit.findMany({ where: { siteId } }),
    prisma.membership.findMany({ where: { siteId }, include: { user: true } }),
    prisma.tenancy.findMany({ where: { siteId, status: { in: LIVE } } }),
  ]);
  const memberOf = userId => memberships.find(m => m.userId === userId);
  const tenantOf = unitId => {
    const t = tenancies.find(x => x.unitId === unitId && x.status === 'ACTIVE');
    return t
      ? {
          ...person(memberOf(t.tenantId)?.user, memberOf(t.tenantId)),
          tenancyId: t.id,
        }
      : null;
  };
  return { units, memberships, memberOf, tenantOf };
};

const presentUnit =
  ({ memberOf, tenantOf }) =>
  u => {
    const m = u.ownerId ? memberOf(u.ownerId) : null;
    const owner = m ? person(m.user, m) : null;
    return {
      ...u,
      owner,
      tenant: tenantOf(u.id),
      status: owner ? 'LINKED' : 'EMPTY',
    };
  };

exports.getUnits = async ctx => {
  const siteId = requireSite(ctx);
  const data = await loadSiteData(siteId);
  const list = data.units.map(presentUnit(data));
  const linked = list.filter(u => u.owner).length;
  return {
    units: list,
    counts: {
      units: list.length,
      linked,
      empty: list.length - linked,
      withTenant: list.filter(u => u.tenant).length,
    },
  };
};

exports.getOwners = async ctx => {
  const siteId = requireSite(ctx);
  const data = await loadSiteData(siteId);
  const owners = data.memberships
    .filter(m => m.role === 'OWNER')
    .map(m => {
      const units = data.units.filter(u => u.ownerId === m.userId);
      return {
        ...person(m.user, m),
        units: units.map(u => ({ id: u.id, code: u.code })),
        tenants: units
          .map(u => ({ unitCode: u.code, tenant: data.tenantOf(u.id) }))
          .filter(x => x.tenant),
      };
    });
  return {
    owners,
    counts: {
      owners: owners.length,
      multiUnit: owners.filter(o => o.units.length > 1).length,
      noUnit: owners.filter(o => o.units.length === 0).length,
      invitesNotOpened: null,
    },
  };
};

exports.getOwner = async (ctx, id) => {
  const siteId = requireSite(ctx);
  const data = await loadSiteData(siteId);
  const m = data.memberships.find(x => x.userId === id && x.role === 'OWNER');
  if (!m) throw new ApiError(404, 'There is no owner with that ID in this compound.');
  const units = data.units.filter(u => u.ownerId === id);
  const [cars, payments, requests, guests] = await Promise.all([
    prisma.vehicle.findMany({ where: { siteId, ownerId: id }, orderBy: { createdAt: 'desc' } }),
    prisma.maintenancePayment.findMany({
      where: { siteId, ownerId: id },
      orderBy: { month: 'desc' },
      take: 24,
    }),
    prisma.ownerRequest.findMany({
      where: { siteId, userId: id },
      orderBy: { createdAt: 'desc' },
      take: 50,
    }),
    ctx.permissions.includes(P.VISITORS_VIEW)
      ? prisma.visitorPass.findMany({
          where: { siteId, unitId: { in: units.map(u => u.id) } },
          orderBy: { createdAt: 'desc' },
          take: 50,
          select: {
            id: true, visitorName: true, day: true, unitId: true,
            arrivedAt: true, leftAt: true, createdAt: true,
          },
        })
      : null,
  ]);
  return {
    owner: { ...person(m.user, m), maxVehicles: await carLimit(siteId, m), joinedAt: m.createdAt },
    units: units.map(u => ({ ...u, tenant: data.tenantOf(u.id) })),
    cars,
    payments: payments.map(p => ({ ...p, amount: p.amount == null ? null : Number(p.amount) })),
    requests,
    guests,
  };
};

exports.getUnit = async (ctx, id) => {
  const siteId = requireSite(ctx);
  const unit = await findUnitOrThrow(siteId, id);
  const data = await loadSiteData(siteId);
  const ownerM = unit.ownerId ? data.memberOf(unit.ownerId) : null;
  const tenant = data.tenantOf(unit.id);
  const pending = await prisma.tenancy.findFirst({
    where: { unitId: unit.id, status: 'PENDING' },
  });
  const cars = ownerM
    ? await prisma.vehicle.findMany({
        where: { siteId, ownerId: ownerM.userId },
      })
    : [];
  return {
    ...unit,
    owner: ownerM ? person(ownerM.user, ownerM) : null,
    tenant,
    pendingTenancyId: pending?.id ?? null,
    maxVehicles: ownerM ? await carLimit(siteId, ownerM) : null,
    cars,
  };
};

exports.createUnit = async (ctx, { code, type, ownerMembershipId }, req) => {
  const siteId = requireSite(ctx);
  const unitCode = cleanCode(code);
  const unitType = cleanCode(type);
  if (!unitCode) throw new ApiError(400, 'Unit code is required.');
  if (!unitType) throw new ApiError(400, 'Unit type is required.');
  await assertCodeFree(siteId, unitCode);
  const owner = ownerMembershipId
    ? await findOwnerMembership(siteId, ownerMembershipId)
    : null;

  const listType = await settingsService.noteValue(ctx, 'unitTypes', unitType);
  const unit = await prisma.unit.create({
    data: {
      siteId,
      code: unitCode,
      type: listType,
      ownerId: owner?.userId ?? null,
    },
  });
  await audit(ctx, req, 'UNIT_CREATE', unit, {
    code: unitCode,
    type: unitType,
    ownerUserId: owner?.userId ?? null,
  });
  return unit;
};

exports.updateUnit = async (ctx, id, { code, type }, req) => {
  const siteId = requireSite(ctx);
  const unit = await findUnitOrThrow(siteId, id);
  const data = {};
  if (code !== undefined) {
    data.code = cleanCode(code);
    if (!data.code) throw new ApiError(400, 'Unit code is required.');
    await assertCodeFree(siteId, data.code, id);
  }
  if (type !== undefined)
    data.type =
      (await settingsService.noteValue(ctx, 'unitTypes', cleanCode(type))) ||
      null;
  const updated = await prisma.unit.update({ where: { id }, data });
  await audit(ctx, req, 'UNIT_UPDATE', unit, {
    before: { code: unit.code, type: unit.type },
    changes: data,
  });
  return updated;
};

exports.linkOwner = async (ctx, id, { ownerMembershipId }, req) => {
  const siteId = requireSite(ctx);
  const unit = await findUnitOrThrow(siteId, id);
  const owner = await findOwnerMembership(siteId, ownerMembershipId);
  if (unit.ownerId && unit.ownerId !== owner.userId) {
    throw new ApiError(409, 'This unit already has an owner.');
  }
  await prisma.unit.update({ where: { id }, data: { ownerId: owner.userId } });
  await audit(ctx, req, 'UNIT_LINK_OWNER', unit, { ownerUserId: owner.userId });
  return exports.getUnit(ctx, id);
};

exports.setServices = async (ctx, id, { visitorsPaused, reason }, req) => {
  const siteId = requireSite(ctx);
  const unit = await findUnitOrThrow(siteId, id);
  if (visitorsPaused && (reason ?? '').trim().length < 3) {
    throw new ApiError(
      400,
      'Write why the services are paused (at least 3 characters).',
    );
  }
  if (Boolean(unit.visitorsPaused) === visitorsPaused) {
    throw new ApiError(409, visitorsPaused ? 'Already paused.' : 'Not paused.');
  }
  const updated = await prisma.unit.update({
    where: { id },
    data: visitorsPaused
      ? {
          visitorsPaused: true,
          pauseReason: reason.trim(),
          pausedAt: new Date(),
          pausedById: ctx.user.id,
        }
      : {
          visitorsPaused: false,
          pauseReason: null,
          pausedAt: null,
          pausedById: null,
        },
  });
  await auditService.log({
    userId: ctx.user.id,
    action: visitorsPaused ? 'UNIT_SERVICES_PAUSED' : 'UNIT_SERVICES_RESUMED',
    entity: 'Unit',
    entityId: id,
    reason: visitorsPaused ? reason.trim() : null,
    details: { code: unit.code, services: ['visitors'] },
    req,
  });
  await require('./notification.service').guestsPaused(siteId, updated);
  return updated;
};

exports.setLimits = async (ctx, id, limits, req) => {
  const siteId = requireSite(ctx);
  const unit = await findUnitOrThrow(siteId, id);
  const householdExtra = Object.fromEntries(
    Object.entries(LIMITS).map(([k, n]) => [k, limits[k] - n]),
  );
  const updated = await prisma.unit.update({
    where: { id },
    data: { householdExtra },
  });
  await auditService.log({
    userId: ctx.user.id,
    action: 'UNIT_LIMITS_CHANGED',
    entity: 'Unit',
    entityId: id,
    details: { code: unit.code, before: limitsOf(unit), after: limits },
    req,
  });
  return { limits: limitsOf(updated) };
};

exports.syncOwnerUnit = async (siteId, userId, unitCode) => {
  const code = cleanCode(unitCode);
  if (!code) return;
  const unit =
    (await prisma.unit.findFirst({ where: { siteId, code } })) ??
    (await prisma.unit.create({
      data: { siteId, code, type: null, ownerId: userId },
    }));
  if (!unit.ownerId)
    await prisma.unit.update({
      where: { id: unit.id },
      data: { ownerId: userId },
    });
};
