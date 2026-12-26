const RELAY_HOST_RE =
  /^[A-Za-z0-9]([A-Za-z0-9.-]{0,98}[A-Za-z0-9])?(:\d{1,5})?$/;

const isValidRelayHost = value => {
  if (typeof value !== 'string' || !RELAY_HOST_RE.test(value)) return false;
  const port = value.split(':')[1];
  if (port === undefined) return true;
  const n = Number(port);
  return n >= 1 && n <= 65535;
};

const clean = v => (typeof v === 'string' && v.trim() ? v.trim() : null);

const pickRelay = (gate, direction, { envEntry, envExit, singleSite }) => {
  const isExit = direction === 'EXIT';
  const own = clean(isExit ? gate?.relayExitId : gate?.relayEntryId);
  const fallback = singleSite ? clean(isExit ? envExit : envEntry) : null;
  const host = own || fallback;
  return host ? { host, channel: isExit ? 1 : 0 } : null;
};

module.exports = { RELAY_HOST_RE, isValidRelayHost, pickRelay };
