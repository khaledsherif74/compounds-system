import { useState } from 'react';
import { Car, Plus, Trash2, Users } from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { householdApi } from '@/api/household.api';
import { usersApi } from '@/api/users.api';
import { vehiclesApi } from '@/api/vehicles.api';
import { FileUpload } from '@/components/common/FileUpload';
import { OwnerSelect } from '@/components/forms/OwnerSelect';
import { Button, ConfirmDialog, Drawer, Input, Select } from '@/components/ui';
import { getErrorMessage } from '@/utils/apiError';
import { BrandInput, ColourSelect, PlateInputs } from '@/pages/cars/CarFields';
import { MemberForm, RELATIONS } from '@/pages/household/HouseholdParts';

const PHONE = /^01\d{9}$/;
const EMPTY = { name: '', phone: '', email: '', unitId: '' };
const NEW_FAMILY = { fullName: '', relation: '', phone: '', idFront: '' };
const NEW_CAR = {
  plate: { plateLetters: '', plateNumbers: '' },
  brand: '',
  color: '',
  license: { front: '', back: '' },
};

export const splitName = full => {
  const parts = full.trim().split(/\s+/);
  return { firstName: parts[0] ?? '', lastName: parts.slice(1).join(' ') };
};
const personName = p => (p ? `${p.firstName} ${p.lastName}` : '');
const unitMatches = (u, q) => `${u.code} ${personName(u.owner)}`.toLowerCase().includes(q);

// A row counts only once something was typed in it; a started row must be complete.
const familyStarted = f => Boolean(f.fullName.trim() || f.phone || f.relation || f.idFront);
const familyOk = f =>
  f.fullName.trim().length >= 3 && f.relation && PHONE.test(f.phone) && f.idFront;
const carStarted = c =>
  Boolean(
    c.plate.plateLetters || c.plate.plateNumbers || c.brand.trim() || c.color.trim() || c.license.front,
  );
const carOk = c =>
  c.plate.plateLetters.trim() && c.plate.plateNumbers.trim() && c.license.front;

function Section({ icon: Icon, title, hint, children, onAdd, addLabel }) {
  return (
    <fieldset className="space-y-3 rounded-md border border-line p-4">
      <legend className="flex items-center gap-2 px-1 text-sm font-bold text-ink">
        <Icon aria-hidden="true" className="size-4" />
        {title}
      </legend>
      <p className="text-xs text-muted">{hint}</p>
      {children}
      <Button variant="outline" size="sm" onClick={onAdd}>
        <Plus aria-hidden="true" className="size-4" />
        {addLabel}
      </Button>
    </fieldset>
  );
}

function RemoveRow({ label, onClick }) {
  return (
    <Button variant="ghost" size="sm" className="text-danger" onClick={onClick}>
      <Trash2 aria-hidden="true" className="size-4" />
      {label}
    </Button>
  );
}

// The form state lives outside the drawer, so closing it by mistake keeps what was typed.
export function AddOwnerForm({ open, onClose, units, onSaved }) {
  const { t } = useTranslation();
  const [form, setForm] = useState(EMPTY);
  const [family, setFamily] = useState([]);
  const [cars, setCars] = useState([]);
  const [busy, setBusy] = useState(false);
  const [taken, setTaken] = useState(null);
  const [coOwner, setCoOwner] = useState(null);
  const unit = units.find(u => u.id === form.unitId);
  const set = patch => setForm(f => ({ ...f, ...patch }));
  const setRow = (setList, i, patch) =>
    setList(list => list.map((row, j) => (j === i ? { ...row, ...patch } : row)));
  const dropRow = (setList, i) => setList(list => list.filter((_, j) => j !== i));

  const pickUnit = unitId => {
    const picked = units.find(u => u.id === unitId);
    if (picked?.owner) setTaken(picked);
    else set({ unitId });
  };

  const submit = async event => {
    event.preventDefault();
    const { firstName, lastName } = splitName(form.name);
    if (firstName.length < 2 || lastName.length < 2 || !PHONE.test(form.phone) || !unit) {
      toast.error(t('owners.messages.fill'));
      return;
    }
    const familyRows = family.filter(familyStarted);
    const carRows = cars.filter(carStarted);
    if (!familyRows.every(familyOk) || !carRows.every(carOk)) {
      toast.error(t('owners.extras.incomplete'));
      return;
    }
    setBusy(true);
    try {
      const created = await usersApi.create({
        firstName,
        lastName,
        username: form.phone,
        phone: form.phone,
        email: form.email.trim() || null,
        role: 'OWNER',
        unitCode: unit.code,
      });
      toast.success(t('owners.messages.created', { name: form.name.trim() }));
      const ownerId = created?.data?.user?.id;
      // the owner exists now, so a failed extra is reported and can be added from the unit page
      const report = (label, error) =>
        toast.error(`${label}: ${getErrorMessage(error)}`, { duration: 10000 });
      for (const f of familyRows) {
        await householdApi
          .add({
            unitId: unit.id,
            kind: 'FAMILY',
            fullName: f.fullName.trim(),
            relation: f.relation,
            phone: f.phone,
            idFront: f.idFront,
          })
          .catch(error => report(f.fullName, error));
      }
      for (const c of carRows) {
        await vehiclesApi
          .create({
            plateLetters: c.plate.plateLetters.trim(),
            plateNumbers: c.plate.plateNumbers.trim(),
            brand: c.brand.trim() || null,
            color: c.color.trim() || null,
            ownerId,
            licenseImage: c.license.front,
            licenseBackImage: c.license.back || null,
          })
          .catch(error => report(`${c.plate.plateLetters} ${c.plate.plateNumbers}`, error));
      }
      setForm(EMPTY);
      setFamily([]);
      setCars([]);
      onSaved();
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Drawer
        size="lg"
        open={open}
        onOpenChange={next => (next ? undefined : onClose())}
        title={t('owners.new.title')}
      >
        <form noValidate onSubmit={submit} className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              id="owner-name"
              label={t('owners.new.name')}
              required
              maxLength={100}
              value={form.name}
              onChange={event => set({ name: event.target.value })}
            />
            <Input
              label={t('owners.new.phone')}
              hint={t('owners.new.phoneHint')}
              required
              dir="ltr"
              inputMode="tel"
              maxLength={11}
              value={form.phone}
              onChange={event => set({ phone: event.target.value.replace(/\D/g, '') })}
            />
            <Input
              label={t('owners.new.email')}
              hint={t('owners.new.optional')}
              type="email"
              dir="ltr"
              value={form.email}
              onChange={event => set({ email: event.target.value })}
            />
            <OwnerSelect
              owners={units}
              value={form.unitId}
              onChange={pickUnit}
              label={t('owners.new.unit')}
              hint={t('owners.new.unitHint')}
              placeholder={t('owners.typeUnit')}
              required
              labelOf={u => u?.code ?? ''}
              subOf={u => (u.owner ? personName(u.owner) : t('owners.new.emptyUnit'))}
              matchOf={unitMatches}
            />
          </div>

          <Section
            icon={Users}
            title={t('owners.extras.familyTitle')}
            hint={t('owners.extras.optionalHint')}
            onAdd={() => setFamily(list => [...list, NEW_FAMILY])}
            addLabel={t('owners.extras.family')}
          >
            {family.map((f, i) => (
              <div key={i} className="grid gap-3 rounded-md bg-subtle p-3 sm:grid-cols-2">
                <Input
                  label={t('household.fields.fullName')}
                  required
                  maxLength={100}
                  value={f.fullName}
                  onChange={event => setRow(setFamily, i, { fullName: event.target.value })}
                />
                <Select
                  label={t('household.fields.relation')}
                  required
                  value={f.relation}
                  placeholder={t('household.fields.relation')}
                  onChange={event => setRow(setFamily, i, { relation: event.target.value })}
                  options={RELATIONS.map(r => ({ value: r, label: t(`household.relations.${r}`) }))}
                />
                <Input
                  label={t('owners.new.phone')}
                  required
                  dir="ltr"
                  inputMode="tel"
                  maxLength={11}
                  value={f.phone}
                  onChange={event =>
                    setRow(setFamily, i, { phone: event.target.value.replace(/\D/g, '') })
                  }
                />
                <FileUpload
                  kind="papers"
                  required
                  label={t('household.fields.idFront')}
                  value={f.idFront}
                  onChange={key => setRow(setFamily, i, { idFront: key })}
                />
                <div className="sm:col-span-2">
                  <RemoveRow
                    label={t('owners.extras.remove')}
                    onClick={() => dropRow(setFamily, i)}
                  />
                </div>
              </div>
            ))}
          </Section>

          <Section
            icon={Car}
            title={t('owners.extras.carsTitle')}
            hint={t('owners.extras.optionalHint')}
            onAdd={() => setCars(list => [...list, NEW_CAR])}
            addLabel={t('owners.extras.car')}
          >
            {cars.map((c, i) => (
              <div key={i} className="space-y-3 rounded-md bg-subtle p-3">
                <PlateInputs value={c.plate} onChange={plate => setRow(setCars, i, { plate })} />
                <div className="grid gap-3 sm:grid-cols-2">
                  <BrandInput value={c.brand} onChange={brand => setRow(setCars, i, { brand })} />
                  <ColourSelect value={c.color} onChange={color => setRow(setCars, i, { color })} />
                  {['front', 'back'].map(side => (
                    <FileUpload
                      key={side}
                      kind="license"
                      required={side === 'front'}
                      hint={side === 'back' ? t('owners.new.optional') : undefined}
                      label={t(`cars.license.${side}`)}
                      value={c.license[side]}
                      onChange={key =>
                        setRow(setCars, i, { license: { ...c.license, [side]: key } })
                      }
                    />
                  ))}
                </div>
                <RemoveRow label={t('owners.extras.remove')} onClick={() => dropRow(setCars, i)} />
              </div>
            ))}
          </Section>

          <Button type="submit" loading={busy}>
            <Plus aria-hidden="true" className="size-4" />
            {t('owners.add')}
          </Button>
        </form>
      </Drawer>

      <ConfirmDialog
        open={Boolean(taken)}
        onOpenChange={next => (next ? undefined : setTaken(null))}
        tone="primary"
        title={t('owners.coOwner.title', { unit: taken?.code ?? '' })}
        description={t('owners.coOwner.body', {
          unit: taken?.code ?? '',
          owner: personName(taken?.owner),
        })}
        confirmLabel={t('owners.coOwner.yes')}
        cancelLabel={t('owners.coOwner.no')}
        onConfirm={() => {
          setCoOwner(taken);
          setTaken(null);
        }}
      />

      {coOwner ? (
        <MemberForm
          open
          onClose={() => setCoOwner(null)}
          kind="FAMILY"
          unitId={coOwner.id}
          staff
          initial={{
            fullName: form.name.trim(),
            phone: form.phone,
            email: form.email.trim(),
            relation: 'OTHER',
            canInvite: true,
          }}
          onSaved={() => {
            setForm(EMPTY);
            onSaved();
          }}
        />
      ) : null}
    </>
  );
}
