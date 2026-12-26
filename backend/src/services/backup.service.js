const fs = require('node:fs/promises');
const path = require('node:path');
const zlib = require('node:zlib');
const { promisify } = require('node:util');
const { Prisma } = require('@prisma/client');
const prisma = require('../config/prisma');
const config = require('../config/env');

const gzip = promisify(zlib.gzip);
const delegateOf = model => model.charAt(0).toLowerCase() + model.slice(1);
const stamp = d =>
  d
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d+Z$/, 'Z');

exports.runBackup = async ({
  now = new Date(),
  dir = config.backupDir,
  keep = config.backupKeep,
} = {}) => {
  const run = await prisma.backupRun.create({
    data: { startedAt: now, ok: false },
  });
  try {
    const tables = {};
    let rows = 0;
    for (const { name } of Prisma.dmmf.datamodel.models) {
      if (name === 'BackupRun' || !prisma[delegateOf(name)]?.findMany) continue;
      tables[name] = await prisma[delegateOf(name)].findMany();
      rows += tables[name].length;
    }
    const body = await gzip(
      Buffer.from(JSON.stringify({ takenAt: now, tables })),
    );
    await fs.mkdir(dir, { recursive: true });
    const file = `backup-${stamp(now)}.json.gz`;
    await fs.writeFile(path.join(dir, file), body, { mode: 0o600 });
    const old = (await fs.readdir(dir))
      .filter(f => /^backup-.*\.json\.gz$/.test(f))
      .sort()
      .reverse()
      .slice(keep);
    await Promise.all(old.map(f => fs.unlink(path.join(dir, f))));
    return prisma.backupRun.update({
      where: { id: run.id },
      data: {
        ok: true,
        finishedAt: new Date(),
        file,
        sizeBytes: body.length,
        tables: Object.keys(tables).length,
        rows,
      },
    });
  } catch (error) {
    console.error('Backup failed:', error.message);
    return prisma.backupRun.update({
      where: { id: run.id },
      data: {
        ok: false,
        finishedAt: new Date(),
        error: error.message.slice(0, 1000),
      },
    });
  }
};

exports.lastBackup = async () => {
  const [last] = await prisma.backupRun.findMany({
    orderBy: { startedAt: 'desc' },
    take: 1,
  });
  if (!last) return null;
  const lastOk = last.ok
    ? last
    : (
        await prisma.backupRun.findMany({
          where: { ok: true },
          orderBy: { startedAt: 'desc' },
          take: 1,
        })
      )[0];
  return {
    at: last.startedAt,
    ok: last.ok,
    sizeBytes: last.sizeBytes ?? null,
    rows: last.rows ?? null,
    error: last.ok ? null : last.error,
    lastOkAt: lastOk?.startedAt ?? null,
  };
};
