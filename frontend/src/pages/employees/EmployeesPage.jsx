import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { vehiclesApi } from '@/api/vehicles.api';
import { PlateBadge } from '@/components/common/PlateBadge';
import { FileUpload } from '@/components/common/FileUpload';
import { PageHeader } from '@/components/common/PageHeader';
import { Badge, Button, Card, DataTable, Input, Select } from '@/components/ui';
import { EMPLOYEE_JOBS } from '@/constants/enums';
import { PERMISSIONS } from '@/constants/permissions';
import { useListOptions } from '@/hooks/useListOptions';
import { usePermission } from '@/hooks/usePermission';
import { getErrorMessage } from '@/utils/apiError';
import { PersonCell } from '@/pages/units/UnitsPage';
import { BrandInput, ColourSelect, PlateInputs } from '@/pages/cars/CarFields';
import { PapersButton } from '@/pages/cars/CarsPage';

const NONE = '—';
const OTHER = '__other__';
const EMPTY = {
  name: '',
  job: 'Guard',
  otherJob: '',
  phone: '',
  hours: '',
  plate: { plateLetters: '', plateNumbers: '' },
  brand: '',
  color: '',
  model: '',
  license: { front: '', back: '' },
};

const statusOf = v =>
  v.isActive === false
    ? { key: 'OFF', tone: 'neutral' }
    : v.isBlocked
      ? { key: 'BLOCKED', tone: 'danger' }
      : { key: 'ACTIVE', tone: 'success' };

export default function EmployeesPage() {
  const { t } = useTranslation();
  const { can } = usePermission();
  const canAdd = can(PERMISSIONS.VEHICLES_CREATE_EMPLOYEE);
  const canSetAccess = can(PERMISSIONS.VEHICLES_REVIEW);
  const jobs = useListOptions('employeeJobs', EMPLOYEE_JOBS);
  const [state, setState] = useState({ loading: true, employees: [], error: null });
  const [query, setQuery] = useState('');
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setState(current => ({ ...current, loading: true }));
    try {
      const result = await vehiclesApi.list({ page: 1, limit: 100 });
      setState({
        loading: false,
        employees: result.vehicles.filter(v => v.vehicleType === 'EMPLOYEE'),
        error: null,
      });
    } catch (error) {
      setState(current => ({ ...current, loading: false, error: getErrorMessage(error) }));
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const set = (key, value) => setForm(f => ({ ...f, [key]: value }));
  const job = form.job === OTHER ? form.otherJob.trim() : form.job;

  const add = async event => {
    event.preventDefault();
    const ok =
      form.name.trim().length >= 2 &&
      job &&
      /^01\d{9}$/.test(form.phone) &&
      form.plate.plateLetters.trim() &&
      form.plate.plateNumbers.trim() &&
      form.brand.trim() &&
      form.color.trim() &&
      form.license.front;
    if (!ok) {
      toast.error(t('employees.messages.fill'));
      return;
    }
    setBusy(true);
    try {
      await vehiclesApi.create({
        vehicleType: 'EMPLOYEE',
        employeeName: form.name.trim(),
        employeeType: job,
        employeePhone: form.phone,
        employeeHours: form.hours.trim() || null,
        plateLetters: form.plate.plateLetters.trim(),
        plateNumbers: form.plate.plateNumbers.trim(),
        brand: form.brand.trim(),
        color: form.color.trim(),
        model: form.model.trim() || null,
        licenseImage: form.license.front,
        licenseBackImage: form.license.back || null,
      });
      toast.success(t('employees.messages.added', { name: form.name.trim() }));
      setForm(EMPTY);
      load();
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const access = async (v, body, message) => {
    try {
      await vehiclesApi.setAccess(v.id, body);
      toast.success(message);
      load();
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  };

  const { employees } = state;
  const carText = v => [v.brand, v.model, v.color].filter(Boolean).join(' · ') || NONE;
  const columns = [
    {
      key: 'employee',
      header: t('employees.columns.employee'),
      sortValue: v => v.employeeName,
      searchValue: v => `${v.employeeName} ${v.employeeType} ${v.employeePhone}`,
      render: v => (
        <PersonCell
          person={{ firstName: v.employeeName ?? '', lastName: '' }}
          sub={t(`employees.jobs.${v.employeeType}`, { defaultValue: v.employeeType })}
        />
      ),
    },
    {
      key: 'employeeHours',
      header: t('employees.columns.hours'),
      render: v => v.employeeHours ?? NONE,
    },
    {
      key: 'plate',
      header: t('employees.columns.plate'),
      sortValue: v => `${v.plateLetters} ${v.plateNumbers}`,
      render: v => (
        <PlateBadge size="sm" plateLetters={v.plateLetters} plateNumbers={v.plateNumbers} />
      ),
    },
    {
      key: 'car',
      header: t('employees.columns.car'),
      sortValue: carText,
      searchValue: carText,
      render: carText,
    },
    {
      key: 'status',
      header: t('employees.columns.status'),
      sortValue: v => statusOf(v).key,
      searchValue: v => t(`employees.status.${statusOf(v).key}`),
      render: v => (
        <Badge tone={statusOf(v).tone}>{t(`employees.status.${statusOf(v).key}`)}</Badge>
      ),
    },
    {
      key: 'act',
      header: null,
      sortable: false,
      searchValue: () => '',
      render: v => (
        <span className="flex justify-end gap-2">
          <PapersButton vehicle={v} />
          {canSetAccess ? (
            <>
              <Button
                size="sm"
                variant="outline"
                title={t('employees.blockHint')}
                onClick={() =>
                  access(
                    v,
                    { isBlocked: !v.isBlocked },
                    t(v.isBlocked ? 'cars.messages.unblocked' : 'cars.messages.blocked'),
                  )
                }
              >
                {t(v.isBlocked ? 'employees.unblockCar' : 'employees.blockCar')}
              </Button>
              <Button
                size="sm"
                variant="outline"
                title={t('employees.offHint')}
                onClick={() =>
                  access(
                    v,
                    { isActive: v.isActive === false },
                    t(v.isActive === false ? 'employees.messages.on' : 'employees.messages.off', {
                      name: v.employeeName,
                    }),
                  )
                }
              >
                {t(v.isActive === false ? 'employees.turnOn' : 'employees.turnOff')}
              </Button>
            </>
          ) : null}
        </span>
      ),
    },
  ];

  return (
    <>
      <PageHeader title={t('employees.title')} description={t('employees.subtitle')} />
      <div className="space-y-5">
        <p className="rounded-xl bg-info-soft px-4 py-3 text-sm font-semibold text-info-fg">
          {t('employees.notHr')}
        </p>

        <div className="grid gap-4 sm:grid-cols-3">
          {[
            ['employees', employees.length],
            ['blocked', employees.filter(v => v.isBlocked).length],
            ['off', employees.filter(v => v.isActive === false).length],
          ].map(([key, value]) => (
            <Card key={key} className="p-4">
              <p className="text-sm font-semibold text-muted">{t(`employees.cards.${key}`)}</p>
              <p className="mt-1 text-3xl font-extrabold text-ink">{value}</p>
            </Card>
          ))}
        </div>

        {canAdd ? (
          <Card className="p-5">
            <h2 className="mb-3 text-lg font-bold text-ink">{t('employees.add')}</h2>
            <form noValidate onSubmit={add} className="space-y-5">
              <fieldset className="grid gap-4 md:grid-cols-2">
                <legend className="mb-2 text-xs font-extrabold uppercase tracking-wide text-muted">
                  {t('employees.person')}
                </legend>
                <Input
                  id="employee-name"
                  label={t('employees.fields.name')}
                  required
                  maxLength={100}
                  value={form.name}
                  onChange={e => set('name', e.target.value)}
                />
                <div className="space-y-2">
                  <Select
                    label={t('employees.fields.job')}
                    required
                    value={form.job}
                    onChange={e => set('job', e.target.value)}
                    options={[
                      ...jobs.values.map(value => ({
                        value,
                        label: t(`employees.jobs.${value}`, { defaultValue: value }),
                      })),
                      ...(jobs.showOther ? [{ value: OTHER, label: t('units.otherType') }] : []),
                    ]}
                  />
                  {form.job === OTHER ? (
                    <Input
                      aria-label={t('employees.otherJob')}
                      placeholder={t('employees.otherJob')}
                      maxLength={50}
                      value={form.otherJob}
                      onChange={e => set('otherJob', e.target.value)}
                    />
                  ) : null}
                </div>
                <Input
                  label={t('employees.fields.phone')}
                  required
                  dir="ltr"
                  inputMode="tel"
                  maxLength={11}
                  value={form.phone}
                  onChange={e => set('phone', e.target.value.replace(/\D/g, ''))}
                />
                <Input
                  label={t('employees.fields.hours')}
                  hint={t('employees.hoursHint')}
                  placeholder={t('employees.hoursPh')}
                  maxLength={100}
                  value={form.hours}
                  onChange={e => set('hours', e.target.value)}
                />
              </fieldset>
              <fieldset className="grid gap-4 md:grid-cols-2">
                <legend className="mb-2 text-xs font-extrabold uppercase tracking-wide text-muted">
                  {t('employees.car')}
                </legend>
                <div className="md:col-span-2">
                  <PlateInputs value={form.plate} onChange={plate => set('plate', plate)} />
                </div>
                <BrandInput required value={form.brand} onChange={v => set('brand', v)} />
                <ColourSelect required value={form.color} onChange={v => set('color', v)} />
                <Input
                  label={t('employees.fields.model')}
                  placeholder={t('employees.modelPh')}
                  maxLength={50}
                  value={form.model}
                  onChange={e => set('model', e.target.value)}
                />
                <div className="grid gap-3 sm:grid-cols-2 md:col-span-2">
                  {['front', 'back'].map(side => (
                    <FileUpload
                      key={side}
                      kind="license"
                      required={side === 'front'}
                      hint={side === 'back' ? t('owners.new.optional') : undefined}
                      label={t(`cars.license.${side}`)}
                      value={form.license[side]}
                      onChange={key => set('license', { ...form.license, [side]: key })}
                    />
                  ))}
                </div>
              </fieldset>
              <div className="flex flex-wrap items-center gap-3">
                <Button type="submit" loading={busy}>
                  <Plus aria-hidden="true" className="size-4" />
                  {t('employees.addBoth')}
                </Button>
                <span className="text-sm text-muted">{t('employees.approvedAtOnce')}</span>
              </div>
            </form>
          </Card>
        ) : null}

        <Card className="p-5">
          <h2 className="mb-3 text-lg font-bold text-ink">{t('employees.allTitle')}</h2>
          <Input
            aria-label={t('employees.search')}
            placeholder={t('employees.search')}
            type="search"
            value={query}
            onChange={e => setQuery(e.target.value)}
            className="mb-3"
          />
          <DataTable
            columns={columns}
            rows={employees}
            query={query}
            loading={state.loading}
            error={state.error}
            onRetry={load}
            empty={t('employees.empty')}
          />
          <p className="mt-2 text-xs text-muted">{t('units.sortHint')}</p>
        </Card>
      </div>
    </>
  );
}
