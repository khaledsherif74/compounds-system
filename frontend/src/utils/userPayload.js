import { ROLES } from '@/constants/roles';

const parseMaxVehicles = value => (value.trim() === '' ? null : Number(value));

export const buildCreatePayload = values => {
  const payload = {
    firstName: values.firstName.trim(),
    lastName: values.lastName.trim(),
    username: values.username.trim(),
    phone: values.phone.trim(),
    role: values.role,
  };
  const email = values.email.trim();
  if (email) payload.email = email;

  if (values.role === ROLES.OWNER) {
    payload.unitCode = values.unitCode.trim();
    const maxVehicles = parseMaxVehicles(values.maxVehicles);
    if (maxVehicles !== null) payload.maxVehicles = maxVehicles;
  } else {
    payload.password = values.password;
  }
  return payload;
};

export const buildUpdatePayload = (values, original) => {
  const payload = {};
  ['firstName', 'lastName', 'username', 'phone'].forEach(key => {
    const next = values[key].trim();
    if (next !== original[key]) payload[key] = next;
  });

  const email = values.email.trim();
  if (email !== (original.email ?? '')) payload.email = email || null;
  if (values.role !== original.role) payload.role = values.role;

  if (values.role === ROLES.OWNER) {
    const maxVehicles = parseMaxVehicles(values.maxVehicles);
    if (maxVehicles !== (original.maxVehicles ?? null)) payload.maxVehicles = maxVehicles;
  } else if (values.password) {
    payload.password = values.password;
  }
  return payload;
};
