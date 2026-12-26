import { useId, useState } from 'react';
import { FileText, Upload, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { filesApi } from '@/api/files.api';
import { Spinner } from '@/components/ui';
import { getErrorMessage } from '@/utils/apiError';
import { fileUrl, isPdf } from '@/utils/files';
import { cn } from '@/utils/cn';

const ACCEPT = 'image/jpeg,image/png,image/webp,application/pdf';
const IMAGES = 'image/jpeg,image/png,image/webp';

export function FileUpload({ label, kind, value, onChange, required, hint }) {
  const { t } = useTranslation();
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const pick = async event => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      const { key } = await filesApi.upload(kind, file);
      onChange(key);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <p className="mb-1.5 text-sm font-medium text-ink">
        {label}
        {required ? (
          <span aria-hidden="true" className="ms-0.5 text-danger">
            *
          </span>
        ) : null}
      </p>
      {value ? (
        <div className="flex items-center gap-3 rounded-md border border-line p-2">
          {isPdf(value) ? (
            <FileText aria-hidden="true" className="size-10 text-muted" />
          ) : (
            <img src={fileUrl(value)} alt={label} className="size-16 rounded object-cover" />
          )}
          <a
            href={fileUrl(value)}
            target="_blank"
            rel="noreferrer"
            className="text-sm font-semibold text-primary underline"
          >
            {t('files.open')}
          </a>
          <button
            type="button"
            className="ms-auto rounded p-1 text-muted hover:bg-subtle"
            aria-label={t('files.remove', { name: label })}
            onClick={() => onChange('')}
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        </div>
      ) : (
        <label
          htmlFor={id}
          className={cn(
            'flex cursor-pointer items-center gap-2 rounded-md border border-dashed border-line px-3 py-3 text-sm text-muted hover:bg-subtle',
            busy && 'pointer-events-none opacity-60',
          )}
        >
          {busy ? <Spinner className="size-4" /> : <Upload aria-hidden="true" className="size-4" />}
          {busy ? t('files.uploading') : t(kind === 'photo' ? 'files.choosePhoto' : 'files.choose')}
          <input
            id={id}
            type="file"
            accept={kind === 'photo' ? IMAGES : ACCEPT}
            aria-label={label}
            className="sr-only"
            onChange={pick}
          />
        </label>
      )}
      {error ? (
        <p role="alert" className="mt-1.5 text-xs text-danger">
          {error}
        </p>
      ) : hint ? (
        <p className="mt-1.5 text-xs text-muted">{hint}</p>
      ) : null}
    </div>
  );
}
