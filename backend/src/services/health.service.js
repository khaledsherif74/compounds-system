const process = require('node:process');
const prisma = require('../config/prisma');
const config = require('../config/env');
const siteService = require('./site.service');
const backupService = require('./backup.service');
const { presentMachine } = require('./device.service');
const { version: apiVersion } = require('../../package.json');

const DAY_MS = 24 * 60 * 60 * 1000;
const NOT_CHANGES = ['LOGIN', 'LOGOUT', 'LOGIN_FAILED'];

const isOnline = (seenAt, now, offlineMinutes) =>
  Boolean(seenAt) && now - new Date(seenAt) <= offlineMinutes * 60_000;

const startOfDay = now => {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  return d;
};

const byNewest = field => (a, b) => new Date(b[field]) - new Date(a[field]);

exports.getSiteHealth = async (
  ctx,
  siteId,
  { now = new Date(), offlineMinutes = config.deviceOfflineMinutes ?? 5 } = {},
) => {
  const site = await siteService.getSiteById(ctx, siteId);
  const dayAgo = new Date(now - DAY_MS);
  const where = { siteId: site.id };

  const [
    gates,
    machines,
    cameras,
    errors,
    platesToday,
    failedLogins24h,
    changes,
    lastAudit,
    lastLog,
  ] = await Promise.all([
    prisma.gate.findMany({ where }),
    prisma.machine.findMany({ where }),
    prisma.camera.findMany({ where }),
    prisma.systemError.findMany({
      where: { ...where, lastSeenAt: { gte: dayAgo } },
    }),
    prisma.accessLog.count({
      where: { ...where, createdAt: { gte: startOfDay(now) } },
    }),
    prisma.auditLog.count({
      where: { ...where, action: 'LOGIN_FAILED', createdAt: { gte: dayAgo } },
    }),
    prisma.auditLog.findMany({
      where: { ...where, action: { notIn: NOT_CHANGES } },
      orderBy: { createdAt: 'desc' },
      take: 5,
      include: {
        user: { select: { firstName: true, lastName: true, username: true } },
      },
    }),
    prisma.auditLog.findFirst({ where, orderBy: { createdAt: 'desc' } }),
    prisma.accessLog.findFirst({ where, orderBy: { createdAt: 'desc' } }),
  ]);

  const gateName = id => gates.find(g => g.id === id)?.gateName ?? null;
  const machineList = machines.map(m => ({
    ...presentMachine(m),
    status: isOnline(m.lastSeenAt, now, offlineMinutes) ? 'ONLINE' : 'OFFLINE',
  }));
  const machineOnline = id =>
    machineList.find(m => m.id === id)?.status === 'ONLINE';
  const cameraList = cameras.map(c => ({
    ...c,
    gateName: gateName(c.gateId),
    status:
      c.streaming && machineOnline(c.machineId) ? 'STREAMING' : 'NO_STREAM',
  }));
  const errorList = errors.sort(byNewest('lastSeenAt')).map(e => ({
    ...e,
    gateName: gateName(e.gateId),
    machineName: machines.find(m => m.id === e.machineId)?.name ?? null,
  }));

  const problems = [
    ...machineList
      .filter(m => m.status === 'OFFLINE')
      .map(m => ({
        level: 'CRITICAL',
        kind: 'DEVICE_OFFLINE',
        where: m.name,
        since: m.lastSeenAt,
      })),
    ...errorList
      .filter(e => !e.resolvedAt)
      .map(e => ({
        level: e.level,
        kind: e.kind,
        where: e.gateName ?? e.machineName,
        message: e.message,
        since: e.firstSeenAt,
      })),
  ].sort((a, b) => (a.level === b.level ? 0 : a.level === 'CRITICAL' ? -1 : 1));

  const readTimes = cameras.map(c => c.avgReadMs).filter(v => v != null);
  const lowConf = cameras.map(c => c.lowConfidencePct).filter(v => v != null);
  const avg = list =>
    list.length ? list.reduce((a, b) => a + b, 0) / list.length : null;
  const lastWrite = [lastAudit?.createdAt, lastLog?.createdAt]
    .filter(Boolean)
    .sort((a, b) => new Date(b) - new Date(a))[0];

  return {
    site,
    checkedAt: now,
    offlineMinutes,
    server: { ok: true, uptimeSeconds: Math.round(process.uptime()) },
    database: { ok: true, lastWriteAt: lastWrite ?? null },
    backup: await backupService.lastBackup(),
    messages: null,
    machines: machineList,
    cameras: cameraList,
    reading: {
      platesToday,
      avgReadMs: avg(readTimes),
      lowConfidencePct: avg(lowConf),
    },
    errors: errorList,
    versions: {
      gateApp: [...new Set(machines.map(m => m.version).filter(Boolean))],
      api: apiVersion,
    },
    security: {
      failedLogins24h,
      changes: changes.map(c => ({
        id: c.id,
        action: c.action,
        role: c.role,
        createdAt: c.createdAt,
        user: c.user ?? null,
      })),
    },
    problems,
  };
};
