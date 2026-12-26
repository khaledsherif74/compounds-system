const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, seedWorld, withOwnerUnits, ctxFor, reqFor } = require('../test-support/world');

const { prisma } = setup();
const gateService = require('../src/services/gate.service');
const vehicleService = require('../src/services/vehicle.service');
const accessLogService = require('../src/services/accessLog.service');
const auditService = require('../src/services/audit.service');

const reset = () => {
  for (const k of Object.keys(prisma.db)) prisma.db[k].length = 0;
  seedWorld(prisma);
};
const mgrA = () => ctxFor(prisma, 'mgrA', 'siteA');
const mgrB = () => ctxFor(prisma, 'mgrB', 'siteB');
const elhelbOnA = () => ctxFor(prisma, 'elhelbOwner', 'siteA');
const notFound = e => e.statusCode === 404;

test('gates: a manager sees only the gates of his compound', async () => {
  reset();
  const { gates, total } = await gateService.getGates(mgrA());
  assert.deepEqual(
    gates.map(g => g.id),
    ['gateA'],
  );
  assert.equal(total, 1);
});

test('gates: a gate of another compound is 404 for get, update, disable and delete', async () => {
  reset();
  const ctx = mgrA();
  await assert.rejects(gateService.getGateById(ctx, 'gateB'), notFound);
  await assert.rejects(
    gateService.updateGate(ctx, 'gateB', { gateName: 'hacked' }, reqFor(ctx)),
    notFound,
  );
  await assert.rejects(
    gateService.setGateActive(ctx, 'gateB', false, reqFor(ctx)),
    notFound,
  );
  await assert.rejects(
    gateService.deleteGate(ctx, 'gateB', reqFor(ctx)),
    notFound,
  );
  const stillThere = prisma.db.gate.find(g => g.id === 'gateB');
  assert.equal(stillThere.gateName, 'Main B');
  assert.equal(stillThere.isActive, true);
});

test('gates: a new gate belongs to the compound of the request, audit row too', async () => {
  reset();
  const ctx = elhelbOnA();
  const gate = await gateService.createGate(
    ctx,
    { gateName: 'New', gateCode: 'GA2', direction: ['In'] },
    reqFor(ctx),
  );
  assert.equal(gate.siteId, 'siteA');
  const log = prisma.db.auditLog.find(l => l.action === 'GATE_CREATE');
  assert.equal(log.siteId, 'siteA');
});

test('gates: gate codes are unique across compounds', async () => {
  reset();
  const ctx = elhelbOnA();
  await assert.rejects(
    gateService.createGate(
      ctx,
      { gateName: 'Dup', gateCode: 'GB1', direction: ['In'] },
      reqFor(ctx),
    ),
    e => e.statusCode === 409,
  );
});

test('gates: Elhelb member without a compound (admin address) cannot add a gate', async () => {
  reset();
  const ctx = ctxFor(prisma, 'elhelbOwner', null);
  await assert.rejects(
    gateService.createGate(
      ctx,
      { gateName: 'X', gateCode: 'GX', direction: ['In'] },
      reqFor(ctx),
    ),
    e => e.statusCode === 400,
  );
});

test('vehicles: list shows only this compound', async () => {
  reset();
  const { vehicles } = await vehicleService.getVehicles(mgrA());
  assert.deepEqual(vehicles.map(v => v.id).sort(), ['carA', 'carBothA']);
});

test('vehicles: an owner sees only his own cars, in this compound only', async () => {
  reset();
  const { vehicles } = await vehicleService.getVehicles(
    ctxFor(prisma, 'ownerBoth', 'siteA'),
  );
  assert.deepEqual(
    vehicles.map(v => v.id),
    ['carBothA'],
  );
});

test('vehicles: other compound = 404 for get, update, status and delete', async () => {
  reset();
  const ctx = mgrA();
  await assert.rejects(vehicleService.getVehicleById(ctx, 'carB'), notFound);
  await assert.rejects(
    vehicleService.updateVehicle(ctx, 'carB', { brand: 'x' }, reqFor(ctx)),
    notFound,
  );
  await assert.rejects(
    vehicleService.setVehicleStatus(ctx, 'carB', 'REJECTED', reqFor(ctx)),
    notFound,
  );
  await assert.rejects(
    vehicleService.deleteVehicle(ctx, 'carB', reqFor(ctx)),
    notFound,
  );
  assert.equal(prisma.db.vehicle.find(v => v.id === 'carB').status, 'APPROVED');
});

test("vehicles: an owner cannot read another owner's car (403)", async () => {
  reset();
  await assert.rejects(
    vehicleService.getVehicleById(ctxFor(prisma, 'ownerBoth', 'siteA'), 'carA'),
    e => e.statusCode === 403,
  );
});

test('vehicles: manager cannot add a car for an owner of another compound', async () => {
  reset();
  const ctx = mgrA();
  await assert.rejects(
    vehicleService.createVehicle(
      ctx,
      {
        vehicleType: 'OWNER',
        ownerId: 'ownerB',
        plateLetters: 'ا ا ا',
        plateNumbers: '9999',
      },
      reqFor(ctx),
    ),
    e => e.statusCode === 400,
  );
});

test('vehicles: new car gets the compound, the manager adds it APPROVED', async () => {
  reset();
  const ctx = mgrA();
  const car = await vehicleService.createVehicle(
    ctx,
    {
      vehicleType: 'OWNER',
      ownerId: 'ownerA',
      plateLetters: 'س ص ع',
      plateNumbers: '4321',
    },
    reqFor(ctx),
  );
  assert.equal(car.siteId, 'siteA');
  assert.equal(car.status, 'APPROVED');
  assert.equal(
    prisma.db.auditLog.find(l => l.action === 'VEHICLE_CREATE').siteId,
    'siteA',
  );
});

test('vehicles: an owner adds his own car as PENDING', async () => {
  reset();
  const ctx = ctxFor(prisma, 'ownerA', 'siteA');
  const car = await vehicleService.createVehicle(
    ctx,
    { vehicleType: 'OWNER', plateLetters: 'س ص ع', plateNumbers: '4321' },
    reqFor(ctx),
  );
  assert.equal(car.status, 'PENDING');
  assert.equal(car.ownerId, 'ownerA');
});

test('vehicles: the car limit comes from the membership of THIS compound', async () => {
  reset();
  const a = mgrA();
  await assert.rejects(
    vehicleService.createVehicle(
      a,
      {
        vehicleType: 'OWNER',
        ownerId: 'ownerBoth',
        plateLetters: 'ن ه و',
        plateNumbers: '7001',
      },
      reqFor(a),
    ),
    e => e.statusCode === 400 && /\(1\)/.test(e.message),
  );
  const b = mgrB();
  const car = await vehicleService.createVehicle(
    b,
    {
      vehicleType: 'OWNER',
      ownerId: 'ownerBoth',
      plateLetters: 'ن ه و',
      plateNumbers: '7002',
    },
    reqFor(b),
  );
  assert.equal(car.siteId, 'siteB');
});

test('vehicles: the same plate may exist in two compounds, not twice in one', async () => {
  reset();
  const a = mgrA();
  await assert.rejects(
    vehicleService.createVehicle(
      a,
      {
        vehicleType: 'OWNER',
        ownerId: 'ownerA',
        plateLetters: 'ا ب ج',
        plateNumbers: '1234',
      },
      reqFor(a),
    ),
    e => e.statusCode === 409,
  );
  const b = mgrB();
  const car = await vehicleService.createVehicle(
    b,
    {
      vehicleType: 'OWNER',
      ownerId: 'ownerB',
      plateLetters: 'ا ب ج',
      plateNumbers: '1234',
    },
    reqFor(b),
  );
  assert.equal(car.siteId, 'siteB');
});

test('vehicles: a database unique clash (old global index) becomes 409, not a crash', async () => {
  reset();
  const realCreate = prisma.vehicle.create;
  prisma.vehicle.create = async () => {
    const err = new Error('Unique constraint failed');
    err.code = 'P2002';
    throw err;
  };
  const ctx = mgrA();
  await assert.rejects(
    vehicleService.createVehicle(
      ctx,
      {
        vehicleType: 'OWNER',
        ownerId: 'ownerA',
        plateLetters: 'م م م',
        plateNumbers: '1000',
      },
      reqFor(ctx),
    ),
    e => e.statusCode === 409,
  );
  prisma.vehicle.create = realCreate;
});

test('vehicles: supervisor cannot add an employee car; manager can', async () => {
  reset();
  const emp = {
    vehicleType: 'EMPLOYEE',
    plateLetters: 'ر ر ر',
    plateNumbers: '3000',
    employeeName: 'Ali',
    employeePhone: '01000000000',
    employeeType: 'Driver',
  };
  const sup = ctxFor(prisma, 'supA', 'siteA');
  await assert.rejects(
    vehicleService.createVehicle(sup, emp, reqFor(sup)),
    e => e.statusCode === 403,
  );
  const m = mgrA();
  const car = await vehicleService.createVehicle(m, emp, reqFor(m));
  assert.equal(car.siteId, 'siteA');
  assert.equal(car.status, 'APPROVED');
});

test('vehicles: count is per compound', async () => {
  reset();
  assert.equal(await vehicleService.getVehiclesCount(mgrA()), 2);
});

test('access logs: only this compound, unit number from the units of this compound', async () => {
  reset();
  withOwnerUnits(prisma);
  const { logs, total } = await accessLogService.getAccessLogs(mgrA(), {});
  assert.equal(total, 2);
  assert.deepEqual(logs.map(l => l.plateNumber).sort(), ['1111', '1234']);
  const both = logs.find(l => l.plateNumber === '1111');
  assert.equal(both.unit, 'A-9');
  const logsB = (await accessLogService.getAccessLogs(mgrB(), {})).logs;
  assert.equal(logsB.find(l => l.plateNumber === '2222').unit, 'B-9');
});

test('access logs: a filter from the query cannot reach another compound', async () => {
  reset();
  const { logs } = await accessLogService.getAccessLogs(mgrA(), {
    vehicleId: 'carB',
  });
  assert.deepEqual(logs, []);
});

test('access logs: manual entry rejects a vehicle of another compound and links only own gates', async () => {
  reset();
  const ctx = mgrA();
  await assert.rejects(
    accessLogService.createAccessLog(ctx, {
      vehicleId: 'carB',
      plateNumber: '5678',
      action: 'ENTRY',
      direction: 'GATE_IN',
    }),
    e => e.statusCode === 400,
  );
  const log = await accessLogService.createAccessLog(ctx, {
    vehicleId: 'carA',
    plateNumber: '1234',
    action: 'ENTRY',
    direction: 'GATE_IN',
    gate: 'GB1',
  });
  assert.equal(log.siteId, 'siteA');
  assert.equal(log.gateId, null);
  assert.equal(log.gateRaw, 'GB1');
  const log2 = await accessLogService.createAccessLog(ctx, {
    vehicleId: 'carA',
    plateNumber: '1234',
    action: 'ENTRY',
    direction: 'GATE_IN',
    gate: 'GA1',
  });
  assert.equal(log2.gateId, 'gateA');
});

test('access logs: an owner sees only logs of his cars in this compound', async () => {
  reset();
  const { logs } = await accessLogService.getMyAccessLogs(
    ctxFor(prisma, 'ownerBoth', 'siteA'),
  );
  assert.deepEqual(
    logs.map(l => l.plateNumber),
    ['1111'],
  );
  const none = await accessLogService.getMyAccessLogs(
    ctxFor(prisma, 'ownerA', 'siteA'),
  );
  assert.deepEqual(
    none.logs.map(l => l.plateNumber),
    ['1234'],
  );
});

test('audit: the row gets the compound from the logged-in user, or from the address', async () => {
  reset();
  await auditService.log({ userId: 'mgrA', action: 'X1', req: reqFor(mgrA()) });
  await auditService.log({
    action: 'X2',
    req: { tenant: { kind: 'site', site: { id: 'siteB' } }, headers: {} },
  });
  await auditService.log({ action: 'X3', req: { headers: {} } });
  await auditService.log({ action: 'X4', siteId: 'siteB' });
  const by = a => prisma.db.auditLog.find(l => l.action === a).siteId;
  assert.equal(by('X1'), 'siteA');
  assert.equal(by('X2'), 'siteB');
  assert.equal(by('X3'), null);
  assert.equal(by('X4'), 'siteB');
});

test('audit: a manager reads only his compound; Elhelb on the admin address reads all', async () => {
  reset();
  const own = await auditService.getLogs(mgrA(), {});
  assert.deepEqual(
    own.logs.map(l => l.id),
    ['auA'],
  );
  const all = await auditService.getLogs(
    ctxFor(prisma, 'elhelbOwner', null),
    {},
  );
  assert.equal(all.total, 2);
});

test('audit: a compound user without a compound is refused', async () => {
  reset();
  await assert.rejects(
    auditService.getLogs({ site: null, isSystemAdmin: false }, {}),
    e => e.statusCode === 400,
  );
});
