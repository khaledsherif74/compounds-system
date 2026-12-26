const nodemailer = require('nodemailer');
const config = require('../config/env');
const ApiError = require('../utils/ApiError');
const { pageUrl, renderEmail, viewOf } = require('../utils/email');

const isConfigured = Boolean(
  config.smtpHost &&
  config.smtpUser &&
  config.smtpPass &&
  config.mailFrom &&
  config.frontendUrl,
);

const transporter = isConfigured
  ? nodemailer.createTransport({
      host: config.smtpHost,
      port: config.smtpPort,
      secure: config.smtpSecure,
      auth: {
        user: config.smtpUser,
        pass: config.smtpPass,
      },
    })
  : null;

const buildResetUrl = (site, token) => {
  const url = new URL(pageUrl(site, '/reset-password'));
  url.searchParams.set('token', token);
  return url.toString();
};

exports.isConfigured = isConfigured;

exports.sendPasswordResetEmail = async ({
  to,
  firstName,
  token,
  validFor = '1 hour',
  site = null,
}) => {
  if (!isConfigured) {
    throw new ApiError(503, 'Password recovery email is not configured.');
  }

  const resetUrl = buildResetUrl(site, token);

  await transporter.sendMail({
    from: config.mailFrom,
    to,
    subject: `Set your ${site?.name ?? 'Compound Management'} password`,
    ...renderEmail(site, {
      title: ['Set your password', 'اختر كلمة المرور'],
      intro: [
        `Hello ${firstName || 'there'},\nUse the button below to choose the password of your ${site?.name ?? 'Compound Management'} account.`,
        `مرحبًا ${firstName || ''}،\nاستخدم الزر بالأسفل لاختيار كلمة مرور حسابك في ${site?.name ?? 'Compound Management'}.`,
      ],
      url: resetUrl,
      button: ['Set my password', 'اختيار كلمة المرور'],
      after: [
        `This link works for ${validFor} and only once. If you did not expect this email, contact your compound management.`,
        `يعمل هذا الرابط لمدة ${validFor === '3 days' ? '3 أيام' : 'ساعة واحدة'} ولمرة واحدة فقط. إذا لم تكن تتوقع هذه الرسالة فتواصل مع إدارة الكمبوند.`,
      ],
    }),
  });

  return { resetUrl };
};

// lines: plain text, "Label: value" lines are shown as a table; kind / data pick the look and the button.
exports.sendAlertEmail = async ({ to, title, site, ...mail }) => {
  if (!isConfigured) return false;
  const view = viewOf({ title, ...mail }, new Date());
  await transporter.sendMail({
    from: config.mailFrom,
    to,
    subject: `[${site?.name ?? 'Compound'}] ${title}`,
    ...renderEmail(site, view),
  });
  return true;
};
