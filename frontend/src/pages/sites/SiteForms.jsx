import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { PersonFields } from '@/components/forms/PersonFields';
import { Alert, Button, Checkbox, Input, Select } from '@/components/ui';
import { ROLES, SITE_ROLES } from '@/constants/roles';
import { fieldError } from '@/utils/formErrors';
import { siteAddress } from '@/utils/siteHost';
import { linkMemberSchema, siteSchema } from '@/validations/site.schema';

const EMPTY_MANAGER = {
  firstName: '',
  lastName: '',
  username: '',
  phone: '',
  email: '',
  password: '',
};

function FormFooter({ onCancel, busy, submitLabel }) {
  const { t } = useTranslation();
  if (!onCancel) {
    return (
      <Button type="submit" loading={busy}>
        {submitLabel}
      </Button>
    );
  }
  return (
    <div className="sticky bottom-0 -mx-5 -mb-4 flex justify-end gap-2 border-t border-line bg-surface px-5 py-3">
      <Button variant="outline" onClick={onCancel} disabled={busy}>
        {t('common.cancel')}
      </Button>
      <Button type="submit" loading={busy}>
        {submitLabel}
      </Button>
    </div>
  );
}

const useServerError = onSubmit => {
  const [serverError, setServerError] = useState(null);
  const submit = async values => {
    setServerError(null);
    try {
      await onSubmit(values);
    } catch (message) {
      setServerError(message);
    }
  };
  return [serverError, submit];
};

export function SiteForm({ site, onSubmit, onCancel, children }) {
  const { t } = useTranslation();
  const [serverError, submit] = useServerError(onSubmit);
  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(siteSchema),
    defaultValues: {
      name: site?.name ?? '',
      subdomain: site?.subdomain ?? '',
      withManager: false,
      manager: EMPTY_MANAGER,
    },
  });
  const withManager = watch('withManager');

  return (
    <form noValidate onSubmit={handleSubmit(submit)} className="space-y-4">
      {serverError ? <Alert tone="danger">{serverError}</Alert> : null}
      <Input
        label={t('sites.fields.name')}
        required
        maxLength={100}
        error={fieldError(t, errors.name)}
        {...register('name')}
      />
      <div className="flex items-start gap-2" dir="ltr">
        <span className="mt-8 text-sm text-muted">{siteAddress('')}</span>
        <Input
          label={t('sites.fields.subdomain')}
          required
          autoCapitalize="none"
          maxLength={30}
          className="flex-1"
          error={fieldError(t, errors.subdomain)}
          {...register('subdomain')}
        />
      </div>
      {site ? null : (
        <>
          <Checkbox
            label={t('sites.withManager')}
            description={t('sites.hints.withManager')}
            checked={withManager}
            onCheckedChange={checked => setValue('withManager', checked === true)}
          />
          {withManager ? (
            <fieldset className="space-y-4 rounded-md border border-line p-4">
              <legend className="px-1 text-sm font-medium text-ink">
                {t('sites.managerTitle')}
              </legend>
              <PersonFields
                register={register}
                errors={errors.manager}
                prefix="manager."
                passwordRequired={false}
                passwordHint={t('sites.hints.password')}
              />
            </fieldset>
          ) : null}
        </>
      )}
      {children}
      <FormFooter
        onCancel={onCancel}
        busy={isSubmitting}
        submitLabel={site ? t('common.save') : t('sites.createSubmit')}
      />
    </form>
  );
}

export function LinkMemberForm({ onSubmit, onCancel }) {
  const { t } = useTranslation();
  const [serverError, submit] = useServerError(onSubmit);
  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(linkMemberSchema),
    defaultValues: { identifier: '', role: ROLES.OWNER, unitCode: '' },
  });
  const isOwner = watch('role') === ROLES.OWNER;

  return (
    <form noValidate onSubmit={handleSubmit(submit)} className="space-y-4">
      {serverError ? <Alert tone="danger">{serverError}</Alert> : null}
      <Input
        label={t('sites.fields.identifier')}
        hint={t('sites.hints.identifier')}
        required
        dir="ltr"
        autoCapitalize="none"
        error={fieldError(t, errors.identifier)}
        {...register('identifier')}
      />
      <Select
        label={t('users.fields.role')}
        required
        options={SITE_ROLES.map(value => ({ value, label: t(`roles.${value}`) }))}
        error={fieldError(t, errors.role)}
        {...register('role')}
      />
      {isOwner ? (
        <Input
          label={t('users.fields.unitCode')}
          required
          maxLength={10}
          error={fieldError(t, errors.unitCode)}
          {...register('unitCode')}
        />
      ) : null}
      <FormFooter onCancel={onCancel} busy={isSubmitting} submitLabel={t('sites.link')} />
    </form>
  );
}
