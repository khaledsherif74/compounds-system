import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { householdApi } from '@/api/household.api';
import { unitsApi } from '@/api/units.api';
import { FileUpload } from '@/components/common/FileUpload';
import { LimitsButton } from '@/components/common/LimitsButton';
import { PlateBadge } from '@/components/common/PlateBadge';
import {
  Badge,
  Button,
  Checkbox,
  ConfirmDialog,
  DataTable,
  Drawer,
  Input,
  Select,
  Switch,
} from '@/components/ui';
import { getErrorMessage } from '@/utils/apiError';
import { fileUrl } from '@/utils/files';
import { PersonCell } from '@/pages/units/UnitsPage';

const NONE = '—';
export const KINDS = ['FAMILY', 'DRIVER', 'MAID'];
export const RELATIONS = [
  'WIFE',
  'HUSBAND',
  'SON',
  'DAUGHTER',
  'FATHER',
  'MOTHER',
  'BROTHER',
  'SISTER',
  'OTHER',
];
const MONTHS = [1, 2, 3, 6, 12];
const STATE_TONE = {
  ACTIVE: 'success',
  WAITING: 'warning',
  PAUSED: 'neutral',
  EXPIRED: 'danger',
  REJECTED: 'danger',
};

export const countsOf = members =>
  Object.fromEntries(
    KINDS.map(kind => [
      kind,
      members.filter(m => m.kind === kind && m.status !== 'REJECTED').length,
    ]),
  );

const plateOf = car => (car ? `${car.plateLetters} ${car.plateNumbers}` : '');

function MonthsSelect({ value, onChange }) {
  const { t } = useTranslation();
  return (
    <Select
      label={t('household.validFor')}
      required
      value={value}
      onChange={event => onChange(Number(event.target.value) || '')}
      placeholder={t('household.chooseMonths')}
      options={MONTHS.map(n => ({ value: n, label: t('household.months', { count: n }) }))}
    />
  );
}

export function MemberForm({
  open,
  onClose,
  kind,
  unitId,
  member,
  initial,
  cars = [],
  staff,
  onSaved,
}) {
  const { t } = useTranslation();
  const editing = Boolean(member);
  const type = member?.kind ?? kind;
  const [form, setForm] = useState(() => ({
    fullName: member?.fullName ?? '',
    relation: member?.relation ?? '',
    phone: member?.phone ?? '',
    email: member?.email ?? '',
    isChild: false,
    canInvite: member?.canInvite ?? false,
    vehicleId: member?.vehicleId ?? '',
    idFront: '',
    idBack: '',
    months: '',
    ...initial,
  }));
  const [busy, setBusy] = useState(false);
  const set = patch => setForm(current => ({ ...current, ...patch }));
  const family = type === 'FAMILY';
  const timed = !family;
  const ready =
    form.fullName.trim().length >= 3 &&
    /^01\d{9}$/.test(form.phone) &&
    (!family || form.relation) &&
    (editing || form.idFront) &&
    (editing || !staff || !timed || form.months);

  const submit = async event => {
    event.preventDefault();
    if (!ready) return;
    setBusy(true);
    const details = {
      fullName: form.fullName.trim(),
      phone: form.phone,
      email: form.email.trim() || null,
      vehicleId: form.vehicleId || null,
      ...(family ? { relation: form.relation, canInvite: form.canInvite } : {}),
    };
    try {
      if (editing) await householdApi.update(member.id, details);
      else
        await householdApi.add({
          ...details,
          unitId,
          kind: type,
          isChild: family && form.isChild,
          idFront: form.idFront,
          idBack: form.idBack || null,
          ...(staff && timed ? { months: form.months } : {}),
        });
      toast.success(
        t(editing ? 'household.saved' : staff ? 'household.addedActive' : 'household.sent'),
      );
      onSaved();
      onClose();
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Drawer
      open={open}
      onOpenChange={next => (next ? undefined : onClose())}
      title={t(editing ? 'household.editTitle' : `household.addTitle.${type}`)}
    >
      <form noValidate onSubmit={submit} className="space-y-4">
        <Input
          label={t('household.fields.fullName')}
          required
          maxLength={100}
          value={form.fullName}
          onChange={event => set({ fullName: event.target.value })}
        />
        {family ? (
          <Select
            label={t('household.fields.relation')}
            required
            value={form.relation}
            onChange={event => set({ relation: event.target.value })}
            placeholder={t('household.chooseRelation')}
            options={RELATIONS.map(r => ({ value: r, label: t(`household.relations.${r}`) }))}
          />
        ) : null}
        <Input
          label={t('household.fields.phone')}
          hint={t('household.phoneHint')}
          required
          dir="ltr"
          inputMode="tel"
          maxLength={11}
          value={form.phone}
          onChange={event => set({ phone: event.target.value.replace(/\D/g, '') })}
        />
        <Input
          label={t('household.fields.email')}
          hint={t('owners.new.optional')}
          type="email"
          dir="ltr"
          value={form.email}
          onChange={event => set({ email: event.target.value })}
        />
        {!editing ? (
          <>
            {family ? (
              <Checkbox
                label={t('household.fields.isChild')}
                checked={form.isChild}
                onCheckedChange={value => set({ isChild: value === true })}
              />
            ) : null}
            <div className="grid gap-4 sm:grid-cols-2">
              <FileUpload
                kind="papers"
                required
                label={t('household.fields.idFront')}
                hint={t('household.idHint')}
                value={form.idFront}
                onChange={key => set({ idFront: key })}
              />
              <FileUpload
                kind="papers"
                label={t('household.fields.idBack')}
                value={form.idBack}
                onChange={key => set({ idBack: key })}
              />
            </div>
          </>
        ) : null}
        {type !== 'MAID' ? (
          <Select
            label={t('household.fields.car')}
            hint={t('owners.new.optional')}
            value={form.vehicleId}
            onChange={event => set({ vehicleId: event.target.value })}
            placeholder={t('household.noCar')}
            options={cars.map(c => ({ value: c.id, label: plateOf(c) }))}
          />
        ) : (
          <p className="text-sm text-muted">{t('household.maidOnFoot')}</p>
        )}
        {family ? (
          <Switch
            label={t('household.fields.canInvite')}
            checked={form.canInvite}
            onCheckedChange={value => set({ canInvite: value })}
          />
        ) : null}
        {staff && timed && !editing ? (
          <MonthsSelect value={form.months} onChange={months => set({ months })} />
        ) : null}
        <p className="text-sm text-muted">
          {t(
            staff
              ? 'household.staffNote'
              : timed
                ? 'household.ownerNoteTimed'
                : 'household.ownerNote',
          )}
        </p>
        <Button type="submit" loading={busy} disabled={!ready}>
          {t(editing ? 'household.save' : staff ? 'household.add' : 'household.sendForCheck')}
        </Button>
      </form>
    </Drawer>
  );
}

export function HouseholdTable({ members, loading, error, onRetry, staff, onChanged, onEdit }) {
  const { t, i18n } = useTranslation();
  const [query, setQuery] = useState('');
  const [dialog, setDialog] = useState(null);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async (fn, message) => {
    setBusy(true);
    try {
      await fn();
      toast.success(t(message));
      setDialog(null);
      onChanged();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const open = (type, member) => {
    setValue('');
    setDialog({ type, member });
  };

  const who = m =>
    m.kind === 'FAMILY'
      ? `${t(`household.relations.${m.relation}`)}${m.isChild ? ` · ${t('household.child')}` : ''}`
      : t(`household.kinds.${m.kind}`);
  const stateText = m =>
    m.state === 'ACTIVE' && m.validUntil
      ? t('household.state.until', {
          date: new Date(m.validUntil).toLocaleDateString(i18n.language),
        })
      : t(`household.state.${m.state}`);

  const columns = [
    {
      key: 'person',
      header: t('household.columns.person'),
      sortValue: m => m.fullName,
      searchValue: m => `${m.fullName} ${who(m)} ${m.phone}`,
      render: m => {
        const [firstName, ...rest] = m.fullName.split(' ');
        return <PersonCell person={{ firstName, lastName: rest.join(' ') }} sub={who(m)} />;
      },
    },
    {
      key: 'access',
      header: t('household.columns.access'),
      sortValue: m => m.kind,
      searchValue: m =>
        t(m.kind === 'FAMILY' ? 'household.access.family' : 'household.access.staff'),
      render: m => (
        <span>
          {t(m.kind === 'FAMILY' ? 'household.access.family' : 'household.access.staff')}
          <span className="block text-xs text-muted" dir="ltr">
            {m.phone}
          </span>
        </span>
      ),
    },
    {
      key: 'id',
      header: t('household.columns.idCheck'),
      sortValue: m => m.status,
      searchValue: m => t(`household.idCheck.${m.status}`),
      render: m => (
        <span className="space-y-1">
          <Badge
            tone={m.status === 'ACTIVE' ? 'success' : m.status === 'PENDING' ? 'warning' : 'danger'}
          >
            {t(`household.idCheck.${m.status}`)}
          </Badge>
          <span className="flex gap-2 text-xs">
            {[
              ['idFront', m.idFront],
              ['idBack', m.idBack],
            ]
              .filter(([, v]) => v)
              .map(([side, v]) => (
                <a
                  key={side}
                  href={fileUrl(v)}
                  target="_blank"
                  rel="noreferrer"
                  className="underline"
                >
                  {t(`household.fields.${side}`)}
                </a>
              ))}
          </span>
          {m.rejectReason ? (
            <span className="block text-xs text-muted">{m.rejectReason}</span>
          ) : null}
        </span>
      ),
    },
    {
      key: 'visitors',
      header: t('household.columns.visitors'),
      sortValue: m => (m.canInvite ? 1 : 0),
      searchValue: m => (m.canInvite ? t('household.canInvite') : ''),
      render: m =>
        m.kind !== 'FAMILY' ? NONE : m.canInvite ? t('household.canInvite') : t('household.no'),
    },
    {
      key: 'car',
      header: t('household.columns.car'),
      sortValue: m => plateOf(m.vehicle),
      searchValue: m => plateOf(m.vehicle),
      render: m =>
        m.vehicle ? (
          <PlateBadge
            size="sm"
            plateLetters={m.vehicle.plateLetters}
            plateNumbers={m.vehicle.plateNumbers}
          />
        ) : (
          NONE
        ),
    },
    {
      key: 'status',
      header: t('household.columns.status'),
      sortValue: m => m.state,
      searchValue: stateText,
      render: m => <Badge tone={STATE_TONE[m.state]}>{stateText(m)}</Badge>,
    },
    {
      key: 'act',
      header: null,
      sortable: false,
      searchValue: () => '',
      render: m => (
        <span className="flex flex-wrap justify-end gap-2">
          {staff && m.state === 'WAITING' ? (
            <>
              <Button size="sm" onClick={() => open('approve', m)}>
                {t('household.approveId')}
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="text-danger"
                onClick={() => open('reject', m)}
              >
                {t('cars.reject')}
              </Button>
            </>
          ) : null}
          {staff && m.kind !== 'FAMILY' && ['ACTIVE', 'EXPIRED'].includes(m.state) ? (
            <Button size="sm" variant="outline" onClick={() => open('approve', m)}>
              {t('household.renew')}
            </Button>
          ) : null}
          {!staff && m.status !== 'REJECTED' ? (
            <Button size="sm" variant="outline" onClick={() => onEdit(m)}>
              {t('household.edit')}
            </Button>
          ) : null}
          {m.status === 'ACTIVE' ? (
            <Button
              size="sm"
              variant="outline"
              loading={busy && !dialog}
              onClick={() =>
                run(
                  () => householdApi.pause(m.id, !m.pausedAt),
                  m.pausedAt ? 'household.resumed' : 'household.paused',
                )
              }
            >
              {t(m.pausedAt ? 'household.resume' : 'household.pause')}
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="outline"
            className="text-danger"
            onClick={() => open('remove', m)}
          >
            {t('household.remove')}
          </Button>
        </span>
      ),
    },
  ];

  const m = dialog?.member;
  const timed = m && m.kind !== 'FAMILY';
  const dialogs = {
    approve: {
      title: t(m?.status === 'ACTIVE' ? 'household.renewTitle' : 'household.approveTitle', {
        name: m?.fullName,
      }),
      description: t(timed ? 'household.approveTimed' : 'household.approveFamily'),
      confirm: t(m?.status === 'ACTIVE' ? 'household.renew' : 'household.approveId'),
      tone: 'primary',
      disabled: timed && !value,
      onConfirm: () =>
        run(() => householdApi.approve(m.id, timed ? { months: value } : {}), 'household.approved'),
      body: timed ? <MonthsSelect value={value} onChange={setValue} /> : null,
    },
    reject: {
      title: t('household.rejectTitle', { name: m?.fullName }),
      description: t('household.rejectBody'),
      confirm: t('cars.reject'),
      disabled: String(value).trim().length < 3,
      onConfirm: () =>
        run(() => householdApi.reject(m.id, String(value).trim()), 'household.rejected'),
      body: (
        <Input
          label={t('requests.reason')}
          required
          maxLength={255}
          value={value}
          onChange={event => setValue(event.target.value)}
        />
      ),
    },
    remove: {
      title: t('household.removeTitle', { name: m?.fullName }),
      description: t('household.removeBody'),
      confirm: t('household.remove'),
      onConfirm: () => run(() => householdApi.remove(m.id), 'household.removed'),
      body: null,
    },
  };
  const d = dialog ? dialogs[dialog.type] : null;

  return (
    <>
      <Input
        aria-label={t('household.search')}
        placeholder={t('household.search')}
        type="search"
        value={query}
        onChange={event => setQuery(event.target.value)}
        className="mb-3"
      />
      <DataTable
        columns={columns}
        rows={members}
        query={query}
        loading={loading}
        error={error}
        onRetry={onRetry}
        empty={t('household.empty')}
      />
      <p className="mt-2 text-xs text-muted">{t('units.sortHint')}</p>
      <ConfirmDialog
        open={Boolean(dialog)}
        onOpenChange={next => (next ? undefined : setDialog(null))}
        title={d?.title}
        description={d?.description}
        confirmLabel={d?.confirm}
        tone={d?.tone ?? 'danger'}
        loading={busy}
        confirmDisabled={Boolean(d?.disabled)}
        onConfirm={d?.onConfirm}
      >
        {d?.body}
      </ConfirmDialog>
    </>
  );
}

export function LimitChips({ members, limits }) {
  const { t } = useTranslation();
  const counts = countsOf(members);
  return (
    <span className="flex flex-wrap gap-2">
      {KINDS.map(kind => (
        <Badge key={kind} tone={counts[kind] >= (limits?.[kind] ?? 0) ? 'warning' : 'brand'}>
          {t(`household.kinds.${kind}`)} {counts[kind]} / {limits?.[kind] ?? NONE}
        </Badge>
      ))}
    </span>
  );
}

export function UnitHousehold({ unit, canManage }) {
  const { t } = useTranslation();
  const [state, setState] = useState({ loading: true, limits: null, members: [], error: null });
  const [adding, setAdding] = useState(null);
  const load = useCallback(async () => {
    try {
      setState({ loading: false, ...(await householdApi.ofUnit(unit.id)), error: null });
    } catch (error) {
      setState(current => ({ ...current, loading: false, error: getErrorMessage(error) }));
    }
  }, [unit.id]);
  useEffect(() => {
    load();
  }, [load]);
  const counts = countsOf(state.members);
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <LimitChips members={state.members} limits={state.limits} />
        {canManage ? (
          <LimitsButton
            fields={KINDS.map(key => ({ key, label: t(`household.kinds.${key}`) }))}
            values={state.limits}
            onSave={async limits => {
              await unitsApi.setLimits(unit.id, limits);
              await load();
            }}
          />
        ) : null}
      </div>
      <HouseholdTable
        members={state.members}
        loading={state.loading}
        error={state.error}
        onRetry={load}
        staff={canManage}
        onChanged={load}
      />
      {state.members.some(m => m.isChild && m.status === 'ACTIVE') ? (
        <div className="mt-4 flex flex-wrap items-center gap-2 text-sm text-muted">
          {t('household.kidCards')}
          {state.members
            .filter(m => m.isChild && m.status === 'ACTIVE')
            .map(m => (
              <Button
                key={m.id}
                size="sm"
                variant="outline"
                onClick={() => printKidCard(m, unit, t)}
              >
                {t('household.printCard', { name: m.fullName })}
              </Button>
            ))}
        </div>
      ) : null}
      {canManage && unit.owner ? (
        <div className="mt-4 flex flex-wrap gap-2">
          {KINDS.map(kind => (
            <Button
              key={kind}
              variant="outline"
              disabled={counts[kind] >= (state.limits?.[kind] ?? 0)}
              onClick={() => setAdding(kind)}
            >
              {t(`household.addTitle.${kind}`)}
            </Button>
          ))}
        </div>
      ) : null}
      {adding ? (
        <MemberForm
          open
          staff
          kind={adding}
          unitId={unit.id}
          cars={unit.cars ?? []}
          onClose={() => setAdding(null)}
          onSaved={load}
        />
      ) : null}
    </>
  );
}

const escapeHtml = value =>
  String(value ?? '').replace(
    /[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
export function printKidCard(member, unit, t) {
  const win = window.open('', '_blank', 'width=420,height=320');
  if (!win) return;
  const owner = unit.owner ? `${unit.owner.firstName} ${unit.owner.lastName}` : '';
  win.document
    .write(`<!doctype html><html dir="${document.documentElement.dir || 'ltr'}"><head><meta charset="utf-8">
<title>${escapeHtml(member.fullName)}</title>
<style>body{font-family:system-ui,sans-serif;margin:16px}.card{width:85.6mm;height:54mm;border:2px solid #1E7A55;border-radius:10px;padding:10px;box-sizing:border-box}
h1{font-size:15px;margin:0 0 6px;color:#0F3D2C}p{margin:3px 0;font-size:12px}.k{color:#555}</style></head><body>
<div class="card"><h1>${escapeHtml(t('household.cardTitle'))}</h1>
<p><b>${escapeHtml(member.fullName)}</b></p>
<p><span class="k">${escapeHtml(t('household.unit'))}:</span> ${escapeHtml(unit.code)}</p>
<p><span class="k">${escapeHtml(t('household.cardParent'))}:</span> ${escapeHtml(owner)}</p>
<p><span class="k">${escapeHtml(t('household.cardIssued'))}:</span> ${escapeHtml(new Date().toLocaleDateString())}</p>
</div><script>window.onload=()=>window.print()</script></body></html>`);
  win.document.close();
}
