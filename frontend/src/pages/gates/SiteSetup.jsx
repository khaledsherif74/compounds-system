import { useState } from 'react';
import { Power, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { sitesApi } from '@/api/sites.api';
import { Button, Card, ConfirmDialog } from '@/components/ui';
import { PERMISSIONS } from '@/constants/permissions';
import { asMessage } from '@/hooks/usePagedList';
import { usePermission } from '@/hooks/usePermission';
import { getErrorMessage } from '@/utils/apiError';
import { buildSitePayload } from '@/utils/sitePayload';
import { adminUrl } from '@/utils/siteHost';
import { SiteForm } from '@/pages/sites/SiteForms';
import { DeleteSiteDialog } from './DeleteSiteDialog';

export function SiteSetup({ site }) {
  const { t } = useTranslation();
  const { can } = usePermission();
  const canManage = can(PERMISSIONS.SITES_MANAGE);
  const [current, setCurrent] = useState(site);
  const [pausing, setPausing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [busy, setBusy] = useState(false);

  const save = async values => {
    const body = buildSitePayload(values, current);
    if (Object.keys(body).length === 0) {
      toast(t('sites.messages.noChanges'));
      return;
    }
    const updated = await asMessage(sitesApi.update(current.id, body));
    setCurrent(updated);
    toast.success(t('sites.messages.updated'));
    if (body.subdomain) window.location.assign(adminUrl());
  };

  const pause = async () => {
    setBusy(true);
    try {
      await sitesApi.update(current.id, { status: 'SUSPENDED' });
      toast.success(t('sites.messages.suspended', { name: current.name }));
      window.location.assign(adminUrl());
    } catch (error) {
      toast.error(getErrorMessage(error));
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card className="p-5">
        <h2 className="mb-3 text-lg font-bold text-ink">{t('gates.setup.title')}</h2>
        {canManage ? (
          <SiteForm site={current} onSubmit={save} />
        ) : (
          <dl className="space-y-2 text-sm">
            <div>
              <dt className="font-semibold text-ink">{t('sites.fields.name')}</dt>
              <dd className="text-muted">{current.name}</dd>
            </div>
            <div>
              <dt className="font-semibold text-ink">{t('sites.fields.subdomain')}</dt>
              <dd className="text-muted" dir="ltr">
                {current.subdomain}
              </dd>
            </div>
          </dl>
        )}
      </Card>
      <Card className="border-danger/40 p-5">
        <h2 className="mb-3 text-lg font-bold text-ink">{t('gates.setup.danger')}</h2>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={!canManage} onClick={() => setPausing(true)}>
            <Power aria-hidden="true" className="size-4" />
            {t('gates.setup.pause')}
          </Button>
          <Button variant="outline" disabled={!canManage} onClick={() => setRemoving(true)}>
            <X aria-hidden="true" className="size-4" />
            {t('gates.setup.delete')}
          </Button>
        </div>
        <p className="mt-3 text-sm font-medium text-danger">{t('gates.setup.ownerOnly')}</p>
      </Card>
      <DeleteSiteDialog site={current} open={removing} onOpenChange={setRemoving} />
      <ConfirmDialog
        open={pausing}
        onOpenChange={setPausing}
        tone="danger"
        title={t('sites.suspend.title', { name: current.name })}
        description={t('sites.suspend.body')}
        confirmLabel={t('gates.setup.pause')}
        loading={busy}
        onConfirm={pause}
      />
    </div>
  );
}
