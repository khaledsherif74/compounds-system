import { useEffect, useState } from 'react';
import { settingsApi } from '@/api/settings.api';

let cache = null;
export const clearListOptions = () => {
  cache = null;
};

export function useListOptions(key, fallback) {
  const [list, setList] = useState({ values: fallback, showOther: true });
  useEffect(() => {
    let live = true;
    cache ??= settingsApi.options().catch(() => {
      cache = null;
      return null;
    });
    cache.then(all => {
      if (live && all?.[key]) setList(all[key]);
    });
    return () => {
      live = false;
    };
  }, [key]);
  return list;
}
