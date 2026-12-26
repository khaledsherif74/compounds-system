const prisma = require('../config/prisma');
const unitService = require('./unit.service');
const ApiError = require('../utils/ApiError');
const { dayInfo } = require('../utils/day');
const { requireSite } = require('../utils/scope');

const settingsService = require('./settings.service');

const DAY_MS = 24 * 60 * 60 * 1000;

exports.createAccessLog = async (ctx, body) => {
  const siteId = requireSite(ctx);
  const {
    vehicleId,
    plateNumber,
    action,
    direction,
    reason,
    confidence,
    imagePath,
    gate,
  } = body;

  if (vehicleId) {
    const vehicle = await prisma.vehicle.findFirst({
      where: { id: vehicleId, siteId },
    });
    if (!vehicle) throw new ApiError(400, 'This vehicle ID does not exist');
  }

  let gateId = null;
  if (gate) {
    const found = await prisma.gate.findFirst({
      where: { gateCode: gate, siteId },
    });
    gateId = found?.id ?? null;
  }

  return prisma.accessLog.create({
    data: {
      siteId,
      vehicleId: vehicleId || null,
      plateNumber,
      action,
      direction,
      reason: reason || null,
      confidence: confidence ?? null,
      imagePath: imagePath || null,
      gateId,
      gateRaw: gate || null,
    },
  });
};

const buildInclude = siteId => ({
  vehicle: {
    include: {
      owner: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          memberships: {
            where: { siteId },
            select: { role: true },
          },
        },
      },
    },
  },
  gate: true,
});

const todayOnly = ctx =>
  ctx.scopes?.accessLogs === 'TODAY' ? dayInfo().start : null;

exports.getAccessLogs = async (ctx, filter, page = 1, limit = 20) => {
  const siteId = requireSite(ctx);
  const where = { ...filter, siteId };
  const since = todayOnly(ctx);
  if (since) {
    const from = where.createdAt?.gte;
    where.createdAt = {
      ...where.createdAt,
      gte: from && from > since ? from : since,
    };
  }
  const skip = (page - 1) * limit;

  const [logs, total] = await Promise.all([
    prisma.accessLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip,
      take: +limit,
      include: buildInclude(siteId),
    }),
    prisma.accessLog.count({ where }),
  ]);

  const codes = await unitService.unitCodesOf(
    siteId,
    logs.map(l => l.vehicle?.owner?.id),
  );
  const passes = await passesOf(logs);
  const shaped = logs.map(l => shape(l, codes, passes));
  return {
    logs: shaped,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  };
};

const passesOf = async logs => {
  const ids = [...new Set(logs.map(l => l.visitorPassId).filter(Boolean))];
  if (!ids.length) return new Map();
  const rows = await prisma.visitorPass.findMany({
    where: { id: { in: ids } },
    include: { unit: true },
  });
  return new Map(rows.map(p => [p.id, p]));
};

const personType = vehicle => {
  if (!vehicle) return 'UNREGISTERED';
  if (vehicle.vehicleType === 'EMPLOYEE') return 'EMPLOYEE';
  return vehicle.owner?.memberships?.[0]?.role === 'TENANT'
    ? 'TENANT'
    : 'OWNER';
};

function shape(log, codes = new Map(), passes = new Map()) {
  const pass = passes.get(log.visitorPassId);
  return {
    id: log.id,
    vehicleId: log.vehicleId,
    plateLetters: log.vehicle?.plateLetters ?? null,
    plateNumbers: log.vehicle?.plateNumbers ?? null,
    personType: pass
      ? 'VISITOR'
      : log.method === 'APP_ID'
        ? 'APP_ID'
        : personType(log.vehicle),
    employeeName: log.vehicle?.employeeName ?? null,
    employeeType: log.vehicle?.employeeType ?? null,
    gateName: log.gate?.gateName ?? null,
    confidence: log.confidence,
    method: log.method ?? 'PLATE',
    needsApproval: log.needsApproval ?? null,
    decision: log.decision ?? null,
    timestamp: log.createdAt,
    plateNumber: log.plateNumber,
    color: log.vehicle?.color ?? null,
    brand: log.vehicle?.brand ?? null,
    owner: pass
      ? pass.visitorName
      : log.personName
        ? log.personName
        : log.vehicle?.owner
          ? `${log.vehicle.owner.firstName} ${log.vehicle.owner.lastName}`
          : null,
    unit: pass
      ? (pass.unit?.code ?? null)
      : (log.unitCode ?? codes.get(log.vehicle?.owner?.id) ?? null),
    gate: log.gate?.gateCode ?? log.gateRaw,
    direction: log.direction,
    reason: log.reason,
    imagePath: log.imagePath,
    action: log.action,
  };
}

exports.getAccessLog = async (ctx, id) => {
  const siteId = requireSite(ctx);
  const since = todayOnly(ctx);
  const log = await prisma.accessLog.findFirst({
    where: { id, siteId, ...(since ? { createdAt: { gte: since } } : {}) },
    include: buildInclude(siteId),
  });
  if (!log)
    throw new ApiError(404, 'There is no gate event found with that ID.');
  const ownerId = log.vehicle?.owner?.id;
  return shape(
    log,
    await unitService.unitCodesOf(siteId, [ownerId]),
    await passesOf([log]),
  );
};

// the owner's cars, plus people who used their App ID for the owner's units
exports.ownerFilter = async (ctx, ownerId) => {
  const siteId = requireSite(ctx);
  const [cars, units] = await Promise.all([
    prisma.vehicle.findMany({ where: { siteId, ownerId }, select: { id: true } }),
    prisma.unit.findMany({ where: { siteId, ownerId }, select: { code: true } }),
  ]);
  return {
    OR: [
      { vehicleId: { in: cars.map(c => c.id) } },
      { unitCode: { in: units.map(u => u.code) } },
    ],
  };
};

exports.getMyAccessLogs = async (ctx, page = 1, limit = 20) => {
  const siteId = requireSite(ctx);
  const vehicles = await prisma.vehicle.findMany({
    where: { ownerId: ctx.user.id, siteId },
    select: { id: true },
  });

  if (vehicles.length === 0) {
    return { logs: [], total: 0, page, limit, totalPages: 0 };
  }

  const { ownerLogDays } = await settingsService.rulesFor(siteId);
  const since = new Date(Date.now() - ownerLogDays * DAY_MS);
  return exports.getAccessLogs(
    ctx,
    { vehicleId: { in: vehicles.map(v => v.id) }, createdAt: { gte: since } },
    +page,
    +limit,
  );
};
