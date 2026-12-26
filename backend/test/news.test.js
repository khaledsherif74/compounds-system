const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, seedWorld, ctxFor, reqFor } = require('../test-support/world');

const { prisma } = setup();
const news = require('../src/services/news.service');
const authService = require('../src/services/auth.service');
const mailService = require('../src/services/mail.service');
const { permissionsFor } = require('../src/constants/permissions');

const err = code => e => e.statusCode === code;
const flush = () => require('node:timers/promises').setImmediate();
const mails = [];
mailService.sendAlertEmail = async m => mails.push(m);
const elhelb = () => ctxFor(prisma, 'elhelbOwner', null);
const engineerB = () => ctxFor(prisma, 'elhelbEng', null);
const reset = () => {
  for (const k of Object.keys(prisma.db)) prisma.db[k].length = 0;
  mails.length = 0;
  seedWorld(prisma);
  prisma.db.user.push({ id: 'elhelbEng', firstName: 'Eng', lastName: 'B', username: 'eng', phone: '01000009999', email: null, adminLevel: 'ENGINEER', allSites: false, isActive: true, createdAt: new Date() });
  prisma.db.adminSiteAccess.push({ userId: 'elhelbEng', siteId: 'siteB' });
  prisma.db.user.find(u => u.id === 'ownerA').email = 'a@example.test';
  prisma.db.user.find(u => u.id === 'ownerB').email = 'b@example.test';
};
const post = (ctx, body) => news.create(ctx, body, reqFor(ctx));

test('rights: Elhelb Owner / Engineer write news; Support, managers and residents do not', () => {
  assert.ok(permissionsFor('ELHELB_OWNER').includes('news:manage'));
  assert.ok(permissionsFor('ELHELB_ENGINEER').includes('news:manage'));
  for (const role of ['ELHELB_SUPPORT', 'MANAGER', 'OWNER', 'TENANT', 'HOUSEHOLD']) {
    assert.ok(!permissionsFor(role).includes('news:manage'), role);
  }
});

test('one compound or every compound; residents read theirs; Activity alert + one email each; audited', async () => {
  reset();
  await post(elhelb(), { title: 'Water cut A', body: 'Tuesday 10-12', siteId: 'siteA' });
  await post(elhelb(), { title: 'Eid hours', body: 'Gates open 24 h', siteId: null });
  await flush();
  const a = await news.forResident(ctxFor(prisma, 'ownerA', 'siteA'));
  const b = await news.forResident(ctxFor(prisma, 'ownerB', 'siteB'));
  assert.deepEqual(a.map(n => n.title).sort(), ['Eid hours', 'Water cut A']);
  assert.deepEqual(b.map(n => n.title), ['Eid hours'], 'compound B does not see compound A news');
  await assert.rejects(news.forResident(ctxFor(prisma, 'mgrA', 'siteA')), err(403), 'news page is for residents');

  const alerts = prisma.db.notification.filter(n => n.kind === 'NEWS');
  assert.ok(alerts.some(n => n.userId === 'ownerA' && n.data.title === 'Water cut A'));
  assert.ok(!alerts.some(n => n.userId === 'ownerB' && n.data.title === 'Water cut A'));
  assert.ok(alerts.some(n => n.userId === 'ownerB' && n.data.title === 'Eid hours'));
  assert.ok(mails.every(m => !m.to.includes(',')), 'never several residents in one email');
  assert.ok(prisma.db.auditLog.some(l => l.action === 'NEWS_POST'));
});

test('an Engineer with chosen compounds: only those, never "every compound"; delete follows the same rule', async () => {
  reset();
  await assert.rejects(post(engineerB(), { title: 'Hello', body: 'Text here', siteId: 'siteA' }), err(404));
  await assert.rejects(post(engineerB(), { title: 'Hello', body: 'Text here', siteId: null }), err(403));
  const mine = await post(engineerB(), { title: 'Hello B', body: 'Text here', siteId: 'siteB' });
  const aPost = await post(elhelb(), { title: 'Only A', body: 'Text here', siteId: 'siteA' });
  assert.deepEqual((await news.list(engineerB())).map(n => n.title), ['Hello B']);
  await assert.rejects(news.remove(engineerB(), aPost.id, {}), err(404));
  await news.remove(engineerB(), mine.id, reqFor(engineerB()));
  assert.ok(!prisma.db.news.some(n => n.id === mine.id));
  assert.ok(prisma.db.auditLog.some(l => l.action === 'NEWS_DELETE'));
});

test('Edit details: name and email change at once, a used email is refused, phone is not editable here', async () => {
  reset();
  const ctx = ctxFor(prisma, 'ownerA', 'siteA');
  const me = await authService.updateMe(ctx, { firstName: 'Omar', email: 'new@example.test' }, reqFor(ctx));
  assert.deepEqual([me.firstName, me.email], ['Omar', 'new@example.test']);
  await assert.rejects(authService.updateMe(ctx, { email: 'b@example.test' }, {}), err(409));
  await authService.updateMe(ctx, { email: '' }, {});
  assert.equal(prisma.db.user.find(u => u.id === 'ownerA').email, null, 'email removed');
  const before = prisma.db.user.find(u => u.id === 'ownerA').phone;
  await authService.updateMe(ctx, { phone: '01099999999', firstName: 'X1' }, {});
  assert.equal(prisma.db.user.find(u => u.id === 'ownerA').phone, before, 'phone goes through a request');
  assert.ok(prisma.db.auditLog.some(l => l.action === 'PROFILE_UPDATE'));
});
