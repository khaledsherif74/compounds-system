const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, seedWorld, ctxFor, reqFor } = require('../test-support/world');

const { prisma, calls } = setup();
const gateService = require('../src/services/gate.service');
const siteService = require('../src/services/site.service');

const reset = () => {
  for (const k of Object.keys(prisma.db)) prisma.db[k].length = 0;
  seedWorld(prisma);
  calls.shelly.length = 0;
  prisma.db.machine.push(
    { id: 'mA', siteId: 'siteA', name: 'A PC', keyHash: 'h1', isActive: true, lastSeenAt: new Date() },
    { id: 'mOld', siteId: 'siteA', name: 'Old PC', keyHash: 'h3', isActive: true, lastSeenAt: new Date(Date.now() - 3600_000) },
    { id: 'mB', siteId: 'siteB', name: 'B PC', keyHash: 'h2', isActive: true, lastSeenAt: new Date() },
  );
};
const elhelbA = () => ctxFor(prisma, 'elhelbOwner', 'siteA');
const managerA = () => ctxFor(prisma, 'mgrA', 'siteA');
const bad = code => e => e.statusCode === code;

test('add gate with camera stream and machine of THIS compound; another compound machine = 400', async () => {
  reset();
  const ctx = elhelbA();
  const body = {
    gateName: 'Side',
    gateCode: 'GA2',
    direction: ['In'],
    cameraStreamUrl: 'rtsp://user:secret@10.0.0.5/stream1',
    machineId: 'mA',
    relayEntryId: '10.0.0.20',
  };
  const gate = await gateService.createGate(ctx, body, reqFor(ctx));
  assert.equal(gate.machineId, 'mA');
  assert.equal(gate.cameraStreamUrl, body.cameraStreamUrl);
  await assert.rejects(
    gateService.createGate(ctx, { ...body, gateCode: 'GA3', machineId: 'mB' }, reqFor(ctx)),
    bad(400),
  );
  await assert.rejects(
    gateService.updateGate(ctx, gate.id, { machineId: 'mB' }, reqFor(ctx)),
    bad(400),
  );
  const cleared = await gateService.updateGate(ctx, gate.id, { machineId: null }, reqFor(ctx));
  assert.equal(cleared.machineId, null);
});

test('manager never sees stream address (may hold a password), machine or relays', async () => {
  reset();
  prisma.db.gate[0].cameraStreamUrl = 'rtsp://user:secret@10.0.0.5/s';
  prisma.db.gate[0].machineId = 'mA';
  const { gates } = await gateService.getGates(managerA());
  for (const key of ['cameraStreamUrl', 'machineId', 'relayEntryId', 'relayExitId']) {
    assert.equal(key in gates[0], false, key);
  }
  const { gates: full } = await gateService.getGates(elhelbA());
  assert.equal(full[0].cameraStreamUrl, 'rtsp://user:secret@10.0.0.5/s');
});

test('test open: pulses the given relay (entry channel 0, exit 1), audited in this compound', async () => {
  reset();
  const ctx = elhelbA();
  const out = await gateService.testOpen(ctx, { relayHost: '10.0.0.20', direction: 'EXIT' }, reqFor(ctx));
  assert.deepEqual(out, { ok: true });
  assert.deepEqual(calls.shelly[0], ['10.0.0.20', 1]);
  const row = prisma.db.auditLog.find(a => a.action === 'GATE_TEST_OPEN');
  assert.equal(row.siteId, 'siteA');
  assert.equal(row.details.relayHost, '10.0.0.20');
  await assert.rejects(
    gateService.testOpen(ctx, { relayHost: 'http://evil/x', direction: 'ENTRY' }, reqFor(ctx)),
    bad(400),
  );
});

test('test open: a relay that does not answer gives ok:false with the reason (no crash)', async () => {
  reset();
  const ctx = elhelbA();
  const shelly = require('../src/services/shelly.service');
  const original = shelly.turnOnForFiveSeconds;
  shelly.turnOnForFiveSeconds = async () => {
    throw new Error('connect ETIMEDOUT');
  };
  try {
    const out = await gateService.testOpen(ctx, { relayHost: '10.0.0.99', direction: 'ENTRY' }, reqFor(ctx));
    assert.equal(out.ok, false);
    assert.match(out.error, /ETIMEDOUT/);
    assert.equal(prisma.db.auditLog.find(a => a.action === 'GATE_TEST_OPEN').details.ok, false);
  } finally {
    shelly.turnOnForFiveSeconds = original;
  }
});

test('machines of a compound: list for the gate form, never the key hash', async () => {
  reset();
  const list = await siteService.getMachines(ctxFor(prisma, 'elhelbOwner', null), 'siteA');
  assert.deepEqual(list.map(m => m.id).sort(), ['mA', 'mOld']);
  assert.equal(list.some(m => 'keyHash' in m), false);
  await assert.rejects(siteService.getMachines(ctxFor(prisma, 'elhelbSupport', null), 'siteB'), bad(404));
});

test('all sites: gates online = active gates whose machine is online; null while no gate has a machine', async () => {
  reset();
  let { sites } = await siteService.getSites(ctxFor(prisma, 'elhelbOwner', null));
  assert.equal(sites.find(s => s.id === 'siteA').health.gatesOnline, null);
  prisma.db.gate.push(
    { id: 'g2', siteId: 'siteA', gateCode: 'GA2', isActive: true, machineId: 'mOld' },
    { id: 'g3', siteId: 'siteA', gateCode: 'GA3', isActive: false, machineId: 'mA' },
  );
  prisma.db.gate[0].machineId = 'mA';
  ({ sites } = await siteService.getSites(ctxFor(prisma, 'elhelbOwner', null)));
  assert.equal(sites.find(s => s.id === 'siteA').health.gatesOnline, 1);
});

test('route: DELETE /gates/:id needs gates:delete (Owner level), test-open needs gates:manage', () => {
  const src = require('node:fs').readFileSync(require.resolve('../src/routes/gate.routes.js'), 'utf8');
  assert.match(src, /router\.delete\(\s*'\/:id',\s*can\(PERMISSIONS\.GATES_DELETE\)/);
  assert.match(src, /router\.post\(\s*'\/test-open',\s*can\(PERMISSIONS\.GATES_MANAGE\)/);
});
