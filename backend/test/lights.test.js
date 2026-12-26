const test = require('node:test');
const assert = require('node:assert/strict');
const {
  setup,
  seedWorld,
  ctxFor,
  reqFor,
  stub,
} = require('../test-support/world');
const ApiError = require('../src/utils/ApiError');
const { permissionsFor } = require('../src/constants/permissions');

const { prisma, calls } = setup();
const shelly = { states: {}, sent: [], failed: [] };
stub('services/shellyCloud.service', {
  MAX_IDS: 10,
  isConfigured: () => true,
  getStates: async ids => ids.map(id => shelly.states[id]).filter(Boolean),
  setSwitches: async (keys, on) => {
    shelly.sent.push({ keys, on });
    return shelly.failed;
  },
});
const lan = {};
const lanDevice = (id, extra = {}) => {
  lan[id] = {
    jobs: [],
    next: 5,
    location: { lat: 30, lon: 31, tz: 'Africa/Cairo' },
    ...extra,
  };
  shelly.states[id].status.wifi.sta_ip = `ip-${id}`;
};
stub('services/shellyLan.service', {
  rpc: async (ip, method, params) => {
    const id = ip.replace('ip-', '');
    const d = lan[id];
    if (!d) throw new ApiError(502, 'unreachable');
    if (method === 'Shelly.GetDeviceInfo')
      return { mac: (d.answersAs ?? id).toUpperCase() };
    if (method === 'Sys.GetConfig') return { location: d.location };
    if (method === 'Schedule.List') return { jobs: [...d.jobs] };
    if (method === 'Schedule.Delete')
      d.jobs = d.jobs.filter(j => j.id !== params.id);
    if (method === 'Schedule.Create') {
      if (d.jobs.length >= (d.maxJobs ?? 20))
        throw new ApiError(502, 'Too many jobs');
      d.jobs.push({ id: d.next, ...params });
      return { id: d.next++ };
    }
    return null;
  },
});
const lights = require('../src/services/light.service');

const T0 = new Date('2026-12-24T18:10:00Z');
const at = minutes => new Date(+T0 + minutes * 60000);
const err = code => e => e.statusCode === code;
const mgrA = () => ctxFor(prisma, 'mgrA', 'siteA');
const mgrB = () => ctxFor(prisma, 'mgrB', 'siteB');
const admin = () => ctxFor(prisma, 'elhelbOwner', 'siteA');
const device = (id, { on = true, watts = 60, total = 100, ip } = {}) => ({
  id,
  online: 1,
  status: {
    'switch:0': { output: on, apower: watts, aenergy: { total } },
    wifi: { sta_ip: ip ?? '192.168.1.50' },
  },
});
const add = async (deviceId, name, area = 'Street') => {
  shelly.states[deviceId] ??= device(deviceId);
  const ctx = admin();
  return lights.create(
    ctx,
    { deviceId, channel: 0, name, area },
    reqFor(ctx),
    T0,
  );
};
const reset = () => {
  for (const k of Object.keys(prisma.db)) prisma.db[k].length = 0;
  Object.assign(shelly, { states: {}, sent: [], failed: [] });
  for (const k of Object.keys(lan)) delete lan[k];
  calls.shelly.length = 0;
  seedWorld(prisma);
};

test('rights: residents and guards see no lights, only Elhelb adds them', () => {
  const has = (role, p) => permissionsFor(role).includes(p);
  for (const role of ['OWNER', 'TENANT', 'HOUSEHOLD', 'GUARD'])
    assert.equal(has(role, 'lights:view'), false, role);
  for (const role of ['SUPERVISOR', 'MANAGER'])
    assert.equal(has(role, 'lights:control'), true, role);
  assert.equal(has('OFFICE', 'lights:control'), false);
  assert.equal(has('MANAGER', 'lights:manage'), false);
  assert.equal(has('ELHELB_ENGINEER', 'lights:manage'), true);
});

test('a gate relay can never be added as a light, by id or by network address', async () => {
  reset();
  prisma.db.gate[0].relayEntryId = '192.168.1.11:80';
  prisma.db.gate[0].relayExitId = 'ABCDEF';
  shelly.states.aaaa11 = device('aaaa11', { ip: '192.168.1.11' });
  await assert.rejects(add('aaaa11', 'Gate relay'), err(409));
  await assert.rejects(add('abcdef', 'Gate relay'), err(409));
  prisma.db.gate.find(g => g.siteId === 'siteB').relayEntryId = 'BBBB99';
  await assert.rejects(add('bbbb99', 'Other compound gate'), err(409));
  assert.equal(prisma.db.light.length, 0);
});

test('add: unknown, offline, wrong channel and already used devices are refused', async () => {
  reset();
  const ctx = admin();
  const make = body =>
    lights.create(
      ctx,
      { channel: 0, name: 'L', area: 'A', ...body },
      reqFor(ctx),
    );
  await assert.rejects(make({ deviceId: 'nope11' }), err(400));
  shelly.states.dead11 = { ...device('dead11'), online: 0 };
  await assert.rejects(make({ deviceId: 'dead11' }), err(409));
  shelly.states.cafe11 = device('cafe11');
  await assert.rejects(make({ deviceId: 'cafe11', channel: 3 }), err(400));
  await make({ deviceId: 'CAFE11' });
  await assert.rejects(make({ deviceId: 'cafe11' }), err(409));
});

test('switching: own compound only, offline refused, audited', async () => {
  reset();
  const light = await add('aaaa11', 'North');
  await assert.rejects(
    lights.setLight(mgrB(), light.id, false, reqFor(mgrB())),
    err(404),
  );
  assert.equal(shelly.sent.length, 0);
  const off = await lights.setLight(
    mgrA(),
    light.id,
    false,
    reqFor(mgrA()),
    at(1),
  );
  assert.equal(off.isOn, false);
  assert.deepEqual(shelly.sent, [{ keys: ['aaaa11_0'], on: false }]);
  assert.ok(prisma.db.auditLog.some(a => a.action === 'LIGHT_OFF'));
  assert.equal(off.deviceId, undefined, 'managers never get the device id');
  prisma.db.light[0].online = false;
  await assert.rejects(
    lights.setLight(mgrA(), light.id, true, reqFor(mgrA())),
    err(409),
  );
  assert.equal(calls.shelly.length, 0, 'the gate relay code is never used');
});

test('area: only its online lights; one that fails stays as it was', async () => {
  reset();
  await add('aaaa11', 'North');
  await add('bbbb22', 'South');
  await add('cccc33', 'Garden path', 'Garden');
  shelly.failed = ['bbbb22_0'];
  const r = await lights.setArea(
    mgrA(),
    { area: 'Street', on: false },
    reqFor(mgrA()),
    at(1),
  );
  assert.deepEqual(r, { done: 1, total: 2 });
  assert.deepEqual(shelly.sent[0].keys.sort(), ['aaaa11_0', 'bbbb22_0']);
  const on = Object.fromEntries(prisma.db.light.map(l => [l.name, l.isOn]));
  assert.deepEqual(on, { North: false, South: true, 'Garden path': true });
});

test('energy: counts the difference once, survives a counter reset, per compound', async () => {
  reset();
  await add('aaaa11', 'North');
  shelly.states.aaaa11 = device('aaaa11', { total: 130 });
  await Promise.all([lights.poll(at(1)), lights.poll(at(1))]);
  assert.equal(prisma.db.lightEnergy[0].wh, 30);
  shelly.states.aaaa11 = device('aaaa11', { total: 5 });
  await lights.poll(at(2));
  assert.equal(prisma.db.lightEnergy[0].wh, 35);
  shelly.states.aaaa11 = device('aaaa11', { total: 15 });
  await lights.poll(at(60));
  const day = await lights.energy(mgrA(), '24h', at(61));
  assert.equal(day.bars.length, 24);
  assert.equal(day.totalWh, 45);
  assert.deepEqual(
    day.bars.slice(-2).map(b => b.wh),
    [35, 10],
  );
  for (const range of ['7d', '30d']) {
    const r = await lights.energy(mgrA(), range, at(61));
    assert.equal(r.totalWh, 45);
    assert.equal(r.bars.at(-1).wh, 45);
  }
  assert.equal((await lights.energy(mgrB(), '24h', at(61))).totalWh, 0);
});

test('a light Shelly cannot reach is offline and keeps its energy counter', async () => {
  reset();
  await add('aaaa11', 'North');
  shelly.states.aaaa11 = { ...shelly.states.aaaa11, online: 0 };
  await lights.poll(at(1));
  const { lights: list } = await lights.list(mgrA(), at(2));
  assert.equal(list[0].online, false);
  assert.equal(list[0].watts, null);
  assert.equal(prisma.db.light[0].energyWh, 100);
  assert.equal((await lights.list(mgrA(), at(2))).stale, false);
  assert.equal((await lights.list(mgrA(), at(30))).stale, true);
});

test('a reading that started before a switch does not undo it', async () => {
  reset();
  const light = await add('aaaa11', 'North');
  const poll = lights.poll(at(2));
  await lights.setLight(mgrA(), light.id, false, reqFor(mgrA()), at(1));
  await poll;
  assert.equal(prisma.db.light[0].isOn, false);
});

test('remove: gone from the list, energy history stays, device can be added again', async () => {
  reset();
  const light = await add('aaaa11', 'North');
  shelly.states.aaaa11 = device('aaaa11', { total: 120 });
  await lights.poll(at(1));
  await lights.remove(admin(), light.id, reqFor(admin()));
  assert.equal((await lights.list(mgrA())).lights.length, 0);
  assert.equal((await lights.energy(mgrA(), '24h', at(2))).totalWh, 20);
  await add('aaaa11', 'North again');
  assert.equal((await lights.list(mgrA())).lights.length, 1);
});

const SUN = {
  on: { at: 'sunset', offset: 15 },
  off: { at: 'time', time: '05:30' },
};
const saveSchedule = body =>
  lights.setSchedule(mgrA(), { area: 'Street', ...body }, reqFor(mgrA()));
const specs = id => lan[id].jobs.map(j => j.timespec);

test('schedule: saved on each device, replaced without touching jobs made in the Shelly app', async () => {
  reset();
  await add('aaaa11', 'North');
  lanDevice('aaaa11');
  const own = {
    id: 1,
    timespec: '@sunset+15m',
    calls: [{ method: 'Switch.Set', params: { id: 0, on: true } }],
  };
  lan.aaaa11.jobs.push(own);
  assert.deepEqual(await saveSchedule(SUN), { done: 1, total: 1, failed: [] });
  assert.deepEqual(specs('aaaa11'), [
    '@sunset+15m',
    '@sunset+15m',
    '0 30 5 * * *',
  ]);
  const [light] = (await lights.list(mgrA())).lights;
  assert.deepEqual(light.schedule, SUN);

  await saveSchedule({ on: { at: 'sunset', offset: -30 }, off: null });
  assert.deepEqual(specs('aaaa11'), ['@sunset+15m', '@sunset-30m']);
  await saveSchedule({ on: null, off: null });
  assert.deepEqual(lan.aaaa11.jobs, [own]);
  assert.equal((await lights.list(mgrA())).lights[0].schedule, null);
});

test('schedule: a changed address, no location or an unreachable light is reported, others are saved', async () => {
  reset();
  await add('aaaa11', 'North');
  await add('bbbb22', 'Wrong device');
  await add('cccc33', 'No location');
  await add('dddd44', 'Unreachable');
  lanDevice('aaaa11');
  lanDevice('bbbb22', { answersAs: 'ffff66' });
  lanDevice('cccc33', { location: { lat: null, lon: null, tz: 'x' } });
  const r = await saveSchedule(SUN);
  assert.equal(r.done, 1);
  assert.deepEqual(r.failed.map(f => f.name).sort(), [
    'No location',
    'Unreachable',
    'Wrong device',
  ]);
  assert.equal(lan.bbbb22.jobs.length, 0);
  await assert.rejects(
    lights.setSchedule(mgrB(), { area: 'Street', ...SUN }, reqFor(mgrB())),
    err(404),
  );
});

test('schedule: when the second job fails the first is taken back', async () => {
  reset();
  await add('aaaa11', 'North');
  lanDevice('aaaa11', { maxJobs: 1 });
  assert.equal((await saveSchedule(SUN)).done, 0);
  assert.deepEqual(lan.aaaa11.jobs, []);
  assert.equal((await lights.list(mgrA())).lights[0].schedule, null);
});

test('remove: takes its schedule off the device, or says it is still there', async () => {
  reset();
  const north = await add('aaaa11', 'North');
  const south = await add('bbbb22', 'South');
  lanDevice('aaaa11');
  lanDevice('bbbb22');
  await saveSchedule(SUN);
  const gone = await lights.remove(admin(), north.id, reqFor(admin()));
  assert.deepEqual(gone, { scheduleLeft: false });
  assert.deepEqual(lan.aaaa11.jobs, []);
  delete lan.bbbb22;
  const left = await lights.remove(admin(), south.id, reqFor(admin()));
  assert.deepEqual(left, { scheduleLeft: true });
});
