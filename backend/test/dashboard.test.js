const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, seedWorld, ctxFor } = require('../test-support/world');

const { prisma } = setup();
const dashboardService = require('../src/services/dashboard.service');

const now = new Date('2026-11-21T10:00:00Z');
const minutesAgo = m => new Date(now.getTime() - m * 60_000);

const reset = () => {
  for (const k of Object.keys(prisma.db)) prisma.db[k].length = 0;
  seedWorld(prisma);
  prisma.db.accessLog.length = 0;
  prisma.db.gate.push({
    id: 'gateA2',
    siteId: 'siteA',
    gateName: 'Staff A',
    gateCode: 'GA2',
    isActive: true,
    machineId: 'mOld',
  });
  prisma.db.gate.find(g => g.id === 'gateA').machineId = 'mNew';
  prisma.db.machine.push(
    { id: 'mNew', siteId: 'siteA', name: 'PC 1', lastSeenAt: minutesAgo(1) },
    { id: 'mOld', siteId: 'siteA', name: 'PC 2', lastSeenAt: minutesAgo(30) },
  );
  const log = (id, siteId, vehicleId, action, at, gateId = 'gateA') =>
    prisma.db.accessLog.push({
      id,
      siteId,
      vehicleId,
      action,
      createdAt: at,
      gateId,
      plateNumber: '1',
      direction: 'GATE_IN',
    });
  log('l1', 'siteA', 'carA', 'ENTRY', minutesAgo(50));
  log('l2', 'siteA', 'carBothA', 'ENTRY', minutesAgo(40));
  log('l3', 'siteA', 'carBothA', 'EXIT', minutesAgo(20));
  log('l4', 'siteA', null, 'DENIED', minutesAgo(10));
  log('l5', 'siteB', 'carB', 'ENTRY', minutesAgo(5), 'gateB');
  prisma.db.vehicle.push({
    id: 'pend',
    siteId: 'siteA',
    ownerId: 'ownerA',
    status: 'PENDING',
    brand: 'Chery',
    color: 'Black',
    plateLetters: 'س',
    plateNumbers: '9',
    createdAt: now,
  });
  prisma.db.vehicle.push({
    id: 'pendB',
    siteId: 'siteB',
    ownerId: 'ownerB',
    status: 'PENDING',
    plateLetters: 'س',
    plateNumbers: '8',
    createdAt: now,
  });
  prisma.db.unit.push({ id: 'uA', siteId: 'siteA', code: 'A-1' });
  prisma.db.tenancy.push({
    id: 't1',
    siteId: 'siteA',
    unitId: 'uA',
    tenantId: 'ownerBoth',
    status: 'PENDING',
    createdAt: now,
  });
};

test('dashboard: health, counts, gates, waiting, rhythm and live for this compound only', async () => {
  reset();
  const d = await dashboardService.getDashboard(
    ctxFor(prisma, 'mgrA', 'siteA'),
    { now },
  );
  assert.equal(d.health.ok, false);
  assert.deepEqual(
    d.health.problems.map(p => p.kind),
    ['GATE_OFFLINE'],
  );
  prisma.db.gate.find(g => g.id === 'gateA').machineId = null;
  const noDevice = await dashboardService.getDashboard(
    ctxFor(prisma, 'mgrA', 'siteA'),
    { now },
  );
  assert.deepEqual(
    noDevice.health.problems.map(p => p.kind),
    ['GATE_NO_DEVICE', 'GATE_OFFLINE'],
  );
  prisma.db.gate.find(g => g.id === 'gateA').machineId = 'mNew';
  assert.deepEqual([d.health.gatesOnline, d.health.gates], [1, 2]);
  assert.deepEqual(
    d.gates.map(g => [g.gateCode, g.status]),
    [
      ['GA1', 'ONLINE'],
      ['GA2', 'OFFLINE'],
    ],
  );
  assert.equal(d.counts.carsInside, 1, 'carA in, carBothA came out');
  assert.equal(d.counts.deniedToday, 1);
  assert.equal(d.counts.deniedLevel, 'NORMAL');
  assert.deepEqual(d.waiting.items.map(i => [i.kind, i.id]).sort(), [
    ['CAR', 'pend'],
    ['TENANT', 't1'],
  ]);
  assert.equal(d.waiting.total, 2);
  assert.equal(
    d.rhythm.reduce((a, b) => a + b, 0),
    3,
    'denied events are not entries',
  );
  assert.ok(d.live.every(l => l.id !== 'l5'));
  assert.equal(d.live.length, 4);
});

test('dashboard: a guard sees no approvals; no visitor numbers without visitors:view', async () => {
  reset();
  prisma.db.user.push({
    id: 'g1',
    firstName: 'G',
    lastName: 'A',
    isActive: true,
  });
  prisma.db.membership.push({
    id: 'mg1',
    userId: 'g1',
    siteId: 'siteA',
    role: 'GUARD',
    isActive: true,
  });
  const d = await dashboardService.getDashboard(ctxFor(prisma, 'g1', 'siteA'), {
    now,
  });
  assert.deepEqual(d.waiting, {
    total: 0,
    byKind: { CAR: 0, TENANT: 0, FAMILY: 0, REQUEST: 0, SIGNUP: 0 },
    items: [],
  });
  assert.equal(
    typeof d.counts.visitorsToday,
    'number',
    'guards have visitors:view',
  );
  const ctx = ctxFor(prisma, 'supA', 'siteA');
  ctx.permissions = ctx.permissions.filter(p => p !== 'visitors:view');
  assert.equal(
    (await dashboardService.getDashboard(ctx, { now })).counts.visitorsToday,
    null,
  );
});
