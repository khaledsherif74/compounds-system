import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { settingsApi } from '@/api/settings.api';
import { Button, Card, Input, Select } from '@/components/ui';
import { getErrorMessage } from '@/utils/apiError';
import { Loading, PageTitle, ToggleRow, useCanEdit, useSettings } from './RulesShared';

const LIMITS = [
  ['visitorsPerOwner', 'maxQr'],
  ['householdPerUnit'],
  ['driversPerUnit'],
  ['maidsPerUnit'],
  ['carsPerUnit', 'ownerSees'],
  ['ownerLogDays'],
];
const TOGGLES = [
  'blockVisitorsUnpaid',
  'householdCanInvite',
  'carChangeNeedsApproval',
  'employeeOutsideHoursAlert',
  'tenantsAddHousehold',
];
const LATER = new Set([
  'householdPerUnit',
  'driversPerUnit',
  'maidsPerUnit',
  'blockVisitorsUnpaid',
  'householdCanInvite',
  'carChangeNeedsApproval',
  'employeeOutsideHoursAlert',
  'tenantsAddHousehold',
  'gateCall',
]);

export const toRulesBody = form => ({
  ...form,
  ...Object.fromEntries(
    LIMITS.map(([key]) => [key, form[key] === '' || form[key] == null ? null : Number(form[key])]),
  ),
  gateCallSeconds: Number(form.gateCallSeconds),
});

export default function SiteRulesPage() {
  const { t } = useTranslation();
  const state = useSettings();
  const editable = useCanEdit();
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (state.data) setForm(state.data.rules);
  }, [state.data]);
  const set = (key, value) => setForm(f => ({ ...f, [key]: value }));
  const later = key => (LATER.has(key) ? t('rules.notUsedYet') : null);

  const save = async () => {
    setBusy(true);
    try {
      await settingsApi.save('rules', toRulesBody(form));
      state.load();
      toast.success(t('rules.saved'));
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
    setBusy(false);
  };

  return (
    <>
      <PageTitle title={t('rules.site.title')} text={t('rules.site.subtitle')} />
      {!form ? (
        <Loading state={state} />
      ) : (
        <div className="space-y-4">
          <Card className="p-5">
            <h2 className="mb-3 text-lg font-bold text-ink">{t('rules.site.limits')}</h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {LIMITS.map(([key, hint]) => (
                <Input
                  key={key}
                  type="number"
                  min={key === 'carsPerUnit' ? 1 : 0}
                  label={t(`rules.site.${key}`)}
                  hint={[hint && t(`rules.site.${hint}`), later(key)].filter(Boolean).join(' · ')}
                  value={form[key] ?? ''}
                  disabled={!editable}
                  onChange={e => set(key, e.target.value)}
                />
              ))}
            </div>
          </Card>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="p-5">
              <h2 className="mb-1 text-lg font-bold text-ink">{t('rules.site.rules')}</h2>
              {TOGGLES.map(key => (
                <ToggleRow
                  key={key}
                  id={`rule-${key}`}
                  title={t(`rules.site.${key}`)}
                  hint={[t(`rules.site.${key}Hint`), later(key)].join(' · ')}
                  checked={form[key]}
                  disabled={!editable}
                  onChange={v => set(key, v)}
                />
              ))}
            </Card>
            <Card className="p-5">
              <h2 className="mb-3 text-lg font-bold text-ink">{t('rules.site.gateCall')}</h2>
              <div className="grid gap-3 sm:grid-cols-[8rem_1fr]">
                <Input
                  type="number"
                  min={5}
                  label={t('rules.site.seconds')}
                  value={form.gateCallSeconds}
                  disabled={!editable}
                  onChange={e => set('gateCallSeconds', e.target.value)}
                />
                <Select
                  label={t('rules.site.guardShould', { n: form.gateCallSeconds })}
                  value={form.gateCallAction}
                  disabled={!editable}
                  onChange={e => set('gateCallAction', e.target.value)}
                  options={['DENY', 'ALLOW', 'CALL_SUPERVISOR'].map(value => ({
                    value,
                    label: t(`rules.site.call.${value}`),
                  }))}
                />
              </div>
              <p className="mt-2 text-xs text-muted">
                {t('rules.site.gateCallHint')} · {later('gateCall')}
              </p>
            </Card>
          </div>
          {editable ? (
            <div className="flex gap-2">
              <Button onClick={save} loading={busy}>
                <Check aria-hidden="true" className="size-4" />
                {t('rules.site.save')}
              </Button>
              <Button variant="outline" onClick={() => setForm(state.data.rules)} disabled={busy}>
                {t('common.cancel')}
              </Button>
            </div>
          ) : null}
        </div>
      )}
    </>
  );
}
