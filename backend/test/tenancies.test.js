const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, seedWorld, ctxFor, reqFor } = require('../test-support/world');
const {
  hasPermission,
  PERMISSIONS: P,
} = require('../src/constants/permissions');

const { prisma, calls } = setup();
const tenancyService = require('../src/services/tenancy.service');
const unitService = require('../src/services/unit.service');
const anprService = require('../src/services/anpr.service');

const reset = () => {
  for (const k of Object.keys(prisma.db)) prisma.db[k].length = 0;
  seedWorld(prisma);
  calls.shelly.length = 0;
  prisma.db.unit.push(
    {
      id: 'uA1',
      siteId: 'siteA',
      code: 'A-1',
      type: 'Apartment',
      ownerId: 'ownerA',
    },
    {
      id: 'uA2',
      siteId: 'siteA',
      code: 'A-2',
      type: 'Apartment',
      ownerId: null,
    },
    {
      id: 'uB1',
      siteId: 'siteB',
      code: 'B-1',
      type: 'Villa',
      ownerId: 'ownerB',
    },
  );
};
const mgrA = () => ctxFor(prisma, 'mgrA', 'siteA');
const err = code => e => e.statusCode === code;
const tenant = { firstName: 'Tarek', lastName: 'Tenant', phone: '01055500011' };
const membershipOf = (userId, siteId = 'siteA') =>
  prisma.db.membership.find(m => m.userId === userId && m.siteId === siteId);

test('a tenant has the same rights as an owner (own cars), no management rights', () => {
  assert.equal(hasPermission('TENANT', P.VEHICLES_CREATE), true);
  assert.equal(hasPermission('TENANT', P.USERS_VIEW), false);
  assert.equal(hasPermission('TENANT', P.UNITS_VIEW), false);
});

test('management adds a tenant: account + TENANT membership + ACTIVE tenancy at once, audited', async () => {
  reset();
  const ctx = mgrA();
  const t = await tenancyService.addTenant(
    ctx,
    { unitId: 'uA1', ...tenant },
    reqFor(ctx),
  );
  assert.equal(t.status, 'ACTIVE');
  const user = prisma.db.user.find(u => u.phone === tenant.phone);
  assert.equal(user.username, tenant.phone);
  assert.equal(membershipOf(user.id).role, 'TENANT');
  assert.equal(membershipOf(user.id).isActive, true);
  assert.ok(
    prisma.db.auditLog.some(
      a => a.action === 'TENANT_ADD' && a.siteId === 'siteA',
    ),
  );
  await assert.rejects(
    tenancyService.addTenant(
      ctx,
      { unitId: 'uA1', ...tenant, phone: '01055500012' },
      reqFor(ctx),
    ),
    err(409),
  );
  const ownerPhone = prisma.db.user.find(u => u.id === 'ownerA').phone;
  await assert.rejects(
    tenancyService.addTenant(
      ctx,
      { unitId: 'uA2', firstName: 'x', lastName: 'y', phone: ownerPhone },
      reqFor(ctx),
    ),
    err(409),
  );
  await assert.rejects(
    tenancyService.addTenant(ctx, { unitId: 'uA2', ...tenant }, reqFor(ctx)),
    err(409),
  );
  await assert.rejects(
    tenancyService.addTenant(
      ctx,
      { unitId: 'uB1', ...tenant, phone: '01055500013' },
      reqFor(ctx),
    ),
    err(404),
  );
});

test('lists: the tenant shows on the unit, on the owner and on the tenants page; counts', async () => {
  reset();
  const ctx = mgrA();
  await tenancyService.addTenant(
    ctx,
    { unitId: 'uA1', ...tenant },
    reqFor(ctx),
  );
  const { units, counts } = await unitService.getUnits(ctx);
  assert.equal(units.find(u => u.id === 'uA1').tenant.firstName, 'Tarek');
  assert.equal(counts.withTenant, 1);
  const owners = await unitService.getOwners(ctx);
  assert.equal(
    owners.owners.find(o => o.id === 'ownerA').tenants[0].unitCode,
    'A-1',
  );
  const list = await tenancyService.getTenancies(ctx);
  assert.equal(list.counts.active, 1);
  assert.equal(list.tenancies[0].owner.id, 'ownerA');
  assert.equal(list.tenancies[0].unit.code, 'A-1');
  assert.equal(list.tenancies[0].tenant.password, undefined);
});

test('owner-app request (PENDING): confirm gives access, reject keeps it off; only from PENDING', async () => {
  reset();
  const ctx = mgrA();
  prisma.db.user.push({
    id: 'tp',
    firstName: 'Pen',
    lastName: 'Ding',
    phone: '01055500099',
    isActive: true,
  });
  prisma.db.membership.push({
    id: 'm-tp',
    userId: 'tp',
    siteId: 'siteA',
    role: 'TENANT',
    isActive: false,
  });
  prisma.db.tenancy.push({
    id: 'tn1',
    siteId: 'siteA',
    unitId: 'uA2',
    tenantId: 'tp',
    status: 'PENDING',
    ownerApprovedAt: new Date(),
  });
  assert.equal((await tenancyService.getTenancies(ctx)).counts.waiting, 1);
  await tenancyService.confirm(ctx, 'tn1', reqFor(ctx));
  assert.equal(membershipOf('tp').isActive, true);
  await assert.rejects(
    tenancyService.confirm(ctx, 'tn1', reqFor(ctx)),
    err(409),
  );

  prisma.db.tenancy.push({
    id: 'tn2',
    siteId: 'siteA',
    unitId: 'uA1',
    tenantId: 'tp',
    status: 'PENDING',
  });
  await tenancyService.reject(
    ctx,
    'tn2',
    { reason: 'Papers missing' },
    reqFor(ctx),
  );
  assert.equal(prisma.db.tenancy.find(t => t.id === 'tn2').status, 'REJECTED');
  assert.equal(membershipOf('tp').isActive, true);
  assert.ok(
    prisma.db.auditLog.some(
      a => a.action === 'TENANCY_REJECT' && a.reason === 'Papers missing',
    ),
  );
  await assert.rejects(
    tenancyService.confirm(ctxFor(prisma, 'mgrB', 'siteB'), 'tn1', reqFor(ctx)),
    err(404),
  );
});

test('End now: tenancy ENDED and the tenant car stops opening the gate at once', async () => {
  reset();
  const ctx = mgrA();
  const t = await tenancyService.addTenant(
    ctx,
    { unitId: 'uA1', ...tenant },
    reqFor(ctx),
  );
  const user = prisma.db.user.find(u => u.phone === tenant.phone);
  prisma.db.vehicle.push({
    id: 'carT',
    siteId: 'siteA',
    ownerId: user.id,
    plateLetters: 'ق ر ش',
    plateNumbers: '777',
    plateLettersNormalized: 'قرش',
    plateNumbersNormalized: '777',
    vehicleType: 'OWNER',
    status: 'APPROVED',
    isActive: true,
  });
  const read = () =>
    anprService.detectPlate({
      plate: 'ق ر ش 777',
      gate: 'GA1',
      direction: 'entry',
    });
  assert.equal((await read()).action, 'entry_allowed');
  await tenancyService.end(ctx, t.id, reqFor(ctx));
  assert.equal(prisma.db.tenancy.find(x => x.id === t.id).status, 'ENDED');
  assert.equal((await read()).action, 'denied');
  assert.ok(prisma.db.auditLog.some(a => a.action === 'TENANCY_END'));
});

test('rejecting the only request keeps the tenant without access', async () => {
  reset();
  const ctx = mgrA();
  prisma.db.user.push({
    id: 'tq',
    firstName: 'Q',
    lastName: 'Q',
    phone: '01055500098',
    isActive: true,
  });
  prisma.db.membership.push({
    id: 'm-tq',
    userId: 'tq',
    siteId: 'siteA',
    role: 'TENANT',
    isActive: true,
  });
  prisma.db.tenancy.push({
    id: 'tn3',
    siteId: 'siteA',
    unitId: 'uA2',
    tenantId: 'tq',
    status: 'PENDING',
  });
  await tenancyService.reject(
    ctx,
    'tn3',
    { reason: 'No contract' },
    reqFor(ctx),
  );
  assert.equal(membershipOf('tq').isActive, false);
});
