const cron = require('node-cron');
const prisma = require('../config/prisma');
const { purgeExpiredAuditLogs } = require('../utils/auditRetention');

const start = () => {
  cron.schedule('30 3 1 * *', async () => {
    try {
      const count = await purgeExpiredAuditLogs(prisma);
      console.log(`Purged ${count} audit log rows older than 5 years`);
    } catch (err) {
      console.error('Audit purge failed:', err.message);
    }
  });
};

module.exports = { start };
