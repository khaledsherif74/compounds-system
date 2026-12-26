const isReadPermission = p => /:(view|view-own)$/.test(p);

const applyViewMode = (req, ctx) => {
  if (!ctx?.isSystemAdmin || !ctx.site) return ctx;
  if (req?.headers?.['x-view-only'] !== '1') return ctx;
  return {
    ...ctx,
    readOnly: true,
    permissions: ctx.permissions.filter(isReadPermission),
  };
};

module.exports = { applyViewMode, isReadPermission };
