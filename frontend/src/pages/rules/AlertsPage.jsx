import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { settingsApi } from '@/api/settings.api';
import { Alert, Button, Card, Switch } from '@/components/ui';
import { getErrorMessage } from '@/utils/apiError';
import { Loading, PageTitle, ToggleRow, useCanEdit, useSettings } from './RulesShared';

const ALERTS = [
  'gateOffline',
  'unknownCarDenied',
  'blockedPlate',
  'approvalRequest',
  'employeeOutsideHours',
  'bulkImportDone',
];
const ROLES = ['ELHELB', 'MANAGER', 'SUPERVISOR'];
const CHANNELS = ['push', 'whatsapp', 'email'];

export default function AlertsPage() {
  const { t } = useTranslation();
  const state = useSettings();
  const editable = useCanEdit();
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (state.data) setForm(state.data.notifications);
  }, [state.data]);

  const setCell = (alert, role, on) =>
    setForm(f => ({ ...f, alerts: { ...f.alerts, [alert]: { ...f.alerts[alert], [role]: on } } }));
  const save = async () => {
    setBusy(true);
    try {
      await settingsApi.save('notifications', form);
      toast.success(t('rules.saved'));
      state.load();
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
    setBusy(false);
  };

  return (
    <>
      <PageTitle title={t('rules.alerts.title')} text={t('rules.alerts.subtitle')} />
      {!form ? (
        <Loading state={state} />
      ) : (
        <div className="space-y-4">
          <Alert tone="info">{t('rules.alerts.notSentYet')}</Alert>
          <Card className="overflow-x-auto p-5">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line text-xs text-muted">
                  <th className="py-2 text-start font-semibold">{t('rules.alerts.alert')}</th>
                  {ROLES.map(r => (
                    <th key={r} className="px-2 py-2 text-center font-semibold">
                      {t(`rules.alerts.roles.${r}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {ALERTS.map(a => (
                  <tr key={a} className="border-b border-line">
                    <td className="py-3 font-semibold text-ink">{t(`rules.alerts.items.${a}`)}</td>
                    {ROLES.map(r => (
                      <td key={r} className="px-2 py-3 text-center">
                        <Switch
                          aria-label={`${t(`rules.alerts.items.${a}`)} · ${t(`rules.alerts.roles.${r}`)}`}
                          checked={form.alerts[a][r]}
                          disabled={!editable}
                          onCheckedChange={v => setCell(a, r, v)}
                          className="mx-auto"
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
          <Card className="p-5">
            <h2 className="mb-1 text-lg font-bold text-ink">{t('rules.alerts.how')}</h2>
            {CHANNELS.map(c => (
              <ToggleRow
                key={c}
                id={`ch-${c}`}
                title={t(`rules.alerts.channels.${c}`)}
                hint={c === 'whatsapp' ? t('rules.alerts.urgentOnly') : null}
                checked={form.channels[c]}
                disabled={!editable}
                onChange={v => setForm(f => ({ ...f, channels: { ...f.channels, [c]: v } }))}
              />
            ))}
          </Card>
          {editable ? (
            <Button onClick={save} loading={busy}>
              <Check aria-hidden="true" className="size-4" />
              {t('common.save')}
            </Button>
          ) : null}
        </div>
      )}
    </>
  );
}
