const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { setup, seedWorld } = require('../test-support/world');

const { prisma } = setup();
const healthCheck = require('../src/services/healthCheck.service');
const backupService = require('../src/services/backup.service');
const alertService = require('../src/services/alert.service');

const NOON = new Date('2026-11-22T10:00:00Z');
const NIGHT = new Date('2026-11-22T21:30:00Z');
const ago = (now, min) => new Date(now.getTime() - min * 60000);

const reset = now => {
  for (const k of Object.keys(prisma.db)) prisma.db[k].length = 0;
  seedWorld(prisma);
  prisma.db.machine.push(
    {
      id: 'hot',
      siteId: 'siteA',
      name: 'Pi hot',
      isActive: true,
      lastSeenAt: ago(now, 1),
      cpuTemp: 81,
    },
    {
      id: 'off',
      siteId: 'siteA',
      name: 'Pi off',
      isActive: true,
      lastSeenAt: ago(now, 20),
      cpuTemp: 50,
    },
    {
      id: 'new',
      siteId: 'siteA',
      name: 'Pi new',
      isActive: true,
      lastSeenAt: null,
    },
    {
      id: 'idle',
      siteId: 'siteB',
      name: 'Pi idle',
      isActive: false,
      lastSeenAt: ago(now, 99),
    },
  );
  prisma.db.camera.push(
    {
      id: 'c1',
      siteId: 'siteA',
      machineId: 'hot',
      gateId: 'gateA',
      name: 'Cam 1',
      isEnabled: true,
      lastPlateAt: ago(now, 45),
      createdAt: ago(now, 999),
    },
    {
      id: 'c2',
      siteId: 'siteA',
      machineId: 'hot',
      gateId: 'gateA',
      name: 'Cam 2',
      isEnabled: false,
      lastPlateAt: ago(now, 300),
      createdAt: ago(now, 999),
    },
  );
  alertService.resetQuiet();
};

test('health rules: hot, offline and camera stopped (daytime only); never-connected and switched-off machines ignored', async () => {
  reset(NOON);
  const kinds = (await healthCheck.findProblems(NOON))
    .map(p => `${p.kind}:${p.machineId}`)
    .sort();
  assert.deepEqual(kinds, [
    'CAMERA_STOPPED:hot',
    'MACHINE_HOT:hot',
    'MACHINE_OFFLINE:off',
  ]);
  const camera = (await healthCheck.findProblems(NOON)).find(
    p => p.kind === 'CAMERA_STOPPED',
  );
  assert.equal(camera.gateId, 'gateA');
  assert.match(camera.message, /Main A · GA1 read no plate for 45 minutes/);
  reset(NIGHT);
  assert.ok(
    !(await healthCheck.findProblems(NIGHT)).some(
      p => p.kind === 'CAMERA_STOPPED',
    ),
    'no camera rule at night',
  );
});

test('the job opens each problem once (one email each), keeps it fresh, closes it when it clears; device errors stay', async () => {
  reset(NOON);
  prisma.db.systemError.push({
    id: 'dev',
    siteId: 'siteA',
    machineId: 'hot',
    kind: 'RELAY_FAILED',
    level: 'CRITICAL',
    message: 'x',
    resolvedAt: null,
  });
  const sent = [];
  const real = alertService.notify;
  alertService.notify = (...a) => sent.push(a);
  try {
    assert.deepEqual(await healthCheck.runChecks(NOON), {
      problems: 3,
      opened: 3,
      resolved: 0,
    });
    assert.deepEqual(
      sent.map(s => s[1]),
      ['gateOffline', 'gateOffline', 'gateOffline'],
    );
    const later = new Date(NOON.getTime() + 60000);
    assert.equal((await healthCheck.runChecks(later)).opened, 0);
    assert.equal(sent.length, 3, 'no second email while it stays open');
    assert.ok(
      prisma.db.systemError
        .filter(e => e.kind === 'MACHINE_HOT')
        .every(e => +e.lastSeenAt === +later),
    );

    prisma.db.machine.find(m => m.id === 'hot').cpuTemp = 60;
    prisma.db.machine.find(m => m.id === 'off').lastSeenAt = later;
    prisma.db.camera.find(c => c.id === 'c1').lastPlateAt = later;
    assert.equal((await healthCheck.runChecks(later)).resolved, 3);
    assert.equal(
      prisma.db.systemError.find(e => e.id === 'dev').resolvedAt,
      null,
      'device errors are solved by hand',
    );
  } finally {
    alertService.notify = real;
  }
});

test('backup: every table gzipped, newest N kept, last run shown; a failure is recorded', async () => {
  reset(NOON);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cg-backup-'));
  try {
    const runs = [];
    for (const min of [3, 2, 1])
      runs.push(
        await backupService.runBackup({ now: ago(NOON, min), dir, keep: 2 }),
      );
    assert.ok(runs.every(r => r.ok));
    const files = fs.readdirSync(dir).sort();
    assert.equal(files.length, 2, 'only the newest 2 are kept');
    assert.equal(files.at(-1), runs[2].file);
    const data = JSON.parse(
      zlib.gunzipSync(fs.readFileSync(path.join(dir, files.at(-1)))),
    );
    assert.ok(data.tables.User.length >= 8 && data.tables.Site.length === 2);
    assert.ok(!('BackupRun' in data.tables));

    const blocker = path.join(dir, 'not-a-folder');
    fs.writeFileSync(blocker, 'x');
    const bad = await backupService.runBackup({
      now: NOON,
      dir: blocker,
      keep: 2,
    });
    assert.equal(bad.ok, false);
    const last = await backupService.lastBackup();
    assert.equal(last.ok, false);
    assert.ok(last.error);
    assert.equal(+last.lastOkAt, +ago(NOON, 1));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
