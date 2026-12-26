const prisma = require('../config/prisma');
const ApiError = require('../utils/ApiError');
const config = require('../config/env');
const auditService = require('./audit.service');
const shellyCloud = require('./shellyCloud.service');
const shellyLan = require('./shellyLan.service');
const { requireSite } = require('../utils/scope');
const { dayInfo } = require('../utils/day');
const { PERMISSIONS } = require('../constants/permissions');

const HOUR_MS = 60 * 60 * 1000;
const STALE_MS = 5 * 60 * 1000;
const RANGES = { '24h': 24, '7d': 7, '30d': 30 };
const NOT_FOUND = 'There is no light found with that ID.';
exports.RANGES = Object.keys(RANGES);

const lower = v => String(v ?? '').toLowerCase();
const keyOf = light => `${lower(light.deviceId)}_${light.channel}`;

const audit = (ctx, req, action, entityId, details) =>
  auditService.log({
    userId: ctx.user?.id,
    action,
    entity: 'Light',
    entityId,
    details,
    req,
  });

// A removed light keeps its row (deviceId null) so its energy history stays.
const activeLights = where =>
  prisma.light.findMany({
    where: { ...where, deviceId: { not: null } },
    orderBy: { name: 'asc' },
  });

const findLight = async (siteId, id) => {
  const light = await prisma.light.findFirst({
    where: { id, siteId, deviceId: { not: null } },
  });
  if (!light) throw new ApiError(404, NOT_FOUND);
  return light;
};

const present = (ctx, light) => ({
  id: light.id,
  name: light.name,
  area: light.area,
  isOn: light.isOn,
  online: light.online,
  watts: light.watts,
  metered: light.energyWh !== null,
  schedule: light.schedule?.jobs?.length
    ? { on: light.schedule.on, off: light.schedule.off }
    : null,
  ...(ctx.permissions.includes(PERMISSIONS.LIGHTS_MANAGE)
    ? { deviceId: light.deviceId, channel: light.channel }
    : {}),
});

exports.list = async (ctx, now = new Date()) => {
  const lights = await activeLights({ siteId: requireSite(ctx) });
  const lastReadAt = lights.reduce(
    (last, l) => (l.readAt && (!last || l.readAt > last) ? l.readAt : last),
    null,
  );
  return {
    configured: shellyCloud.isConfigured(),
    lastReadAt,
    stale: lights.length > 0 && !(lastReadAt && now - lastReadAt < STALE_MS),
    lights: lights.map(l => present(ctx, l)),
  };
};

const switchLights = async (lights, on, now) => {
  const failed = await shellyCloud.setSwitches(lights.map(keyOf), on);
  const done = lights.filter(l => !failed.includes(keyOf(l)));
  // readAt moves too, so a reading taken before the switch cannot undo it.
  await prisma.light.updateMany({
    where: { id: { in: done.map(l => l.id) } },
    data: { isOn: on, watts: on ? null : 0, readAt: now },
  });
  return done;
};

exports.setLight = async (ctx, id, on, req, now = new Date()) => {
  const light = await findLight(requireSite(ctx), id);
  if (!light.online) throw new ApiError(409, 'This light is offline.');
  const done = await switchLights([light], on, now);
  if (!done.length) throw new ApiError(502, 'The light did not switch.');
  await audit(ctx, req, on ? 'LIGHT_ON' : 'LIGHT_OFF', id, {
    name: light.name,
    area: light.area,
  });
  return present(ctx, { ...light, isOn: on, watts: on ? null : 0 });
};

exports.setArea = async (ctx, { area, on }, req, now = new Date()) => {
  const all = await activeLights({ siteId: requireSite(ctx), area });
  if (!all.length) throw new ApiError(404, 'There are no lights in this area.');
  const online = all.filter(l => l.online);
  if (!online.length)
    throw new ApiError(409, 'Every light in this area is offline.');
  const done = await switchLights(online, on, now);
  await audit(ctx, req, on ? 'LIGHT_AREA_ON' : 'LIGHT_AREA_OFF', null, {
    area,
    switched: done.map(l => l.name),
    notSwitched: all.filter(l => !done.includes(l)).map(l => l.name),
  });
  return { done: done.length, total: all.length };
};

const readSwitch = (state, channel) => {
  const s = state?.status?.[`switch:${channel}`];
  if (!s) return null;
  return {
    isOn: Boolean(s.output),
    watts: s.apower ?? null,
    energyWh: s.aenergy?.total ?? null,
  };
};

// Every compound's gates: one Shelly account can serve several compounds.
const assertNotGate = async (deviceId, status) => {
  const gates = await prisma.gate.findMany({
    select: { relayEntryId: true, relayExitId: true },
  });
  const relays = [
    ...gates.flatMap(g => [g.relayEntryId, g.relayExitId]),
    config.shellyEntryId,
    config.shellyExitId,
  ]
    .filter(Boolean)
    .map(v => lower(v).split(':')[0]);
  const mine = [deviceId, status?.wifi?.sta_ip, status?.eth?.ip]
    .filter(Boolean)
    .map(lower);
  if (mine.some(v => relays.includes(v)))
    throw new ApiError(
      409,
      'This device opens a gate. It cannot be added as a light.',
    );
};

exports.create = async (ctx, body, req, now = new Date()) => {
  const siteId = requireSite(ctx);
  const deviceId = lower(body.deviceId);
  const { channel, name, area } = body;
  const taken = await prisma.light.findFirst({ where: { deviceId, channel } });
  if (taken)
    throw new ApiError(409, 'This device channel is already used by a light.');
  const states = await shellyCloud.getStates(
    [deviceId],
    [`switch:${channel}`, 'wifi', 'eth'],
  );
  const state = states.find(s => lower(s.id) === deviceId);
  if (!state)
    throw new ApiError(400, 'This device is not in the Shelly account.');
  if (!state.online)
    throw new ApiError(
      409,
      'This device is offline. Bring it online first so it can be checked.',
    );
  const reading = readSwitch(state, channel);
  if (!reading)
    throw new ApiError(400, 'This device has no switch on that channel.');
  await assertNotGate(deviceId, state.status);
  let light;
  try {
    light = await prisma.light.create({
      data: {
        siteId,
        name,
        area,
        deviceId,
        channel,
        online: true,
        readAt: now,
        ...reading,
      },
    });
  } catch (err) {
    if (err?.code === 'P2002')
      throw new ApiError(
        409,
        'This device channel is already used by a light.',
      );
    throw err;
  }
  await audit(ctx, req, 'LIGHT_ADD', light.id, {
    name,
    area,
    deviceId,
    channel,
  });
  return present(ctx, light);
};

exports.update = async (ctx, id, body, req) => {
  const before = await findLight(requireSite(ctx), id);
  const light = await prisma.light.update({ where: { id }, data: body });
  await audit(ctx, req, 'LIGHT_UPDATE', id, {
    before: { name: before.name, area: before.area },
    after: body,
  });
  return present(ctx, light);
};

const timespecOf = ({ at, time, offset }) => {
  if (at === 'time') {
    const [hour, minute] = time.split(':').map(Number);
    return `0 ${minute} ${hour} * * *`;
  }
  if (!offset) return `@${at}`;
  return `@${at}${offset > 0 ? '+' : '-'}${Math.abs(offset)}m`;
};

const isOurJob = (job, ours, channel) =>
  job.id === ours.id &&
  job.timespec === ours.timespec &&
  job.calls?.length === 1 &&
  job.calls[0].method?.toLowerCase() === 'switch.set' &&
  (job.calls[0].params?.id ?? 0) === channel;

// Saves on/off times on the device itself. Jobs made in the Shelly app are never touched:
// only ids we created, still holding the same job, are deleted.
const writeSchedule = async (light, { on, off }, status) => {
  const ip = status?.wifi?.sta_ip || status?.eth?.ip;
  const info = await shellyLan.rpc(ip, 'Shelly.GetDeviceInfo');
  // The address may belong to another device by now, even a gate.
  if (lower(info?.mac) !== lower(light.deviceId))
    throw new ApiError(502, 'Another device answers on its network address.');
  if (on || off) {
    const { location } = await shellyLan.rpc(ip, 'Sys.GetConfig');
    const bySun = [on, off].some(rule => rule && rule.at !== 'time');
    if (bySun ? location?.lat == null || location?.lon == null : !location?.tz)
      throw new ApiError(
        409,
        'Set its location in the Shelly app first, so it knows the time and the sunset.',
      );
  }
  const channel = light.channel;
  const oldJobs = light.schedule?.jobs ?? [];
  const jobs = [];
  const drop = async ours => {
    const list = await shellyLan.rpc(ip, 'Schedule.List');
    for (const job of list?.jobs ?? [])
      if (ours.some(o => isOurJob(job, o, channel)))
        await shellyLan.rpc(ip, 'Schedule.Delete', { id: job.id });
  };
  const save = kept =>
    prisma.light.update({
      where: { id: light.id },
      data: { schedule: { on, off, jobs: kept } },
    });
  try {
    for (const [rule, turnOn] of [
      [on, true],
      [off, false],
    ]) {
      if (!rule) continue;
      const timespec = timespecOf(rule);
      const { id } = await shellyLan.rpc(ip, 'Schedule.Create', {
        enable: true,
        timespec,
        calls: [{ method: 'Switch.Set', params: { id: channel, on: turnOn } }],
      });
      jobs.push({ id, timespec });
    }
    // Old jobs stay listed until they are really gone, so a retry can still delete them.
    await save([...jobs, ...oldJobs]);
  } catch (error) {
    await drop(jobs).catch(() => {});
    throw error;
  }
  if (!oldJobs.length) return;
  await drop(oldJobs);
  await save(jobs);
};

const networkOf = async lights => {
  const ids = [...new Set(lights.map(l => l.deviceId))];
  const states = [];
  for (let i = 0; i < ids.length; i += shellyCloud.MAX_IDS)
    states.push(
      ...(await shellyCloud.getStates(ids.slice(i, i + shellyCloud.MAX_IDS), [
        'wifi',
        'eth',
      ])),
    );
  return new Map(states.map(s => [lower(s.id), s]));
};

// shortcut: two people saving the same area at the same moment can leave a double job, add a lock if that happens.
exports.setSchedule = async (ctx, { area, on, off }, req) => {
  const lights = await activeLights({ siteId: requireSite(ctx), area });
  if (!lights.length)
    throw new ApiError(404, 'There are no lights in this area.');
  const states = await networkOf(lights);
  const failed = [];
  const saveOne = async light => {
    try {
      const state = states.get(lower(light.deviceId));
      if (!state?.online) throw new ApiError(409, 'It is offline.');
      await assertNotGate(light.deviceId, state.status);
      await writeSchedule(light, { on, off }, state.status);
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      failed.push({ name: light.name, reason: error.message });
    }
  };
  // Devices side by side; two channels of one device one after the other.
  await Promise.all(
    [...new Set(lights.map(l => l.deviceId))].map(async deviceId => {
      for (const light of lights)
        if (light.deviceId === deviceId) await saveOne(light);
    }),
  );
  await audit(ctx, req, 'LIGHT_SCHEDULE', null, { area, on, off, failed });
  return {
    done: lights.length - failed.length,
    total: lights.length,
    failed,
  };
};

exports.remove = async (ctx, id, req) => {
  const light = await findLight(requireSite(ctx), id);
  // A dead device must still be removable, so a schedule we cannot delete is only reported.
  let scheduleLeft = false;
  if (light.schedule?.jobs?.length) {
    try {
      const state = (await networkOf([light])).get(lower(light.deviceId));
      await writeSchedule(light, { on: null, off: null }, state?.status);
    } catch {
      scheduleLeft = true;
    }
  }
  await prisma.light.update({ where: { id }, data: { deviceId: null } });
  await audit(ctx, req, 'LIGHT_REMOVE', id, {
    name: light.name,
    area: light.area,
    deviceId: light.deviceId,
    channel: light.channel,
    scheduleLeft,
  });
  return { scheduleLeft };
};

const saveReading = (light, state, now) => {
  const reading = state?.online ? readSwitch(state, light.channel) : null;
  return prisma.$transaction(async tx => {
    // Matching the old readAt makes two polls at once count the energy once.
    const { count } = await tx.light.updateMany({
      where: { id: light.id, readAt: light.readAt },
      data: reading
        ? {
            ...reading,
            energyWh: reading.energyWh ?? light.energyWh,
            online: true,
            readAt: now,
          }
        : { online: false, watts: null, readAt: now },
    });
    if (!count || reading?.energyWh == null || light.energyWh === null) return;
    // A lower counter means it was reset on the device.
    const wh =
      reading.energyWh >= light.energyWh
        ? reading.energyWh - light.energyWh
        : reading.energyWh;
    if (!wh) return;
    // shortcut: after a gap all the energy lands in the current hour, split it over the gap if exact hours matter.
    const hour = new Date(Math.floor(now / HOUR_MS) * HOUR_MS);
    await tx.lightEnergy.upsert({
      where: { lightId_hour: { lightId: light.id, hour } },
      create: { lightId: light.id, siteId: light.siteId, hour, wh },
      update: { wh: { increment: wh } },
    });
  });
};

exports.poll = async (now = new Date()) => {
  if (!shellyCloud.isConfigured()) return { read: 0, failed: 0 };
  const lights = await activeLights({});
  const ids = [...new Set(lights.map(l => l.deviceId))];
  const result = { read: 0, failed: 0 };
  for (let i = 0; i < ids.length; i += shellyCloud.MAX_IDS) {
    const chunk = ids.slice(i, i + shellyCloud.MAX_IDS);
    const mine = lights.filter(l => chunk.includes(l.deviceId));
    try {
      const states = await shellyCloud.getStates(chunk, [
        ...new Set(mine.map(l => `switch:${l.channel}`)),
      ]);
      for (const light of mine) {
        await saveReading(
          light,
          states.find(s => lower(s.id) === light.deviceId),
          now,
        );
        result.read += 1;
      }
    } catch (error) {
      result.failed += mine.length;
      console.error('Reading lights failed:', error.message);
    }
  }
  return result;
};

const barStarts = (range, now) => {
  const n = RANGES[range];
  const back = [...Array(n).keys()].reverse();
  if (range === '24h') {
    const hour = Math.floor(now / HOUR_MS) * HOUR_MS;
    return back.map(i => new Date(hour - i * HOUR_MS));
  }
  // From noon, so a clock change never skips or repeats a day.
  const noon = dayInfo(now).start.getTime() + 12 * HOUR_MS;
  return back.map(i => dayInfo(new Date(noon - i * 24 * HOUR_MS)).start);
};

exports.energy = async (ctx, range, now = new Date()) => {
  const starts = barStarts(range, now);
  const rows = await prisma.lightEnergy.groupBy({
    by: ['hour'],
    where: { siteId: requireSite(ctx), hour: { gte: starts[0] } },
    _sum: { wh: true },
  });
  const bars = starts.map((at, i) => ({
    at,
    wh: rows
      .filter(r => r.hour >= at && (!starts[i + 1] || r.hour < starts[i + 1]))
      .reduce((sum, r) => sum + r._sum.wh, 0),
  }));
  return { range, totalWh: bars.reduce((sum, b) => sum + b.wh, 0), bars };
};
