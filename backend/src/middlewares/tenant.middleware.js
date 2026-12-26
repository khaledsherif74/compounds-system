const ApiError = require('../utils/ApiError');
const { resolveSiteContext } = require('../utils/host');

const createTenantMiddleware =
  ({ findSite, options }) =>
  async (req, res, next) => {
    try {
      const ctx = resolveSiteContext(
        // pictures (<img>) cannot send a header, their address carries it
        { origin: req.headers.origin, siteHeader: req.headers['x-site'] ?? req.query?.['x-site'] },
        options,
      );

      if (ctx.kind === 'invalid')
        throw new ApiError(400, 'Invalid site address.');

      if (ctx.kind !== 'site') {
        req.tenant = { kind: ctx.kind, site: null };
        return next();
      }

      const site = await findSite(ctx.subdomain);
      if (!site) throw new ApiError(404, 'This site does not exist.');
      if (site.status !== 'ACTIVE') {
        throw new ApiError(
          403,
          'This site is suspended. Please contact support.',
        );
      }

      req.tenant = { kind: 'site', site };
      return next();
    } catch (err) {
      return next(err);
    }
  };

module.exports = { createTenantMiddleware };
