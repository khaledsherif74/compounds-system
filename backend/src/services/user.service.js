const crypto = require('crypto');
const prisma = require('../config/prisma');
const ApiError = require('../utils/ApiError');
const auditService = require('./audit.service');
const { hashPassword } = require('../utils/password');
const { sanitizeUser } = require('../utils/sanitize');
const { SITE_ROLES, normalizeSiteRole } = require('../constants/roles');
const { STAFF_ROLES } = require('../constants/roleRights');
const { requireSite } = require('../utils/scope');
const passwordResetService = require('./passwordReset.service');
const unitService = require('./unit.service');

const countVehiclesIn = siteId => ({
  _count: { select: { vehicles: { where: { siteId } } } },
});

const presentMember = (membership, user, extra = {}) => ({
  ...sanitizeUser(user),
  role: membership.role,
  customRoleId: membership.customRoleId ?? null,
  customRoleName: membership.customRole?.name ?? null,
  maxVehicles: membership.maxVehicles,
  isActive: Boolean(user.isActive && membership.isActive),
  membershipId: membership.id,
  ...extra,
});

const findMemberOrThrow = async (siteId, userId) => {
  const member = await prisma.membership.findFirst({
    where: { userId, siteId },
    include: { user: { include: countVehiclesIn(siteId) }, customRole: true },
  });
  if (!member) throw new ApiError(404, 'There is no user found with that ID.');
  return member;
};

const checkUniqueFields = async (
  { username, phone, email },
  excludeId = null,
) => {
  const orConditions = [{ username }, { phone }];
  if (email) orConditions.push({ email });

  const existing = await prisma.user.findFirst({ where: { OR: orConditions } });
  if (existing && existing.id !== excludeId) {
    // owners sign in with their phone, so for them the username is the phone
    if (existing.phone === phone || (username === phone && existing.username === phone))
      throw new ApiError(409, 'This phone number is already used by another account.');
    if (existing.username === username)
      throw new ApiError(409, 'This username is already in use.');
    if (email && existing.email === email)
      throw new ApiError(409, 'This email is already in use.');
  }
};

exports.checkUniqueFields = checkUniqueFields;

// prettier-ignore
exports.createUser = async (ctx, { firstName, lastName, username, phone, email, password, role: inputRole, unitCode, maxVehicles, customRoleId }, req) => {
  const siteId = requireSite(ctx);
  const role = normalizeSiteRole(inputRole);
  await checkUniqueFields({ username, phone, email });
  const invite = role !== SITE_ROLES.OWNER && !password;
  if (invite && !email) throw new ApiError(400, 'Type a password, or an email so the person gets an invite.');

  const initialPassword =
    role === SITE_ROLES.OWNER || invite
      ? crypto.randomBytes(32).toString('hex')
      : password;
  const hashedPassword = await hashPassword(initialPassword);

  const user = await prisma.user.create({
    data: {
      firstName, lastName, username, phone,
      email: email || null,
      password: hashedPassword,
      memberships: {
        create: {
          siteId,
          role,
          maxVehicles: maxVehicles ?? null,
          customRoleId: customRoleId ?? null,
        },
      },
    },
    include: { memberships: true },
  });
  if (role === SITE_ROLES.OWNER && unitCode) {
    await unitService.syncOwnerUnit(siteId, user.id, unitCode);
  }

  await auditService.log({
    userId: ctx.user.id,
    action: 'USER_CREATE',
    entity: 'User',
    entityId: user.id,
    details: { role },
    req,
  });

  let passwordRecoverySent = null;
  if (role === SITE_ROLES.OWNER) {
    try {
      const result = await passwordResetService.sendPasswordRecovery(
        user.id,
        req,
        ctx.user.id,
      );
      passwordRecoverySent = result.sent;
    } catch (err) {
      passwordRecoverySent = false;
    }
  }

  let inviteSent = null;
  if (invite) {
    inviteSent = await passwordResetService
      .sendInvite(user.id, req, ctx.user.id)
      .then(r => r.sent)
      .catch(() => false);
  }

  const codes = await unitService.unitCodesOf(siteId, [user.id]);
  return {
    user: presentMember(user.memberships[0], user, { unitCode: codes.get(user.id) ?? null }),
    passwordRecoverySent,
    inviteSent,
  };
};

exports.getUsers = async (ctx, { role, staff, page = 1, limit = 20 } = {}) => {
  const siteId = requireSite(ctx);
  const where = { siteId, ...(role ? { role: normalizeSiteRole(role) } : {}) };
  if (staff && !role) where.role = { in: STAFF_ROLES };
  const skip = (page - 1) * limit;

  const [members, total] = await Promise.all([
    prisma.membership.findMany({
      where,
      skip,
      take: +limit,
      orderBy: { createdAt: 'desc' },
      include: { user: { include: countVehiclesIn(siteId) }, customRole: true },
    }),
    prisma.membership.count({ where }),
  ]);

  const codes = await unitService.unitCodesOf(
    siteId,
    members.map(m => m.userId),
  );
  return {
    users: members.map(m =>
      presentMember(m, m.user, {
        vehicleCount: m.user._count?.vehicles ?? 0,
        unitCode: codes.get(m.userId) ?? null,
      }),
    ),
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  };
};

exports.getUserById = async (ctx, id) => {
  const siteId = requireSite(ctx);
  const member = await findMemberOrThrow(siteId, id);
  const codes = await unitService.unitCodesOf(siteId, [id]);
  return presentMember(member, member.user, {
    vehicleCount: member.user._count?.vehicles ?? 0,
    unitCode: codes.get(id) ?? null,
  });
};

const IDENTITY_FIELDS = [
  'firstName',
  'lastName',
  'username',
  'phone',
  'email',
  'password',
];

exports.updateUser = async (ctx, id, updateBody, req) => {
  const siteId = requireSite(ctx);
  const member = await findMemberOrThrow(siteId, id);
  const { user } = member;

  const identityChanges = IDENTITY_FIELDS.filter(
    f => updateBody[f] !== undefined,
  );

  if (identityChanges.length && !ctx.isSystemAdmin) {
    const otherCompounds = await prisma.membership.count({
      where: { userId: id, siteId: { not: siteId } },
    });
    if (otherCompounds > 0) {
      throw new ApiError(
        403,
        'This person belongs to other compounds. Ask Elhelb support to change the login details.',
      );
    }
  }

  if (updateBody.username || updateBody.phone || updateBody.email) {
    await checkUniqueFields(
      {
        username: updateBody.username ?? user.username,
        phone: updateBody.phone ?? user.phone,
        email: updateBody.email ?? user.email,
      },
      id,
    );
  }

  const resultingRole = updateBody.role
    ? normalizeSiteRole(updateBody.role)
    : member.role;

  const userData = {};
  for (const f of identityChanges) userData[f] = updateBody[f];
  if (userData.password)
    userData.password = await hashPassword(userData.password);
  if (userData.email === '') userData.email = null;

  const memberData = {};
  if (updateBody.role) {
    memberData.role = resultingRole;
    if (resultingRole !== member.role) memberData.customRoleId = null;
  }
  if (updateBody.maxVehicles !== undefined)
    memberData.maxVehicles = updateBody.maxVehicles;
  if (updateBody.isActive !== undefined)
    memberData.isActive = updateBody.isActive;

  const { updatedUser, updatedMember } = await prisma.$transaction(
    async tx => ({
      updatedUser: Object.keys(userData).length
        ? await tx.user.update({ where: { id }, data: userData })
        : user,
      updatedMember: Object.keys(memberData).length
        ? await tx.membership.update({
            where: { id: member.id },
            data: memberData,
          })
        : member,
    }),
  );

  if (updateBody.unitCode !== undefined) {
    await unitService.syncOwnerUnit(
      member.siteId,
      member.userId,
      updateBody.unitCode,
    );
  }

  const { password, ...safeBody } = updateBody;
  await auditService.log({
    userId: ctx.user.id,
    action: 'USER_UPDATE',
    entity: 'User',
    entityId: id,
    details: safeBody,
    req,
  });

  if (
    member.role !== SITE_ROLES.OWNER &&
    updatedMember.role === SITE_ROLES.OWNER
  ) {
    try {
      await passwordResetService.sendPasswordRecovery(id, req, ctx.user.id);
    } catch (err) {
      await auditService.log({
        userId: ctx.user.id,
        action: 'PASSWORD_RECOVERY_EMAIL_FAILED',
        entity: 'User',
        entityId: id,
        details: {
          role: updatedMember.role,
          reason: err.message,
          source: 'role_change',
        },
        req,
      });
    }
  }

  const codes = await unitService.unitCodesOf(siteId, [id]);
  return presentMember(updatedMember, updatedUser, {
    unitCode: codes.get(id) ?? null,
  });
};

exports.setUserActive = async (ctx, id, isActive, req) => {
  const member = await findMemberOrThrow(requireSite(ctx), id);
  const updatedMember = await prisma.membership.update({
    where: { id: member.id },
    data: { isActive },
  });

  await auditService.log({
    userId: ctx.user.id,
    action: isActive ? 'USER_ENABLE' : 'USER_DISABLE',
    entity: 'User',
    entityId: id,
    req,
  });

  return presentMember(updatedMember, member.user);
};

exports.deleteUser = async (ctx, id, req) => {
  const siteId = requireSite(ctx);
  const member = await findMemberOrThrow(siteId, id);

  await prisma.$transaction(async tx => {
    await tx.vehicle.deleteMany({ where: { ownerId: id, siteId } });
    await tx.membership.delete({ where: { id: member.id } });
    const remaining = await tx.membership.count({ where: { userId: id } });
    if (remaining === 0 && !member.user.adminLevel) {
      await tx.user.delete({ where: { id } });
    }
  });

  await auditService.log({
    userId: ctx.user.id,
    action: 'USER_DELETE',
    entity: 'User',
    entityId: id,
    req,
  });
};

exports.sendPasswordRecovery = async (ctx, id, req) => {
  await findMemberOrThrow(requireSite(ctx), id);
  return passwordResetService.sendPasswordRecovery(id, req, ctx.user.id);
};
