const crypto = require('node:crypto');
const prisma = require('../config/prisma');
const auditService = require('./audit.service');
const siteService = require('./site.service');

const hashKey = key =>
  crypto.createHash('sha256').update(String(key)).digest('hex');
const newKey = () => `cgm_${crypto.randomBytes(32).toString('base64url')}`;

const presentMachine = machine => {
  const out = { ...machine };
  delete out.keyHash;
  return out;
};

const gateIdFor = async (siteId, gateCode) => {
  if (!gateCode) return null;
  const gate = await prisma.gate.findFirst({ where: { siteId, gateCode } });
  return gate?.id ?? null;
};

exports.hashKey = hashKey;
exports.newKey = newKey;
exports.presentMachine = presentMachine;

exports.createMachine = async (ctx, siteId, { name, deviceType }, req) => {
  const site = await siteService.getSiteById(ctx, siteId);
  const key = newKey();
  const machine = await prisma.machine.create({
    data: {
      siteId: site.id,
      name: String(name).trim(),
      deviceType: deviceType ? String(deviceType).trim() : null,
      keyHash: hashKey(key),
    },
  });
  await auditService.log({
    userId: ctx.user.id,
    action: 'MACHINE_CREATE',
    entity: 'Machine',
    entityId: machine.id,
    siteId: site.id,
    details: { name: machine.name, deviceType: machine.deviceType },
    req,
  });
  return { machine: presentMachine(machine), key };
};

exports.heartbeat = async (machine, body, now = new Date()) => {
  await prisma.machine.update({
    where: { id: machine.id },
    data: {
      lastSeenAt: now,
      version: body.version ?? null,
      cpuTemp: body.cpuTemp ?? null,
      ramPct: body.ramPct ?? null,
      diskFreePct: body.diskFreePct ?? null,
      uptimeSeconds: body.uptimeSeconds ?? null,
    },
  });
  for (const cam of body.cameras ?? []) {
    const data = {
      name: cam.name,
      gateId: await gateIdFor(machine.siteId, cam.gateCode),
      streaming: Boolean(cam.streaming),
      fps: cam.fps ?? null,
      lastPlateAt: cam.lastPlateAt ? new Date(cam.lastPlateAt) : null,
      avgReadMs: cam.avgReadMs ?? null,
      lowConfidencePct: cam.lowConfidencePct ?? null,
      reportedAt: now,
    };
    const existing = await prisma.camera.findFirst({
      where: { machineId: machine.id, key: cam.key },
    });
    if (existing) {
      await prisma.camera.update({ where: { id: existing.id }, data });
    } else {
      await prisma.camera.create({
        data: {
          ...data,
          key: cam.key,
          machineId: machine.id,
          siteId: machine.siteId,
        },
      });
    }
  }
  const off = await prisma.camera.findMany({
    where: { machineId: machine.id, isEnabled: false },
  });
  const commands = await require('./remote.service').takeCommands(machine, now);
  return { disabledCameras: off.map(c => c.key), commands };
};

exports.reportError = async (
  machine,
  { level, kind, message, gateCode },
  now = new Date(),
) => {
  const gateId = await gateIdFor(machine.siteId, gateCode);
  const open = await prisma.systemError.findFirst({
    where: {
      siteId: machine.siteId,
      machineId: machine.id,
      kind,
      gateId,
      resolvedAt: null,
    },
  });
  if (open) {
    return prisma.systemError.update({
      where: { id: open.id },
      data: { count: open.count + 1, lastSeenAt: now, message, level },
    });
  }
  return prisma.systemError.create({
    data: {
      siteId: machine.siteId,
      machineId: machine.id,
      gateId,
      level,
      kind,
      message,
      count: 1,
      firstSeenAt: now,
      lastSeenAt: now,
      resolvedAt: null,
    },
  });
};
