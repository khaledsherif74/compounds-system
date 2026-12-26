const prisma = require('../config/prisma');
const mailService = require('./mail.service');
const settingsService = require('./settings.service');

const QUIET_MS = 10 * 60 * 1000;
const lastSent = new Map();
const STAFF_ROLES = Object.freeze(['MANAGER', 'SUPERVISOR']);

// Managers and supervisors also find each alert in the app, with or without an email address.
const saveForStaff = async (siteId, roles, kind, text, data) => {
  const members = await prisma.membership.findMany({
    where: {
      siteId,
      role: { in: roles.filter(r => STAFF_ROLES.includes(r)) },
      isActive: true,
    },
    include: { user: true },
  });
  const staff = members.filter(m => m.user?.isActive);
  for (const m of staff) {
    await prisma.notification.create({
      data: { siteId, userId: m.userId, kind, text, data },
    });
  }
  return staff.length;
};

const recipients = async (siteId, roles) => {
  const wanted = [];
  const staffRoles = roles.filter(r => STAFF_ROLES.includes(r));
  if (staffRoles.length) {
    const members = await prisma.membership.findMany({
      where: { siteId, role: { in: staffRoles }, isActive: true },
      include: { user: true },
    });
    members.forEach(
      m => m.user?.isActive && m.user.email && wanted.push(m.user.email),
    );
  }
  if (roles.includes('ELHELB')) {
    const team = await prisma.user.findMany({
      where: { adminLevel: { not: null }, isActive: true },
      include: { adminAccess: true },
    });
    team
      .filter(
        u =>
          u.email &&
          (u.allSites || u.adminAccess?.some(a => a.siteId === siteId)),
      )
      .forEach(u => wanted.push(u.email));
  }
  return [...new Set(wanted)];
};

exports.notify = async (
  siteId,
  alert,
  { key = '', subject, lines, data = {} },
  now = Date.now(),
) => {
  try {
    if (!siteId) return [];
    const quietKey = `${siteId}:${alert}:${key}`;
    if (now - (lastSent.get(quietKey) ?? 0) < QUIET_MS) return [];
    const { alerts } = await settingsService.notificationsFor(siteId);
    const roles = Object.entries(alerts?.[alert] ?? {})
      .filter(([, on]) => on)
      .map(([role]) => role);
    const to = await recipients(siteId, roles);
    const saved = await saveForStaff(siteId, roles, alert, subject, data);
    if (!to.length && !saved) return [];
    lastSent.set(quietKey, now);
    if (!to.length) return [];
    const site = await prisma.site.findUnique({ where: { id: siteId } });
    await mailService.sendAlertEmail({
      to: to.join(', '),
      title: subject,
      lines,
      site,
      data,
    });
    return to;
  } catch (error) {
    console.error('Alert email failed:', error.message);
    return [];
  }
};

exports.STAFF_ROLES = STAFF_ROLES;
exports.resetQuiet = () => lastSent.clear();
