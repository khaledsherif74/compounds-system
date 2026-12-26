const crypto = require('node:crypto');
const prisma = require('../config/prisma');
const ApiError = require('../utils/ApiError');
const { requireSite } = require('../utils/scope');
const { present } = require('./household.service');

const PERIOD_S = 60;
const PREFIX = 'CG1';
const ROLES = ['OWNER', 'TENANT', 'HOUSEHOLD'];

const windowOf = (now = new Date()) =>
  Math.floor(now.getTime() / 1000 / PERIOD_S);
const macOf = (secret, membershipId, window) =>
  crypto
    .createHmac('sha256', Buffer.from(secret, 'hex'))
    .update(`${membershipId}.${window}`)
    .digest('hex')
    .slice(0, 16);

exports.codeFor = (secret, membershipId, now = new Date()) =>
  `${PREFIX}.${membershipId}.${windowOf(now)}.${macOf(secret, membershipId, windowOf(now))}`;
exports.isAppIdCode = code =>
  typeof code === 'string' && code.startsWith(`${PREFIX}.`);

exports.mine = async ctx => {
  requireSite(ctx);
  const m = ctx.membership;
  if (!m || !ROLES.includes(m.role))
    throw new ApiError(403, 'App ID is for residents and their household.');
  let secret = m.appIdSecret;
  if (!secret) {
    secret = crypto.randomBytes(20).toString('hex');
    await prisma.membership.update({
      where: { id: m.id },
      data: { appIdSecret: secret },
    });
  }
  const who = await whoIs(m);
  return {
    id: m.id,
    secret,
    period: PERIOD_S,
    prefix: PREFIX,
    name: `${ctx.user.firstName} ${ctx.user.lastName}`.trim(),
    role: m.role,
    units: who.units,
    hasAccess: who.ok,
    reason: who.ok ? null : who.reason,
  };
};

const whoIs = async m => {
  const { siteId, userId } = m;
  if (m.role === 'OWNER') {
    const units = await prisma.unit.findMany({
      where: { siteId, ownerId: userId },
      select: { code: true },
    });
    return units.length
      ? { ok: true, units: units.map(u => u.code) }
      : { ok: false, units: [], reason: 'No unit linked to this owner.' };
  }
  if (m.role === 'TENANT') {
    const rent = await prisma.tenancy.findFirst({
      where: { siteId, tenantId: userId, status: 'ACTIVE' },
      include: { unit: true },
    });
    return rent
      ? { ok: true, units: [rent.unit.code] }
      : { ok: false, units: [], reason: 'The tenancy has ended.' };
  }
  const member = await prisma.householdMember.findFirst({
    where: { siteId, userId },
    include: { unit: true },
  });
  if (!member)
    return {
      ok: false,
      units: [],
      reason: 'Not part of a household any more.',
    };
  const p = present(member);
  const reasons = {
    PAUSED: 'Access paused by the owner or management.',
    EXPIRED: 'The approval period ended. Ask management to renew it.',
    WAITING: 'Waiting for the ID check.',
    REJECTED: 'Not approved.',
  };
  return p.hasAccess
    ? { ok: true, units: [member.unit.code] }
    : { ok: false, units: [member.unit.code], reason: reasons[p.state] };
};

exports.verify = async (siteId, code, now = new Date()) => {
  const parts = String(code ?? '')
    .trim()
    .split('.');
  const bad = reason => ({
    ok: false,
    name: null,
    unit: null,
    role: null,
    userId: null,
    reason,
  });
  if (parts.length !== 4 || parts[0] !== PREFIX) return bad('Unknown QR code.');
  const [, membershipId, w, mac] = parts;
  const window = Number(w);
  if (!Number.isInteger(window) || Math.abs(windowOf(now) - window) > 1)
    return bad('This App ID QR is old. Show the live one.');
  const m = await prisma.membership.findFirst({
    where: { id: membershipId, siteId },
    include: { user: true },
  });
  if (!m?.appIdSecret || !ROLES.includes(m.role))
    return bad('Unknown QR code.');
  const expected = Buffer.from(macOf(m.appIdSecret, m.id, window));
  const given = Buffer.from(String(mac));
  if (
    given.length !== expected.length ||
    !crypto.timingSafeEqual(given, expected)
  )
    return bad('Unknown QR code.');
  const name = `${m.user.firstName} ${m.user.lastName}`.trim();
  if (!m.isActive || !m.user.isActive)
    return { ...bad('This account is switched off.'), name };
  const who = await whoIs(m);
  return {
    ok: who.ok,
    name,
    unit: who.units.join(', ') || null,
    role: m.role,
    userId: m.userId,
    reason: who.ok ? null : who.reason,
  };
};

exports.PERIOD_S = PERIOD_S;
