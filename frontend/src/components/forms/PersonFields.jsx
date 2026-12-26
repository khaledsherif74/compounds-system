import { useTranslation } from 'react-i18next';
import { Input, PasswordInput } from '@/components/ui';
import { fieldError } from '@/utils/formErrors';

export function PersonFields({
  register,
  errors = {},
  prefix = '',
  passwordHint,
  passwordRequired = true,
}) {
  const { t } = useTranslation();
  const err = name => fieldError(t, errors[name]);
  const field = name => register(`${prefix}${name}`);

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          label={t('users.fields.firstName')}
          required
          maxLength={50}
          error={err('firstName')}
          {...field('firstName')}
        />
        <Input
          label={t('users.fields.lastName')}
          required
          maxLength={50}
          error={err('lastName')}
          {...field('lastName')}
        />
      </div>
      <Input
        label={t('users.fields.username')}
        required
        dir="ltr"
        autoCapitalize="none"
        maxLength={50}
        error={err('username')}
        {...field('username')}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          label={t('users.fields.phone')}
          hint={t('users.hints.phone')}
          required
          dir="ltr"
          inputMode="tel"
          maxLength={11}
          error={err('phone')}
          {...field('phone')}
        />
        <Input
          label={t('users.fields.email')}
          type="email"
          dir="ltr"
          error={err('email')}
          {...field('email')}
        />
      </div>
      <PasswordInput
        label={t('users.fields.password')}
        hint={passwordHint}
        required={passwordRequired}
        dir="ltr"
        autoComplete="new-password"
        error={err('password')}
        {...field('password')}
      />
    </>
  );
}
