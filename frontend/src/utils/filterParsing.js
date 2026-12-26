const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const oneOf = (value, allowed) =>
  (Array.isArray(allowed) ? allowed : Object.values(allowed)).includes(value) ? value : '';

export const uuid = value => (UUID.test(value ?? '') ? value : '');

export const isoDate = value => {
  const time = Date.parse(value ?? '');
  return Number.isNaN(time) ? '' : new Date(time).toISOString();
};
