const ApiError = require('../utils/ApiError');
const { shellyHost, shellyAuthKey } = require('../config/env');

// Shelly allows one request per second for the whole account.
const GAP_MS = 1100;
const MAX_IDS = 10;

let queue = Promise.resolve();

const send = async (path, body) => {
  let response;
  try {
    response = await fetch(
      `https://${shellyHost}/v2/devices/api/${path}?${new URLSearchParams({ auth_key: shellyAuthKey })}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(10000),
      },
    );
  } catch {
    throw new ApiError(502, 'Shelly did not answer. Try again in a moment.');
  }
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    // Not JSON: only the status code is useful.
  }
  if (!response.ok)
    throw new ApiError(
      502,
      `Shelly refused the request (${data?.error ?? response.status}).`,
    );
  return data;
};

const call = (path, body) => {
  if (!exports.isConfigured())
    return Promise.reject(
      new ApiError(503, 'The Shelly account is not set up on the server.'),
    );
  const run = queue.then(() => send(path, body));
  queue = run
    .catch(() => {})
    .then(() => new Promise(resolve => setTimeout(resolve, GAP_MS)));
  return run;
};

exports.isConfigured = () => Boolean(shellyHost && shellyAuthKey);
exports.MAX_IDS = MAX_IDS;

exports.getStates = async (ids, pick) =>
  (await call('get', { ids, select: ['status'], pick: { status: pick } })) ??
  [];

// Returns the keys ("<device>_<channel>", lower case) that did not switch.
exports.setSwitches = async (keys, on) => {
  const data = await call('set/groups', {
    switch: { ids: keys, command: { on } },
  });
  return Object.keys(data?.failedCommands ?? {}).map(k => k.toLowerCase());
};
