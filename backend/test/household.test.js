const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, seedWorld, ctxFor, reqFor } = require('../test-support/world');

const { prisma } = setup();
const household = require('../src/services/household.service');
const alertService = require('../src/services/alert.service');
const { permissionsFor } = require('../src/constants/permissions');

const err = code => e => e.statusCode === code;
const ID = 'local:siteA/papers/00000000-0000-0000-0000-000000000000.jpg';
const owner = () => ctxFor(prisma, 'ownerA', 'siteA');
const mgrA = () => ctxFor(prisma, 'mgrA', 'siteA');
const reset = () => {
  for (const k of Object.keys(prisma.db)) prisma.db[k].length = 0;
  seedWorld(prisma);
  prisma.db.unit.push(
    { id: 'uA', siteId: 'siteA', code: 'A-1', ownerId: 'ownerA' },
    { id: 'uBoth', siteId: 'siteA', code: 'A-2', ownerId: 'ownerBoth' },
  );
  alertService.resetQuiet();
};
let phoneSeq = 0;
const person = (kind, extra = {}) => ({
  unitId: 'uA',
  kind,
  fullName: `${kind} person`,
  phone: `0105${String(++phoneSeq).padStart(7, '0')}`,
  idFront: ID,
  ...(kind === 'FAMILY' ? { relation: 'WIFE' } : {}),
  ...extra,
});
const addBy = (ctx, body) => household.add(ctx, body, reqFor(ctx));

test('only the owner adds (not the tenant); waits for the ID check; limits 8 / 1 / 1; rules per kind', async () => {
  reset();
  assert.ok(permissionsFor('OWNER').includes('household:manage'));
  assert.ok(!permissionsFor('TENANT').includes('household:manage'), 'answers.md #12: only the owner');

  const wife = await addBy(owner(), person('FAMILY', { vehicleId: 'carA', canInvite: true }));
  assert.deepEqual([wife.status, wife.state, wife.hasAccess, wife.canInvite], ['PENDING', 'WAITING', false, true]);
  await addBy(owner(), person('DRIVER', { vehicleId: 'carA' }));
  await assert.rejects(addBy(owner(), person('DRIVER')), err(400), 'one driver');
  await assert.rejects(addBy(owner(), person('MAID', { vehicleId: 'carA' })), err(400), 'a maid comes on foot');
  await assert.rejects(addBy(owner(), person('MAID', { canInvite: true })), err(400), 'only family invites');
  await assert.rejects(addBy(owner(), person('FAMILY', { relation: undefined })), err(400), 'relation needed');
  await assert.rejects(addBy(owner(), person('FAMILY', { vehicleId: 'carBothA' })), err(400), 'not a car of this unit');
  await assert.rejects(addBy(owner(), person('FAMILY', { unitId: 'uBoth' })), err(404), 'not my unit');
  await assert.rejects(addBy(owner(), person('FAMILY', { idFront: 'local:siteB/papers/00000000-0000-0000-0000-000000000000.jpg' })), err(400));
  for (let i = 1; i < 8; i++) await addBy(owner(), person('FAMILY', { relation: 'SON' }));
  await assert.rejects(addBy(owner(), person('FAMILY', { relation: 'SON' })), err(400), 'family limit 8');
  const mine = await household.listForOwner(owner());
  assert.deepEqual(mine.units.map(u => u.code), ['A-1']);
  assert.equal(mine.members.length, 9);
});

test('management: approve once (driver / maid for a period, then expired), reject with reason, renew; added by management = active at once', async () => {
  reset();
  const maid = await addBy(owner(), person('MAID'));
  await assert.rejects(household.approve(mgrA(), maid.id, {}, {}), err(400), 'a maid needs a period');
  const now = new Date('2026-11-22T10:00:00Z');
  const ok = await household.approve(mgrA(), maid.id, { months: 2 }, reqFor(mgrA()), now);
  assert.deepEqual([ok.state, ok.validUntil.toISOString().slice(0, 10)], ['ACTIVE', '2027-01-22']);
  assert.equal(household.present(ok, new Date('2027-01-23')).state, 'EXPIRED');
  const renewed = await household.approve(mgrA(), maid.id, { months: 1 }, reqFor(mgrA()), new Date('2027-01-23'));
  assert.equal(renewed.validUntil.toISOString().slice(0, 10), '2027-02-23');

  const son = await addBy(owner(), person('FAMILY', { relation: 'SON' }));
  await assert.rejects(household.approve(mgrA(), son.id, { months: 2 }, {}), err(400), 'family has no period');
  await household.reject(mgrA(), son.id, { reason: 'ID photo not clear' }, reqFor(mgrA()));
  await assert.rejects(household.approve(mgrA(), son.id, {}, {}), err(409));
  assert.equal((await household.listForUnit(mgrA(), 'uA')).members.find(m => m.id === son.id).rejectReason, 'ID photo not clear');

  await assert.rejects(addBy(mgrA(), person('DRIVER')), err(400), 'management sets the period too');
  const driver = await addBy(mgrA(), person('DRIVER', { months: 6, unitId: 'uBoth' }));
  assert.deepEqual([driver.status, driver.hasAccess], ['ACTIVE', true]);
  await assert.rejects(household.listForUnit(ctxFor(prisma, 'mgrB', 'siteB'), 'uA'), err(404), 'another compound');
  await assert.rejects(household.approve(ctxFor(prisma, 'mgrB', 'siteB'), maid.id, { months: 1 }, {}), err(404));
  assert.deepEqual(
    prisma.db.auditLog.map(l => l.action).filter(a => a.startsWith('HOUSEHOLD')),
    ['HOUSEHOLD_ADD', 'HOUSEHOLD_APPROVE', 'HOUSEHOLD_RENEW', 'HOUSEHOLD_ADD', 'HOUSEHOLD_REJECT', 'HOUSEHOLD_ADD'],
  );
});

test('pause (owner or management, no approval), edit, remove; another owner cannot touch them', async () => {
  reset();
  const maid = await addBy(owner(), person('MAID'));
  await household.approve(mgrA(), maid.id, { months: 3 }, {});
  const other = ctxFor(prisma, 'ownerBoth', 'siteA');
  await assert.rejects(household.setPaused(other, maid.id, true, {}), err(404));
  const paused = await household.setPaused(owner(), maid.id, true, reqFor(owner()));
  assert.deepEqual([paused.state, paused.hasAccess], ['PAUSED', false]);
  await assert.rejects(household.setPaused(owner(), maid.id, true, {}), err(409));
  await household.setPaused(mgrA(), maid.id, false, reqFor(mgrA()));
  const edited = await household.update(owner(), maid.id, { fullName: 'Fatma Ali', email: 'fatma@example.test' }, reqFor(owner()));
  assert.equal(edited.fullName, 'Fatma Ali');
  await assert.rejects(household.update(owner(), maid.id, { canInvite: true }, {}), err(400));
  await assert.rejects(household.remove(other, maid.id, {}), err(404));
  await household.remove(owner(), maid.id, reqFor(owner()));
  assert.equal(prisma.db.householdMember.length, 0);
});
