const prisma = require('../config/prisma');
const fileService = require('./file.service');
const {
  splitPlateText,
  normalizeLetters,
  normalizeNumbers,
} = require('../utils/plate');
const shellyService = require('./shelly.service');
const { shellyEntryId, shellyExitId } = require('../config/env');
const { pickRelay } = require('../utils/relay');
const settingsService = require('./settings.service');
const { findRule, opensFor, REASONS } = require('../utils/gateRules');
const { clockInfo } = require('../utils/day');
const { isOutsideHours } = require('../utils/workHours');
const { attachPlateToQr } = require('../utils/visitJoin');
const alertService = require('./alert.service');
const notificationService = require('./notification.service');

const UNKNOWN_WINDOW_MS = 30 * 60 * 1000;
const UNKNOWN_TIMES = 3;

const kindOf = vehicle =>
  vehicle.vehicleType === 'EMPLOYEE'
    ? 'EMPLOYEE'
    : vehicle.owner?.memberships?.[0]?.role === 'TENANT'
      ? 'TENANT'
      : 'OWNER';

const ruleBlocks = async (siteId, gate, direction, vehicle) => {
  const { rules } = await settingsService.gateRulesFor(siteId);
  const rule = findRule(
    rules,
    gate.id,
    direction === 'EXIT' ? 'OUT' : 'IN',
    clockInfo(),
  );
  if (!rule || opensFor(rule, kindOf(vehicle))) return null;
  return {
    reason: REASONS[rule.otherwise],
    needs: NEEDS[rule.otherwise] ?? null,
  };
};

const NEEDS = {
  GUARD_APPROVAL: 'GUARD',
  GUARD_DECIDES: 'GUARD',
  SUPERVISOR_APPROVAL: 'SUPERVISOR',
};

const pulseGate = async (gate, direction) => {
  try {
    const env = { envEntry: shellyEntryId, envExit: shellyExitId };
    let relay = pickRelay(gate, direction, { ...env, singleSite: false });
    if (!relay) {
      relay = pickRelay(gate, direction, {
        ...env,
        singleSite: await onlyOneSite(),
      });
    }
    if (!relay) throw new Error('No relay is set for this gate.');
    await shellyService.turnOnForFiveSeconds(relay.host, relay.channel);
    return { gateOpened: true, gateError: null };
  } catch (error) {
    console.error('Shelly gate operation failed:', error);
    return { gateOpened: false, gateError: error.message };
  }
};
exports.pulseGate = pulseGate;

exports.holdGate = async (gate, direction, on) => {
  try {
    const env = { envEntry: shellyEntryId, envExit: shellyExitId };
    const relay = pickRelay(gate, direction, {
      ...env,
      singleSite: await onlyOneSite(),
    });
    if (!relay) throw new Error('No relay is set for this gate.');
    await shellyService.setSwitch(relay.host, relay.channel, on);
    return { ok: true, error: null };
  } catch (error) {
    return { ok: false, error: error.message };
  }
};

const onlyOneSite = async () => {
  const sites = await prisma.site.findMany({ take: 2, select: { id: true } });
  return sites.length === 1;
};

exports.detectPlate = async payload => {
  const { letters, numbers } = splitPlateText(payload.plate);

  const plateLettersNormalized = normalizeLetters(letters);
  const plateNumbersNormalized = normalizeNumbers(numbers);

  const direction = payload.direction === 'exit' ? 'EXIT' : 'ENTRY';

  const gateDirection = payload.direction === 'exit' ? 'GATE_OUT' : 'GATE_IN';

  let gate = null;
  if (payload.gate) {
    gate = await prisma.gate.findUnique({ where: { gateCode: payload.gate } });
  }
  let siteId = gate?.siteId ?? null;

  if (!siteId && !gate) {
    const sites = await prisma.site.findMany({
      where: { status: 'ACTIVE' },
      take: 2,
      select: { id: true },
    });
    if (sites.length === 1) siteId = sites[0].id;
  }

  let vehicle = null;
  if (siteId && plateLettersNormalized && plateNumbersNormalized) {
    vehicle = await prisma.vehicle.findFirst({
      where: { siteId, plateLettersNormalized, plateNumbersNormalized },
      include: {
        owner: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            isActive: true,
            memberships: {
              where: { siteId },
              select: { isActive: true, role: true },
            },
          },
        },
      },
    });
  }
  const isRegistered = Boolean(vehicle);
  const ownerOk =
    !vehicle?.owner ||
    (vehicle.owner.isActive &&
      vehicle.owner.memberships?.[0]?.isActive === true);

  const site = gate?.siteId
    ? await prisma.site.findUnique({ where: { id: gate.siteId } })
    : null;
  const siteOff = Boolean(site) && site.status !== 'ACTIVE';
  const gateOff = gate?.isActive === false;

  const carOff = Boolean(
    vehicle && (vehicle.isBlocked || vehicle.isActive === false),
  );
  let isAllowed =
    isRegistered &&
    ownerOk &&
    vehicle.status === 'APPROVED' &&
    !gateOff &&
    !siteOff &&
    !carOff;

  const banned =
    siteId && plateLettersNormalized && plateNumbersNormalized
      ? await prisma.bannedPlate.findFirst({
          where: { siteId, plateLettersNormalized, plateNumbersNormalized },
        })
      : null;
  let reason = null;
  let needsApproval = null;
  if (banned) {
    isAllowed = false;
    reason = 'This plate is banned in this compound.';
  }
  if (isAllowed && gate && siteId) {
    const blocked = await ruleBlocks(siteId, gate, direction, vehicle);
    reason = blocked?.reason ?? null;
    needsApproval = blocked?.needs ?? null;
    isAllowed = !blocked;
  }
  if (!isAllowed && !reason) {
    reason = siteOff
      ? 'This compound is paused.'
      : gateOff
        ? 'This gate is switched off.'
        : vehicle?.isBlocked
          ? 'This car is blocked.'
          : vehicle?.isActive === false
            ? 'This employee is turned off.'
            : 'The license plate number is not registered or the owner is not active.';
  }

  if (!isRegistered && !banned && gate && siteId && !siteOff && !gateOff) {
    const joined = await attachPlateToQr({
      siteId,
      gateId: gate.id,
      direction: gateDirection,
      plate: payload.plate,
    });
    if (joined) {
      return {
        action: direction === 'EXIT' ? 'exit_allowed' : 'entry_allowed',
        reason: joined.reason,
        waiting: false,
        gateOpened: false,
        gateError: null,
        vehicle: null,
        logId: joined.id,
      };
    }
  }

  const log = await prisma.accessLog.create({
    data: {
      siteId,
      vehicleId: vehicle?.id ?? null,
      plateNumber: payload.plate,
      action: isAllowed ? direction : 'DENIED',
      direction: gateDirection,
      reason,
      confidence: payload.confidence ?? null,
      imagePath: payload.imagePath || null,
      gateId: gate?.id ?? null,
      gateRaw: payload.gate || null,
      method: 'PLATE',
      needsApproval,
      decision: null,
    },
  });

  const { gateOpened, gateError } = isAllowed
    ? await pulseGate(gate, direction)
    : { gateOpened: false, gateError: null };

  if (isAllowed)
    notificationService.carMoved(
      siteId,
      vehicle,
      direction === 'EXIT',
      gate?.gateName ?? payload.gate ?? '—',
    );

  const where = gate
    ? `${gate.gateName} · ${gate.gateCode}`
    : payload.gate || '—';
  if (siteId && (banned || vehicle?.isBlocked)) {
    alertService.notify(siteId, 'blockedPlate', {
      key: payload.plate,
      subject: `Blocked plate at ${where}`,
      lines: [
        `Plate: ${payload.plate}`,
        `Gate: ${where}`,
        `Why: ${reason}`,
        `Time: ${log.createdAt.toISOString()}`,
      ],
      data: { type: 'BLOCKED_PLATE', plate: payload.plate, gate: where, logId: log.id },
    });
  } else if (siteId && !isRegistered) {
    prisma.accessLog
      .count({
        where: {
          siteId,
          plateNumber: payload.plate,
          action: 'DENIED',
          createdAt: { gte: new Date(Date.now() - UNKNOWN_WINDOW_MS) },
        },
      })
      .then(times =>
        times >= UNKNOWN_TIMES
          ? alertService.notify(siteId, 'unknownCarDenied', {
              key: payload.plate,
              subject: `Unknown car refused ${times} times at ${where}`,
              lines: [
                `Plate: ${payload.plate}`,
                `Gate: ${where}`,
                `Refused ${times} times in the last 30 minutes.`,
              ],
              data: { type: 'UNKNOWN_CAR', plate: payload.plate, gate: where, times, logId: log.id },
            })
          : null,
      )
      .catch(() => {});
  } else if (
    siteId &&
    isAllowed &&
    vehicle?.vehicleType === 'EMPLOYEE' &&
    isOutsideHours(vehicle.employeeHours, clockInfo())
  ) {
    alertService.notify(siteId, 'employeeOutsideHours', {
      key: vehicle.id,
      subject: `Employee outside work hours at ${where}`,
      lines: [
        `Plate: ${payload.plate}`,
        `Gate: ${where}`,
        `Work hours: ${vehicle.employeeHours}`,
        `Time: ${log.createdAt.toISOString()}`,
      ],
      data: {
        type: 'EMPLOYEE_HOURS',
        name: vehicle.employeeName ?? '',
        plate: payload.plate,
        gate: where,
        logId: log.id,
      },
    });
  }

  if (payload.imageBase64 && siteId) {
    try {
      const b64 = String(payload.imageBase64).replace(/^data:[^,]*,/, '');
      const key = await fileService.saveForSite(
        siteId,
        'gate-event',
        Buffer.from(b64, 'base64'),
      );
      await prisma.accessLog.update({
        where: { id: log.id },
        data: { imagePath: key },
      });
    } catch (error) {
      console.error('Gate photo not saved:', error.message);
    }
  }

  const action = !isAllowed
    ? 'denied'
    : direction === 'EXIT'
      ? 'exit_allowed'
      : 'entry_allowed';

  return {
    action,
    reason,
    waiting: Boolean(needsApproval),
    gateOpened,
    gateError,

    vehicle: isAllowed
      ? {
          id: vehicle.id,
          plateLetters: vehicle.plateLetters,
          plateNumbers: vehicle.plateNumbers,
          ownerName: vehicle.owner
            ? `${vehicle.owner.firstName} ${vehicle.owner.lastName}`
            : null,
        }
      : null,

    logId: log.id,
  };
};
