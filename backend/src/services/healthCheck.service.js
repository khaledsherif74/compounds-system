const prisma = require('../config/prisma');
const config = require('../config/env');
const alertService = require('./alert.service');
const { clockInfo } = require('../utils/day');

const KINDS = ['MACHINE_OFFLINE', 'MACHINE_HOT', 'CAMERA_STOPPED'];
const DAY_FROM = 7 * 60;
const DAY_TO = 22 * 60;

const limits = () => ({
  offlineMinutes: config.deviceOfflineMinutes ?? 5,
  hotC: config.machineHotC ?? 75,
  quietMinutes: config.cameraQuietMinutes ?? 30,
});

const minutesSince = (when, now) => (now - new Date(when)) / 60000;

const findProblems = async (now = new Date()) => {
  const { offlineMinutes, hotC, quietMinutes } = limits();
  const sites = await prisma.site.findMany({
    where: { status: 'ACTIVE' },
    select: { id: true },
  });
  const siteIds = sites.map(s => s.id);
  const [machines, cameras, gates] = await Promise.all([
    prisma.machine.findMany({
      where: { siteId: { in: siteIds }, isActive: true },
    }),
    prisma.camera.findMany({
      where: { siteId: { in: siteIds }, isEnabled: true },
    }),
    prisma.gate.findMany({
      where: { siteId: { in: siteIds } },
      select: { id: true, gateName: true, gateCode: true },
    }),
  ]);
  const { minutes } = clockInfo(now);
  const daytime = minutes >= DAY_FROM && minutes < DAY_TO;
  const problems = [];
  for (const m of machines) {
    if (!m.lastSeenAt) continue;
    const base = { siteId: m.siteId, machineId: m.id, gateId: null };
    if (minutesSince(m.lastSeenAt, now) > offlineMinutes) {
      problems.push({
        ...base,
        kind: 'MACHINE_OFFLINE',
        level: 'CRITICAL',
        message: `Gate machine "${m.name}" is offline since ${new Date(m.lastSeenAt).toISOString()}.`,
      });
      continue;
    }
    if (m.cpuTemp != null && m.cpuTemp >= hotC) {
      problems.push({
        ...base,
        kind: 'MACHINE_HOT',
        level: 'WARNING',
        message: `Gate machine "${m.name}" is hot: ${m.cpuTemp} °C (limit ${hotC} °C).`,
      });
    }
    if (!daytime) continue;
    for (const c of cameras.filter(x => x.machineId === m.id)) {
      const last = c.lastPlateAt ?? c.createdAt;
      if (minutesSince(last, now) <= quietMinutes) continue;
      const gate = gates.find(g => g.id === c.gateId);
      problems.push({
        ...base,
        gateId: c.gateId ?? null,
        kind: 'CAMERA_STOPPED',
        level: 'WARNING',
        message: `Camera "${c.name}"${gate ? ` at ${gate.gateName} · ${gate.gateCode}` : ''} read no plate for ${Math.round(minutesSince(last, now))} minutes.`,
      });
    }
  }
  return problems;
};

const sameProblem = (e, p) =>
  e.siteId === p.siteId &&
  e.machineId === p.machineId &&
  e.kind === p.kind &&
  (e.gateId ?? null) === (p.gateId ?? null);

exports.runChecks = async (now = new Date()) => {
  const problems = await findProblems(now);
  const open = await prisma.systemError.findMany({
    where: { kind: { in: KINDS }, resolvedAt: null },
  });
  let opened = 0;
  let resolved = 0;
  for (const p of problems) {
    const existing = open.find(e => sameProblem(e, p));
    if (existing) {
      await prisma.systemError.update({
        where: { id: existing.id },
        data: { lastSeenAt: now, message: p.message },
      });
      continue;
    }
    await prisma.systemError.create({
      data: {
        ...p,
        count: 1,
        firstSeenAt: now,
        lastSeenAt: now,
        resolvedAt: null,
      },
    });
    opened += 1;
    alertService.notify(p.siteId, 'gateOffline', {
      key: `${p.kind}:${p.machineId}:${p.gateId ?? ''}`,
      subject:
        p.kind === 'MACHINE_HOT'
          ? 'Gate machine is hot'
          : p.kind === 'CAMERA_STOPPED'
            ? 'Camera stopped reading plates'
            : 'Gate machine offline',
      lines: [p.message, `Time: ${now.toISOString()}`],
      data: { type: p.kind, detail: p.message },
    });
  }
  for (const e of open) {
    if (problems.some(p => sameProblem(e, p))) continue;
    await prisma.systemError.update({
      where: { id: e.id },
      data: { resolvedAt: now },
    });
    resolved += 1;
  }
  return { problems: problems.length, opened, resolved };
};

exports.findProblems = findProblems;
exports.KINDS = KINDS;
