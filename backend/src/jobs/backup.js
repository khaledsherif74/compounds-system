const cron = require('node-cron');
const config = require('../config/env');
const backupService = require('../services/backup.service');

const start = () => {
  if (!config.backupEnabled) return;
  cron.schedule('0 2 * * *', async () => {
    const run = await backupService.runBackup();
    console.log(
      run.ok
        ? `Backup saved: ${run.file} (${run.sizeBytes} bytes)`
        : `Backup failed: ${run.error}`,
    );
  });
};

module.exports = { start };
