import { useCallback, useEffect, useState } from 'react';
import { settingsApi } from '@/api/settings.api';
import { ErrorState, Skeleton, Switch } from '@/components/ui';
import { PERMISSIONS } from '@/constants/permissions';
import { usePermission } from '@/hooks/usePermission';
import { getErrorMessage } from '@/utils/apiError';

export function useSettings() {
  const [state, setState] = useState({ loading: true, data: null, error: null });
  const load = useCallback(async () => {
    setState(s => ({ ...s, loading: true }));
    try {
      setState({ loading: false, data: await settingsApi.get(), error: null });
    } catch (error) {
      setState({ loading: false, data: null, error: getErrorMessage(error) });
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  return { ...state, load };
}

export function useCanEdit() {
  return usePermission().can(PERMISSIONS.SETTINGS_MANAGE);
}

export function Loading({ state }) {
  if (state.error) return <ErrorState message={state.error} onRetry={state.load} />;
  return <Skeleton className="h-64 w-full" />;
}

export function ToggleRow({ id, title, hint, checked, onChange, disabled }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-line py-3 last:border-b-0">
      <div>
        <label htmlFor={id} className="block text-sm font-semibold text-ink">
          {title}
        </label>
        {hint ? <p className="text-xs text-muted">{hint}</p> : null}
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onChange} disabled={disabled} />
    </div>
  );
}

export function PageTitle({ title, text }) {
  return (
    <header className="mb-5">
      <h1 className="text-2xl font-bold text-ink">{title}</h1>
      <p className="text-sm text-muted">{text}</p>
    </header>
  );
}
