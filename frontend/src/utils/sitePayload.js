export const buildSitePayload = (values, site) => {
  const name = values.name.trim();
  const subdomain = values.subdomain.trim().toLowerCase();
  if (site) {
    const body = {};
    if (name !== site.name) body.name = name;
    if (subdomain !== site.subdomain) body.subdomain = subdomain;
    return body;
  }
  const body = { name, subdomain };
  if (values.withManager) {
    const { email, password, ...manager } = values.manager;
    body.manager = { ...manager, ...(email ? { email } : {}), ...(password ? { password } : {}) };
  }
  return body;
};

export const buildLinkPayload = values => ({
  identifier: values.identifier.trim(),
  role: values.role,
  ...(values.unitCode ? { unitCode: values.unitCode } : {}),
});
