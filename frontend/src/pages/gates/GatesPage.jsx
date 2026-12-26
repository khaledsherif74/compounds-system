import { useCallback, useEffect, useState } from 'react';
import { Plus, Power, Search, Settings } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useDispatch, useSelector } from 'react-redux';
import { sitesApi } from '@/api/sites.api';
import { PageHeader } from '@/components/common/PageHeader';
import { GateForm } from '@/components/forms/GateForm';
import { Badge, Button, Card, ConfirmDialog, DataTable, Drawer, Input } from '@/components/ui';
import { REQUEST_STATUS } from '@/constants/enums';
import { PERMISSIONS } from '@/constants/permissions';
import { usePermission } from '@/hooks/usePermission';
import { selectCurrentUser, selectGateById, selectGatesState } from '@/store/selectors';
import { fetchGates } from '@/store/gates.slice';
import { SiteSetup } from './SiteSetup';
import { GatesManageView } from './GatesManageView';
import { useGateActions } from './useGateActions';

const REASON_MIN = 5;
const REASON_MAX = 255;
const NONE = '—';
const ALL = { page: 1, limit: 100 };

export default function GatesPage() {
  const { can } = usePermission();
  return can(PERMISSIONS.GATES_MANAGE) ? <GatesAdminPage /> : <GatesManageView />;
}

function GatesAdminPage() {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const { can } = usePermission();
  const actions = useGateActions();
  const user = useSelector(selectCurrentUser);

  const canManage = can(PERMISSIONS.GATES_MANAGE);
  const canDelete = can(PERMISSIONS.GATES_DELETE);
  const canToggle = can(PERMISSIONS.GATES_TOGGLE);

  const { items, status, error } = useSelector(selectGatesState);
  const [query, setQuery] = useState('');
  const [machines, setMachines] = useState([]);
  const [formKey, setFormKey] = useState(0);
  const [editingId, setEditingId] = useState(null);
  const editing = useSelector(state => selectGateById(state, editingId));
  const [deleting, setDeleting] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [toggleTarget, setToggleTarget] = useState(null);
  const [toggleBusy, setToggleBusy] = useState(false);
  const [reason, setReason] = useState('');

  const load = useCallback(() => dispatch(fetchGates(ALL)), [dispatch]);
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    if (canManage && user?.site?.id) {
      sitesApi
        .machines(user.site.id)
        .then(setMachines)
        .catch(() => setMachines([]));
    }
  }, [canManage, user?.site?.id]);

  const machineName = id => machines.find(m => m.id === id)?.name ?? NONE;
  const loading = status === REQUEST_STATUS.LOADING || status === REQUEST_STATUS.IDLE;

  const create = async values => {
    await actions.create(values);
    setFormKey(k => k + 1);
    load();
  };

  const saveEdit = async values => {
    if (await actions.update(editing, values)) load();
    setEditingId(null);
  };

  const handleToggle = async () => {
    setToggleBusy(true);
    const done = await actions.toggle(toggleTarget, reason.trim());
    setToggleBusy(false);
    if (done) setToggleTarget(null);
  };

  const handleDelete = async () => {
    setDeleteBusy(true);
    const removed = await actions.remove(deleting);
    setDeleteBusy(false);
    if (!removed) return;
    setDeleting(null);
    setEditingId(null);
    load();
  };

  const directionText = gate => gate.direction.map(d => t(`gates.directions.${d}`)).join(' · ');

  const columns = [
    { key: 'gateName', header: t('gates.columns.gate'), render: g => <b>{g.gateName}</b> },
    {
      key: 'gateCode',
      header: t('gates.columns.code'),
      render: g => <span dir="ltr">{g.gateCode}</span>,
    },
    {
      key: 'direction',
      header: t('gates.columns.direction'),
      sortValue: directionText,
      render: directionText,
    },
    ...(canManage
      ? [
          {
            key: 'cameraStreamUrl',
            header: t('gates.columns.camera'),
            className: 'max-w-[14rem] truncate text-muted',
            render: g => <span dir="ltr">{g.cameraStreamUrl ?? NONE}</span>,
          },
          {
            key: 'machineId',
            header: t('gates.columns.machine'),
            sortValue: g => (g.machineId ? machineName(g.machineId) : null),
            searchValue: g => machineName(g.machineId),
            render: g => machineName(g.machineId),
          },
          {
            key: 'relay',
            header: t('gates.columns.barrier'),
            sortValue: g => g.relayEntryId ?? g.relayExitId,
            searchValue: g => `${g.relayEntryId ?? ''} ${g.relayExitId ?? ''}`,
            render: g => (
              <span dir="ltr">
                {[g.relayEntryId, g.relayExitId].filter(Boolean).join(' · ') || NONE}
              </span>
            ),
          },
        ]
      : []),
    {
      key: 'isActive',
      header: t('gates.columns.status'),
      sortValue: g => (g.isActive ? 1 : 0),
      searchValue: g => t(g.isActive ? 'gates.status.on' : 'gates.status.off'),
      render: g => (
        <Badge tone={g.isActive ? 'success' : 'neutral'}>
          {t(g.isActive ? 'gates.status.on' : 'gates.status.off')}
        </Badge>
      ),
    },
    ...(canManage || canToggle
      ? [
          {
            key: 'actions',
            header: null,
            sortable: false,
            searchValue: () => '',
            render: g => (
              <span className="flex justify-end gap-2">
                {canManage ? (
                  <Button
                    variant="outline"
                    size="sm"
                    aria-label={t('gates.actions.editName', { name: g.gateName })}
                    onClick={() => setEditingId(g.id)}
                  >
                    <Settings aria-hidden="true" className="size-4" />
                    {t('gates.actions.edit')}
                  </Button>
                ) : null}
                {canToggle ? (
                  <Button
                    variant="outline"
                    size="sm"
                    aria-label={t(
                      g.isActive ? 'gates.actions.turnOffName' : 'gates.actions.turnOnName',
                      {
                        name: g.gateName,
                      },
                    )}
                    onClick={() => {
                      setReason('');
                      setToggleTarget(g);
                    }}
                  >
                    <Power aria-hidden="true" className="size-4" />
                    {t(g.isActive ? 'gates.actions.turnOff' : 'gates.actions.turnOn')}
                  </Button>
                ) : null}
              </span>
            ),
          },
        ]
      : []),
  ];

  const scrollToAdd = () => {
    const el = document.getElementById('add-gate');
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el?.querySelector('input')?.focus({ preventScroll: true });
  };

  return (
    <>
      <PageHeader
        title={t('gates.title')}
        description={t(canManage ? 'gates.subtitleAdmin' : 'gates.subtitle')}
      />
      <div className="space-y-5">
        <Card className="p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-ink">{t('gates.title')}</h2>
            <div className="flex items-center gap-2">
              <Input
                aria-label={t('gates.search')}
                type="search"
                startIcon={Search}
                value={query}
                onChange={event => setQuery(event.target.value)}
                className="w-48"
              />
              {canManage ? (
                <Button onClick={scrollToAdd}>
                  <Plus aria-hidden="true" className="size-4" />
                  {t('gates.add')}
                </Button>
              ) : null}
            </div>
          </div>
          <DataTable
            columns={columns}
            rows={items}
            query={query}
            loading={loading}
            error={status === REQUEST_STATUS.FAILED ? error : null}
            onRetry={load}
            empty={t('gates.emptyTitle')}
          />
          {canManage ? <p className="mt-3 text-sm text-muted">{t('gates.offKeepsLogs')}</p> : null}
        </Card>

        {canManage ? (
          <Card className="p-5" id="add-gate">
            <h2 className="mb-3 text-lg font-bold text-ink">{t('gates.createTitle')}</h2>
            <GateForm key={formKey} mode="create" machines={machines} onSubmit={create} />
          </Card>
        ) : null}

        {user?.isSystemAdmin && user.site ? <SiteSetup site={user.site} /> : null}
      </div>

      <Drawer
        size="lg"
        open={Boolean(editing)}
        onOpenChange={next => (next ? undefined : setEditingId(null))}
        title={t('gates.editTitle')}
      >
        {editing ? (
          <GateForm
            key={editing.id}
            mode="edit"
            compact
            gate={editing}
            machines={machines}
            onSubmit={saveEdit}
            onCancel={() => setEditingId(null)}
            onDelete={canDelete ? () => setDeleting(editing) : undefined}
          />
        ) : null}
      </Drawer>

      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={next => (next ? undefined : setDeleting(null))}
        title={t('gates.delete.title', { name: deleting?.gateName ?? '' })}
        description={t('gates.delete.body')}
        confirmLabel={t('gates.actions.delete')}
        loading={deleteBusy}
        onConfirm={handleDelete}
      />

      <ConfirmDialog
        open={Boolean(toggleTarget)}
        onOpenChange={next => (next ? undefined : setToggleTarget(null))}
        tone={toggleTarget?.isActive ? 'danger' : 'primary'}
        title={t(toggleTarget?.isActive ? 'gates.toggle.offTitle' : 'gates.toggle.onTitle', {
          name: toggleTarget?.gateName ?? '',
        })}
        description={t('gates.toggle.body')}
        confirmLabel={t(toggleTarget?.isActive ? 'gates.toggle.off' : 'gates.toggle.on')}
        loading={toggleBusy}
        confirmDisabled={reason.trim().length < REASON_MIN}
        onConfirm={handleToggle}
      >
        <Input
          label={t('gates.toggle.reason')}
          hint={t('gates.toggle.reasonHint', { min: REASON_MIN, max: REASON_MAX })}
          required
          minLength={REASON_MIN}
          maxLength={REASON_MAX}
          value={reason}
          onChange={event => setReason(event.target.value)}
        />
      </ConfirmDialog>
    </>
  );
}
