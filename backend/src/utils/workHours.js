const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

const dayIndex = word => DAYS.indexOf(String(word).slice(0, 3).toLowerCase());
const toMinutes = (h, m = '0') => {
  const hours = Number(h);
  const minutes = Number(m);
  if (!(hours >= 0 && hours <= 24 && minutes >= 0 && minutes < 60)) return null;
  return hours * 60 + minutes;
};

const parseDays = text => {
  if (!text) return null;
  const days = new Set();
  for (const part of text.split(/[,\s·]+/).filter(Boolean)) {
    const [a, b] = part.split(/[-–]/);
    const from = dayIndex(a);
    const to = b === undefined ? from : dayIndex(b);
    if (from < 0 || to < 0) return undefined;
    for (let d = from; ; d = (d + 1) % 7) {
      days.add(d);
      if (d === to) break;
    }
  }
  return days;
};

exports.parseHours = text => {
  const m =
    /^\s*([a-z,\s·–-]*?)\s*(\d{1,2})(?::(\d{2}))?\s*[-–]\s*(\d{1,2})(?::(\d{2}))?\s*$/i.exec(
      String(text ?? ''),
    );
  if (!m) return null;
  const days = parseDays(m[1].trim().replace(/[,\s·]+$/, ''));
  const from = toMinutes(m[2], m[3]);
  const to = toMinutes(m[4], m[5]);
  if (days === undefined || from === null || to === null || from === to)
    return null;
  return { days, from, to };
};

exports.isOutsideHours = (text, { weekday, minutes }) => {
  const h = exports.parseHours(text);
  if (!h) return false;
  const overnight = h.from > h.to;
  const inTime = overnight
    ? minutes >= h.from || minutes < h.to
    : minutes >= h.from && minutes < h.to;
  const shiftDay = overnight && minutes < h.to ? (weekday + 6) % 7 : weekday;
  const inDay = !h.days || h.days.has(shiftDay);
  return !(inTime && inDay);
};
