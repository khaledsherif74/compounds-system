const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setup, seedWorld, ctxFor, reqFor } = require('../test-support/world');
const {
  AUDIT_RETENTION_YEARS,
  auditCutoff,
  purgeExpiredAuditLogs,
} = require('../src/utils/auditRetention');

const { prisma } = setup();
const auditService = require('../src/services/audit.service');
const gateService = require('../src/services/gate.service');

const root = path.join(__dirname, '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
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

const reset = () => {
  for (const k of Object.keys(prisma.db)) prisma.db[k].length = 0;
  seedWorld(prisma);
};

const migDir = fs
  .readdirSync(path.join(root, 'prisma/migrations'), { withFileTypes: true })
  .filter(d => d.isDirectory() && d.name.endsWith('_audit_append_only'));
const sql = migDir.length
  ? read(`prisma/migrations/${migDir[0].name}/migration.sql`)
  : '';

test('migration folder exists, sorted after the baseline', () => {
  assert.equal(migDir.length, 1);
  assert.ok(migDir[0].name > '20261118120000_init_mysql');
});

test('migration adds role (VARCHAR) and reason (TEXT) to audit_logs', () => {
  assert.match(sql, /ALTER TABLE `audit_logs`/);
  assert.match(sql, /ADD COLUMN `role` VARCHAR\(191\) NULL/);
  assert.match(sql, /ADD COLUMN `reason` TEXT NULL/);
});

test('migration: UPDATE is always blocked by a trigger', () => {
  assert.match(
    sql,
    /CREATE TRIGGER `audit_logs_block_update`\s+BEFORE UPDATE ON `audit_logs`\s+FOR EACH ROW\s+SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'audit_logs is append-only';/,
  );
});

test('migration: DELETE is blocked for rows younger than the retention years', () => {
  assert.match(
    sql,
    /CREATE TRIGGER `audit_logs_block_delete`\s+BEFORE DELETE ON `audit_logs`/,
  );
  assert.match(
    sql,
    new RegExp(
      `IF OLD\\.\`createdAt\` > \\(UTC_TIMESTAMP\\(3\\) - INTERVAL ${AUDIT_RETENTION_YEARS} YEAR\\) THEN\\s+SIGNAL SQLSTATE '45000'`,
    ),
  );
  assert.match(sql, /END IF;\s+END;/);
});

test('migration: no client-only DELIMITER keyword, no Postgres syntax', () => {
  assert.doesNotMatch(sql, /DELIMITER/i);
  assert.doesNotMatch(sql, /plpgsql|\$\$|::text/);
});

test('retention is 5 years (law/brief: audit log kept 5 years)', () => {
  assert.equal(AUDIT_RETENTION_YEARS, 5);
});

test('schema.prisma: AuditLog has role and reason', () => {
  const schema = read('prisma/schema.prisma');
  const body = schema.match(/model AuditLog \{([\s\S]*?)^\}/m)[1];
  assert.match(body, /^\s*role\s+String\?/m);
  assert.match(body, /^\s*reason\s+String\?\s+@db\.Text/m);
});

test('src/: no code updates, upserts or deletes audit_logs rows', () => {
  const offenders = [];
  for (const file of walk(path.join(root, 'src'))) {
    if (file.endsWith(path.join('utils', 'auditRetention.js'))) continue;
    const code = fs.readFileSync(file, 'utf8');
    if (
      /auditLog\s*\.\s*(update|updateMany|upsert|delete|deleteMany)\b/.test(
        code,
      )
    )
      offenders.push(path.relative(root, file));
  }
  assert.deepEqual(offenders, []);
});

test('seed wipes audit_logs with TRUNCATE (DELETE would hit the trigger)', () => {
  const seed = read('prisma/seed.js');
  assert.doesNotMatch(seed, /auditLog\s*\.\s*deleteMany/);
  assert.match(seed, /TRUNCATE TABLE `?audit_logs`?/i);
});

test('fallback grants file: app user may only SELECT/INSERT audit_logs, all other tables full', () => {
  const grants = read('prisma/optional/audit-readonly-app-user.sql');
  const schema = read('prisma/schema.prisma');
  const tables = [...schema.matchAll(/@@map\("([^"]+)"\)/g)].map(m => m[1]);
  assert.ok(tables.includes('audit_logs'));
  for (const t of tables) {
    const re = new RegExp(`GRANT ([A-Z, ]+) ON \`[^\`]+\`\\.\`${t}\` TO`);
    const m = grants.match(re);
    assert.ok(m, `no GRANT for ${t}`);
    const privs = m[1]
      .split(',')
      .map(x => x.trim())
      .sort()
      .join(',');
    assert.equal(
      privs,
      t === 'audit_logs' ? 'INSERT,SELECT' : 'DELETE,INSERT,SELECT,UPDATE',
      t,
    );
  }
  assert.doesNotMatch(grants, /GRANT [A-Z, ]+ ON `[^`]+`\.\* TO/);
});

test('auditCutoff: exactly 5 years back', () => {
  const c = auditCutoff(new Date('2026-11-19T10:00:00.000Z'));
  assert.equal(c.toISOString(), '2021-11-19T10:00:00.000Z');
});

test('auditCutoff: 29 Feb goes to 28 Feb (older = safer, never deletes early)', () => {
  const c = auditCutoff(new Date('2028-02-29T12:00:00.000Z'));
  assert.equal(c.toISOString(), '2023-02-28T12:00:00.000Z');
});

test('purge: deletes only rows older than the cutoff, keeps the rest', async () => {
  const now = new Date('2026-11-19T00:00:00.000Z');
  const rows = [
    { id: 'old', createdAt: new Date('2021-01-01T00:00:00.000Z') },
    { id: 'edge-old', createdAt: new Date('2021-11-18T23:59:59.000Z') },
    { id: 'edge-new', createdAt: new Date('2021-11-19T00:00:01.000Z') },
    { id: 'new', createdAt: new Date('2026-11-01T00:00:00.000Z') },
  ];
  const fake = {
    auditLog: {
      deleteMany: async ({ where }) => {
        const gone = rows.filter(r => r.createdAt < where.createdAt.lt);
        gone.forEach(r => rows.splice(rows.indexOf(r), 1));
        return { count: gone.length };
      },
    },
  };
  const count = await purgeExpiredAuditLogs(fake, now);
  assert.equal(count, 2);
  assert.deepEqual(
    rows.map(r => r.id),
    ['edge-new', 'new'],
  );
});

test('purge: the cutoff it sends is never younger than 5 years', async () => {
  const now = new Date('2026-11-19T00:00:00.000Z');
  let seen;
  await purgeExpiredAuditLogs(
    {
      auditLog: {
        deleteMany: async arg => {
          seen = arg;
          return { count: 0 };
        },
      },
    },
    now,
  );
  const fiveYearsAgo = new Date('2021-11-19T00:00:00.000Z');
  assert.ok(seen.where.createdAt.lt <= fiveYearsAgo);
  assert.deepEqual(Object.keys(seen.where), ['createdAt']);
});

test('log(): role defaults to the effective role of the request', async () => {
  reset();
  const ctx = ctxFor(prisma, 'mgrA', 'siteA');
  await auditService.log({ userId: 'mgrA', action: 'T10_A', req: reqFor(ctx) });
  const row = prisma.db.auditLog.find(l => l.action === 'T10_A');
  assert.equal(row.role, 'MANAGER');
  assert.equal(row.reason, null);
});

test('log(): Elhelb action keeps the Elhelb role (for the purple rows)', async () => {
  reset();
  const ctx = ctxFor(prisma, 'elhelbOwner', 'siteA');
  await auditService.log({
    userId: 'elhelbOwner',
    action: 'T10_B',
    req: reqFor(ctx),
  });
  const row = prisma.db.auditLog.find(l => l.action === 'T10_B');
  assert.equal(row.role, 'ELHELB_OWNER');
});

test('log(): explicit role and reason win; reason is trimmed; blank reason = null', async () => {
  reset();
  await auditService.log({
    action: 'T10_C',
    role: 'SYSTEM',
    reason: '  Barrier broken  ',
  });
  await auditService.log({ action: 'T10_D', reason: '   ' });
  await auditService.log({ action: 'T10_E', reason: 42 });
  const get = a => prisma.db.auditLog.find(l => l.action === a);
  assert.equal(get('T10_C').role, 'SYSTEM');
  assert.equal(get('T10_C').reason, 'Barrier broken');
  assert.equal(get('T10_D').reason, null);
  assert.equal(get('T10_E').reason, null);
  assert.equal(get('T10_D').role, null);
});

test('gate switch-off: reason and role are real columns now (and still in details)', async () => {
  reset();
  const ctx = ctxFor(prisma, 'mgrA', 'siteA');
  await gateService.toggleGate(
    ctx,
    'gateA',
    { isActive: false, reason: 'Barrier broken, waiting for repair' },
    reqFor(ctx),
  );
  const row = prisma.db.auditLog.find(l => l.action === 'GATE_TOGGLED');
  assert.equal(row.reason, 'Barrier broken, waiting for repair');
  assert.equal(row.role, 'MANAGER');
  assert.equal(row.details.reason, 'Barrier broken, waiting for repair');
});
