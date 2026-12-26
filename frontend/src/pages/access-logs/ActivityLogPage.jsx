import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { accessLogsApi } from '@/api/accessLogs.api';
import { gatesApi } from '@/api/gates.api';
import { DateTime } from '@/components/common/DateTime';
import { PageHeader } from '@/components/common/PageHeader';
import { StatCard, StatRow } from '@/components/common/StatCard';
import { PlateBadge } from '@/components/common/PlateBadge';
import { RawPlate } from '@/components/common/RawPlate';
import {
  Badge,
  Button,
  Card,
  Checkbox,
  DataTable,
  Drawer,
  Input,
  Select,
  Switch,
} from '@/components/ui';
import { PERMISSIONS } from '@/constants/permissions';
import { usePermission } from '@/hooks/usePermission';
import { usePolling } from '@/hooks/usePolling';
import { AddCar } from '@/pages/cars/CarsPage';
import { getErrorMessage } from '@/utils/apiError';
import { splitPlateText } from '@/utils/plate';

const LIMIT = 500;
const DAY = 86400000;
const startOfToday = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
};

export const resultOf = log => (log.action === 'DENIED' ? 'DENIED' : 'ALLOWED');

export const rangeFor = (time, custom) => {
  if (time === 'TODAY') return { from: startOfToday().toISOString() };
  if (time === 'WEEK') return { from: new Date(startOfToday().getTime() - 6 * DAY).toISOString() };
  return {
    from: custom.from ? new Date(`${custom.from}T00:00:00`).toISOString() : undefined,
    to: custom.to ? new Date(`${custom.to}T23:59:59`).toISOString() : undefined,
  };
};

const EMPTY_FILTERS = {
  gate: '',
  direction: '',
  type: '',
  result: '',
  time: 'TODAY',
  custom: { from: '', to: '' },
  unregisteredOnly: false,
};

export function applyFilters(logs, f) {
  return logs.filter(
    l =>
      (!f.gate || l.gateName === f.gate) &&
      (!f.direction || l.direction === f.direction) &&
      (!f.type || l.personType === f.type) &&
      (!f.result || resultOf(l) === f.result) &&
      (!f.unregisteredOnly || l.personType === 'UNREGISTERED'),
  );
}

export function whoOf(log, t) {
  if (log.personType === 'UNREGISTERED') {
    return { name: t('activity.unknownCar'), sub: t('activity.notRegistered') };
  }
  if (log.personType === 'EMPLOYEE') {
    return {
      name: log.employeeName ?? t('common.none'),
      sub: [t('activity.types.EMPLOYEE'), log.employeeType].filter(Boolean).join(' · '),
    };
  }
  return {
    name: log.owner ?? t('common.none'),
    sub: [t(`activity.types.${log.personType}`), log.unit].filter(Boolean).join(' · '),
  };
}

export default function ActivityLogPage() {
  const { t } = useTranslation();
  const { can } = usePermission();
  const canAddCar = can(PERMISSIONS.VEHICLES_CREATE);
  const [state, setState] = useState({ loading: true, logs: [], error: null });
  const [gates, setGates] = useState([]);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [query, setQuery] = useState('');
  const [live, setLive] = useState(true);
  const [hidden, setHidden] = useState([]);
  const [adding, setAdding] = useState(null);

  const rangeKey = JSON.stringify(rangeFor(filters.time, filters.custom));
  const load = useCallback(
    async (silent = false) => {
      if (!silent) setState(s => ({ ...s, loading: true }));
      try {
        const result = await accessLogsApi.list({ ...JSON.parse(rangeKey), page: 1, limit: LIMIT });
        setState({ loading: false, logs: result.logs, error: null });
      } catch (error) {
        setState(s => ({ ...s, loading: false, error: getErrorMessage(error) }));
      }
    },
    [rangeKey],
  );
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    gatesApi
      .list()
      .then(r => setGates(r.gates ?? []))
      .catch(() => setGates([]));
  }, []);
  usePolling(() => load(true), { enabled: live });

  const set = patch => setFilters(f => ({ ...f, ...patch }));
  const rows = useMemo(() => applyFilters(state.logs, filters), [state.logs, filters]);
  const today = state.logs.filter(l => new Date(l.timestamp) >= startOfToday());
  const cards = [
    ['events', today.length],
    ['entered', today.filter(l => l.direction === 'GATE_IN' && resultOf(l) === 'ALLOWED').length],
    ['denied', today.filter(l => resultOf(l) === 'DENIED').length],
    ['unregistered', today.filter(l => l.personType === 'UNREGISTERED').length],
  ];

  const plateText = l =>
    l.plateLetters ? `${l.plateLetters} ${l.plateNumbers}` : (l.plateNumber ?? '');
  const columns = [
    {
      key: 'time',
      header: t('activity.columns.time'),
      sortValue: l => new Date(l.timestamp),
      searchValue: () => '',
      render: l => <DateTime value={l.timestamp} />,
    },
    {
      key: 'gate',
      header: t('activity.columns.gate'),
      sortValue: l => l.gateName ?? l.gate ?? '',
      render: l => l.gateName ?? l.gate ?? t('common.none'),
    },
    {
      key: 'direction',
      header: t('activity.columns.direction'),
      sortValue: l => l.direction,
      searchValue: l => t(`activity.direction.${l.direction}`),
      render: l => (
        <span className="whitespace-nowrap">
          {l.direction === 'GATE_IN' ? '↓ ' : '↑ '}
          {t(`activity.direction.${l.direction}`)}
        </span>
      ),
    },
    {
      key: 'plate',
      header: t('activity.columns.plate'),
      sortValue: plateText,
      searchValue: plateText,
      render: l =>
        l.plateLetters ? (
          <PlateBadge size="sm" plateLetters={l.plateLetters} plateNumbers={l.plateNumbers} />
        ) : l.plateNumber ? (
          <RawPlate value={l.plateNumber} />
        ) : (
          <span className="text-sm text-muted">{t('activity.noPlate')}</span>
        ),
    },
    {
      key: 'who',
      header: t('activity.columns.who'),
      sortValue: l => whoOf(l, t).name,
      searchValue: l => `${whoOf(l, t).name} ${whoOf(l, t).sub} ${l.reason ?? ''}`,
      render: l => {
        const who = whoOf(l, t);
        return (
          <div>
            <p className="font-semibold text-ink">{who.name}</p>
            <p className="text-xs text-muted">{who.sub}</p>
            {l.reason ? <p className="text-xs text-danger">{l.reason}</p> : null}
          </div>
        );
      },
    },
    {
      key: 'type',
      header: t('activity.columns.type'),
      sortValue: l => l.personType,
      searchValue: l => t(`activity.types.${l.personType}`),
      render: l => <Badge>{t(`activity.types.${l.personType}`)}</Badge>,
    },
    {
      key: 'how',
      header: t('activity.columns.how'),
      sortValue: l => l.method,
      searchValue: l => t(`activity.how.${l.method}`),
      render: l => t(`activity.how.${l.method}`),
    },
    {
      key: 'result',
      header: t('activity.columns.result'),
      sortValue: resultOf,
      searchValue: l => t(`activity.result.${resultOf(l)}`),
      render: l => (
        <Badge tone={resultOf(l) === 'DENIED' ? 'danger' : 'success'}>
          {t(`activity.result.${resultOf(l)}`)}
        </Badge>
      ),
    },
  ];
  const shown = columns.filter(c => !hidden.includes(c.key));
  const actionsCol = {
    key: 'act',
    header: null,
    sortable: false,
    searchValue: () => '',
    render: l => (
      <span className="flex justify-end gap-2">
        {canAddCar && l.personType === 'UNREGISTERED' && l.plateNumber ? (
          <Button size="sm" onClick={() => setAdding(l)}>
            <Plus aria-hidden="true" className="size-4" />
            {t('activity.addCar')}
          </Button>
        ) : null}
        <Link
          to={`/access-logs/${l.id}`}
          className="inline-flex h-8 items-center rounded-md border border-line px-3 text-sm font-semibold text-ink hover:bg-subtle"
        >
          {t('activity.photo')}
        </Link>
      </span>
    ),
  };

  const option = (value, label) => ({ value, label });
  const gateNames = [...new Set(gates.map(g => g.gateName).filter(Boolean))];
  const addPlate = adding ? splitPlateText(adding.plateNumber) : null;

  return (
    <>
      <PageHeader
        title={t('activity.title')}
        description={t('activity.subtitle')}
        actions={
          <Button variant="outline" disabled title={t('activity.pdfLater')}>
            {t('activity.downloadPdf')}
          </Button>
        }
      />
      <div className="space-y-5">
        <StatRow>
          {cards.map(([key, value]) => (
            <StatCard key={key} label={t(`activity.cards.${key}`)} value={value} />
          ))}
        </StatRow>

        <Card className="p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-ink">{t('activity.tableTitle')}</h2>
            <Switch checked={live} onCheckedChange={setLive} label={t('activity.live')} />
          </div>
          <div className="mb-3 grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <Select
              label={t('activity.filters.gate')}
              value={filters.gate}
              onChange={e => set({ gate: e.target.value })}
              options={[
                option('', t('activity.filters.allGates')),
                ...gateNames.map(n => option(n, n)),
              ]}
            />
            <Select
              label={t('activity.filters.direction')}
              value={filters.direction}
              onChange={e => set({ direction: e.target.value })}
              options={[
                option('', t('activity.filters.inAndOut')),
                option('GATE_IN', t('activity.direction.GATE_IN')),
                option('GATE_OUT', t('activity.direction.GATE_OUT')),
              ]}
            />
            <Select
              label={t('activity.filters.type')}
              value={filters.type}
              onChange={e => set({ type: e.target.value })}
              options={[
                option('', t('activity.filters.allTypes')),
                ...['OWNER', 'TENANT', 'EMPLOYEE', 'VISITOR', 'APP_ID', 'UNREGISTERED'].map(v =>
                  option(v, t(`activity.types.${v}`)),
                ),
              ]}
            />
            <Select
              label={t('activity.filters.result')}
              value={filters.result}
              onChange={e => set({ result: e.target.value })}
              options={[
                option('', t('activity.filters.allResults')),
                option('ALLOWED', t('activity.result.ALLOWED')),
                option('DENIED', t('activity.result.DENIED')),
              ]}
            />
            <Select
              label={t('activity.filters.time')}
              value={filters.time}
              onChange={e => set({ time: e.target.value })}
              options={['TODAY', 'WEEK', 'CUSTOM'].map(v => option(v, t(`activity.time.${v}`)))}
            />
          </div>
          {filters.time === 'CUSTOM' ? (
            <div className="mb-3 grid gap-3 sm:grid-cols-2">
              {['from', 'to'].map(k => (
                <Input
                  key={k}
                  type="date"
                  label={t(`activity.time.${k}`)}
                  value={filters.custom[k]}
                  onChange={e => set({ custom: { ...filters.custom, [k]: e.target.value } })}
                />
              ))}
            </div>
          ) : null}
          <div className="mb-3 flex flex-wrap items-center gap-4">
            <Checkbox
              label={t('activity.filters.unregisteredOnly')}
              checked={filters.unregisteredOnly}
              onCheckedChange={v => set({ unregisteredOnly: v === true })}
            />
            <details className="relative">
              <summary className="cursor-pointer text-sm font-semibold text-ink">
                {t('activity.columnsToggle', { shown: shown.length, total: columns.length })}
              </summary>
              <div className="absolute z-10 mt-1 space-y-2 rounded-md border border-line bg-surface p-3 shadow">
                {columns.map(c => (
                  <Checkbox
                    key={c.key}
                    label={c.header}
                    checked={!hidden.includes(c.key)}
                    onCheckedChange={v =>
                      setHidden(h => (v === true ? h.filter(k => k !== c.key) : [...h, c.key]))
                    }
                  />
                ))}
              </div>
            </details>
            <Button size="sm" variant="outline" onClick={() => setFilters(EMPTY_FILTERS)}>
              {t('activity.clearFilters')}
            </Button>
          </div>
          <Input
            aria-label={t('activity.search')}
            placeholder={t('activity.search')}
            type="search"
            value={query}
            onChange={e => setQuery(e.target.value)}
            className="mb-3"
          />
          <p className="mb-2 text-sm text-muted">
            {t('activity.count', { shown: rows.length, total: state.logs.length })}
          </p>
          <DataTable
            columns={[...shown, actionsCol]}
            rows={rows}
            query={query}
            initialSort={{ key: 'time', dir: 'desc' }}
            loading={state.loading}
            error={state.error}
            onRetry={load}
            empty={t('activity.empty')}
          />
          <p className="mt-2 text-xs text-muted">{t('units.sortHint')}</p>
          <p className="text-xs text-muted">{t('activity.addCarHint')}</p>
        </Card>

        <Card className="p-5">
          <h2 className="mb-1 font-bold text-ink">{t('activity.qrTitle')}</h2>
          <p className="text-sm text-muted">{t('activity.qrBody')}</p>
        </Card>
      </div>

      <Drawer
        size="lg"
        open={Boolean(adding)}
        onOpenChange={open => (open ? undefined : setAdding(null))}
        title={t('cars.add')}
        description={t('cars.addHint')}
      >
        {adding ? (
          <AddCar
            initialPlate={{ plateLetters: addPlate.letters, plateNumbers: addPlate.numbers }}
            onCancel={() => setAdding(null)}
            onSaved={() => {
              setAdding(null);
              load();
            }}
          />
        ) : null}
      </Drawer>
    </>
  );
}
