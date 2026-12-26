const config = require('./config/env');
const app = require('./app');
const prisma = require('./config/prisma');
const { start: startCleanupJob } = require('./jobs/cleanupRevokedTokens');
const { start: startAuditPurgeJob } = require('./jobs/purgeAuditLogs');
const { start: startHealthCheckJob } = require('./jobs/healthCheck');
const { start: startBackupJob } = require('./jobs/backup');
const { start: startLightsJob } = require('./jobs/readLights');

let server;

prisma
  .$connect()
  .then(() => require('./services/system.service').loadSettings())
  .then(() => {
    // eslint-disable-next-line no-console
    console.log('✅ DB connected (MySQL)');

    server = app.listen(config.port, () => {
      // eslint-disable-next-line no-console
      console.log(
        `🚀 server running on port: ${config.port} (${config.nodeEnv})`,
      );
    });
    startCleanupJob();
    startAuditPurgeJob();
    startHealthCheckJob();
    startBackupJob();
    startLightsJob();
  })
  .catch(err => {
    // eslint-disable-next-line no-console
    console.error('❌ failed to connect to DB:', err.message);
    process.exit(1);
  });

const exitHandler = () => {
  if (server) {
    server.close(() => {
      // eslint-disable-next-line no-console
      console.log('server closed');
      process.exit(1);
    });
  } else {
    process.exit(1);
  }
};

const unexpectedErrorHandler = error => {
  // eslint-disable-next-line no-console
  console.error(error);
  exitHandler();
};

process.on('uncaughtException', unexpectedErrorHandler);
process.on('unhandledRejection', unexpectedErrorHandler);

process.on('SIGTERM', async () => {
  // eslint-disable-next-line no-console
  console.log('SIGTERM received');
  await prisma.$disconnect();
  if (server) server.close();
});
