import { useMemo, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { PersonFields } from '@/components/forms/PersonFields';
import { X } from 'lucide-react';
import { Alert, Button, Checkbox, Input, Select } from '@/components/ui';
import { fieldError } from '@/utils/formErrors';
import { ADMIN_LEVELS, buildTeamSchema } from '@/validations/team.schema';

const valuesFrom = (member, levelPermissions) => ({
  firstName: member?.firstName ?? '',
  lastName: member?.lastName ?? '',
  username: member?.username ?? '',
  phone: member?.phone ?? '',
  email: member?.email ?? '',
  password: '',
  adminLevel: member?.adminLevel ?? 'SUPPORT',
  allSites: Boolean(member?.allSites),
  siteIds: member?.siteIds ?? [],
  adminPermissions: member?.permissions ?? levelPermissions?.SUPPORT ?? [],
});

function PermissionPicker({ grantable, value, onChange }) {
  const { t } = useTranslation();
  const groups = {};
  grantable.forEach(p => (groups[p.split(':')[0]] ??= []).push(p));
  const set = (p, on) => onChange(on ? [...value, p] : value.filter(x => x !== p));
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium text-ink">
        {t('team.fields.permissions')}
      </legend>
      <div className="grid gap-3 rounded-md border border-line p-3 sm:grid-cols-2">
        {Object.entries(groups).map(([group, perms]) => (
          <div key={group}>
            <p className="mb-1 text-xs font-bold text-muted">{t(`team.permGroups.${group}`)}</p>
            <div className="space-y-1">
              {perms.map(p => (
                <Checkbox
                  key={p}
                  label={t(`team.permActions.${p.split(':')[1]}`)}
                  checked={value.includes(p)}
                  onCheckedChange={checked => set(p, checked === true)}
                />
              ))}
            </div>
          </div>
        ))}
      </div>
    </fieldset>
  );
}

function SitePicker({ sites, value, onChange, error }) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const matches = q
    ? sites
        .filter(site => !value.includes(site.id) && site.name.toLowerCase().includes(q))
        .slice(0, 8)
    : [];
  const nameOf = id => sites.find(site => site.id === id)?.name ?? id;
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium text-ink">{t('team.fields.sites')}</legend>
      <div className="mb-2 flex flex-wrap gap-2">
        {value.map(id => (
          <span
            key={id}
            className="inline-flex items-center gap-1.5 rounded-full bg-primary-soft px-3 py-1 text-sm font-semibold text-primary-ink"
          >
            {nameOf(id)}
            <button
              type="button"
              aria-label={t('team.removeSite', { name: nameOf(id) })}
              onClick={() => onChange(value.filter(x => x !== id))}
            >
              <X aria-hidden="true" className="size-3.5" />
            </button>
          </span>
        ))}
      </div>
      <Input
        aria-label={t('team.typeSite')}
        placeholder={t('team.typeSite')}
        hint={t('team.addMany')}
        value={query}
        onChange={event => setQuery(event.target.value)}
      />
      {matches.length ? (
        <ul className="mt-1 rounded-md border border-line bg-surface shadow-sm">
          {matches.map(site => (
            <li key={site.id}>
              <button
                type="button"
                className="w-full px-3 py-2 text-start text-sm hover:bg-subtle"
                onClick={() => {
                  onChange([...value, site.id]);
                  setQuery('');
                }}
              >
                {site.name}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {error ? (
        <p role="alert" className="mt-1.5 text-xs text-danger">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}

export function TeamForm({ member, sites, grantable = [], levelPermissions, onSubmit, onCancel }) {
  const { t } = useTranslation();
  const isEdit = Boolean(member);
  const [serverError, setServerError] = useState(null);
  const schema = useMemo(() => buildTeamSchema(isEdit), [isEdit]);
  const {
    register,
    handleSubmit,
    watch,
    control,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: valuesFrom(member, levelPermissions),
  });

  const isOwnerLevel = watch('adminLevel') === 'OWNER';
  const allSites = watch('allSites');

  const submit = async values => {
    setServerError(null);
    try {
      await onSubmit(values);
    } catch (message) {
      setServerError(message);
    }
  };

  return (
    <form noValidate onSubmit={handleSubmit(submit)} className="space-y-4">
      {serverError ? <Alert tone="danger">{serverError}</Alert> : null}
      <PersonFields
        register={register}
        errors={errors}
        passwordRequired={!isEdit}
        passwordHint={isEdit ? t('users.hints.passwordKeep') : t('team.hints.password')}
      />
      <Select
        label={t('team.fields.level')}
        required
        options={ADMIN_LEVELS.map(value => ({ value, label: t(`team.levels.${value}`) }))}
        error={fieldError(t, errors.adminLevel)}
        {...register('adminLevel', {
          onChange: event =>
            setValue('adminPermissions', levelPermissions?.[event.target.value] ?? []),
        })}
      />
      {isOwnerLevel ? (
        <p className="text-sm text-muted">{t('team.hints.ownerAllSites')}</p>
      ) : (
        <>
          <Controller
            name="allSites"
            control={control}
            render={({ field }) => (
              <Checkbox
                label={t('team.fields.allSites')}
                checked={field.value}
                onCheckedChange={checked => field.onChange(checked === true)}
              />
            )}
          />
          {allSites ? null : (
            <Controller
              name="siteIds"
              control={control}
              render={({ field }) => (
                <SitePicker
                  sites={sites}
                  value={field.value}
                  onChange={field.onChange}
                  error={fieldError(t, errors.siteIds)}
                />
              )}
            />
          )}
          {grantable.length ? (
            <Controller
              name="adminPermissions"
              control={control}
              render={({ field }) => (
                <PermissionPicker
                  grantable={grantable}
                  value={field.value}
                  onChange={field.onChange}
                />
              )}
            />
          ) : null}
        </>
      )}
      {onCancel ? (
        <div className="sticky bottom-0 -mx-5 -mb-4 flex justify-end gap-2 border-t border-line bg-surface px-5 py-3">
          <Button variant="outline" onClick={onCancel} disabled={isSubmitting}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" loading={isSubmitting}>
            {isEdit ? t('common.save') : t('team.createSubmit')}
          </Button>
        </div>
      ) : (
        <Button type="submit" loading={isSubmitting}>
          {t('team.createSubmit')}
        </Button>
      )}
    </form>
  );
}
