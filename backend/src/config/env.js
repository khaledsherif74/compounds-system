/* eslint-disable */
const path = require('path');
const dotenv = require('dotenv');

dotenv.config({
  path: path.resolve(__dirname, '../../.env'),
});

const required = ['DATABASE_URL', 'JWT_SECRET'];

for (const key of required) {
  if (!process.env[key]) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
}

module.exports = {
  port: process.env.PORT || 3000,
  nodeEnv: process.env.NODE_ENV || 'development',
  databaseUrl: process.env.DATABASE_URL,
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  anprApiKey: process.env.ANPR_API_KEY || '',
  shellyIpExit: process.env.SHELLY_IP || '192.168.1.7',
  shellyIpEntry: process.env.SHELLY_IP || '192.168.1.11',
  localFrontendServer: process.env.LOCAL_FRONTEND_SERVER,
  productionFrontendServer: process.env.PRODUCTION_FRONTEND_SERVER,
  shellyHost: process.env.SHELLY_HOST,
  shellyAuthKey: process.env.SHELLY_AUTH_KEY,
  shellyEntryId: process.env.SHELLY_ENTRY_ID,
  shellyExitId: process.env.SHELLY_EXIT_ID,
  smtpHost: process.env.SMTP_HOST || '',
  smtpPort: Number(process.env.SMTP_PORT || 587),
  smtpSecure:
    String(process.env.SMTP_SECURE || '').toLowerCase() === 'true' ||
    Number(process.env.SMTP_PORT || 587) === 465,
  smtpUser: process.env.SMTP_USER || '',
  smtpPass: process.env.SMTP_PASS || '',
  mailFrom: process.env.MAIL_FROM || process.env.SMTP_USER || '',
  frontendUrl:
    process.env.PRODUCTION_FRONTEND_SERVER ||
    process.env.LOCAL_FRONTEND_SERVER ||
    '',
  trustProxyHops: Number(process.env.TRUST_PROXY_HOPS || 1),
  baseDomain: (process.env.BASE_DOMAIN || '').trim().toLowerCase(),
  adminSubdomain: (process.env.ADMIN_SUBDOMAIN || 'admin').trim().toLowerCase(),

  deviceOfflineMinutes: Number(process.env.DEVICE_OFFLINE_MINUTES || 5),
  machineHotC: Number(process.env.MACHINE_HOT_C || 75),
  cameraQuietMinutes: Number(process.env.CAMERA_QUIET_MINUTES || 30),
  backupEnabled:
    String(process.env.BACKUP_ENABLED || '').toLowerCase() === 'true',
  cronSecret: process.env.CRON_SECRET || '',
  backupDir: path.resolve(
    __dirname,
    '../..',
    process.env.BACKUP_DIR || 'backups',
  ),
  backupKeep: Number(process.env.BACKUP_KEEP || 14),
  compoundTimeZone: process.env.COMPOUND_TIMEZONE || 'Africa/Cairo',
  storageDriver: (process.env.STORAGE_DRIVER || 'local').trim().toLowerCase(),
  uploadDir: path.resolve(
    __dirname,
    '../..',
    process.env.UPLOAD_DIR || 'uploads',
  ),
  uploadMaxMb: Number(process.env.UPLOAD_MAX_MB || 5),
  cloudinaryCloudName: process.env.CLOUDINARY_CLOUD_NAME || '',
  cloudinaryApiKey: process.env.CLOUDINARY_API_KEY || '',
  cloudinaryApiSecret: process.env.CLOUDINARY_API_SECRET || '',
  cloudinaryFolder: process.env.CLOUDINARY_FOLDER || 'compound-gate',
};
