import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { tenanciesApi } from '@/api/tenancies.api';
import { requestsApi } from '@/api/requests.api';
import { usersApi } from '@/api/users.api';
import { vehiclesApi } from '@/api/vehicles.api';
import { PlateBadge } from '@/components/common/PlateBadge';
import { DateTime } from '@/components/common/DateTime';
import { PageHeader } from '@/components/common/PageHeader';
import { StatCard, StatRow } from '@/components/common/StatCard';
import { OwnerSelect } from '@/components/forms/OwnerSelect';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  DataTable,
  Drawer,
  Input,
  Modal,
  Select,
} from '@/components/ui';
import { FileUpload } from '@/components/common/FileUpload';
import { fileUrl, isPdf } from '@/utils/files';
import { getErrorMessage } from '@/utils/apiError';
import { PersonCell } from '@/pages/units/UnitsPage';
import { DecideButtons } from '@/pages/requests/RequestParts';
import { PERMISSIONS as P } from '@/constants/permissions';
import { usePermission } from '@/hooks/usePermission';
import { BrandInput, ColourDot, ColourSelect, PlateInputs, PlatePreview } from './CarFields';

const NONE = '—';
const ALL = { page: 1, limit: 100 };
const CAR_KINDS = ['CAR_EDIT', 'CAR_REMOVE', 'MORE_CARS'];

const requestRow = r => ({
  ...(r.vehicle ?? {}),
  id: `request-${r.id}`,
  request: r,
  vehicleType: 'OWNER',
  owner: r.user,
  ownerRole: r.role,
  unitCode: r.unitCode,
  createdAt: r.createdAt,
});

export const carType = v =>
  v.vehicleType === 'EMPLOYEE' ? 'EMPLOYEE' : v.ownerRole === 'TENANT' ? 'TENANT' : 'OWNER';

export const carStatus = v => {
  if (v.isBlocked) return { key: 'BLOCKED', tone: 'danger' };
  if (v.isActive === false) return { key: 'OFF', tone: 'neutral' };
  if (v.status === 'PENDING') return { key: 'PENDING', tone: 'warning' };
  if (v.status === 'REJECTED') return { key: 'REJECTED', tone: 'danger' };
  return { key: 'APPROVED', tone: 'success' };
};

const personOf = v =>
  v.vehicleType === 'EMPLOYEE'
    ? { firstName: v.employeeName ?? '', lastName: '' }
    : v.owner
      ? { firstName: v.owner.firstName, lastName: v.owner.lastName }
      : null;

export function PapersButton({ vehicle }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const sides = [
    ['front', vehicle.licenseImage],
    ['back', vehicle.licenseBackImage],
  ].filter(([, v]) => v);
  if (!sides.length) {
    return (
      <Button size="sm" variant="outline" disabled title={t('cars.noPapers')}>
        {t('cars.papers')}
      </Button>
    );
  }
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        {t('cars.papers')}
      </Button>
      <Modal open={open} onOpenChange={setOpen} title={t('cars.papersTitle')} size="lg">
        <div className="grid gap-4 sm:grid-cols-2">
          {sides.map(([side, value]) => (
            <figure key={side} className="space-y-2">
              <figcaption className="text-sm font-semibold text-ink">
                {t(`cars.license.${side}`)}
              </figcaption>
              {isPdf(value) ? (
                <a
                  href={fileUrl(value)}
                  target="_blank"
                  rel="noreferrer"
                  className="text-primary underline"
                >
                  {t('files.open')}
                </a>
              ) : (
                <a href={fileUrl(value)} target="_blank" rel="noreferrer">
                  <img
                    src={fileUrl(value)}
                    alt={t(`cars.license.${side}`)}
                    className="max-h-72 w-full rounded-md object-contain"
                  />
                </a>
              )}
            </figure>
          ))}
        </div>
      </Modal>
    </>
  );
}

export function AddCar({ onSaved, onCancel, initialPlate, initialOwnerId }) {
  const { t } = useTranslation();
  const [plate, setPlate] = useState(initialPlate ?? { plateLetters: '', plateNumbers: '' });
  const [license, setLicense] = useState({ front: '', back: '' });
  const [brand, setBrand] = useState('');
  const [color, setColor] = useState('');
  const [type, setType] = useState('OWNER');
  const [ownerId, setOwnerId] = useState(initialOwnerId ?? '');
  const [people, setPeople] = useState({ loading: true, OWNER: [], TENANT: [] });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    Promise.all([usersApi.list({ role: 'OWNER', page: 1, limit: 100 }), tenanciesApi.list()])
      .then(([owners, tenancies]) =>
        setPeople({
          loading: false,
          OWNER: owners.users,
          TENANT: tenancies.tenancies
            .filter(x => x.status === 'ACTIVE' && x.tenant)
            .map(x => ({ ...x.tenant, unitCode: x.unit?.code })),
        }),
      )
      .catch(() => setPeople({ loading: false, OWNER: [], TENANT: [] }));
  }, []);

  const save = async event => {
    event.preventDefault();
    if (
      !plate.plateLetters.trim() ||
      !plate.plateNumbers.trim() ||
      !ownerId ||
      !license.front
    ) {
      toast.error(t('cars.messages.fill'));
      return;
    }
    setBusy(true);
    try {
      await vehiclesApi.create({
        plateLetters: plate.plateLetters.trim(),
        plateNumbers: plate.plateNumbers.trim(),
        brand: brand.trim() || null,
        color: color.trim() || null,
        ownerId,
        licenseImage: license.front,
        licenseBackImage: license.back || null,
      });
      toast.success(t('cars.messages.added'));
      onSaved();
    } catch (error) {
      toast.error(getErrorMessage(error));
      setBusy(false);
    }
  };

  return (
    <form noValidate onSubmit={save} className="space-y-4">
      <div className="flex flex-col items-center gap-2 rounded-lg bg-subtle p-4">
        <PlatePreview value={plate} size="lg" />
        <span className="flex items-center gap-2 text-sm text-muted">
          <ColourDot value={color} />
          {[brand, color && t(`cars.colours.${color}`, { defaultValue: color }), t(`cars.types.${type}`)]
            .filter(Boolean)
            .join(' · ')}
        </span>
      </div>
      <PlateInputs value={plate} onChange={setPlate} />
      <BrandInput value={brand} onChange={setBrand} />
      <ColourSelect value={color} onChange={setColor} />
      <Select
        label={t('cars.fields.type')}
        required
        value={type}
        onChange={e => {
          setType(e.target.value);
          setOwnerId('');
        }}
        options={['OWNER', 'TENANT'].map(value => ({
          value,
          label: t(`cars.types.${value}`),
        }))}
      />
      <OwnerSelect
        owners={people[type]}
        loading={people.loading}
        value={ownerId}
        onChange={setOwnerId}
        label={t('cars.fields.belongsTo')}
        hint={t('cars.belongsHint')}
        required
      />
      <div className="grid gap-3 sm:grid-cols-2">
        {['front', 'back'].map(side => (
          <FileUpload
            key={side}
            kind="license"
            required={side === 'front'}
            hint={side === 'back' ? t('owners.new.optional') : undefined}
            label={t(`cars.license.${side}`)}
            value={license[side]}
            onChange={key => setLicense(l => ({ ...l, [side]: key }))}
          />
        ))}
      </div>
      <p className="text-xs text-muted">{t('cars.officeApproved')}</p>
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onCancel} disabled={busy}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" loading={busy}>
          {t('cars.save')}
        </Button>
      </div>
    </form>
  );
}

const useAct = onDone => async (fn, message) => {
  try {
    await fn();
    toast.success(message);
    onDone();
  } catch (error) {
    toast.error(getErrorMessage(error));
  }
};

export function ReviewCarButtons({ vehicle: v, onDone }) {
  const { t } = useTranslation();
  const { can } = usePermission();
  const act = useAct(onDone);
  if (!can(P.VEHICLES_REVIEW)) return null;
  return (
    <>
      <Button
        size="sm"
        onClick={() => act(() => vehiclesApi.setStatus(v.id, 'APPROVED'), t('cars.messages.approved'))}
      >
        {t('cars.approve')}
      </Button>
      <Button
        size="sm"
        variant="outline"
        className="text-danger"
        onClick={() => act(() => vehiclesApi.setStatus(v.id, 'REJECTED'), t('cars.messages.rejected'))}
      >
        {t('cars.reject')}
      </Button>
    </>
  );
}

export function ManageCarButtons({ vehicle: v, onDone }) {
  const { t } = useTranslation();
  const { can } = usePermission();
  const act = useAct(onDone);
  const [deleting, setDeleting] = useState(false);
  return (
    <>
      {can(P.VEHICLES_REVIEW) ? (
        <Button
          size="sm"
          variant="outline"
          onClick={() =>
            act(
              () => vehiclesApi.setAccess(v.id, { isBlocked: !v.isBlocked }),
              t(v.isBlocked ? 'cars.messages.unblocked' : 'cars.messages.blocked'),
            )
          }
        >
          {t(v.isBlocked ? 'cars.unblock' : 'cars.block')}
        </Button>
      ) : null}
      {can(P.VEHICLES_DELETE) ? (
        <Button size="sm" variant="outline" className="text-danger" onClick={() => setDeleting(true)}>
          {t('cars.delete')}
        </Button>
      ) : null}
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={t('cars.deleteTitle')}
        description={t('cars.deleteBody')}
        confirmLabel={t('cars.delete')}
        onConfirm={async () => {
          await act(() => vehiclesApi.remove(v.id), t('cars.messages.deleted'));
          setDeleting(false);
        }}
      />
    </>
  );
}

// "Add car" button with its drawer; pass an owner to add the car to them.
export function AddCarButton({ ownerId, onSaved }) {
  const { t } = useTranslation();
  const { can } = usePermission();
  const [adding, setAdding] = useState(false);
  if (!can(P.VEHICLES_CREATE)) return null;
  return (
    <>
      <Button onClick={() => setAdding(true)}>
        <Plus aria-hidden="true" className="size-4" />
        {t('cars.add')}
      </Button>
      <Drawer
        size="lg"
        open={adding}
        onOpenChange={setAdding}
        title={t('cars.add')}
        description={t('cars.addHint')}
      >
        {adding ? (
          <AddCar
            initialOwnerId={ownerId}
            onCancel={() => setAdding(false)}
            onSaved={() => {
              setAdding(false);
              onSaved();
            }}
          />
        ) : null}
      </Drawer>
    </>
  );
}

export default function CarsPage() {
  const { t } = useTranslation();
  const { can } = usePermission();
  const canReview = can(P.VEHICLES_REVIEW);
  const [state, setState] = useState({ loading: true, cars: [], requests: [], error: null });
  const [qWait, setQWait] = useState('');
  const [qAll, setQAll] = useState('');
  const [cardFilter, setCardFilter] = useState('cars');

  const load = useCallback(async () => {
    setState(current => ({ ...current, loading: true }));
    try {
      const [result, requests] = await Promise.all([
        vehiclesApi.list(ALL),
        canReview ? requestsApi.list() : [],
      ]);
      setState({
        loading: false,
        cars: result.vehicles,
        requests: requests.filter(r => CAR_KINDS.includes(r.kind)).map(requestRow),
        error: null,
      });
    } catch (error) {
      setState(current => ({ ...current, loading: false, error: getErrorMessage(error) }));
    }
  }, [canReview]);
  useEffect(() => {
    load();
  }, [load]);

  const cars = state.cars;
  const CARD_FILTERS = {
    cars: () => true,
    blocked: v => v.isBlocked,
    allowed: v => carStatus(v).key === 'APPROVED',
    employees: v => v.vehicleType === 'EMPLOYEE',
  };
  const shownCars = cars.filter(CARD_FILTERS[cardFilter]);
  // waiting cars and owner requests already have their own table at the top
  const showCards = key => {
    if (key !== 'waiting') setCardFilter(key);
    document.getElementById(key === 'waiting' ? 'waiting-cars' : 'all-cars')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const waiting = [...cars.filter(v => v.status === 'PENDING'), ...state.requests];
  const carText = v => [v.brand, v.color].filter(Boolean).join(' · ') || NONE;
  const name = v => {
    const p = personOf(v);
    return p ? `${p.firstName} ${p.lastName}`.trim() : NONE;
  };
  const sub = v => (v.vehicleType === 'EMPLOYEE' ? v.employeeType : v.unitCode) ?? NONE;

  const plateCol = {
    key: 'plate',
    header: t('cars.columns.plate'),
    sortValue: v => `${v.plateLetters} ${v.plateNumbers}`,
    render: v =>
      v.plateLetters ? (
        <PlateBadge size="sm" plateLetters={v.plateLetters} plateNumbers={v.plateNumbers} />
      ) : (
        NONE
      ),
  };
  const afterEdit = v => ({ ...v, ...v.request.details.changes });
  const waitCarText = v => {
    if (!v.request) return carText(v);
    if (v.request.kind === 'MORE_CARS')
      return t('requests.kinds.MORE_CARS_n', { count: v.request.details.count });
    if (v.request.kind !== 'CAR_EDIT') return carText(v);
    const after = afterEdit(v);
    const plate = x => `${x.plateLetters} ${x.plateNumbers}`;
    const parts = [`${carText(v)} → ${carText(after)}`];
    if (plate(after) !== plate(v)) parts.unshift(`${plate(v)} → ${plate(after)}`);
    return parts.join(' · ');
  };
  const requestKey = v => (v.request ? `requests.kinds.${v.request.kind}` : 'cars.newCar');
  const carCol = {
    key: 'car',
    header: t('cars.columns.car'),
    sortValue: carText,
    searchValue: carText,
    render: carText,
  };

  const waitingColumns = [
    plateCol,
    {
      key: 'car',
      header: t('cars.columns.car'),
      sortValue: waitCarText,
      searchValue: v => `${waitCarText(v)} ${v.request?.note ?? ''}`,
      render: v => (
        <span>
          {waitCarText(v)}
          {v.request?.note ? (
            <span className="block text-xs text-muted">{v.request.note}</span>
          ) : null}
        </span>
      ),
    },
    {
      key: 'request',
      header: t('cars.columns.request'),
      sortValue: v => t(requestKey(v)),
      searchValue: v => t(requestKey(v)),
      render: v => (
        <Badge tone={v.request?.kind === 'CAR_REMOVE' ? 'danger' : 'info'}>
          {t(requestKey(v))}
        </Badge>
      ),
    },
    {
      key: 'sentBy',
      header: t('cars.columns.sentBy'),
      sortValue: name,
      searchValue: v => `${name(v)} ${sub(v)}`,
      render: v => (
        <PersonCell
          person={personOf(v)}
          sub={`${sub(v)} · ${t(`roles.${v.ownerRole ?? 'OWNER'}`)}`}
        />
      ),
    },
    {
      key: 'createdAt',
      header: t('cars.columns.sent'),
      sortValue: v => new Date(v.createdAt),
      searchValue: () => '',
      render: v => <DateTime value={v.createdAt} withTime={false} />,
    },
    {
      key: 'act',
      header: null,
      sortable: false,
      searchValue: () => '',
      render: v =>
        v.request ? (
          <span className="flex justify-end gap-2">
            {v.request.kind === 'CAR_EDIT' ? <PapersButton vehicle={afterEdit(v)} /> : null}
            <DecideButtons request={v.request} onDone={load} />
          </span>
        ) : (
          <span className="flex justify-end gap-2">
            <PapersButton vehicle={v} />
            <ReviewCarButtons vehicle={v} onDone={load} />
          </span>
        ),
    },
  ];

  const allColumns = [
    plateCol,
    carCol,
    {
      key: 'type',
      header: t('cars.columns.type'),
      sortValue: carType,
      searchValue: v => t(`cars.types.${carType(v)}`),
      render: v => <Badge>{t(`cars.types.${carType(v)}`)}</Badge>,
    },
    {
      key: 'owner',
      header: t('cars.columns.owner'),
      sortValue: name,
      searchValue: v => `${name(v)} ${sub(v)}`,
      render: v => <PersonCell person={personOf(v)} sub={sub(v)} />,
    },
    {
      key: 'status',
      header: t('cars.columns.status'),
      sortValue: v => carStatus(v).key,
      searchValue: v => t(`cars.status.${carStatus(v).key}`),
      render: v => <Badge tone={carStatus(v).tone}>{t(`cars.status.${carStatus(v).key}`)}</Badge>,
    },
    {
      key: 'act',
      header: null,
      sortable: false,
      searchValue: () => '',
      render: v => (
        <span className="flex justify-end gap-2">
          <PapersButton vehicle={v} />
          <ManageCarButtons vehicle={v} onDone={load} />
        </span>
      ),
    },
  ];

  return (
    <>
      <PageHeader title={t('cars.title')} description={t('cars.subtitle')} />
      <div className="space-y-5">
        <Card id="waiting-cars" className="scroll-mt-4 border-warning p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-lg font-bold text-ink">
              {t('cars.waitingTitle')} <Badge tone="warning">{waiting.length}</Badge>
            </h2>
            <p className="text-sm text-muted">{t('cars.checkPapers')}</p>
          </div>
          {waiting.length ? (
            <Input
              aria-label={t('cars.searchWaiting')}
              placeholder={t('cars.searchWaiting')}
              type="search"
              value={qWait}
              onChange={e => setQWait(e.target.value)}
              className="mb-3"
            />
          ) : null}
          <DataTable
            columns={waitingColumns}
            rows={waiting}
            query={qWait}
            loading={state.loading}
            error={state.error}
            onRetry={load}
            empty={t('tenants.noneWaiting')}
          />
        </Card>

        <StatRow>
          {[
            ['cars', cars.length],
            ['waiting', waiting.length],
            ['blocked', cars.filter(CARD_FILTERS.blocked).length],
            ['allowed', cars.filter(CARD_FILTERS.allowed).length],
            ['employees', cars.filter(CARD_FILTERS.employees).length],
          ].map(([key, value]) => (
            <StatCard
              key={key}
              label={t(`cars.cards.${key}`)}
              value={value}
              active={cardFilter === key}
              onClick={() => showCards(key)}
            />
          ))}
        </StatRow>

        <Card id="all-cars" className="scroll-mt-4 p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-lg font-bold text-ink">
              {t(cardFilter === 'cars' ? 'cars.allTitle' : `cars.cards.${cardFilter}`)}
              <Badge>{shownCars.length}</Badge>
              {cardFilter === 'cars' ? null : (
                <Button size="sm" variant="ghost" onClick={() => setCardFilter('cars')}>
                  {t('owners.showAll')}
                </Button>
              )}
            </h2>
            <AddCarButton onSaved={load} />
          </div>
          <Input
            aria-label={t('cars.searchAll')}
            placeholder={t('cars.searchAll')}
            type="search"
            value={qAll}
            onChange={e => setQAll(e.target.value)}
            className="mb-3"
          />
          <DataTable
            columns={allColumns}
            rows={shownCars}
            query={qAll}
            loading={state.loading}
            error={state.error}
            onRetry={load}
            empty={t('cars.empty')}
          />
          <p className="mt-2 text-xs text-muted">{t('units.sortHint')}</p>
          <p className="text-xs text-muted">{t('cars.blockedNote')}</p>
        </Card>
      </div>
    </>
  );
}
