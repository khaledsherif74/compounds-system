const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, seedWorld, ctxFor, reqFor } = require('../test-support/world');

const { prisma } = setup();
const fileService = require('../src/services/file.service');
const vehicleService = require('../src/services/vehicle.service');
const anprService = require('../src/services/anpr.service');
const gateService = require('../src/services/gate.service');
const deviceService = require('../src/services/device.service');
const accessLogService = require('../src/services/accessLog.service');

const NAME = '00000000-0000-0000-0000-000000000000.jpg';
const saved = [];
const fakeStorage = {
  save: async ({ siteId, kind }) => {
    saved.push({ siteId, kind });
    return `local:${siteId}/${kind}/${NAME}`;
  },
  locate: value => ({ path: `/x/${value}` }),
};

const reset = () => {
  for (const k of Object.keys(prisma.db)) prisma.db[k].length = 0;
  seedWorld(prisma);
  saved.length = 0;
  fileService.setStorage(fakeStorage);
};
const mgrA = () => ctxFor(prisma, 'mgrA', 'siteA');
const err = code => e => e.statusCode === code;
const keyA = `local:siteA/license/${NAME}`;
const keyB = `local:siteB/license/${NAME}`;

test('files are read only inside their own compound (404 elsewhere)', async () => {
  reset();
  assert.ok((await fileService.locate(mgrA(), keyA)).path);
  await assert.rejects(fileService.locate(mgrA(), keyB), err(404));
  await assert.rejects(
    fileService.locate(ctxFor(prisma, 'elhelbSupport', null), keyB),
    err(404),
  );
  assert.ok(
    await fileService.locate(ctxFor(prisma, 'elhelbOwner', null), keyB),
  );
  await assert.rejects(
    fileService.locate(mgrA(), 'local:../../etc/passwd'),
    err(404),
  );
});

test('a car may only point at license photos of its own compound', async () => {
  reset();
  const ctx = mgrA();
  const body = {
    plateLetters: 'ق ر ش',
    plateNumbers: '777',
    ownerId: 'ownerA',
    brand: 'Kia',
  };
  await assert.rejects(
    vehicleService.createVehicle(
      ctx,
      { ...body, licenseImage: keyB },
      reqFor(ctx),
    ),
    err(400),
  );
  const car = await vehicleService.createVehicle(
    ctx,
    { ...body, licenseImage: keyA, licenseBackImage: keyA },
    reqFor(ctx),
  );
  assert.equal(car.licenseBackImage, keyA);
  await assert.rejects(
    vehicleService.updateVehicle(
      ctx,
      car.id,
      { licenseBackImage: keyB },
      reqFor(ctx),
    ),
    err(400),
  );
  await vehicleService.updateVehicle(
    ctx,
    car.id,
    { licenseImage: 'https://example.com/old.jpg' },
    reqFor(ctx),
  );
});

test('ANPR: the gate photo is stored in the compound of the gate and linked to the event', async () => {
  reset();
  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0]).toString('base64');
  const r = await anprService.detectPlate({
    plate: 'ا ب ج 1234',
    gate: 'GA1',
    imageBase64: `data:image/jpeg;base64,${jpg}`,
  });
  assert.deepEqual(saved, [{ siteId: 'siteA', kind: 'gate-event' }]);
  const log = prisma.db.accessLog.find(l => l.id === r.logId);
  assert.equal(log.imagePath, `local:siteA/gate-event/${NAME}`);
});

test('ANPR: a storage failure never blocks the gate decision', async () => {
  reset();
  fileService.setStorage({
    save: async () => {
      throw new Error('disk full');
    },
    locate: () => ({}),
  });
  const r = await anprService.detectPlate({
    plate: 'ا ب ج 1234',
    gate: 'GA1',
    imageBase64: 'AAAA',
  });
  assert.equal(r.action, 'entry_allowed');
  assert.equal(prisma.db.accessLog.find(l => l.id === r.logId).imagePath, null);
});

test('camera off/on by management: reason required, same state 409, other compound 404, audited, machine told', async () => {
  reset();
  prisma.db.machine.push({
    id: 'mA',
    siteId: 'siteA',
    name: 'PC',
    keyHash: 'h',
    isActive: true,
  });
  prisma.db.camera.push({
    id: 'camA',
    siteId: 'siteA',
    machineId: 'mA',
    gateId: 'gateA',
    key: 'cam1',
    name: 'Camera 1',
    isEnabled: true,
  });
  const ctx = mgrA();
  await assert.rejects(
    gateService.toggleCamera(
      ctx,
      'camA',
      { isEnabled: false, reason: 'no' },
      reqFor(ctx),
    ),
    err(400),
  );
  await gateService.toggleCamera(
    ctx,
    'camA',
    { isEnabled: false, reason: 'Lens broken' },
    reqFor(ctx),
  );
  await assert.rejects(
    gateService.toggleCamera(
      ctx,
      'camA',
      { isEnabled: false, reason: 'Lens broken' },
      reqFor(ctx),
    ),
    err(409),
  );
  await assert.rejects(
    gateService.toggleCamera(
      ctxFor(prisma, 'mgrB', 'siteB'),
      'camA',
      { isEnabled: true, reason: 'Fixed now' },
      reqFor(ctx),
    ),
    err(404),
  );
  assert.ok(
    prisma.db.auditLog.some(
      a => a.action === 'CAMERA_TOGGLED' && a.reason === 'Lens broken',
    ),
  );
  const answer = await deviceService.heartbeat(prisma.db.machine[0], {});
  assert.deepEqual(answer.disabledCameras, ['cam1']);
});

test('gates for management: cameras, machine name, who switched a gate off and why; no relays', async () => {
  reset();
  prisma.db.camera.push({
    id: 'camA',
    siteId: 'siteA',
    gateId: 'gateA',
    key: 'c',
    name: 'Camera 1',
    isEnabled: true,
  });
  const ctx = mgrA();
  await gateService.toggleGate(
    ctx,
    'gateA',
    { isActive: false, reason: 'Barrier repair' },
    reqFor(ctx),
  );
  const { gates } = await gateService.getGates(ctx);
  const g = gates.find(x => x.id === 'gateA');
  assert.deepEqual(
    g.cameras.map(c => c.name),
    ['Camera 1'],
  );
  assert.equal(g.offInfo.reason, 'Barrier repair');
  assert.equal(g.offInfo.by, 'mgrA Test');
  assert.equal('relayEntryId' in g, false);
  assert.equal(typeof g.hasBarrier, 'boolean');
});

test('activity log rows: type owner / tenant / employee / unregistered; one event only in its compound', async () => {
  reset();
  prisma.db.accessLog.push({
    id: 'lu',
    siteId: 'siteA',
    vehicleId: null,
    plateNumber: 'ع س ل 475',
    action: 'DENIED',
    direction: 'GATE_IN',
    createdAt: new Date(),
  });
  const { logs } = await accessLogService.getAccessLogs(mgrA(), {}, 1, 100);
  assert.equal(logs.find(l => l.id === 'lu').personType, 'UNREGISTERED');
  assert.equal(logs.find(l => l.id === 'logA').personType, 'OWNER');
  assert.equal(
    (await accessLogService.getAccessLog(mgrA(), 'lu')).plateNumber,
    'ع س ل 475',
  );
  await assert.rejects(
    accessLogService.getAccessLog(ctxFor(prisma, 'mgrB', 'siteB'), 'lu'),
    err(404),
  );
});

test('routes: upload needs vehicles:create (a profile photo only profile:view, F2); camera switch needs gates:toggle', () => {
  const read = f =>
    require('node:fs').readFileSync(
      require.resolve(`../src/routes/${f}`),
      'utf8',
    );
  assert.match(
    read('file.routes.js'),
    /req\.query\.kind !== 'photo' &&\s*!req\.ctx\.permissions\.includes\(PERMISSIONS\.VEHICLES_CREATE\)/,
  );
  assert.match(
    read('gate.routes.js'),
    /'\/cameras\/:id\/toggle',\s*can\(PERMISSIONS\.GATES_TOGGLE\)/,
  );
});

test('ANPR: a blocked car is denied but its event still points at the car (not "unregistered")', async () => {
  reset();
  const car = prisma.db.vehicle.find(
    v => v.siteId === 'siteA' && v.plateNumbers === '1234',
  );
  car.isBlocked = true;
  const r = await anprService.detectPlate({ plate: 'ا ب ج 1234', gate: 'GA1' });
  assert.equal(r.action, 'denied');
  const log = prisma.db.accessLog.find(l => l.id === r.logId);
  assert.equal(log.vehicleId, car.id);
  assert.equal(log.reason, 'This car is blocked.');
});

test('validation: a car without vehicleType is an owner car (ownerId allowed); employee car still needs employee fields', () => {
  const { createVehicle } = require('../src/validations/vehicle.validation');
  const car = {
    plateLetters: 'ع س ل',
    plateNumbers: '475',
    brand: 'Kia',
    ownerId: '7b0b8a3e-1c1e-4b8a-9b0e-1a2b3c4d5e6f',
  };
  const ok = createVehicle.body.validate(car);
  assert.equal(ok.error, undefined);
  assert.equal(ok.value.vehicleType, 'OWNER');
  assert.ok(
    createVehicle.body.validate({ ...car, vehicleType: 'EMPLOYEE' }).error,
  );
});
