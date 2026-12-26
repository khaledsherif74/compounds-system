import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Download, FileDown, Undo2, Upload } from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { importsApi } from '@/api/imports.api';
import {
  Alert,
  Badge,
  Button,
  Card,
  Checkbox,
  ConfirmDialog,
  DataTable,
  Input,
} from '@/components/ui';
import { UNIT_TYPES } from '@/constants/enums';
import { useListOptions } from '@/hooks/useListOptions';
import { getErrorMessage } from '@/utils/apiError';
import { cn } from '@/utils/cn';
import { COLUMNS, SheetError, readFile, saveXlsx, templateSheets, titleRow } from './sheet';

const STEPS = ['template', 'upload', 'fix', 'import'];
const TONE = { ADD: 'success', SKIP: 'neutral', ERROR: 'danger' };

export function checkText(t, r) {
  if (r.result === 'ADD') return t('import.ok');
  if (r.result === 'SKIP') return t(`import.skip.${r.why}`, { row: r.firstRow });
  return r.problems.map(p => t(`import.problems.${p}`)).join(' · ');
}

function Summary({ summary }) {
  const { t } = useTranslation();
  const cards = [
    ['add', summary.add, 'success'],
    ['newOwners', summary.newOwners, 'info'],
    ['linkedOwners', summary.linkedOwners, 'neutral'],
    ['skip', summary.skip, 'warning'],
    ['errors', summary.errors, 'danger'],
  ];
  return (
    <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {cards.map(([key, n, tone]) => (
        <div key={key} className="rounded-lg border border-line p-3">
          <p className="text-xs text-muted">{t(`import.cards.${key}`)}</p>
          <p className="text-2xl font-bold text-ink">{n}</p>
          <Badge tone={tone}>{t(`import.cards.${key}Hint`)}</Badge>
        </div>
      ))}
    </div>
  );
}

export default function ImportPage() {
  const { t } = useTranslation();
  const types = useListOptions('unitTypes', UNIT_TYPES).values;
  const fileInput = useRef(null);
  const [file, setFile] = useState(null);
  const [rows, setRows] = useState(null);
  const [check, setCheck] = useState(null);
  const [query, setQuery] = useState('');
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  const [history, setHistory] = useState({ loading: true, list: [], error: null });
  const [undoing, setUndoing] = useState(null);
  const [drag, setDrag] = useState(false);

  const loadHistory = useCallback(async () => {
    try {
      setHistory({ loading: false, list: await importsApi.history(), error: null });
    } catch (error) {
      setHistory({ loading: false, list: [], error: getErrorMessage(error) });
    }
  }, []);
  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const step = done ? 4 : check ? 3 : file ? 2 : 1;
  const reset = () => {
    setFile(null);
    setRows(null);
    setCheck(null);
    setSure(false);
    setDone(null);
    if (fileInput.current) fileInput.current.value = '';
  };

  const pick = async chosen => {
    if (!chosen) return;
    reset();
    setBusy(true);
    try {
      const read = await readFile(chosen);
      setFile(chosen);
      setRows(read);
      setCheck(await importsApi.preview({ fileName: chosen.name, rows: read }));
    } catch (error) {
      toast.error(
        error instanceof SheetError
          ? t(`import.fileErrors.${error.code}`, { detail: error.detail })
          : getErrorMessage(error),
      );
    }
    setBusy(false);
  };

  const run = async () => {
    setBusy(true);
    try {
      const result = await importsApi.commit({ fileName: file.name, rows });
      setDone(result);
      toast.success(t('import.doneToast', { n: result.batch.added }));
      loadHistory();
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
    setBusy(false);
  };

  const template = () =>
    saveXlsx(
      'Units-import-sample.xlsx',
      templateSheets(types, [
        t('import.howTo.code'),
        `${t('import.howTo.type')} ${types.join(', ')}`,
        t('import.howTo.phone'),
        t('import.howTo.empty'),
        t('import.howTo.car'),
      ]),
    );
  const problemRows = () =>
    saveXlsx(`problems-${file?.name?.replace(/\.\w+$/, '') ?? 'import'}.xlsx`, [
      {
        sheet: 'Problems',
        data: [
          [
            { value: 'Row', fontWeight: 'bold' },
            ...titleRow(),
            { value: 'Problem', fontWeight: 'bold' },
          ],
          ...check.rows
            .filter(r => r.result === 'ERROR')
            .map(r =>
              [r.row, ...COLUMNS.map(([key]) => r[key] ?? ''), checkText(t, r)].map(value => ({
                value: value ?? '',
                type: typeof value === 'number' ? Number : String,
              })),
            ),
        ],
      },
    ]);
  const report = async batch => {
    try {
      const full = await importsApi.report(batch.id);
      await saveXlsx(`import-report-${batch.fileName.replace(/\.\w+$/, '')}.xlsx`, [
        {
          sheet: 'Report',
          data: [
            ['Row', 'Unit code', 'Result', 'Why'].map(value => ({ value, fontWeight: 'bold' })),
            ...full.rows.map(r => [
              { value: r.row, type: Number },
              { value: r.unitCode ?? '', type: String },
              { value: t(`import.results.${r.result}`), type: String },
              { value: checkText(t, r), type: String },
            ]),
          ],
        },
      ]);
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  };

  const columns = [
    { key: 'row', header: t('import.cols.row'), sortValue: r => r.row, render: r => r.row },
    {
      key: 'unitCode',
      header: t('import.cols.unit'),
      sortValue: r => r.unitCode,
      searchValue: r => r.unitCode,
      render: r => r.unitCode || '—',
    },
    {
      key: 'type',
      header: t('import.cols.type'),
      sortValue: r => r.type,
      searchValue: r => r.type,
      render: r => r.type || '—',
    },
    {
      key: 'owner',
      header: t('import.cols.owner'),
      sortValue: r => r.ownerName,
      searchValue: r => `${r.ownerName} ${r.tenantName}`,
      render: r => r.ownerName || '—',
    },
    {
      key: 'phone',
      header: t('import.cols.phone'),
      sortValue: r => r.ownerPhone,
      searchValue: r => `${r.ownerPhone} ${r.tenantPhone}`,
      render: r => <span dir="ltr">{r.ownerPhone || '—'}</span>,
    },
    {
      key: 'plate',
      header: t('import.cols.plate'),
      sortValue: r => r.plate,
      searchValue: r => r.plate,
      render: r => r.plate || '—',
    },
    {
      key: 'brand',
      header: t('import.cols.brand'),
      sortValue: r => r.brand,
      searchValue: r => r.brand,
      render: r => r.brand || '—',
    },
    {
      key: 'check',
      header: t('import.cols.check'),
      sortValue: r => ['ERROR', 'SKIP', 'ADD'].indexOf(r.result),
      searchValue: r => checkText(t, r),
      render: r => <Badge tone={TONE[r.result]}>{checkText(t, r)}</Badge>,
    },
  ];
  const historyColumns = [
    {
      key: 'date',
      header: t('import.history.date'),
      sortValue: b => b.createdAt,
      render: b => new Date(b.createdAt).toLocaleString(),
    },
    {
      key: 'by',
      header: t('import.history.by'),
      sortValue: b => b.userName,
      searchValue: b => b.userName,
      render: b => b.userName ?? '—',
    },
    {
      key: 'file',
      header: t('import.history.file'),
      sortValue: b => b.fileName,
      searchValue: b => b.fileName,
      render: b => b.fileName,
    },
    {
      key: 'added',
      header: t('import.history.added'),
      sortValue: b => b.added,
      render: b => b.added,
    },
    {
      key: 'skipped',
      header: t('import.history.skipped'),
      sortValue: b => b.skipped,
      render: b => b.skipped,
    },
    {
      key: 'errors',
      header: t('import.history.errors'),
      sortValue: b => b.errors,
      render: b => b.errors,
    },
    {
      key: 'act',
      header: null,
      sortable: false,
      searchValue: () => '',
      render: b => (
        <span className="flex justify-end gap-2">
          <Button size="sm" variant="outline" onClick={() => report(b)}>
            {t('import.history.report')}
          </Button>
          {b.canUndo ? (
            <Button
              size="sm"
              variant="outline"
              className="text-danger"
              onClick={() => setUndoing(b)}
            >
              {t('import.undo')}
            </Button>
          ) : (
            <span className="self-center text-xs text-muted">
              {t(b.undoneAt ? 'import.history.undone' : 'import.history.undoEnded')}
            </span>
          )}
        </span>
      ),
    },
  ];

  return (
    <>
      <header className="mb-4">
        <h1 className="text-2xl font-bold text-ink">{t('import.title')}</h1>
        <p className="text-sm text-muted">{t('import.subtitle')}</p>
      </header>
      <div className="space-y-4">
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="p-5">
            <h2 className="mb-3 text-lg font-bold text-ink">{t('import.how')}</h2>
            <ol className="space-y-3">
              {STEPS.map((key, i) => (
                <li key={key} className="flex gap-3">
                  <span
                    className={cn(
                      'flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-bold',
                      step > i ? 'bg-primary text-white' : 'bg-subtle text-muted',
                    )}
                  >
                    {i + 1}
                  </span>
                  <div>
                    <p className="font-semibold text-ink">{t(`import.steps.${key}`)}</p>
                    <p className="text-xs text-muted">{t(`import.steps.${key}Hint`)}</p>
                  </div>
                </li>
              ))}
            </ol>
            <Button variant="outline" className="mt-4" onClick={template}>
              <FileDown aria-hidden="true" className="size-4" />
              {t('import.template')}
            </Button>
          </Card>
          <Card className="p-5">
            <h2 className="mb-3 text-lg font-bold text-ink">{t('import.upload')}</h2>
            <label
              htmlFor="import-file"
              onDragOver={e => {
                e.preventDefault();
                setDrag(true);
              }}
              onDragLeave={() => setDrag(false)}
              onDrop={e => {
                e.preventDefault();
                setDrag(false);
                pick(e.dataTransfer.files?.[0]);
              }}
              className={cn(
                'flex min-h-40 cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed p-6 text-center',
                drag ? 'border-primary bg-primary-soft' : 'border-primary/40 bg-primary-soft/30',
              )}
            >
              <Upload aria-hidden="true" className="size-6 text-primary" />
              <span className="font-semibold text-ink">
                {busy && !check ? t('import.reading') : t('import.drop')}
              </span>
              <span className="text-xs text-muted">{file ? file.name : t('import.types')}</span>
            </label>
            <input
              id="import-file"
              ref={fileInput}
              type="file"
              accept=".xlsx,.csv"
              className="sr-only"
              onChange={e => pick(e.target.files?.[0])}
            />
            <p className="mt-2 text-xs text-muted">{t('import.onlySample')}</p>
          </Card>
        </div>

        <Alert tone="success">{t('import.safe')}</Alert>

        {check && !done ? (
          <Card className="space-y-4 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-ink">
                {t('import.checkTitle', { n: check.summary.total })}
              </h2>
              {check.summary.errors ? (
                <Badge tone="danger">
                  {t('import.problemsBadge', { n: check.summary.errors })}
                </Badge>
              ) : null}
            </div>
            <Summary summary={check.summary} />
            <Input
              aria-label={t('import.search')}
              placeholder={t('import.search')}
              type="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
            />
            <DataTable
              columns={columns}
              rows={check.rows}
              rowKey={r => r.row}
              query={query}
              initialSort={{ key: 'check', dir: 'asc' }}
              empty={t('import.empty')}
            />
            <p className="text-sm text-ink">{t('import.line', check.summary)}</p>
            <Checkbox
              id="import-sure"
              label={t('import.checked')}
              checked={sure}
              onCheckedChange={v => setSure(Boolean(v))}
            />
            <div className="flex flex-wrap gap-2">
              <Button onClick={run} loading={busy} disabled={!sure || !check.summary.add}>
                <Check aria-hidden="true" className="size-4" />
                {t('import.importN', { n: check.summary.add })}
              </Button>
              <Button variant="outline" onClick={problemRows} disabled={!check.summary.errors}>
                <Download aria-hidden="true" className="size-4" />
                {t('import.downloadProblems')}
              </Button>
              <Button variant="outline" onClick={reset} disabled={busy}>
                {t('common.cancel')}
              </Button>
            </div>
            <p className="text-xs text-muted">{t('import.tickFirst')}</p>
          </Card>
        ) : null}

        {done ? (
          <Card className="space-y-3 p-5">
            <h2 className="text-lg font-bold text-ink">
              {t('import.finished', {
                added: done.batch.added,
                skipped: done.batch.skipped,
                invites: done.summary.invitesSent,
              })}
            </h2>
            <p className="text-sm text-muted">{t('import.noInvites')}</p>
            <p className="text-sm text-muted">
              {t('import.audited', { name: done.batch.userName })}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => report(done.batch)}>
                <Download aria-hidden="true" className="size-4" />
                {t('import.downloadReport')}
              </Button>
              <Button
                variant="outline"
                className="text-danger"
                onClick={() => setUndoing(done.batch)}
              >
                <Undo2 aria-hidden="true" className="size-4" />
                {t('import.undoThis')}
              </Button>
              <Button onClick={reset}>{t('import.another')}</Button>
            </div>
          </Card>
        ) : null}

        <Card className="p-5">
          <h2 className="mb-3 text-lg font-bold text-ink">{t('import.history.title')}</h2>
          <DataTable
            columns={historyColumns}
            rows={history.list}
            loading={history.loading}
            error={history.error}
            onRetry={loadHistory}
            initialSort={{ key: 'date', dir: 'desc' }}
            empty={t('import.history.empty')}
          />
        </Card>
      </div>

      <ConfirmDialog
        open={Boolean(undoing)}
        onOpenChange={open => (open ? undefined : setUndoing(null))}
        tone="danger"
        title={t('import.undoTitle', { file: undoing?.fileName })}
        description={t('import.undoBody')}
        confirmLabel={t('import.undo')}
        onConfirm={async () => {
          try {
            const r = await importsApi.undo(undoing.id);
            toast.success(t('import.undoneToast', { kept: r.kept.users + r.kept.memberships }));
            if (done?.batch.id === undoing.id) reset();
            loadHistory();
          } catch (error) {
            toast.error(getErrorMessage(error));
          }
          setUndoing(null);
        }}
      />
    </>
  );
}
