import { useState } from 'react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { lightsApi } from '@/api/lights.api';
import { Button, Input } from '@/components/ui';
import { getErrorMessage } from '@/utils/apiError';

export function LightForm({ light, areas, onCancel, onSaved }) {
  const { t } = useTranslation();
  const [form, setForm] = useState({
    name: light?.name ?? '',
    area: light?.area ?? '',
    deviceId: '',
    channel: '0',
  });
  const [busy, setBusy] = useState(false);
  const field = key => ({
    label: t(`lights.fields.${key}`),
    required: true,
    value: form[key],
    onChange: e => setForm({ ...form, [key]: e.target.value }),
  });
  const ready =
    form.name.trim() &&
    form.area.trim() &&
    (light || (form.deviceId.trim() && form.channel !== ''));

  const save = async event => {
    event.preventDefault();
    setBusy(true);
    const body = { name: form.name.trim(), area: form.area.trim() };
    try {
      if (light) await lightsApi.update(light.id, body);
      else
        await lightsApi.create({
          ...body,
          deviceId: form.deviceId.trim(),
          channel: Number(form.channel),
        });
      toast.success(t(light ? 'lights.messages.saved' : 'lights.messages.added'));
      onSaved();
    } catch (error) {
      toast.error(getErrorMessage(error));
      setBusy(false);
    }
  };

  return (
    <form noValidate onSubmit={save} className="space-y-4">
      <Input {...field('name')} maxLength={60} />
      <Input {...field('area')} maxLength={60} list="light-areas" hint={t('lights.hints.area')} />
      <datalist id="light-areas">
        {areas.map(area => (
          <option key={area} value={area} />
        ))}
      </datalist>
      {light ? null : (
        <>
          <Input
            {...field('deviceId')}
            dir="ltr"
            maxLength={40}
            hint={t('lights.hints.deviceId')}
          />
          <Input
            {...field('channel')}
            type="number"
            min={0}
            max={7}
            hint={t('lights.hints.channel')}
          />
        </>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onCancel} disabled={busy}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" loading={busy} disabled={!ready}>
          {t(light ? 'lights.save' : 'lights.add')}
        </Button>
      </div>
    </form>
  );
}
