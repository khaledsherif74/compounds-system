import { useCallback, useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { tenanciesApi } from '@/api/tenancies.api';
import { DateTime } from '@/components/common/DateTime';
import { PageHeader } from '@/components/common/PageHeader';
import { Badge, Button, Card, ConfirmDialog, DataTable, Input } from '@/components/ui';
import { PERMISSIONS, canManageUser } from '@/constants/permissions';
import { usePermission } from '@/hooks/usePermission';
import { getErrorMessage } from '@/utils/apiError';
import { PersonCell } from '@/pages/units/UnitsPage';
import { UserActions } from '@/pages/users/UserActions';

const NONE = '—';
const STATUS_TONE = { ACTIVE: 'success', ENDED: 'neutral', PENDING: 'warning' };
const STEPS = ['ownerAdds', 'account', 'confirm', 'active'];
const RULES = ['sameRules', 'guests', 'notifications', 'family', 'ending'];

function TableCard({ title, badge, note, className = '', search, ...table }) {
  const [query, setQuery] = useState('');
  return (
    <Card className={`p-5 ${className}`}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-bold text-ink">
          {title}
          {badge}
        </h2>
        {note ? <p className="text-sm text-muted">{note}</p> : null}
      </div>
      {table.rows.length ? (
        <Input
          aria-label={search}
          placeholder={search}
          type="search"
          value={query}
          onChange={event => setQuery(event.target.value)}
          className="mb-3"
        />
      ) : null}
      <DataTable query={query} {...table} />
    </Card>
  );
}

export default function TenantsPage() {
  const { t } = useTranslation();
  const { can, role: myRole } = usePermission();
  const canManage = can(PERMISSIONS.UNITS_MANAGE);
  const canEditUsers = can(PERMISSIONS.USERS_MANAGE) && canManageUser(myRole, 'TENANT');
  const [state, setState] = useState({ loading: true, tenancies: [], counts: null, error: null });
  const [rejecting, setRejecting] = useState(null);
  const [reason, setReason] = useState('');
  const [ending, setEnding] = useState(null);
  const [reviving, setReviving] = useState(null);

  const load = useCallback(async () => {
    setState(current => ({ ...current, loading: true }));
    try {
      const result = await tenanciesApi.list();
      setState({ loading: false, tenancies: result.tenancies, counts: result.counts, error: null });
    } catch (error) {
      setState(current => ({ ...current, loading: false, error: getErrorMessage(error) }));
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const act = async (fn, message) => {
    try {
      await fn();
      toast.success(message);
      load();
      return true;
    } catch (error) {
      toast.error(getErrorMessage(error));
      return false;
    }
  };

  const waiting = state.tenancies.filter(x => x.status === 'PENDING');
  const all = state.tenancies.filter(x => x.status !== 'PENDING');
  const counts = state.counts ?? { active: 0, waiting: 0 };
  const name = p => (p ? `${p.firstName} ${p.lastName}` : NONE);
  const unitLink = x =>
    x.unit ? (
      <Link to={`/units/${x.unit.id}`} className="font-bold" dir="ltr">
        {x.unit.code}
      </Link>
    ) : (
      NONE
    );

  const waitingColumns = [
    {
      key: 'request',
      header: t('tenants.columns.request'),
      sortValue: () => 'tenant',
      searchValue: () => t('tenants.newTenant'),
      render: () => <Badge tone="info">{t('tenants.newTenant')}</Badge>,
    },
    {
      key: 'who',
      header: t('tenants.columns.who'),
      sortValue: x => name(x.tenant),
      searchValue: x => `${name(x.tenant)} ${x.tenant?.phone ?? ''}`,
      render: x => <PersonCell person={x.tenant} sub={<span dir="ltr">{x.tenant?.phone}</span>} />,
    },
    {
      key: 'unit',
      header: t('tenants.columns.unit'),
      sortValue: x => x.unit?.code,
      searchValue: x => `${x.unit?.code ?? ''} ${name(x.owner)}`,
      render: unitLink,
    },
    {
      key: 'ownerApprovedAt',
      header: t('tenants.columns.ownerYes'),
      sortValue: x => (x.ownerApprovedAt ? new Date(x.ownerApprovedAt) : null),
      searchValue: () => '',
      render: x =>
        x.ownerApprovedAt ? (
          <span className="flex items-center gap-1">
            <Check aria-hidden="true" className="size-4" />
            <DateTime value={x.ownerApprovedAt} withTime={false} />
          </span>
        ) : (
          NONE
        ),
    },
    {
      key: 'papers',
      header: t('tenants.columns.papers'),
      sortable: false,
      searchValue: () => '',
      render: () => t('tenants.noPapers'),
    },
    ...(canManage
      ? [
          {
            key: 'act',
            header: null,
            sortable: false,
            searchValue: () => '',
            render: x => (
              <span className="flex justify-end gap-2">
                <Button
                  size="sm"
                  onClick={() =>
                    act(
                      () => tenanciesApi.confirm(x.id),
                      t('tenants.messages.confirmed', { name: name(x.tenant) }),
                    )
                  }
                >
                  {t('tenants.confirm')}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="text-danger"
                  onClick={() => {
                    setReason('');
                    setRejecting(x);
                  }}
                >
                  {t('tenants.reject')}
                </Button>
              </span>
            ),
          },
        ]
      : []),
  ];

  const allColumns = [
    {
      key: 'tenant',
      header: t('tenants.columns.tenant'),
      sortValue: x => name(x.tenant),
      searchValue: x => `${name(x.tenant)} ${x.unit?.code ?? ''} ${name(x.owner)}`,
      render: x => (
        <PersonCell
          person={x.tenant}
          sub={`${x.unit?.code ?? NONE} · ${t('tenants.owner')} ${name(x.owner)}`}
        />
      ),
    },
    {
      key: 'since',
      header: t('tenants.columns.since'),
      sortValue: x => (x.confirmedAt ? new Date(x.confirmedAt) : null),
      searchValue: () => '',
      render: x => (x.confirmedAt ? <DateTime value={x.confirmedAt} withTime={false} /> : NONE),
    },
    {
      key: 'family',
      header: t('tenants.columns.family'),
      className: 'px-2',
      headerClassName: 'px-2',
    },
    { key: 'cars', header: t('tenants.columns.cars'), className: 'px-2', headerClassName: 'px-2' },
    {
      key: 'status',
      header: t('tenants.columns.status'),
      searchValue: x => t(`tenants.status.${x.status}`),
      render: x => <Badge tone={STATUS_TONE[x.status]}>{t(`tenants.status.${x.status}`)}</Badge>,
    },
    {
      key: 'act',
      header: null,
      sortable: false,
      searchValue: () => '',
      render: x => (
        <span className="ms-auto flex max-w-[18.5rem] flex-wrap gap-2 [&>*]:grow">
          {x.unit ? (
            <Link
              to={`/units/${x.unit.id}`}
              className="inline-flex h-8 items-center justify-center rounded-md border border-line px-3 text-sm font-semibold text-ink hover:bg-subtle"
            >
              {t('tenants.unit')}
            </Link>
          ) : null}
          {canEditUsers && x.tenant ? (
            <UserActions user={{ ...x.tenant, role: 'TENANT' }} onChanged={load} />
          ) : null}
          {canManage && x.status === 'ACTIVE' ? (
            <Button
              size="sm"
              variant="outline"
              className="text-danger"
              onClick={() => setEnding(x)}
            >
              {t('tenants.endNow')}
            </Button>
          ) : null}
          {canManage && x.status === 'ENDED' ? (
            <Button size="sm" variant="outline" onClick={() => setReviving(x)}>
              {t('tenants.reactivate')}
            </Button>
          ) : null}
        </span>
      ),
    },
  ];

  return (
    <>
      <PageHeader title={t('tenants.title')} description={t('tenants.subtitle')} />
      <div className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <Card className="p-4">
            <p className="text-sm font-semibold text-muted">{t('tenants.cards.active')}</p>
            <p className="mt-1 text-3xl font-extrabold text-ink">{counts.active}</p>
          </Card>
          <Card className="p-4">
            <p className="text-sm font-semibold text-muted">{t('tenants.cards.waiting')}</p>
            <p className="mt-1 text-3xl font-extrabold text-warning-fg">{counts.waiting}</p>
          </Card>
        </div>

        <TableCard
          className="border-warning"
          title={t('tenants.waitingTitle')}
          badge={<Badge tone="warning">{waiting.length}</Badge>}
          note={t('tenants.ownerSaidYes')}
          search={t('tenants.searchWaiting')}
          columns={waitingColumns}
          rows={waiting}
          loading={state.loading}
          error={state.error}
          onRetry={load}
          empty={t('tenants.noneWaiting')}
        />

        <TableCard
          title={t('tenants.allTitle')}
          search={t('tenants.searchAll')}
          columns={allColumns}
          rows={all}
          loading={state.loading}
          error={state.error}
          onRetry={load}
          empty={t('tenants.noneYet')}
        />

        <Card className="p-5">
          <h2 className="mb-3 text-lg font-bold text-ink">{t('tenants.how.title')}</h2>
          <ol className="grid gap-3 md:grid-cols-4">
            {STEPS.map((key, i) => (
              <li key={key} className="rounded-lg bg-subtle p-4">
                <p className="flex items-center gap-2 font-bold text-ink">
                  <span className="flex size-6 items-center justify-center rounded-full bg-primary text-xs text-white">
                    {i + 1}
                  </span>
                  {t(`tenants.how.${key}`)}
                </p>
                <p className="mt-1 text-sm text-muted">{t(`tenants.how.${key}Hint`)}</p>
              </li>
            ))}
          </ol>
          <ul className="mt-4 grid gap-2 text-sm text-ink md:grid-cols-2">
            {RULES.map(key => (
              <li key={key} className="flex gap-2">
                <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
                <span>{t(`tenants.rules.${key}`)}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <ConfirmDialog
        open={Boolean(rejecting)}
        onOpenChange={next => (next ? undefined : setRejecting(null))}
        title={t('tenants.rejectTitle', { name: name(rejecting?.tenant) })}
        description={t('tenants.rejectBody')}
        confirmLabel={t('tenants.reject')}
        confirmDisabled={reason.trim().length < 5}
        onConfirm={async () => {
          if (
            await act(
              () => tenanciesApi.reject(rejecting.id, reason.trim()),
              t('tenants.messages.rejected'),
            )
          ) {
            setRejecting(null);
          }
        }}
      >
        <Input
          label={t('gates.toggle.reason')}
          hint={t('gates.toggle.reasonHint', { min: 5, max: 255 })}
          required
          maxLength={255}
          value={reason}
          onChange={event => setReason(event.target.value)}
        />
      </ConfirmDialog>

      <ConfirmDialog
        open={Boolean(ending)}
        onOpenChange={next => (next ? undefined : setEnding(null))}
        title={t('tenants.endTitle', { name: name(ending?.tenant) })}
        description={t('tenants.endBody')}
        confirmLabel={t('tenants.endNow')}
        onConfirm={async () => {
          if (await act(() => tenanciesApi.end(ending.id), t('tenants.messages.ended')))
            setEnding(null);
        }}
      />

      <ConfirmDialog
        open={Boolean(reviving)}
        onOpenChange={next => (next ? undefined : setReviving(null))}
        tone="primary"
        title={t('tenants.reactivateTitle', { name: name(reviving?.tenant) })}
        description={t('tenants.reactivateBody')}
        confirmLabel={t('tenants.reactivate')}
        onConfirm={async () => {
          if (
            await act(() => tenanciesApi.reactivate(reviving.id), t('tenants.messages.reactivated'))
          )
            setReviving(null);
        }}
      />
    </>
  );
}
