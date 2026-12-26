import { useState } from 'react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { requestsApi } from '@/api/requests.api';
import { DateTime } from '@/components/common/DateTime';
import { Badge, Button, Card, ConfirmDialog, DataTable, Input, Select } from '@/components/ui';
import { getErrorMessage } from '@/utils/apiError';
import { PersonCell } from '@/pages/units/UnitsPage';

const NONE = '—';
export const STATUS_TONE = { PENDING: 'warning', APPROVED: 'success', REJECTED: 'danger' };
export const plateOf = r =>
  r.vehicle ? `${r.vehicle.plateLetters} ${r.vehicle.plateNumbers}` : null;

export function DecideButtons({ request, onDone }) {
  const { t } = useTranslation();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const decide = async body => {
    setBusy(true);
    try {
      await requestsApi.decide(request.id, body);
      toast.success(t(body.approve ? 'requests.approved' : 'requests.rejected'));
      setRejecting(false);
      onDone();
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Button size="sm" loading={busy && !rejecting} onClick={() => decide({ approve: true })}>
        {t('cars.approve')}
      </Button>
      <Button
        size="sm"
        variant="outline"
        className="text-danger"
        onClick={() => {
          setReason('');
          setRejecting(true);
        }}
      >
        {t('cars.reject')}
      </Button>
      <ConfirmDialog
        open={rejecting}
        onOpenChange={setRejecting}
        title={t('requests.rejectTitle')}
        description={t('requests.rejectBody')}
        confirmLabel={t('cars.reject')}
        loading={busy}
        confirmDisabled={reason.trim().length < 3}
        onConfirm={() => decide({ approve: false, reason: reason.trim() })}
      >
        <Input
          label={t('requests.reason')}
          required
          maxLength={255}
          value={reason}
          onChange={event => setReason(event.target.value)}
        />
      </ConfirmDialog>
    </>
  );
}

export function PhoneRequestsCard({ rows, loading, error, onRetry, onDone }) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const name = r => `${r.user.firstName} ${r.user.lastName}`.trim();
  const columns = [
    {
      key: 'person',
      header: t('requests.columns.person'),
      sortValue: name,
      searchValue: r => `${name(r)} ${r.unitCode ?? ''}`,
      render: r => <PersonCell person={r.user} sub={r.unitCode ?? NONE} />,
    },
    {
      key: 'phone',
      header: t('requests.columns.what'),
      sortValue: r => r.kind,
      searchValue: r => `${r.user.phone} ${r.details?.phone ?? ''} ${r.details?.unitCode ?? ''}`,
      render: r =>
        r.kind === 'MORE_PEOPLE' ? (
          t('requests.kinds.MORE_PEOPLE_n', {
            count: r.details.count,
            who: t(`household.kinds.${r.details.household}`),
            unit: r.details.unitCode,
          })
        ) : (
          <span dir="ltr">
            {r.user.phone} → <strong>{r.details.phone}</strong>
          </span>
        ),
    },
    {
      key: 'note',
      header: t('requests.columns.note'),
      sortable: false,
      searchValue: r => r.note ?? '',
      render: r => r.note || NONE,
    },
    {
      key: 'createdAt',
      header: t('cars.columns.sent'),
      sortValue: r => new Date(r.createdAt),
      searchValue: () => '',
      render: r => <DateTime value={r.createdAt} withTime={false} />,
    },
    {
      key: 'act',
      header: null,
      sortable: false,
      searchValue: () => '',
      render: r => (
        <span className="flex justify-end gap-2">
          <DecideButtons request={r} onDone={onDone} />
        </span>
      ),
    },
  ];
  return (
    <Card className="border-warning p-5">
      <h2 className="mb-3 flex items-center gap-2 text-lg font-bold text-ink">
        {t('requests.phoneTitle')} <Badge tone="warning">{rows.length}</Badge>
      </h2>
      <Input
        aria-label={t('requests.search')}
        placeholder={t('requests.search')}
        type="search"
        value={query}
        onChange={event => setQuery(event.target.value)}
        className="mb-3"
      />
      <DataTable
        columns={columns}
        rows={rows}
        query={query}
        loading={loading}
        error={error}
        onRetry={onRetry}
        empty={t('requests.noneWaiting')}
      />
    </Card>
  );
}

export function MyRequestsTable({ rows, loading, error, onRetry, onCancel }) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const what = r => {
    const plate = plateOf(r);
    if (r.kind === 'MORE_CARS')
      return t('requests.kinds.MORE_CARS_n', { count: r.details?.count ?? 1 });
    if (r.kind === 'PHONE_CHANGE')
      return `${t('requests.kinds.PHONE_CHANGE')} · ${r.details?.phone ?? ''}`;
    if (r.kind === 'MORE_PEOPLE')
      return t('requests.kinds.MORE_PEOPLE_n', {
        count: r.details?.count ?? 1,
        who: t(`household.kinds.${r.details?.household}`),
        unit: r.details?.unitCode ?? '',
      });
    return `${t(`requests.kinds.${r.kind}`)}${plate ? ` · ${plate}` : ''}`;
  };
  const columns = [
    {
      key: 'what',
      header: t('requests.columns.what'),
      sortValue: what,
      searchValue: what,
      render: r => {
        const [label, rest] = what(r).split(' · ');
        return rest ? (
          <>
            {label} · <bdi>{rest}</bdi>
          </>
        ) : (
          label
        );
      },
    },
    {
      key: 'createdAt',
      header: t('cars.columns.sent'),
      sortValue: r => new Date(r.createdAt),
      searchValue: () => '',
      render: r => <DateTime value={r.createdAt} withTime={false} />,
    },
    {
      key: 'status',
      header: t('cars.columns.status'),
      sortValue: r => r.status,
      searchValue: r => t(`requests.status.${r.status}`),
      render: r => <Badge tone={STATUS_TONE[r.status]}>{t(`requests.status.${r.status}`)}</Badge>,
    },
    {
      key: 'answer',
      header: t('requests.columns.answer'),
      sortable: false,
      searchValue: r => r.decisionNote ?? '',
      render: r => r.decisionNote || NONE,
    },
    ...(onCancel
      ? [
          {
            key: 'cancel',
            header: null,
            sortable: false,
            searchValue: () => '',
            render: r =>
              r.status === 'PENDING' ? (
                <Button size="sm" variant="outline" onClick={() => onCancel(r)}>
                  {t('requests.cancel')}
                </Button>
              ) : null,
          },
        ]
      : []),
  ];
  return (
    <>
      <Input
        aria-label={t('requests.searchMine')}
        placeholder={t('requests.searchMine')}
        type="search"
        value={query}
        onChange={event => setQuery(event.target.value)}
        className="mb-3"
      />
      <DataTable
        columns={columns}
        rows={rows}
        query={query}
        loading={loading}
        error={error}
        onRetry={onRetry}
        empty={t('requests.noneMine')}
        initialSort={{ key: 'createdAt', dir: 'desc' }}
      />
    </>
  );
}

export function AskMoreDialog({ open, title, busy, onClose, onSend }) {
  const { t } = useTranslation();
  const [count, setCount] = useState('1');
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={next => (next ? undefined : onClose())}
      title={title}
      description={t('requests.moreBody')}
      confirmLabel={t('requests.send')}
      tone="primary"
      loading={busy}
      onConfirm={() => onSend(Number(count))}
    >
      <Select
        label={t('requests.howMany')}
        value={count}
        onChange={event => setCount(event.target.value)}
        options={[1, 2, 3, 4, 5].map(n => ({ value: String(n), label: String(n) }))}
      />
    </ConfirmDialog>
  );
}
