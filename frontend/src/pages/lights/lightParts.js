export const isLit = light => light.online && light.isOn;

export const byArea = lights => {
  const areas = new Map();
  for (const light of lights) areas.set(light.area, [...(areas.get(light.area) ?? []), light]);
  return [...areas]
    .map(([area, items]) => ({ area, items, watts: wattsOf(items) }))
    .sort((a, b) => a.area.localeCompare(b.area));
};

export const wattsOf = lights =>
  lights.reduce((sum, l) => sum + (isLit(l) ? (l.watts ?? 0) : 0), 0);

export const formatWatts = watts => `${Math.round(watts * 10) / 10} W`;

export const formatEnergy = wh =>
  wh < 1000 ? `${Math.round(wh)} Wh` : `${(wh / 1000).toFixed(1)} kWh`;

export const ruleText = (rule, t) => {
  if (rule.at === 'time') return rule.time;
  const at = t(`lights.schedule.${rule.at}`);
  if (!rule.offset) return at;
  return t(rule.offset > 0 ? 'lights.schedule.after' : 'lights.schedule.before', {
    n: Math.abs(rule.offset),
    at,
  });
};

// The schedule most lights of the area have, and how many have it.
export const areaSchedule = lights => {
  const counts = new Map();
  for (const { schedule } of lights) {
    if (!schedule) continue;
    const key = JSON.stringify(schedule);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const [key, count] = [...counts].sort((a, b) => b[1] - a[1])[0] ?? [];
  return key ? { ...JSON.parse(key), count } : null;
};
