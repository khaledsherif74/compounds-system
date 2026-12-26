import { useCallback, useEffect, useMemo, useState } from 'react';
import { FileDown } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useSelector } from 'react-redux';
import { auditLogsApi } from '@/api/auditLogs.api';
import { Alert, Badge, Button, Card, DataTable, Input, Select } from '@/components/ui';
import { PersonCell } from '@/pages/units/UnitsPage';
import { selectIsAdminArea } from '@/store/selectors';
import { getErrorMessage } from '@/utils/apiError';

const LIMIT = 500;
const DAY = 86400000;

const AREA_OF_ENTITY = {
  Gate: 'GATE',
  Machine: 'GATE',
  Camera: 'GATE',
  Vehicle: 'CAR',
  Tenancy: 'TENANT',
  User: 'USER',
  SiteRoleRights: 'ROLE',
  SiteCustomRole: 'ROLE',
  BannedPlate: 'GATE',
  AccessLog: 'GATE',
  Unit: 'UNIT',
  VisitorPass: 'VISITOR',
  Settings: 'SETTINGS',
  ImportBatch: 'IMPORT',
};
export const AREAS = [
  'GATE',
  'CAR',
  'TENANT',
  'OWNER',
  'USER',
  'ROLE',
  'IMPORT',
  'UNIT',
  'VISITOR',
  'SETTINGS',
  'SIGN_IN',
];
const AREA_TONE = {
  GATE: 'danger',
  CAR: 'success',
  TENANT: 'success',
  OWNER: 'danger',
  USER: 'warning',
  ROLE: 'warning',
  IMPORT: 'info',
};
export const areaOf = log =>
  log.action === 'UNIT_LINK_OWNER'
    ? 'OWNER'
    : (AREA_OF_ENTITY[log.entity] ??
      (log.action.startsWith('LOGIN') || log.action === 'LOGOUT' ? 'SIGN_IN' : 'OTHER'));

const WHO = {
  MANAGEMENT: ['MANAGER', 'OFFICE'],
  SECURITY: ['SUPERVISOR', 'GUARD'],
};
export const isElhelb = log => Boolean(log.role?.startsWith('ELHELB'));
export const whoMatches = (log, who) =>
  who === 'ALL' || (who === 'ELHELB' ? isElhelb(log) : WHO[who].includes(log.role));

export const fromOf = log =>
  /mozilla/i.test(log.userAgent ?? '') ? 'WEB' : log.userAgent ? 'APP' : '—';

export const sinceFor = (time, now = Date.now()) => {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  if (time === 'TODAY') return start;
  return new Date(start.getTime() - (time === '30' ? 29 : 6) * DAY);
};

export default function AuditTrailPage() {
  const { t } = useTranslation();
  const allSites = useSelector(selectIsAdminArea);
  const [area, setArea] = useState('ALL');
  const [who, setWho] = useState('ALL');
  const [time, setTime] = useState('7');
  const [range, setRange] = useState({ from: '', to: '' });
  const [query, setQuery] = useState('');
  const [state, setState] = useState({ loading: true, logs: [], error: null });

  const params = useMemo(() => {
    if (time !== 'CUSTOM') return { from: sinceFor(time).toISOString() };
    return {
      from: range.from ? new Date(`${range.from}T00:00:00`).toISOString() : undefined,
      to: range.to ? new Date(`${range.to}T23:59:59`).toISOString() : undefined,
    };
  }, [time, range]);
  const load = useCallback(async () => {
    setState(s => ({ ...s, loading: true }));
    try {
      const r = await auditLogsApi.list({ ...params, page: 1, limit: LIMIT });
      setState({ loading: false, logs: r.logs, error: null, total: r.total });
    } catch (error) {
      setState(s => ({ ...s, loading: false, error: getErrorMessage(error) }));
    }
  }, [params]);
  useEffect(() => {
    load();
  }, [load]);

  const rows = state.logs.filter(l => (area === 'ALL' || areaOf(l) === area) && whoMatches(l, who));
  const nameOf = l =>
    l.user ? `${l.user.firstName} ${l.user.lastName}`.trim() : t('audit.system');
  const roleOf = l => (l.role ? t(`roles.${l.role}`, { defaultValue: l.role }) : '');
  const targetOf = l => {
    if (l.entity === 'SiteRoleRights') return roleOf({ role: l.entityId?.split(':')[1] });
    if (l.entity === 'Settings')
      return t(`rules.sections.${l.details?.list ?? l.details?.section}`, { defaultValue: '' });
    return l.target ?? '';
  };
  const what = l =>
    [t(`audit.actions.${l.action}`, { defaultValue: l.action }), targetOf(l)]
      .filter(Boolean)
      .join(' · ');
  const when = l => {
    const d = new Date(l.createdAt);
    const today = new Date();
    const hm = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
    if (d.toDateString() === today.toDateString()) return `${hm} · ${t('auditTrail.today')}`;
    if (d.toDateString() === new Date(today.getTime() - DAY).toDateString())
      return `${t('auditTrail.yesterday')} ${hm}`;
    return `${d.toLocaleDateString()} ${hm}`;
  };

  const columns = [
    {
      key: 'when',
      header: t('auditTrail.cols.when'),
      sortValue: l => l.createdAt,
      searchValue: when,
      render: when,
    },
    {
      key: 'by',
      header: t('auditTrail.cols.by'),
      sortValue: nameOf,
      searchValue: l => `${nameOf(l)} ${roleOf(l)}`,
      render: l =>
        l.user ? (
          <PersonCell person={l.user} sub={roleOf(l)} />
        ) : (
          <span className="text-muted">{nameOf(l)}</span>
        ),
    },
    {
      key: 'area',
      header: t('auditTrail.cols.area'),
      sortValue: l => t(`auditTrail.areas.${areaOf(l)}`),
      searchValue: l => t(`auditTrail.areas.${areaOf(l)}`),
      render: l => (
        <Badge tone={isElhelb(l) ? 'info' : (AREA_TONE[areaOf(l)] ?? 'neutral')}>
          {t(`auditTrail.areas.${areaOf(l)}`)}
        </Badge>
      ),
    },
    {
      key: 'what',
      header: t('auditTrail.cols.what'),
      sortValue: what,
      searchValue: what,
      render: what,
    },
    {
      key: 'reason',
      header: t('auditTrail.cols.reason'),
      sortValue: l => l.reason ?? '',
      searchValue: l => l.reason ?? '',
      render: l => <span className="text-muted">{l.reason || '—'}</span>,
    },
    {
      key: 'from',
      header: t('auditTrail.cols.from'),
      sortValue: fromOf,
      searchValue: l => t(`auditTrail.from.${fromOf(l)}`, { defaultValue: '—' }),
      render: l => t(`auditTrail.from.${fromOf(l)}`, { defaultValue: '—' }),
    },
  ];

  return (
    <>
      <header className="mb-4">
        <h1 className="text-2xl font-bold text-ink">{t('auditTrail.title')}</h1>
        <p className="text-sm text-muted">{t('auditTrail.subtitle')}</p>
      </header>
      <Alert tone="success" className="mb-4 font-semibold">
        {t('auditTrail.banner')}
      </Alert>
      <Card className="p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-ink">{t('auditTrail.who')}</h2>
          <Button variant="outline" className="print:hidden" onClick={() => window.print()}>
            <FileDown aria-hidden="true" className="size-4" />
            {t('auditTrail.pdf')}
          </Button>
        </div>
        <div className="grid gap-3 print:hidden sm:grid-cols-3">
          <Select
            label={t('auditTrail.filters.area')}
            value={area}
            onChange={e => setArea(e.target.value)}
            options={[
              { value: 'ALL', label: t('auditTrail.filters.allAreas') },
              ...AREAS.map(value => ({ value, label: t(`auditTrail.areas.${value}`) })),
            ]}
          />
          <Select
            label={t('auditTrail.filters.who')}
            value={who}
            onChange={e => setWho(e.target.value)}
            options={['ALL', 'MANAGEMENT', 'SECURITY', 'ELHELB'].map(value => ({
              value,
              label: t(`auditTrail.filters.whoOptions.${value}`),
            }))}
          />
          <Select
            label={t('auditTrail.filters.time')}
            value={time}
            onChange={e => setTime(e.target.value)}
            options={['7', 'TODAY', '30', 'CUSTOM'].map(value => ({
              value,
              label: t(`auditTrail.filters.timeOptions.${value}`),
            }))}
          />
        </div>
        {time === 'CUSTOM' ? (
          <div className="mt-3 grid gap-3 print:hidden sm:grid-cols-2">
            <Input
              type="date"
              label={t('auditTrail.filters.fromDate')}
              value={range.from}
              onChange={e => setRange(r => ({ ...r, from: e.target.value }))}
            />
            <Input
              type="date"
              label={t('auditTrail.filters.toDate')}
              value={range.to}
              onChange={e => setRange(r => ({ ...r, to: e.target.value }))}
            />
          </div>
        ) : null}
        <div className="my-3 flex items-center gap-3 print:hidden">
          <Input
            aria-label={t('auditTrail.search')}
            placeholder={t('auditTrail.search')}
            type="search"
            value={query}
            onChange={e => setQuery(e.target.value)}
            className="flex-1"
          />
          <span className="whitespace-nowrap text-sm text-muted">
            {t('auditTrail.count', { shown: rows.length, total: state.logs.length })}
          </span>
        </div>
        {state.total > LIMIT ? (
          <p className="mb-2 text-xs text-warning-fg">{t('auditTrail.tooMany', { n: LIMIT })}</p>
        ) : null}
        <DataTable
          columns={
            allSites
              ? [
                  columns[0],
                  {
                    key: 'site',
                    header: t('auditTrail.cols.site'),
                    sortValue: l => l.site?.name ?? '',
                    searchValue: l => l.site?.name ?? '',
                    render: l => l.site?.name ?? t('auditTrail.allSitesRow'),
                  },
                  ...columns.slice(1),
                ]
              : columns
          }
          rows={rows}
          query={query}
          loading={state.loading}
          error={state.error}
          onRetry={load}
          empty={t('audit.emptyTitle')}
          initialSort={{ key: 'when', dir: 'desc' }}
          rowClassName={l => (isElhelb(l) ? 'bg-[#F3EEFF] dark:bg-[#2A2140]' : undefined)}
        />
        <p className="mt-2 text-xs text-muted">{t('auditTrail.sortHint')}</p>
      </Card>
      <Alert tone="info" className="mt-4">
        {t('auditTrail.elhelbPurple')}
      </Alert>
    </>
  );
}
