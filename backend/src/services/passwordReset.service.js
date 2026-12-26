const crypto = require('crypto');
const prisma = require('../config/prisma');
const ApiError = require('../utils/ApiError');
const auditService = require('./audit.service');
const mailService = require('./mail.service');
const { hashPassword } = require('../utils/password');
const { SITE_ROLES } = require('../constants/roles');

const TOKEN_TTL_MS = 60 * 60 * 1000;
const INVITE_TTL_MS = 72 * 60 * 60 * 1000;

const hashToken = token =>
  crypto.createHash('sha256').update(token).digest('hex');

const issueToken = async (userId, ttl = TOKEN_TTL_MS) => {
  await prisma.passwordResetToken.deleteMany({
    where: { userId, usedAt: null },
  });

  const token = crypto.randomBytes(32).toString('hex');
  await prisma.passwordResetToken.create({
    data: {
      userId,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + ttl),
    },
  });

  return token;
};

exports.sendInvite = async (userId, req, actorUserId) => {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user?.email || !mailService.isConfigured) return { sent: false };
  const token = await issueToken(user.id, INVITE_TTL_MS);
  await mailService.sendPasswordResetEmail({
    to: user.email,
    firstName: user.firstName,
    token,
    site: req?.tenant?.site,
    validFor: '3 days',
  });
  await auditService.log({
    userId: actorUserId || req?.user?.id,
    action: 'INVITE_EMAIL_SENT',
    entity: 'User',
    entityId: user.id,
    details: { destination: 'email' },
    req,
  });
  return { sent: true };
};

exports.sendPasswordRecovery = async (userId, req, actorUserId) => {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new ApiError(404, 'There is no user found with that ID.');
  const ownerMembership = await prisma.membership.findFirst({
    where: { userId: user.id, role: SITE_ROLES.OWNER },
  });
  if (!ownerMembership) {
    throw new ApiError(
      400,
      'Password recovery is available for owner accounts only.',
    );
  }
  if (!user.email) {
    throw new ApiError(
      400,
      'This owner has no email address for password recovery.',
    );
  }

  const token = await issueToken(user.id);
  try {
    await mailService.sendPasswordResetEmail({
      to: user.email,
      firstName: user.firstName,
      token,
      site: req?.tenant?.site,
    });
  } catch (err) {
    await auditService.log({
      userId: actorUserId || req?.user?.id,
      action: 'PASSWORD_RECOVERY_EMAIL_FAILED',
      entity: 'User',
      entityId: user.id,
      details: { role: SITE_ROLES.OWNER, reason: err.message },
      req,
    });
    throw err;
  }

  await auditService.log({
    userId: actorUserId || req?.user?.id,
    action: 'PASSWORD_RECOVERY_EMAIL_SENT',
    entity: 'User',
    entityId: user.id,
    details: { role: SITE_ROLES.OWNER, destination: 'email' },
    req,
  });

  return { sent: true };
};

exports.resetPassword = async (token, newPassword, req) => {
  if (!token) throw new ApiError(400, 'Password reset token is required.');

  const tokenHash = hashToken(token);
  const now = new Date();
  const tokenRecord = await prisma.passwordResetToken.findUnique({
    where: { tokenHash },
    include: { user: true },
  });

  if (!tokenRecord || tokenRecord.usedAt || tokenRecord.expiresAt <= now) {
    throw new ApiError(
      400,
      'This password reset link is invalid or has expired.',
    );
  }

  const hashedPassword = await hashPassword(newPassword);

  const updatedUser = await prisma.$transaction(async tx => {
    const claimed = await tx.passwordResetToken.updateMany({
      where: {
        id: tokenRecord.id,
        usedAt: null,
        expiresAt: { gt: now },
      },
      data: { usedAt: now },
    });

    if (claimed.count !== 1) {
      throw new ApiError(
        400,
        'This password reset link is invalid or has expired.',
      );
    }

    return tx.user.update({
      where: { id: tokenRecord.userId },
      data: { password: hashedPassword },
    });
  });

  await auditService.log({
    userId: updatedUser.id,
    action: 'PASSWORD_RESET',
    entity: 'User',
    entityId: updatedUser.id,
    details: { source: 'recovery_link' },
    req,
  });

  return { success: true };
};

exports.issueToken = issueToken;
