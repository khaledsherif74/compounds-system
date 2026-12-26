const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, seedWorld, ctxFor, reqFor } = require('../test-support/world');
const {
  hasPermission,
  PERMISSIONS: P,
} = require('../src/constants/permissions');

const { prisma } = setup();
const systemService = require('../src/services/system.service');
const auditService = require('../src/services/audit.service');

const reset = () => {
  for (const k of Object.keys(prisma.db)) prisma.db[k].length = 0;
  seedWorld(prisma);
  const e = (id, siteId, resolvedAt = null) => ({
    id,
    siteId,
    level: 'CRITICAL',
    kind: 'CAMERA',
    message: `camera down ${id}`,
    count: 2,
    firstSeenAt: new Date(),
    lastSeenAt: new Date(),
    resolvedAt,
    gateId: siteId === 'siteA' ? 'gateA' : 'gateB',
  });
  prisma.db.systemError.push(
    e('eA', 'siteA'),
    e('eA2', 'siteA', new Date()),
    e('eB', 'siteB'),
  );
};
const err = code => e => e.statusCode === code;
const owner = () => ctxFor(prisma, 'elhelbOwner', null);
const support = () => ctxFor(prisma, 'elhelbSupport', null);

test('Errors page: only compounds the member may see; open / solved filter; gate named', async () => {
  reset();
  assert.deepEqual(
    (await systemService.listErrors(owner())).map(e => e.id).sort(),
    ['eA', 'eB'],
  );
  const mine = await systemService.listErrors(support(), { status: 'ALL' });
  assert.deepEqual(mine.map(e => e.id).sort(), ['eA', 'eA2']);
  assert.equal(mine.find(e => e.id === 'eA').gate, 'Main A · GA1');
  assert.deepEqual(
    (await systemService.listErrors(support(), { status: 'SOLVED' })).map(
      e => e.id,
    ),
    ['eA2'],
  );
});

test('mark solved: needs devices:control; another compound 404; twice 409; audited in that compound', async () => {
  reset();
  assert.equal(hasPermission('ELHELB_SUPPORT', P.DEVICES_CONTROL), false);
  assert.equal(hasPermission('ELHELB_ENGINEER', P.DEVICES_CONTROL), true);
  await assert.rejects(
    systemService.resolveError(support(), 'eB', {}),
    err(404),
  );
  await systemService.resolveError(owner(), 'eA', reqFor(owner()));
  assert.ok(prisma.db.systemError.find(e => e.id === 'eA').resolvedAt);
  await assert.rejects(systemService.resolveError(owner(), 'eA', {}), err(409));
  const a = prisma.db.auditLog.find(l => l.action === 'ERROR_RESOLVED');
  assert.equal(a.siteId, 'siteA');
});

test('Settings page: values only, never a secret', () => {
  const s = systemService.getSettings();
  assert.ok(
    'deviceOfflineMinutes' in s && 'storageDriver' in s && 'mailReady' in s,
  );
  const text = JSON.stringify(s).toLowerCase();
  for (const word of ['secret', 'pass', 'apikey', 'database'])
    assert.ok(!text.includes(word), word);
});

test('all-sites audit log: a member with chosen compounds sees only those; rows carry the compound name', async () => {
  reset();
  prisma.db.auditLog.length = 0;
  prisma.db.auditLog.push(
    {
      id: 'la',
      siteId: 'siteA',
      action: 'GATE_TOGGLED',
      createdAt: new Date(),
    },
    {
      id: 'lb',
      siteId: 'siteB',
      action: 'GATE_TOGGLED',
      createdAt: new Date(),
    },
    { id: 'ln', siteId: null, action: 'TEAM_CREATE', createdAt: new Date() },
  );
  const all = await auditService.getLogs(owner(), {}, 1, 50);
  assert.deepEqual(all.logs.map(l => l.id).sort(), ['la', 'lb', 'ln']);
  const mine = await auditService.getLogs(support(), {}, 1, 50);
  assert.deepEqual(
    mine.logs.map(l => l.id),
    ['la'],
  );
  assert.equal(mine.logs[0].site.name, 'Compound A');
});
