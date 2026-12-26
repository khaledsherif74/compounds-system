const ApiError = require('../utils/ApiError');
const prisma = require('../config/prisma');
const { normalizeSiteRole } = require('../constants/roles');
const {
  getAssignableRoles,
  canManageMember,
} = require('../constants/permissions');
const { requireSite } = require('../utils/scope');
const { memberRights } = require('../constants/roleRights');
const { deps } = require('../services/access.service');

const covers = (mine, p) =>
  mine.includes(p) ||
  (p.endsWith('-own') && mine.includes(p.replace(/-own$/, '')));

exports.restrictAssignableRoleOnCreate = async (req, res, next) => {
  try {
    const role = normalizeSiteRole(req.body.role);
    if (!getAssignableRoles(req.ctx.role).includes(role)) {
      return next(
        new ApiError(403, "You can't create an account with this role."),
      );
    }
    const rows = req.ctx.site ? await deps.findRoleRights(req.ctx.site.id) : {};
    let custom = null;
    if (req.body.customRoleId) {
      custom = await prisma.siteCustomRole.findFirst({
        where: { id: req.body.customRoleId, siteId: req.ctx.site?.id ?? '' },
      });
      if (!custom || custom.baseRole !== role) {
        return next(new ApiError(400, 'This custom role does not fit the chosen role.'));
      }
    }
    const more = memberRights(role, rows, custom).permissions.filter(
      p => !covers(req.ctx.permissions, p),
    );
    if (more.length) {
      return next(
        new ApiError(
          403,
          "You can't create an account with more rights than yours.",
        ),
      );
    }
    return next();
  } catch (err) {
    return next(err);
  }
};

exports.restrictTargetRole = async (req, res, next) => {
  try {
    const siteId = requireSite(req.ctx);
    const target = await prisma.membership.findFirst({
      where: { userId: req.params.id, siteId },
    });
    if (!target) {
      return next(new ApiError(404, 'There is no user found with that ID.'));
    }
    if (!canManageMember(req.ctx.role, target.role)) {
      return next(new ApiError(403, "You can't manage this account."));
    }
    if (req.body?.role) {
      const newRole = normalizeSiteRole(req.body.role);
      if (!getAssignableRoles(req.ctx.role).includes(newRole)) {
        return next(new ApiError(403, "You can't give this role."));
      }
    }
    return next();
  } catch (err) {
    return next(err);
  }
};
