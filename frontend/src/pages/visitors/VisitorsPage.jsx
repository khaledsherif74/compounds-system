import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { unitsApi } from '@/api/units.api';
import { visitorsApi } from '@/api/visitors.api';
import { PageHeader } from '@/components/common/PageHeader';
import { RawPlate } from '@/components/common/RawPlate';
import { Badge, Button, Card, DataTable, Drawer, Input, Select } from '@/components/ui';
import { PERMISSIONS } from '@/constants/permissions';
import { usePermission } from '@/hooks/usePermission';
import { getErrorMessage } from '@/utils/apiError';
import { EmptyUnitPicker } from '@/pages/owners/OwnersPage';

const NONE = '—';
const TONES = { ARRIVED: 'success', LEFT: 'neutral', NOT_YET: 'warning', EXPIRED: 'danger' };

const time = value =>
  value ? new Date(value).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : NONE;

const EMPTY = { unitId: '', visitorName: '', visitorPhone: '', kind: 'GUEST' };

function AddVisitor({ onSaved, onCancel }) {
  const { t } = useTranslation();
  const [units, setUnits] = useState([]);
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    unitsApi
      .list()
      .then(result => setUnits(result.units))
      .catch(() => setUnits([]));
  }, []);
  const set = patch => setForm(current => ({ ...current, ...patch }));
  const save = async event => {
    event.preventDefault();
    if (!form.unitId || form.visitorName.trim().length < 2) {
      toast.error(t('visitors.add.fill'));
      return;
    }
    setBusy(true);
    try {
      await visitorsApi.create({
        unitId: form.unitId,
        visitorName: form.visitorName.trim(),
        visitorPhone: form.visitorPhone.trim() || null,
        kind: form.kind,
      });
      toast.success(t('visitors.add.saved', { name: form.visitorName.trim() }));
      onSaved();
    } catch (error) {
      toast.error(getErrorMessage(error));
      setBusy(false);
    }
  };
  return (
    <form noValidate onSubmit={save} className="space-y-4">
      <EmptyUnitPicker
        units={units}
        value={form.unitId}
        onChange={unitId => set({ unitId })}
        label={t('visitors.add.unit')}
        required
      />
      <Input
        label={t('visitors.add.name')}
        required
        maxLength={100}
        value={form.visitorName}
        onChange={event => set({ visitorName: event.target.value })}
      />
      <Input
        label={t('visitors.add.phone')}
        hint={t('owners.new.optional')}
        dir="ltr"
        inputMode="tel"
        maxLength={15}
        value={form.visitorPhone}
        onChange={event => set({ visitorPhone: event.target.value.replace(/[^\d+]/g, '') })}
      />
      <Select
        label={t('visitors.add.kind')}
        value={form.kind}
        onChange={event => set({ kind: event.target.value })}
        options={['GUEST', 'DELIVERY'].map(value => ({
          value,
          label: t(`visitors.add.kinds.${value}`),
        }))}
      />
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onCancel} disabled={busy}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" loading={busy}>
          {t('visitors.add.submit')}
        </Button>
      </div>
    </form>
  );
}

export default function VisitorsPage() {
  const { t } = useTranslation();
  const [state, setState] = useState({ loading: true, passes: [], day: null, error: null });
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const { can } = usePermission();

  const load = useCallback(async () => {
    setState(s => ({ ...s, loading: true }));
    try {
      const result = await visitorsApi.list();
      setState({ loading: false, passes: result.passes, day: result.day, error: null });
    } catch (error) {
      setState(s => ({ ...s, loading: false, error: getErrorMessage(error) }));
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const passes = state.passes;
  const label = p => `${p.kind === 'DELIVERY' ? 'D' : 'G'}${p.slot}`;
  const sub = p =>
    p.kind === 'DELIVERY'
      ? [t('visitors.deliveryPass'), p.unitCode].filter(Boolean).join(' · ')
      : [t('visitors.invitedBy', { name: p.invitedBy ?? NONE }), p.unitCode]
          .filter(Boolean)
          .join(' · ');
  const dayText = p => (p.day === state.day ? t('visitors.today') : p.day);
  const plateText = p =>
    !p.arrivedAt
      ? NONE
      : p.plateNumber
        ? `${p.plateNumber} ${t('visitors.qrPlate')}`
        : t('visitors.qrOnly');

  const cards = [
    ['today', passes.length],
    ['arrived', passes.filter(p => p.arrivedAt).length],
    ['notYet', passes.filter(p => p.status === 'NOT_YET').length],
  ];

  const columns = [
    {
      key: 'visitor',
      header: t('visitors.columns.visitor'),
      sortValue: p => p.visitorName,
      searchValue: p => `${p.visitorName} ${sub(p)}`,
      render: p => (
        <span className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-subtle text-xs font-bold text-ink"
          >
            {label(p)}
          </span>
          <span>
            <span className="block font-semibold text-ink">{p.visitorName}</span>
            <span className="block text-xs text-muted">{sub(p)}</span>
          </span>
        </span>
      ),
    },
    {
      key: 'day',
      header: t('visitors.columns.day'),
      sortValue: p => p.day,
      searchValue: dayText,
      render: dayText,
    },
    {
      key: 'arrivedAt',
      header: t('visitors.columns.arrivedAt'),
      sortValue: p => (p.arrivedAt ? new Date(p.arrivedAt) : null),
      searchValue: () => '',
      render: p => time(p.arrivedAt),
    },
    {
      key: 'status',
      header: t('visitors.columns.status'),
      sortValue: p => p.status,
      searchValue: p => t(`visitors.status.${p.status}`),
      render: p => <Badge tone={TONES[p.status]}>{t(`visitors.status.${p.status}`)}</Badge>,
    },
    {
      key: 'gate',
      header: t('visitors.columns.gate'),
      sortValue: p => p.gateName ?? '',
      render: p => p.gateName ?? NONE,
    },
    {
      key: 'plate',
      header: t('visitors.columns.plate'),
      sortValue: plateText,
      searchValue: plateText,
      render: p =>
        p.arrivedAt && p.plateNumber ? (
          <span className="flex items-center gap-2">
            <RawPlate value={p.plateNumber} />
            <span className="text-xs text-muted">{t('visitors.qrPlate')}</span>
          </span>
        ) : (
          plateText(p)
        ),
    },
  ];

  return (
    <>
      <PageHeader
        title={t('visitors.title')}
        description={t('visitors.subtitle')}
        actions={
          can(PERMISSIONS.VISITORS_CREATE) && can(PERMISSIONS.VISITORS_VIEW) ? (
            <Button onClick={() => setAdding(true)}>
              <Plus aria-hidden="true" className="size-4" />
              {t('visitors.add.title')}
            </Button>
          ) : null
        }
      />
      <div className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-4">
          {cards.map(([key, value]) => (
            <Card key={key} className="p-4">
              <p className="text-sm font-semibold text-muted">{t(`visitors.cards.${key}`)}</p>
              <p className="mt-1 text-3xl font-extrabold text-ink">
                {state.loading ? NONE : value}
              </p>
            </Card>
          ))}
          <Card className="p-4" title={t('visitors.eventsLater')}>
            <p className="text-sm font-semibold text-muted">{t('visitors.cards.events')}</p>
            <p className="mt-1 text-3xl font-extrabold text-ink">{NONE}</p>
            <p className="text-xs text-muted">{t('visitors.eventsHint')}</p>
          </Card>
        </div>

        <Card className="p-5">
          <h2 className="mb-3 text-lg font-bold text-ink">{t('visitors.tableTitle')}</h2>
          <Input
            aria-label={t('visitors.search')}
            placeholder={t('visitors.search')}
            type="search"
            value={query}
            onChange={e => setQuery(e.target.value)}
            className="mb-3"
          />
          <DataTable
            columns={columns}
            rows={passes}
            query={query}
            loading={state.loading}
            error={state.error}
            onRetry={load}
            empty={t('visitors.empty')}
          />
          <p className="mt-2 text-xs text-muted">{t('units.sortHint')}</p>
        </Card>
      </div>

      <Drawer open={adding} onOpenChange={setAdding} title={t('visitors.add.title')}>
        {adding ? (
          <AddVisitor
            onCancel={() => setAdding(false)}
            onSaved={() => {
              setAdding(false);
              load();
            }}
          />
        ) : null}
      </Drawer>
    </>
  );
}
