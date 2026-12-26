const crypto = require('node:crypto');
const prisma = require('../config/prisma');
const ApiError = require('../utils/ApiError');
const auditService = require('./audit.service');
const alertService = require('./alert.service');
const mailService = require('./mail.service');
const userService = require('./user.service');
const { hashPassword } = require('../utils/password');
const { requireSite } = require('../utils/scope');

const MAX_WAITING = 300;
const BAD_LINK = 'This invitation link is not valid any more. Ask your compound management for a new one.';

const present = ({ password, ...row }) => row;

const siteOfToken = async (token, tenant) => {
  const invite = await prisma.ownerInvite.findUnique({ where: { token } });
  const site = invite && (await prisma.site.findUnique({ where: { id: invite.siteId } }));
  const otherSite = tenant?.site && tenant.site.id !== site?.id;
  if (!site || site.status !== 'ACTIVE' || otherSite) throw new ApiError(404, BAD_LINK);
  return site;
};

const audit = (ctx, req, action, id, details) =>
  auditService.log({
    userId: ctx.user.id,
    action,
    entity: 'OwnerSignup',
    entityId: id,
    details,
    req,
  });

exports.openLink = async (token, tenant) => ({
  siteName: (await siteOfToken(token, tenant)).name,
});

exports.signUp = async (token, body, tenant) => {
  const site = await siteOfToken(token, tenant);
  const waiting = { siteId: site.id, status: 'PENDING' };
  if (await prisma.ownerSignup.findFirst({ where: { ...waiting, phone: body.phone } }))
    throw new ApiError(409, 'This phone number already sent a request. Please wait for the answer.');
  // shortcut: only a cap on waiting requests, add a per-visitor rate limit if the link gets spammed
  if ((await prisma.ownerSignup.count({ where: waiting })) >= MAX_WAITING)
    throw new ApiError(429, 'Too many requests are waiting. Please try again later.');
  const { firstName, lastName, phone, email, unitCode, password } = body;
  await userService.checkUniqueFields({ username: phone, phone, email });
  const signup = await prisma.ownerSignup.create({
    data: {
      siteId: site.id,
      firstName,
      lastName,
      phone,
      email: email || null,
      unitCode,
      password: await hashPassword(password),
    },
  });
  alertService.notify(site.id, 'approvalRequest', {
    key: signup.id,
    subject: `New owner waiting for approval: ${firstName} ${lastName}`,
    lines: [
      `Name: ${firstName} ${lastName}`,
      `Phone: ${phone}`,
      `Unit: ${unitCode}`,
      'Open Owners in the panel to review, accept or reject.',
    ],
    data: { type: 'SIGNUP', name: `${firstName} ${lastName}`, unit: unitCode },
  });
  return { sent: true };
};

exports.list = async ctx => {
  const siteId = requireSite(ctx);
  const [invite, rows] = await Promise.all([
    prisma.ownerInvite.findUnique({ where: { siteId } }),
    prisma.ownerSignup.findMany({
      where: { siteId, status: 'PENDING' },
      orderBy: { createdAt: 'desc' },
    }),
  ]);
  return { token: invite?.token ?? null, signups: rows.map(present) };
};

exports.newLink = async (ctx, req) => {
  const siteId = requireSite(ctx);
  const token = crypto.randomBytes(24).toString('hex');
  await prisma.ownerInvite.upsert({
    where: { siteId },
    create: { siteId, token },
    update: { token },
  });
  await audit(ctx, req, 'OWNER_INVITE_LINK_CREATED', siteId, {});
  return { token };
};

const findWaiting = async (siteId, id) => {
  const row = await prisma.ownerSignup.findFirst({ where: { id, siteId } });
  if (!row) throw new ApiError(404, 'There is no sign-up with that ID.');
  if (row.status !== 'PENDING') throw new ApiError(409, 'Somebody already decided this one.');
  return row;
};

const claim = async (db, ctx, id, data) => {
  const { count } = await db.ownerSignup.updateMany({
    where: { id, status: 'PENDING' },
    data: { ...data, password: null, decidedById: ctx.user.id, decidedAt: new Date() },
  });
  if (!count) throw new ApiError(409, 'Somebody already decided this one.');
};

const tell = async (siteId, email, mail) => {
  if (!email) return;
  const site = await prisma.site.findUnique({ where: { id: siteId } });
  await mailService
    .sendAlertEmail({ to: email, site, ...mail })
    .catch(error => console.error('Sign-up email failed:', error.message));
};

exports.accept = async (ctx, id, body, req) => {
  const siteId = requireSite(ctx);
  const row = await findWaiting(siteId, id);
  const { firstName, lastName, phone, unitId } = body;
  const email = body.email || null;
  const unit = await prisma.unit.findFirst({ where: { id: unitId, siteId } });
  if (!unit) throw new ApiError(404, 'There is no unit found with that ID.');
  if (unit.ownerId) throw new ApiError(409, 'This unit already has an owner.');
  await userService.checkUniqueFields({ username: phone, phone, email });

  const user = await prisma.$transaction(async tx => {
    await claim(tx, ctx, id, {
      status: 'APPROVED', firstName, lastName, phone, email, unitCode: unit.code,
    });
    const created = await tx.user.create({
      data: {
        firstName, lastName, username: phone, phone, email,
        password: row.password,
        memberships: { create: { siteId, role: 'OWNER' } },
      },
    });
    const linked = await tx.unit.updateMany({
      where: { id: unit.id, ownerId: null },
      data: { ownerId: created.id },
    });
    if (!linked.count) throw new ApiError(409, 'This unit already has an owner.');
    return created;
  });
  await audit(ctx, req, 'OWNER_SIGNUP_ACCEPTED', id, { userId: user.id, phone, unitCode: unit.code });
  await tell(siteId, email, {
    title: 'Your account was accepted',
    titleAr: 'تم قبول حسابك',
    name: firstName,
    lines: [
      `Your account for unit ${unit.code} was accepted. Sign in with your phone number and the password you chose.`,
    ],
    introAr: `تم قبول حسابك للوحدة ${unit.code}. ادخل برقم هاتفك وكلمة المرور التي اخترتها.`,
  });
  return { userId: user.id };
};

exports.reject = async (ctx, id, { reason }, req) => {
  const siteId = requireSite(ctx);
  const row = await findWaiting(siteId, id);
  await claim(prisma, ctx, id, { status: 'REJECTED', reason });
  await audit(ctx, req, 'OWNER_SIGNUP_REJECTED', id, { phone: row.phone, reason });
  await tell(siteId, row.email, {
    title: 'Your sign-up was not accepted',
    titleAr: 'لم يتم قبول طلب التسجيل',
    name: row.firstName,
    lines: [`Reason: ${reason}`],
  });
};
