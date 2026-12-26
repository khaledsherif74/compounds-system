import { useState } from 'react';
import { Siren } from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { gateDeskApi } from '@/api/gateDesk.api';
import { Button, Card, ConfirmDialog, Input } from '@/components/ui';
import { getErrorMessage } from '@/utils/apiError';

export function EmergencyCard() {
  const { t } = useTranslation();
  const [mode, setMode] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const r = await gateDeskApi.emergency({ open: mode === 'open', reason: reason.trim() });
      const text = t(r.opened ? 'gateDesk.emergency.opened' : 'gateDesk.emergency.closed', {
        done: r.done,
        total: r.total,
      });
      if (r.done === r.total) toast.success(text);
      else toast.error(text, { duration: 10000 });
      setMode(null);
      setReason('');
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card className="border-danger p-5">
      <h2 className="mb-1 flex items-center gap-2 text-lg font-bold text-ink">
        <Siren aria-hidden="true" className="size-5 text-danger" />
        {t('rules.gates.emergency')}
      </h2>
      <p className="mb-3 text-sm text-muted">{t('gateDesk.emergency.hint')}</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="danger" onClick={() => setMode('open')}>
          {t('gateDesk.emergency.open')}
        </Button>
        <Button variant="outline" onClick={() => setMode('close')}>
          {t('gateDesk.emergency.close')}
        </Button>
      </div>
      <ConfirmDialog
        open={mode !== null}
        onOpenChange={next => (next ? undefined : setMode(null))}
        title={t(
          mode === 'open' ? 'gateDesk.emergency.openTitle' : 'gateDesk.emergency.closeTitle',
        )}
        description={t('gateDesk.emergency.reasonHint')}
        confirmLabel={t(mode === 'open' ? 'gateDesk.emergency.open' : 'gateDesk.emergency.close')}
        tone={mode === 'open' ? 'danger' : 'primary'}
        loading={busy}
        confirmDisabled={reason.trim().length < 3}
        onConfirm={run}
      >
        <Input
          label={t('gateDesk.emergency.reason')}
          required
          maxLength={255}
          value={reason}
          onChange={event => setReason(event.target.value)}
        />
      </ConfirmDialog>
    </Card>
  );
}
