const prisma = require('../config/prisma');
const config = require('../config/env');
const ApiError = require('../utils/ApiError');
const auditService = require('./audit.service');
const siteService = require('./site.service');
const { hashKey, newKey, presentMachine } = require('./device.service');

const NOT_FOUND = 'There is no machine found with that ID.';

const findMachineOrThrow = async (ctx, id) => {
  const machine = await prisma.machine.findFirst({ where: { id } });
  if (!machine) throw new ApiError(404, NOT_FOUND);
  await siteService.getSiteById(ctx, machine.siteId).catch(() => {
    throw new ApiError(404, NOT_FOUND);
  });
  return machine;
};

const audit = (ctx, req, action, machine, details) =>
  auditService.log({
    userId: ctx.user.id,
    action,
    entity: 'Machine',
    entityId: machine.id,
    siteId: machine.siteId,
    details,
    req,
  });

exports.listMachines = async (
  ctx,
  { now = new Date(), offlineMinutes = config.deviceOfflineMinutes ?? 5 } = {},
) => {
  const sites = await siteService.visibleSites(ctx);
  const siteIds = sites.map(s => s.id);
  const where = { siteId: { in: siteIds } };
  const [machines, gates, openErrors] = await Promise.all([
    prisma.machine.findMany({ where }),
    prisma.gate.findMany({ where }),
    prisma.systemError.findMany({ where: { ...where, resolvedAt: null } }),
  ]);
  return machines.map(m => {
    const online =
      Boolean(m.lastSeenAt) &&
      now - new Date(m.lastSeenAt) <= offlineMinutes * 60_000;
    const errors = openErrors.filter(e => e.machineId === m.id).length;
    return {
      ...presentMachine(m),
      siteName: sites.find(s => s.id === m.siteId)?.name ?? null,
      gates: gates
        .filter(g => g.machineId === m.id)
        .map(g => `${g.gateName} · ${g.gateCode}`),
      status: online ? 'ONLINE' : 'OFFLINE',
      openErrors: errors,
      needsAttention: !online || errors > 0,
    };
  });
};

exports.updateMachine = async (
  ctx,
  id,
  { name, deviceType, isActive, remoteAddress },
  req,
) => {
  const machine = await findMachineOrThrow(ctx, id);
  const data = {};
  if (name !== undefined) data.name = String(name).trim();
  if (deviceType !== undefined)
    data.deviceType = deviceType ? String(deviceType).trim() : null;
  if (isActive !== undefined) data.isActive = Boolean(isActive);
  if (remoteAddress !== undefined) data.remoteAddress = remoteAddress ? String(remoteAddress).trim() : null;
  const updated = await prisma.machine.update({ where: { id }, data });
  await audit(ctx, req, 'MACHINE_UPDATE', machine, {
    before: {
      name: machine.name,
      deviceType: machine.deviceType,
      isActive: machine.isActive,
      remoteAddress: machine.remoteAddress ?? null,
    },
    changes: data,
  });
  return presentMachine(updated);
};

exports.newKey = async (ctx, id, req) => {
  const machine = await findMachineOrThrow(ctx, id);
  const key = newKey();
  await prisma.machine.update({
    where: { id },
    data: { keyHash: hashKey(key) },
  });
  await audit(ctx, req, 'MACHINE_NEW_KEY', machine, { name: machine.name });
  return { key };
};
