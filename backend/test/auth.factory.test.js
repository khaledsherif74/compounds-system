const test = require('node:test');
const assert = require('node:assert/strict');
const { createAuthMiddleware } = require('../src/middlewares/auth.factory');

const siteA = { id: 'A', status: 'ACTIVE' };
const users = {
  u1: { id: 'u1', isActive: true, adminLevel: null, allSites: false },
  off: { id: 'off', isActive: false, adminLevel: null },
  el: { id: 'el', isActive: true, adminLevel: 'ENGINEER', allSites: true },
  elChosen: { id: 'elChosen', isActive: true, adminLevel: 'SUPPORT', allSites: false },
};

const make = (over = {}) =>
  createAuthMiddleware({
    verifyToken: t => {
      if (t === 'bad') throw new Error('bad');
      return { sub: t, jti: `jti-${t}` };
    },
    isRevoked: async jti => jti === 'jti-revoked',
    findUser: async id => users[id] ?? null,
    findMembership: async (uid, sid) =>
      uid === 'u1' && sid === 'A' ? { role: 'OWNER', isActive: true } : null,
    hasAdminAccess: async (uid, sid) => uid === 'elChosen' && sid === 'A',
    findOnlySite: async () => null,
    ...over,
  })();

const run = async (mw, req) => {
  let err = null;
  let called = 0;
  req.headers = req.headers ?? {};
  req.cookies = req.cookies ?? {};
  await mw(req, {}, e => {
    called++;
    err = e || null;
  });
  assert.equal(called, 1, 'next() exactly once');
  return err;
};
const site = { kind: 'site', site: siteA };

test('no token = 401', async () => {
  assert.equal((await run(make(), { tenant: site })).statusCode, 401);
});

test('bad token, revoked token, unknown user, disabled user = 401', async () => {
  assert.equal((await run(make(), { tenant: site, cookies: { token: 'bad' } })).statusCode, 401);
  assert.equal((await run(make(), { tenant: site, cookies: { token: 'revoked' } })).statusCode, 401);
  assert.equal((await run(make(), { tenant: site, cookies: { token: 'ghost' } })).statusCode, 401);
  assert.equal((await run(make(), { tenant: site, cookies: { token: 'off' } })).statusCode, 401);
});

test('Bearer header works like the cookie', async () => {
  const req = { tenant: site, headers: { authorization: 'Bearer u1' } };
  assert.equal(await run(make(), req), null);
  assert.equal(req.ctx.role, 'OWNER');
});

test('member: req.user and req.ctx are set', async () => {
  const req = { tenant: site, cookies: { token: 'u1' } };
  assert.equal(await run(make(), req), null);
  assert.equal(req.user.id, 'u1');
  assert.equal(req.ctx.site.id, 'A');
  assert.equal(req.tokenPayload.jti, 'jti-u1');
});

test('a valid token is NOT enough: member of A on site B = 403', async () => {
  const err = await run(make(), { tenant: { kind: 'site', site: { id: 'B' } }, cookies: { token: 'u1' } });
  assert.equal(err.statusCode, 403);
});

test('compound user on the admin host = 403', async () => {
  const err = await run(make(), { tenant: { kind: 'admin', site: null }, cookies: { token: 'u1' } });
  assert.equal(err.statusCode, 403);
});

test('Elhelb member: admin host ok, any site ok (all sites)', async () => {
  const a = { tenant: { kind: 'admin', site: null }, cookies: { token: 'el' } };
  assert.equal(await run(make(), a), null);
  assert.equal(a.ctx.site, null);
  const b = { tenant: site, cookies: { token: 'el' } };
  assert.equal(await run(make(), b), null);
  assert.equal(b.ctx.role, 'ELHELB_ENGINEER');
});

test('Elhelb member with chosen sites: allowed site ok, other site 403', async () => {
  assert.equal(await run(make(), { tenant: site, cookies: { token: 'elChosen' } }), null);
  const err = await run(make(), { tenant: { kind: 'site', site: { id: 'B' } }, cookies: { token: 'elChosen' } });
  assert.equal(err.statusCode, 403);
});

test('old address (kind none) with one site works for its member', async () => {
  const mw = make({ findOnlySite: async () => siteA });
  const req = { tenant: { kind: 'none', site: null }, cookies: { token: 'u1' } };
  assert.equal(await run(mw, req), null);
  assert.equal(req.ctx.site.id, 'A');
});

test('database failure goes to next(err), not an unhandled throw', async () => {
  const err = await run(make({ findUser: async () => { throw new Error('db down'); } }), { tenant: site, cookies: { token: 'u1' } });
  assert.equal(err.message, 'db down');
});
