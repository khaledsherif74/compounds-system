const prisma = require('../config/prisma');
const ApiError = require('../utils/ApiError');
const auditService = require('./audit.service');
const accessLogService = require('./accessLog.service');
const unitService = require('./unit.service');
const { pulseGate, holdGate } = require('./anpr.service');
const alertService = require('./alert.service');
const notificationService = require('./notification.service');
const { requireSite } = require('../utils/scope');
const { STAFF_RANK } = require('../constants/roleRights');
const {
  splitPlateText,
  normalizeLetters,
  normalizeNumbers,
} = require('../utils/plate');

const WAIT_MS = 2 * 60 * 1000;
const SUPERVISOR_RANK = STAFF_RANK.SUPERVISOR;

const nameOf = ctx =>
  ctx.user ? `${ctx.user.firstName} ${ctx.user.lastName}`.trim() : 'staff';
const audit = (ctx, req, action, entityId, details) =>
  auditService.log({
    userId: ctx.user?.id,
    action,
    entity: 'AccessLog',
    entityId,
    details,
    req,
  });
const toAction = direction => (direction === 'GATE_OUT' ? 'EXIT' : 'ENTRY');

exports.waiting = async (ctx, now = new Date()) => {
  const { logs } = await accessLogService.getAccessLogs(
    ctx,
    {
      needsApproval: { not: null },
      decision: null,
      createdAt: { gte: new Date(now - WAIT_MS) },
    },
    1,
    50,
  );
  return logs;
};

const canDecide = (ctx, needs) =>
  needs !== 'SUPERVISOR' ||
  ctx.isSystemAdmin ||
  (STAFF_RANK[ctx.role] ?? 99) <= SUPERVISOR_RANK;

exports.decide = async (
  ctx,
  id,
  { approve, reason },
  req,
  now = new Date(),
) => {
  const siteId = requireSite(ctx);
  const log = await prisma.accessLog.findFirst({ where: { id, siteId } });
  if (!log || !log.needsApproval)
    throw new ApiError(404, 'There is no waiting car with that ID.');
  if (log.decision)
    throw new ApiError(409, 'Somebody already decided this one.');
  if (now - new Date(log.createdAt) > WAIT_MS) {
    throw new ApiError(
      409,
      'Too late: the car waited more than 2 minutes. Open the gate by hand if it is still there.',
    );
  }
  if (!canDecide(ctx, log.needsApproval)) {
    throw new ApiError(
      403,
      'Only a Security Supervisor or above can approve this car.',
    );
  }
  const gate = log.gateId
    ? await prisma.gate.findFirst({ where: { id: log.gateId, siteId } })
    : null;
  const direction = toAction(log.direction);
  const result =
    approve && gate
      ? await pulseGate(gate, direction)
      : { gateOpened: false, gateError: null };
  await prisma.accessLog.update({
    where: { id },
    data: {
      decision: approve ? 'APPROVED' : 'DENIED',
      decidedById: ctx.user.id,
      decidedAt: now,
      ...(approve
        ? { action: direction, reason: `Approved by ${nameOf(ctx)}` }
        : { reason: reason?.trim() || `Denied by ${nameOf(ctx)}` }),
    },
  });
  if (approve && log.vehicleId) {
    const car = await prisma.vehicle.findFirst({
      where: { id: log.vehicleId, siteId },
    });
    notificationService.carMoved(
      siteId,
      car,
      direction === 'EXIT',
      gate?.gateName ?? log.gateRaw ?? '—',
    );
  }
  await audit(ctx, req, approve ? 'GATE_CAR_APPROVED' : 'GATE_CAR_DENIED', id, {
    plate: log.plateNumber,
    gateId: log.gateId,
    ...(reason ? { reason } : {}),
  });
  return result;
};

exports.openByHand = async (ctx, { gateId, direction, reason, plate }, req) => {
  const siteId = requireSite(ctx);
  const gate = await prisma.gate.findFirst({ where: { id: gateId, siteId } });
  if (!gate) throw new ApiError(404, 'There is no gate found with that ID.');
  if (gate.isActive === false)
    throw new ApiError(409, 'This gate is switched off.');
  const action = direction === 'OUT' ? 'EXIT' : 'ENTRY';
  const result = await pulseGate(gate, action);
  const log = await prisma.accessLog.create({
    data: {
      siteId,
      gateId: gate.id,
      gateRaw: gate.gateCode,
      plateNumber: plate?.trim() || '—',
      action,
      direction: direction === 'OUT' ? 'GATE_OUT' : 'GATE_IN',
      method: 'MANUAL',
      reason: `Opened by hand: ${reason.trim()}`,
      decision: null,
      decidedById: ctx.user.id,
      decidedAt: new Date(),
    },
  });
  await auditService.log({
    userId: ctx.user.id,
    action: 'GATE_OPENED_BY_HAND',
    entity: 'Gate',
    entityId: gate.id,
    reason: reason.trim(),
    details: {
      direction,
      plate: plate?.trim() || null,
      logId: log.id,
      ...result,
    },
    req,
  });
  return { logId: log.id, ...result };
};

exports.emergency = async (ctx, { open, reason }, req) => {
  const siteId = requireSite(ctx);
  const gates = await prisma.gate.findMany({
    where: { siteId, isActive: true },
  });
  const results = [];
  for (const gate of gates) {
    const dirs =
      Array.isArray(gate.direction) && gate.direction.length
        ? gate.direction
        : ['In', 'Out'];
    for (const d of dirs) {
      const action = d === 'Out' ? 'EXIT' : 'ENTRY';
      const r = await holdGate(gate, action, open);
      results.push({ gate: gate.gateName, direction: d, ...r });
      if (open) {
        await prisma.accessLog.create({
          data: {
            siteId,
            gateId: gate.id,
            gateRaw: gate.gateCode,
            plateNumber: '—',
            action,
            direction: action === 'EXIT' ? 'GATE_OUT' : 'GATE_IN',
            method: 'MANUAL',
            reason: `Emergency: ${reason.trim()}`,
            decision: null,
            decidedById: ctx.user.id,
            decidedAt: new Date(),
          },
        });
      }
    }
  }
  await auditService.log({
    userId: ctx.user.id,
    action: open ? 'GATES_EMERGENCY_OPEN' : 'GATES_EMERGENCY_CLOSE',
    entity: 'Site',
    entityId: siteId,
    reason: reason.trim(),
    details: { results },
    req,
  });
  alertService.notify(siteId, 'gateOffline', {
    key: `emergency-${open}`,
    subject: open
      ? 'EMERGENCY: all gates were opened'
      : 'Emergency over: all gates closed',
    lines: [
      `By: ${ctx.user.firstName} ${ctx.user.lastName}`,
      `Reason: ${reason.trim()}`,
      ...results.map(r => `${r.gate} ${r.direction}: ${r.ok ? 'OK' : r.error}`),
    ],
    data: {
      type: open ? 'EMERGENCY_OPEN' : 'EMERGENCY_CLOSED',
      by: `${ctx.user.firstName} ${ctx.user.lastName}`,
      reason: reason.trim(),
    },
  });
  return {
    opened: open,
    done: results.filter(r => r.ok).length,
    total: results.length,
    results,
  };
};

const plateKey = text => {
  const { letters, numbers } = splitPlateText(text);
  return {
    letters: normalizeLetters(letters),
    numbers: normalizeNumbers(numbers),
  };
};
const matchesPlate = (q, letters, numbers) =>
  (!q.numbers || numbers.includes(q.numbers)) &&
  (!q.letters || letters.includes(q.letters));

exports.searchPlate = async (ctx, text) => {
  const siteId = requireSite(ctx);
  const q = plateKey(text);
  if (!q.letters && !q.numbers)
    throw new ApiError(400, 'Type at least one plate letter or number.');
  const [cars, banned] = await Promise.all([
    prisma.vehicle.findMany({
      where: { siteId },
      include: {
        owner: { select: { id: true, firstName: true, lastName: true } },
      },
    }),
    prisma.bannedPlate.findMany({ where: { siteId } }),
  ]);
  const found = cars
    .filter(v =>
      matchesPlate(q, v.plateLettersNormalized, v.plateNumbersNormalized),
    )
    .slice(0, 20);
  const codes = await unitService.unitCodesOf(
    siteId,
    found.map(v => v.ownerId),
  );
  const events = found.length
    ? (
        await accessLogService.getAccessLogs(
          ctx,
          { vehicleId: { in: found.map(v => v.id) } },
          1,
          10,
        )
      ).logs
    : [];
  return {
    cars: found.map(v => ({
      id: v.id,
      plateLetters: v.plateLetters,
      plateNumbers: v.plateNumbers,
      brand: v.brand,
      color: v.color,
      vehicleType: v.vehicleType,
      status: v.status,
      isBlocked: v.isBlocked,
      owner: v.owner
        ? `${v.owner.firstName} ${v.owner.lastName}`.trim()
        : v.employeeName,
      unitCode: codes.get(v.ownerId) ?? null,
    })),
    banned: banned.filter(b =>
      matchesPlate(q, b.plateLettersNormalized, b.plateNumbersNormalized),
    ),
    events,
  };
};

exports.listBanned = async ctx =>
  prisma.bannedPlate.findMany({
    where: { siteId: requireSite(ctx) },
    orderBy: { createdAt: 'desc' },
  });

exports.ban = async (ctx, { plateLetters, plateNumbers, reason }, req) => {
  const siteId = requireSite(ctx);
  const letters = normalizeLetters(plateLetters);
  const numbers = normalizeNumbers(plateNumbers);
  if (!letters || !numbers)
    throw new ApiError(400, 'Type the plate letters and numbers.');
  const exists = await prisma.bannedPlate.findFirst({
    where: {
      siteId,
      plateLettersNormalized: letters,
      plateNumbersNormalized: numbers,
    },
  });
  if (exists) throw new ApiError(409, 'This plate is already banned.');
  const row = await prisma.bannedPlate.create({
    data: {
      siteId,
      plateLetters: plateLetters.trim(),
      plateNumbers: plateNumbers.trim(),
      plateLettersNormalized: letters,
      plateNumbersNormalized: numbers,
      reason: reason.trim(),
      createdById: ctx.user.id,
    },
  });
  await auditService.log({
    userId: ctx.user.id,
    action: 'PLATE_BANNED',
    entity: 'BannedPlate',
    entityId: row.id,
    reason: reason.trim(),
    details: { plate: `${row.plateLetters} ${row.plateNumbers}` },
    req,
  });
  return row;
};

exports.unban = async (ctx, id, req) => {
  const siteId = requireSite(ctx);
  const row = await prisma.bannedPlate.findFirst({ where: { id, siteId } });
  if (!row) throw new ApiError(404, 'There is no banned plate with that ID.');
  await prisma.bannedPlate.delete({ where: { id } });
  await auditService.log({
    userId: ctx.user.id,
    action: 'PLATE_UNBANNED',
    entity: 'BannedPlate',
    entityId: id,
    details: { plate: `${row.plateLetters} ${row.plateNumbers}` },
    req,
  });
};

exports.WAIT_MS = WAIT_MS;
