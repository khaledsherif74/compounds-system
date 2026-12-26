import { format } from 'date-fns';
import { LOG_ACTIONS, LOG_DIRECTIONS } from '@/constants/enums';
import { isoDate, oneOf, uuid } from './filterParsing';

export const parseLogFilters = raw => ({
  action: oneOf(raw.action, LOG_ACTIONS),
  direction: oneOf(raw.direction, LOG_DIRECTIONS),
  gateId: uuid(raw.gateId),
  vehicleId: uuid(raw.vehicleId),
  from: isoDate(raw.from),
  to: isoDate(raw.to),
});

export const toLocalInputValue = iso => (iso ? format(new Date(iso), "yyyy-MM-dd'T'HH:mm") : '');

export const fromLocalInputValue = (value, endOfMinute = false) => {
  const time = Date.parse(value);
  if (Number.isNaN(time)) return '';
  return new Date(endOfMinute ? time + 59999 : time).toISOString();
};

export const isRangeInvalid = ({ from, to }) => Boolean(from && to && from > to);
