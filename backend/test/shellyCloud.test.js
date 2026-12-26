const test = require('node:test');
const assert = require('node:assert/strict');
const { stub } = require('../test-support/world');

stub('config/env', { shellyHost: 'shelly.test', shellyAuthKey: 'secret-key' });
const cloud = require('../src/services/shellyCloud.service');

test('calls wait their turn (one a second) and errors never show the key', async t => {
  const seen = [];
  t.mock.method(global, 'fetch', async (url, { body }) => {
    seen.push({ at: Date.now(), url, body: JSON.parse(body) });
    return seen.length === 1
      ? new Response('{"failedCommands":{"AAAA11_0":"DEVICE_OFFLINE"}}')
      : new Response('{"error":"BAD_REQUEST"}', { status: 400 });
  });
  const [failed, second] = await Promise.allSettled([
    cloud.setSwitches(['aaaa11_0'], true),
    cloud.getStates(['aaaa11'], ['switch:0']),
  ]);
  assert.deepEqual(failed.value, ['aaaa11_0']);
  assert.deepEqual(seen[0].body, {
    switch: { ids: ['aaaa11_0'], command: { on: true } },
  });
  assert.ok(seen[1].at - seen[0].at >= 1000);
  assert.equal(second.reason.statusCode, 502);
  assert.match(second.reason.message, /BAD_REQUEST/);
  assert.doesNotMatch(second.reason.message, /secret-key/);
});
