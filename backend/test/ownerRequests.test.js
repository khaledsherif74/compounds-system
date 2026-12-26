const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, seedWorld, ctxFor, reqFor } = require('../test-support/world');

const { prisma } = setup();
const requests = require('../src/services/ownerRequest.service');
const alertService = require('../src/services/alert.service');

const err = code => e => e.statusCode === code;
const owner = () => ctxFor(prisma, 'ownerA', 'siteA');
const mgrA = () => ctxFor(prisma, 'mgrA', 'siteA');
const send = body => requests.create(owner(), body, reqFor(owner()));
const decide = (ctx, id, body) => requests.decide(ctx, id, body, reqFor(ctx));
const reset = () => {
  for (const k of Object.keys(prisma.db)) prisma.db[k].length = 0;
  seedWorld(prisma);
  alertService.resetQuiet();
};

test('car edit: the car keeps its old details until approved; plate taken refused at once; one open request at a time', async () => {
  reset();
  await assert.rejects(send({ kind: 'CAR_EDIT', vehicleId: 'carA', changes: { plateLetters: 'ز ح ط', plateNumbers: '1111' } }), err(409));
  const r = await send({ kind: 'CAR_EDIT', vehicleId: 'carA', changes: { color: 'Red' } });
  await assert.rejects(send({ kind: 'CAR_EDIT', vehicleId: 'carA', changes: { color: 'Blue' } }), err(409));
  assert.equal(prisma.db.vehicle.find(v => v.id === 'carA').color, 'White', 'nothing changes before approval');
  assert.equal((await requests.mine(owner()))[0].status, 'PENDING');

  await decide(mgrA(), r.id, { approve: true });
  assert.equal(prisma.db.vehicle.find(v => v.id === 'carA').color, 'Red');
  await assert.rejects(decide(mgrA(), r.id, { approve: true }), err(409), 'decided once only');
  assert.deepEqual(
    prisma.db.auditLog.map(l => l.action).filter(a => a.startsWith('REQUEST') || a === 'VEHICLE_UPDATE'),
    ['REQUEST_SENT', 'VEHICLE_UPDATE', 'REQUEST_APPROVED'],
  );
});

test('only your own car, only residents, only this compound; staff need the right for the kind', async () => {
  reset();
  await assert.rejects(send({ kind: 'CAR_REMOVE', vehicleId: 'carBothA' }), err(404), 'not my car');
  await assert.rejects(requests.create(mgrA(), { kind: 'MORE_CARS', count: 1 }, {}), err(403));
  const r = await send({ kind: 'CAR_REMOVE', vehicleId: 'carA' });
  const more = await send({ kind: 'MORE_CARS', count: 1 });
  for (const id of [r.id, more.id]) await assert.rejects(decide(ctxFor(prisma, 'mgrB', 'siteB'), id, { approve: true }), err(404));
  assert.equal(prisma.db.membership.find(m => m.id === 'm-ownerA').maxVehicles, 2, 'another compound changed nothing');
  const sup = ctxFor(prisma, 'supA', 'siteA');
  assert.deepEqual(await requests.list(sup), [], 'a supervisor cannot approve cars');
  await assert.rejects(decide(sup, r.id, { approve: true }), err(404));
  await assert.rejects(decide(mgrA(), r.id, { approve: false }), err(400), 'a rejection needs a reason');
  await decide(mgrA(), r.id, { approve: false, reason: 'Car still parked here' });
  assert.ok(prisma.db.vehicle.find(v => v.id === 'carA'), 'rejected: the car stays');
  assert.equal((await requests.mine(owner())).find(x => x.id === r.id).decisionNote, 'Car still parked here');
});

test('remove car, more cars and phone change are applied on approval; a failed apply leaves the request waiting', async () => {
  reset();
  const remove = await send({ kind: 'CAR_REMOVE', vehicleId: 'carA' });
  const more = await send({ kind: 'MORE_CARS', count: 2, note: 'Second car for my son' });
  const phone = await send({ kind: 'PHONE_CHANGE', phone: '01099998888' });
  const list = await requests.list(mgrA());
  assert.equal(list.length, 3);
  assert.ok(list.every(r => r.role === 'OWNER' && r.user.firstName === 'ownerA'));

  await decide(mgrA(), remove.id, { approve: true });
  assert.ok(!prisma.db.vehicle.some(v => v.id === 'carA'));
  await decide(mgrA(), more.id, { approve: true });
  assert.equal(prisma.db.membership.find(m => m.id === 'm-ownerA').maxVehicles, 4);

  prisma.db.user.find(u => u.id === 'mgrB').phone = '01099998888';
  await assert.rejects(decide(mgrA(), phone.id, { approve: true }), err(409));
  assert.equal(prisma.db.ownerRequest.find(r => r.id === phone.id).status, 'PENDING', 'still waiting after the failure');
  prisma.db.user.find(u => u.id === 'mgrB').phone = '01000000001';
  await decide(mgrA(), phone.id, { approve: true });
  assert.equal(prisma.db.user.find(u => u.id === 'ownerA').phone, '01099998888');
});
