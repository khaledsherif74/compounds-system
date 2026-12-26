const test = require('node:test');
const assert = require('node:assert/strict');
const { createTenantMiddleware } = require('../src/middlewares/tenant.middleware');

const options = {
  baseDomain: 'example.com',
  adminSubdomain: 'admin',
};

const sites = {
  compound1: { id: 's1', subdomain: 'compound1', status: 'ACTIVE' },
  frozen: { id: 's2', subdomain: 'frozen', status: 'SUSPENDED' },
};
const findSite = async sub => sites[sub] || null;

const run = async (headers, query) => {
  const req = { headers, query };
  let error = null;
  let called = false;
  await createTenantMiddleware({ findSite, options })(req, {}, err => {
    called = true;
    error = err || null;
  });
  assert.equal(called, true, 'next() must be called exactly once');
  return { req, error };
};

test('active site: req.tenant has the site', async () => {
  const { req, error } = await run({ origin: 'https://compound1.example.com' });
  assert.equal(error, null);
  assert.deepEqual(req.tenant, { kind: 'site', site: sites.compound1 });
});

test('admin host: kind admin, no site', async () => {
  const { req, error } = await run({ origin: 'https://admin.example.com' });
  assert.equal(error, null);
  assert.deepEqual(req.tenant, { kind: 'admin', site: null });
});

test('unknown host passes through as kind none (old single-site behaviour)', async () => {
  const { req, error } = await run({
    origin: 'https://compound-management.vercel.app',
  });
  assert.equal(error, null);
  assert.deepEqual(req.tenant, { kind: 'none', site: null });
  const noOrigin = await run({});
  assert.deepEqual(noOrigin.req.tenant, { kind: 'none', site: null });
});

test('unknown subdomain: 404', async () => {
  const { error } = await run({ origin: 'https://nope.example.com' });
  assert.equal(error.statusCode, 404);
});

test('suspended site: 403', async () => {
  const { error } = await run({ origin: 'https://frozen.example.com' });
  assert.equal(error.statusCode, 403);
});

test('malformed subdomain: 400', async () => {
  const { error } = await run({ origin: 'https://a.b.example.com' });
  assert.equal(error.statusCode, 400);
});

test('the compound comes from the X-Site header, or from the address of a picture', async () => {
  const ok = await run({ 'x-site': 'compound1' });
  assert.equal(ok.req.tenant.site.id, 's1');
  const picture = await run({}, { 'x-site': 'compound1' });
  assert.equal(picture.req.tenant.site.id, 's1');
  assert.equal((await run({ 'x-site': 'frozen' })).error.statusCode, 403);
});

test('database error is passed to next, not thrown', async () => {
  const req = { headers: { origin: 'https://compound1.example.com' } };
  let error = null;
  await createTenantMiddleware({
    findSite: async () => {
      throw new Error('db down');
    },
    options,
  })(req, {}, err => {
    error = err;
  });
  assert.equal(error.message, 'db down');
});
