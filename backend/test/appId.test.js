const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, seedWorld, ctxFor, reqFor } = require('../test-support/world');

const { prisma, calls } = setup();
const appId = require('../src/services/appId.service');
const household = require('../src/services/household.service');
const qrScan = require('../src/services/qrScan.service');
const visitorService = require('../src/services/visitor.service');
const alertService = require('../src/services/alert.service');
const { permissionsFor } = require('../src/constants/permissions');

const err = code => e => e.statusCode === code;
const ID = 'local:siteA/papers/00000000-0000-0000-0000-000000000000.jpg';
const owner = () => ctxFor(prisma, 'ownerA', 'siteA');
const mgrA = () => ctxFor(prisma, 'mgrA', 'siteA');
const machineA = { id: 'mA', siteId: 'siteA' };
const reset = () => {
  for (const k of Object.keys(prisma.db)) prisma.db[k].length = 0;
  calls.shelly.length = 0;
  calls.invites.length = 0;
  seedWorld(prisma);
  prisma.db.unit.push({ id: 'uA', siteId: 'siteA', code: 'A-1', ownerId: 'ownerA' });
  alertService.resetQuiet();
};
const addWife = async (extra = {}) =>
  household.add(
    owner(),
    { unitId: 'uA', kind: 'FAMILY', relation: 'WIFE', fullName: 'Nour Samir', phone: '01055500001', email: 'nour@example.test', idFront: ID, ...extra },
    reqFor(owner()),
  );

test('approval makes the person a login (role HOUSEHOLD) with an invite; same phone twice in a compound refused; remove drops the login', async () => {
  reset();
  assert.deepEqual(permissionsFor('HOUSEHOLD'), ['dashboard:view', 'profile:view', 'visitors:create']);
  const wife = await addWife();
  assert.equal(wife.userId ?? null, null, 'no login while waiting');
  const ok = await household.approve(mgrA(), wife.id, {}, reqFor(mgrA()));
  const user = prisma.db.user.find(u => u.id === ok.userId);
  assert.deepEqual([user.phone, user.username, user.firstName, user.lastName], ['01055500001', '01055500001', 'Nour', 'Samir']);
  assert.equal(prisma.db.membership.find(m => m.userId === user.id).role, 'HOUSEHOLD');
  assert.equal(calls.invites.length, 1, 'set-your-password email');

  const again = await addWife({ fullName: 'Same Phone' });
  await assert.rejects(household.approve(mgrA(), again.id, {}, {}), err(409));
  assert.equal(prisma.db.householdMember.find(m => m.id === again.id).status, 'PENDING', 'nothing changed');
  const mgrPhone = prisma.db.user.find(u => u.id === 'mgrA').phone;
  await assert.rejects(
    household.add(mgrA(), { unitId: 'uA', kind: 'DRIVER', fullName: 'Staff Phone', phone: mgrPhone, idFront: ID, months: 1 }, {}),
    err(409),
    'the manager phone already belongs to this compound',
  );
  assert.ok(!prisma.db.householdMember.some(m => m.fullName === 'Staff Phone'), 'a refused management add leaves nothing');
  await assert.rejects(household.update(owner(), wife.id, { phone: '01055500009' }, {}), err(400), 'login phone fixed');

  await household.remove(owner(), wife.id, {});
  assert.ok(!prisma.db.membership.some(m => m.userId === user.id && m.siteId === 'siteA'));
});

test('App ID: a new code every minute; old, forged or other-compound codes refused; paused household refused', async () => {
  reset();
  const now = new Date('2026-11-22T10:00:30Z');
  const mine = await appId.mine(owner());
  assert.deepEqual([mine.units, mine.hasAccess, mine.period], [['A-1'], true, 60]);
  const code = appId.codeFor(mine.secret, mine.id, now);
  assert.notEqual(code, appId.codeFor(mine.secret, mine.id, new Date(+now + 60000)), 'changes every minute');
  assert.deepEqual(await appId.verify('siteA', code, now), { ok: true, name: 'ownerA Test', unit: 'A-1', role: 'OWNER', userId: 'ownerA', reason: null });
  assert.equal((await appId.verify('siteA', code, new Date(+now + 60000))).ok, true, 'one minute of clock difference allowed');
  assert.match((await appId.verify('siteA', code, new Date(+now + 3 * 60000))).reason, /old/);
  assert.equal((await appId.verify('siteB', code, now)).ok, false, 'another compound');
  assert.equal((await appId.verify('siteA', code.replace(/.$/, c => (c === '0' ? '1' : '0')), now)).ok, false, 'forged');
  assert.equal((await appId.verify('siteA', 'hello', now)).reason, 'Unknown QR code.');
  await assert.rejects(appId.mine(mgrA()), err(403), 'staff have no App ID');

  const wife = await addWife();
  await household.approve(mgrA(), wife.id, {}, {});
  const wifeCtx = ctxFor(prisma, prisma.db.householdMember[0].userId, 'siteA');
  const hers = await appId.mine(wifeCtx);
  const herCode = appId.codeFor(hers.secret, hers.id, now);
  assert.equal((await appId.verify('siteA', herCode, now)).ok, true);
  await household.setPaused(owner(), wife.id, true, {});
  assert.match((await appId.verify('siteA', herCode, now)).reason, /paused/i);
});

test('gate scanner: App ID opens the gate and logs who and which unit; a refused one is logged; family guests only when allowed', async () => {
  reset();
  const now = new Date();
  const mine = await appId.mine(owner());
  const r = await qrScan.scan(machineA, { code: appId.codeFor(mine.secret, mine.id, now), gateCode: 'GA1' }, now);
  assert.deepEqual([r.action, r.person, r.unit, r.gateOpened], ['entry_allowed', 'ownerA Test', 'A-1', true]);
  assert.deepEqual(calls.shelly, [['RA-IN', 0]]);
  const log = prisma.db.accessLog.find(l => l.id === r.logId);
  assert.deepEqual([log.method, log.personName, log.unitCode, log.action], ['APP_ID', 'ownerA Test', 'A-1', 'ENTRY']);
  const old = await qrScan.scan(machineA, { code: appId.codeFor(mine.secret, mine.id, new Date(+now - 5 * 60000)), gateCode: 'GA1' }, now);
  assert.equal(old.action, 'denied');
  assert.equal(calls.shelly.length, 1, 'not opened');

  const wife = await addWife({ canInvite: false });
  await household.approve(mgrA(), wife.id, {}, {});
  const wifeCtx = ctxFor(prisma, prisma.db.householdMember[0].userId, 'siteA');
  await assert.rejects(visitorService.createPass(wifeCtx, { unitId: 'uA', visitorName: 'Guest' }, {}), err(404));
  await household.update(owner(), wife.id, { canInvite: true }, {});
  assert.ok(await visitorService.createPass(wifeCtx, { unitId: 'uA', visitorName: 'Guest' }, reqFor(wifeCtx)));
});
