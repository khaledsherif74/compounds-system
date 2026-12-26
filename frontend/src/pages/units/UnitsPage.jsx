import { useCallback, useEffect, useState } from 'react';
import { Check, Clock, Home, Plus, Upload, Users } from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { unitsApi } from '@/api/units.api';
import { PageHeader } from '@/components/common/PageHeader';
import { StatCard, StatRow } from '@/components/common/StatCard';
import { Badge, Button, Card, ConfirmDialog, DataTable, Input, Modal } from '@/components/ui';
import { PERMISSIONS } from '@/constants/permissions';
import { ROUTES } from '@/constants/routes';
import { usePermission } from '@/hooks/usePermission';
import { getErrorMessage } from '@/utils/apiError';
import { UnitOwnerField, UnitTypeField, useSiteOwners } from './UnitFields';

const NONE = '—';
const initials = p => `${p.firstName?.[0] ?? ''}${p.lastName?.[0] ?? ''}`.toUpperCase();

export function PersonCell({ person, sub }) {
  const { t } = useTranslation();
  if (!person) {
    return (
      <span className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="flex size-9 items-center justify-center rounded-full bg-subtle text-muted"
        >
          –
        </span>
        <b>{t('units.noOwner')}</b>
      </span>
    );
  }
  return (
    <span className="flex items-center gap-3">
      <span
        aria-hidden="true"
        className="flex size-9 shrink-0 items-center justify-center rounded-full bg-warning-soft text-xs font-bold text-warning-fg"
      >
        {initials(person)}
      </span>
      <span>
        <b className="block">{`${person.firstName} ${person.lastName}`}</b>
        <span className="text-xs text-muted">{sub}</span>
      </span>
    </span>
  );
}

export default function UnitsPage() {
  const { t } = useTranslation();
  const { can } = usePermission();
  const canManage = can(PERMISSIONS.UNITS_MANAGE);
  const owners = useSiteOwners();
  const [state, setState] = useState({ loading: true, units: [], counts: null, error: null });
  const [query, setQuery] = useState('');
  const [form, setForm] = useState({ code: '', type: 'Apartment', ownerMembershipId: '' });
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [linking, setLinking] = useState(null);
  const [linkOwnerId, setLinkOwnerId] = useState('');

  const load = useCallback(async () => {
    setState(current => ({ ...current, loading: true }));
    try {
      const result = await unitsApi.list();
      setState({ loading: false, units: result.units, counts: result.counts, error: null });
    } catch (error) {
      setState(current => ({ ...current, loading: false, error: getErrorMessage(error) }));
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const add = async event => {
    event.preventDefault();
    if (!form.code.trim() || !form.type.trim()) {
      toast.error(t('units.messages.codeAndType'));
      return;
    }
    setBusy(true);
    try {
      await unitsApi.create({
        code: form.code.trim(),
        type: form.type.trim(),
        ...(form.ownerMembershipId ? { ownerMembershipId: form.ownerMembershipId } : {}),
      });
      toast.success(t('units.messages.created', { code: form.code.trim() }));
      setForm({ code: '', type: form.type, ownerMembershipId: '' });
      setAdding(false);
      load();
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const link = async () => {
    try {
      await unitsApi.linkOwner(linking.id, linkOwnerId);
      toast.success(t('units.messages.linked', { code: linking.code }));
      setLinking(null);
      load();
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  };

  const navigate = useNavigate();
  const canImport = can(PERMISSIONS.IMPORTS_MANAGE);
  const toImport = () => navigate(ROUTES.IMPORT);
  const counts = state.counts ?? { units: 0, linked: 0, empty: 0, withTenant: 0 };
  const columns = [
    { key: 'code', header: t('units.columns.code'), render: u => <b dir="ltr">{u.code}</b> },
    {
      key: 'type',
      header: t('units.columns.type'),
      render: u => (u.type ? t(`units.types.${u.type}`, { defaultValue: u.type }) : NONE),
    },
    {
      key: 'owner',
      header: t('units.columns.owner'),
      sortValue: u => (u.owner ? `${u.owner.firstName} ${u.owner.lastName}` : null),
      searchValue: u =>
        u.owner ? `${u.owner.firstName} ${u.owner.lastName} ${u.owner.phone}` : '',
      render: u => <PersonCell person={u.owner} sub={t('units.ownerRole')} />,
    },
    {
      key: 'tenant',
      header: t('units.columns.tenant'),
      sortValue: x => (x.tenant ? `${x.tenant.firstName} ${x.tenant.lastName}` : null),
      searchValue: x => (x.tenant ? `${x.tenant.firstName} ${x.tenant.lastName}` : ''),
      render: x => (x.tenant ? `${x.tenant.firstName} ${x.tenant.lastName}` : NONE),
    },
    {
      key: 'status',
      header: t('units.columns.status'),
      searchValue: u => t(`units.status.${u.status}`),
      render: u => (
        <Badge tone={u.status === 'LINKED' ? 'success' : 'warning'}>
          {t(`units.status.${u.status}`)}
        </Badge>
      ),
    },
    {
      key: 'link',
      header: null,
      sortable: false,
      searchValue: () => '',
      render: u =>
        u.owner || !canManage ? null : (
          <Button
            size="sm"
            onClick={event => {
              event.stopPropagation(); // the row itself opens the unit
              setLinkOwnerId('');
              setLinking(u);
            }}
          >
            {t('units.linkOwner')}
          </Button>
        ),
    },
  ];

  return (
    <>
      <PageHeader title={t('units.title')} description={t('units.subtitle')} />
      <div className="space-y-5">
        <StatRow>
          <StatCard label={t('units.cards.units')} value={counts.units} icon={Home} />
          <StatCard label={t('units.cards.linked')} value={counts.linked} icon={Check} />
          <StatCard
            label={t('units.cards.empty')}
            value={counts.empty}
            icon={Clock}
            tone="bg-warning-soft text-warning-fg"
          />
          <StatCard
            label={t('units.cards.withTenant')}
            value={counts.withTenant}
            icon={Users}
            tone="bg-info-soft text-info-fg"
          />
        </StatRow>

        <Card className="p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-ink">{t('units.allUnits')}</h2>
            <div className="flex flex-wrap gap-2">
              {canImport ? (
                <Button variant="outline" onClick={toImport}>
                  <Upload aria-hidden="true" className="size-4" />
                  {t('units.importExcel')}
                </Button>
              ) : null}
              {canManage ? (
                <Button onClick={() => setAdding(true)}>
                  <Plus aria-hidden="true" className="size-4" />
                  {t('units.add')}
                </Button>
              ) : null}
            </div>
          </div>
          <Input
            aria-label={t('units.search')}
            placeholder={t('units.search')}
            type="search"
            value={query}
            onChange={event => setQuery(event.target.value)}
            className="mb-3"
          />
          <DataTable
            columns={columns}
            rows={state.units}
            query={query}
            loading={state.loading}
            error={state.error}
            onRetry={load}
            onRowClick={u => navigate(`/units/${u.id}`)}
            rowLabel={u => t('units.openUnit', { code: u.code })}
            initialSort={{ key: 'code', dir: 'asc' }}
            empty={t('units.empty')}
          />
          <p className="mt-2 text-xs text-muted">{t('units.sortHint')}</p>
        </Card>
      </div>

      <Modal
        open={adding}
        onOpenChange={setAdding}
        title={t('units.add')}
        description={t('units.codeRule')}
      >
        <form noValidate onSubmit={add} className="space-y-4">
          <Input
            id="unit-code"
            label={t('units.fields.code')}
            required
            dir="ltr"
            maxLength={20}
            value={form.code}
            onChange={event => setForm({ ...form, code: event.target.value })}
          />
          <UnitTypeField value={form.type} onChange={type => setForm({ ...form, type })} />
          <UnitOwnerField
            owners={owners}
            membershipId={form.ownerMembershipId}
            onChange={ownerMembershipId => setForm({ ...form, ownerMembershipId })}
            hint={t('units.ownerOptional')}
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setAdding(false)} disabled={busy}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" loading={busy}>
              <Plus aria-hidden="true" className="size-4" />
              {t('units.add')}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(linking)}
        onOpenChange={next => (next ? undefined : setLinking(null))}
        tone="primary"
        title={t('units.linkTitle', { code: linking?.code ?? '' })}
        description={t('units.linkBody')}
        confirmLabel={t('units.linkOwner')}
        confirmDisabled={!linkOwnerId}
        onConfirm={link}
      >
        <UnitOwnerField owners={owners} membershipId={linkOwnerId} onChange={setLinkOwnerId} />
      </ConfirmDialog>
    </>
  );
}
