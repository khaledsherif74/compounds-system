const test = require('node:test');
const assert = require('node:assert/strict');
const { buildDemo, DEMO_ID } = require('../prisma/demoData');
const { parseHours } = require('../src/utils/workHours');

const now = new Date('2026-12-26T18:00:00Z');
const demo = Object.fromEntries(buildDemo({ siteId: 's1', staff: [{ userId: 'm1' }], password: 'x', now }));
const all = Object.values(demo).flat();
const unique = (rows, key) => assert.equal(new Set(rows.map(key)).size, rows.length);

test('demo: every row is marked as demo and unique, so it can be removed alone', () => {
  assert.ok(all.every(r => r.id.startsWith(DEMO_ID) && r.id.length === 36));
  unique(all, r => r.id);
  unique([...demo.user, ...demo.ownerSignup], r => r.phone);
  unique(demo.vehicle, r => r.plateLettersNormalized + r.plateNumbersNormalized);
  unique(demo.unit, r => r.code);
  unique(demo.visitorPass, r => r.code);
  unique(demo.visitorPass, r => `${r.unitId} ${r.day} ${r.slot}`);
  unique(demo.maintenancePayment, r => `${r.ownerId} ${r.month}`);
  assert.ok(demo.user.every(u => /^01\d{9}$/.test(u.phone) && !u.email), 'no email address = no email sent');
});

test('demo: only 3 new owners (each with a free unit) and 3 cars wait for approval', () => {
  assert.equal(demo.ownerSignup.length, 3);
  for (const s of demo.ownerSignup)
    assert.equal(demo.unit.find(u => u.code === s.unitCode).ownerId, null);
  assert.equal(demo.unit.filter(u => !u.ownerId).length, 3);
  const cars = demo.vehicle.filter(v => v.status === 'PENDING');
  assert.equal(cars.length, 3);
  assert.ok(cars.every(c => demo.vehicle.filter(v => v.ownerId === c.ownerId).length === 2));
  assert.ok(!demo.accessLog.some(l => cars.some(c => c.id === l.vehicleId)));
  for (const rows of [demo.tenancy, demo.householdMember, demo.ownerRequest])
    assert.ok(rows.every(r => r.status !== 'PENDING'));
});

test('demo: nothing is in the future, and today has events', () => {
  for (const r of all) assert.ok(r.createdAt === undefined || r.createdAt <= now);
  assert.ok(demo.visitorPass.every(p => !p.arrivedAt || p.arrivedAt <= now));
  assert.ok(demo.accessLog.filter(l => l.createdAt >= new Date('2026-12-25T22:00:00Z')).length > 30);
  assert.ok(demo.vehicle.every(v => v.vehicleType === 'OWNER' || parseHours(v.employeeHours)));
});

test('demo: the gates have a machine that stays online', () => {
  const [machine] = demo.machine;
  assert.ok(demo.gate.every(g => g.machineId === machine.id));
  assert.ok(machine.lastSeenAt - now > 300 * 24 * 60 * 60 * 1000);
});

test('demo: also works just after midnight', () => {
  const early = Object.fromEntries(
    buildDemo({ siteId: 's1', password: 'x', now: new Date('2026-12-25T22:01:00Z') }),
  );
  assert.ok(Object.values(early).flat().every(r => !r.createdAt || r.createdAt <= new Date('2026-12-25T22:01:00Z')));
});
