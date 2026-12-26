import { useCallback, useEffect, useState } from 'react';
import { notificationsApi } from '@/api/notifications.api';
import { usePolling } from './usePolling';

export const ACTIVITY_READ_EVENT = 'activity:read';

export function useUnreadActivity(enabled) {
  const [unread, setUnread] = useState(0);
  const load = useCallback(() => {
    notificationsApi
      .unread()
      .then(r => setUnread(r.unread))
      .catch(() => {});
  }, []);
  useEffect(() => {
    if (!enabled) return undefined;
    load();
    const clear = () => setUnread(0);
    window.addEventListener(ACTIVITY_READ_EVENT, clear);
    return () => window.removeEventListener(ACTIVITY_READ_EVENT, clear);
  }, [enabled, load]);
  usePolling(load, { enabled, interval: 60000 });
  return enabled ? unread : 0;
}
