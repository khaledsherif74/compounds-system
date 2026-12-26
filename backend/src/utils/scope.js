const ApiError = require('./ApiError');

const requireSite = ctx => {
  if (!ctx?.site?.id) {
    throw new ApiError(
      400,
      'This action needs a compound. Open the compound address first.',
    );
  }
  return ctx.site.id;
};

const siteFilter = ctx => (ctx?.site?.id ? { siteId: ctx.site.id } : null);

module.exports = { requireSite, siteFilter };
