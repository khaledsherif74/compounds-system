const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, seedWorld, ctxFor, reqFor } = require('../test-support/world');

const { prisma, calls } = setup();
const siteService = require('../src/services/site.service');
const userService = require('../src/services/user.service');

const err = code => e => e.statusCode === code;
const elhelb = () => ctxFor(prisma, 'elhelbOwner', null);
const mgrA = () => ctxFor(prisma, 'mgrA', 'siteA');
const reset = () => {
  for (const k of Object.keys(prisma.db)) prisma.db[k].length = 0;
  calls.invites.length = 0;
  seedWorld(prisma);
};
const person = extra => ({ firstName: 'Sara', lastName: 'Adel', username: `u${Date.now()}${Math.random()}`.slice(0, 20), phone: '01155566677', ...extra });

test('F1: Add site with no typed password = the first manager gets an email invite', async () => {
  reset();
  const r = await siteService.createSite(
    elhelb(),
    { name: 'Palm Hills', subdomain: 'palm', manager: person({ email: 'sara@example.com' }) },
    reqFor(elhelb()),
  );
  assert.equal(r.inviteSent, true);
  assert.equal(calls.invites.length, 1);
  assert.equal(calls.invites[0][0], r.manager.id);
  assert.match(prisma.db.user.find(u => u.id === r.manager.id).password, /^hashed:[0-9a-f]{64}$/, 'random, nobody knows it');
});

test('F1: no password and no email = 400 and nothing is left behind; a typed password still works', async () => {
  reset();
  const sites = prisma.db.site.length;
  await assert.rejects(
    siteService.createSite(elhelb(), { name: 'No Mail', subdomain: 'nomail', manager: person() }, reqFor(elhelb())),
    err(400),
  );
  assert.equal(prisma.db.site.length, sites, 'the new compound was removed again');
  const typed = await siteService.createSite(
    elhelb(),
    { name: 'Typed', subdomain: 'typed', manager: person({ password: 'secret123' }) },
    reqFor(elhelb()),
  );
  assert.equal(typed.inviteSent, null);
  assert.equal(calls.invites.length, 0);
});

test('F1: staff added by a manager without a password get an invite too', async () => {
  reset();
  const r = await userService.createUser(mgrA(), { ...person({ email: 'guard@example.com', phone: '01155566688' }), role: 'GUARD' }, reqFor(mgrA()));
  assert.equal(r.inviteSent, true);
  await assert.rejects(userService.createUser(mgrA(), { ...person({ phone: '01155566699' }), role: 'GUARD' }, {}), err(400));
});
