import { useCallback, useEffect, useState } from 'react';
import { DEFAULT_PAGE_SIZE } from '@/constants/enums';
import { getErrorMessage } from '@/utils/apiError';

export function usePagedList(fetchPage, key) {
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(DEFAULT_PAGE_SIZE);
  const [state, setState] = useState({
    loading: true,
    items: [],
    total: 0,
    totalPages: 0,
    error: null,
  });

  const load = useCallback(async () => {
    setState(current => ({ ...current, loading: true }));
    try {
      const result = await fetchPage({ page, limit });
      setState({
        loading: false,
        items: result[key],
        total: result.total,
        totalPages: result.totalPages,
        error: null,
      });
    } catch (error) {
      setState(current => ({ ...current, loading: false, error: getErrorMessage(error) }));
    }
  }, [fetchPage, key, page, limit]);

  useEffect(() => {
    load();
  }, [load]);

  return { ...state, page, limit, setPage, setLimit, load };
}

export const asMessage = promise =>
  promise.catch(error => {
    throw getErrorMessage(error);
  });
