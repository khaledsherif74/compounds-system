// Each unit starts from LIMITS; householdExtra keeps the difference management gave that unit (can be below zero).
const LIMITS = Object.freeze({ FAMILY: 8, DRIVER: 1, MAID: 1 });
const limitsOf = unit =>
  Object.fromEntries(
    Object.entries(LIMITS).map(([k, n]) => [
      k,
      n + (unit?.householdExtra?.[k] ?? 0),
    ]),
  );

module.exports = { LIMITS, limitsOf };
