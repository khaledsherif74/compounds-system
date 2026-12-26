const config = require('../config/env');

const partsIn = (date, timeZone) => {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
      .formatToParts(date)
      .map(x => [x.type, x.value]),
  );
  return p;
};

const offsetAt = (date, timeZone) => {
  const p = partsIn(date, timeZone);
  const asUtc = Date.UTC(
    +p.year,
    +p.month - 1,
    +p.day,
    +p.hour,
    +p.minute,
    +p.second,
  );
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
};

const zoned = (y, m, d, h, mi, s, ms, timeZone) => {
  const guess = Date.UTC(y, m - 1, d, h, mi, s, ms);
  return new Date(guess - offsetAt(new Date(guess), timeZone));
};

const dayInfo = (now = new Date(), timeZone = config.compoundTimeZone) => {
  const p = partsIn(now, timeZone);
  const [y, m, d] = [+p.year, +p.month, +p.day];
  return {
    day: `${p.year}-${p.month}-${p.day}`,
    start: zoned(y, m, d, 0, 0, 0, 0, timeZone),
    end: zoned(y, m, d, 23, 59, 59, 999, timeZone),
  };
};

const clockInfo = (now = new Date(), timeZone = config.compoundTimeZone) => {
  const p = partsIn(now, timeZone);
  const weekday = new Date(Date.UTC(+p.year, +p.month - 1, +p.day)).getUTCDay();
  return { weekday, minutes: +p.hour * 60 + +p.minute };
};

const monthRange = (month, timeZone = config.compoundTimeZone) => {
  const [y, m] = month.split('-').map(Number);
  const next = m === 12 ? [y + 1, 1] : [y, m + 1];
  return {
    start: zoned(y, m, 1, 0, 0, 0, 0, timeZone),
    end: zoned(next[0], next[1], 1, 0, 0, 0, 0, timeZone),
    firstDay: `${month}-01`,
    lastDay: `${month}-31`,
  };
};

module.exports = { dayInfo, clockInfo, monthRange };
