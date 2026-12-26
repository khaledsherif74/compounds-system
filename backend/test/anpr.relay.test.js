const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setup, seedWorld, ctxFor, reqFor } = require('../test-support/world');
const {
  isValidRelayHost,
  RELAY_HOST_RE,
  pickRelay,
} = require('../src/utils/relay');

const { prisma, calls } = setup();
const anprService = require('../src/services/anpr.service');
const gateService = require('../src/services/gate.service');
const { createAnprAuth } = require('../src/middlewares/anprAuth.middleware');

const root = path.join(__dirname, '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const plateA = 'ا ب ج 1234';

const reset = () => {
  for (const k of Object.keys(prisma.db)) prisma.db[k].length = 0;
  calls.shelly.length = 0;
  seedWorld(prisma);
};
const gate = id => prisma.db.gate.find(g => g.id === id);

test('relay host: names, IPs and ip:port are valid', () => {
  for (const v of ['192.168.1.11', 'shelly-1.local', '10.0.0.5:8080', 'abc'])
    assert.equal(isValidRelayHost(v), true, v);
});

test('relay host: anything that could change the URL is refused', () => {
  for (const v of [
    '',
    ' ',
    'a/b',
    'a b',
    'http://x',
    'x?y=1',
    'x#y',
    '@evil.com',
    'evil.com@x',
    '10.0.0.5:99999',
    '10.0.0.5:0',
    '-bad',
    'bad-',
    'x'.repeat(101),
    null,
    undefined,
    42,
  ])
    assert.equal(isValidRelayHost(v), false, String(v));
  assert.ok(RELAY_HOST_RE instanceof RegExp);
});

const env = { envEntry: 'ENV-IN', envExit: 'ENV-OUT' };

test('pickRelay: gate relay wins, channel 0 entry / 1 exit', () => {
  const g = { relayEntryId: 'G-IN', relayExitId: 'G-OUT' };
  assert.deepEqual(pickRelay(g, 'ENTRY', { ...env, singleSite: false }), {
    host: 'G-IN',
    channel: 0,
  });
  assert.deepEqual(pickRelay(g, 'EXIT', { ...env, singleSite: true }), {
    host: 'G-OUT',
    channel: 1,
  });
});

test('pickRelay: no gate relay -> env only while ONE compound exists', () => {
  const g = { relayEntryId: null, relayExitId: '' };
  assert.deepEqual(pickRelay(g, 'ENTRY', { ...env, singleSite: true }), {
    host: 'ENV-IN',
    channel: 0,
  });
  assert.deepEqual(pickRelay(g, 'EXIT', { ...env, singleSite: true }), {
    host: 'ENV-OUT',
    channel: 1,
  });
  assert.equal(pickRelay(g, 'ENTRY', { ...env, singleSite: false }), null);
  assert.equal(pickRelay(null, 'EXIT', { ...env, singleSite: false }), null);
});

test('pickRelay: nothing anywhere = null (never a made-up host)', () => {
  assert.equal(
    pickRelay({}, 'ENTRY', {
      envEntry: '',
      envExit: undefined,
      singleSite: true,
    }),
    null,
  );
});

test('two compounds: each gate fires ONLY its own relay', async () => {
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
  await anprService.detectPlate({
    plate: plateA,
    gate: 'GA1',
    direction: 'entry',
  });
  await anprService.detectPlate({
    plate: plateA,
    gate: 'GB1',
    direction: 'entry',
  });
  assert.deepEqual(calls.shelly, [
    ['RA-IN', 0],
    ['RB-IN', 0],
  ]);
});

test('compound-2 gate without relays never fires the compound-1 (env) relay', async () => {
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
  gate('gateB').relayEntryId = null;
  const r = await anprService.detectPlate({
    plate: plateA,
    gate: 'GB1',
    direction: 'entry',
  });
  assert.equal(r.action, 'entry_allowed');
  assert.equal(r.gateOpened, false);
  assert.match(r.gateError, /relay/i);
  assert.equal(calls.shelly.length, 0);
});

test('old setup (ONE compound), gate without relays: env relay still works', async () => {
  reset();
  prisma.db.site.splice(1, 1);
  gate('gateA').relayEntryId = null;
  gate('gateA').relayExitId = null;
  const r1 = await anprService.detectPlate({ plate: plateA, gate: 'GA1' });
  const r2 = await anprService.detectPlate({
    plate: plateA,
    gate: 'GA1',
    direction: 'exit',
  });
  assert.equal(r1.gateOpened, true);
  assert.equal(r2.gateOpened, true);
  assert.deepEqual(calls.shelly, [
    ['ENTRY', 0],
    ['EXIT', 1],
  ]);
});

test('old setup, no gate code at all: env relay (as before CP4)', async () => {
  reset();
  prisma.db.site.splice(1, 1);
  const r = await anprService.detectPlate({ plate: plateA });
  assert.equal(r.gateOpened, true);
  assert.deepEqual(calls.shelly, [['ENTRY', 0]]);
});

test('a denied car fires no relay, even with relays set', async () => {
  reset();
  const r = await anprService.detectPlate({ plate: 'ز ز ز 9999', gate: 'GA1' });
  assert.equal(r.action, 'denied');
  assert.equal(calls.shelly.length, 0);
});

test('relay failure is reported, not thrown', async () => {
  reset();
  const shelly = require('../src/services/shelly.service');
  const orig = shelly.turnOnForFiveSeconds;
  shelly.turnOnForFiveSeconds = async () => {
    throw new Error('device offline');
  };
  const silent = console.error;
  console.error = () => {};
  try {
    const r = await anprService.detectPlate({ plate: plateA, gate: 'GA1' });
    assert.equal(r.action, 'entry_allowed');
    assert.equal(r.gateOpened, false);
    assert.equal(r.gateError, 'device offline');
  } finally {
    shelly.turnOnForFiveSeconds = orig;
    console.error = silent;
  }
});

test('Elhelb creates a gate with relays; they are saved', async () => {
  reset();
  const ctx = ctxFor(prisma, 'elhelbOwner', 'siteA');
  const g = await gateService.createGate(
    ctx,
    {
      gateName: 'Back',
      gateCode: 'GA9',
      direction: ['In'],
      relayEntryId: ' 192.168.7.5 ',
      relayExitId: '',
    },
    reqFor(ctx),
  );
  assert.equal(g.relayEntryId, '192.168.7.5');
  assert.equal(g.relayExitId, null);
  assert.equal(gate(g.id).siteId, 'siteA');
});

test('create/update with a bad relay host: 400, nothing saved', async () => {
  reset();
  const ctx = ctxFor(prisma, 'elhelbOwner', 'siteA');
  const before = prisma.db.gate.length;
  await assert.rejects(
    gateService.createGate(
      ctx,
      {
        gateName: 'X',
        gateCode: 'GA8',
        direction: ['In'],
        relayEntryId: 'evil.com/x?',
      },
      reqFor(ctx),
    ),
    e => e.statusCode === 400,
  );
  assert.equal(prisma.db.gate.length, before);
  await assert.rejects(
    gateService.updateGate(ctx, 'gateA', { relayExitId: 'a b' }, reqFor(ctx)),
    e => e.statusCode === 400,
  );
  assert.equal(gate('gateA').relayExitId, 'RA-OUT');
});

test('update: set a relay, clear a relay with null', async () => {
  reset();
  const ctx = ctxFor(prisma, 'elhelbOwner', 'siteA');
  await gateService.updateGate(
    ctx,
    'gateA',
    { relayEntryId: '10.1.1.1:8080', relayExitId: null },
    reqFor(ctx),
  );
  assert.equal(gate('gateA').relayEntryId, '10.1.1.1:8080');
  assert.equal(gate('gateA').relayExitId, null);
});

test('manager does NOT see relay hosts (list, one gate, toggle result)', async () => {
  reset();
  const ctx = ctxFor(prisma, 'mgrA', 'siteA');
  const { gates } = await gateService.getGates(ctx);
  assert.ok(gates.length > 0);
  for (const g of gates) {
    assert.equal('relayEntryId' in g, false);
    assert.equal('relayExitId' in g, false);
  }
  const one = await gateService.getGateById(ctx, 'gateA');
  assert.equal('relayEntryId' in one, false);
  const t = await gateService.toggleGate(
    ctx,
    'gateA',
    { isActive: false, reason: 'Barrier broken' },
    reqFor(ctx),
  );
  assert.equal('relayExitId' in t, false);
  assert.equal(gate('gateA').relayEntryId, 'RA-IN', 'stored value untouched');
});

test('Elhelb sees relay hosts', async () => {
  reset();
  const ctx = ctxFor(prisma, 'elhelbOwner', 'siteA');
  const one = await gateService.getGateById(ctx, 'gateA');
  assert.equal(one.relayEntryId, 'RA-IN');
  const { gates } = await gateService.getGates(ctx);
  assert.equal(gates[0].relayExitId, 'RA-OUT');
});

test('manager cannot send relay fields in an update (no gates:manage)', () => {
  const routes = read('src/routes/gate.routes.js');
  assert.match(routes, /GATES_MANAGE/);
});

test('schema + migration: Gate.relayEntryId / relayExitId (nullable VARCHAR)', () => {
  const schema = read('prisma/schema.prisma');
  const body = schema.match(/model Gate \{([\s\S]*?)^\}/m)[1];
  assert.match(body, /^\s*relayEntryId\s+String\?/m);
  assert.match(body, /^\s*relayExitId\s+String\?/m);
  const dirs = fs
    .readdirSync(path.join(root, 'prisma/migrations'), { withFileTypes: true })
    .filter(d => d.isDirectory() && d.name.endsWith('_gate_relays'));
  assert.equal(dirs.length, 1);
  const sql = read(`prisma/migrations/${dirs[0].name}/migration.sql`);
  assert.match(sql, /ALTER TABLE `gates`/);
  assert.match(sql, /ADD COLUMN `relayEntryId` VARCHAR\(191\) NULL/);
  assert.match(sql, /ADD COLUMN `relayExitId` VARCHAR\(191\) NULL/);
});

test('gate validation uses the same host pattern as the service', () => {
  const v = read('src/validations/gate.validation.js');
  assert.match(v, /relayEntryId/);
  assert.match(v, /relayExitId/);
  assert.match(v, /RELAY_HOST_RE/);
});

const runAuth = (mw, headers) => {
  let err = null;
  mw({ headers }, {}, e => {
    err = e || null;
  });
  return err;
};

test('anprAuth optional + no key configured: open (old behaviour)', () => {
  const mw = createAnprAuth({ anprApiKey: '' }, { optional: true });
  assert.equal(runAuth(mw, {}), null);
});

test('anprAuth optional + key configured: key required', () => {
  const mw = createAnprAuth({ anprApiKey: 'secret-key' }, { optional: true });
  assert.equal(runAuth(mw, {}).statusCode, 401);
  assert.equal(runAuth(mw, { authorization: 'Bearer nope' }).statusCode, 401);
  assert.equal(
    runAuth(mw, { authorization: 'Basic secret-key' }).statusCode,
    401,
  );
  assert.equal(runAuth(mw, { authorization: 'Bearer secret-key' }), null);
});

test('anprAuth strict (default) + no key configured: 500, never open', () => {
  const mw = createAnprAuth({ anprApiKey: '' });
  assert.equal(runAuth(mw, {}).statusCode, 500);
});

test('anprAuth: key of a different length does not crash', () => {
  const mw = createAnprAuth({ anprApiKey: 'secret-key' }, { optional: true });
  assert.equal(runAuth(mw, { authorization: 'Bearer s' }).statusCode, 401);
  assert.equal(
    runAuth(mw, { authorization: 'Bearer ' + 'x'.repeat(500) }).statusCode,
    401,
  );
});

test('anpr route uses the opt-in key check', () => {
  const r = read('src/routes/anpr.routes.js');
  assert.match(r, /router\.use\(anprAuth\(\{ optional: true \}\)\)/);
});
