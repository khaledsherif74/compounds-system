const CACHE_KEY = 'cm:appId';

export const loadAppId = () => {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null');
  } catch {
    return null;
  }
};
export const saveAppId = data => {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(data));
  } catch {
    // private mode: the QR still works while the page is open
  }
};
export const forgetAppId = () => {
  try {
    localStorage.removeItem(CACHE_KEY);
  } catch {
    // nothing stored
  }
};

const hexBytes = hex => new Uint8Array(hex.match(/../g).map(b => parseInt(b, 16)));
const toHex = buffer =>
  [...new Uint8Array(buffer)].map(b => b.toString(16).padStart(2, '0')).join('');

export const windowOf = (now, period) => Math.floor(now / 1000 / period);

export const appIdCode = async (data, now = Date.now()) => {
  const window = windowOf(now, data.period);
  const key = await crypto.subtle.importKey(
    'raw',
    hexBytes(data.secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const mac = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(`${data.id}.${window}`),
  );
  return `${data.prefix}.${data.id}.${window}.${toHex(mac).slice(0, 16)}`;
};
