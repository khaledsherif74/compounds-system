import { useCallback, useEffect, useState } from 'react';
import { FileDown } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { reportsApi } from '@/api/reports.api';
import { Button, Card, ErrorState, Select, Skeleton } from '@/components/ui';
import { getErrorMessage } from '@/utils/apiError';

const REPORTS = ['summary', 'busy', 'denied', 'visitors', 'attendance'];
const HOUR_ORDER = [...Array(24).keys()].map(i => (i + 6) % 24);
const WEEK_ORDER = [6, 0, 1, 2, 3, 4, 5];

export const lastMonths = (n = 12, now = new Date()) =>
  [...Array(n).keys()].map(i => {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });

export function Bars({ title, values, labels, tone }) {
  const max = Math.max(1, ...values);
  return (
    <Card className="break-inside-avoid p-5">
      <h2 className="mb-4 text-lg font-bold text-ink">{title}</h2>
      <div className="flex h-44 items-end gap-1" role="list" aria-label={title}>
        {values.map((v, i) => (
          <div
            key={labels[i]}
            role="listitem"
            aria-label={`${labels[i]}: ${v}`}
            className="flex flex-1 flex-col items-center gap-1"
          >
            <span className="text-[10px] text-muted">{v || ''}</span>
            <div
              className={`w-full rounded-t ${tone}`}
              style={{ height: `${(v / max) * 130}px`, minHeight: v ? 3 : 0 }}
            />
            <span className="text-[10px] text-muted">{labels[i]}</span>
          </div>
        ))}
      </div>
    </Card>
  );
}

function Table({ title, head, rows, empty }) {
  return (
    <Card className="break-inside-avoid p-5">
      <h2 className="mb-3 text-lg font-bold text-ink">{title}</h2>
      {rows.length === 0 ? (
        <p className="text-sm text-muted">{empty}</p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-line text-xs text-muted">
              {head.map(h => (
                <th key={h} className="py-2 text-start font-semibold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className="border-b border-line">
                {r.map((c, j) => (
                  <td key={j} className="py-2.5">
                    {c ?? '—'}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}

export default function ReportsPage() {
  const { t, i18n } = useTranslation();
  const months = lastMonths();
  const [kind, setKind] = useState('summary');
  const [month, setMonth] = useState(months[0]);
  const [state, setState] = useState({ loading: true, data: null, error: null });

  const load = useCallback(async () => {
    setState(s => ({ ...s, loading: true }));
    try {
      setState({ loading: false, data: await reportsApi.monthly(month), error: null });
    } catch (error) {
      setState({ loading: false, data: null, error: getErrorMessage(error) });
    }
  }, [month]);
  useEffect(() => {
    load();
  }, [load]);

  const monthName = m =>
    new Date(`${m}-01T12:00:00`).toLocaleDateString(i18n.language, {
      month: 'long',
      year: 'numeric',
    });
  const show = key => kind === 'summary' || kind === key;
  const d = state.data;

  return (
    <>
      <header className="mb-4">
        <h1 className="text-2xl font-bold text-ink">{t('reports.title')}</h1>
        <p className="text-sm text-muted">{t('reports.subtitle')}</p>
      </header>
      <Card className="mb-4 flex flex-wrap items-end gap-3 p-5 print:hidden">
        <Select
          label={t('reports.report')}
          value={kind}
          onChange={e => setKind(e.target.value)}
          options={REPORTS.map(value => ({ value, label: t(`reports.kinds.${value}`) }))}
        />
        <Select
          label={t('reports.month')}
          value={month}
          onChange={e => setMonth(e.target.value)}
          options={months.map(value => ({ value, label: monthName(value) }))}
        />
        <Button onClick={() => window.print()} disabled={!d}>
          <FileDown aria-hidden="true" className="size-4" />
          {t('reports.pdf')}
        </Button>
      </Card>
      <p className="mb-3 hidden text-lg font-bold print:block">
        {t(`reports.kinds.${kind}`)} · {monthName(month)}
      </p>

      {state.error ? (
        <ErrorState message={state.error} onRetry={load} />
      ) : !d || state.loading ? (
        <Skeleton className="h-72 w-full" />
      ) : (
        <div className="space-y-4">
          {kind === 'summary' ? (
            <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {Object.entries(d.summary).map(([key, n]) => (
                <Card key={key} className="p-4">
                  <p className="text-xs text-muted">{t(`reports.summary.${key}`)}</p>
                  <p className="text-2xl font-bold text-ink">{n}</p>
                </Card>
              ))}
            </div>
          ) : null}
          <div className="grid gap-4 lg:grid-cols-2">
            {show('busy') ? (
              <Bars
                title={t('reports.kinds.busy')}
                values={HOUR_ORDER.map(h => d.busyHours[h])}
                labels={HOUR_ORDER.map(String)}
                tone="bg-primary"
              />
            ) : null}
            {show('denied') ? (
              <Bars
                title={t('reports.kinds.denied')}
                values={WEEK_ORDER.map(w => d.deniedByWeekday[w])}
                labels={WEEK_ORDER.map(w => t(`rules.gates.week.${w}`))}
                tone="bg-danger"
              />
            ) : null}
          </div>
          {show('visitors') ? (
            <Table
              title={t('reports.topHosts')}
              head={[t('reports.cols.unit'), t('reports.cols.owner'), t('reports.cols.visitors')]}
              rows={d.topHosts.map(h => [h.unitCode, h.owner, h.visitors])}
              empty={t('reports.none')}
            />
          ) : null}
          {show('attendance') ? (
            <Table
              title={t('reports.kinds.attendance')}
              head={[
                t('reports.cols.employee'),
                t('reports.cols.job'),
                t('reports.cols.plate'),
                t('reports.cols.days'),
              ]}
              rows={d.attendance.map(a => [
                a.name,
                t(`employees.jobs.${a.job}`, { defaultValue: a.job }),
                a.plate,
                a.days,
              ])}
              empty={t('reports.none')}
            />
          ) : null}
        </div>
      )}
    </>
  );
}
