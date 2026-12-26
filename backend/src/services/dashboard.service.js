const prisma = require('../config/prisma');
const config = require('../config/env');
const accessLogService = require('./accessLog.service');
const { requireSite } = require('../utils/scope');
const { dayInfo, clockInfo } = require('../utils/day');
const { PERMISSIONS: P } = require('../constants/permissions');

const DAY_MS = 24 * 60 * 60 * 1000;
const INSIDE_DAYS = 30;
const WAITING_SHOWN = 10;

const isOnline = (seenAt, now, minutes) =>
  Boolean(seenAt) && now - new Date(seenAt) <= minutes * 60_000;

const gateStatus = (gate, machine, now, minutes) => {
  if (!gate.isActive) return 'OFF';
  if (!machine) return 'NO_DEVICE';
  return isOnline(machine.lastSeenAt, now, minutes) ? 'ONLINE' : 'OFFLINE';
};

const carsInside = async (siteId, now) => {
  const events = await prisma.accessLog.findMany({
    where: {
      siteId,
      vehicleId: { not: null },
      action: { in: ['ENTRY', 'EXIT'] },
      createdAt: { gte: new Date(now - INSIDE_DAYS * DAY_MS) },
    },
    select: { vehicleId: true, action: true, createdAt: true },
  });
  const last = new Map();
  for (const e of events) {
    const seen = last.get(e.vehicleId);
    if (!seen || e.createdAt > seen.createdAt) last.set(e.vehicleId, e);
  }
  return [...last.values()].filter(e => e.action === 'ENTRY').length;
};

const waiting = async (ctx, siteId) => {
  const can = p => ctx.permissions.includes(p);
  const [cars, carCount, rents, rentCount, familyCount, requestCount, signupCount] = await Promise.all([
    can(P.VEHICLES_REVIEW)
      ? prisma.vehicle.findMany({
          where: { siteId, status: 'PENDING' },
          include: { owner: { select: { firstName: true, lastName: true } } },
          orderBy: { createdAt: 'desc' },
          take: WAITING_SHOWN,
        })
      : [],
    can(P.VEHICLES_REVIEW)
      ? prisma.vehicle.count({ where: { siteId, status: 'PENDING' } })
      : 0,
    can(P.UNITS_MANAGE)
      ? prisma.tenancy.findMany({
          where: { siteId, status: 'PENDING' },
          include: {
            tenant: { select: { firstName: true, lastName: true } },
            unit: { select: { code: true } },
          },
          orderBy: { createdAt: 'desc' },
          take: WAITING_SHOWN,
        })
      : [],
    can(P.UNITS_MANAGE)
      ? prisma.tenancy.count({ where: { siteId, status: 'PENDING' } })
      : 0,
    can(P.UNITS_MANAGE)
      ? prisma.householdMember.count({ where: { siteId, status: 'PENDING' } })
      : 0,
    can(P.VEHICLES_REVIEW) || can(P.USERS_MANAGE) || can(P.UNITS_MANAGE)
      ? prisma.ownerRequest.count({ where: { siteId, status: 'PENDING' } })
      : 0,
    can(P.USERS_MANAGE)
      ? prisma.ownerSignup.count({ where: { siteId, status: 'PENDING' } })
      : 0,
  ]);
  const name = p => (p ? `${p.firstName} ${p.lastName}`.trim() : null);
  return {
    total: carCount + rentCount + familyCount + requestCount + signupCount,
    byKind: {
      CAR: carCount,
      TENANT: rentCount,
      FAMILY: familyCount,
      REQUEST: requestCount,
      SIGNUP: signupCount,
    },
    items: [
      ...cars.map(v => ({
        kind: 'CAR',
        id: v.id,
        who: name(v.owner) ?? v.employeeName,
        brand: v.brand,
        color: v.color,
        plate: `${v.plateLetters} ${v.plateNumbers}`,
        createdAt: v.createdAt,
      })),
      ...rents.map(t => ({
        kind: 'TENANT',
        id: t.id,
        who: name(t.tenant),
        unitCode: t.unit?.code ?? null,
        createdAt: t.createdAt,
      })),
    ].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)),
  };
};

exports.getDashboard = async (ctx, { now = new Date() } = {}) => {
  const siteId = requireSite(ctx);
  const minutes = config.deviceOfflineMinutes ?? 5;
  const today = dayInfo(now);
  const todayRange = { gte: today.start, lte: today.end };
  const can = p => ctx.permissions.includes(p);

  const [
    gates,
    machines,
    cameras,
    todayLogs,
    lastReads,
    weekDenied,
    passes,
    inside,
    wait,
    live,
  ] = await Promise.all([
    prisma.gate.findMany({ where: { siteId }, orderBy: { gateName: 'asc' } }),
    prisma.machine.findMany({ where: { siteId } }),
    prisma.camera.findMany({ where: { siteId } }),
    prisma.accessLog.findMany({
      where: { siteId, createdAt: todayRange },
      select: { action: true, createdAt: true },
    }),
    prisma.accessLog.groupBy({
      by: ['gateId'],
      where: { siteId, gateId: { not: null } },
      _max: { createdAt: true },
    }),
    prisma.accessLog.count({
      where: {
        siteId,
        action: 'DENIED',
        createdAt: { gte: new Date(today.start - 7 * DAY_MS), lt: today.start },
      },
    }),
    can(P.VISITORS_VIEW)
      ? prisma.visitorPass.findMany({
          where: { siteId, day: today.day },
          select: { arrivedAt: true },
        })
      : null,
    carsInside(siteId, now),
    waiting(ctx, siteId),
    accessLogService.getAccessLogs(ctx, {}, 1, 5),
  ]);

  const machineOf = id => machines.find(m => m.id === id);
  const gateList = gates.map(g => ({
    id: g.id,
    gateName: g.gateName,
    gateCode: g.gateCode,
    status: gateStatus(g, machineOf(g.machineId), now, minutes),
    lastReadAt: lastReads.find(r => r.gateId === g.id)?._max.createdAt ?? null,
  }));
  const problems = [
    ...gateList
      .filter(g => g.status === 'NO_DEVICE')
      .map(g => ({
        kind: 'GATE_NO_DEVICE',
        where: `${g.gateName} · ${g.gateCode}`,
      })),
    ...gateList
      .filter(g => g.status === 'OFFLINE')
      .map(g => ({
        kind: 'GATE_OFFLINE',
        where: `${g.gateName} · ${g.gateCode}`,
      })),
    ...cameras
      .filter(
        c =>
          c.isEnabled !== false &&
          !(
            c.streaming &&
            isOnline(machineOf(c.machineId)?.lastSeenAt, now, minutes)
          ),
      )
      .map(c => ({
        kind: 'CAMERA_OFFLINE',
        where: gates.find(g => g.id === c.gateId)?.gateName ?? c.name ?? null,
      })),
  ];

  const rhythm = Array(24).fill(0);
  let lastEntryAt = null;
  for (const l of todayLogs) {
    if (l.action === 'DENIED') continue;
    rhythm[Math.floor(clockInfo(l.createdAt).minutes / 60)] += 1;
    if (l.action === 'ENTRY' && (!lastEntryAt || l.createdAt > lastEntryAt))
      lastEntryAt = l.createdAt;
  }
  const deniedToday = todayLogs.filter(l => l.action === 'DENIED').length;
  const usual = weekDenied / 7;

  return {
    checkedAt: now,
    health: {
      ok: problems.length === 0,
      gatesOnline: gateList.filter(g => g.status === 'ONLINE').length,
      gatesWithDevice: gateList.filter(
        g => g.status === 'ONLINE' || g.status === 'OFFLINE',
      ).length,
      gates: gateList.length,
      problems,
    },
    counts: {
      carsInside: inside,
      entriesToday: todayLogs.filter(l => l.action === 'ENTRY').length,
      lastEntryAt,
      visitorsToday: passes ? passes.length : null,
      visitorsExpected: passes ? passes.filter(p => !p.arrivedAt).length : null,
      deniedToday,
      deniedLevel: deniedToday > Math.max(3, usual * 2) ? 'HIGH' : 'NORMAL',
    },
    gates: gateList,
    waiting: wait,
    rhythm,
    live: live.logs,
  };
};
