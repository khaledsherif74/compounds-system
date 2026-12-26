const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, seedWorld, ctxFor, reqFor } = require('../test-support/world');
const { hasPermission } = require('../src/constants/permissions');

const { prisma } = setup();
const gateService = require('../src/services/gate.service');

const reset = () => {
  for (const k of Object.keys(prisma.db)) prisma.db[k].length = 0;
  seedWorld(prisma);
};
const mgrA = () => ctxFor(prisma, 'mgrA', 'siteA');
const gate = id => prisma.db.gate.find(g => g.id === id);

test('manager switches a gate off with a reason: saved and audited with the reason and the compound', async () => {
  reset();
  const ctx = mgrA();
  const updated = await gateService.toggleGate(
    ctx,
    'gateA',
    { isActive: false, reason: 'Barrier broken, waiting for repair' },
    reqFor(ctx),
  );
  assert.equal(updated.isActive, false);
  assert.equal(gate('gateA').isActive, false);
  const log = prisma.db.auditLog.find(l => l.action === 'GATE_TOGGLED');
  assert.equal(log.siteId, 'siteA');
  assert.equal(log.userId, 'mgrA');
  assert.equal(log.details.reason, 'Barrier broken, waiting for repair');
  assert.equal(log.details.previous, true);
  assert.equal(log.details.isActive, false);
});

test('no reason, empty reason or a very short reason = 400, gate unchanged', async () => {
  reset();
  const ctx = mgrA();
  for (const reason of [undefined, '', '   ', 'abc']) {
    await assert.rejects(
      gateService.toggleGate(
        ctx,
        'gateA',
        { isActive: false, reason },
        reqFor(ctx),
      ),
      e => e.statusCode === 400,
    );
  }
  assert.equal(gate('gateA').isActive, true);
  assert.equal(
    prisma.db.auditLog.some(l => l.action === 'GATE_TOGGLED'),
    false,
  );
});

test('switching to the state it already has = 409', async () => {
  reset();
  const ctx = mgrA();
  await assert.rejects(
    gateService.toggleGate(
      ctx,
      'gateA',
      { isActive: true, reason: 'Already on, no change' },
      reqFor(ctx),
    ),
    e => e.statusCode === 409,
  );
});

test('switch back on works the same way', async () => {
  reset();
  const ctx = mgrA();
  await gateService.toggleGate(
    ctx,
    'gateA',
    { isActive: false, reason: 'Maintenance work today' },
    reqFor(ctx),
  );
  await gateService.toggleGate(
    ctx,
    'gateA',
    { isActive: true, reason: 'Maintenance finished' },
    reqFor(ctx),
  );
  assert.equal(gate('gateA').isActive, true);
  assert.equal(
    prisma.db.auditLog.filter(l => l.action === 'GATE_TOGGLED').length,
    2,
  );
});

test('a manager cannot toggle a gate of another compound (404)', async () => {
  reset();
  const ctx = mgrA();
  await assert.rejects(
    gateService.toggleGate(
      ctx,
      'gateB',
      { isActive: false, reason: 'Not my gate at all' },
      reqFor(ctx),
    ),
    e => e.statusCode === 404,
  );
  assert.equal(gate('gateB').isActive, true);
});

test('permissions: manager may toggle but not manage; supervisor and support may not toggle', () => {
  assert.equal(hasPermission('MANAGER', 'gates:toggle'), true);
  assert.equal(hasPermission('MANAGER', 'gates:manage'), false);
  assert.equal(hasPermission('SUPERVISOR', 'gates:toggle'), false);
  assert.equal(hasPermission('OWNER', 'gates:toggle'), false);
  assert.equal(hasPermission('ELHELB_SUPPORT', 'gates:toggle'), false);
  assert.equal(hasPermission('ELHELB_ENGINEER', 'gates:toggle'), true);
});
