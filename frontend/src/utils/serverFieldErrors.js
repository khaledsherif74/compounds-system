export const findFieldForMessage = (message, fields, hints = {}) => {
  const quoted = /"([A-Za-z]+)"/.exec(message ?? '');
  if (quoted && fields.includes(quoted[1])) return quoted[1];
  const hit = Object.entries(hints).find(
    ([field, pattern]) => fields.includes(field) && pattern.test(message),
  );
  return hit ? hit[0] : null;
};
