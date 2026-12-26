const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');

const schema = read('prisma/schema.prisma');
const migrationsDir = path.join(root, 'prisma/migrations');
const migrationFolders = fs
  .readdirSync(migrationsDir, { withFileTypes: true })
  .filter(d => d.isDirectory())
  .map(d => d.name)
  .sort();
const sqlOf = name => read(`prisma/migrations/${name}/migration.sql`);
const allSql = migrationFolders.map(sqlOf).join('\n');

const SCALARS = new Set([
  'String',
  'Int',
  'Boolean',
  'DateTime',
  'Float',
  'Json',
  'BigInt',
  'Decimal',
  'Bytes',
]);
const enums = {};
for (const m of schema.matchAll(/^enum (\w+) \{([\s\S]*?)^\}/gm)) {
  enums[m[1]] = m[2]
    .split('\n')
    .map(l => l.replace(/\/\/.*$/, '').trim())
    .filter(Boolean);
}
const models = {};
for (const m of schema.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)) {
  const body = m[2];
  const table = (body.match(/@@map\("([^"]+)"\)/) || [])[1] || m[1];
  const fields = [];
  for (const raw of body.split('\n')) {
    const line = raw.replace(/\/\/.*$/, '').trim();
    if (!line || line.startsWith('@@')) continue;
    const f = line.match(/^(\w+)\s+(\w+)(\[\])?(\?)?/);
    if (!f) continue;
    fields.push({
      name: f[1],
      type: f[2],
      list: !!f[3],
      optional: !!f[4],
      line,
    });
  }
  models[m[1]] = { table, fields };
}
const isColumn = f => !f.list && (SCALARS.has(f.type) || enums[f.type]);

const baseline = migrationFolders.find(n => n.endsWith('_init_mysql'));
const sql = baseline ? sqlOf(baseline) : '';
const tables = {};
for (const m of allSql.matchAll(
  /CREATE TABLE `(\w+)` \(([\s\S]*?)\n\) DEFAULT/g,
)) {
  const cols = {};
  for (const line of m[2].split('\n')) {
    const c = line.match(/^ {4}`(\w+)` (.+?),?$/);
    if (c) cols[c[1]] = c[2];
  }
  tables[m[1]] = cols;
}
for (const name of migrationFolders.filter(n => n !== baseline)) {
  for (const m of sqlOf(name).matchAll(/ALTER TABLE `(\w+)` ([^;]+);/g)) {
    for (const clause of m[2].split(
      /,\s*\n\s*(?=ADD |MODIFY |DROP )|,\s*(?=ADD COLUMN |DROP COLUMN )/,
    )) {
      const c = clause
        .trim()
        .match(/^(ADD COLUMN|MODIFY|DROP COLUMN) `(\w+)`\s*(.*)$/s);
      if (!c) continue;
      if (c[1] === 'DROP COLUMN') delete tables[m[1]][c[2]];
      else tables[m[1]][c[2]] = c[3].trim();
    }
  }
}

test('provider is mysql and old Postgres settings are gone', () => {
  assert.match(schema, /provider\s*=\s*"mysql"/);
  assert.doesNotMatch(schema, /postgres/i);
  assert.doesNotMatch(schema, /directUrl/);
  assert.match(
    read('prisma/migrations/migration_lock.toml'),
    /provider = "mysql"/,
  );
});

test('no scalar/enum lists (MySQL does not support them)', () => {
  const bad = Object.entries(models).flatMap(([model, { fields }]) =>
    fields
      .filter(f => f.list && !models[f.type])
      .map(f => `${model}.${f.name}`),
  );
  assert.deepEqual(bad, []);
});

test('no PostgreSQL-only native types in schema', () => {
  assert.doesNotMatch(
    schema,
    /@db\.(Uuid|Citext|JsonB|Timestamptz|Timestamp|Inet|Xml|Bytea|Money|Oid)\b/,
  );
});

test('long text columns are TEXT, not VARCHAR(191)', () => {
  const need = {
    Vehicle: ['licenseImage'],
    AccessLog: ['reason', 'imagePath'],
    AuditLog: ['userAgent'],
  };
  for (const [model, names] of Object.entries(need)) {
    for (const n of names) {
      const f = models[model].fields.find(x => x.name === n);
      assert.ok(f && /@db\.Text/.test(f.line), `${model}.${n} needs @db.Text`);
    }
  }
});

test('no PostgreSQL syntax in any migration or in src/', () => {
  assert.doesNotMatch(
    allSql,
    /plpgsql|gen_random_uuid|::text|CREATE TYPE|"\w+" (TEXT|TIMESTAMP)/,
  );
  const walk = d =>
    fs
      .readdirSync(d, { withFileTypes: true })
      .flatMap(e =>
        e.isDirectory()
          ? walk(path.join(d, e.name))
          : e.name.endsWith('.js')
            ? [path.join(d, e.name)]
            : [],
      );
  for (const file of walk(path.join(root, 'src'))) {
    const code = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(
      code,
      /mode:\s*['"]insensitive['"]|\bILIKE\b|\$queryRaw|\$executeRaw/,
      file,
    );
  }
});

test('a MySQL baseline exists, old PG migrations are gone, later ones sort after it', () => {
  assert.ok(baseline, 'missing *_init_mysql migration');
  const old = migrationFolders.filter(
    n => /^2026090/.test(n) || /^2026092/.test(n),
  );
  assert.deepEqual(old, []);
  assert.ok(!migrationFolders.includes('20261118100000_multisite_expand'));
  for (const n of migrationFolders.filter(x => x !== baseline)) {
    assert.ok(n > baseline, `${n} must sort after the baseline`);
  }
});

test('SQL (baseline + later migrations) has one table per model and the same columns', () => {
  for (const [name, { table, fields }] of Object.entries(models)) {
    assert.ok(tables[table], `table ${table} (model ${name}) missing in SQL`);
    const expected = fields
      .filter(isColumn)
      .map(f => f.name)
      .sort();
    const actual = Object.keys(tables[table]).sort();
    assert.deepEqual(actual, expected, `columns differ for ${table}`);
  }
  assert.equal(Object.keys(tables).length, Object.keys(models).length);
});

test('baseline SQL: NULL / NOT NULL matches the schema', () => {
  for (const { table, fields } of Object.values(models)) {
    for (const f of fields.filter(isColumn)) {
      const def = tables[table][f.name];
      const notNull = /\bNOT NULL\b/.test(def);
      assert.equal(notNull, !f.optional, `${table}.${f.name} nullability`);
    }
  }
});

test('baseline SQL: enum values match the schema', () => {
  for (const { table, fields } of Object.values(models)) {
    for (const f of fields.filter(x => enums[x.type] && !x.list)) {
      const def = tables[table][f.name];
      const values = [...def.matchAll(/ENUM\(([^)]*)\)/g)][0]?.[1]
        .split(',')
        .map(v => v.trim().replace(/^'|'$/g, ''));
      assert.deepEqual(values, enums[f.type], `${table}.${f.name} enum`);
    }
  }
});

test('baseline SQL: types for the MySQL-specific columns', () => {
  assert.match(tables.gates.direction, /^JSON NOT NULL/);
  assert.match(tables.audit_logs.details, /^JSON NULL/);
  for (const [t, c] of [
    ['vehicles', 'licenseImage'],
    ['access_logs', 'reason'],
    ['access_logs', 'imagePath'],
    ['audit_logs', 'userAgent'],
  ]) {
    assert.match(tables[t][c], /^TEXT/, `${t}.${c}`);
  }
});

test('baseline SQL: plate columns are exact-match (utf8mb4_bin)', () => {
  assert.match(tables.vehicles.plateLettersNormalized, /COLLATE utf8mb4_bin/);
  assert.match(tables.vehicles.plateNumbersNormalized, /COLLATE utf8mb4_bin/);
  assert.match(
    tables.banned_plates.plateLettersNormalized,
    /COLLATE utf8mb4_bin/,
  );
  assert.match(
    tables.banned_plates.plateNumbersNormalized,
    /COLLATE utf8mb4_bin/,
  );
});

test('baseline SQL: every relation has a foreign key, on-delete rules match', () => {
  const relations = [];
  for (const { table, fields } of Object.values(models)) {
    for (const f of fields) {
      const rel = f.line.match(/@relation\(([^)]*)\)/);
      const cols = rel && rel[1].match(/fields:\s*\[(\w+)\]/);
      if (cols) {
        const del = rel[1].match(/onDelete:\s*(\w+)/);
        relations.push({
          table,
          col: cols[1],
          onDelete: del && del[1],
          optional: f.optional,
        });
      }
    }
  }
  assert.equal(relations.length, 55);
  const fkCount =
    (allSql.match(/ADD CONSTRAINT `\w+` FOREIGN KEY/g) || []).length -
    (allSql.match(/DROP FOREIGN KEY/g) || []).length;
  assert.equal(fkCount, relations.length);
  const map = { Cascade: 'CASCADE', Restrict: 'RESTRICT', SetNull: 'SET NULL' };
  for (const r of relations) {
    const expected = r.onDelete
      ? map[r.onDelete]
      : r.optional
        ? 'SET NULL'
        : 'RESTRICT';
    const re = new RegExp(
      `ALTER TABLE \`${r.table}\` ADD CONSTRAINT \`${r.table}_${r.col}_fkey\` FOREIGN KEY \\(\`${r.col}\`\\)[^;]*ON DELETE ${expected} ON UPDATE CASCADE;`,
    );
    assert.match(allSql, re, `${r.table}.${r.col} FK / ON DELETE ${expected}`);
  }
});

test('MySQL identifier limit: index and constraint names are at most 64 chars', () => {
  const names = [...allSql.matchAll(/(?:INDEX|CONSTRAINT) `([^`]+)`/g)].map(
    m => m[1],
  );
  assert.ok(names.length > 20);
  for (const n of names) assert.ok(n.length <= 64, `${n} is ${n.length} chars`);
});
