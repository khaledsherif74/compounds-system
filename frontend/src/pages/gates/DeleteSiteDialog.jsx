import { useState } from 'react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { sitesApi } from '@/api/sites.api';
import { ConfirmDialog, Input } from '@/components/ui';
import { getErrorMessage } from '@/utils/apiError';
import { adminUrl } from '@/utils/siteHost';

export function DeleteSiteDialog({ site, open, onOpenChange }) {
  const { t } = useTranslation();
  const [mode, setMode] = useState('archive');
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const forever = mode === 'delete';

  const submit = async () => {
    setBusy(true);
    try {
      await sitesApi.remove(site.id, forever ? { mode, confirmName: typed.trim() } : { mode });
      toast.success(
        t(forever ? 'sites.remove.deleted' : 'sites.remove.archived', { name: site.name }),
      );
      window.location.assign(adminUrl());
    } catch (error) {
      toast.error(getErrorMessage(error));
      setBusy(false);
    }
  };

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={next => {
        if (!next) {
          setMode('archive');
          setTyped('');
        }
        onOpenChange(next);
      }}
      tone="danger"
      title={t('sites.remove.title', { name: site.name })}
      description={t('sites.remove.question')}
      confirmLabel={t(forever ? 'sites.remove.deleteForever' : 'sites.remove.archive')}
      confirmDisabled={forever && typed.trim() !== site.name}
      loading={busy}
      onConfirm={submit}
    >
      <fieldset className="space-y-2" aria-label={t('sites.remove.question')}>
        {['archive', 'delete'].map(value => (
          <label
            key={value}
            className="flex cursor-pointer gap-3 rounded-md border border-line p-3 has-[:checked]:border-primary"
          >
            <input
              type="radio"
              name="remove-mode"
              value={value}
              checked={mode === value}
              onChange={() => setMode(value)}
              className="mt-1"
            />
            <span>
              <span className="block text-sm font-semibold text-ink">
                {t(value === 'delete' ? 'sites.remove.deleteForever' : 'sites.remove.archive')}
              </span>
              <span className="block text-sm text-muted">
                {t(value === 'delete' ? 'sites.remove.deleteHint' : 'sites.remove.archiveHint')}
              </span>
            </span>
          </label>
        ))}
      </fieldset>
      {forever ? (
        <Input
          className="mt-3"
          label={t('sites.remove.typeName', { name: site.name })}
          value={typed}
          onChange={event => setTyped(event.target.value)}
          autoComplete="off"
        />
      ) : null}
    </ConfirmDialog>
  );
}
