const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const ApiError = require('./ApiError');

const TYPES = {
  'image/jpeg': { ext: 'jpg', magic: [0xff, 0xd8, 0xff] },
  'image/png': { ext: 'png', magic: [0x89, 0x50, 0x4e, 0x47] },
  'image/webp': {
    ext: 'webp',
    magic: [0x52, 0x49, 0x46, 0x46],
    magic2: [8, [0x57, 0x45, 0x42, 0x50]],
  },
  'application/pdf': { ext: 'pdf', magic: [0x25, 0x50, 0x44, 0x46] },
};
const KINDS = ['license', 'gate-event', 'papers', 'photo'];
const SEGMENT = /^[A-Za-z0-9-]{1,64}$/;
const NAME = /^[a-f0-9-]{36}\.(jpg|png|webp|pdf)$/;

const startsWith = (buf, bytes, offset = 0) =>
  bytes.every((b, i) => buf[offset + i] === b);

const detectType = buffer => {
  for (const [mime, t] of Object.entries(TYPES)) {
    if (!startsWith(buffer, t.magic)) continue;
    if (t.magic2 && !startsWith(buffer, t.magic2[1], t.magic2[0])) continue;
    return { mime, ext: t.ext };
  }
  return null;
};

const checkFile = (buffer, maxBytes) => {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0)
    throw new ApiError(400, 'The file is empty.');
  if (buffer.length > maxBytes) {
    throw new ApiError(
      413,
      `The file is too big (max ${Math.round(maxBytes / 1048576)} MB).`,
    );
  }
  const type = detectType(buffer);
  if (!type)
    throw new ApiError(415, 'Only JPG, PNG, WebP or PDF files are allowed.');
  return type;
};

const sha1 = s => crypto.createHash('sha1').update(s).digest();
const uploadSignature = (params, secret) =>
  sha1(
    Object.keys(params)
      .sort()
      .map(k => `${k}=${params[k]}`)
      .join('&') + secret,
  ).toString('hex');
const deliverySignature = (toSign, secret) =>
  `s--${sha1(toSign + secret)
    .toString('base64url')
    .slice(0, 8)}--`;

const parseKey = value => {
  const m = /^(local|cloudinary):([^/]+)\/([^/]+)\/([^/]+)$/.exec(
    String(value ?? ''),
  );
  if (!m || !SEGMENT.test(m[2]) || !KINDS.includes(m[3]) || !NAME.test(m[4]))
    return null;
  return { driver: m[1], siteId: m[2], kind: m[3], name: m[4] };
};
const isStoredKey = value => Boolean(parseKey(value));

const createStorage = config => {
  const driver = config.storageDriver === 'cloudinary' ? 'cloudinary' : 'local';
  const maxBytes = (config.uploadMaxMb ?? 5) * 1048576;
  const uploadDir = path.resolve(config.uploadDir || 'uploads');
  const cld = {
    cloud: config.cloudinaryCloudName,
    key: config.cloudinaryApiKey,
    secret: config.cloudinaryApiSecret,
    folder: config.cloudinaryFolder || 'compound-gate',
  };
  const fetchImpl = config.fetch ?? fetch;

  const localPath = k => path.join(uploadDir, k.siteId, k.kind, k.name);
  const publicId = k =>
    `${cld.folder}/${k.siteId}/${k.kind}/${k.name.replace(/\.[a-z]+$/, '')}`;

  const save = async ({ siteId, kind, buffer }) => {
    if (!SEGMENT.test(String(siteId)) || !KINDS.includes(kind)) {
      throw new ApiError(400, 'Invalid storage target.');
    }
    const { mime, ext } = checkFile(buffer, maxBytes);
    const k = { driver, siteId, kind, name: `${crypto.randomUUID()}.${ext}` };

    if (driver === 'local') {
      await fs.mkdir(path.dirname(localPath(k)), { recursive: true });
      await fs.writeFile(localPath(k), buffer, { flag: 'wx' });
    } else {
      if (!cld.cloud || !cld.key || !cld.secret)
        throw new ApiError(500, 'Cloudinary is not configured.');
      const params = {
        public_id: publicId(k),
        timestamp: Math.floor(Date.now() / 1000),
        type: 'authenticated',
      };
      const form = new FormData();
      form.append('file', new Blob([buffer], { type: mime }), k.name);
      for (const [name, v] of Object.entries(params))
        form.append(name, String(v));
      form.append('api_key', cld.key);
      form.append('signature', uploadSignature(params, cld.secret));
      const res = await fetchImpl(
        `https://api.cloudinary.com/v1_1/${cld.cloud}/image/upload`,
        {
          method: 'POST',
          body: form,
        },
      );
      if (!res.ok)
        throw new ApiError(502, `Cloudinary upload failed (${res.status}).`);
    }
    return `${k.driver}:${k.siteId}/${k.kind}/${k.name}`;
  };

  const locate = value => {
    const k = parseKey(value);
    if (!k) throw new ApiError(404, 'File not found.');
    if (k.driver === 'local') return { path: localPath(k), name: k.name };
    const toSign = `${publicId(k)}.${k.name.split('.').pop()}`;
    return {
      redirect: `https://res.cloudinary.com/${cld.cloud}/image/authenticated/${deliverySignature(toSign, cld.secret)}/${toSign}`,
    };
  };

  return { driver, save, locate };
};

module.exports = {
  createStorage,
  parseKey,
  isStoredKey,
  detectType,
  uploadSignature,
  deliverySignature,
  KINDS,
};
