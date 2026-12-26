const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, seedWorld, ctxFor, reqFor } = require('../test-support/world');

const { prisma } = setup();
const requests = require('../src/services/ownerRequest.service');
const household = require('../src/services/household.service');
const news = require('../src/services/news.service');
const authService = require('../src/services/auth.service');
const mailService = require('../src/services/mail.service');
const alertService = require('../src/services/alert.service');

const err = code => e => e.statusCode === code;
const ID = 'local:siteA/papers/00000000-0000-0000-0000-000000000000.jpg';
const owner = () => ctxFor(prisma, 'ownerA', 'siteA');
const mgrA = () => ctxFor(prisma, 'mgrA', 'siteA');
const mails = [];
mailService.sendAlertEmail = async m => mails.push(m) && true;
const reset = () => {
  for (const k of Object.keys(prisma.db)) prisma.db[k].length = 0;
  mails.length = 0;
  seedWorld(prisma);
  prisma.db.unit.push({ id: 'uA', siteId: 'siteA', code: 'A-1', ownerId: 'ownerA' });
  alertService.resetQuiet();
};
let phoneSeq = 0;
const addMaid = () =>
  household.add(owner(), { unitId: 'uA', kind: 'MAID', fullName: 'Maid Person', phone: `0106${String(++phoneSeq).padStart(7, '0')}`, idFront: ID }, reqFor(owner()));

test('more household places: owner asks, management approves, the unit limit grows; tenant / other unit refused', async () => {
  reset();
  await addMaid();
  await assert.rejects(addMaid(), err(400), '1 maid');
  const r = await requests.create(owner(), { kind: 'MORE_PEOPLE', unitId: 'uA', household: 'MAID', count: 1 }, reqFor(owner()));
  await assert.rejects(requests.create(owner(), { kind: 'MORE_PEOPLE', unitId: 'uA', household: 'FAMILY', count: 1 }, {}), err(409), 'one open request at a time');
  assert.ok((await requests.list(mgrA())).some(x => x.id === r.id), 'management sees it');
  await requests.decide(mgrA(), r.id, { approve: true }, reqFor(mgrA()));
  assert.deepEqual(prisma.db.unit.find(u => u.id === 'uA').householdExtra, { MAID: 1 });
  assert.equal((await household.listForOwner(owner())).units[0].limits.MAID, 2);
  await addMaid();
  await assert.rejects(addMaid(), err(400), 'now 2 of 2');
});

test('more household places: only the owner, only own unit', async () => {
  reset();
  prisma.db.unit.push({ id: 'uOther', siteId: 'siteA', code: 'A-9', ownerId: 'ownerBoth' });
  await assert.rejects(requests.create(owner(), { kind: 'MORE_PEOPLE', unitId: 'uOther', household: 'FAMILY', count: 2 }, {}), err(404));
  const tenantCtx = { ...owner(), role: 'TENANT' };
  await assert.rejects(requests.create(tenantCtx, { kind: 'MORE_PEOPLE', unitId: 'uA', household: 'FAMILY', count: 2 }, {}), err(403));
});

test('cancel: own waiting request only; an answered one cannot be taken back', async () => {
  reset();
  const r = await requests.create(owner(), { kind: 'MORE_CARS', count: 2 }, reqFor(owner()));
  await assert.rejects(requests.cancel(ctxFor(prisma, 'ownerBoth', 'siteA'), r.id, {}), err(404), 'not mine');
  await requests.cancel(owner(), r.id, reqFor(owner()));
  assert.ok(!prisma.db.ownerRequest.some(x => x.id === r.id));
  assert.ok(prisma.db.auditLog.some(a => a.action === 'REQUEST_CANCELLED'));
  const done = await requests.create(owner(), { kind: 'MORE_CARS', count: 1 }, {});
  await requests.decide(mgrA(), done.id, { approve: false, reason: 'No space' }, {});
  await assert.rejects(requests.cancel(owner(), done.id, {}), err(409));
});

test('news edit (same rules as delete); feedback reaches the managers and the audit log; photo must be a photo of this compound', async () => {
  reset();
  const elhelb = ctxFor(prisma, 'elhelbOwner', null);
  const post = await news.create(elhelb, { title: 'Water cut', body: 'Tuesday', siteId: 'siteA' }, reqFor(elhelb));
  const fixed = await news.update(elhelb, post.id, { body: 'Wednesday' }, reqFor(elhelb));
  assert.deepEqual([fixed.title, fixed.body], ['Water cut', 'Wednesday']);
  assert.ok(prisma.db.auditLog.some(a => a.action === 'NEWS_UPDATE'));

  prisma.db.user.find(u => u.id === 'mgrA').email = 'mgr@example.com';
  await authService.sendFeedback(owner(), { message: 'The gate beeps all night.' }, reqFor(owner()));
  assert.equal(mails.at(-1).to, 'mgr@example.com');
  assert.ok(prisma.db.auditLog.some(a => a.action === 'FEEDBACK_SENT' && a.details.message === 'The gate beeps all night.'));

  const photo = 'local:siteA/photo/00000000-0000-0000-0000-000000000001.jpg';
  const me = await authService.updateMe(owner(), { photo }, {});
  assert.equal(me.photo, photo);
  await assert.rejects(authService.updateMe(owner(), { photo: ID }, {}), err(400), 'papers are not a photo');
  await assert.rejects(authService.updateMe(owner(), { photo: 'local:siteB/photo/00000000-0000-0000-0000-000000000001.jpg' }, {}), err(400));
});
