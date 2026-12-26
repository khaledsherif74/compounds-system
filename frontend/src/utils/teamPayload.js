const PERSON = ['firstName', 'lastName', 'username', 'phone'];

const access = values => {
  const allSites = values.adminLevel === 'OWNER' || values.allSites;
  return { adminLevel: values.adminLevel, allSites, siteIds: allSites ? [] : values.siteIds };
};
const samePerms = (a = [], b = []) => [...a].sort().join() === [...b].sort().join();
const perms = (values, member) => {
  if (values.adminLevel === 'OWNER' || !values.adminPermissions) return {};
  return member && samePerms(values.adminPermissions, member.permissions)
    ? {}
    : { adminPermissions: values.adminPermissions };
};

export const buildTeamPayload = (values, member) => {
  if (!member) {
    const body = { ...access(values), ...perms(values, null), password: values.password };
    PERSON.forEach(key => (body[key] = values[key].trim()));
    if (values.email) body.email = values.email.trim();
    return body;
  }
  const body = {};
  PERSON.forEach(key => {
    if (values[key].trim() !== member[key]) body[key] = values[key].trim();
  });
  if ((values.email || null) !== (member.email || null)) body.email = values.email || null;
  if (values.password) body.password = values.password;
  const next = access(values);
  const changed =
    next.adminLevel !== member.adminLevel ||
    next.allSites !== Boolean(member.allSites) ||
    [...next.siteIds].sort().join() !== [...(member.siteIds ?? [])].sort().join();
  return { ...(changed ? { ...body, ...next } : body), ...perms(values, member) };
};
