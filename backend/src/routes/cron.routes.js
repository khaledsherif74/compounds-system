const crypto = require('node:crypto');
const express = require('express');
const config = require('../config/env');
const prisma = require('../config/prisma');
const healthCheckService = require('../services/healthCheck.service');
const lightService = require('../services/light.service');
const backupService = require('../services/backup.service');
const { run: cleanup } = require('../jobs/cleanupRevokedTokens');
const { purgeExpiredAuditLogs } = require('../utils/auditRetention');

const JOBS = {
  health: () => healthCheckService.runChecks(),
  lights: () => lightService.poll(),
  backup: () => backupService.runBackup(),
  cleanup: () => cleanup(),
  'audit-purge': async () => ({ purged: await purgeExpiredAuditLogs(prisma) }),
};

const digest = value =>
  crypto.createHash('sha256').update(String(value)).digest();
const router = express.Router();

router.post('/:job', async (req, res) => {
  const job = JOBS[req.params.job];
  if (!config.cronSecret || !job)
    return res
      .status(404)
      .json({ status: 'fail', statusCode: 404, message: 'Not found' });
  const header = req.headers.authorization || '';
  const given = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (
    !given ||
    !crypto.timingSafeEqual(digest(given), digest(config.cronSecret))
  ) {
    return res
      .status(401)
      .json({
        status: 'fail',
        statusCode: 401,
        message: 'Wrong or missing cron secret.',
      });
  }
  const result = await job();
  return res.status(200).json({ status: 'success', data: result });
});

module.exports = { router, JOBS };
