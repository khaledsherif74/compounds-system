import { useEffect, useState } from 'react';
import { ArrowDownToLine, ArrowUpFromLine, Check, Plus, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { settingsApi } from '@/api/settings.api';
import { Alert, Badge, Button, Card, Input, Select, Switch } from '@/components/ui';
import { getErrorMessage } from '@/utils/apiError';
import { Loading, PageTitle, ToggleRow, useCanEdit, useSettings } from './RulesShared';

const DAYS = ['ALL', 'SUN_THU', 'FRI_SAT', 'CUSTOM'];
const WHO = ['OWNERS_TENANTS', 'RESIDENTS', 'EMPLOYEES', 'NOBODY'];
const OTHERWISE = ['GUARD_APPROVAL', 'SUPERVISOR_APPROVAL', 'DENY', 'GUARD_DECIDES'];
const TONE = {
  GUARD_APPROVAL: 'warning',
  SUPERVISOR_APPROVAL: 'warning',
  DENY: 'danger',
  GUARD_DECIDES: 'success',
};
const WEEK = [0, 1, 2, 3, 4, 5, 6];

const newRule = gateId => ({
  gateId,
  direction: 'IN',
  days: 'ALL',
  customDays: [],
  from: '22:00',
  to: '06:00',
  who: 'OWNERS_TENANTS',
  otherwise: 'GUARD_APPROVAL',
});

export const cleanRule = ({ customDays, key: _key, ...rule }, id) => ({
  ...rule,
  id,
  ...(rule.days === 'CUSTOM' ? { customDays } : {}),
});

function RuleTable({ title, icon: Icon, rules, onAdd, onRemove, editable }) {
  const { t } = useTranslation();
  const time = r => {
    const days =
      r.days === 'CUSTOM'
        ? r.customDays.map(d => t(`rules.gates.week.${d}`)).join(', ')
        : t(`rules.gates.days.${r.days}`);
    return r.from === r.to ? `${days} · ${t('rules.gates.allDay')}` : `${days} · ${r.from}–${r.to}`;
  };
  return (
    <Card className="p-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-bold text-ink">
          <Icon aria-hidden="true" className="size-5 text-primary" />
          {title}
        </h2>
        {editable ? (
          <Button variant="outline" size="sm" onClick={onAdd}>
            <Plus aria-hidden="true" className="size-4" />
            {t('rules.gates.addRule')}
          </Button>
        ) : null}
      </div>
      {rules.length === 0 ? (
        <p className="text-sm text-muted">{t('rules.gates.noRules')}</p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-line text-start text-xs text-muted">
              <th className="py-2 text-start font-semibold">{t('rules.gates.time')}</th>
              <th className="py-2 text-start font-semibold">{t('rules.gates.who')}</th>
              <th className="py-2 text-start font-semibold">{t('rules.gates.otherwise')}</th>
              <th className="py-2" />
            </tr>
          </thead>
          <tbody>
            {rules.map(r => (
              <tr key={r.key} className="border-b border-line">
                <td className="py-3 font-semibold text-ink">{time(r)}</td>
                <td className="py-3">{t(`rules.gates.whoOptions.${r.who}`)}</td>
                <td className="py-3">
                  <Badge tone={TONE[r.otherwise]}>
                    {t(`rules.gates.otherwiseOptions.${r.otherwise}`)}
                  </Badge>
                </td>
                <td className="py-3 text-end">
                  {editable ? (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={t('rules.gates.remove', { time: time(r) })}
                      onClick={() => onRemove(r.key)}
                    >
                      <Trash2 aria-hidden="true" className="size-4" />
                    </Button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}

export default function GateRulesPage() {
  const { t } = useTranslation();
  const state = useSettings();
  const editable = useCanEdit();
  const [form, setForm] = useState(null);
  const [gateId, setGateId] = useState('');
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!state.data) return;
    const { rules, ...rest } = state.data.gateRules;
    setForm({
      ...rest,
      rules: rules.map((r, i) => ({ customDays: [], ...r, key: `${r.id}-${i}` })),
    });
    setGateId(g => g || state.data.gates[0]?.id || '');
  }, [state.data]);

  const persist = async next => {
    setBusy(true);
    try {
      await settingsApi.save('gate-rules', {
        holidaysAsFriday: next.holidaysAsFriday,
        supervisorApprovesFromPhone: next.supervisorApprovesFromPhone,
        rules: next.rules.map((r, i) => cleanRule(r, `r${i + 1}`)),
      });
      toast.success(t('rules.saved'));
      setDraft(null);
      state.load();
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
    setBusy(false);
  };

  if (!form) {
    return (
      <>
        <PageTitle title={t('rules.gates.title')} text={t('rules.gates.subtitle')} />
        <Loading state={state} />
      </>
    );
  }

  const gates = state.data.gates;
  const gate = gates.find(g => g.id === gateId);
  const gateOptions = gates.map(g => ({ value: g.id, label: `${g.gateName} · ${g.gateCode}` }));
  const forGate = dir =>
    form.rules.filter(r => r.gateId === gateId && (r.direction === dir || r.direction === 'BOTH'));
  const remove = key => persist({ ...form, rules: form.rules.filter(r => r.key !== key) });
  const setD = (k, v) => setDraft(d => ({ ...d, [k]: v }));
  const draftOk =
    draft && (draft.days !== 'CUSTOM' || draft.customDays.length > 0) && draft.from && draft.to;

  return (
    <>
      <PageTitle title={t('rules.gates.title')} text={t('rules.gates.subtitle')} />
      <div className="space-y-4">
        <Card className="flex flex-wrap items-end gap-4 p-5">
          <Select
            label={t('rules.gates.gate')}
            value={gateId}
            onChange={e => setGateId(e.target.value)}
            options={gateOptions}
            className="min-w-56"
          />
          {gate ? (
            <p className="pb-2 font-semibold text-ink">
              <span
                aria-hidden="true"
                className={`me-2 inline-block size-2 rounded-full ${gate.isActive ? 'bg-success' : 'bg-muted'}`}
              />
              {t(gate.isActive ? 'rules.gates.on' : 'rules.gates.off')}
            </p>
          ) : (
            <p className="pb-2 text-sm text-muted">{t('rules.gates.noGates')}</p>
          )}
        </Card>

        <div className="grid gap-4 lg:grid-cols-2">
          <RuleTable
            title={t('rules.gates.entry')}
            icon={ArrowDownToLine}
            rules={forGate('IN')}
            editable={editable && gate}
            onAdd={() => setDraft({ ...newRule(gateId), direction: 'IN' })}
            onRemove={remove}
          />
          <RuleTable
            title={t('rules.gates.exit')}
            icon={ArrowUpFromLine}
            rules={forGate('OUT')}
            editable={editable && gate}
            onAdd={() => setDraft({ ...newRule(gateId), direction: 'OUT' })}
            onRemove={remove}
          />
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          {draft ? (
            <Card className="p-5">
              <h2 className="mb-3 text-lg font-bold text-ink">{t('rules.gates.newRule')}</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                <Select
                  label={t('rules.gates.gate')}
                  required
                  value={draft.gateId}
                  onChange={e => setD('gateId', e.target.value)}
                  options={gateOptions}
                />
                <Select
                  label={t('rules.gates.direction')}
                  required
                  value={draft.direction}
                  onChange={e => setD('direction', e.target.value)}
                  options={['IN', 'OUT', 'BOTH'].map(value => ({
                    value,
                    label: t(`rules.gates.directions.${value}`),
                  }))}
                />
                <Select
                  label={t('rules.gates.daysLabel')}
                  value={draft.days}
                  onChange={e => setD('days', e.target.value)}
                  options={DAYS.map(value => ({ value, label: t(`rules.gates.days.${value}`) }))}
                />
                <Input
                  type="time"
                  label={t('rules.gates.from')}
                  value={draft.from}
                  onChange={e => setD('from', e.target.value)}
                />
                {draft.days === 'CUSTOM' ? (
                  <fieldset className="sm:col-span-2">
                    <legend className="mb-1 text-sm font-semibold text-ink">
                      {t('rules.gates.daysLabel')}
                    </legend>
                    <div className="flex flex-wrap gap-3">
                      {WEEK.map(d => (
                        <label key={d} className="flex items-center gap-1.5 text-sm">
                          <input
                            type="checkbox"
                            checked={draft.customDays.includes(d)}
                            onChange={e =>
                              setD(
                                'customDays',
                                e.target.checked
                                  ? [...draft.customDays, d].sort()
                                  : draft.customDays.filter(x => x !== d),
                              )
                            }
                          />
                          {t(`rules.gates.week.${d}`)}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                ) : null}
                <Input
                  type="time"
                  label={t('rules.gates.to')}
                  hint={t('rules.gates.sameTime')}
                  value={draft.to}
                  onChange={e => setD('to', e.target.value)}
                />
                <Select
                  label={t('rules.gates.who')}
                  value={draft.who}
                  onChange={e => setD('who', e.target.value)}
                  options={WHO.map(value => ({
                    value,
                    label: t(`rules.gates.whoOptions.${value}`),
                  }))}
                />
                <Select
                  label={t('rules.gates.otherwise')}
                  value={draft.otherwise}
                  onChange={e => setD('otherwise', e.target.value)}
                  options={OTHERWISE.map(value => ({
                    value,
                    label: t(`rules.gates.otherwiseOptions.${value}`),
                  }))}
                />
              </div>
              <div className="mt-4 flex gap-2">
                <Button
                  loading={busy}
                  disabled={!draftOk}
                  onClick={() =>
                    persist({ ...form, rules: [...form.rules, { ...draft, key: 'new' }] })
                  }
                >
                  <Check aria-hidden="true" className="size-4" />
                  {t('rules.gates.saveRule')}
                </Button>
                <Button variant="outline" onClick={() => setDraft(null)} disabled={busy}>
                  {t('common.cancel')}
                </Button>
              </div>
            </Card>
          ) : (
            <div />
          )}
          <Card className="p-5">
            <h2 className="mb-1 text-lg font-bold text-ink">{t('rules.gates.exceptions')}</h2>
            <ToggleRow
              id="gr-holidays"
              title={t('rules.gates.holidays')}
              hint={t('rules.notUsedYet')}
              checked={form.holidaysAsFriday}
              disabled={!editable || busy}
              onChange={v => persist({ ...form, holidaysAsFriday: v })}
            />
            <div className="flex items-center justify-between gap-4 border-b border-line py-3">
              <div>
                <p className="text-sm font-semibold text-ink">{t('rules.gates.emergency')}</p>
                <p className="text-xs text-muted">{t('rules.gates.emergencyHint')}</p>
              </div>
            </div>
            <ToggleRow
              id="gr-supervisor"
              title={t('rules.gates.supervisorPhone')}
              hint={`${t('rules.gates.supervisorPhoneHint')} · ${t('rules.notUsedYet')}`}
              checked={form.supervisorApprovesFromPhone}
              disabled={!editable || busy}
              onChange={v => persist({ ...form, supervisorApprovesFromPhone: v })}
            />
          </Card>
        </div>
        <Alert tone="info">{t('rules.gates.howItWorks')}</Alert>
      </div>
    </>
  );
}
