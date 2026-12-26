import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Car,
  CheckCircle2,
  History,
  Plus,
  ShieldAlert,
  UserPlus,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { dashboardApi } from '@/api/dashboard.api';
import { tenanciesApi } from '@/api/tenancies.api';
import { vehiclesApi } from '@/api/vehicles.api';
import { PlateBadge } from '@/components/common/PlateBadge';
import { StatCard, StatRow } from '@/components/common/StatCard';
import { Badge, Button, Card, Drawer, ErrorState, Skeleton } from '@/components/ui';
import { PERMISSIONS as P } from '@/constants/permissions';
import { ROUTES } from '@/constants/routes';
import { useAuth } from '@/hooks/useAuth';
import { usePermission } from '@/hooks/usePermission';
import { usePolling } from '@/hooks/usePolling';
import { AddCar } from '@/pages/cars/CarsPage';
import { LightsCard } from './LightsCard';
import { resultOf, whoOf } from '@/pages/access-logs/ActivityLogPage';
import { Bars } from '@/pages/reports/ReportsPage';
import { getErrorMessage } from '@/utils/apiError';
import { cn } from '@/utils/cn';
import { splitPlateText } from '@/utils/plate';

const WAIT_KINDS = [
  { kind: 'CAR', link: ROUTES.VEHICLES },
  { kind: 'TENANT', link: ROUTES.TENANTS },
  { kind: 'FAMILY', link: ROUTES.UNITS },
  { kind: 'REQUEST', link: ROUTES.VEHICLES },
  { kind: 'SIGNUP', link: ROUTES.OWNERS },
];
const HOUR_ORDER = [...Array(24).keys()].map(i => (i + 6) % 24);
const LINK = 'text-sm font-semibold text-primary-ink hover:underline';

export const greetingKey = (hour = new Date().getHours()) =>
  hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';

const time = (value, i18n) =>
  value
    ? new Date(value).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' })
    : '—';


function Waiting({ waiting, onDone }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(null);
  const act = async (item, ok) => {
    setBusy(item.id);
    try {
      if (item.kind === 'CAR') await vehiclesApi.setStatus(item.id, ok ? 'APPROVED' : 'REJECTED');
      else if (ok) await tenanciesApi.confirm(item.id);
      else await tenanciesApi.reject(item.id, t('dashboard2.rejectReason'));
      toast.success(t(ok ? 'dashboard2.approved' : 'dashboard2.rejected', { name: item.who }));
      onDone();
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
    setBusy(null);
  };
  if (!waiting.total) {
    return (
      <div className="flex items-center gap-3 rounded-lg bg-subtle p-4">
        <CheckCircle2 aria-hidden="true" className="size-5 text-success" />
        <div>
          <p className="font-semibold text-ink">{t('dashboard2.caughtUp')}</p>
          <p className="text-sm text-muted">{t('dashboard2.caughtUpHint')}</p>
        </div>
      </div>
    );
  }
  const itemsOf = kind => waiting.items.filter(item => item.kind === kind);
  const byKind = waiting.byKind ?? { CAR: itemsOf('CAR').length, TENANT: itemsOf('TENANT').length };
  const describe = item =>
    item.kind === 'CAR'
      ? [
          item.brand,
          item.color && t(`cars.colours.${item.color}`, { defaultValue: item.color }),
          item.plate,
        ]
          .filter(Boolean)
          .join(' · ')
      : item.unitCode;
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {WAIT_KINDS.filter(({ kind }) => byKind[kind]).map(({ kind, link }) => {
        const items = itemsOf(kind);
        const more = (byKind[kind] ?? 0) - items.length;
        return (
          <section key={kind} className="rounded-lg border border-line p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 font-bold text-ink">
                {t(`dashboard2.waitKinds.${kind}`)}
                <Badge tone="warning">{byKind[kind]}</Badge>
              </h3>
              <Link to={link} className={LINK}>
                {t('dashboard2.openAll')}
              </Link>
            </div>
            {items.length ? (
              <ul className="space-y-2">
                {items.map(item => (
                  <li
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-subtle p-2"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-ink">{item.who ?? '—'}</p>
                      <p className="text-xs text-muted">{describe(item) || '—'}</p>
                    </div>
                    <div className="flex gap-2">
                      <Button size="sm" loading={busy === item.id} onClick={() => act(item, true)}>
                        {t('dashboard2.approve')}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy === item.id}
                        onClick={() => act(item, false)}
                      >
                        {t('dashboard2.reject')}
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">{t(`dashboard2.waitHints.${kind}`)}</p>
            )}
            {items.length && more > 0 ? (
              <p className="mt-2 text-sm text-muted">{t('dashboard2.more', { n: more })}</p>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}

export default function CompoundDashboard() {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const { can } = usePermission();
  const [state, setState] = useState({ loading: true, data: null, error: null });
  const [adding, setAdding] = useState(null);

  const load = useCallback(async () => {
    try {
      setState({ loading: false, data: await dashboardApi.get(), error: null });
    } catch (error) {
      setState(s => ({ ...s, loading: false, error: getErrorMessage(error) }));
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  usePolling(load, { interval: 15000 });

  const d = state.data;
  const siteName = user?.site?.name ?? '';
  const header = (
    <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold text-ink">
          {t(`dashboard2.greeting.${greetingKey()}`, { name: user?.firstName ?? '' })}
        </h1>
        <p className="text-sm text-muted">{t('dashboard2.overview', { site: siteName })}</p>
      </div>
    </header>
  );

  if (!d) {
    return (
      <>
        {header}
        {state.error ? (
          <ErrorState message={state.error} onRetry={load} />
        ) : (
          <Skeleton className="h-80 w-full" />
        )}
      </>
    );
  }

  const { health, counts } = d;
  const problemText = p => t(`dashboard2.problems.${p.kind}`, { where: p.where ?? '' });
  const addPlate = adding ? splitPlateText(adding.plateNumber) : null;

  return (
    <>
      {header}
      <div className="space-y-4">
        {/* The green "all normal" state is hidden for now; remove this check to bring it back. */}
        {health.ok ? null : (
          <section
            aria-label={t('dashboard2.health')}
            className={cn(
              'flex flex-wrap items-center gap-4 rounded-lg border p-4',
              health.ok ? 'border-success/40 bg-success-soft' : 'border-danger/40 bg-danger-soft',
            )}
          >
            {health.ok ? (
              <CheckCircle2 aria-hidden="true" className="size-8 text-success" />
            ) : (
              <AlertTriangle aria-hidden="true" className="size-8 text-danger" />
            )}
            <div className="min-w-0 flex-1">
              <p
                className={cn('text-lg font-bold', health.ok ? 'text-success-fg' : 'text-danger-fg')}
              >
                {health.ok ? t('dashboard2.allNormal') : health.problems.map(problemText).join(' · ')}
              </p>
              <p className="text-sm text-muted">
                {t('dashboard2.gatesOnline', { online: health.gatesOnline, total: health.gates })}
                {health.ok ? ` · ${t('dashboard2.camerasOk')}` : ''} ·{' '}
                {t('dashboard2.lastCheck', { time: time(d.checkedAt, i18n) })}
              </p>
            </div>
            <Link to={can(P.SITES_VIEW) ? ROUTES.SYSTEM_HEALTH : ROUTES.GATES} className={LINK}>
              {t('dashboard2.details')}
            </Link>
          </section>
        )}

        <StatRow>
          <StatCard
            label={t('dashboard2.carsInside')}
            value={counts.carsInside}
            sub={t('dashboard2.carsInsideHint')}
            icon={Car}
          />
          <StatCard
            label={t('dashboard2.entriesToday')}
            value={counts.entriesToday}
            sub={t('dashboard2.last', { time: time(counts.lastEntryAt, i18n) })}
            icon={History}
          />
          <StatCard
            label={t('dashboard2.visitorsToday')}
            value={counts.visitorsToday}
            sub={
              counts.visitorsExpected == null
                ? null
                : t('dashboard2.expected', { n: counts.visitorsExpected })
            }
            icon={UserPlus}
            tone="bg-info-soft text-info-fg"
          />
          <StatCard
            label={t('dashboard2.deniedToday')}
            value={counts.deniedToday}
            sub={t(`dashboard2.level.${counts.deniedLevel}`)}
            icon={ShieldAlert}
            tone={
              counts.deniedLevel === 'HIGH'
                ? 'bg-danger-soft text-danger-fg'
                : 'bg-subtle text-muted'
            }
          />
        </StatRow>

        <Bars
          title={t('dashboard2.rhythm')}
          values={HOUR_ORDER.map(h => d.rhythm[h])}
          labels={HOUR_ORDER.map(String)}
          tone="bg-primary"
        />

        {can(P.LIGHTS_VIEW) ? <LightsCard /> : null}

        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-lg font-bold text-ink">{t('dashboard2.gates')}</h2>
            <Link to={ROUTES.GATES} className={LINK}>
              {t('dashboard2.openGates')}
            </Link>
          </div>
          {d.gates.length === 0 ? (
            <p className="text-sm text-muted">{t('dashboard2.noGates')}</p>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {d.gates.map(g => (
                <li key={g.id} className="flex items-start gap-2 rounded-lg border border-line p-3">
                  <span
                    aria-hidden="true"
                    className={cn(
                      'mt-1.5 size-2 shrink-0 rounded-full',
                      g.status === 'ONLINE'
                        ? 'bg-success'
                        : g.status === 'OFFLINE'
                          ? 'bg-danger'
                          : 'bg-muted',
                    )}
                  />
                  <div className="min-w-0">
                    <p className="font-semibold text-ink">
                      {g.gateName} · {g.gateCode}
                    </p>
                    <p className="text-xs text-muted">
                      {t(`dashboard2.gateStatus.${g.status}`)} ·{' '}
                      {t('dashboard2.lastRead', { time: time(g.lastReadAt, i18n) })}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-5">
          <h2 className="mb-3 flex items-center gap-2 text-lg font-bold text-ink">
            {t('dashboard2.awaiting')}
            {d.waiting.total ? <Badge tone="warning">{d.waiting.total}</Badge> : null}
          </h2>
          <Waiting waiting={d.waiting} onDone={load} />
        </Card>

        <Card className="p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-lg font-bold text-ink">
              {t('dashboard2.siteActivity')}
              <Badge tone="success" dot>
                {t('dashboard2.liveBadge')}
              </Badge>
            </h2>
            <Link to={ROUTES.ACCESS_LOGS} className={LINK}>
              {t('dashboard2.openLog')}
            </Link>
          </div>
          {d.live.length === 0 ? (
            <p className="text-sm text-muted">{t('dashboard2.noEvents')}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-line text-xs text-muted">
                    {['time', 'gate', 'inOut', 'plate', 'who', 'result'].map(k => (
                      <th key={k} className="py-2 text-start font-semibold">
                        {t(`dashboard2.cols.${k}`)}
                      </th>
                    ))}
                    <th className="py-2" />
                  </tr>
                </thead>
                <tbody>
                  {d.live.map(l => {
                    const who = whoOf(l, t);
                    const out = l.direction === 'GATE_OUT';
                    const Arrow = out ? ArrowUp : ArrowDown;
                    return (
                      <tr key={l.id} className="border-b border-line">
                        <td className="py-3">{time(l.timestamp, i18n)}</td>
                        <td className="py-3">
                          {[l.gateName, l.gate].filter(Boolean).join(' · ') || '—'}
                        </td>
                        <td className="py-3 font-semibold text-primary-ink">
                          <Arrow aria-hidden="true" className="inline size-4" />{' '}
                          {t(out ? 'dashboard2.out' : 'dashboard2.in')}
                        </td>
                        <td className="py-3">
                          {l.plateLetters ? (
                            <PlateBadge
                              size="sm"
                              plateLetters={l.plateLetters}
                              plateNumbers={l.plateNumbers}
                            />
                          ) : (
                            <span dir="auto">{l.plateNumber || t('dashboard2.noPlate')}</span>
                          )}
                        </td>
                        <td className="py-3">
                          <p className="font-semibold text-ink">{who.name}</p>
                          <p className="text-xs text-muted">{who.sub}</p>
                        </td>
                        <td className="py-3">
                          <Badge tone={resultOf(l) === 'DENIED' ? 'danger' : 'success'}>
                            {t(`dashboard2.results.${resultOf(l)}`)}
                          </Badge>
                        </td>
                        <td className="py-3 text-end">
                          {can(P.VEHICLES_CREATE) &&
                          l.personType === 'UNREGISTERED' &&
                          l.plateNumber ? (
                            <Button size="sm" onClick={() => setAdding(l)}>
                              <Plus aria-hidden="true" className="size-4" />
                              {t('dashboard2.registerCar')}
                            </Button>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      <Drawer
        size="lg"
        open={Boolean(adding)}
        onOpenChange={open => (open ? undefined : setAdding(null))}
        title={t('dashboard2.registerCar')}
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
