const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, seedWorld, ctxFor, reqFor } = require('../test-support/world');
const { hasPermission, PERMISSIONS: P } = require('../src/constants/permissions');

const { prisma } = setup();
const unitService = require('../src/services/unit.service');
const userService = require('../src/services/user.service');

const reset = () => {
  for (const k of Object.keys(prisma.db)) prisma.db[k].length = 0;
  seedWorld(prisma);
};
const mgrA = () => ctxFor(prisma, 'mgrA', 'siteA');
const mgrB = () => ctxFor(prisma, 'mgrB', 'siteB');
const err = code => e => e.statusCode === code;
const membership = id => prisma.db.membership.find(m => m.id === id);

test('permissions: manager sees and manages units; support only sees; supervisor and owner nothing', () => {
  assert.equal(hasPermission('MANAGER', P.UNITS_VIEW), true);
  assert.equal(hasPermission('MANAGER', P.UNITS_MANAGE), true);
  assert.equal(hasPermission('ELHELB_SUPPORT', P.UNITS_VIEW), true);
  assert.equal(hasPermission('ELHELB_SUPPORT', P.UNITS_MANAGE), false);
  assert.equal(hasPermission('SUPERVISOR', P.UNITS_VIEW), false);
  assert.equal(hasPermission('OWNER', P.UNITS_VIEW), false);
});

test('add unit: code + type; code unique per compound (same code in another compound is fine); audited', async () => {
  reset();
  const ctx = mgrA();
  const u = await unitService.createUnit(ctx, { code: ' A-108 ', type: 'Apartment' }, reqFor(ctx));
  assert.equal(u.code, 'A-108');
  assert.equal(u.siteId, 'siteA');
  await assert.rejects(unitService.createUnit(ctx, { code: 'A-108', type: 'Villa' }, reqFor(ctx)), err(409));
  await assert.rejects(unitService.createUnit(ctx, { code: 'A-109' }, reqFor(ctx)), err(400));
  const b = await unitService.createUnit(mgrB(), { code: 'A-108', type: 'Villa' }, reqFor(mgrB()));
  assert.equal(b.siteId, 'siteB');
  assert.ok(prisma.db.auditLog.some(a => a.action === 'UNIT_CREATE' && a.siteId === 'siteA'));
});

test('add unit with an owner of this compound links him; owner of another compound = 404', async () => {
  reset();
  const ctx = mgrA();
  const u = await unitService.createUnit(ctx, { code: 'V-17', type: 'Villa', ownerMembershipId: 'm-ownerA' }, reqFor(ctx));
  assert.equal(prisma.db.unit.find(x => x.id === u.id).ownerId, 'ownerA');
  assert.equal((await unitService.unitCodesOf('siteA', ['ownerA'])).get('ownerA'), 'V-17');
  await assert.rejects(
    unitService.createUnit(ctx, { code: 'V-18', type: 'Villa', ownerMembershipId: 'm-ownerB' }, reqFor(ctx)),
    err(404),
  );
});

test('list: only this compound, owner shown, Linked / Empty, cards', async () => {
  reset();
  const ctx = mgrA();
  const linked = await unitService.createUnit(ctx, { code: 'A-1', type: 'Apartment', ownerMembershipId: 'm-ownerA' }, reqFor(ctx));
  await unitService.createUnit(ctx, { code: 'A-2', type: 'Chalet' }, reqFor(ctx));
  await unitService.createUnit(mgrB(), { code: 'B-1', type: 'Villa' }, reqFor(mgrB()));
  const { units, counts } = await unitService.getUnits(ctx);
  assert.deepEqual(units.map(u => u.code).sort(), ['A-1', 'A-2']);
  const a1 = units.find(u => u.id === linked.id);
  assert.equal(a1.owner.firstName, 'ownerA');
  assert.equal(a1.owner.password, undefined);
  assert.equal(a1.status, 'LINKED');
  assert.equal(units.find(u => u.code === 'A-2').status, 'EMPTY');
  assert.deepEqual(counts, { units: 2, linked: 1, empty: 1, withTenant: 0 });
});

test('unit page: owner, his cars in this compound and the car limit; another compound = 404', async () => {
  reset();
  const ctx = mgrA();
  const u = await unitService.createUnit(ctx, { code: 'A-1', type: 'Apartment', ownerMembershipId: 'm-ownerA' }, reqFor(ctx));
  const page = await unitService.getUnit(ctx, u.id);
  assert.equal(page.owner.membershipId, 'm-ownerA');
  assert.deepEqual(page.cars.map(c => c.id), ['carA']);
  assert.equal(page.maxVehicles, 2);
  await assert.rejects(unitService.getUnit(mgrB(), u.id), err(404));
});

test('link owner: one owner per unit (409); one owner may have several units (codes listed)', async () => {
  reset();
  const ctx = mgrA();
  const one = await unitService.createUnit(ctx, { code: 'A-1', type: 'Apartment', ownerMembershipId: 'm-ownerA' }, reqFor(ctx));
  const two = await unitService.createUnit(ctx, { code: 'A-2', type: 'Apartment' }, reqFor(ctx));
  await assert.rejects(unitService.linkOwner(ctx, one.id, { ownerMembershipId: 'm-both-A' }, reqFor(ctx)), err(409));
  await unitService.linkOwner(ctx, two.id, { ownerMembershipId: 'm-ownerA' }, reqFor(ctx));
  assert.equal((await unitService.getUnit(ctx, one.id)).owner.membershipId, 'm-ownerA');
  assert.equal((await unitService.getUnit(ctx, two.id)).owner.membershipId, 'm-ownerA');
  assert.equal((await unitService.unitCodesOf('siteA', ['ownerA'])).get('ownerA'), 'A-1, A-2');
  const { owners, counts } = await unitService.getOwners(ctx);
  assert.deepEqual(owners.find(o => o.id === 'ownerA').units.map(u => u.code), ['A-1', 'A-2']);
  assert.equal(counts.multiUnit, 1);
  assert.ok(prisma.db.auditLog.some(a => a.action === 'UNIT_LINK_OWNER'));
});

test('edit unit: new code stays unique and owners keep the code in step', async () => {
  reset();
  const ctx = mgrA();
  const one = await unitService.createUnit(ctx, { code: 'A-1', type: 'Apartment', ownerMembershipId: 'm-ownerA' }, reqFor(ctx));
  await unitService.createUnit(ctx, { code: 'A-2', type: 'Apartment' }, reqFor(ctx));
  await assert.rejects(unitService.updateUnit(ctx, one.id, { code: 'A-2' }, reqFor(ctx)), err(409));
  await unitService.updateUnit(ctx, one.id, { code: 'A-1b', type: 'Duplex' }, reqFor(ctx));
  assert.equal((await unitService.unitCodesOf('siteA', ['ownerA'])).get('ownerA'), 'A-1b');
});

test('old Users page: creating an owner with a unit code creates and links the unit', async () => {
  reset();
  const ctx = mgrA();
  await userService.createUser(
    ctx,
    { firstName: 'New', lastName: 'Owner', username: 'newowner', phone: '01011112222', role: 'OWNER', unitCode: 'C-5', maxVehicles: 1 },
    reqFor(ctx),
  );
  const unit = prisma.db.unit.find(u => u.code === 'C-5' && u.siteId === 'siteA');
  assert.ok(unit);
  assert.equal(unit.ownerId, prisma.db.user.find(u => u.username === 'newowner').id);
});
