import { useCallback, useEffect, useState } from 'react';
import { Plus, Power, Settings } from 'lucide-react';
import { UnitHousehold } from '@/pages/household/HouseholdParts';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';
import { tenanciesApi } from '@/api/tenancies.api';
import { unitsApi } from '@/api/units.api';
import { PageHeader } from '@/components/common/PageHeader';
import { PlateBadge } from '@/components/common/PlateBadge';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  Drawer,
  ErrorState,
  Input,
  Modal,
} from '@/components/ui';
import { PERMISSIONS } from '@/constants/permissions';
import { usePermission } from '@/hooks/usePermission';
import { getErrorMessage } from '@/utils/apiError';
import { UnitOwnerField, UnitTypeField, useSiteOwners } from './UnitFields';
import { PersonCell } from './UnitsPage';

function EditUnit({ unit, onSaved, onCancel }) {
  const { t } = useTranslation();
  const [code, setCode] = useState(unit.code);
  const [type, setType] = useState(unit.type ?? '');
  const [busy, setBusy] = useState(false);
  const save = async event => {
    event.preventDefault();
    const body = {};
    if (code.trim() !== unit.code) body.code = code.trim();
    if (type.trim() !== (unit.type ?? '')) body.type = type.trim();
    if (!Object.keys(body).length) return onCancel();
    setBusy(true);
    try {
      await unitsApi.update(unit.id, body);
      toast.success(t('units.messages.updated'));
      onSaved();
    } catch (error) {
      toast.error(getErrorMessage(error));
      setBusy(false);
    }
    return undefined;
  };
  return (
    <form noValidate onSubmit={save} className="space-y-4">
      <Input
        label={t('units.fields.code')}
        required
        dir="ltr"
        maxLength={20}
        value={code}
        onChange={e => setCode(e.target.value)}
      />
      <UnitTypeField value={type} onChange={setType} />
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onCancel} disabled={busy}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" loading={busy}>
          {t('common.save')}
        </Button>
      </div>
    </form>
  );
}

function AddTenant({ unit, onSaved, onCancel }) {
  const { t } = useTranslation();
  const [v, setV] = useState({ firstName: '', lastName: '', phone: '', email: '' });
  const [busy, setBusy] = useState(false);
  const save = async event => {
    event.preventDefault();
    if (
      v.firstName.trim().length < 2 ||
      v.lastName.trim().length < 2 ||
      !/^01\d{9}$/.test(v.phone)
    ) {
      toast.error(t('owners.messages.fill'));
      return;
    }
    setBusy(true);
    try {
      const added = await tenanciesApi.add({
        unitId: unit.id,
        firstName: v.firstName.trim(),
        lastName: v.lastName.trim(),
        phone: v.phone,
        email: v.email.trim() || null,
      });
      toast.success(t('tenants.messages.added', { code: unit.code }));
      if (added?.invited) toast.success(t('tenants.messages.invited'));
      onSaved();
    } catch (error) {
      toast.error(getErrorMessage(error));
      setBusy(false);
    }
  };
  const field = (key, extra) => ({
    value: v[key],
    onChange: e => setV({ ...v, [key]: e.target.value }),
    ...extra,
  });
  return (
    <form noValidate onSubmit={save} className="space-y-4">
      <p className="text-sm text-muted">{t('units.addTenantHint')}</p>
      <Input label={t('users.fields.firstName')} required maxLength={50} {...field('firstName')} />
      <Input label={t('users.fields.lastName')} required maxLength={50} {...field('lastName')} />
      <Input
        label={t('owners.new.phone')}
        hint={t('units.tenantPhoneHint')}
        required
        dir="ltr"
        inputMode="tel"
        maxLength={11}
        value={v.phone}
        onChange={e => setV({ ...v, phone: e.target.value.replace(/\D/g, '') })}
      />
      <Input
        label={t('owners.new.email')}
        hint={t('owners.new.optional')}
        type="email"
        dir="ltr"
        {...field('email')}
      />
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onCancel} disabled={busy}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" loading={busy}>
          {t('units.addTenant')}
        </Button>
      </div>
    </form>
  );
}

export function GuestPasses({ unit, canManage, onSaved }) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const paused = Boolean(unit.visitorsPaused);
  const save = async () => {
    try {
      await unitsApi.setServices(unit.id, { visitorsPaused: !paused, reason: reason.trim() });
      toast.success(t(paused ? 'units.passes.resumed' : 'units.passes.paused'));
      setOpen(false);
      setReason('');
      onSaved();
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  };
  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-ink">{t('units.passes.title', { code: unit.code })}</h2>
          <p className="text-sm text-muted">
            {paused
              ? t('units.passes.pausedSince', {
                  reason: unit.pauseReason,
                  date: new Date(unit.pausedAt).toLocaleDateString(i18n.language),
                })
              : t('units.passes.active')}
          </p>
        </div>
        <span className="flex items-center gap-2">
          <Badge tone={paused ? 'danger' : 'success'}>
            {t(paused ? 'units.passes.badgePaused' : 'units.passes.badgeActive')}
          </Badge>
          {canManage ? (
            <Button variant="outline" onClick={() => setOpen(true)}>
              {t(paused ? 'units.passes.resume' : 'units.passes.pause')}
            </Button>
          ) : null}
        </span>
      </div>
      <p className="mt-2 text-xs text-muted">{t('units.passes.hint')}</p>
      <Modal
        open={open}
        onOpenChange={setOpen}
        title={t(paused ? 'units.passes.resumeTitle' : 'units.passes.pauseTitle', {
          code: unit.code,
        })}
      >
        {paused ? null : (
          <Input
            label={t('units.passes.reason')}
            hint={t('units.passes.reasonHint')}
            required
            value={reason}
            onChange={e => setReason(e.target.value)}
          />
        )}
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" onClick={() => setOpen(false)}>
            {t('common.cancel')}
          </Button>
          <Button onClick={save} disabled={!paused && reason.trim().length < 3}>
            {t(paused ? 'units.passes.resume' : 'units.passes.pause')}
          </Button>
        </div>
      </Modal>
    </Card>
  );
}

export default function UnitPage() {
  const { t } = useTranslation();
  const { id } = useParams();
  const navigate = useNavigate();
  const { can } = usePermission();
  const canManage = can(PERMISSIONS.UNITS_MANAGE);
  const owners = useSiteOwners();
  const [state, setState] = useState({ unit: null, error: null });
  const [allUnits, setAllUnits] = useState([]);
  const [jump, setJump] = useState('');
  const [editing, setEditing] = useState(false);
  const [ownerId, setOwnerId] = useState('');
  const [addingTenant, setAddingTenant] = useState(false);
  const [ending, setEnding] = useState(false);

  const load = useCallback(async () => {
    try {
      setState({ unit: await unitsApi.get(id), error: null });
    } catch (error) {
      setState({ unit: null, error: getErrorMessage(error) });
    }
  }, [id]);
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    unitsApi
      .list()
      .then(r => setAllUnits(r.units))
      .catch(() => setAllUnits([]));
  }, []);

  const q = jump.trim().toLowerCase();
  const matches = q
    ? allUnits
        .filter(u =>
          [u.code, u.owner && `${u.owner.firstName} ${u.owner.lastName}`, u.owner?.phone].some(v =>
            String(v ?? '')
              .toLowerCase()
              .includes(q),
          ),
        )
        .slice(0, 8)
    : [];

  const linkOwner = async () => {
    try {
      await unitsApi.linkOwner(id, ownerId);
      toast.success(t('units.messages.linked', { code: state.unit.code }));
      setOwnerId('');
      load();
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  };

  const { unit } = state;
  if (!unit) {
    return state.error ? (
      <ErrorState
        message={state.error}
        onRetry={load}
        className="rounded-lg border border-line bg-surface"
      />
    ) : (
      <p className="text-sm text-muted">{t('common.loading')}…</p>
    );
  }

  return (
    <>
      <PageHeader
        title={t('units.unitTitle', { code: unit.code })}
        description={t('units.unitSubtitle')}
        actions={
          canManage ? (
            <Button variant="outline" onClick={() => setEditing(true)}>
              <Settings aria-hidden="true" className="size-4" />
              {t('units.edit')}
            </Button>
          ) : null
        }
      />
      <div className="space-y-5">
        <Card className="p-5">
          <Input
            label={t('units.jump')}
            type="search"
            value={jump}
            onChange={event => setJump(event.target.value)}
            className="w-full sm:w-72"
          />
          {matches.length ? (
            <ul className="mt-1 w-full rounded-md border border-line bg-surface shadow-sm sm:w-72">
              {matches.map(u => (
                <li key={u.id}>
                  <button
                    type="button"
                    className="w-full px-3 py-2 text-start text-sm hover:bg-subtle"
                    onClick={() => {
                      setJump('');
                      navigate(`/units/${u.id}`);
                    }}
                  >
                    <b dir="ltr">{u.code}</b>
                    {u.owner ? ` · ${u.owner.firstName} ${u.owner.lastName}` : ''}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </Card>

        <div className="grid gap-5 lg:grid-cols-2">
          <Card className="p-5">
            <h2 className="mb-3 text-lg font-bold text-ink">{t('units.owner')}</h2>
            {unit.owner ? (
              <PersonCell
                person={unit.owner}
                sub={
                  <>
                    {t('units.mainOwner')} · <span dir="ltr">{unit.owner.phone}</span>
                  </>
                }
              />
            ) : canManage ? (
              <div className="space-y-3">
                <UnitOwnerField owners={owners} membershipId={ownerId} onChange={setOwnerId} />
                <Button onClick={linkOwner} disabled={!ownerId}>
                  {t('units.linkOwner')}
                </Button>
              </div>
            ) : (
              <PersonCell person={null} />
            )}
          </Card>
          <Card className="p-5">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="text-lg font-bold text-ink">{t('units.tenant')}</h2>
              {canManage && !unit.tenant ? (
                <Button
                  variant="outline"
                  disabled={Boolean(unit.pendingTenancyId)}
                  title={unit.pendingTenancyId ? t('units.tenantWaiting') : undefined}
                  onClick={() => setAddingTenant(true)}
                >
                  <Plus aria-hidden="true" className="size-4" />
                  {t('units.addTenant')}
                </Button>
              ) : null}
            </div>
            {unit.tenant ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <PersonCell person={unit.tenant} sub={<span dir="ltr">{unit.tenant.phone}</span>} />
                {canManage ? (
                  <Button variant="outline" className="text-danger" onClick={() => setEnding(true)}>
                    <Power aria-hidden="true" className="size-4" />
                    {t('tenants.endNow')}
                  </Button>
                ) : null}
              </div>
            ) : (
              <p className="text-sm text-muted">
                {unit.pendingTenancyId ? t('units.tenantWaiting') : t('units.noTenant')}
              </p>
            )}
            <p className="mt-2 text-sm text-muted">{t('units.tenantRule')}</p>
          </Card>
        </div>

        <Card className="p-5">
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-bold text-ink">{t('units.household')}</h2>
            <p className="text-sm text-muted">{t('units.householdHint')}</p>
          </div>
          <UnitHousehold unit={unit} canManage={canManage} />
        </Card>

        <GuestPasses unit={unit} canManage={canManage} onSaved={load} />

        <Card className="p-5">
          <h2 className="mb-3 text-lg font-bold text-ink">
            {t('units.cars', { count: unit.cars.length, max: unit.maxVehicles ?? '—' })}
          </h2>
          {unit.cars.length ? (
            <div className="flex flex-wrap gap-3">
              {unit.cars.map(car => (
                <PlateBadge
                  key={car.id}
                  plateLetters={car.plateLetters}
                  plateNumbers={car.plateNumbers}
                />
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted">{t('units.noCars')}</p>
          )}
          <p className="mt-3 text-xs text-muted">{t('units.carsHint')}</p>
        </Card>
      </div>

      <Drawer open={addingTenant} onOpenChange={setAddingTenant} title={t('units.addTenant')}>
        {addingTenant ? (
          <AddTenant
            unit={unit}
            onCancel={() => setAddingTenant(false)}
            onSaved={() => {
              setAddingTenant(false);
              load();
            }}
          />
        ) : null}
      </Drawer>

      <ConfirmDialog
        open={ending}
        onOpenChange={setEnding}
        title={t('tenants.endTitle', {
          name: unit.tenant ? `${unit.tenant.firstName} ${unit.tenant.lastName}` : '',
        })}
        description={t('tenants.endBody')}
        confirmLabel={t('tenants.endNow')}
        onConfirm={async () => {
          try {
            await tenanciesApi.end(unit.tenant.tenancyId);
            toast.success(t('tenants.messages.ended'));
            setEnding(false);
            load();
          } catch (error) {
            toast.error(getErrorMessage(error));
          }
        }}
      />

      <Drawer open={editing} onOpenChange={setEditing} title={t('units.edit')}>
        {editing ? (
          <EditUnit
            unit={unit}
            onCancel={() => setEditing(false)}
            onSaved={() => {
              setEditing(false);
              load();
            }}
          />
        ) : null}
      </Drawer>
    </>
  );
}
