import { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { useTranslation } from 'react-i18next';
import { apiClient, data as unwrap } from '@/api/axiosClient';
import { PageHeader } from '@/components/common/PageHeader';
import { Alert, Button, Card } from '@/components/ui';
import { appIdCode, loadAppId, saveAppId, windowOf } from '@/utils/appId';

export default function AppIdPage() {
  const { t } = useTranslation();
  const [info, setInfo] = useState(loadAppId);
  const [offline, setOffline] = useState(false);
  const [code, setCode] = useState('');
  const [now, setNow] = useState(Date.now());

  const refresh = async () => {
    try {
      const fresh = await apiClient.get('/app-id').then(unwrap);
      saveAppId(fresh);
      setInfo(fresh);
      setOffline(false);
    } catch {
      setOffline(true);
    }
  };
  useEffect(() => {
    refresh();
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const minute = info ? windowOf(now, info.period) : null;
  useEffect(() => {
    if (!info) return;
    let live = true;
    appIdCode(info, now).then(next => live && setCode(next));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [info, minute]);

  const left = info ? info.period - (Math.floor(now / 1000) % info.period) : 0;

  return (
    <>
      <PageHeader title={t('appId.title')} description={t('appId.subtitle')} />
      {offline ? (
        <Alert tone="info" className="mb-4">
          <span className="flex flex-wrap items-center justify-between gap-2">
            {t(info ? 'appId.offline' : 'appId.offlineNone')}
            <Button size="sm" variant="outline" onClick={refresh}>
              {t('appId.retry')}
            </Button>
          </span>
        </Alert>
      ) : null}
      {info ? (
        <Card className="mx-auto max-w-sm p-6 text-center">
          <p className="text-lg font-bold text-ink">{info.name}</p>
          <p className="mb-4 text-sm text-muted">
            {[t(`roles.${info.role}`), ...info.units].filter(Boolean).join(' · ')}
          </p>
          {info.hasAccess ? null : (
            <Alert tone="warning" className="mb-4 text-start">
              {info.reason}
            </Alert>
          )}
          <div className="mx-auto w-fit rounded-lg bg-white p-3">
            {code ? (
              <QRCodeSVG
                value={code}
                size={232}
                level="M"
                marginSize={2}
                title={t('appId.qrTitle')}
              />
            ) : (
              <div className="size-[232px]" />
            )}
          </div>
          <p className="mt-4 text-sm text-muted" aria-live="off">
            {t('appId.changesIn', { seconds: left })}
          </p>
          <p className="mt-2 text-xs text-muted">{t('appId.hint')}</p>
        </Card>
      ) : null}
    </>
  );
}
