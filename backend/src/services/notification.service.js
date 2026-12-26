const prisma = require('../config/prisma');
const ApiError = require('../utils/ApiError');
const auditService = require('./audit.service');
const mailService = require('./mail.service');
const { requireSite } = require('../utils/scope');
const { present } = require('./household.service');
const { STAFF_ROLES } = require('./alert.service');

const KINDS = Object.freeze([
  'GUEST_ARRIVED',
  'MAID_MOVED',
  'DRIVER_MOVED',
  'CAR_MOVED',
  'CAR_BLOCKED',
  'GUESTS_PAUSED',
  'REQUEST_DECIDED',
  'PAYMENT_RECORDED',
  'NEWS',
]);
const READERS = ['OWNER', 'TENANT', 'HOUSEHOLD', ...STAFF_ROLES];
const MAINS = ['OWNER', 'TENANT'];
const LIST_MAX = 100;
// cars pass the gate many times a day: in the app only, no email copy
const NO_EMAIL = ['CAR_MOVED'];

const prefsOf = m => ({
  off: [],
  email: true,
  family: [],
  ...(m?.notifyPrefs ?? {}),
});

const roleOf = (ctx, roles) => {
  requireSite(ctx);
  const role = ctx.membership?.role;
  if (!roles.includes(role))
    throw new ApiError(403, 'Your role has no notifications in this compound.');
  return role;
};

const recipientsFor = async (siteId, mainIds, kind) => {
  const mains = await prisma.membership.findMany({
    where: {
      siteId,
      userId: { in: [...new Set(mainIds.filter(Boolean))] },
      role: { in: MAINS },
      isActive: true,
    },
    include: { user: true },
  });
  const out = new Map();
  for (const m of mains) {
    const prefs = prefsOf(m);
    if (prefs.off.includes(kind) || !m.user?.isActive) continue;
    out.set(m.userId, { user: m.user, email: prefs.email });
    if (!prefs.family.length) continue;
    const family = await prisma.householdMember.findMany({
      where: { siteId, id: { in: prefs.family }, kind: 'FAMILY' },
      include: { unit: true },
    });
    for (const f of family) {
      if (
        !f.userId ||
        f.unit?.ownerId !== m.userId ||
        !present(f).hasAccess ||
        out.has(f.userId)
      )
        continue;
      const login = await prisma.membership.findFirst({
        where: { siteId, userId: f.userId, isActive: true },
        include: { user: true },
      });
      if (login?.user?.isActive)
        out.set(f.userId, { user: login.user, email: prefs.email });
    }
  }
  return [...out.values()];
};

const send = async (siteId, mainIds, kind, text, data = {}) => {
  try {
    const to = await recipientsFor(siteId, mainIds, kind);
    for (const r of to) {
      await prisma.notification.create({
        data: { siteId, userId: r.user.id, kind, text, data },
      });
    }
    // one email per address, even when two people share it
    const emails = new Map(
      to
        .filter(r => r.email && r.user.email && !NO_EMAIL.includes(kind))
        .map(r => [r.user.email, r.user.firstName]),
    );
    if (emails.size) {
      const site = await prisma.site.findUnique({ where: { id: siteId } });
      for (const [email, name] of emails) {
        await mailService.sendAlertEmail({
          to: email,
          title: text,
          lines: [text],
          site,
          kind,
          data,
          name,
        });
      }
    }
    return to.map(r => r.user.id);
  } catch (error) {
    console.error('Activity alert failed:', error.message);
    return [];
  }
};

const unitMains = async (siteId, unit) => {
  const rent = await prisma.tenancy.findFirst({
    where: { siteId, unitId: unit.id, status: 'ACTIVE' },
  });
  return [unit.ownerId, rent?.tenantId];
};

exports.guestArrived = async (siteId, pass, gateName) => {
  if (!pass?.unit) return [];
  const data = { name: pass.visitorName, unit: pass.unit.code, gate: gateName };
  return send(
    siteId,
    await unitMains(siteId, pass.unit),
    'GUEST_ARRIVED',
    `Guest ${pass.visitorName} arrived (${pass.unit.code}, ${gateName}).`,
    data,
  );
};

exports.householdMoved = async (siteId, userId, out, gateName) => {
  const m = await prisma.householdMember.findFirst({
    where: { siteId, userId },
    include: { unit: true },
  });
  if (!m || !['MAID', 'DRIVER'].includes(m.kind) || !m.unit) return [];
  const kind = m.kind === 'MAID' ? 'MAID_MOVED' : 'DRIVER_MOVED';
  const verb = out ? 'left' : 'entered';
  const data = {
    name: m.fullName,
    who: m.kind,
    out,
    unit: m.unit.code,
    gate: gateName,
  };
  return send(
    siteId,
    [m.unit.ownerId],
    kind,
    `${m.kind === 'MAID' ? 'Maid' : 'Driver'} ${m.fullName} ${verb} (${gateName}).`,
    data,
  );
};

const carData = car => ({
  plate: `${car.plateLetters} ${car.plateNumbers}`,
  brand: car.brand ?? null,
  color: car.color ?? null,
});

exports.carMoved = async (siteId, car, out, gateName) => {
  if (!car?.ownerId || car.vehicleType !== 'OWNER') return [];
  const data = { ...carData(car), out, gate: gateName };
  return send(
    siteId,
    [car.ownerId],
    'CAR_MOVED',
    `Car ${data.plate} ${out ? 'left' : 'entered'} (${gateName}).`,
    data,
  );
};

exports.carBlocked = async (siteId, car, blocked) => {
  if (!car?.ownerId || car.vehicleType !== 'OWNER') return [];
  const data = { ...carData(car), blocked };
  return send(
    siteId,
    [car.ownerId],
    'CAR_BLOCKED',
    `Car ${data.plate} was ${blocked ? 'blocked' : 'unblocked'} by management.`,
    data,
  );
};

exports.guestsPaused = async (siteId, unit) =>
  send(
    siteId,
    await unitMains(siteId, unit),
    'GUESTS_PAUSED',
    `Guest passes of ${unit.code} were ${unit.visitorsPaused ? 'paused' : 'resumed'} by management.`,
    { unit: unit.code, paused: unit.visitorsPaused },
  );

exports.paymentRecorded = async (siteId, ownerId, month) =>
  send(
    siteId,
    [ownerId],
    'PAYMENT_RECORDED',
    `Maintenance payment recorded for ${month}.`,
    { month },
  );

const WHAT = {
  CAR_EDIT: 'Edit car',
  CAR_REMOVE: 'Remove car',
  MORE_CARS: 'More cars',
  PHONE_CHANGE: 'Phone change',
  NEW_CAR: 'New car',
  NEW_PERSON: 'New person',
  MORE_PEOPLE: 'More household places',
};
exports.decided = async (
  siteId,
  userId,
  { what, approved, reason = null, subject = null },
) => {
  const head = `${WHAT[what]}${subject ? ` (${subject})` : ''}`;
  const text = approved
    ? `Approved: ${head}.`
    : `Rejected: ${head}.${reason ? ` Reason: ${reason}` : ''}`;
  return send(siteId, [userId], 'REQUEST_DECIDED', text, {
    what,
    approved,
    reason,
    subject,
  });
};

exports.newsPosted = async (siteId, title) => {
  try {
    const sites = siteId
      ? [{ id: siteId }]
      : await prisma.site.findMany({
          where: { status: 'ACTIVE' },
          select: { id: true },
        });
    for (const site of sites) {
      const mains = await prisma.membership.findMany({
        where: { siteId: site.id, role: { in: MAINS }, isActive: true },
        select: { userId: true },
      });
      await send(
        site.id,
        mains.map(m => m.userId),
        'NEWS',
        `News: ${title}`,
        { title },
      );
    }
  } catch (error) {
    console.error('News alert failed:', error.message);
  }
};

exports.list = async ctx => {
  const siteId = requireSite(ctx);
  roleOf(ctx, READERS);
  const where = { siteId, userId: ctx.user.id };
  const [items, unread] = await Promise.all([
    prisma.notification.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: LIST_MAX,
    }),
    prisma.notification.count({ where: { ...where, readAt: null } }),
  ]);
  return { items, unread };
};

exports.unread = async ctx => {
  const siteId = requireSite(ctx);
  if (!READERS.includes(ctx.membership?.role)) return { unread: 0 };
  return {
    unread: await prisma.notification.count({
      where: { siteId, userId: ctx.user.id, readAt: null },
    }),
  };
};

exports.markRead = async (ctx, now = new Date()) => {
  const siteId = requireSite(ctx);
  roleOf(ctx, READERS);
  const { count } = await prisma.notification.updateMany({
    where: { siteId, userId: ctx.user.id, readAt: null },
    data: { readAt: now },
  });
  return { marked: count };
};

const familyOptions = async (siteId, userId) => {
  const units = await prisma.unit.findMany({
    where: { siteId, ownerId: userId },
    select: { id: true },
  });
  if (!units.length) return [];
  const rows = await prisma.householdMember.findMany({
    where: { siteId, unitId: { in: units.map(u => u.id) }, kind: 'FAMILY' },
  });
  return rows
    .map(r => present(r))
    .filter(r => r.hasAccess && r.userId)
    .map(r => ({ id: r.id, fullName: r.fullName, relation: r.relation }));
};

exports.getSettings = async ctx => {
  const siteId = requireSite(ctx);
  const role = roleOf(ctx, MAINS);
  const prefs = prefsOf(ctx.membership);
  const family =
    role === 'OWNER' ? await familyOptions(siteId, ctx.user.id) : [];
  return {
    kinds: KINDS,
    off: prefs.off,
    email: prefs.email,
    family: prefs.family.filter(id => family.some(f => f.id === id)),
    familyOptions: family,
  };
};

exports.saveSettings = async (
  ctx,
  { off = [], email = true, family = [] },
  req,
) => {
  const siteId = requireSite(ctx);
  const role = roleOf(ctx, MAINS);
  const options =
    role === 'OWNER' ? await familyOptions(siteId, ctx.user.id) : [];
  const bad = family.filter(id => !options.some(f => f.id === id));
  if (bad.length)
    throw new ApiError(
      400,
      'Only your own active family members with a login can get your alerts.',
    );
  const prefs = {
    off: [...new Set(off)].filter(k => KINDS.includes(k)),
    email: Boolean(email),
    family: [...new Set(family)],
  };
  await prisma.membership.update({
    where: { id: ctx.membership.id },
    data: { notifyPrefs: prefs },
  });
  await auditService.log({
    userId: ctx.user.id,
    action: 'NOTIFY_SETTINGS_UPDATE',
    entity: 'Membership',
    entityId: ctx.membership.id,
    details: prefs,
    req,
  });
  return exports.getSettings({
    ...ctx,
    membership: { ...ctx.membership, notifyPrefs: prefs },
  });
};

exports.KINDS = KINDS;
