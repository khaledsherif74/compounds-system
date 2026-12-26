const ApiError = require('../utils/ApiError');
const { shellyIpEntry } = require('../config/env');

exports.turnOn = async () => {
  const response = await fetch(
    `http://${shellyIpEntry}/rpc/Switch.Set?id=0&on=true`,
  );

  if (!response.ok) {
    throw new ApiError(response.status, 'Shelly error');
  }

  return await response.json();
};

exports.turnOff = async () => {
  const response = await fetch(
    `http://${shellyIpEntry}/rpc/Switch.Set?id=0&on=false`,
  );

  if (!response.ok) {
    throw new ApiError(response.status, 'Shelly error');
  }

  return await response.json();
};

exports.turnOnForFiveSeconds = async (ip, id) => {
  const response = await fetch(
    `http://${ip}/rpc/Switch.Set?id=${id}&on=true&toggle_after=5`,
  );

  if (!response.ok) {
    throw new ApiError(response.status, 'Shelly error');
  }

  return await response.json();
};

exports.setSwitch = async (ip, id, on) => {
  const response = await fetch(
    `http://${ip}/rpc/Switch.Set?id=${id}&on=${on ? 'true' : 'false'}`,
  );
  if (!response.ok) throw new ApiError(response.status, 'Shelly error');
  return await response.json();
};
