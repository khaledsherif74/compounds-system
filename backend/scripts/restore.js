const fs = require('node:fs');
const process = require('node:process');
const zlib = require('node:zlib');
const { Prisma } = require('@prisma/client');
const prisma = require('../src/config/prisma');

const delegateOf = model => model.charAt(0).toLowerCase() + model.slice(1);
const CHUNK = 500;

const main = async () => {
  const [file, flag] = process.argv.slice(2);
  if (!file)
    throw new Error(
      'Give the backup file: npm run restore -- <file> [--apply]',
    );
  const { takenAt, tables } = JSON.parse(
    zlib.gunzipSync(fs.readFileSync(file)).toString('utf8'),
  );
  const known = new Set(Prisma.dmmf.datamodel.models.map(m => m.name));
  const unknown = Object.keys(tables).filter(t => !known.has(t));
  if (unknown.length)
    throw new Error(
      `The file has tables this code does not know: ${unknown.join(', ')}`,
    );
  console.log(`Backup taken at ${takenAt}`);
  for (const [name, rows] of Object.entries(tables))
    console.log(`  ${name}: ${rows.length}`);
  if (flag !== '--apply')
    return console.log(
      'Check only. Add --apply to write it into an empty database.',
    );

  if ((await prisma.user.count()) > 0)
    throw new Error(
      'This database is not empty (it has users). Restore only into a new, empty database.',
    );
  await prisma.$transaction(
    async tx => {
      await tx.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS=0');
      for (const [name, rows] of Object.entries(tables)) {
        for (let i = 0; i < rows.length; i += CHUNK) {
          await tx[delegateOf(name)].createMany({
            data: rows.slice(i, i + CHUNK),
          });
        }
        console.log(`  restored ${name}: ${rows.length}`);
      }
      await tx.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS=1');
    },
    { timeout: 30 * 60 * 1000, maxWait: 60 * 1000 },
  );
  console.log('Restore finished.');
};

main()
  .catch(error => {
    console.error(`Restore failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
