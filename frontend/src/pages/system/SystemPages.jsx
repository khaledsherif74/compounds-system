import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { machinesApi } from '@/api/machines.api';
import { systemApi } from '@/api/system.api';
import { PageHeader } from '@/components/common/PageHeader';
import {
  Alert,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  DataTable,
  Input,
  Select,
} from '@/components/ui';
import { PERMISSIONS } from '@/constants/permissions';
import { usePermission } from '@/hooks/usePermission';
import { getErrorMessage } from '@/utils/apiError';

const when = (value, i18n) => (value ? new Date(value).toLocaleString(i18n.language) : '—');

function useLoad(fetcher) {
  const [state, setState] = useState({ loading: true, data: null, error: null });
  const load = useCallback(async () => {
    setState(s => ({ ...s, loading: true }));
    try {
      setState({ loading: false, data: await fetcher(), error: null });
    } catch (error) {
      setState(s => ({ ...s, loading: false, error: getErrorMessage(error) }));
    }
  }, [fetcher]);
  useEffect(() => {
    load();
  }, [load]);
  return { ...state, load };
}

function TableCard({ title, rows, columns, state, empty, initialSort, children }) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  return (
    <Card className="p-5">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <h2 className="text-lg font-bold text-ink">{title}</h2>
        {children}
      </div>
      <Input
        aria-label={t('system.search')}
        placeholder={t('system.search')}
        type="search"
        value={query}
        onChange={e => setQuery(e.target.value)}
        className="mb-3"
      />
      <DataTable
        columns={columns}
        rows={rows}
        query={query}
        loading={state.loading}
        error={state.error}
        onRetry={state.load}
        empty={empty}
        initialSort={initialSort}
      />
      <p className="mt-2 text-xs text-muted">{t('units.sortHint')}</p>
    </Card>
  );
}

export function ErrorsPage() {
  const { t, i18n } = useTranslation();
  const { can } = usePermission();
  const [status, setStatus] = useState('OPEN');
  const [solving, setSolving] = useState(null);
  const fetcher = useCallback(() => systemApi.errors(status), [status]);
  const state = useLoad(fetcher);
  const canSolve = can(PERMISSIONS.DEVICES_CONTROL);
  const columns = [
    {
      key: 'last',
      header: t('system.errors.cols.last'),
      sortValue: e => e.lastSeenAt,
      render: e => when(e.lastSeenAt, i18n),
    },
    {
      key: 'site',
      header: t('system.cols.site'),
      sortValue: e => e.siteName,
      searchValue: e => e.siteName,
      render: e => e.siteName ?? '—',
    },
    {
      key: 'where',
      header: t('system.errors.cols.where'),
      sortValue: e => e.gate ?? e.machineName ?? '',
      searchValue: e => `${e.gate ?? ''} ${e.machineName ?? ''}`,
      render: e => e.gate ?? e.machineName ?? '—',
    },
    {
      key: 'level',
      header: t('system.errors.cols.level'),
      sortValue: e => e.level,
      searchValue: e => e.level,
      render: e => (
        <Badge tone={e.level === 'CRITICAL' ? 'danger' : 'warning'}>
          {t(`system.errors.levels.${e.level}`, { defaultValue: e.level })}
        </Badge>
      ),
    },
    {
      key: 'message',
      header: t('system.errors.cols.message'),
      sortValue: e => e.message,
      searchValue: e => `${e.kind} ${e.message}`,
      render: e => e.message,
    },
    {
      key: 'count',
      header: t('system.errors.cols.count'),
      sortValue: e => e.count,
      render: e => e.count,
    },
    {
      key: 'act',
      header: null,
      sortable: false,
      searchValue: () => '',
      render: e =>
        e.resolvedAt ? (
          <span className="text-xs text-muted">
            {t('system.errors.solvedAt', { time: when(e.resolvedAt, i18n) })}
          </span>
        ) : canSolve ? (
          <Button size="sm" variant="outline" onClick={() => setSolving(e)}>
            {t('system.errors.solve')}
          </Button>
        ) : null,
    },
  ];
  return (
    <>
      <PageHeader title={t('system.errors.title')} description={t('system.errors.subtitle')} />
      <TableCard
        title={t('system.errors.table')}
        rows={state.data ?? []}
        columns={columns}
        state={state}
        empty={t('system.errors.empty')}
        initialSort={{ key: 'last', dir: 'desc' }}
      >
        <Select
          label={t('system.errors.show')}
          value={status}
          onChange={e => setStatus(e.target.value)}
          options={['OPEN', 'SOLVED', 'ALL'].map(value => ({
            value,
            label: t(`system.errors.status.${value}`),
          }))}
        />
      </TableCard>
      <ConfirmDialog
        open={Boolean(solving)}
        onOpenChange={open => (open ? undefined : setSolving(null))}
        title={t('system.errors.solveTitle')}
        description={solving?.message}
        confirmLabel={t('system.errors.solve')}
        onConfirm={async () => {
          try {
            await systemApi.resolve(solving.id);
            toast.success(t('system.errors.solved'));
            state.load();
          } catch (error) {
            toast.error(getErrorMessage(error));
          }
          setSolving(null);
        }}
      />
    </>
  );
}

export function UpdatesPage() {
  const { t, i18n } = useTranslation();
  const { can } = usePermission();
  const machines = useLoad(machinesApi.list);
  const [updating, setUpdating] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const updateAll = async () => {
    setBusy(true);
    try {
      const r = await machinesApi.updateAll(reason.trim());
      toast.success(t('system.updates.queued', { count: r.queued }));
      setUpdating(false);
      setReason('');
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };
  const settings = useLoad(systemApi.settings);
  const versions = [...new Set((machines.data ?? []).map(m => m.version).filter(Boolean))];
  const columns = [
    {
      key: 'site',
      header: t('system.cols.site'),
      sortValue: m => m.siteName,
      searchValue: m => m.siteName,
      render: m => m.siteName ?? '—',
    },
    {
      key: 'name',
      header: t('system.updates.cols.machine'),
      sortValue: m => m.name,
      searchValue: m => `${m.name} ${(m.gates ?? []).join(' ')}`,
      render: m => m.name,
    },
    {
      key: 'version',
      header: t('system.updates.cols.version'),
      sortValue: m => m.version ?? '',
      searchValue: m => m.version ?? '',
      render: m => m.version ?? '—',
    },
    {
      key: 'status',
      header: t('system.updates.cols.status'),
      sortValue: m => m.status,
      searchValue: m => t(`system.updates.status.${m.status}`),
      render: m => (
        <Badge tone={m.status === 'ONLINE' ? 'success' : 'danger'}>
          {t(`system.updates.status.${m.status}`)}
        </Badge>
      ),
    },
    {
      key: 'seen',
      header: t('system.updates.cols.seen'),
      sortValue: m => m.lastSeenAt ?? '',
      render: m => when(m.lastSeenAt, i18n),
    },
  ];
  return (
    <>
      <PageHeader title={t('system.updates.title')} description={t('system.updates.subtitle')} />
      <div className="space-y-4">
        <Card className="flex flex-wrap gap-6 p-5">
          <div>
            <p className="text-xs text-muted">{t('system.updates.api')}</p>
            <p className="text-xl font-bold text-ink">{settings.data?.apiVersion ?? '—'}</p>
          </div>
          <div>
            <p className="text-xs text-muted">{t('system.updates.gateVersions')}</p>
            <p className="text-xl font-bold text-ink">
              {versions.length ? versions.join(' · ') : '—'}
            </p>
          </div>
        </Card>
        <TableCard
          title={t('system.updates.table')}
          rows={machines.data ?? []}
          columns={columns}
          state={machines}
          empty={t('system.updates.empty')}
          initialSort={{ key: 'version', dir: 'asc' }}
        >
          {can(PERMISSIONS.DEVICES_CONTROL) ? (
            <Button onClick={() => setUpdating(true)}>{t('system.updates.updateAll')}</Button>
          ) : null}
        </TableCard>
        <Alert tone="info">{t('system.updates.howTo')}</Alert>
      </div>
      <ConfirmDialog
        open={updating}
        onOpenChange={next => (next ? undefined : setUpdating(false))}
        title={t('system.updates.updateAllTitle')}
        description={t('system.updates.updateAllBody')}
        confirmLabel={t('system.updates.updateAll')}
        tone="primary"
        loading={busy}
        confirmDisabled={reason.trim().length < 3}
        onConfirm={updateAll}
      >
        <Input
          label={t('machines.remote.reason')}
          required
          maxLength={255}
          value={reason}
          onChange={event => setReason(event.target.value)}
        />
      </ConfirmDialog>
    </>
  );
}

const SETTING_KEYS = [
  'apiVersion',
  'environment',
  'baseDomain',
  'adminSubdomain',
  'compoundTimeZone',
  'deviceOfflineMinutes',
  'storageDriver',
  'cloudinaryReady',
  'uploadMaxMb',
  'mailReady',
  'anprKeyRequired',
];

const NUMBER_SETTINGS = { deviceOfflineMinutes: [1, 1440], uploadMaxMb: [1, 50] };

function EditableSettings({ data, onSaved }) {
  const { t } = useTranslation();
  const { can } = usePermission();
  const canEdit = can(PERMISSIONS.SITES_MANAGE);
  const [values, setValues] = useState(() =>
    Object.fromEntries(data.editable.map(key => [key, String(data[key] ?? '')])),
  );
  const [busy, setBusy] = useState(false);
  const save = async event => {
    event.preventDefault();
    const body = {};
    data.editable.forEach(key => {
      const value = NUMBER_SETTINGS[key] ? Number(values[key]) : values[key].trim();
      if (value !== data[key]) body[key] = value;
    });
    if (!Object.keys(body).length) return toast(t('system.settings.noChanges'));
    setBusy(true);
    try {
      await systemApi.updateSettings(body);
      toast.success(t('system.settings.saved'));
      onSaved();
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card className="p-5">
      <h2 className="mb-3 text-lg font-bold text-ink">{t('system.settings.editTitle')}</h2>
      <form noValidate onSubmit={save} className="grid gap-4 sm:grid-cols-3 sm:items-end">
        {data.editable.map(key => (
          <Input
            key={key}
            label={t(`system.settings.keys.${key}`)}
            type={NUMBER_SETTINGS[key] ? 'number' : 'text'}
            min={NUMBER_SETTINGS[key]?.[0]}
            max={NUMBER_SETTINGS[key]?.[1]}
            dir="ltr"
            required
            disabled={!canEdit}
            value={values[key]}
            onChange={e => setValues(v => ({ ...v, [key]: e.target.value }))}
          />
        ))}
        {canEdit ? (
          <div className="sm:col-span-3">
            <Button type="submit" loading={busy}>
              {t('common.save')}
            </Button>
          </div>
        ) : null}
      </form>
    </Card>
  );
}

export function SettingsPage() {
  const { t } = useTranslation();
  const state = useLoad(systemApi.settings);
  const show = v =>
    typeof v === 'boolean'
      ? t(v ? 'system.settings.yes' : 'system.settings.no')
      : (v ?? t('system.settings.notSet'));
  const rows = state.data
    ? SETTING_KEYS.map(key => ({ id: key, key, value: show(state.data[key]) }))
    : [];
  const columns = [
    {
      key: 'name',
      header: t('system.settings.cols.name'),
      sortValue: r => t(`system.settings.keys.${r.key}`),
      searchValue: r => t(`system.settings.keys.${r.key}`),
      render: r => t(`system.settings.keys.${r.key}`),
    },
    {
      key: 'value',
      header: t('system.settings.cols.value'),
      sortValue: r => String(r.value),
      searchValue: r => String(r.value),
      render: r => <span dir="auto">{String(r.value)}</span>,
    },
  ];
  return (
    <>
      <PageHeader title={t('system.settings.title')} description={t('system.settings.subtitle')} />
      <div className="space-y-4">
        {state.data?.editable ? (
          <EditableSettings
            key={JSON.stringify(state.data)}
            data={state.data}
            onSaved={state.load}
          />
        ) : null}
        <TableCard
          title={t('system.settings.table')}
          rows={rows}
          columns={columns}
          state={state}
          empty="—"
        />
        <Alert tone="info">{t('system.settings.howTo')}</Alert>
      </div>
    </>
  );
}
