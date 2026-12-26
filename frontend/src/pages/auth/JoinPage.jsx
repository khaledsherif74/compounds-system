import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';
import { ownerSignupsApi } from '@/api/ownerSignups.api';
import { Alert, Button, Input, PasswordInput, Skeleton } from '@/components/ui';
import { ROUTES } from '@/constants/routes';
import { getErrorMessage } from '@/utils/apiError';

const EMPTY = { firstName: '', lastName: '', phone: '', email: '', unitCode: '', password: '', confirm: '' };

export default function JoinPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { token } = useParams();
  const [link, setLink] = useState({ siteName: null, error: null });
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    ownerSignupsApi
      .openLink(token)
      .then(({ siteName }) => setLink({ siteName, error: null }))
      .catch(e => setLink({ siteName: null, error: getErrorMessage(e) }));
  }, [token]);

  const field = key => ({
    value: form[key],
    onChange: event => setForm(f => ({ ...f, [key]: event.target.value })),
  });

  const submit = async event => {
    event.preventDefault();
    const { confirm, ...body } = form;
    for (const key of ['firstName', 'lastName', 'email', 'unitCode']) body[key] = body[key].trim();
    if (body.firstName.length < 2 || body.lastName.length < 2 || !/^01\d{9}$/.test(body.phone) || !body.unitCode)
      return setError(t('join.fill'));
    if (body.password.length < 8) return setError(t('validation.passwordMin'));
    if (body.password !== confirm) return setError(t('validation.passwordMatch'));
    setError(null);
    setBusy(true);
    try {
      await ownerSignupsApi.signUp(token, body);
      setSent(true);
    } catch (e) {
      setError(getErrorMessage(e));
    }
    return setBusy(false);
  };

  if (link.error)
    return (
      <Alert tone="danger" title={t('join.badLink')}>
        {link.error}
      </Alert>
    );
  if (!link.siteName) return <Skeleton className="h-80" />;
  if (sent)
    return (
      <div>
        <Alert tone="success" title={t('join.sentTitle')}>
          {t('join.sentBody')}
        </Alert>
        <Button variant="outline" className="mt-5 w-full" onClick={() => navigate(ROUTES.LOGIN)}>
          {t('auth.backToLogin')}
        </Button>
      </div>
    );

  return (
    <div>
      <h1 className="text-2xl font-semibold text-ink">{t('join.title')}</h1>
      <p className="mt-1 text-sm text-muted">{t('join.subtitle', { site: link.siteName })}</p>
      <form noValidate onSubmit={submit} className="mt-6 space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label={t('users.fields.firstName')} required maxLength={50} autoComplete="given-name" {...field('firstName')} />
          <Input label={t('users.fields.lastName')} required maxLength={50} autoComplete="family-name" {...field('lastName')} />
        </div>
        <Input
          label={t('users.fields.phone')}
          hint={t('join.phoneHint')}
          required
          dir="ltr"
          inputMode="tel"
          autoComplete="tel"
          maxLength={11}
          value={form.phone}
          onChange={event => setForm(f => ({ ...f, phone: event.target.value.replace(/\D/g, '') }))}
        />
        <Input
          label={t('users.fields.email')}
          hint={t('owners.new.optional')}
          type="email"
          dir="ltr"
          autoComplete="email"
          maxLength={150}
          {...field('email')}
        />
        <Input label={t('join.unit')} hint={t('join.unitHint')} required dir="ltr" maxLength={20} {...field('unitCode')} />
        <PasswordInput label={t('join.password')} required autoComplete="new-password" maxLength={72} {...field('password')} />
        <PasswordInput label={t('auth.confirmPassword')} required autoComplete="new-password" maxLength={72} {...field('confirm')} />
        {error ? <Alert tone="danger">{error}</Alert> : null}
        <Button type="submit" size="lg" className="w-full" loading={busy}>
          {t('join.submit')}
        </Button>
      </form>
    </div>
  );
}
