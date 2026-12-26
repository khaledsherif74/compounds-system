import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Input } from '@/components/ui';
import { siteAddress, siteUrl } from '@/utils/siteHost';
import { SUBDOMAIN_PATTERN } from '@/validations/site.schema';

export default function OpenCompoundPage() {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [error, setError] = useState(null);

  const open = event => {
    event.preventDefault();
    const slug = name.trim().toLowerCase();
    if (SUBDOMAIN_PATTERN.test(slug)) window.location.assign(siteUrl(slug));
    else setError(t('auth.openCompound.invalid'));
  };

  return (
    <div>
      <h1 className="text-2xl font-semibold text-ink">{t('auth.openCompound.title')}</h1>
      <p className="mt-1 text-sm text-muted">
        {t('auth.openCompound.subtitle')} <bdi dir="ltr">{siteAddress('ethmar')}</bdi>
      </p>
      <form noValidate onSubmit={open} className="mt-6 space-y-4">
        <Input
          label={t('auth.openCompound.name')}
          autoCapitalize="none"
          dir="ltr"
          required
          error={error}
          value={name}
          onChange={event => {
            setName(event.target.value);
            setError(null);
          }}
        />
        <Button type="submit" size="lg" className="w-full">
          {t('auth.openCompound.open')}
        </Button>
      </form>
    </div>
  );
}
