function assertSeedAllowed(env = process.env) {
  if (String(env.NODE_ENV || '').toLowerCase() === 'production') {
    throw new Error(
      'Refusing to run the seed: NODE_ENV=production. The seed deletes ALL data.',
    );
  }
  if (env.ALLOW_SEED_WIPE !== 'true') {
    throw new Error(
      'Refusing to run the seed: it deletes ALL data. Run with ALLOW_SEED_WIPE=true to confirm.',
    );
  }
}

module.exports = { assertSeedAllowed };
