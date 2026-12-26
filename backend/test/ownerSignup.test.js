const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, seedWorld, ctxFor, reqFor } = require('../test-support/world');

const { prisma } = setup();
const signups = require('../src/services/ownerSignup.service');
const unitService = require('../src/services/unit.service');
const accessLogs = require('../src/services/accessLog.service');
const notifications = require('../src/services/notification.service');
const vehicles = require('../src/services/vehicle.service');
const alertService = require('../src/services/alert.service');
const mailService = require('../src/services/mail.service');

const err = code => e => e.statusCode === code;
const mgrA = () => ctxFor(prisma, 'mgrA', 'siteA');
const mgrB = () => ctxFor(prisma, 'mgrB', 'siteB');
const mails = [];
mailService.sendAlertEmail = async m => mails.push(m);
const form = { firstName: 'Sara', lastName: 'Adel', phone: '01155566677', email: 'sara@example.test', unitCode: 'a 1', password: 'my-password' };
const reset = async () => {
  for (const k of Object.keys(prisma.db)) prisma.db[k].length = 0;
  mails.length = 0;
  alertService.resetQuiet();
  seedWorld(prisma);
  prisma.db.unit.push(
    { id: 'uFree', siteId: 'siteA', code: 'A-1', ownerId: null },
    { id: 'uTaken', siteId: 'siteA', code: 'A-2', ownerId: 'ownerA' },
  );
  return (await signups.newLink(mgrA(), reqFor(mgrA()))).token;
};
const accept = (id, extra = {}, ctx = mgrA()) => {
  const { firstName, lastName, phone, email } = form;
  return signups.accept(ctx, id, { firstName, lastName, phone, email, unitId: 'uFree', ...extra }, reqFor(ctx));
};

test('sign up from the link: waiting, no account yet, manager told, password never listed', async () => {
  const token = await reset();
  const users = prisma.db.user.length;
  assert.equal((await signups.openLink(token)).siteName, 'Compound A');
  await signups.signUp(token, form);
  await require('node:timers/promises').setImmediate();
  assert.equal(prisma.db.user.length, users, 'no account before approval');
  assert.ok(mails.some(m => /waiting for approval: Sara Adel/.test(m.title)));
  const { signups: rows } = await signups.list(mgrA());
  assert.equal(rows.length, 1);
  assert.equal('password' in rows[0], false);
  assert.equal((await signups.list(mgrB())).signups.length, 0, 'other compounds never see it');
  await assert.rejects(signups.signUp(token, form), err(409), 'same phone twice');
});

test('a phone or email that already has an account is refused while signing up, not later at the manager', async () => {
  const token = await reset();
  const [taken] = prisma.db.user;
  const says = text => e => e.statusCode === 409 && e.message.includes(text);
  await assert.rejects(signups.signUp(token, { ...form, phone: taken.phone }), says('phone number'));
  await assert.rejects(signups.signUp(token, { ...form, email: taken.email }), says('email'));
  prisma.db.user.push({ id: 'old', username: form.phone, phone: '01000000999', email: null });
  await assert.rejects(signups.signUp(token, form), says('phone number'));
  assert.equal(prisma.db.ownerSignup.length, 0);
});

test('a replaced link, a wrong link and another compound address are refused', async () => {
  const old = await reset();
  const { token } = await signups.newLink(mgrA(), reqFor(mgrA()));
  await assert.rejects(signups.signUp(old, form), err(404));
  await assert.rejects(signups.openLink(token, { site: { id: 'siteB' } }), err(404));
  await signups.openLink(token, { site: { id: 'siteA' } });
});

test('accept with corrected data: account, membership, unit; decided only once', async () => {
  const token = await reset();
  await signups.signUp(token, form);
  const { id } = prisma.db.ownerSignup[0];
  await assert.rejects(accept(id, {}, mgrB()), err(404), 'manager of another compound');
  await assert.rejects(accept(id, { unitId: 'uTaken' }), err(409));
  await assert.rejects(accept(id, { phone: prisma.db.user[0].phone }), err(409));
  assert.equal(prisma.db.ownerSignup[0].status, 'PENDING');

  const { userId } = await accept(id, { lastName: 'Fixed' });
  const user = prisma.db.user.find(u => u.id === userId);
  assert.deepEqual([user.lastName, user.username, user.password], ['Fixed', form.phone, 'hashed:my-password']);
  const m = prisma.db.membership.find(x => x.userId === userId);
  assert.deepEqual([m.siteId, m.role], ['siteA', 'OWNER']);
  assert.equal(prisma.db.unit.find(u => u.id === 'uFree').ownerId, userId);
  assert.equal(prisma.db.ownerSignup[0].password, null);
  assert.ok(mails.some(x => x.to === form.email && /accepted/.test(x.title)));
  await assert.rejects(accept(id), err(409));
});

test('reject: no account, reason emailed, password removed', async () => {
  const token = await reset();
  await signups.signUp(token, form);
  const users = prisma.db.user.length;
  await signups.reject(mgrA(), prisma.db.ownerSignup[0].id, { reason: 'Not an owner' }, reqFor(mgrA()));
  const row = prisma.db.ownerSignup[0];
  assert.deepEqual([row.status, row.password, prisma.db.user.length], ['REJECTED', null, users]);
  assert.ok(mails.some(x => x.to === form.email && x.lines.join(' ').includes('Not an owner')));
});

test('owner page: only this owner and this compound; gate log filter covers cars and unit people', async () => {
  await reset();
  prisma.db.vehicle.length = 0;
  prisma.db.accessLog.length = 0;
  prisma.db.vehicle.push(
    { id: 'c1', siteId: 'siteA', ownerId: 'ownerA', vehicleType: 'OWNER', plateLetters: 'أ', plateNumbers: '1' },
    { id: 'c2', siteId: 'siteA', ownerId: 'ownerBoth', vehicleType: 'OWNER', plateLetters: 'ب', plateNumbers: '2' },
  );
  const log = (id, x) => prisma.db.accessLog.push({ id, siteId: 'siteA', plateNumber: '—', createdAt: new Date(), ...x });
  log('l1', { vehicleId: 'c1' });
  log('l2', { vehicleId: 'c2' });
  log('l3', { vehicleId: null, unitCode: 'A-2', method: 'APP_ID' });
  const page = await unitService.getOwner(mgrA(), 'ownerA');
  assert.deepEqual([page.cars.map(c => c.id), page.units.map(u => u.code)], [['c1'], ['A-2']]);
  assert.equal('password' in page.owner, false);
  await assert.rejects(unitService.getOwner(mgrA(), 'ownerB'), err(404));
  const { logs } = await accessLogs.getAccessLogs(mgrA(), await accessLogs.ownerFilter(mgrA(), 'ownerA'));
  assert.deepEqual(logs.map(l => l.id).sort(), ['l1', 'l3']);
});

test('owner is told when a car enters or leaves (no email) and when it is blocked', async () => {
  await reset();
  const car = { id: 'c9', siteId: 'siteA', ownerId: 'ownerA', vehicleType: 'OWNER', plateLetters: 'أ', plateNumbers: '9', isBlocked: false };
  prisma.db.vehicle.push(car);
  const mine = () => prisma.db.notification.filter(n => n.userId === 'ownerA');
  await notifications.carMoved('siteA', car, false, 'Main');
  await notifications.carMoved('siteA', { ...car, vehicleType: 'EMPLOYEE' }, false, 'Main');
  await notifications.carMoved('siteA', null, false, 'Main');
  assert.deepEqual(mine().map(n => [n.kind, n.data.out, n.data.gate]), [['CAR_MOVED', false, 'Main']]);
  assert.equal(mails.length, 0);
  await vehicles.setAccess(mgrA(), 'c9', { isBlocked: true }, reqFor(mgrA()));
  await vehicles.setAccess(mgrA(), 'c9', { isBlocked: true }, reqFor(mgrA()));
  assert.equal(mine().filter(n => n.kind === 'CAR_BLOCKED').length, 1, 'only when it really changed');
});
