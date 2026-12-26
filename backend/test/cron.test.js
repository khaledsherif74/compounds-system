const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { setup, seedWorld } = require('../test-support/world');

const { prisma } = setup();
const config = require('../src/config/env');
const { router, JOBS } = require('../src/routes/cron.routes');

test('F4 cron trigger: off without a secret, 401 with a wrong one, runs the job with the right one', async () => {
  seedWorld(prisma);
  let ran = 0;
  JOBS.cleanup = async () => ({ ran: ++ran });
  const app = express().use('/cron', router);
  const server = app.listen(0);
  const url = `http://127.0.0.1:${server.address().port}/cron`;
  const post = (job, secret) =>
    fetch(`${url}/${job}`, { method: 'POST', headers: secret ? { Authorization: `Bearer ${secret}` } : {} });
  try {
    config.cronSecret = '';
    assert.equal((await post('cleanup', 'anything')).status, 404, 'no secret set = trigger off');
    config.cronSecret = 's3cret-value';
    assert.equal((await post('cleanup')).status, 401);
    assert.equal((await post('cleanup', 'wrong')).status, 401);
    assert.equal((await post('nope', 's3cret-value')).status, 404);
    const ok = await post('cleanup', 's3cret-value');
    assert.equal(ok.status, 200);
    assert.deepEqual((await ok.json()).data, { ran: 1 });
  } finally {
    server.close();
    config.cronSecret = '';
  }
});
