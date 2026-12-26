import { useCallback, useEffect, useState } from 'react';
import { Bell, Clock, Home, Link2, Plus, UserRound, Wallet } from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { maintenanceApi } from '@/api/maintenance.api';
import { requestsApi } from '@/api/requests.api';
import { tenanciesApi } from '@/api/tenancies.api';
import { unitsApi } from '@/api/units.api';
import { PageHeader } from '@/components/common/PageHeader';
import { StatCard, StatRow } from '@/components/common/StatCard';
import { Badge, Button, Card, ConfirmDialog, DataTable, Input } from '@/components/ui';
import { PERMISSIONS, canManageUser } from '@/constants/permissions';
import { usePermission } from '@/hooks/usePermission';
import { getErrorMessage } from '@/utils/apiError';
import { PersonCell } from '@/pages/units/UnitsPage';
import { PhoneRequestsCard } from '@/pages/requests/RequestParts';
import { UserActions } from '@/pages/users/UserActions';
import { AddOwnerForm } from './AddOwnerForm';
import { OwnerInvites } from './OwnerInvites';

const NONE = '—';
// the row opens the owner's page, so the buttons inside it keep their own click
const keepClick = { onClick: event => event.stopPropagation() };
const thisMonth = () => new Date().toISOString().slice(0, 7);

export function EmptyUnitPicker({ units, value, onChange, label, hint, required }) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const chosen = units.find(u => u.id === value);
  const q = query.trim().toLowerCase();
  const matches = q ? units.filter(u => u.code.toLowerCase().includes(q)).slice(0, 8) : [];
  if (chosen) {
    return (
      <div>
        <p className="mb-1.5 text-sm font-medium text-ink">{label}</p>
        <span className="inline-flex items-center gap-2 rounded-full bg-primary-soft px-3 py-1 text-sm font-semibold text-primary-ink">
          <span dir="ltr">{chosen.code}</span>
          <button
            type="button"
            aria-label={t('team.removeSite', { name: chosen.code })}
            onClick={() => onChange('')}
          >
            ×
          </button>
        </span>
      </div>
    );
  }
  return (
    <div>
      <Input
        label={label}
        hint={hint}
        required={required}
        placeholder={t('owners.typeUnit')}
        dir="ltr"
        value={query}
        onChange={event => setQuery(event.target.value)}
      />
      {matches.length ? (
        <ul className="mt-1 rounded-md border border-line bg-surface shadow-sm">
          {matches.map(u => (
            <li key={u.id}>
              <button
                type="button"
                className="w-full px-3 py-2 text-start text-sm hover:bg-subtle"
                onClick={() => {
                  onChange(u.id);
                  setQuery('');
                }}
              >
                <span dir="ltr">{u.code}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export default function OwnersPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { can, role: myRole } = usePermission();
  const canManage = can(PERMISSIONS.UNITS_MANAGE);
  const canEditUsers = can(PERMISSIONS.USERS_MANAGE) && canManageUser(myRole, 'OWNER');
  const [state, setState] = useState({ loading: true, owners: [], counts: null, error: null });
  const [units, setUnits] = useState([]);
  const [query, setQuery] = useState('');
  const [month, setMonth] = useState(thisMonth);
  const [paid, setPaid] = useState(new Map());
  const [unpaidOnly, setUnpaidOnly] = useState(false);
  const [adding, setAdding] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [paying, setPaying] = useState(null);
  const [amount, setAmount] = useState('');
  const canPhones = can(PERMISSIONS.USERS_MANAGE) || can(PERMISSIONS.UNITS_MANAGE);
  const [phones, setPhones] = useState({ loading: canPhones, rows: [], error: null });
  const loadPhones = useCallback(async () => {
    if (!canPhones) return;
    try {
      const rows = await requestsApi.list();
      setPhones({
        loading: false,
        rows: rows.filter(r => r.kind === 'PHONE_CHANGE' || r.kind === 'MORE_PEOPLE'),
        error: null,
      });
    } catch (error) {
      setPhones({ loading: false, rows: [], error: getErrorMessage(error) });
    }
  }, [canPhones]);
  useEffect(() => {
    loadPhones();
  }, [loadPhones]);

  const load = useCallback(async () => {
    setState(current => ({ ...current, loading: true }));
    try {
      const [result, unitList] = await Promise.all([tenanciesApi.owners(), unitsApi.list()]);
      setState({ loading: false, owners: result.owners, counts: result.counts, error: null });
      setUnits(unitList.units);
    } catch (error) {
      setState(current => ({ ...current, loading: false, error: getErrorMessage(error) }));
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const loadPaid = useCallback(async () => {
    try {
      const result = await maintenanceApi.month(month);
      setPaid(new Map(result.payments.map(x => [x.ownerId, x])));
    } catch (error) {
      setPaid(new Map());
      toast.error(getErrorMessage(error));
    }
  }, [month]);
  useEffect(() => {
    loadPaid();
  }, [loadPaid]);

  const counts = state.counts ?? { owners: 0, multiUnit: 0, noUnit: 0, invitesNotOpened: null };

  const hasUnit = o => o.units.length > 0;
  const unpaid = state.owners.filter(o => hasUnit(o) && !paid.has(o.id));
  const pay = async () => {
    try {
      await maintenanceApi.pay({
        ownerId: paying.id,
        month,
        amount: amount === '' ? null : Number(amount),
      });
      toast.success(
        t('owners.maintenance.paidMsg', { name: `${paying.firstName} ${paying.lastName}` }),
      );
      setPaying(null);
      loadPaid();
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  };
  const undoPay = async o => {
    try {
      await maintenanceApi.undo(paid.get(o.id).id);
      toast.success(t('owners.maintenance.undoMsg'));
      loadPaid();
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  };

  const columns = [
    {
      key: 'name',
      header: t('owners.columns.owner'),
      sortValue: o => `${o.firstName} ${o.lastName}`,
      searchValue: o => `${o.firstName} ${o.lastName} ${o.email ?? ''}`,
      render: o => <PersonCell person={o} sub={o.email ?? NONE} />,
    },
    {
      key: 'phone',
      header: t('owners.columns.phone'),
      render: o => <span dir="ltr">{o.phone}</span>,
    },
    {
      key: 'units',
      header: t('owners.columns.units'),
      sortValue: o => o.units.map(u => u.code).join(', ') || null,
      searchValue: o => o.units.map(u => u.code).join(' '),
      render: o => <b dir="ltr">{o.units.map(u => u.code).join(', ') || NONE}</b>,
    },
    {
      key: 'tenant',
      header: t('owners.columns.tenant'),
      sortValue: o => o.tenants[0]?.tenant.firstName ?? null,
      searchValue: o => o.tenants.map(x => `${x.tenant.firstName} ${x.tenant.lastName}`).join(' '),
      render: o =>
        o.tenants.length
          ? o.tenants
              .map(x => `${x.tenant.firstName} ${x.tenant.lastName} · ${x.unitCode}`)
              .join(', ')
          : NONE,
    },
    {
      key: 'maintenance',
      header: t('owners.columns.maintenance', { month }),
      sortValue: o => (hasUnit(o) ? (paid.has(o.id) ? 1 : 0) : null),
      searchValue: o =>
        hasUnit(o)
          ? t(paid.has(o.id) ? 'owners.maintenance.paid' : 'owners.maintenance.unpaid')
          : '',
      render: o =>
        !hasUnit(o) ? (
          NONE
        ) : paid.has(o.id) ? (
          <span className="flex flex-wrap items-center gap-2" {...keepClick}>
            <Badge tone="success">
              {t('owners.maintenance.paid')}
              {paid.get(o.id).amount != null ? ` · ${paid.get(o.id).amount}` : ''}
            </Badge>
            {canManage ? (
              <Button size="sm" variant="ghost" onClick={() => undoPay(o)}>
                {t('owners.maintenance.undo')}
              </Button>
            ) : null}
          </span>
        ) : (
          <span className="flex flex-wrap items-center gap-2" {...keepClick}>
            <Badge tone="danger">{t('owners.maintenance.unpaid')}</Badge>
            {canManage ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setAmount('');
                  setPaying(o);
                }}
              >
                {t('owners.maintenance.markPaid')}
              </Button>
            ) : null}
          </span>
        ),
    },
    {
      key: 'isActive',
      header: t('owners.columns.status'),
      sortValue: o => (o.isActive ? 1 : 0),
      searchValue: o => t(o.isActive ? 'team.status.active' : 'team.status.off'),
      render: o => (
        <Badge tone={o.isActive ? 'success' : 'neutral'}>
          {t(o.isActive ? 'team.status.active' : 'team.status.off')}
        </Badge>
      ),
    },
    ...(canEditUsers
      ? [
          {
            key: 'act',
            header: null,
            sortable: false,
            searchValue: () => '',
            render: o => (
              <span className="flex justify-end gap-2" {...keepClick}>
                <UserActions user={{ ...o, role: 'OWNER' }} onChanged={load} />
              </span>
            ),
          },
        ]
      : []),
  ];

  return (
    <>
      <PageHeader title={t('owners.title')} description={t('owners.subtitle')} />
      <div className="space-y-5">
        {canEditUsers ? (
          <OwnerInvites
            units={units}
            open={inviting}
            onClose={() => setInviting(false)}
            onAccepted={load}
          />
        ) : null}
        {phones.rows.length || phones.error ? (
          <PhoneRequestsCard
            rows={phones.rows}
            loading={phones.loading}
            error={phones.error}
            onRetry={loadPhones}
            onDone={() => {
              loadPhones();
              load();
            }}
          />
        ) : null}
        <StatRow>
          <StatCard label={t('owners.cards.owners')} value={counts.owners} icon={UserRound} />
          <StatCard
            label={t('owners.cards.multiUnit')}
            value={counts.multiUnit}
            icon={Home}
            tone="bg-info-soft text-info-fg"
          />
          <StatCard
            label={t('owners.cards.noUnit')}
            value={counts.noUnit}
            icon={Clock}
            tone="bg-warning-soft text-warning-fg"
          />
          <StatCard
            label={t('owners.cards.invites')}
            value={counts.invitesNotOpened ?? NONE}
            icon={Bell}
            tone="bg-subtle text-muted"
          />
          <StatCard
            label={t('owners.cards.unpaid')}
            value={unpaid.length}
            icon={Wallet}
            tone="bg-danger-soft text-danger-fg"
            active={unpaidOnly}
            onClick={() => setUnpaidOnly(v => !v)}
            title={t('owners.cards.unpaidHint', { month })}
          />
        </StatRow>

        <Card className="p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-lg font-bold text-ink">
              {unpaidOnly ? t('owners.unpaidTitle', { month }) : t('owners.allOwners')}
              {unpaidOnly ? (
                <Button size="sm" variant="ghost" onClick={() => setUnpaidOnly(false)}>
                  {t('owners.showAll')}
                </Button>
              ) : null}
            </h2>
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <Input
                  aria-label={t('owners.maintenance.month')}
                  type="month"
                  dir="ltr"
                  value={month}
                  onChange={event => setMonth(event.target.value || thisMonth())}
                  className="w-44"
                />
              </div>
              {canEditUsers ? (
                <Button variant="outline" onClick={() => setInviting(true)}>
                  <Link2 aria-hidden="true" className="size-4" />
                  {t('signups.invite')}
                </Button>
              ) : null}
              {canManage ? (
                <Button onClick={() => setAdding(true)}>
                  <Plus aria-hidden="true" className="size-4" />
                  {t('owners.add')}
                </Button>
              ) : null}
            </div>
          </div>
          <Input
            aria-label={t('owners.search')}
            placeholder={t('owners.search')}
            type="search"
            value={query}
            onChange={event => setQuery(event.target.value)}
            className="mb-3"
          />
          <DataTable
            columns={columns}
            rows={unpaidOnly ? unpaid : state.owners}
            query={query}
            loading={state.loading}
            error={state.error}
            onRetry={load}
            empty={t('owners.empty')}
            onRowClick={o => navigate(`/owners/${o.id}`)}
            rowLabel={o => t('owners.open', { name: `${o.firstName} ${o.lastName}` })}
          />
          <p className="mt-2 text-xs text-muted">{t('units.sortHint')}</p>
        </Card>
      </div>

      {canManage ? (
        <AddOwnerForm
          open={adding}
          onClose={() => setAdding(false)}
          units={units}
          onSaved={() => {
            setAdding(false);
            load();
          }}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(paying)}
        onOpenChange={next => (next ? undefined : setPaying(null))}
        tone="primary"
        title={t('owners.maintenance.confirmTitle', {
          name: paying ? `${paying.firstName} ${paying.lastName}` : '',
          month,
        })}
        description={t('owners.maintenance.confirmBody')}
        confirmLabel={t('owners.maintenance.markPaid')}
        onConfirm={pay}
      >
        <Input
          label={t('owners.maintenance.amount')}
          hint={t('owners.new.optional')}
          type="number"
          inputMode="decimal"
          min={0}
          dir="ltr"
          value={amount}
          onChange={event => setAmount(event.target.value)}
        />
      </ConfirmDialog>
    </>
  );
}
