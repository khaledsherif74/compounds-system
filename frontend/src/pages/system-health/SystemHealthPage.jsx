import { useCallback, useEffect, useState } from 'react';
import { formatDistanceToNowStrict } from 'date-fns';
import { ar, enUS } from 'date-fns/locale';
import { Check, Clock, FileText, Info, Search, ShieldAlert, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { sitesApi } from '@/api/sites.api';
import { PageHeader } from '@/components/common/PageHeader';
import { Badge, Button, Card, DataTable, ErrorState, Input, Switch } from '@/components/ui';
import { ROUTES } from '@/constants/routes';
import { useRefreshEvent } from '@/hooks/useRefreshEvent';
import { selectCurrentSite } from '@/store/selectors';
import { getErrorMessage } from '@/utils/apiError';

const NONE = '—';
const num = (value, digits = 0) => (value == null ? NONE : Number(value).toFixed(digits));

function StatusCard({ title, state, line }) {
  const { t } = useTranslation();
  const tone = { ok: 'success', down: 'danger', none: 'neutral' }[state];
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-2">
        <h3 className="font-bold text-ink">{title}</h3>
        <Badge tone={tone}>{t(`health.state.${state}`)}</Badge>
      </div>
      <p className="mt-1 text-sm text-muted">{line}</p>
    </Card>
  );
}

function TableCard({ title, actions, searchable = false, ...table }) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  return (
    <Card className="p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-ink">{title}</h2>
        <div className="flex items-center gap-2">
          {searchable ? (
            <Input
              aria-label={t('health.searchIn', { name: title })}
              type="search"
              startIcon={Search}
              value={query}
              onChange={event => setQuery(event.target.value)}
              className="w-48"
            />
          ) : null}
          {actions}
        </div>
      </div>
      <DataTable query={query} {...table} />
    </Card>
  );
}

const EMAILED = ['offline', 'cameraStops'];

export default function SystemHealthPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const site = useSelector(selectCurrentSite);
  const [state, setState] = useState({ loading: true, data: null, error: null, ms: null });

  const load = useCallback(async () => {
    if (!site) return;
    setState(current => ({ ...current, loading: true }));
    const started = performance.now();
    try {
      const data = await sitesApi.health(site.id);
      setState({ loading: false, data, error: null, ms: Math.round(performance.now() - started) });
    } catch (error) {
      setState(current => ({ ...current, loading: false, error: getErrorMessage(error) }));
    }
  }, [site]);
  useEffect(() => {
    load();
  }, [load]);
  useRefreshEvent(load);

  const ago = value =>
    value
      ? t('sites.ago', {
          time: formatDistanceToNowStrict(new Date(value), {
            locale: i18n.language === 'ar' ? ar : enUS,
          }),
        })
      : NONE;
  const kind = k => t(`health.kinds.${k}`, { defaultValue: k });

  const header = (
    <PageHeader
      title={t('health.title')}
      description={t('health.subtitle')}
      actions={
        <Button variant="outline" onClick={() => navigate(ROUTES.AUDIT_LOGS)}>
          <FileText aria-hidden="true" className="size-4" />
          {t('health.openAudit')}
        </Button>
      }
    />
  );

  const { data } = state;
  if (!data) {
    return (
      <>
        {header}
        {state.error ? (
          <ErrorState
            message={state.error}
            onRetry={load}
            className="rounded-lg border border-line bg-surface"
          />
        ) : (
          <p className="text-sm text-muted">{t('common.loading')}…</p>
        )}
      </>
    );
  }

  const online = data.machines.filter(m => m.status === 'ONLINE').length;
  const streaming = data.cameras.filter(c => c.status === 'STREAMING').length;
  const noDevices = data.machines.length === 0;
  const uptimeDays = Math.floor(data.server.uptimeSeconds / 86400);

  return (
    <>
      {header}
      <div className="space-y-5">
        {noDevices ? (
          <div className="flex items-center gap-4 rounded-xl bg-subtle p-5">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-surface text-muted">
              <Info aria-hidden="true" className="size-6" />
            </span>
            <div>
              <p className="text-lg font-bold text-ink">{t('health.noDevicesTitle')}</p>
              <p className="text-sm text-muted">{t('health.noDevicesBody')}</p>
            </div>
          </div>
        ) : data.problems.length ? (
          <div className="flex items-center gap-4 rounded-xl bg-danger-soft p-5">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-danger-solid text-white">
              <X aria-hidden="true" className="size-6" />
            </span>
            <div>
              <p className="text-lg font-bold text-danger-fg">
                {t('health.problemsTitle', { count: data.problems.length })}
              </p>
              <p className="text-sm text-danger-fg">
                {data.problems
                  .map(p => [p.where, kind(p.kind)].filter(Boolean).join(' '))
                  .join(' · ')}
              </p>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-4 rounded-xl bg-primary-soft p-5">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary text-white">
              <Check aria-hidden="true" className="size-6" />
            </span>
            <p className="text-lg font-bold text-primary-ink">{t('health.allGood')}</p>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          <StatusCard
            title={t('health.cards.server')}
            state="ok"
            line={t('health.cards.serverLine', { ms: state.ms ?? NONE, days: uptimeDays })}
          />
          <StatusCard
            title={t('health.cards.database')}
            state="ok"
            line={t('health.cards.databaseLine', { time: ago(data.database.lastWriteAt) })}
          />
          <StatusCard
            title={t('health.cards.devices')}
            state={noDevices ? 'none' : online === data.machines.length ? 'ok' : 'down'}
            line={t('health.cards.devicesLine', { online, total: data.machines.length })}
          />
          <StatusCard
            title={t('health.cards.cameras')}
            state={
              data.cameras.length === 0 ? 'none' : streaming === data.cameras.length ? 'ok' : 'down'
            }
            line={t('health.cards.camerasLine', { online: streaming, total: data.cameras.length })}
          />
          <StatusCard
            title={t('health.cards.messages')}
            state="none"
            line={t('health.notConnected')}
          />
          <StatusCard
            title={t('health.cards.backup')}
            state={!data.backup ? 'none' : data.backup.ok ? 'ok' : 'down'}
            line={
              !data.backup
                ? t('health.backup.none')
                : data.backup.ok
                  ? t('health.backup.ok', {
                      time: ago(data.backup.at),
                      size: `${Math.max(1, Math.round((data.backup.sizeBytes ?? 0) / 1024))} KB`,
                    })
                  : t('health.backup.failed', {
                      time: ago(data.backup.at),
                      lastOk: data.backup.lastOkAt ? ago(data.backup.lastOkAt) : '—',
                    })
            }
          />
        </div>

        <TableCard
          title={t('health.devices.title')}
          searchable
          rows={data.machines}
          empty={t('health.devices.empty')}
          columns={[
            { key: 'name', header: t('health.devices.device'), render: m => <b>{m.name}</b> },
            {
              key: 'status',
              header: t('health.devices.status'),
              render: m => (
                <Badge tone={m.status === 'ONLINE' ? 'success' : 'danger'}>
                  {t(`health.machineStatus.${m.status}`)}
                </Badge>
              ),
            },
            {
              key: 'lastSeenAt',
              header: t('health.devices.lastHeartbeat'),
              sortValue: m => (m.lastSeenAt ? new Date(m.lastSeenAt) : null),
              searchValue: () => '',
              render: m => (
                <span className={m.status === 'OFFLINE' ? 'font-bold text-danger-fg' : undefined}>
                  {ago(m.lastSeenAt)}
                </span>
              ),
            },
            {
              key: 'cpuTemp',
              header: t('health.devices.cpu'),
              render: m => (m.cpuTemp == null ? NONE : `${num(m.cpuTemp)} °C`),
            },
            {
              key: 'ramPct',
              header: t('health.devices.ram'),
              render: m => (m.ramPct == null ? NONE : `${num(m.ramPct)}%`),
            },
            {
              key: 'diskFreePct',
              header: t('health.devices.disk'),
              render: m =>
                m.diskFreePct == null
                  ? NONE
                  : t('health.devices.free', { pct: num(m.diskFreePct) }),
            },
            {
              key: 'version',
              header: t('health.devices.version'),
              render: m => <span dir="ltr">{m.version ?? NONE}</span>,
            },
          ]}
        />

        <TableCard
          title={t('health.cameras.title')}
          searchable
          rows={data.cameras}
          empty={t('health.cameras.empty')}
          columns={[
            {
              key: 'name',
              header: t('health.cameras.camera'),
              sortValue: c => c.gateName ?? c.name,
              searchValue: c => `${c.name} ${c.gateName ?? ''}`,
              render: c => <b>{c.gateName ? `${c.gateName} · ${c.name}` : c.name}</b>,
            },
            {
              key: 'status',
              header: t('health.cameras.stream'),
              render: c => (
                <Badge tone={c.status === 'STREAMING' ? 'success' : 'danger'}>
                  {t(`health.cameraStatus.${c.status}`)}
                </Badge>
              ),
            },
            { key: 'fps', header: t('health.cameras.fps'), render: c => num(c.fps) },
            {
              key: 'lastPlateAt',
              header: t('health.cameras.lastPlate'),
              sortValue: c => (c.lastPlateAt ? new Date(c.lastPlateAt) : null),
              searchValue: () => '',
              render: c => ago(c.lastPlateAt),
            },
            {
              key: 'avgReadMs',
              header: t('health.cameras.avgRead'),
              render: c =>
                c.avgReadMs == null ? NONE : t('health.seconds', { s: num(c.avgReadMs / 1000, 2) }),
            },
            {
              key: 'lowConfidencePct',
              header: t('health.cameras.lowConfidence'),
              render: c => (c.lowConfidencePct == null ? NONE : `${num(c.lowConfidencePct, 1)}%`),
            },
          ]}
        />

        <div className="grid gap-5 lg:grid-cols-2">
          <Card className="p-5">
            <h2 className="mb-3 text-lg font-bold text-ink">{t('health.reading.title')}</h2>
            <dl className="grid grid-cols-2 gap-3">
              {[
                [
                  'avgRead',
                  data.reading.avgReadMs == null
                    ? NONE
                    : t('health.seconds', { s: num(data.reading.avgReadMs / 1000, 2) }),
                  Clock,
                ],
                ['platesRead', data.reading.platesToday, Search],
                [
                  'lowConfidence',
                  data.reading.lowConfidencePct == null
                    ? NONE
                    : `${num(data.reading.lowConfidencePct, 1)}%`,
                  ShieldAlert,
                ],
                ['readTwoWays', NONE, X],
              ].map(([key, value, Icon]) => (
                <div key={key} className="rounded-lg border border-line p-4">
                  <dt className="flex items-center justify-between text-sm font-semibold text-muted">
                    {t(`health.reading.${key}`)}
                    <Icon aria-hidden="true" className="size-4" />
                  </dt>
                  <dd className="mt-1 text-2xl font-extrabold text-ink">{value}</dd>
                </div>
              ))}
            </dl>
          </Card>

          <TableCard
            title={t('health.versions.title')}
            actions={
              <Button variant="outline" disabled title={t('health.needsRemote')}>
                {t('health.versions.updateAll')}
              </Button>
            }
            rows={[
              {
                id: 'gate',
                part: t('health.versions.gateApp'),
                version: data.versions.gateApp.join(', ') || null,
              },
              { id: 'web', part: t('health.versions.web'), version: data.versions.api },
              { id: 'owner', part: t('health.versions.ownerApp'), version: null },
            ]}
            columns={[
              { key: 'part', header: t('health.versions.part') },
              {
                key: 'version',
                header: t('health.versions.version'),
                render: r => <span dir="ltr">{r.version ?? NONE}</span>,
              },
            ]}
          />
        </div>

        <TableCard
          title={t('health.errors.title')}
          searchable
          rows={data.errors}
          empty={t('health.errors.empty')}
          columns={[
            {
              key: 'kind',
              header: t('health.errors.error'),
              searchValue: e => `${kind(e.kind)} ${e.message}`,
              render: e => (
                <span>
                  <Badge tone={e.level === 'CRITICAL' ? 'danger' : 'warning'}>{kind(e.kind)}</Badge>
                  <span className="ms-2 text-sm text-muted">{e.message}</span>
                </span>
              ),
            },
            {
              key: 'where',
              header: t('health.errors.where'),
              sortValue: e => e.gateName ?? e.machineName,
              render: e => e.gateName ?? e.machineName ?? NONE,
            },
            { key: 'count', header: t('health.errors.times') },
            {
              key: 'lastSeenAt',
              header: t('health.errors.lastSeen'),
              sortValue: e => new Date(e.lastSeenAt),
              searchValue: () => '',
              render: e => ago(e.lastSeenAt),
            },
            {
              key: 'state',
              header: null,
              sortable: false,
              render: e =>
                e.resolvedAt ? <Badge tone="success">{t('health.errors.solved')}</Badge> : null,
            },
          ]}
        />

        <TableCard
          title={t('health.security.title')}
          rows={[
            {
              id: 'failed',
              what: t('health.security.failedLogins', { count: data.security.failedLogins24h }),
              tone: 'danger',
              who: NONE,
              when: null,
            },
            ...data.security.changes.map(c => ({
              id: c.id,
              what: t(`audit.actions.${c.action}`, { defaultValue: c.action }),
              tone: 'info',
              who: c.user ? `${c.user.firstName} ${c.user.lastName}` : NONE,
              when: c.createdAt,
            })),
          ]}
          columns={[
            {
              key: 'what',
              header: t('health.security.what'),
              render: r => <Badge tone={r.tone}>{r.what}</Badge>,
            },
            { key: 'who', header: t('health.security.who') },
            {
              key: 'when',
              header: t('health.security.when'),
              sortValue: r => (r.when ? new Date(r.when) : null),
              render: r => ago(r.when),
            },
          ]}
        />

        <div className="grid gap-5 lg:grid-cols-2">
          <Card className="p-5">
            <h2 className="mb-1 text-lg font-bold text-ink">{t('health.remote.title')}</h2>
            <p className="mb-3 text-sm text-muted">{t('health.needsRemote')}</p>
            <div className="flex flex-wrap gap-2">
              {['restart', 'reboot', 'remoteAccess', 'testRelay', 'backup'].map(key => (
                <Button key={key} variant="outline" disabled>
                  {t(`health.remote.${key}`)}
                </Button>
              ))}
            </div>
          </Card>
          <Card className="p-5">
            <h2 className="mb-1 text-lg font-bold text-ink">{t('health.alerts.title')}</h2>
            <p className="mb-3 text-sm text-muted">{t('health.alerts.byEmail')}</p>
            <ul className="divide-y divide-line">
              {['offline', 'cameraStops', 'openFails', 'backupFailed'].map(key => (
                <li
                  key={key}
                  className="flex items-center justify-between py-2.5 text-sm font-semibold text-ink"
                >
                  {t(`health.alerts.${key}`, { n: data.offlineMinutes })}
                  <Switch
                    checked={EMAILED.includes(key)}
                    disabled
                    aria-label={t(`health.alerts.${key}`, { n: data.offlineMinutes })}
                  />
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}
