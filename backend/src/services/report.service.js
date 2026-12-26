const prisma = require('../config/prisma');
const { requireSite } = require('../utils/scope');
const { monthRange, clockInfo, dayInfo } = require('../utils/day');

const TOP = 10;

exports.monthly = async (ctx, month) => {
  const siteId = requireSite(ctx);
  const { start, end, firstDay, lastDay } = monthRange(month);
  const inMonth = { gte: start, lt: end };

  const [logs, passes, newCars, newUnits, employees] = await Promise.all([
    prisma.accessLog.findMany({
      where: { siteId, createdAt: inMonth },
      select: { createdAt: true, action: true, vehicleId: true },
    }),
    prisma.visitorPass.groupBy({
      by: ['unitId'],
      where: { siteId, day: { gte: firstDay, lte: lastDay } },
      _count: { _all: true },
    }),
    prisma.vehicle.count({ where: { siteId, createdAt: inMonth } }),
    prisma.unit.count({ where: { siteId, createdAt: inMonth } }),
    prisma.vehicle.findMany({
      where: { siteId, vehicleType: 'EMPLOYEE' },
      select: {
        id: true,
        employeeName: true,
        employeeType: true,
        plateLetters: true,
        plateNumbers: true,
      },
    }),
  ]);

  const busyHours = Array(24).fill(0);
  const deniedByWeekday = Array(7).fill(0);
  const daysOf = new Map();
  const employeeIds = new Set(employees.map(e => e.id));
  for (const l of logs) {
    const { weekday, minutes } = clockInfo(l.createdAt);
    if (l.action !== 'DENIED') busyHours[Math.floor(minutes / 60)] += 1;
    else deniedByWeekday[weekday] += 1;
    if (l.action === 'ENTRY' && employeeIds.has(l.vehicleId)) {
      if (!daysOf.has(l.vehicleId)) daysOf.set(l.vehicleId, new Set());
      daysOf.get(l.vehicleId).add(dayInfo(l.createdAt).day);
    }
  }

  const top = passes
    .sort((a, b) => b._count._all - a._count._all)
    .slice(0, TOP);
  const units = await prisma.unit.findMany({
    where: { id: { in: top.map(p => p.unitId) }, siteId },
    include: { owner: true },
  });
  const unitOf = id => units.find(u => u.id === id);

  const count = action => logs.filter(l => l.action === action).length;
  return {
    month,
    summary: {
      entries: count('ENTRY'),
      exits: count('EXIT'),
      denied: count('DENIED'),
      visitorPasses: passes.reduce((n, p) => n + p._count._all, 0),
      newCars,
      newUnits,
    },
    busyHours,
    deniedByWeekday,
    topHosts: top.map(p => {
      const u = unitOf(p.unitId);
      return {
        unitCode: u?.code ?? null,
        owner: u?.owner
          ? `${u.owner.firstName} ${u.owner.lastName}`.trim()
          : null,
        visitors: p._count._all,
      };
    }),
    attendance: employees
      .map(e => ({
        name: e.employeeName,
        job: e.employeeType,
        plate: `${e.plateLetters} ${e.plateNumbers}`,
        days: daysOf.get(e.id)?.size ?? 0,
      }))
      .sort((a, b) => b.days - a.days),
  };
};
