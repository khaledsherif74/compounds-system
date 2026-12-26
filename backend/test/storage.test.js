const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  createStorage,
  parseKey,
  detectType,
  uploadSignature,
  deliverySignature,
} = require('../src/utils/storage');

const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const PDF = Buffer.from('%PDF-1.7 test');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'cg-upload-'));

test('Cloudinary upload signature = the example in their docs', () => {
  const sig = uploadSignature(
    { timestamp: 1315060510, public_id: 'sample_image', eager: 'w_400,h_300,c_pad|w_260,h_200,c_crop' },
    'abcd',
  );
  assert.equal(sig, 'bfd09f95f331f558cbd1320e67aa8d488770583e');
});

test('Cloudinary signed delivery URL = the example in their docs', () => {
  assert.equal(
    deliverySignature('c_fill,w_300,h_250/e_grayscale/sample-authenticated.png', 'abcd'),
    's--iDy_JeBq--',
  );
});

test('file type comes from the bytes, not from the name or header', () => {
  assert.equal(detectType(JPG).ext, 'jpg');
  assert.equal(detectType(PDF).ext, 'pdf');
  assert.equal(detectType(Buffer.from('<script>alert(1)</script>')), null);
});

test('local: saved under <dir>/<compound>/<kind>/, key names the driver; size and type checked', async () => {
  const dir = tmp();
  const storage = createStorage({ storageDriver: 'local', uploadDir: dir, uploadMaxMb: 1 });
  const key = await storage.save({ siteId: 'siteA', kind: 'license', buffer: JPG });
  assert.match(key, /^local:siteA\/license\/[a-f0-9-]{36}\.jpg$/);
  const where = storage.locate(key);
  assert.ok(where.path.startsWith(path.join(dir, 'siteA', 'license')));
  assert.deepEqual(fs.readFileSync(where.path), JPG);
  await assert.rejects(
    storage.save({ siteId: 'siteA', kind: 'license', buffer: Buffer.from('nope') }),
    e => e.statusCode === 415,
  );
  await assert.rejects(
    storage.save({ siteId: 'siteA', kind: 'license', buffer: Buffer.concat([JPG, Buffer.alloc(1048576)]) }),
    e => e.statusCode === 413,
  );
});

test('keys cannot point outside the folder (no ../, only known kinds and random names)', () => {
  assert.equal(parseKey('local:../etc/license/x.jpg'), null);
  assert.equal(parseKey('local:siteA/../../passwd'), null);
  assert.equal(parseKey('local:siteA/secrets/00000000-0000-0000-0000-000000000000.jpg'), null);
  assert.equal(parseKey('http://evil/x.jpg'), null);
  assert.ok(parseKey('cloudinary:siteA/gate-event/00000000-0000-0000-0000-000000000000.png'));
});

test('cloudinary: signed private upload to <folder>/<compound>/<kind>/ and a signed delivery link', async () => {
  const sent = [];
  const storage = createStorage({
    storageDriver: 'cloudinary',
    cloudinaryCloudName: 'demo',
    cloudinaryApiKey: 'k1',
    cloudinaryApiSecret: 'abcd',
    cloudinaryFolder: 'cg',
    fetch: async (url, opts) => {
      sent.push({ url, form: opts.body });
      return { ok: true, json: async () => ({}) };
    },
  });
  const key = await storage.save({ siteId: 'siteA', kind: 'license', buffer: JPG });
  assert.match(key, /^cloudinary:siteA\/license\/[a-f0-9-]{36}\.jpg$/);
  assert.equal(sent[0].url, 'https://api.cloudinary.com/v1_1/demo/image/upload');
  const form = sent[0].form;
  assert.equal(form.get('type'), 'authenticated');
  assert.match(form.get('public_id'), /^cg\/siteA\/license\/[a-f0-9-]{36}$/);
  assert.equal(form.get('api_key'), 'k1');
  assert.equal(
    form.get('signature'),
    uploadSignature({ public_id: form.get('public_id'), timestamp: form.get('timestamp'), type: 'authenticated' }, 'abcd'),
  );
  const { redirect } = storage.locate(key);
  assert.match(redirect, /^https:\/\/res\.cloudinary\.com\/demo\/image\/authenticated\/s--[A-Za-z0-9_-]{8}--\/cg\/siteA\/license\/[a-f0-9-]{36}\.jpg$/);
});

test('cloudinary without settings refuses clearly', async () => {
  const storage = createStorage({ storageDriver: 'cloudinary' });
  await assert.rejects(storage.save({ siteId: 'siteA', kind: 'license', buffer: JPG }), e => e.statusCode === 500);
});
