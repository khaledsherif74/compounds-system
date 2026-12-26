const prisma = require('../config/prisma');
const ApiError = require('../utils/ApiError');
const auditService = require('./audit.service');
const { requireSite } = require('../utils/scope');
const { isValidRelayHost } = require('../utils/relay');
const { PERMISSIONS } = require('../constants/permissions');
const shellyService = require('./shelly.service');

const NOT_FOUND = 'There is no gate found with that ID.';
const CODE_TAKEN = 'This gate code is already in use';

const findGateOrThrow = async (siteId, id) => {
  const gate = await prisma.gate.findFirst({ where: { id, siteId } });
  if (!gate) throw new ApiError(404, NOT_FOUND);
  return gate;
};

const HIDDEN = ['relayEntryId', 'relayExitId', 'cameraStreamUrl', 'machineId'];
const presentGate = (ctx, gate) => {
  if (ctx.permissions?.includes(PERMISSIONS.GATES_MANAGE)) return gate;
  const out = { ...gate };
  for (const key of HIDDEN) delete out[key];
  return out;
};

const checkMachine = async (siteId, machineId) => {
  if (machineId === undefined || machineId === null) return;
  const machine = await prisma.machine.findFirst({
    where: { id: machineId, siteId },
  });
  if (!machine)
    throw new ApiError(400, 'This machine does not belong to this compound.');
};

const cleanStream = value =>
  value === undefined
    ? undefined
    : typeof value === 'string' && value.trim()
      ? value.trim()
      : null;

const deviceFields = body => {
  const out = relayFields(body);
  const stream = cleanStream(body.cameraStreamUrl);
  if (stream !== undefined) out.cameraStreamUrl = stream;
  if (body.machineId !== undefined) out.machineId = body.machineId;
  return out;
};

const cleanRelay = (value, label) => {
  if (value === undefined) return undefined;
  if (value === null || (typeof value === 'string' && !value.trim()))
    return null;
  const host = typeof value === 'string' ? value.trim() : value;
  if (!isValidRelayHost(host)) {
    throw new ApiError(
      400,
      `${label} must be a host name or IP address (optional :port).`,
    );
  }
  return host;
};

const relayFields = body => {
  const out = {};
  const entry = cleanRelay(body.relayEntryId, 'Entry relay');
  const exit = cleanRelay(body.relayExitId, 'Exit relay');
  if (entry !== undefined) out.relayEntryId = entry;
  if (exit !== undefined) out.relayExitId = exit;
  return out;
};

const audit = (ctx, req, action, gateId) =>
  auditService.log({
    userId: ctx.user.id,
    action,
    entity: 'Gate',
    entityId: gateId,
    details: { role: ctx.role },
    req,
  });

exports.createGate = async (ctx, body, req) => {
  const { gateName, gateCode, direction } = body;
  const siteId = requireSite(ctx);
  const devices = deviceFields(body);
  await checkMachine(siteId, devices.machineId);
  const existing = await prisma.gate.findUnique({ where: { gateCode } });
  if (existing) throw new ApiError(409, CODE_TAKEN);

  const gate = await prisma.gate.create({
    data: { gateName, gateCode, direction, siteId, ...devices },
  });
  await audit(ctx, req, 'GATE_CREATE', gate.id);
  return presentGate(ctx, gate);
};

exports.getGates = async (ctx, { page = 1, limit = 20 } = {}) => {
  const where = { siteId: requireSite(ctx) };
  const skip = (page - 1) * limit;

  const [gates, total] = await Promise.all([
    prisma.gate.findMany({
      where,
      skip,
      take: +limit,
      orderBy: { createdAt: 'desc' },
    }),
    prisma.gate.count({ where }),
  ]);

  const ids = gates.map(g => g.id);
  const [cameras, machines, offRows] = await Promise.all([
    prisma.camera.findMany({
      where: { siteId: where.siteId, gateId: { in: ids } },
    }),
    prisma.machine.findMany({ where: { siteId: where.siteId } }),
    prisma.auditLog.findMany({
      where: { action: 'GATE_TOGGLED', entityId: { in: ids } },
      orderBy: { createdAt: 'desc' },
      include: { user: { select: { firstName: true, lastName: true } } },
    }),
  ]);
  const offInfo = g => {
    if (g.isActive) return null;
    const row = offRows.find(r => r.entityId === g.id);
    return row
      ? {
          reason: row.reason,
          at: row.createdAt,
          by: row.user ? `${row.user.firstName} ${row.user.lastName}` : null,
          role: row.role,
        }
      : null;
  };
  return {
    gates: gates.map(g => ({
      ...presentGate(ctx, g),
      machineName: machines.find(m => m.id === g.machineId)?.name ?? null,
      hasBarrier: Boolean(g.relayEntryId || g.relayExitId),
      cameras: cameras
        .filter(c => c.gateId === g.id)
        .map(c => ({
          id: c.id,
          name: c.name,
          isEnabled: c.isEnabled,
          offReason: c.offReason,
        })),
      offInfo: offInfo(g),
    })),
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  };
};

exports.getGateById = async (ctx, id) =>
  presentGate(ctx, await findGateOrThrow(requireSite(ctx), id));

exports.updateGate = async (ctx, id, updateBody, req) => {
  const siteId = requireSite(ctx);
  const gate = await findGateOrThrow(siteId, id);
  await checkMachine(siteId, updateBody.machineId);

  if (updateBody.gateCode) {
    const existing = await prisma.gate.findUnique({
      where: { gateCode: updateBody.gateCode },
    });
    if (existing && existing.id !== id) throw new ApiError(409, CODE_TAKEN);
  }

  const data = { ...updateBody, ...deviceFields(updateBody) };
  const updated = await prisma.gate.update({ where: { id }, data });
  await audit(ctx, req, 'GATE_UPDATE', gate.id);
  return presentGate(ctx, updated);
};

exports.setGateActive = async (ctx, id, isActive, req) => {
  const gate = await findGateOrThrow(requireSite(ctx), id);
  const updated = await prisma.gate.update({
    where: { id },
    data: { isActive },
  });
  await audit(ctx, req, 'GATE_CHANGE_STATUS', gate.id);
  return presentGate(ctx, updated);
};

const MIN_REASON = 5;

exports.toggleGate = async (ctx, id, { isActive, reason }, req) => {
  const gate = await findGateOrThrow(requireSite(ctx), id);

  const why = typeof reason === 'string' ? reason.trim() : '';
  if (why.length < MIN_REASON) {
    throw new ApiError(
      400,
      `A reason is required (at least ${MIN_REASON} characters).`,
    );
  }
  if (gate.isActive === isActive) {
    throw new ApiError(
      409,
      `The gate is already switched ${isActive ? 'on' : 'off'}.`,
    );
  }

  const updated = await prisma.gate.update({
    where: { id },
    data: { isActive },
  });
  await auditService.log({
    userId: ctx.user.id,
    action: 'GATE_TOGGLED',
    entity: 'Gate',
    entityId: gate.id,
    reason: why,
    details: {
      role: ctx.role,
      isActive,
      previous: gate.isActive,
      reason: why,
      gateName: gate.gateName,
    },
    req,
  });
  return presentGate(ctx, updated);
};

exports.deleteGate = async (ctx, id, req) => {
  const gate = await findGateOrThrow(requireSite(ctx), id);
  await prisma.gate.delete({ where: { id } });
  await audit(ctx, req, 'GATE_DELETE', gate.id);
};

const TEST_TIMEOUT_MS = 5000;

exports.testOpen = async (ctx, { relayHost, direction }, req) => {
  requireSite(ctx);
  const host = cleanRelay(relayHost, 'Barrier relay');
  if (!host) throw new ApiError(400, 'Barrier relay is required.');
  const channel = direction === 'EXIT' ? 1 : 0;
  let result;
  try {
    await Promise.race([
      shellyService.turnOnForFiveSeconds(host, channel),
      new Promise((_, reject) =>
        setTimeout(
          () => reject(new Error('No answer within 5 seconds')),
          TEST_TIMEOUT_MS,
        ).unref(),
      ),
    ]);
    result = { ok: true };
  } catch (err) {
    result = { ok: false, error: err.message || 'Relay error' };
  }
  await auditService.log({
    userId: ctx.user.id,
    action: 'GATE_TEST_OPEN',
    entity: 'Gate',
    details: { relayHost: host, direction, ok: result.ok, error: result.error },
    req,
  });
  return result;
};

exports.toggleCamera = async (ctx, cameraId, { isEnabled, reason }, req) => {
  const siteId = requireSite(ctx);
  const camera = await prisma.camera.findFirst({
    where: { id: cameraId, siteId },
  });
  if (!camera)
    throw new ApiError(404, 'There is no camera found with that ID.');
  const why = typeof reason === 'string' ? reason.trim() : '';
  if (why.length < MIN_REASON) {
    throw new ApiError(
      400,
      `A reason is required (at least ${MIN_REASON} characters).`,
    );
  }
  if (camera.isEnabled === isEnabled) {
    throw new ApiError(
      409,
      `The camera is already switched ${isEnabled ? 'on' : 'off'}.`,
    );
  }
  const updated = await prisma.camera.update({
    where: { id: cameraId },
    data: { isEnabled, offReason: isEnabled ? null : why },
  });
  await auditService.log({
    userId: ctx.user.id,
    action: 'CAMERA_TOGGLED',
    entity: 'Camera',
    entityId: camera.id,
    reason: why,
    details: {
      role: ctx.role,
      isEnabled,
      cameraName: camera.name,
      gateId: camera.gateId,
    },
    req,
  });
  return {
    id: updated.id,
    name: updated.name,
    isEnabled: updated.isEnabled,
    offReason: updated.offReason,
  };
};
