const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, seedWorld, ctxFor, reqFor } = require('../test-support/world');

const { prisma, calls } = setup();
const vehicleService = require('../src/services/vehicle.service');
const anprService = require('../src/services/anpr.service');

const reset = () => {
  for (const k of Object.keys(prisma.db)) prisma.db[k].length = 0;
  seedWorld(prisma);
  calls.shelly.length = 0;
};
const mgrA = () => ctxFor(prisma, 'mgrA', 'siteA');
const mgrB = () => ctxFor(prisma, 'mgrB', 'siteB');
const err = code => e => e.statusCode === code;
const plate = { plateLetters: 'ق ر ش', plateNumbers: '777' };
const read = gate =>
  anprService.detectPlate({ plate: 'ق ر ش 777', gate, direction: 'entry' });

const addTenant = () => {
  prisma.db.user.push({
    id: 'ten',
    firstName: 'Tarek',
    lastName: 'T',
    phone: '01055500011',
    isActive: true,
  });
  prisma.db.membership.push({
    id: 'm-ten',
    userId: 'ten',
    siteId: 'siteA',
    role: 'TENANT',
    isActive: true,
    maxVehicles: null,
  });
  prisma.db.unit.push({ id: 'unit-A1', siteId: 'siteA', code: 'A-1', ownerId: 'ownerA' });
  prisma.db.tenancy.push({ id: 't-ten', siteId: 'siteA', unitId: 'unit-A1', tenantId: 'ten', status: 'ACTIVE' });
};

test('plate is unique per compound: same plate in another compound is fine, twice in one = 409', async () => {
  reset();
  await vehicleService.createVehicle(
    mgrA(),
    { ...plate, ownerId: 'ownerA', brand: 'Kia', color: 'Grey' },
    reqFor(mgrA()),
  );
  await vehicleService.createVehicle(
    mgrB(),
    { ...plate, ownerId: 'ownerB', brand: 'Kia', color: 'Grey' },
    reqFor(mgrB()),
  );
  await assert.rejects(
    vehicleService.createVehicle(
      mgrA(),
      {
        ...plate,
        vehicleType: 'EMPLOYEE',
        employeeName: 'Dup',
        employeePhone: '01000000000',
        employeeType: 'Driver',
      },
      reqFor(mgrA()),
    ),
    err(409),
  );
});

test('a tenant adds his own car: waits for approval, sees only his own cars', async () => {
  reset();
  addTenant();
  const ctx = ctxFor(prisma, 'ten', 'siteA');
  const car = await vehicleService.createVehicle(
    ctx,
    { ...plate, brand: 'Kia' },
    reqFor(ctx),
  );
  assert.equal(car.status, 'PENDING');
  assert.equal(car.ownerId, 'ten');
  const { vehicles } = await vehicleService.getVehicles(ctx);
  assert.deepEqual(
    vehicles.map(v => v.id),
    [car.id],
  );
});

test('management list: who owns each car (owner or tenant) and the unit', async () => {
  reset();
  addTenant();
  const ctx = mgrA();
  await vehicleService.createVehicle(
    ctx,
    { ...plate, ownerId: 'ten', brand: 'Kia' },
    reqFor(ctx),
  );
  const { vehicles } = await vehicleService.getVehicles(ctx, { limit: 100 });
  const tenantCar = vehicles.find(v => v.ownerId === 'ten');
  assert.equal(tenantCar.ownerRole, 'TENANT');
  assert.equal(tenantCar.unitCode, 'A-1');
  assert.equal(vehicles.find(v => v.id === 'carA').ownerRole, 'OWNER');
});

test('block: refused at every gate until unblocked; audited; another compound = 404', async () => {
  reset();
  const ctx = mgrA();
  const car = await vehicleService.createVehicle(
    ctx,
    { ...plate, ownerId: 'ownerA', brand: 'Kia' },
    reqFor(ctx),
  );
  assert.equal((await read('GA1')).action, 'entry_allowed');
  await vehicleService.setAccess(ctx, car.id, { isBlocked: true }, reqFor(ctx));
  const denied = await read('GA1');
  assert.equal(denied.action, 'denied');
  assert.equal(denied.reason, 'This car is blocked.');
  await vehicleService.setAccess(
    ctx,
    car.id,
    { isBlocked: false },
    reqFor(ctx),
  );
  assert.equal((await read('GA1')).action, 'entry_allowed');
  assert.ok(prisma.db.auditLog.some(a => a.action === 'VEHICLE_BLOCK'));
  assert.ok(prisma.db.auditLog.some(a => a.action === 'VEHICLE_UNBLOCK'));
  await assert.rejects(
    vehicleService.setAccess(
      mgrB(),
      car.id,
      { isBlocked: true },
      reqFor(mgrB()),
    ),
    err(404),
  );
});

test('employee: hours and model saved, approved at once; turned off = refused at the gate', async () => {
  reset();
  const ctx = mgrA();
  const emp = await vehicleService.createVehicle(
    ctx,
    {
      ...plate,
      vehicleType: 'EMPLOYEE',
      employeeName: 'Abbas Helmy',
      employeePhone: '01011122233',
      employeeType: 'Engineer',
      employeeHours: 'Sun-Thu 9:00-17:00',
      model: 'Tipo',
      brand: 'Fiat',
      color: 'White',
    },
    reqFor(ctx),
  );
  assert.equal(emp.status, 'APPROVED');
  assert.equal(emp.employeeHours, 'Sun-Thu 9:00-17:00');
  assert.equal(emp.model, 'Tipo');
  assert.equal((await read('GA1')).action, 'entry_allowed');
  await vehicleService.setAccess(ctx, emp.id, { isActive: false }, reqFor(ctx));
  const denied = await read('GA1');
  assert.equal(denied.action, 'denied');
  assert.equal(denied.reason, 'This employee is turned off.');
  assert.ok(prisma.db.auditLog.some(a => a.action === 'EMPLOYEE_OFF'));
});

test('deleting a car keeps its old gate events', async () => {
  reset();
  const ctx = mgrA();
  const before = prisma.db.accessLog.filter(l => l.vehicleId === 'carA').length;
  assert.ok(before > 0);
  await vehicleService.deleteVehicle(ctx, 'carA', reqFor(ctx));
  const schema = require('node:fs').readFileSync(
    require.resolve('../prisma/schema.prisma'),
    'utf8',
  );
  assert.match(
    schema,
    /vehicle\s+Vehicle\?\s+@relation\(fields: \[vehicleId\], references: \[id\], onDelete: SetNull\)/,
  );
});

test('route: block / turn off needs vehicles:review (management)', () => {
  const src = require('node:fs').readFileSync(
    require.resolve('../src/routes/vehicle.routes.js'),
    'utf8',
  );
  assert.match(src, /'\/:id\/access',\s*can\(PERMISSIONS\.VEHICLES_REVIEW\)/);
});
