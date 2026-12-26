import { useCallback, useEffect, useState } from 'react';
import { formatDistanceToNowStrict } from 'date-fns';
import { ar, enUS } from 'date-fns/locale';
import {
  Bell,
  Check,
  MoreHorizontal,
  Pencil,
  Plus,
  Power,
  Settings,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { sitesApi } from '@/api/sites.api';
import { teamApi } from '@/api/team.api';
import { PageHeader } from '@/components/common/PageHeader';
import { StatCard, StatRow } from '@/components/common/StatCard';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  DataTable,
  Drawer,
  Dropdown,
  Input,
} from '@/components/ui';
import { useAuth } from '@/hooks/useAuth';
import { asMessage } from '@/hooks/usePagedList';
import { useRefreshEvent } from '@/hooks/useRefreshEvent';
import { getErrorMessage } from '@/utils/apiError';
import { buildTeamPayload } from '@/utils/teamPayload';
import { TeamForm } from './TeamForm';

const ALL = { page: 1, limit: 100 };
const ONLINE_MINUTES = 5;
const NONE = '—';
const LEVEL_TONE = { OWNER: 'danger', ENGINEER: 'info', SUPPORT: 'neutral' };

const isOnline = m =>
  m.lastActiveAt && Date.now() - new Date(m.lastActiveAt) < ONLINE_MINUTES * 60_000;
const initials = m => `${m.firstName?.[0] ?? ''}${m.lastName?.[0] ?? ''}`.toUpperCase();


export default function TeamPage() {
  const { t, i18n } = useTranslation();
  const { user: me } = useAuth();
  const [state, setState] = useState({ loading: true, members: [], error: null });
  const [perms, setPerms] = useState({ grantable: [], levelPermissions: null });
  const [sites, setSites] = useState([]);
  const [query, setQuery] = useState('');
  const [formKey, setFormKey] = useState(0);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    setState(current => ({ ...current, loading: true }));
    try {
      const result = await teamApi.list(ALL);
      setState({ loading: false, members: result.members, error: null });
      setPerms({
        grantable: result.grantable ?? [],
        levelPermissions: result.levelPermissions ?? null,
      });
    } catch (error) {
      setState(current => ({ ...current, loading: false, error: getErrorMessage(error) }));
    }
  }, []);
  useEffect(() => {
    load();
    sitesApi
      .list(ALL)
      .then(result => setSites(result.sites))
      .catch(() => setSites([]));
  }, [load]);
  useRefreshEvent(load);

  const { members } = state;
  const siteName = id => sites.find(site => site.id === id)?.name ?? id;
  const sitesText = m =>
    m.allSites ? t('team.allSites') : m.siteIds.map(siteName).join(', ') || NONE;
  const locked = m => m.adminLevel === 'OWNER' || m.id === me?.id;
  const ago = value =>
    value
      ? t('sites.ago', {
          time: formatDistanceToNowStrict(new Date(value), {
            locale: i18n.language === 'ar' ? ar : enUS,
          }),
        })
      : NONE;

  const create = async values => {
    await asMessage(teamApi.create(buildTeamPayload(values, null)));
    toast.success(t('team.messages.created'));
    setFormKey(k => k + 1);
    load();
  };

  const saveEdit = async values => {
    const body = buildTeamPayload(values, editing);
    if (Object.keys(body).length === 0) {
      toast(t('team.messages.noChanges'));
    } else {
      await asMessage(teamApi.update(editing.id, body));
      toast.success(t('team.messages.updated'));
    }
    setEditing(null);
    load();
  };

  const toggle = async member => {
    setBusyId(member.id);
    try {
      await teamApi.setActive(member.id, !member.isActive);
      load();
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusyId(null);
    }
  };

  const remove = async () => {
    setBusyId(deleting.id);
    try {
      await teamApi.remove(deleting.id);
      toast.success(t('team.messages.deleted'));
      setDeleting(null);
      load();
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusyId(null);
    }
  };

  const goToAdd = () => {
    const el = document.getElementById('add-member');
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el?.querySelector('input')?.focus({ preventScroll: true });
  };
  const addButton = (
    <Button onClick={goToAdd}>
      <Plus aria-hidden="true" className="size-4" />
      {t('team.add')}
    </Button>
  );

  const columns = [
    {
      key: 'member',
      header: t('team.columns.member'),
      sortValue: m => `${m.firstName} ${m.lastName}`,
      searchValue: m => `${m.firstName} ${m.lastName} ${m.username} ${m.phone}`,
      render: m => (
        <span className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-subtle text-xs font-bold text-ink"
          >
            {initials(m)}
          </span>
          <span>
            <b className="block">{`${m.firstName} ${m.lastName}`}</b>
            <span className="text-xs text-muted" dir="ltr">
              {m.phone}
            </span>
          </span>
        </span>
      ),
    },
    {
      key: 'level',
      header: t('team.columns.level'),
      sortValue: m => m.adminLevel,
      searchValue: m => t(`team.levels.${m.adminLevel}`),
      render: m => (
        <Badge tone={LEVEL_TONE[m.adminLevel]}>{t(`team.levels.${m.adminLevel}`)}</Badge>
      ),
    },
    {
      key: 'sites',
      header: t('team.columns.sites'),
      sortValue: sitesText,
      render: m => (m.isActive ? sitesText(m) : NONE),
    },
    {
      key: 'lastActiveAt',
      header: t('team.columns.lastActive'),
      sortValue: m => (m.lastActiveAt ? new Date(m.lastActiveAt) : null),
      searchValue: () => '',
      render: m => ago(m.lastActiveAt),
    },
    {
      key: 'isActive',
      header: t('team.columns.status'),
      sortValue: m => (m.isActive ? 1 : 0),
      searchValue: m => t(m.isActive ? 'team.status.active' : 'team.status.off'),
      render: m => (
        <Badge tone={m.isActive ? 'success' : 'neutral'}>
          {t(m.isActive ? 'team.status.active' : 'team.status.off')}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: null,
      sortable: false,
      searchValue: () => '',
      render: m => (
        <span className="flex items-center justify-end gap-2">
          {m.adminLevel === 'OWNER' ? (
            <span className="text-sm text-muted">{t('team.cantTurnOffOwner')}</span>
          ) : m.id === me?.id ? null : (
            <Button variant="outline" size="sm" loading={busyId === m.id} onClick={() => toggle(m)}>
              <Power aria-hidden="true" className="size-4" />
              {t(m.isActive ? 'team.turnOffEverywhere' : 'team.turnOn')}
            </Button>
          )}
          <Dropdown
            items={[
              {
                key: 'edit',
                label: t('team.actions.edit'),
                icon: Pencil,
                onSelect: () => setEditing(m),
              },
              ...(locked(m)
                ? []
                : [
                    { key: 'sep', separator: true },
                    {
                      key: 'delete',
                      label: t('team.actions.delete'),
                      icon: Trash2,
                      tone: 'danger',
                      onSelect: () => setDeleting(m),
                    },
                  ]),
            ]}
            trigger={
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={t('team.actions.rowMenu', { name: `${m.firstName} ${m.lastName}` })}
              >
                <MoreHorizontal aria-hidden="true" className="size-4" />
              </Button>
            }
          />
        </span>
      ),
    },
  ];

  return (
    <>
      <PageHeader title={t('team.title')} description={t('team.subtitle')} actions={addButton} />
      <div className="space-y-5">
        <StatRow>
          <StatCard label={t('team.cards.members')} value={members.length} icon={Users} />
          <StatCard
            label={t('team.cards.engineers')}
            value={members.filter(m => m.adminLevel === 'ENGINEER').length}
            icon={Settings}
          />
          <StatCard
            label={t('team.cards.support')}
            value={members.filter(m => m.adminLevel === 'SUPPORT').length}
            icon={UserPlus}
          />
          <StatCard
            label={t('team.cards.online')}
            value={members.filter(isOnline).length}
            icon={Check}
          />
        </StatRow>

        <Card className="p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-ink">{t('team.tableTitle')}</h2>
            <div className="flex items-center gap-2">
              <Input
                aria-label={t('team.search')}
                type="search"
                value={query}
                onChange={event => setQuery(event.target.value)}
                className="w-48"
              />
              {addButton}
            </div>
          </div>
          <DataTable
            columns={columns}
            rows={members}
            query={query}
            loading={state.loading}
            error={state.error}
            onRetry={load}
            empty={t('team.emptyTitle')}
          />
        </Card>

        <Card className="p-5" id="add-member">
          <h2 className="mb-3 text-lg font-bold text-ink">{t('team.createTitle')}</h2>
          <TeamForm
            key={`${formKey}-${perms.grantable.length}`}
            member={null}
            sites={sites}
            {...perms}
            onSubmit={create}
          />
        </Card>

        <p className="flex items-center gap-2 rounded-xl bg-info-soft px-4 py-3 text-sm font-semibold text-info-fg">
          <Bell aria-hidden="true" className="size-4 shrink-0" />
          {t('team.footer')}
        </p>
      </div>

      <Drawer
        size="lg"
        open={Boolean(editing)}
        onOpenChange={next => (next ? undefined : setEditing(null))}
        title={t('team.editTitle')}
      >
        {editing ? (
          <TeamForm
            key={editing.id}
            member={editing}
            sites={sites}
            {...perms}
            onSubmit={saveEdit}
            onCancel={() => setEditing(null)}
          />
        ) : null}
      </Drawer>

      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={next => (next ? undefined : setDeleting(null))}
        title={t('team.delete.title', {
          name: deleting ? `${deleting.firstName} ${deleting.lastName}` : '',
        })}
        description={t('team.delete.body')}
        confirmLabel={t('team.actions.delete')}
        loading={busyId === deleting?.id}
        onConfirm={remove}
      />
    </>
  );
}
