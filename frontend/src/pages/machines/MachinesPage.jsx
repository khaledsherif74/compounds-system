import { useCallback, useEffect, useState } from 'react';
import { formatDistanceToNowStrict } from 'date-fns';
import { ar, enUS } from 'date-fns/locale';
import {
  Bell,
  Building2,
  Check,
  KeyRound,
  MoreHorizontal,
  Pencil,
  Plus,
  Power,
  Smartphone,
  SquareTerminal,
  Trash2,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { machinesApi } from '@/api/machines.api';
import { sitesApi } from '@/api/sites.api';
import { CopyButton } from '@/components/common/CopyButton';
import { PageHeader } from '@/components/common/PageHeader';
import { OwnerSelect } from '@/components/forms/OwnerSelect';
import { StatCard, StatRow } from '@/components/common/StatCard';
import {
  Alert,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  DataTable,
  Drawer,
  Dropdown,
  Input,
  Modal,
  Select,
} from '@/components/ui';
import { PERMISSIONS } from '@/constants/permissions';
import { asMessage } from '@/hooks/usePagedList';
import { usePermission } from '@/hooks/usePermission';
import { useRefreshEvent } from '@/hooks/useRefreshEvent';
import { getErrorMessage } from '@/utils/apiError';
import { buildSitePayload } from '@/utils/sitePayload';
import { SiteForm } from '@/pages/sites/SiteForms';
import { RemotePanel } from './RemotePanel';

const NONE = '—';
const FILTERS = {
  all: () => true,
  online: m => m.status === 'ONLINE',
  offline: m => m.status === 'OFFLINE',
  attention: m => m.needsAttention,
};


const siteName = site => site?.name ?? '';
const siteMatches = (site, q) => `${site.name} ${site.subdomain}`.toLowerCase().includes(q);
const EMPTY_ROW = { name: '', deviceType: '' };

function NewSiteForm({ onSubmit, onCancel }) {
  const { t } = useTranslation();
  const [rows, setRows] = useState([EMPTY_ROW]);
  const setRow = (i, patch) => setRows(rs => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const submit = values => {
    const named = rows.filter(r => r.name.trim());
    if (!named.length || named.some(r => r.name.trim().length < 2)) {
      throw t('machines.form.nameRequired');
    }
    return onSubmit(values, named);
  };
  return (
    <SiteForm site={null} onSubmit={submit} onCancel={onCancel}>
      <fieldset className="space-y-3 rounded-md border border-line p-4">
        <legend className="px-1 text-sm font-medium text-ink">
          {t('machines.newSite.machines')}
        </legend>
        <p className="text-xs text-muted">{t('machines.newSite.machinesHint')}</p>
        {rows.map((row, i) => (
          <div key={i} className="flex items-end gap-2">
            <Input
              label={t('machines.form.name')}
              required
              maxLength={100}
              className="flex-1"
              value={row.name}
              onChange={event => setRow(i, { name: event.target.value })}
            />
            <Input
              label={t('machines.form.deviceType')}
              maxLength={50}
              className="flex-1"
              value={row.deviceType}
              onChange={event => setRow(i, { deviceType: event.target.value })}
            />
            <Button
              variant="ghost"
              size="icon-sm"
              className="mb-1.5"
              aria-label={t('machines.newSite.remove')}
              disabled={rows.length === 1}
              onClick={() => setRows(rs => rs.filter((_, j) => j !== i))}
            >
              <Trash2 aria-hidden="true" className="size-4" />
            </Button>
          </div>
        ))}
        <Button variant="outline" size="sm" onClick={() => setRows(rs => [...rs, EMPTY_ROW])}>
          <Plus aria-hidden="true" className="size-4" />
          {t('machines.newSite.addRow')}
        </Button>
      </fieldset>
    </SiteForm>
  );
}

function MachineForm({ machine, sites, onSubmit, onCancel }) {
  const { t } = useTranslation();
  const [siteId, setSiteId] = useState(machine?.siteId ?? '');
  const [name, setName] = useState(machine?.name ?? '');
  const [deviceType, setDeviceType] = useState(machine?.deviceType ?? '');
  const [remoteAddress, setRemoteAddress] = useState(machine?.remoteAddress ?? '');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const submit = async event => {
    event.preventDefault();
    setError(null);
    if (!machine && !siteId) return setError(t('machines.form.siteRequired'));
    if (name.trim().length < 2) return setError(t('machines.form.nameRequired'));
    setBusy(true);
    try {
      await onSubmit({
        siteId,
        name: name.trim(),
        deviceType: deviceType.trim() || null,
        remoteAddress: remoteAddress.trim() || null,
      });
    } catch (err) {
      setError(getErrorMessage(err));
      setBusy(false);
    }
    return undefined;
  };

  return (
    <form noValidate onSubmit={submit} className="space-y-4">
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {machine ? null : (
        <OwnerSelect
          owners={sites}
          value={siteId}
          onChange={setSiteId}
          label={t('machines.form.site')}
          placeholder={t('team.typeSite')}
          required
          labelOf={siteName}
          subOf={site => site.subdomain}
          matchOf={siteMatches}
        />
      )}
      <Input
        label={t('machines.form.name')}
        hint={t('machines.form.nameHint')}
        required
        maxLength={100}
        value={name}
        onChange={event => setName(event.target.value)}
      />
      <Input
        label={t('machines.form.deviceType')}
        maxLength={50}
        value={deviceType}
        onChange={event => setDeviceType(event.target.value)}
      />
      {machine ? (
        <Input
          label={t('machines.form.remoteAddress')}
          hint={t('machines.form.remoteAddressHint')}
          dir="ltr"
          autoCapitalize="none"
          maxLength={120}
          value={remoteAddress}
          onChange={event => setRemoteAddress(event.target.value)}
        />
      ) : null}
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onCancel} disabled={busy}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" loading={busy}>
          {machine ? t('common.save') : t('machines.add')}
        </Button>
      </div>
    </form>
  );
}

export default function MachinesPage() {
  const { t, i18n } = useTranslation();
  const { can } = usePermission();
  const canControl = can(PERMISSIONS.DEVICES_CONTROL);
  const canAddSite = canControl && can(PERMISSIONS.SITES_MANAGE);
  const [addingSite, setAddingSite] = useState(false);
  const [state, setState] = useState({ loading: true, machines: [], error: null });
  const [sites, setSites] = useState([]);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [form, setForm] = useState(null);
  const [shownKeys, setShownKeys] = useState(null);
  const [rekey, setRekey] = useState(null);
  const [activeId, setActiveId] = useState(null);

  const load = useCallback(async () => {
    setState(current => ({ ...current, loading: true }));
    try {
      setState({ loading: false, machines: await machinesApi.list(), error: null });
    } catch (error) {
      setState(current => ({ ...current, loading: false, error: getErrorMessage(error) }));
    }
  }, []);
  const loadSites = useCallback(
    () =>
      sitesApi
        .list({ page: 1, limit: 100 })
        .then(result => setSites(result.sites))
        .catch(() => setSites([])),
    [],
  );
  useEffect(() => {
    load();
    loadSites();
  }, [load, loadSites]);
  useRefreshEvent(load);

  const { machines } = state;
  const offline = machines.filter(m => m.status === 'OFFLINE');
  const where = m => `${m.siteName} · ${m.gates[0] ?? m.name}`;
  const ago = value =>
    value
      ? t('sites.ago', {
          time: formatDistanceToNowStrict(new Date(value), {
            locale: i18n.language === 'ar' ? ar : enUS,
          }),
        })
      : NONE;
  const num = (v, suffix = '') => (v == null ? NONE : `${Math.round(v)}${suffix}`);

  const save = async values => {
    if (form.machine) {
      await machinesApi.update(form.machine.id, {
        name: values.name,
        deviceType: values.deviceType,
        remoteAddress: values.remoteAddress,
      });
      toast.success(t('machines.messages.updated'));
    } else {
      const { machine, key } = await machinesApi.create(values.siteId, {
        name: values.name,
        deviceType: values.deviceType,
      });
      setShownKeys([{ name: machine.name, key }]);
    }
    setForm(null);
    load();
  };

  const createSite = async (values, rows) => {
    const result = await asMessage(sitesApi.create(buildSitePayload(values, null)));
    toast.success(t('sites.messages.created'));
    if (result?.inviteSent === true) toast.success(t('sites.messages.invited'));
    if (result?.inviteSent === false)
      toast.error(t('sites.messages.inviteFailed'), { duration: 10000 });
    const keys = [];
    // the site already exists here, so a failed machine is reported and can be added later
    for (const row of rows) {
      try {
        const { machine, key } = await machinesApi.create(result.site.id, {
          name: row.name.trim(),
          deviceType: row.deviceType.trim() || null,
        });
        keys.push({ name: machine.name, key });
      } catch (error) {
        toast.error(`${row.name}: ${getErrorMessage(error)}`, { duration: 10000 });
      }
    }
    setAddingSite(false);
    if (keys.length) setShownKeys(keys);
    load();
    loadSites();
  };

  const setActive = async m => {
    try {
      await machinesApi.update(m.id, { isActive: !m.isActive });
      toast.success(
        t(m.isActive ? 'machines.messages.off' : 'machines.messages.on', { name: m.name }),
      );
      load();
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  };

  const makeNewKey = async () => {
    try {
      const { key } = await machinesApi.newKey(rekey.id);
      setShownKeys([{ name: rekey.name, key }]);
      setRekey(null);
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  };

  const active = state.machines.find(m => m.id === activeId) ?? null;
  const columns = [
    {
      key: 'site',
      header: t('machines.columns.site'),
      sortValue: where,
      searchValue: m => `${m.siteName} ${m.name} ${m.gates.join(' ')}`,
      render: m => (
        <span>
          <b className="block">{m.siteName}</b>
          <span className="text-xs text-muted">{m.gates.join(', ') || m.name}</span>
        </span>
      ),
    },
    { key: 'deviceType', header: t('machines.columns.device'), render: m => m.deviceType ?? NONE },
    {
      key: 'status',
      header: t('machines.columns.status'),
      render: m => (
        <span className="flex flex-wrap gap-1">
          <Badge tone={m.status === 'ONLINE' ? 'success' : 'danger'}>
            {t(`health.machineStatus.${m.status}`)}
          </Badge>
          {m.isActive ? null : <Badge tone="neutral">{t('machines.switchedOff')}</Badge>}
          {m.openErrors ? (
            <Badge tone="warning">{t('sites.errorsCount', { count: m.openErrors })}</Badge>
          ) : null}
        </span>
      ),
    },
    {
      key: 'lastSeenAt',
      header: t('machines.columns.lastSeen'),
      sortValue: m => (m.lastSeenAt ? new Date(m.lastSeenAt) : null),
      searchValue: () => '',
      render: m => ago(m.lastSeenAt),
    },
    { key: 'cpuTemp', header: t('machines.columns.cpu'), render: m => num(m.cpuTemp, ' °C') },
    { key: 'ramPct', header: t('machines.columns.ram'), render: m => num(m.ramPct, '%') },
    {
      key: 'diskFreePct',
      header: t('machines.columns.disk'),
      render: m =>
        m.diskFreePct == null ? NONE : t('health.devices.free', { pct: Math.round(m.diskFreePct) }),
    },
    {
      key: 'uptimeSeconds',
      header: t('machines.columns.uptime'),
      render: m =>
        m.uptimeSeconds == null
          ? NONE
          : t('machines.days', { count: Math.floor(m.uptimeSeconds / 86400) }),
    },
    {
      key: 'remote',
      header: t('machines.columns.remote'),
      sortable: false,
      searchValue: () => '',
      render: m => (
        <span className="flex items-center gap-2">
          <Button
            variant={m.id === activeId ? 'primary' : 'outline'}
            size="sm"
            onClick={() => setActiveId(m.id)}
          >
            <SquareTerminal aria-hidden="true" className="size-4" />
            {t('machines.remote.open')}
          </Button>
          {canControl ? (
            <Dropdown
              items={[
                {
                  key: 'edit',
                  label: t('machines.actions.edit'),
                  icon: Pencil,
                  onSelect: () => setForm({ machine: m }),
                },
                {
                  key: 'key',
                  label: t('machines.actions.newKey'),
                  icon: KeyRound,
                  onSelect: () => setRekey(m),
                },
                { key: 'sep', separator: true },
                {
                  key: 'active',
                  label: t(m.isActive ? 'machines.actions.off' : 'machines.actions.on'),
                  icon: Power,
                  tone: m.isActive ? 'danger' : undefined,
                  onSelect: () => setActive(m),
                },
              ]}
              trigger={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t('machines.actions.rowMenu', { name: m.name })}
                >
                  <MoreHorizontal aria-hidden="true" className="size-4" />
                </Button>
              }
            />
          ) : null}
        </span>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title={t('machines.title')}
        description={t('machines.subtitle')}
        actions={
          canControl ? (
            <>
              {canAddSite ? (
                <Button variant="outline" onClick={() => setAddingSite(true)}>
                  <Building2 aria-hidden="true" className="size-4" />
                  {t('sites.add')}
                </Button>
              ) : null}
              <Button onClick={() => setForm({ machine: null })}>
                <Plus aria-hidden="true" className="size-4" />
                {t('machines.add')}
              </Button>
            </>
          ) : null
        }
      />
      <div className="space-y-5">
        <StatRow>
          <StatCard
            label={t('machines.cards.machines')}
            value={machines.length}
            icon={Smartphone}
          />
          <StatCard
            label={t('machines.cards.online')}
            value={machines.length - offline.length}
            icon={Check}
          />
          <StatCard
            label={t('machines.cards.offline')}
            value={offline.length}
            sub={offline[0] ? where(offline[0]) : null}
            icon={X}
            tone={offline.length ? 'bg-danger-soft text-danger-fg' : 'bg-primary-soft text-primary'}
          />
          <StatCard
            label={t('machines.cards.sessions')}
            value={NONE}
            icon={KeyRound}
            tone="bg-info-soft text-info-fg"
          />
        </StatRow>

        <Card className="p-5">
          <div className="mb-3 flex flex-wrap items-end gap-3">
            <Input
              label={t('machines.search')}
              type="search"
              value={query}
              onChange={event => setQuery(event.target.value)}
              className="w-full sm:w-60"
            />
            <Select
              label={t('machines.statusFilter')}
              value={filter}
              onChange={event => setFilter(event.target.value)}
              options={Object.keys(FILTERS).map(value => ({
                value,
                label: t(`machines.filters.${value}`),
              }))}
              className="w-48"
            />
          </div>
          <DataTable
            columns={columns}
            rows={machines.filter(FILTERS[filter])}
            query={query}
            loading={state.loading}
            error={state.error}
            onRetry={load}
            empty={t('machines.empty')}
          />
        </Card>

        <RemotePanel machine={active} canControl={canControl} />

        <p className="flex items-center gap-2 rounded-xl bg-info-soft px-4 py-3 text-sm font-semibold text-info-fg">
          <Bell aria-hidden="true" className="size-4 shrink-0" />
          {t('machines.tunnelNote')}
        </p>
      </div>

      <Drawer
        open={Boolean(form)}
        onOpenChange={next => (next ? undefined : setForm(null))}
        title={form?.machine ? t('machines.editTitle') : t('machines.add')}
      >
        {form ? (
          <MachineForm
            key={form.machine?.id ?? 'new'}
            machine={form.machine}
            sites={sites}
            onSubmit={save}
            onCancel={() => setForm(null)}
          />
        ) : null}
      </Drawer>

      <Drawer
        size="lg"
        open={addingSite}
        onOpenChange={setAddingSite}
        title={t('sites.createTitle')}
        description={t('machines.newSite.hint')}
      >
        {addingSite ? (
          <NewSiteForm onSubmit={createSite} onCancel={() => setAddingSite(false)} />
        ) : null}
      </Drawer>

      <Modal
        open={Boolean(shownKeys)}
        onOpenChange={next => (next ? undefined : setShownKeys(null))}
        title={
          shownKeys?.length === 1
            ? t('machines.key.title', { name: shownKeys[0].name })
            : t('machines.key.titleMany')
        }
        description={t('machines.key.body')}
      >
        <ul className="space-y-3">
          {(shownKeys ?? []).map(k => (
            <li key={k.key}>
              {shownKeys.length > 1 ? (
                <p className="mb-1 text-sm font-semibold text-ink">{k.name}</p>
              ) : null}
              <div className="flex items-center gap-2">
                <code
                  className="min-w-0 flex-1 break-all rounded-md bg-subtle p-3 text-sm"
                  dir="ltr"
                >
                  {k.key}
                </code>
                <CopyButton value={k.key} label={t('machines.key.copy')} />
              </div>
            </li>
          ))}
        </ul>
      </Modal>

      <ConfirmDialog
        open={Boolean(rekey)}
        onOpenChange={next => (next ? undefined : setRekey(null))}
        tone="danger"
        title={t('machines.newKeyConfirm.title', { name: rekey?.name ?? '' })}
        description={t('machines.newKeyConfirm.body')}
        confirmLabel={t('machines.actions.newKey')}
        onConfirm={makeNewKey}
      />
    </>
  );
}
