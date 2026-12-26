const test = require('node:test');
const assert = require('node:assert/strict');
const can = require('../src/middlewares/permission.middleware');
const { requireSite, siteFilter } = require('../src/utils/scope');

const run = (mw, req) => {
  let err = null;
  mw(req, {}, e => {
    err = e || null;
  });
  return err;
};

test('can(): no ctx = 401', () => {
  assert.equal(run(can('a:b'), {}).statusCode, 401);
});

test('can(): allowed when holding at least one of the permissions', () => {
  const req = { ctx: { permissions: ['x:y', 'a:b'] } };
  assert.equal(run(can('nope:1', 'a:b'), req), null);
});

test('can(): 403 when holding none', () => {
  const req = { ctx: { permissions: ['x:y'] } };
  assert.equal(run(can('a:b'), req).statusCode, 403);
});

test('requireSite: id when there is a site, 400 when not', () => {
  assert.equal(requireSite({ site: { id: 'A' } }), 'A');
  assert.throws(() => requireSite({ site: null }), e => e.statusCode === 400);
  assert.throws(() => requireSite(undefined), e => e.statusCode === 400);
});

test('siteFilter: filter for a compound, null for admin-wide', () => {
  assert.deepEqual(siteFilter({ site: { id: 'A' } }), { siteId: 'A' });
  assert.equal(siteFilter({ site: null }), null);
});
