const test = require('node:test');
const assert = require('node:assert/strict');
const { assertSeedAllowed } = require('../prisma/seedGuard');

test('seed refuses in production, even with the confirm flag', () => {
  assert.throws(
    () => assertSeedAllowed({ NODE_ENV: 'production', ALLOW_SEED_WIPE: 'true' }),
    /NODE_ENV=production/,
  );
  assert.throws(
    () => assertSeedAllowed({ NODE_ENV: 'Production', ALLOW_SEED_WIPE: 'true' }),
    /NODE_ENV=production/,
  );
});

test('seed refuses without ALLOW_SEED_WIPE=true', () => {
  assert.throws(() => assertSeedAllowed({}), /ALLOW_SEED_WIPE=true/);
  assert.throws(
    () => assertSeedAllowed({ NODE_ENV: 'development', ALLOW_SEED_WIPE: 'yes' }),
    /ALLOW_SEED_WIPE=true/,
  );
});

test('seed runs in development with the confirm flag', () => {
  assert.doesNotThrow(() =>
    assertSeedAllowed({ NODE_ENV: 'development', ALLOW_SEED_WIPE: 'true' }),
  );
  assert.doesNotThrow(() => assertSeedAllowed({ ALLOW_SEED_WIPE: 'true' }));
});
