import { useEffect } from 'react';

export const REFRESH_EVENT = 'app:refresh';

export function useRefreshEvent(reload) {
  useEffect(() => {
    window.addEventListener(REFRESH_EVENT, reload);
    return () => window.removeEventListener(REFRESH_EVENT, reload);
  }, [reload]);
}
