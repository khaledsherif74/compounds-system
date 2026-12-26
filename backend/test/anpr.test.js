const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, seedWorld } = require('../test-support/world');

const { prisma, calls } = setup();
const anprService = require('../src/services/anpr.service');

const reset = () => {
  for (const k of Object.keys(prisma.db)) prisma.db[k].length = 0;
  calls.shelly.length = 0;
  seedWorld(prisma);
};
const plateA = 'ا ب ج 1234';
const lastLog = () => prisma.db.accessLog[prisma.db.accessLog.length - 1];

test('car of compound A at gate of compound A: allowed, gate opens, log has the compound', async () => {
  reset();
  const r = await anprService.detectPlate({
    plate: plateA,
    gate: 'GA1',
    direction: 'entry',
  });
  assert.equal(r.action, 'entry_allowed');
  assert.equal(r.gateOpened, true);
  assert.deepEqual(calls.shelly, [['RA-IN', 0]]);
  assert.equal(lastLog().siteId, 'siteA');
  assert.equal(lastLog().gateId, 'gateA');
});

test('exit uses the exit relay of THIS gate', async () => {
  reset();
  const r = await anprService.detectPlate({
    plate: plateA,
    gate: 'GA1',
    direction: 'exit',
  });
  assert.equal(r.action, 'exit_allowed');
  assert.deepEqual(calls.shelly, [['RA-OUT', 1]]);
});

test('car of compound A at a gate of compound B: DENIED, gate stays shut', async () => {
  reset();
  const r = await anprService.detectPlate({
    plate: plateA,
    gate: 'GB1',
    direction: 'entry',
  });
  assert.equal(r.action, 'denied');
  assert.equal(r.gateOpened, false);
  assert.equal(calls.shelly.length, 0);
  assert.equal(lastLog().siteId, 'siteB');
  assert.equal(lastLog().vehicleId, null);
});

test('no gate code with several compounds: denied, logged without a compound', async () => {
  reset();
  const r = await anprService.detectPlate({
    plate: plateA,
    direction: 'entry',
  });
  assert.equal(r.action, 'denied');
  assert.equal(calls.shelly.length, 0);
  assert.equal(lastLog().siteId, null);
});

test('no gate code with exactly one compound (old setup): works as before', async () => {
  reset();
  prisma.db.site.splice(1, 1);
  const r = await anprService.detectPlate({
    plate: plateA,
    direction: 'entry',
  });
  assert.equal(r.action, 'entry_allowed');
  assert.equal(lastLog().siteId, 'siteA');
});

test('unknown gate code with several compounds: denied', async () => {
  reset();
  const r = await anprService.detectPlate({
    plate: plateA,
    gate: 'NOPE',
    direction: 'entry',
  });
  assert.equal(r.action, 'denied');
});

test('owner switched off in this compound: denied; pending car: denied', async () => {
  reset();
  prisma.db.membership.find(m => m.id === 'm-ownerA').isActive = false;
  assert.equal(
    (await anprService.detectPlate({ plate: plateA, gate: 'GA1' })).action,
    'denied',
  );
  prisma.db.membership.find(m => m.id === 'm-ownerA').isActive = true;
  prisma.db.vehicle.find(v => v.id === 'carA').status = 'PENDING';
  assert.equal(
    (await anprService.detectPlate({ plate: plateA, gate: 'GA1' })).action,
    'denied',
  );
});

test('owner with an account switched off: denied', async () => {
  reset();
  prisma.db.user.find(u => u.id === 'ownerA').isActive = false;
  assert.equal(
    (await anprService.detectPlate({ plate: plateA, gate: 'GA1' })).action,
    'denied',
  );
});

test('a camera that reads أ finds the car saved with ا', async () => {
  reset();
  const r = await anprService.detectPlate({
    plate: plateA.replace('ا', 'أ'),
    gate: 'GA1',
  });
  assert.equal(r.action, 'entry_allowed');
});

test('employee car (no owner) is allowed when approved', async () => {
  reset();
  prisma.db.vehicle.push({
    id: 'emp',
    siteId: 'siteA',
    ownerId: null,
    plateLetters: 'ر ر ر',
    plateNumbers: '3000',
    plateLettersNormalized: 'ررر',
    plateNumbersNormalized: '3000',
    vehicleType: 'EMPLOYEE',
    status: 'APPROVED',
    createdAt: new Date(),
    isActive: true,
  });
  assert.equal(
    (await anprService.detectPlate({ plate: 'ر ر ر 3000', gate: 'GA1' }))
      .action,
    'entry_allowed',
  );
});

test('same plate in compound B belongs to compound B only', async () => {
  reset();
  prisma.db.vehicle.push({
    id: 'twin',
    siteId: 'siteB',
    ownerId: 'ownerB',
    plateLetters: 'ا ب ج',
    plateNumbers: '1234',
    plateLettersNormalized: 'ابج',
    plateNumbersNormalized: '1234',
    vehicleType: 'OWNER',
    status: 'APPROVED',
    createdAt: new Date(),
    isActive: true,
  });
  const r = await anprService.detectPlate({ plate: plateA, gate: 'GB1' });
  assert.equal(r.action, 'entry_allowed');
  assert.equal(r.vehicle.id, 'twin');
  assert.equal(lastLog().siteId, 'siteB');
});

test('a gate that was switched off never opens, even for a registered car', async () => {
  reset();
  prisma.db.gate.find(g => g.id === 'gateA').isActive = false;
  const r = await anprService.detectPlate({
    plate: plateA,
    gate: 'GA1',
    direction: 'entry',
  });
  assert.equal(r.action, 'denied');
  assert.equal(r.reason, 'This gate is switched off.');
  assert.equal(r.gateOpened, false);
  assert.equal(calls.shelly.length, 0);
  assert.equal(lastLog().siteId, 'siteA');
  assert.equal(lastLog().action, 'DENIED');
});

test('switching the gate back on makes it open again', async () => {
  reset();
  prisma.db.gate.find(g => g.id === 'gateA').isActive = false;
  await anprService.detectPlate({ plate: plateA, gate: 'GA1' });
  prisma.db.gate.find(g => g.id === 'gateA').isActive = true;
  assert.equal(
    (await anprService.detectPlate({ plate: plateA, gate: 'GA1' })).action,
    'entry_allowed',
  );
});

test('a paused or archived compound never opens its gates (found by gate code)', async () => {
  for (const status of ['SUSPENDED', 'ARCHIVED']) {
    reset();
    prisma.db.site.find(s => s.id === 'siteA').status = status;
    const r = await anprService.detectPlate({ plate: plateA, gate: 'GA1', direction: 'entry' });
    assert.equal(r.action, 'denied', status);
    assert.equal(r.reason, 'This compound is paused.');
    assert.equal(calls.shelly.length, 0);
    assert.equal(lastLog().siteId, 'siteA');
  }
});
