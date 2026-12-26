import { GATE_DIRECTION_LIST } from '@/constants/enums';

const normalizeDirections = directions =>
  GATE_DIRECTION_LIST.filter(item => directions.includes(item));

const deviceFields = values => {
  if (values.cameraStreamUrl === undefined) return {};
  const dirs = values.direction;
  return {
    cameraStreamUrl: values.cameraStreamUrl.trim() || null,
    machineId: values.machineId || null,
    relayEntryId: dirs.includes('In') ? values.relayEntryId.trim() || null : null,
    relayExitId: dirs.includes('Out') ? values.relayExitId.trim() || null : null,
  };
};

export const buildCreateGatePayload = values => ({
  gateName: values.gateName.trim(),
  gateCode: values.gateCode.trim(),
  direction: normalizeDirections(values.direction),
  ...deviceFields(values),
});

export const buildUpdateGatePayload = (values, original) => {
  const payload = {};
  ['gateName', 'gateCode'].forEach(key => {
    const next = values[key].trim();
    if (next !== original[key]) payload[key] = next;
  });
  const direction = normalizeDirections(values.direction);
  if (direction.join() !== normalizeDirections(original.direction).join())
    payload.direction = direction;
  for (const [key, next] of Object.entries(deviceFields(values))) {
    if (next !== (original[key] ?? null)) payload[key] = next;
  }
  return payload;
};

export const relaysToTest = (values, original) =>
  [
    ['In', 'relayEntryId', 'ENTRY'],
    ['Out', 'relayExitId', 'EXIT'],
  ]
    .filter(([dir]) => values.direction.includes(dir))
    .map(([, key, direction]) => ({ key, direction, host: values[key].trim() }))
    .filter(r => r.host && r.host !== (original?.[r.key] ?? null));
