const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, seedWorld, ctxFor, reqFor } = require('../test-support/world');

const { prisma } = setup();
const notifications = require('../src/services/notification.service');
const appId = require('../src/services/appId.service');
const household = require('../src/services/household.service');
const qrScan = require('../src/services/qrScan.service');
const visitorService = require('../src/services/visitor.service');
const ownerRequests = require('../src/services/ownerRequest.service');
const vehicles = require('../src/services/vehicle.service');
const alertService = require('../src/services/alert.service');
const mailService = require('../src/services/mail.service');

const err = code => e => e.statusCode === code;
const ID = 'local:siteA/papers/00000000-0000-0000-0000-000000000000.jpg';
const owner = () => ctxFor(prisma, 'ownerA', 'siteA');
const mgrA = () => ctxFor(prisma, 'mgrA', 'siteA');
const machineA = { id: 'mA', siteId: 'siteA' };
const flush = () => require('node:timers/promises').setImmediate();
const mails = [];
mailService.sendAlertEmail = async m => mails.push(m);
const reset = () => {
  for (const k of Object.keys(prisma.db)) prisma.db[k].length = 0;
  mails.length = 0;
  seedWorld(prisma);
  prisma.db.unit.push({
    id: 'uA',
    siteId: 'siteA',
    code: 'A-1',
    ownerId: 'ownerA',
  });
  prisma.db.user.find(u => u.id === 'ownerA').email = 'owner@example.test';
  alertService.resetQuiet();
};
const of = userId => prisma.db.notification.filter(n => n.userId === userId);
let phoneSeq = 0;
const addApproved = async (kind, extra = {}) => {
  const m = await household.add(
    owner(),
    {
      unitId: 'uA',
      kind,
      fullName: `${kind} person`,
      phone: `0107${String(++phoneSeq).padStart(7, '0')}`,
      idFront: ID,
      ...(kind === 'FAMILY' ? { relation: 'WIFE' } : {}),
      ...extra,
    },
    reqFor(owner()),
  );
  await household.approve(
    mgrA(),
    m.id,
    kind === 'FAMILY' ? {} : { months: 1 },
    {},
  );
  return prisma.db.householdMember.find(x => x.id === m.id);
};
const guestIn = async () => {
  const pass = await visitorService.createPass(
    owner(),
    { unitId: 'uA', visitorName: 'Ali Guest' },
    reqFor(owner()),
  );
  const r = await qrScan.scan(machineA, { code: pass.code, gateCode: 'GA1' });
  await flush();
  return r;
};

test('guest arrived: the owner gets it (+ email copy); staff get nothing; switched off = none', async () => {
  reset();
  const r = await guestIn();
  assert.equal(r.action, 'entry_allowed');
  const [n] = of('ownerA');
  assert.deepEqual(
    [n.kind, n.data.name, n.data.unit, n.data.gate, n.readAt ?? null],
    ['GUEST_ARRIVED', 'Ali Guest', 'A-1', 'Main A', null],
  );
  assert.equal(of('mgrA').length, 0);
  assert.equal(mails.length, 1);
  assert.equal(mails[0].to, 'owner@example.test');

  await notifications.saveSettings(
    owner(),
    { off: ['GUEST_ARRIVED'], email: true, family: [] },
    reqFor(owner()),
  );
  await guestIn();
  assert.equal(of('ownerA').length, 1, 'switched off');
  assert.ok(
    prisma.db.auditLog.some(a => a.action === 'NOTIFY_SETTINGS_UPDATE'),
  );
});

test('family the owner chose get the alerts too; no email copy when switched off; only own active family can be chosen', async () => {
  reset();
  const wife = await addApproved('FAMILY');
  const son = await addApproved('FAMILY', { relation: 'SON' });
  const set = await notifications.getSettings(owner());
  assert.deepEqual(
    set.familyOptions.map(f => f.id).sort(),
    [wife.id, son.id].sort(),
  );
  await notifications.saveSettings(
    owner(),
    { off: [], email: false, family: [wife.id] },
    reqFor(owner()),
  );
  await guestIn();
  assert.equal(of(wife.userId).length, 1, 'wife chosen');
  assert.equal(of(son.userId).length, 0, 'son not chosen');
  assert.ok(
    !mails.some(m => m.title.includes('Guest')),
    'email copy off (the approval alerts to staff are other emails)',
  );

  await household.setPaused(owner(), wife.id, true, {});
  await guestIn();
  assert.equal(of(wife.userId).length, 1, 'paused family member gets nothing');

  prisma.db.unit.push({
    id: 'unit-A9',
    siteId: 'siteA',
    code: 'A-9',
    ownerId: 'ownerBoth',
  });
  const other = await household.add(
    ctxFor(prisma, 'ownerBoth', 'siteA'),
    {
      unitId: 'unit-A9',
      kind: 'FAMILY',
      relation: 'WIFE',
      fullName: 'Not Mine',
      phone: '01079999999',
      idFront: ID,
    },
    {},
  );
  await household.approve(mgrA(), other.id, {}, {});
  await assert.rejects(
    notifications.saveSettings(
      owner(),
      { off: [], email: true, family: [other.id] },
      {},
    ),
    err(400),
  );
  prisma.db.membership.find(
    m => m.userId === 'ownerA' && m.siteId === 'siteA',
  ).notifyPrefs = { family: [other.id] };
  await guestIn();
  assert.equal(
    of(prisma.db.householdMember.find(m => m.id === other.id).userId).length,
    0,
  );
  await assert.rejects(
    notifications.saveSettings(
      owner(),
      {
        off: [],
        email: true,
        family: ['00000000-0000-0000-0000-000000000000'],
      },
      {},
    ),
    err(400),
  );
  const wifeCtx = ctxFor(prisma, son.userId, 'siteA');
  await assert.rejects(
    notifications.getSettings(wifeCtx),
    err(403),
    'household reads Activity, the owner sets it',
  );
});

test('maid / driver in and out with App ID alert the owner; the owner’s own App ID does not', async () => {
  reset();
  const maid = await addApproved('MAID');
  const now = new Date();
  const hers = await appId.mine(ctxFor(prisma, maid.userId, 'siteA'));
  await qrScan.scan(
    machineA,
    { code: appId.codeFor(hers.secret, hers.id, now), gateCode: 'GA1' },
    now,
  );
  await qrScan.scan(
    machineA,
    {
      code: appId.codeFor(hers.secret, hers.id, now),
      gateCode: 'GA1',
      direction: 'exit',
    },
    now,
  );
  const mine = await appId.mine(owner());
  await qrScan.scan(
    machineA,
    { code: appId.codeFor(mine.secret, mine.id, now), gateCode: 'GA1' },
    now,
  );
  await flush();
  const got = of('ownerA').filter(n => n.kind !== 'REQUEST_DECIDED');
  assert.deepEqual(
    got.map(n => [n.kind, n.data.out, n.data.gate]),
    [
      ['MAID_MOVED', false, 'Main A'],
      ['MAID_MOVED', true, 'Main A'],
    ],
  );
});

test('approved / rejected: request, new person, new car', async () => {
  reset();
  prisma.db.ownerRequest.push({
    id: 'rq1',
    siteId: 'siteA',
    userId: 'ownerA',
    kind: 'CAR_EDIT',
    status: 'PENDING',
    vehicleId: 'carA',
  });
  await ownerRequests.decide(
    mgrA(),
    'rq1',
    { approve: false, reason: 'Wrong colour' },
    reqFor(mgrA()),
  );
  let last = of('ownerA').at(-1);
  assert.deepEqual(
    [last.kind, last.data.what, last.data.approved, last.data.reason],
    ['REQUEST_DECIDED', 'CAR_EDIT', false, 'Wrong colour'],
  );

  const son = await household.add(
    owner(),
    {
      unitId: 'uA',
      kind: 'FAMILY',
      relation: 'SON',
      fullName: 'Kid Name',
      phone: '01078888888',
      idFront: ID,
    },
    {},
  );
  await household.reject(mgrA(), son.id, { reason: 'Blurry ID' }, {});
  last = of('ownerA').at(-1);
  assert.deepEqual(
    [last.data.what, last.data.approved, last.data.subject],
    ['NEW_PERSON', false, 'Kid Name'],
  );

  prisma.db.vehicle.find(v => v.id === 'carA').status = 'PENDING';
  await vehicles.setVehicleStatus(mgrA(), 'carA', 'APPROVED', reqFor(mgrA()));
  last = of('ownerA').at(-1);
  assert.deepEqual([last.data.what, last.data.approved], ['NEW_CAR', true]);
  await vehicles.setVehicleStatus(mgrA(), 'carA', 'APPROVED', reqFor(mgrA()));
  assert.equal(
    of('ownerA').filter(n => n.data.what === 'NEW_CAR').length,
    1,
    'no alert when nothing was waiting',
  );
});

test('manager alerts are saved in the app, even without an email; roles switched off and other compounds get none', async () => {
  reset();
  prisma.db.user.find(u => u.id === 'mgrA').email = null;
  const alert = {
    key: 'car1',
    subject: 'New car waiting',
    lines: [],
    data: { type: 'NEW_CAR', by: 'Omar', plate: 'A 1' },
  };
  await alertService.notify('siteA', 'approvalRequest', alert);
  await alertService.notify('siteA', 'approvalRequest', alert);
  assert.equal(mails.length, 0);
  const { items, unread } = await notifications.list(mgrA());
  assert.equal(unread, 1, 'the same alert is quiet for 10 minutes');
  assert.deepEqual([items[0].kind, items[0].data.type], ['approvalRequest', 'NEW_CAR']);
  assert.equal(of('supA').length, 0, 'approval requests are off for supervisors');
  assert.ok(prisma.db.notification.every(n => n.siteId === 'siteA' && n.userId === 'mgrA'));
  await notifications.markRead(mgrA());
  assert.equal((await notifications.unread(mgrA())).unread, 0);
});

test('list / unread / mark read are mine only, in this compound', async () => {
  reset();
  await guestIn();
  await guestIn();
  assert.deepEqual((await notifications.unread(owner())).unread, 2);
  const list = await notifications.list(owner());
  assert.equal(list.items.length, 2);
  assert.equal((await notifications.list(mgrA())).items.length, 0);
  await assert.rejects(notifications.getSettings(mgrA()), err(403));
  assert.equal(
    (await notifications.list(ctxFor(prisma, 'ownerBoth', 'siteA'))).items
      .length,
    0,
    'not someone else’s',
  );
  assert.equal((await notifications.markRead(owner())).marked, 2);
  assert.equal((await notifications.unread(owner())).unread, 0);
});
