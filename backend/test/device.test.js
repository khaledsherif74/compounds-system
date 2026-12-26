const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { setup, seedWorld, ctxFor, reqFor } = require('../test-support/world');

const { prisma } = setup();
const deviceService = require('../src/services/device.service');
const healthService = require('../src/services/health.service');
const siteService = require('../src/services/site.service');
const {
  createDeviceAuth,
} = require('../src/middlewares/deviceAuth.middleware');

const reset = () => {
  for (const k of Object.keys(prisma.db)) prisma.db[k].length = 0;
  seedWorld(prisma);
};
const owner = () => ctxFor(prisma, 'elhelbOwner', null);
const support = () => ctxFor(prisma, 'elhelbSupport', null);
const sha = v => crypto.createHash('sha256').update(v).digest('hex');
const NOW = new Date('2026-11-21T12:00:00Z');
const minutesAgo = n => new Date(NOW.getTime() - n * 60_000);

const addMachine = async (siteId = 'siteA', name = 'Main gate PC') => {
  const ctx = owner();
  return deviceService.createMachine(
    ctx,
    siteId,
    { name, deviceType: 'mini-pc' },
    reqFor(ctx),
  );
};

const runAuth = async header => {
  const req = { headers: header ? { authorization: header } : {} };
  let error;
  await createDeviceAuth(prisma)(req, {}, err => {
    error = err;
  });
  return { req, error };
};

test('add machine: key shown once, only its SHA-256 is stored, audited in that compound', async () => {
  reset();
  const { machine, key } = await addMachine();
  assert.match(key, /^cgm_[A-Za-z0-9_-]{40,}$/);
  const row = prisma.db.machine.find(m => m.id === machine.id);
  assert.equal(row.keyHash, sha(key));
  assert.equal(machine.keyHash, undefined);
  assert.ok(!JSON.stringify(prisma.db.auditLog).includes(key));
  const audit = prisma.db.auditLog.find(a => a.action === 'MACHINE_CREATE');
  assert.equal(audit.siteId, 'siteA');
  assert.equal(audit.entityId, machine.id);
});

test('add machine: a member with chosen compounds gets 404 for another compound', async () => {
  reset();
  const ctx = support();
  await assert.rejects(
    deviceService.createMachine(ctx, 'siteB', { name: 'X1' }, reqFor(ctx)),
    e => e.statusCode === 404,
  );
});

test('device key: missing/wrong = 401, switched-off machine = 401, paused compound = 403, good = req.machine', async () => {
  reset();
  const { machine, key } = await addMachine();
  assert.equal((await runAuth()).error.statusCode, 401);
  assert.equal((await runAuth('Bearer cgm_wrong')).error.statusCode, 401);
  const ok = await runAuth(`Bearer ${key}`);
  assert.equal(ok.error, undefined);
  assert.equal(ok.req.machine.id, machine.id);

  prisma.db.site.find(s => s.id === 'siteA').status = 'SUSPENDED';
  assert.equal((await runAuth(`Bearer ${key}`)).error.statusCode, 403);
  prisma.db.site.find(s => s.id === 'siteA').status = 'ACTIVE';
  prisma.db.machine.find(m => m.id === machine.id).isActive = false;
  assert.equal((await runAuth(`Bearer ${key}`)).error.statusCode, 401);
});

test('heartbeat: saves stats; cameras are created once then updated; gate codes only link inside the compound', async () => {
  reset();
  const { machine } = await addMachine();
  const row = prisma.db.machine.find(m => m.id === machine.id);
  const body = {
    version: '2.4.1',
    cpuTemp: 61.5,
    ramPct: 40,
    diskFreePct: 72,
    uptimeSeconds: 3600,
    cameras: [
      {
        key: 'cam1',
        name: 'Main A cam',
        gateCode: 'GA1',
        streaming: true,
        fps: 12,
      },
      { key: 'cam2', name: 'Foreign', gateCode: 'GB1', streaming: false },
    ],
  };
  await deviceService.heartbeat(row, body, NOW);
  await deviceService.heartbeat(
    row,
    { ...body, cameras: [{ ...body.cameras[0], fps: 9 }] },
    NOW,
  );

  assert.equal(row.version, '2.4.1');
  assert.equal(row.lastSeenAt.getTime(), NOW.getTime());
  const cams = prisma.db.camera.filter(c => c.machineId === machine.id);
  assert.equal(cams.length, 2);
  const cam1 = cams.find(c => c.key === 'cam1');
  assert.equal(cam1.fps, 9);
  assert.equal(cam1.gateId, 'gateA');
  assert.equal(cam1.siteId, 'siteA');
  assert.equal(cams.find(c => c.key === 'cam2').gateId, null);
});

test('device errors: a repeat raises the count; a resolved error starts a new row', async () => {
  reset();
  const { machine } = await addMachine();
  const row = prisma.db.machine.find(m => m.id === machine.id);
  const err = {
    level: 'CRITICAL',
    kind: 'CAMERA_OFFLINE',
    message: 'No frames',
    gateCode: 'GA1',
  };
  await deviceService.reportError(row, err, minutesAgo(10));
  await deviceService.reportError(
    row,
    { ...err, message: 'Still no frames' },
    NOW,
  );
  let rows = prisma.db.systemError.filter(e => e.machineId === machine.id);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].count, 2);
  assert.equal(rows[0].message, 'Still no frames');
  assert.equal(rows[0].gateId, 'gateA');
  assert.equal(rows[0].lastSeenAt.getTime(), NOW.getTime());

  rows[0].resolvedAt = NOW;
  await deviceService.reportError(row, err, NOW);
  rows = prisma.db.systemError.filter(e => e.machineId === machine.id);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].count, 2);
  assert.equal(rows[1].count, 1);

  await deviceService.reportError(row, { ...err, gateCode: 'GB1' }, NOW);
  rows = prisma.db.systemError.filter(e => e.machineId === machine.id);
  assert.equal(rows.length, 3);
  assert.equal(rows[2].gateId, null);
});

test('site health: offline after N minutes, problems first, only this compound, scoped by access', async () => {
  reset();
  const a = await addMachine('siteA', 'Main gate PC');
  const b = await addMachine('siteA', 'Staff gate PC');
  await addMachine('siteB', 'B gate PC');
  const rowA = prisma.db.machine.find(m => m.id === a.machine.id);
  const rowB = prisma.db.machine.find(m => m.id === b.machine.id);
  await deviceService.heartbeat(
    rowA,
    { version: '2.4.1', cameras: [{ key: 'c', name: 'cam', streaming: true }] },
    minutesAgo(1),
  );
  await deviceService.heartbeat(rowB, { version: '2.3.0' }, minutesAgo(30));
  await deviceService.reportError(
    rowA,
    { level: 'WARNING', kind: 'SLOW_READ', message: 'slow' },
    minutesAgo(5),
  );
  prisma.db.auditLog.push({
    id: 'f1',
    siteId: 'siteA',
    action: 'LOGIN_FAILED',
    createdAt: minutesAgo(3),
  });
  prisma.db.auditLog.push({
    id: 'f2',
    siteId: 'siteB',
    action: 'LOGIN_FAILED',
    createdAt: minutesAgo(3),
  });

  const h = await healthService.getSiteHealth(owner(), 'siteA', {
    now: NOW,
    offlineMinutes: 5,
  });
  assert.equal(h.site.id, 'siteA');
  assert.deepEqual(h.machines.map(m => [m.name, m.status]).sort(), [
    ['Main gate PC', 'ONLINE'],
    ['Staff gate PC', 'OFFLINE'],
  ]);
  assert.equal(
    h.machines.some(m => 'keyHash' in m),
    false,
  );
  assert.equal(h.cameras.length, 1);
  assert.equal(h.cameras[0].status, 'STREAMING');
  assert.equal(h.errors.length, 1);
  assert.equal(h.security.failedLogins24h, 1);
  assert.deepEqual(h.versions.gateApp.sort(), ['2.3.0', '2.4.1']);
  assert.deepEqual(
    h.problems.map(p => p.level),
    ['CRITICAL', 'WARNING'],
  );

  await assert.rejects(
    healthService.getSiteHealth(support(), 'siteB', {
      now: NOW,
      offlineMinutes: 5,
    }),
    e => e.statusCode === 404,
  );
});

test('all sites list: cameras, version and open errors come from the devices', async () => {
  reset();
  const { machine } = await addMachine('siteA');
  const row = prisma.db.machine.find(m => m.id === machine.id);
  await deviceService.heartbeat(
    row,
    {
      version: '2.4.1',
      cameras: [
        { key: 'c1', name: 'a', streaming: true },
        { key: 'c2', name: 'b', streaming: false },
      ],
    },
    new Date(),
  );
  await deviceService.reportError(
    row,
    { level: 'CRITICAL', kind: 'X', message: 'x' },
    new Date(),
  );
  await deviceService.reportError(
    row,
    { level: 'WARNING', kind: 'OLD', message: 'fixed' },
    new Date(),
  );
  prisma.db.systemError.find(e => e.kind === 'OLD').resolvedAt = new Date();
  const silent = await addMachine('siteA', 'Never seen PC');
  await addMachine('siteB', 'B PC');
  const { sites, problems } = await siteService.getSites(owner());
  const a = sites.find(s => s.id === 'siteA').health;
  assert.equal(a.machinesTotal, 2);
  assert.equal(a.machinesOffline, 1);
  assert.deepEqual(
    problems.map(p => [p.level, p.kind, p.siteName, p.where]),
    [
      ['CRITICAL', 'DEVICE_OFFLINE', 'Compound A', 'Never seen PC'],
      ['CRITICAL', 'DEVICE_OFFLINE', 'Compound B', 'B PC'],
      ['CRITICAL', 'X', 'Compound A', 'Main gate PC'],
    ],
  );
  assert.ok(silent.key);
  const mine = await siteService.getSites(support());
  assert.ok(mine.problems.length > 0);
  assert.ok(mine.problems.every(p => p.siteId === 'siteA'));
  assert.equal(a.camerasOnline, 1);
  assert.equal(a.camerasTotal, 2);
  assert.equal(a.version, '2.4.1');
  assert.equal(a.openErrors, 1);
  const b = sites.find(s => s.id === 'siteB').health;
  assert.equal(b.camerasTotal, 0);
  assert.equal(b.openErrors, 0);
  assert.equal(b.version, null);
});
