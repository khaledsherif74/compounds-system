const prisma = require('../config/prisma');
const { createAccessResolver } = require('../utils/access');

const deps = {
  findMembership: (userId, siteId) =>
    prisma.membership.findUnique({
      where: { userId_siteId: { userId, siteId } },
      include: { customRole: true },
    }),
  hasAdminAccess: async (userId, siteId) =>
    Boolean(
      await prisma.adminSiteAccess.findUnique({
        where: { userId_siteId: { userId, siteId } },
      }),
    ),
  findRoleRights: async siteId => {
    const rows = await prisma.siteRoleRights.findMany({ where: { siteId } });
    return Object.fromEntries(rows.map(r => [r.role, r]));
  },
  findOnlySite: async () => {
    const sites = await prisma.site.findMany({
      where: { status: 'ACTIVE' },
      take: 2,
    });
    return sites.length === 1 ? sites[0] : null;
  },
};

exports.deps = deps;
exports.resolveAccessFor = createAccessResolver(deps);
