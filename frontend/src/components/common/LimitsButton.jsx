import { useState } from 'react';
import { Pencil } from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { Button, Input, Modal } from '@/components/ui';
import { getErrorMessage } from '@/utils/apiError';

// fields: [{ key, label }]; values and onSave use the same keys, as whole numbers.
export function LimitsButton({ fields, values, onSave }) {
  const { t } = useTranslation();
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const save = async event => {
    event.preventDefault();
    if (fields.some(f => form[f.key] === '' || Number(form[f.key]) > 50)) {
      toast.error(t('limits.fill'));
      return;
    }
    setBusy(true);
    try {
      await onSave(Object.fromEntries(fields.map(f => [f.key, Number(form[f.key])])));
      toast.success(t('limits.saved'));
      setForm(null);
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
    setBusy(false);
  };
  return (
    <>
      <Button size="sm" variant="outline" disabled={!values} onClick={() => setForm(values)}>
        <Pencil aria-hidden="true" className="size-4" />
        {t('limits.change')}
      </Button>
      <Modal
        open={Boolean(form)}
        onOpenChange={next => (next ? undefined : setForm(null))}
        title={t('limits.title')}
        description={t('limits.body')}
      >
        {form ? (
          <form noValidate onSubmit={save}>
            <div className="grid gap-4 sm:grid-cols-3">
              {fields.map(f => (
                <Input
                  key={f.key}
                  label={f.label}
                  dir="ltr"
                  inputMode="numeric"
                  maxLength={2}
                  value={form[f.key]}
                  onChange={e => setForm({ ...form, [f.key]: e.target.value.replace(/\D/g, '') })}
                />
              ))}
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <Button variant="outline" onClick={() => setForm(null)} disabled={busy}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" loading={busy}>
                {t('common.save')}
              </Button>
            </div>
          </form>
        ) : null}
      </Modal>
    </>
  );
}
