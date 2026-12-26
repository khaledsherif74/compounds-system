const ApiError = require('../utils/ApiError');

const PRIVATE_IP =
  /^(10\.\d+|192\.168|172\.(1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}$/;

// Direct to the device over the compound network: the Shelly cloud key cannot save schedules.
exports.rpc = async (ip, method, params = {}) => {
  if (!PRIVATE_IP.test(ip ?? ''))
    throw new ApiError(502, 'The local network address is not known.');
  let response;
  try {
    response = await fetch(`http://${ip}/rpc/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    throw new ApiError(
      502,
      'The server cannot reach it on the compound network.',
    );
  }
  if (response.status === 401)
    throw new ApiError(502, 'It is locked with a password.');
  const data = await response.json().catch(() => null);
  if (!response.ok)
    throw new ApiError(502, data?.message ?? 'It refused the request.');
  return data;
};
