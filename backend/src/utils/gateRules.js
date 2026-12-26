const { RULE_WHO } = require('../constants/siteSettings');

const DAY_SETS = {
  ALL: [0, 1, 2, 3, 4, 5, 6],
  SUN_THU: [0, 1, 2, 3, 4],
  FRI_SAT: [5, 6],
};
const toMin = hhmm => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

const inWindow = (rule, { weekday, minutes }) => {
  const days =
    rule.days === 'CUSTOM'
      ? (rule.customDays ?? [])
      : (DAY_SETS[rule.days] ?? []);
  if (!days.includes(weekday)) return false;
  const from = toMin(rule.from);
  const to = toMin(rule.to);
  if (from === to) return true;
  return from < to
    ? minutes >= from && minutes < to
    : minutes >= from || minutes < to;
};

const findRule = (rules, gateId, direction, clock) =>
  (rules ?? []).find(
    r =>
      r.gateId === gateId &&
      (r.direction === 'BOTH' || r.direction === direction) &&
      inWindow(r, clock),
  ) ?? null;

const opensFor = (rule, kind) => (RULE_WHO[rule.who] ?? []).includes(kind);

const REASONS = {
  DENY: 'Closed at this time by the gate rules.',
  GUARD_APPROVAL: 'Needs guard approval (gate rules).',
  SUPERVISOR_APPROVAL: 'Needs supervisor approval (gate rules).',
  GUARD_DECIDES: 'The guard decides at this time (gate rules).',
};

module.exports = { findRule, opensFor, inWindow, REASONS };
