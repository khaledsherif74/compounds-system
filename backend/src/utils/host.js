const LABEL_RE = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;

const RESERVED_SUBDOMAINS = Object.freeze([
  'admin',
  'www',
  'api',
  'app',
  'mail',
  'static',
  'assets',
  'cdn',
  'status',
]);

const isValidSubdomain = value =>
  typeof value === 'string' &&
  value.length >= 3 &&
  value.length <= 30 &&
  LABEL_RE.test(value) &&
  !RESERVED_SUBDOMAINS.includes(value);

const parseOriginUrl = origin => {
  if (typeof origin !== 'string' || !origin) return null;
  try {
    const url = new URL(origin);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    return url;
  } catch {
    return null;
  }
};

const resolveSiteContext = (
  { origin, siteHeader } = {},
  { baseDomain = '', adminSubdomain = 'admin' } = {},
) => {
  // The app sends the compound from its path (/ethmar). It only picks the compound:
  // access is still checked against the user's membership.
  if (typeof siteHeader === 'string' && siteHeader) {
    const value = siteHeader.trim().toLowerCase();
    if (value === adminSubdomain) return { kind: 'admin' };
    if (LABEL_RE.test(value)) return { kind: 'site', subdomain: value };
    return { kind: 'invalid' };
  }

  const base = String(baseDomain || '')
    .trim()
    .toLowerCase();

  const url = parseOriginUrl(origin);
  if (base && url) {
    const host = url.hostname.toLowerCase();
    if (host === base || host === `www.${base}`) return { kind: 'none' };
    if (host.endsWith(`.${base}`)) {
      const label = host.slice(0, -(base.length + 1));
      if (label === adminSubdomain) return { kind: 'admin' };
      if (!LABEL_RE.test(label)) return { kind: 'invalid' };
      return { kind: 'site', subdomain: label };
    }
  }

  return { kind: 'none' };
};

const isOriginAllowed = (
  origin,
  { allowedOrigins = [], baseDomain = '', allowHttp = false } = {},
) => {
  if (!origin) return true;
  if (allowedOrigins.includes(origin)) return true;

  const base = String(baseDomain || '')
    .trim()
    .toLowerCase();
  if (!base) return false;

  const url = parseOriginUrl(origin);
  if (!url) return false;
  if (url.protocol !== 'https:' && !(allowHttp && url.protocol === 'http:')) {
    return false;
  }

  const host = url.hostname.toLowerCase();
  if (!host.endsWith(`.${base}`)) return false;
  const label = host.slice(0, -(base.length + 1));
  return LABEL_RE.test(label);
};

module.exports = {
  RESERVED_SUBDOMAINS,
  isValidSubdomain,
  resolveSiteContext,
  isOriginAllowed,
};
