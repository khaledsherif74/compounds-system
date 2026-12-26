const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { setup, seedWorld, ctxFor, reqFor } = require('../test-support/world');

const { prisma } = setup();
const machineService = require('../src/services/machine.service');

const NOW = new Date('2026-11-21T12:00:00Z');
const ago = min => new Date(NOW.getTime() - min * 60_000);
const sha = v => crypto.createHash('sha256').update(v).digest('hex');
const reset = () => {
  for (const k of Object.keys(prisma.db)) prisma.db[k].length = 0;
  seedWorld(prisma);
  prisma.db.machine.push(
    {
      id: 'm1',
      siteId: 'siteA',
      name: 'A main',
      keyHash: 'h1',
      isActive: true,
      lastSeenAt: ago(1),
      version: '2.4.1',
    },
    {
      id: 'm2',
      siteId: 'siteA',
      name: 'A staff',
      keyHash: 'h2',
      isActive: true,
      lastSeenAt: ago(30),
    },
    {
      id: 'm3',
      siteId: 'siteB',
      name: 'B main',
      keyHash: 'h3',
      isActive: true,
      lastSeenAt: ago(1),
    },
  );
  prisma.db.gate.find(g => g.id === 'gateA').machineId = 'm1';
  prisma.db.systemError.push({
    id: 'e1',
    siteId: 'siteB',
    machineId: 'm3',
    kind: 'X',
    level: 'WARNING',
    resolvedAt: null,
  });
};
const owner = () => ctxFor(prisma, 'elhelbOwner', null);
const support = () => ctxFor(prisma, 'elhelbSupport', null);
const opts = { now: NOW, offlineMinutes: 5 };

test('all machines: site, gate, status, needs attention (offline or open errors), never the key hash', async () => {
  reset();
  const list = await machineService.listMachines(owner(), opts);
  const by = id => list.find(m => m.id === id);
  assert.equal(list.length, 3);
  assert.equal(by('m1').siteName, 'Compound A');
  assert.deepEqual(by('m1').gates, ['Main A · GA1']);
  assert.equal(by('m1').status, 'ONLINE');
  assert.equal(by('m2').status, 'OFFLINE');
  assert.equal(by('m2').needsAttention, true);
  assert.equal(by('m3').needsAttention, true);
  assert.equal(by('m1').needsAttention, false);
  assert.ok(list.every(m => !('keyHash' in m)));
});

test('all machines: chosen-sites member sees only his compounds; archived/deleted compounds are left out', async () => {
  reset();
  assert.deepEqual(
    (await machineService.listMachines(support(), opts)).map(m => m.id).sort(),
    ['m1', 'm2'],
  );
  prisma.db.site.find(s => s.id === 'siteB').status = 'ARCHIVED';
  assert.deepEqual(
    (await machineService.listMachines(owner(), opts)).map(m => m.id).sort(),
    ['m1', 'm2'],
  );
});

test('new key: old key stops, new key shown once (only its hash stored), audited in the compound', async () => {
  reset();
  const ctx = owner();
  const { key } = await machineService.newKey(ctx, 'm2', reqFor(ctx));
  const row = prisma.db.machine.find(m => m.id === 'm2');
  assert.equal(row.keyHash, sha(key));
  assert.notEqual(row.keyHash, 'h2');
  const audit = prisma.db.auditLog.find(a => a.action === 'MACHINE_NEW_KEY');
  assert.equal(audit.siteId, 'siteA');
  assert.ok(!JSON.stringify(audit).includes(key));
});

test('update: rename and switch off, audited; another compound for a chosen-sites member = 404', async () => {
  reset();
  const ctx = owner();
  const m = await machineService.updateMachine(
    ctx,
    'm2',
    { name: 'Staff PC', isActive: false },
    reqFor(ctx),
  );
  assert.equal(m.name, 'Staff PC');
  assert.equal(m.isActive, false);
  assert.equal('keyHash' in m, false);
  assert.ok(
    prisma.db.auditLog.some(
      a => a.action === 'MACHINE_UPDATE' && a.siteId === 'siteA',
    ),
  );
  await assert.rejects(
    machineService.updateMachine(
      support(),
      'm3',
      { name: 'x' },
      reqFor(support()),
    ),
    e => e.statusCode === 404,
  );
});

test('routes: list = sites:view, changes = devices:control', () => {
  const src = require('node:fs').readFileSync(
    require.resolve('../src/routes/machine.routes.js'),
    'utf8',
  );
  assert.match(src, /router\.get\(\s*'\/',\s*can\(PERMISSIONS\.SITES_VIEW\)/);
  assert.match(
    src,
    /router\.patch\(\s*'\/:id',\s*can\(PERMISSIONS\.DEVICES_CONTROL\)/,
  );
  assert.match(
    src,
    /router\.post\(\s*'\/:id\/new-key',\s*can\(PERMISSIONS\.DEVICES_CONTROL\)/,
  );
});
