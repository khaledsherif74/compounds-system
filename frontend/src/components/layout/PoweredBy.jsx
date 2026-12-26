import { useTranslation } from 'react-i18next';

export function PoweredBy() {
  const { t } = useTranslation();
  return (
    <footer className="border-t border-line px-4 py-3 text-center text-xs text-muted print:hidden">
      {t('app.poweredBy')}{' '}
      <bdi lang="en" className="font-semibold text-ink">
        Elhelb Smart Solutions
      </bdi>
    </footer>
  );
}
