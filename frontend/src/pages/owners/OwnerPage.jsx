import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { accessLogsApi } from '@/api/accessLogs.api';
import { tenanciesApi } from '@/api/tenancies.api';
import { usersApi } from '@/api/users.api';
import { DateTime } from '@/components/common/DateTime';
import { LimitsButton } from '@/components/common/LimitsButton';
import { PageHeader } from '@/components/common/PageHeader';
import { PlateBadge } from '@/components/common/PlateBadge';
import { Badge, Card, DataTable, ErrorState, Skeleton } from '@/components/ui';
import { PERMISSIONS as P, canManageUser } from '@/constants/permissions';
import { usePermission } from '@/hooks/usePermission';
import { resultOf, whoOf } from '@/pages/access-logs/ActivityLogPage';
import { ColourDot } from '@/pages/cars/CarFields';
import {
  AddCarButton,
  ManageCarButtons,
  PapersButton,
  ReviewCarButtons,
  carStatus,
} from '@/pages/cars/CarsPage';
import { UnitHousehold } from '@/pages/household/HouseholdParts';
import { STATUS_TONE } from '@/pages/requests/RequestParts';
import { GuestPasses } from '@/pages/units/UnitPage';
import { UserActions } from '@/pages/users/UserActions';
import { getErrorMessage } from '@/utils/apiError';

const NONE = '—';

function Section({ title, hint, action, children }) {
  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-ink">{title}</h2>
        {action}
      </div>
      {hint ? <p className="text-sm text-muted">{hint}</p> : null}
      <div className="mt-3">{children}</div>
    </Card>
  );
}

export default function OwnerPage() {
  const { t } = useTranslation();
  const { id } = useParams();
  const navigate = useNavigate();
  const { can, role } = usePermission();
  const canLogs = can(P.ACCESS_LOGS_VIEW);
  const [state, setState] = useState({ data: null, error: null });
  const [log, setLog] = useState({ loading: canLogs, rows: [], error: null });

  const load = useCallback(async () => {
    try {
      setState({ data: await tenanciesApi.owner(id), error: null });
    } catch (error) {
      setState({ data: null, error: getErrorMessage(error) });
    }
  }, [id]);
  const loadLog = useCallback(async () => {
    if (!canLogs) return;
    try {
      const { logs } = await accessLogsApi.list({ ownerId: id, limit: 100 });
      setLog({ loading: false, rows: logs, error: null });
    } catch (error) {
      setLog({ loading: false, rows: [], error: getErrorMessage(error) });
    }
  }, [id, canLogs]);
  useEffect(() => {
    load();
    loadLog();
  }, [load, loadLog]);

  if (state.error) return <ErrorState message={state.error} onRetry={load} />;
  if (!state.data) return <Skeleton className="h-80 w-full" />;

  const { owner, units, cars, payments, requests, guests } = state.data;
  const canEdit = can(P.USERS_MANAGE) && canManageUser(role, 'OWNER');
  const colour = c => c && t(`cars.colours.${c}`, { defaultValue: c });
  const unitCode = unitId => units.find(u => u.id === unitId)?.code ?? NONE;
  const requestText = r =>
    r.kind === 'MORE_PEOPLE'
      ? t('ownerPage.places')
      : r.kind === 'MORE_CARS'
        ? t('requests.kinds.MORE_CARS_n', { count: r.details?.count ?? 1 })
        : t(`requests.kinds.${r.kind}`);

  const facts = [
    [t('users.fields.phone'), <span key="p" dir="ltr">{owner.phone}</span>],
    [t('users.fields.email'), owner.email ?? NONE],
    [t('users.fields.username'), <span key="u" dir="ltr">{owner.username}</span>],
    [t('ownerPage.joined'), <DateTime key="j" value={owner.joinedAt} withTime={false} />],
    [t('ownerPage.carLimit'), owner.maxVehicles ?? NONE],
    [
      t('ownerPage.units'),
      units.length
        ? units.map(u => (
            <span key={u.id} className="block">
              <Link to={`/units/${u.id}`} className="font-semibold text-primary-ink hover:underline">
                <span dir="ltr">{u.code}</span>
              </Link>
              <span className="font-normal text-muted">
                {' · '}
                {u.tenant
                  ? `${t('units.tenant')}: ${u.tenant.firstName} ${u.tenant.lastName}`
                  : t('units.noTenant')}
              </span>
            </span>
          ))
        : t('owners.cards.noUnit'),
    ],
  ];

  const carColumns = [
    {
      key: 'plate',
      header: t('cars.columns.plate'),
      sortValue: v => `${v.plateLetters} ${v.plateNumbers}`,
      render: v => <PlateBadge size="sm" plateLetters={v.plateLetters} plateNumbers={v.plateNumbers} />,
    },
    { key: 'brand', header: t('cars.fields.brand') },
    {
      key: 'color',
      header: t('cars.fields.colour'),
      render: v =>
        v.color ? (
          <span className="flex items-center gap-2">
            <ColourDot value={v.color} />
            {colour(v.color)}
          </span>
        ) : (
          NONE
        ),
    },
    {
      key: 'status',
      header: t('cars.columns.status'),
      sortValue: v => carStatus(v).key,
      render: v => <Badge tone={carStatus(v).tone}>{t(`cars.status.${carStatus(v).key}`)}</Badge>,
    },
    {
      key: 'act',
      header: null,
      sortable: false,
      render: v => (
        <span className="flex flex-wrap justify-end gap-2">
          <PapersButton vehicle={v} />
          {v.status === 'PENDING' ? <ReviewCarButtons vehicle={v} onDone={load} /> : null}
          <ManageCarButtons vehicle={v} onDone={load} />
        </span>
      ),
    },
  ];

  const logColumns = [
    {
      key: 'timestamp',
      header: t('activity.columns.time'),
      sortValue: l => new Date(l.timestamp),
      render: l => <DateTime value={l.timestamp} />,
    },
    { key: 'gate', header: t('activity.columns.gate'), render: l => l.gateName ?? l.gate ?? NONE },
    {
      key: 'direction',
      header: t('activity.columns.direction'),
      render: l => t(`activity.direction.${l.direction}`),
    },
    {
      key: 'plateNumber',
      header: t('activity.columns.plate'),
      render: l =>
        l.plateLetters ? (
          <PlateBadge size="sm" plateLetters={l.plateLetters} plateNumbers={l.plateNumbers} />
        ) : (
          (l.plateNumber ?? NONE)
        ),
    },
    {
      key: 'who',
      header: t('activity.columns.who'),
      sortValue: l => whoOf(l, t).name,
      render: l => whoOf(l, t).name,
    },
    {
      key: 'result',
      header: t('activity.columns.result'),
      sortValue: resultOf,
      render: l => (
        <Badge tone={resultOf(l) === 'DENIED' ? 'danger' : 'success'}>
          {t(`activity.result.${resultOf(l)}`)}
        </Badge>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title={`${owner.firstName} ${owner.lastName}`}
        description={t('ownerPage.subtitle')}
        actions={
          canEdit ? <UserActions user={{ ...owner, role: 'OWNER' }} onChanged={load} /> : null
        }
      />
      <div className="space-y-5">
        <Section
          title={t('ownerPage.info')}
          action={
            <Badge tone={owner.isActive ? 'success' : 'neutral'}>
              {t(owner.isActive ? 'team.status.active' : 'team.status.off')}
            </Badge>
          }
        >
          <dl className="grid gap-x-12 gap-y-2 text-sm sm:grid-cols-2">
            {facts.map(([label, value]) => (
              <div key={label} className="flex justify-between gap-4">
                <dt className="text-muted">{label}</dt>
                <dd className="text-end font-medium text-ink">{value}</dd>
              </div>
            ))}
          </dl>
        </Section>

        <Section
          title={t('ownerPage.cars', { count: cars.length, max: owner.maxVehicles })}
          action={
            <span className="flex flex-wrap items-center gap-2">
              {canEdit ? (
                <LimitsButton
                  fields={[{ key: 'maxVehicles', label: t('ownerPage.carLimit') }]}
                  values={{ maxVehicles: owner.maxVehicles }}
                  onSave={async body => {
                    await usersApi.update(owner.id, body);
                    await load();
                  }}
                />
              ) : null}
              <AddCarButton ownerId={owner.id} onSaved={load} />
            </span>
          }
        >
          <DataTable columns={carColumns} rows={cars} empty={t('cars.empty')} />
        </Section>

        {units.map(u => (
          <Section key={u.id} title={t('ownerPage.family', { code: u.code })}>
            <UnitHousehold unit={{ ...u, owner, cars }} canManage={can(P.UNITS_MANAGE)} />
          </Section>
        ))}

        {units.map(u => (
          <GuestPasses key={u.id} unit={u} canManage={can(P.UNITS_MANAGE)} onSaved={load} />
        ))}

        {canLogs ? (
          <Section title={t('ownerPage.log')} hint={t('ownerPage.logHint')}>
            <DataTable
              columns={logColumns}
              rows={log.rows}
              loading={log.loading}
              error={log.error}
              onRetry={loadLog}
              empty={t('ownerPage.noLog')}
              onRowClick={l => navigate(`/access-logs/${l.id}`)}
              pageSize={10}
            />
          </Section>
        ) : null}

        {guests ? (
          <Section title={t('ownerPage.guests')}>
            <DataTable
              columns={[
                { key: 'visitorName', header: t('ownerPage.guest') },
                { key: 'unitId', header: t('ownerPage.units'), render: g => unitCode(g.unitId) },
                { key: 'day', header: t('ownerPage.day') },
                { key: 'arrivedAt', header: t('ownerPage.arrived'), render: g => <DateTime value={g.arrivedAt} /> },
                { key: 'leftAt', header: t('ownerPage.left'), render: g => <DateTime value={g.leftAt} /> },
              ]}
              rows={guests}
              empty={t('ownerPage.noGuests')}
              pageSize={10}
            />
          </Section>
        ) : null}

        <div className="grid gap-5 lg:grid-cols-2">
          <Section title={t('ownerPage.payments')}>
            <DataTable
              columns={[
                { key: 'month', header: t('owners.maintenance.month') },
                { key: 'amount', header: t('owners.maintenance.amount') },
                { key: 'paidAt', header: t('ownerPage.paidOn'), render: p => <DateTime value={p.paidAt} withTime={false} /> },
              ]}
              rows={payments}
              empty={t('ownerPage.noPayments')}
              pageSize={10}
            />
          </Section>
          <Section title={t('ownerPage.requests')}>
            <DataTable
              columns={[
                { key: 'kind', header: t('requests.columns.what'), sortValue: requestText, render: requestText },
                { key: 'createdAt', header: t('cars.columns.sent'), render: r => <DateTime value={r.createdAt} withTime={false} /> },
                {
                  key: 'status',
                  header: t('cars.columns.status'),
                  render: r => <Badge tone={STATUS_TONE[r.status]}>{t(`requests.status.${r.status}`)}</Badge>,
                },
              ]}
              rows={requests}
              empty={t('requests.noneMine')}
              pageSize={10}
            />
          </Section>
        </div>
      </div>
    </>
  );
}
