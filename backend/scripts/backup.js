const prisma = require('../src/config/prisma');
const backupService = require('../src/services/backup.service');

backupService
  .runBackup()
  .then(run => {
    console.log(
      run.ok
        ? `Backup saved: ${run.file} (${run.sizeBytes} bytes, ${run.rows} rows)`
        : `Backup failed: ${run.error}`,
    );
    process.exitCode = run.ok ? 0 : 1;
  })
  .finally(() => prisma.$disconnect());
