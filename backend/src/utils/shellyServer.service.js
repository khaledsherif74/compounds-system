const ApiError = require('../utils/ApiError');

const { shellyHost, shellyAuthKey } = require('../config/env');

const turnSwitch = async (deviceId, channel, on, toggleAfter) => {
  const params = new URLSearchParams({
    auth_key: shellyAuthKey,
  });

  const response = await fetch(
    `https://${shellyHost}/v2/devices/api/set/switch?${params.toString()}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        id: deviceId,
        channel,
        on,
        ...(toggleAfter ? { toggle_after: toggleAfter } : {}),
      }),
    },
  );

  const responseText = await response.text();

  if (!response.ok) {
    throw new ApiError(
      response.status,
      `Shelly error: ${responseText || response.statusText}`,
    );
  }

  return responseText ? JSON.parse(responseText) : null;
};

exports.turnOn = async (deviceId, channel = 0) => {
  return turnSwitch(deviceId, channel, true);
};

exports.turnOff = async (deviceId, channel = 0) => {
  return turnSwitch(deviceId, channel, false);
};

exports.turnOnForFiveSeconds = async (deviceId, channel = 0) => {
  return turnSwitch(deviceId, channel, true, 5);
};
