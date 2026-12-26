const test = require('node:test');
const assert = require('node:assert/strict');
const {
  isValidSubdomain,
  resolveSiteContext,
  isOriginAllowed,
} = require('../src/utils/host');

const opts = { baseDomain: 'example.com', adminSubdomain: 'admin' };

test('resolveSiteContext: site subdomain', () => {
  assert.deepEqual(
    resolveSiteContext({ origin: 'https://compound1.example.com' }, opts),
    { kind: 'site', subdomain: 'compound1' },
  );
});

test('resolveSiteContext: works with port and upper case', () => {
  assert.deepEqual(
    resolveSiteContext({ origin: 'https://Palm-October.Example.com:8443' }, opts),
    { kind: 'site', subdomain: 'palm-october' },
  );
});

test('resolveSiteContext: admin subdomain', () => {
  assert.deepEqual(
    resolveSiteContext({ origin: 'https://admin.example.com' }, opts),
    { kind: 'admin' },
  );
});

test('resolveSiteContext: root domain and www are not a site', () => {
  assert.deepEqual(resolveSiteContext({ origin: 'https://example.com' }, opts), {
    kind: 'none',
  });
  assert.deepEqual(
    resolveSiteContext({ origin: 'https://www.example.com' }, opts),
    { kind: 'none' },
  );
});

test('resolveSiteContext: other hosts are none (old vercel url, localhost)', () => {
  for (const origin of [
    'https://compound-management.vercel.app',
    'http://localhost:5173',
    'https://evil-example.com',
    'https://example.com.evil.com',
  ]) {
    assert.deepEqual(resolveSiteContext({ origin }, opts), { kind: 'none' }, origin);
  }
});

test('resolveSiteContext: nested or malformed label is invalid', () => {
  assert.deepEqual(
    resolveSiteContext({ origin: 'https://a.b.example.com' }, opts),
    { kind: 'invalid' },
  );
  assert.deepEqual(
    resolveSiteContext({ origin: 'https://-bad.example.com' }, opts),
    { kind: 'invalid' },
  );
});

test('resolveSiteContext: no origin, junk origin, feature off', () => {
  assert.deepEqual(resolveSiteContext({}, opts), { kind: 'none' });
  assert.deepEqual(resolveSiteContext({ origin: 'null' }, opts), { kind: 'none' });
  assert.deepEqual(resolveSiteContext({ origin: 'ftp://x.example.com' }, opts), {
    kind: 'none',
  });
  assert.deepEqual(
    resolveSiteContext({ origin: 'https://compound1.example.com' }, { baseDomain: '' }),
    { kind: 'none' },
  );
});

test('resolveSiteContext: the X-Site header (the path of the app) picks the compound', () => {
  const origin = 'https://compound-management.vercel.app';
  const at = (siteHeader, more = {}) => resolveSiteContext({ origin, siteHeader, ...more }, opts);
  assert.deepEqual(at('compound1'), { kind: 'site', subdomain: 'compound1' });
  assert.deepEqual(at('Admin'), { kind: 'admin' });
  assert.deepEqual(at('a b'), { kind: 'invalid' });
  assert.deepEqual(at(''), { kind: 'none' });
  assert.deepEqual(at('compound2', { origin: 'https://compound1.example.com' }), {
    kind: 'site',
    subdomain: 'compound2',
  });
});

test('isValidSubdomain', () => {
  for (const ok of ['compound1', 'palm-october', 'abc']) {
    assert.equal(isValidSubdomain(ok), true, ok);
  }
  for (const bad of [
    'ab',
    'a'.repeat(31),
    'Admin',
    'admin',
    'www',
    'api',
    '-abc',
    'abc-',
    'ab_c',
    'a.b',
    'مجمع',
    '',
    null,
    undefined,
    42,
  ]) {
    assert.equal(isValidSubdomain(bad), false, String(bad));
  }
});

test('isOriginAllowed: old behaviour kept', () => {
  const allowedOrigins = ['https://compound-management.vercel.app'];
  assert.equal(isOriginAllowed(undefined, { allowedOrigins }), true);
  assert.equal(
    isOriginAllowed('https://compound-management.vercel.app', { allowedOrigins }),
    true,
  );
  assert.equal(isOriginAllowed('https://other.com', { allowedOrigins }), false);
});

test('isOriginAllowed: wildcard subdomains of baseDomain', () => {
  const o = { allowedOrigins: [], baseDomain: 'example.com' };
  assert.equal(isOriginAllowed('https://compound1.example.com', o), true);
  assert.equal(isOriginAllowed('https://admin.example.com', o), true);
  assert.equal(isOriginAllowed('https://a.b.example.com', o), false);
  assert.equal(isOriginAllowed('https://example.com.evil.com', o), false);
  assert.equal(isOriginAllowed('https://evilexample.com', o), false);
  assert.equal(isOriginAllowed('http://compound1.example.com', o), false);
  assert.equal(
    isOriginAllowed('http://compound1.example.com', { ...o, allowHttp: true }),
    true,
  );
});

test('isOriginAllowed: baseDomain empty = wildcard off', () => {
  assert.equal(
    isOriginAllowed('https://compound1.example.com', { allowedOrigins: [] }),
    false,
  );
});
