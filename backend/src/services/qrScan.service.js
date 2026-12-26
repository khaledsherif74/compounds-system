const prisma = require('../config/prisma');
const ApiError = require('../utils/ApiError');
const { pulseGate } = require('./anpr.service');
const { dayInfo } = require('../utils/day');
const { JOIN_MS } = require('../utils/visitJoin');
const appIdService = require('./appId.service');
const notificationService = require('./notification.service');

const PAUSED = 'Guest passes are paused for this unit.';

exports.scan = async (
  machine,
  { code, gateCode, direction },
  now = new Date(),
) => {
  const gate = await prisma.gate.findFirst({
    where: { siteId: machine.siteId, gateCode },
  });
  if (!gate)
    throw new ApiError(
      400,
      'There is no gate with that code in this compound.',
    );
  const out = direction === 'exit';
  const base = {
    siteId: gate.siteId,
    gateId: gate.id,
    gateRaw: gate.gateCode,
    direction: out ? 'GATE_OUT' : 'GATE_IN',
    method: 'QR',
    decision: null,
  };
  const deny = async (reason, pass = null) => {
    const log = await prisma.accessLog.create({
      data: { ...base, plateNumber: '—', action: 'DENIED', reason },
    });
    return {
      action: 'denied',
      reason,
      logId: log.id,
      visitor: pass?.visitorName ?? null,
    };
  };

  if (appIdService.isAppIdCode(code)) {
    const who = await appIdService.verify(gate.siteId, code, now);
    const person = { personName: who.name, unitCode: who.unit };
    const fail = async reason => {
      const log = await prisma.accessLog.create({
        data: {
          ...base,
          ...person,
          method: 'APP_ID',
          plateNumber: '—',
          action: 'DENIED',
          reason,
        },
      });
      return { action: 'denied', reason, logId: log.id, person: who.name };
    };
    if (!who.ok) return fail(who.reason);
    if (gate.isActive === false) return fail('This gate is switched off.');
    const reason = `App ID · ${who.name} · ${who.unit}`;
    const log = await prisma.accessLog.create({
      data: {
        ...base,
        ...person,
        method: 'APP_ID',
        plateNumber: '—',
        action: out ? 'EXIT' : 'ENTRY',
        reason,
      },
    });
    const result = await pulseGate(gate, out ? 'EXIT' : 'ENTRY');
    if (who.role === 'HOUSEHOLD')
      notificationService.householdMoved(
        gate.siteId,
        who.userId,
        out,
        gate.gateName,
      );
    return {
      action: out ? 'exit_allowed' : 'entry_allowed',
      reason,
      logId: log.id,
      person: who.name,
      unit: who.unit,
      ...result,
    };
  }

  const pass = await prisma.visitorPass.findFirst({
    where: { code, siteId: gate.siteId },
    include: { unit: true },
  });
  if (!pass) return deny('Unknown QR code.');
  if (pass.day !== dayInfo(now).day)
    return deny('This pass is for another day.', pass);
  // a guest who is already inside can always leave
  if (!out && pass.unit?.visitorsPaused) return deny(PAUSED, pass);
  if (gate.isActive === false) return deny('This gate is switched off.', pass);
  if (out && !pass.arrivedAt) return deny('This guest has not come in.', pass);
  if (out && pass.leftAt) return deny('This guest already left.', pass);
  if (!out && pass.arrivedAt)
    return deny('This pass was already used to come in.', pass);

  const reason =
    `Visitor ${pass.visitorName} · ${pass.unit?.code ?? ''}`.trim();
  const plateRead = out
    ? null
    : await prisma.accessLog.findFirst({
        where: {
          siteId: gate.siteId,
          gateId: gate.id,
          method: 'PLATE',
          action: 'DENIED',
          vehicleId: null,
          direction: 'GATE_IN',
          createdAt: { gte: new Date(now - JOIN_MS) },
        },
        orderBy: { createdAt: 'desc' },
      });
  const log = plateRead
    ? await prisma.accessLog.update({
        where: { id: plateRead.id },
        data: {
          action: 'ENTRY',
          method: 'QR_PLATE',
          reason,
          needsApproval: null,
          visitorPassId: pass.id,
        },
      })
    : await prisma.accessLog.create({
        data: {
          ...base,
          plateNumber: '—',
          action: out ? 'EXIT' : 'ENTRY',
          reason,
          visitorPassId: pass.id,
        },
      });
  await prisma.visitorPass.update({
    where: { id: pass.id },
    data: out
      ? { leftAt: now }
      : {
          arrivedAt: now,
          arrivedGateId: gate.id,
          ...(plateRead ? { plateNumber: plateRead.plateNumber } : {}),
        },
  });
  const result = await pulseGate(gate, out ? 'EXIT' : 'ENTRY');
  if (!out) notificationService.guestArrived(gate.siteId, pass, gate.gateName);
  return {
    action: out ? 'exit_allowed' : 'entry_allowed',
    reason,
    logId: log.id,
    visitor: pass.visitorName,
    unit: pass.unit?.code ?? null,
    plate: plateRead?.plateNumber ?? null,
    ...result,
  };
};

exports.PAUSED = PAUSED;
