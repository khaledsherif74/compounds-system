const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const schema = fs.readFileSync(
  path.join(__dirname, '..', 'prisma', 'schema.prisma'),
  'utf8',
);
const model = name => {
  const m = new RegExp(`model ${name} \\{([\\s\\S]*?)\\n\\}`).exec(schema);
  assert.ok(m, `model ${name}`);
  return m[1];
};
const field = (body, name) =>
  new RegExp(`^\\s*${name}\\s+(\\S+)`, 'm').exec(body)?.[1] ?? null;

test('T14 final shape: old user columns and the old role list are gone', () => {
  const user = model('User');
  for (const old of ['role', 'unitCode', 'maxVehicles']) {
    assert.equal(field(user, old), null, `users.${old}`);
  }
  assert.doesNotMatch(schema, /^enum Role \{/m);
  assert.equal(field(model('Membership'), 'unitCode'), null);
  const roles = require('../src/constants/roles');
  assert.equal(roles.toLegacyRole, undefined);
  assert.equal(roles.ROLES, undefined);
  assert.equal(roles.normalizeSiteRole('ROLLER'), 'MANAGER');
});

test('T14 final shape: gates and cars always belong to a compound; audit rows have no updatedAt', () => {
  assert.equal(field(model('Gate'), 'siteId'), 'String');
  assert.equal(field(model('Vehicle'), 'siteId'), 'String');
  assert.equal(field(model('AccessLog'), 'siteId'), 'String?');
  assert.equal(field(model('AuditLog'), 'siteId'), 'String?');
  assert.equal(field(model('AuditLog'), 'updatedAt'), null);
});
