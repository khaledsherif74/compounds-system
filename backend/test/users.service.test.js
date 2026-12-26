const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, seedWorld, withOwnerUnits, ctxFor, reqFor } = require('../test-support/world');

const { prisma, calls } = setup();
const userService = require('../src/services/user.service');

const reset = () => {
  for (const k of Object.keys(prisma.db)) prisma.db[k].length = 0;
  calls.recovery.length = 0;
  seedWorld(prisma);
  withOwnerUnits(prisma);
};
const mgrA = () => ctxFor(prisma, 'mgrA', 'siteA');
const elhelb = () => ctxFor(prisma, 'elhelbOwner', 'siteA');
const notFound = e => e.statusCode === 404;
const membersOf = userId =>
  prisma.db.membership.filter(m => m.userId === userId);

test("list: only people of this compound, with legacy role names and this compound's unit", async () => {
  reset();
  const { users, total } = await userService.getUsers(mgrA());
  assert.equal(total, 4);
  assert.deepEqual(users.map(u => u.id).sort(), [
    'mgrA',
    'ownerA',
    'ownerBoth',
    'supA',
  ]);
  assert.equal(users.find(u => u.id === 'mgrA').role, 'MANAGER');
  const both = users.find(u => u.id === 'ownerBoth');
  assert.equal(both.unitCode, 'A-9');
  assert.equal(both.maxVehicles, 1);
  assert.equal(both.vehicleCount, 1);
  assert.equal(
    users.every(u => u.password === undefined),
    true,
  );
});

test('list: filter by role (old name ROLLER works)', async () => {
  reset();
  const { users } = await userService.getUsers(mgrA(), { role: 'ROLLER' });
  assert.deepEqual(
    users.map(u => u.id),
    ['mgrA'],
  );
});

test('get/update/disable/delete/recovery of a person of another compound = 404', async () => {
  reset();
  const ctx = mgrA();
  await assert.rejects(userService.getUserById(ctx, 'ownerB'), notFound);
  await assert.rejects(
    userService.updateUser(ctx, 'ownerB', { firstName: 'x' }, reqFor(ctx)),
    notFound,
  );
  await assert.rejects(
    userService.setUserActive(ctx, 'ownerB', false, reqFor(ctx)),
    notFound,
  );
  await assert.rejects(
    userService.deleteUser(ctx, 'ownerB', reqFor(ctx)),
    notFound,
  );
  await assert.rejects(
    userService.sendPasswordRecovery(ctx, 'ownerB', reqFor(ctx)),
    notFound,
  );
  assert.equal(
    prisma.db.user.some(u => u.id === 'ownerB'),
    true,
  );
  assert.equal(calls.recovery.length, 0);
});

test('create owner: account + membership of this compound, recovery mail, no password given', async () => {
  reset();
  const ctx = mgrA();
  const { user, passwordRecoverySent } = await userService.createUser(
    ctx,
    {
      firstName: 'New',
      lastName: 'Owner',
      username: 'newowner',
      phone: '01234567890',
      email: 'new@x.com',
      role: 'OWNER',
      unitCode: 'A-5',
      maxVehicles: 3,
    },
    reqFor(ctx),
  );
  assert.equal(passwordRecoverySent, true);
  assert.equal(calls.recovery.length, 1);
  const m = membersOf(user.id);
  assert.equal(m.length, 1);
  assert.deepEqual(
    [m[0].siteId, m[0].role, user.unitCode, m[0].maxVehicles],
    ['siteA', 'OWNER', 'A-5', 3],
  );
  assert.equal(user.role, 'OWNER');
  assert.equal(user.password, undefined);
  assert.match(prisma.db.user.find(u => u.id === user.id).password, /^hashed:/);
  assert.equal(
    prisma.db.auditLog.find(l => l.action === 'USER_CREATE').siteId,
    'siteA',
  );
});

test('create supervisor: gets the password that was given', async () => {
  reset();
  const ctx = mgrA();
  const { user } = await userService.createUser(
    ctx,
    {
      firstName: 'Sup',
      lastName: 'Two',
      username: 'sup2',
      phone: '01234567891',
      role: 'SUPERVISOR',
      password: 'secret1',
    },
    reqFor(ctx),
  );
  assert.equal(
    prisma.db.user.find(u => u.id === user.id).password,
    'hashed:secret1',
  );
  assert.equal(membersOf(user.id)[0].role, 'SUPERVISOR');
});

test('Elhelb can create a manager; the old name ROLLER means MANAGER', async () => {
  reset();
  const ctx = elhelb();
  const { user } = await userService.createUser(
    ctx,
    {
      firstName: 'Man',
      lastName: 'Ager',
      username: 'newmgr',
      phone: '01234567892',
      role: 'ROLLER',
      password: 'secret1',
    },
    reqFor(ctx),
  );
  assert.equal(membersOf(user.id)[0].role, 'MANAGER');
  assert.equal(user.role, 'MANAGER');
});

test('create: username, phone or email already used anywhere = 409', async () => {
  reset();
  const ctx = mgrA();
  const base = {
    firstName: 'D',
    lastName: 'Up',
    username: 'fresh',
    phone: '01999999999',
    email: 'fresh@x.com',
    role: 'SUPERVISOR',
    password: 'secret1',
  };
  const other = prisma.db.user.find(u => u.id === 'ownerB');
  await assert.rejects(
    userService.createUser(ctx, { ...base, username: 'ownerB' }, reqFor(ctx)),
    e => e.statusCode === 409,
  );
  await assert.rejects(
    userService.createUser(ctx, { ...base, phone: other.phone }, reqFor(ctx)),
    e => e.statusCode === 409,
  );
  await assert.rejects(
    userService.createUser(ctx, { ...base, email: other.email }, reqFor(ctx)),
    e => e.statusCode === 409,
  );
});

test('create without a compound (Elhelb on the admin address) = 400', async () => {
  reset();
  const ctx = ctxFor(prisma, 'elhelbOwner', null);
  await assert.rejects(
    userService.createUser(
      ctx,
      {
        firstName: 'A',
        lastName: 'B',
        username: 'zzz',
        phone: '01888888888',
        role: 'SUPERVISOR',
        password: 'secret1',
      },
      reqFor(ctx),
    ),
    e => e.statusCode === 400,
  );
});

test('login details of a person in several compounds: manager 403, Elhelb ok', async () => {
  reset();
  const ctx = mgrA();
  await assert.rejects(
    userService.updateUser(
      ctx,
      'ownerBoth',
      { phone: '01777777777' },
      reqFor(ctx),
    ),
    e => e.statusCode === 403,
  );
  await assert.rejects(
    userService.updateUser(
      ctx,
      'ownerBoth',
      { firstName: 'Changed' },
      reqFor(ctx),
    ),
    e => e.statusCode === 403,
  );
  const updated = await userService.updateUser(
    elhelb(),
    'ownerBoth',
    { phone: '01777777777' },
    reqFor(elhelb()),
  );
  assert.equal(updated.phone, '01777777777');
});

test('login details of a person in ONE compound: manager may change them', async () => {
  reset();
  const ctx = mgrA();
  const updated = await userService.updateUser(
    ctx,
    'ownerA',
    { firstName: 'Renamed' },
    reqFor(ctx),
  );
  assert.equal(updated.firstName, 'Renamed');
});

test("compound settings change only THIS compound's membership", async () => {
  reset();
  const ctx = mgrA();
  const updated = await userService.updateUser(
    ctx,
    'ownerBoth',
    { maxVehicles: 4, unitCode: 'A-10' },
    reqFor(ctx),
  );
  assert.equal(updated.maxVehicles, 4);
  assert.equal(updated.unitCode, 'A-10, A-9');
  const b = prisma.db.membership.find(m => m.id === 'm-both-B');
  assert.equal(b.maxVehicles, 5);
  assert.ok(!prisma.db.unit.some(u => u.siteId === 'siteB' && u.code === 'A-10'));
});

test('owner rules: management can set an owner password and edit an owner without email', async () => {
  reset();
  const ctx = mgrA();
  await userService.updateUser(ctx, 'ownerA', { password: 'newpass1' }, reqFor(ctx));
  const owner = prisma.db.user.find(u => u.id === 'ownerA');
  assert.notEqual(owner.password, 'newpass1');
  owner.email = null;
  await userService.updateUser(ctx, 'ownerA', { firstName: 'Renamed' }, reqFor(ctx));
  assert.equal(owner.firstName, 'Renamed');
});

test('turning a supervisor into an owner sends the recovery mail', async () => {
  reset();
  const ctx = mgrA();
  await userService.updateUser(
    ctx,
    'supA',
    { role: 'OWNER', unitCode: 'A-7' },
    reqFor(ctx),
  );
  assert.equal(prisma.db.membership.find(m => m.id === 'm-supA').role, 'OWNER');
  assert.equal(calls.recovery.length, 1);
});

test('disable: switches the person off in THIS compound only', async () => {
  reset();
  const ctx = mgrA();
  const result = await userService.setUserActive(
    ctx,
    'ownerBoth',
    false,
    reqFor(ctx),
  );
  assert.equal(result.isActive, false);
  assert.equal(
    prisma.db.membership.find(m => m.id === 'm-both-A').isActive,
    false,
  );
  assert.equal(
    prisma.db.membership.find(m => m.id === 'm-both-B').isActive,
    true,
  );
  assert.equal(prisma.db.user.find(u => u.id === 'ownerBoth').isActive, true);
  assert.equal(
    prisma.db.auditLog.find(l => l.action === 'USER_DISABLE').siteId,
    'siteA',
  );
});

test('delete a person who is in two compounds: leaves compound A, account and B stay', async () => {
  reset();
  const ctx = mgrA();
  await userService.deleteUser(ctx, 'ownerBoth', reqFor(ctx));
  assert.equal(
    prisma.db.membership.some(m => m.id === 'm-both-A'),
    false,
  );
  assert.equal(
    prisma.db.membership.some(m => m.id === 'm-both-B'),
    true,
  );
  assert.equal(
    prisma.db.user.some(u => u.id === 'ownerBoth'),
    true,
  );
  assert.equal(
    prisma.db.vehicle.some(v => v.id === 'carBothA'),
    false,
  );
  assert.equal(
    prisma.db.vehicle.some(v => v.id === 'carBothB'),
    true,
  );
  assert.equal(
    prisma.db.accessLog.some(l => l.id === 'logBothA'),
    true,
  );
});

test('delete a person who is only in this compound: the account goes too', async () => {
  reset();
  const ctx = mgrA();
  await userService.deleteUser(ctx, 'ownerA', reqFor(ctx));
  assert.equal(
    prisma.db.user.some(u => u.id === 'ownerA'),
    false,
  );
  assert.equal(
    prisma.db.vehicle.some(v => v.id === 'carA'),
    false,
  );
  assert.equal(
    prisma.db.accessLog.some(l => l.id === 'logA'),
    true,
  );
});

test('password recovery: only for a member of this compound', async () => {
  reset();
  const ctx = mgrA();
  await userService.sendPasswordRecovery(ctx, 'ownerA', reqFor(ctx));
  assert.equal(calls.recovery.length, 1);
  assert.equal(calls.recovery[0][0], 'ownerA');
});
