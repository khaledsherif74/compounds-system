import { useState } from 'react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { lightsApi } from '@/api/lights.api';
import { Alert, Button, Input, Select } from '@/components/ui';
import { getErrorMessage } from '@/utils/apiError';
import { ruleText } from './lightParts';

const OFFSETS = [-60, -30, -15, 0, 15, 30, 60];
const toForm = rule => ({ at: '', time: '', offset: 0, ...rule });
const toRule = ({ at, time, offset }) => {
  if (!at) return null;
  return at === 'time' ? { at, time } : { at, offset };
};

function RuleFields({ label, value, onChange }) {
  const { t } = useTranslation();
  const bySun = value.at === 'sunset' || value.at === 'sunrise';
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Select
        label={label}
        value={value.at}
        onChange={e => onChange({ ...value, at: e.target.value })}
        options={['', 'sunset', 'sunrise', 'time'].map(at => ({
          value: at,
          label: t(`lights.schedule.at.${at || 'none'}`),
        }))}
      />
      {value.at === 'time' ? (
        <Input
          type="time"
          required
          label={t('lights.schedule.time')}
          value={value.time}
          onChange={e => onChange({ ...value, time: e.target.value })}
        />
      ) : null}
      {bySun ? (
        <Select
          label={t('lights.schedule.offset')}
          value={value.offset}
          onChange={e => onChange({ ...value, offset: Number(e.target.value) })}
          options={OFFSETS.map(offset => ({
            value: offset,
            label: ruleText({ at: value.at, offset }, t),
          }))}
        />
      ) : null}
    </div>
  );
}

export function ScheduleForm({ area, schedule, onCancel, onSaved }) {
  const { t } = useTranslation();
  const [on, setOn] = useState(() => toForm(schedule?.on ?? { at: 'sunset' }));
  const [off, setOff] = useState(() => toForm(schedule?.off ?? { at: 'sunrise' }));
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState([]);
  const ready = [on, off].every(r => r.at !== 'time' || r.time);

  const save = async event => {
    event.preventDefault();
    setBusy(true);
    setFailed([]);
    try {
      const r = await lightsApi.setSchedule({ area, on: toRule(on), off: toRule(off) });
      onSaved(r.failed.length === 0);
      if (r.failed.length) setFailed(r.failed);
      else toast.success(t('lights.schedule.saved', { area }));
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
    setBusy(false);
  };

  return (
    <form noValidate onSubmit={save} className="space-y-4">
      <RuleFields label={t('lights.schedule.turnOn')} value={on} onChange={setOn} />
      <RuleFields label={t('lights.schedule.turnOff')} value={off} onChange={setOff} />
      {failed.length ? (
        <Alert tone="danger" title={t('lights.schedule.notSaved')}>
          <ul>
            {failed.map(f => (
              <li key={f.name}>
                {f.name}: {f.reason}
              </li>
            ))}
          </ul>
        </Alert>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onCancel} disabled={busy}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" loading={busy} disabled={!ready}>
          {t('lights.save')}
        </Button>
      </div>
    </form>
  );
}
