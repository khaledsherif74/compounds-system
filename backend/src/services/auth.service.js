const prisma = require('../config/prisma');
const unitService = require('./unit.service');
const ApiError = require('../utils/ApiError');
const auditService = require('./audit.service');
const { hashPassword, comparePassword } = require('../utils/password');
const { generateToken } = require('../utils/jwt');
const { sanitizeUser } = require('../utils/sanitize');
const { presentUser } = require('../utils/presentUser');
const { resolveAccessFor } = require('./access.service');
const { applyViewMode } = require('../utils/viewMode');

exports.sanitizeUser = sanitizeUser;

exports.login = async ({ identifier, password }, req) => {
  const user = await prisma.user.findFirst({
    where: {
      OR: [
        { username: identifier },
        { phone: identifier },
        { email: identifier },
      ],
    },
  });

  const fail = async (userId, details, role) => {
    await auditService.log({
      userId,
      action: 'LOGIN_FAILED',
      details,
      req,
      role,
    });
    throw new ApiError(401, 'Invalid credentials or account disabled');
  };

  if (!user) return fail(null, { identifier });

  const isPasswordValid = await comparePassword(password, user.password);
  const access = await resolveAccessFor(user, req.tenant);

  if (!access.ok) return fail(null, { identifier });
  if (!user.isActive) return fail(user.id, { identifier }, access.ctx.role);
  if (!isPasswordValid) {
    return fail(user.id, { reason: 'BAD_PASSWORD' }, access.ctx.role);
  }

  const token = generateToken({ sub: user.id });
  req.ctx = applyViewMode(req, access.ctx);
  await auditService.log({ userId: user.id, action: 'LOGIN', req });
  const codes = await unitService.unitCodesOf(req.ctx.site?.id, [user.id]);
  return {
    user: presentUser(user, req.ctx, codes.get(user.id) ?? null),
    token,
  };
};

exports.updatePassword = async (userId, { currentPassword, newPassword }) => {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new ApiError(404, 'User not found');

  const isValid = await comparePassword(currentPassword, user.password);
  if (!isValid) throw new ApiError(401, 'Current password is incorrect');

  const hashed = await hashPassword(newPassword);
  await prisma.user.update({
    where: { id: userId },
    data: { password: hashed },
  });
};

exports.logout = async req => {
  const { jti, exp } = req.tokenPayload;
  await prisma.revokedToken.create({
    data: { jti, expiresAt: new Date(exp * 1000) },
  });
  await auditService.log({ userId: req.user.id, action: 'LOGOUT', req });
};

exports.updateMe = async (ctx, { firstName, lastName, email, photo }, req) => {
  if (photo) {
    if (!ctx.site || !/^(local|cloudinary):[^/]+\/photo\//.test(photo))
      throw new ApiError(400, 'Upload the photo first.');
    require('./file.service').assertSiteFile(ctx.site.id, photo);
  }
  const data = {
    ...(photo !== undefined ? { photo: photo || null } : {}),
    ...(firstName !== undefined ? { firstName } : {}),
    ...(lastName !== undefined ? { lastName } : {}),
    ...(email !== undefined ? { email: email || null } : {}),
  };
  if (data.email) {
    const taken = await prisma.user.findFirst({ where: { email: data.email } });
    if (taken && taken.id !== ctx.user.id)
      throw new ApiError(409, 'This email is already in use.');
  }
  const user = await prisma.user.update({ where: { id: ctx.user.id }, data });
  await auditService.log({
    userId: ctx.user.id,
    action: 'PROFILE_UPDATE',
    entity: 'User',
    entityId: ctx.user.id,
    details: { fields: Object.keys(data) },
    req,
  });
  return exports.getProfile({ ...ctx, user });
};

exports.sendFeedback = async (ctx, { message }, req) => {
  if (!ctx.site) throw new ApiError(400, 'Open your compound first.');
  const managers = await prisma.membership.findMany({
    where: { siteId: ctx.site.id, role: 'MANAGER', isActive: true },
    include: { user: true },
  });
  const from = `${ctx.user.firstName} ${ctx.user.lastName} (${ctx.user.phone})`;
  const mailService = require('./mail.service');
  let sent = 0;
  for (const m of managers) {
    if (!m.user?.isActive || !m.user.email) continue;
    await mailService
      .sendAlertEmail({
        to: m.user.email,
        title: `Help & feedback from ${from}`,
        titleAr: `رسالة مساعدة وملاحظات من ${from}`,
        lines: [message],
        site: ctx.site,
      })
      .then(ok => ok && sent++)
      .catch(() => {});
  }
  await auditService.log({
    userId: ctx.user.id,
    action: 'FEEDBACK_SENT',
    entity: 'User',
    entityId: ctx.user.id,
    details: { message, emailsSent: sent },
    req,
  });
  return { sent: true };
};

exports.getProfile = async ctx => {
  const where = { ownerId: ctx.user.id };
  if (ctx.site) where.siteId = ctx.site.id;
  const vehicleCount = await prisma.vehicle.count({ where });
  const codes = await unitService.unitCodesOf(ctx.site?.id, [ctx.user.id]);
  return {
    ...presentUser(ctx.user, ctx, codes.get(ctx.user.id) ?? null),
    vehicleCount,
  };
};

exports.setViewMode = async (ctx, mode, req) => {
  if (!ctx.isSystemAdmin || !ctx.site) {
    throw new ApiError(
      400,
      'View / Edit is only for the Elhelb team inside a compound.',
    );
  }
  await auditService.log({
    userId: ctx.user.id,
    action: 'ADMIN_VIEW_MODE',
    entity: 'Site',
    entityId: ctx.site.id,
    details: { mode },
    req,
  });
};
