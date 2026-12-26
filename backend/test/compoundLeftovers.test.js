const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, seedWorld, ctxFor, reqFor } = require('../test-support/world');

const { prisma, calls } = setup();
const gateDesk = require('../src/services/gateDesk.service');
const anprService = require('../src/services/anpr.service');
const alertService = require('../src/services/alert.service');
const { parseHours, isOutsideHours } = require('../src/utils/workHours');
const { permissionsFor } = require('../src/constants/permissions');

const reset = () => {
  for (const k of Object.keys(prisma.db)) prisma.db[k].length = 0;
  calls.shelly.length = 0;
  seedWorld(prisma);
  alertService.resetQuiet();
};
const at = (weekday, hh, mm = 0) => ({ weekday, minutes: hh * 60 + mm });

test('work hours text: understood forms, and anything else never alerts', () => {
  assert.deepEqual([...parseHours('Sun-Thu 8:00-16:00').days], [0, 1, 2, 3, 4]);
  assert.equal(parseHours('8-16').days, null, 'no days = every day');
  assert.deepEqual([...parseHours('Sun–Thu · 8:00–16:00').days], [0, 1, 2, 3, 4], 'the example shown in the form');
  assert.deepEqual([...parseHours('Thu-Sat 22:00-06:00').days].sort(), [4, 5, 6], 'wraps the week');
  for (const junk of ['', null, 'mornings', '8-8', 'Funday 8-16', '25:00-26:00']) assert.equal(parseHours(junk), null, String(junk));

  const text = 'Sun-Thu 8:00-16:00';
  assert.equal(isOutsideHours(text, at(1, 9)), false, 'Monday 09:00');
  assert.equal(isOutsideHours(text, at(1, 17)), true, 'Monday 17:00');
  assert.equal(isOutsideHours(text, at(5, 9)), true, 'Friday');
  assert.equal(isOutsideHours('mornings', at(5, 3)), false, 'not understood = no alert');
  assert.equal(isOutsideHours('22:00-06:00', at(2, 2)), false, 'night shift after midnight');
  assert.equal(isOutsideHours('22:00-06:00', at(2, 12)), true);
});

test('an employee car outside its hours is let in and the alert goes out', async () => {
  reset();
  const sent = [];
  const real = alertService.notify;
  alertService.notify = (...a) => sent.push(a);
  try {
    const car = prisma.db.vehicle.find(v => v.id === 'carA');
    Object.assign(car, { vehicleType: 'EMPLOYEE', employeeHours: '00:00-00:01' });
    const r = await anprService.detectPlate({ plate: 'ا ب ج 1234', gate: 'GA1' });
    assert.equal(r.action, 'entry_allowed', 'still opens; it only warns');
    assert.ok(sent.some(a => a[1] === 'employeeOutsideHours'));
    sent.length = 0;
    car.employeeHours = 'whenever';
    await anprService.detectPlate({ plate: 'ا ب ج 1234', gate: 'GA1' });
    assert.ok(!sent.some(a => a[1] === 'employeeOutsideHours'), 'not understood = quiet');
  } finally {
    alertService.notify = real;
  }
});

test('emergency: supervisor and up; holds every switched-on gate open, logs each, audits; close releases', async () => {
  reset();
  assert.ok(permissionsFor('SUPERVISOR').includes('gates:emergency'));
  assert.ok(permissionsFor('MANAGER').includes('gates:emergency'));
  assert.ok(!permissionsFor('GUARD').includes('gates:emergency'));
  assert.ok(!permissionsFor('OFFICE').includes('gates:emergency'));
  assert.ok(!permissionsFor('OWNER').includes('gates:emergency'));

  const sup = ctxFor(prisma, 'supA', 'siteA');
  const r = await gateDesk.emergency(sup, { open: true, reason: 'Fire drill' }, reqFor(sup));
  const holds = calls.shelly.filter(c => c[0] === 'hold');
  assert.ok(holds.length >= 1 && holds.every(c => c[3] === true));
  assert.equal(r.total, holds.length);
  assert.ok(prisma.db.accessLog.some(l => l.reason === 'Emergency: Fire drill' && l.method === 'MANUAL'));
  const siteBGates = prisma.db.gate.filter(g => g.siteId === 'siteB').map(g => g.id);
  assert.ok(!prisma.db.accessLog.some(l => l.reason?.startsWith('Emergency') && siteBGates.includes(l.gateId)), 'only this compound');
  assert.ok(prisma.db.auditLog.some(a => a.action === 'GATES_EMERGENCY_OPEN'));

  calls.shelly.length = 0;
  await gateDesk.emergency(sup, { open: false, reason: 'Drill over' }, reqFor(sup));
  assert.ok(calls.shelly.length && calls.shelly.every(c => c[0] === 'hold' && c[3] === false));
  assert.ok(prisma.db.auditLog.some(a => a.action === 'GATES_EMERGENCY_CLOSE'));
});
