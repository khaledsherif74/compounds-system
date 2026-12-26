import { useCallback, useEffect, useMemo, useState } from 'react';
import { formatDistanceToNowStrict } from 'date-fns';
import { ar, enUS } from 'date-fns/locale';
import {
  Bell,
  Building2,
  Check,
  DoorOpen,
  Info,
  Link2,
  MoreHorizontal,
  Pause,
  Pencil,
  Play,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { sitesApi } from '@/api/sites.api';
import { PageHeader } from '@/components/common/PageHeader';
import { StatCard, StatRow } from '@/components/common/StatCard';
import {
  Badge,
  Button,
  Card,
  Checkbox,
  ConfirmDialog,
  DataTable,
  Drawer,
  Dropdown,
  Input,
  Select,
} from '@/components/ui';
import { PERMISSIONS } from '@/constants/permissions';
import { asMessage } from '@/hooks/usePagedList';
import { usePermission } from '@/hooks/usePermission';
import { useRefreshEvent } from '@/hooks/useRefreshEvent';
import { getErrorMessage } from '@/utils/apiError';
import { buildLinkPayload, buildSitePayload } from '@/utils/sitePayload';
import { siteAddress, siteUrl } from '@/utils/siteHost';
import { LinkMemberForm, SiteForm } from './SiteForms';

const SORTS = {
  worst: { key: 'errors', dir: 'desc' },
  az: { key: 'site', dir: 'asc' },
  newest: null,
};
const problemCount = site => (site.health?.openErrors ?? 0) + (site.health?.machinesOffline ?? 0);
const hasProblem = site => problemCount(site) > 0;
const reports = site => (site.health?.machinesTotal ?? 0) > 0;
const NONE = '—';


export default function SitesPage() {
  const { t, i18n } = useTranslation();
  const { can } = usePermission();
  const canManage = can(PERMISSIONS.SITES_MANAGE);

  const [state, setState] = useState({ loading: true, sites: [], problems: [], error: null });
  const [query, setQuery] = useState('');
  const [sortChoice, setSortChoice] = useState('worst');
  const [sort, setSort] = useState(SORTS.worst);
  const [problemsOnly, setProblemsOnly] = useState(false);
  const [showArchived, setShowArchived] = useState(false);

  const [editing, setEditing] = useState(null);
  const [linking, setLinking] = useState(null);
  const [statusTarget, setStatusTarget] = useState(null);
  const [statusBusy, setStatusBusy] = useState(false);

  const load = useCallback(async () => {
    setState(current => ({ ...current, loading: true }));
    try {
      const result = await sitesApi.list({
        page: 1,
        limit: 100,
        includeArchived: showArchived || undefined,
      });
      setState({
        loading: false,
        sites: result.sites,
        problems: result.problems ?? [],
        error: null,
      });
    } catch (error) {
      setState(current => ({ ...current, loading: false, error: getErrorMessage(error) }));
    }
  }, [showArchived]);
  useEffect(() => {
    load();
  }, [load]);
  useRefreshEvent(load);

  const { sites, problems } = state;
  const anyReports = sites.some(reports);
  const withProblems = sites.filter(hasProblem).length;
  const subdomainOf = id => sites.find(x => x.id === id)?.subdomain;
  const gatesTotal = sites.reduce((sum, s) => sum + (s.health?.gatesTotal ?? 0), 0);
  const linked = sites.filter(s => s.health?.gatesOnline != null);
  const gatesOnline = linked.length
    ? linked.reduce((sum, s) => sum + s.health.gatesOnline, 0)
    : NONE;
  const gatesText = s => `${s.health?.gatesOnline ?? NONE} / ${s.health?.gatesTotal ?? 0}`;
  const rows = useMemo(() => {
    const base =
      sortChoice === 'newest'
        ? [...sites].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
        : [...sites].sort((a, b) => a.name.localeCompare(b.name));
    return problemsOnly ? base.filter(hasProblem) : base;
  }, [sites, sortChoice, problemsOnly]);

  const ago = value =>
    value
      ? t('sites.ago', {
          time: formatDistanceToNowStrict(new Date(value), {
            locale: i18n.language === 'ar' ? ar : enUS,
          }),
        })
      : NONE;

  const rowMenu = site => [
    { key: 'edit', label: t('sites.actions.edit'), icon: Pencil, onSelect: () => setEditing(site) },
    { key: 'link', label: t('sites.actions.link'), icon: Link2, onSelect: () => setLinking(site) },
    { key: 'sep', separator: true },
    {
      key: 'status',
      label: t(
        site.status === 'ACTIVE'
          ? 'sites.actions.suspend'
          : site.status === 'ARCHIVED'
            ? 'sites.actions.restore'
            : 'sites.actions.activate',
      ),
      icon: site.status === 'ACTIVE' ? Pause : Play,
      tone: site.status === 'ACTIVE' ? 'danger' : undefined,
      onSelect: () => setStatusTarget(site),
    },
  ];

  const columns = [
    {
      key: 'site',
      header: t('sites.columns.site'),
      sortValue: s => s.name,
      render: s => (
        <span className="flex items-center gap-2.5 font-bold">
          <span
            aria-hidden="true"
            className={`size-2 rounded-full ${hasProblem(s) ? 'bg-danger' : s.status === 'ACTIVE' ? 'bg-primary' : 'bg-faint'}`}
          />
          {s.name}
          {s.status === 'ACTIVE' ? null : (
            <Badge tone="warning">{t(`sites.status.${s.status}`)}</Badge>
          )}
        </span>
      ),
    },
    {
      key: 'address',
      header: t('sites.columns.address'),
      sortValue: s => s.subdomain,
      searchValue: s => siteAddress(s.subdomain),
      className: 'text-muted',
      render: s => <span dir="ltr">{siteAddress(s.subdomain)}</span>,
    },
    {
      key: 'gates',
      header: t('sites.columns.gatesOnline'),
      sortValue: s => s.health?.gatesOnline ?? null,
      render: s => <span dir="ltr">{gatesText(s)}</span>,
    },
    {
      key: 'cameras',
      header: t('sites.columns.cameras'),
      sortValue: s => s.health?.camerasTotal,
      render: s =>
        s.health?.camerasTotal ? (
          <span dir="ltr">{`${s.health.camerasOnline} / ${s.health.camerasTotal}`}</span>
        ) : (
          NONE
        ),
    },
    {
      key: 'lastPlate',
      header: t('sites.columns.lastPlate'),
      sortValue: s => (s.health?.lastPlateAt ? new Date(s.health.lastPlateAt) : null),
      searchValue: () => '',
      render: s => ago(s.health?.lastPlateAt),
    },
    {
      key: 'version',
      header: t('sites.columns.version'),
      sortValue: s => s.health?.version,
      render: s => <span dir="ltr">{s.health?.version ?? NONE}</span>,
    },
    {
      key: 'errors',
      header: t('sites.columns.errors'),
      sortValue: s => (reports(s) || hasProblem(s) ? problemCount(s) : null),
      render: s =>
        reports(s) || hasProblem(s) ? (
          <Badge tone={hasProblem(s) ? 'danger' : 'success'}>
            {hasProblem(s) ? t('sites.errorsCount', { count: problemCount(s) }) : 0}
          </Badge>
        ) : (
          NONE
        ),
    },
    ...(canManage
      ? [
          {
            key: 'menu',
            header: null,
            sortable: false,
            searchValue: () => '',
            className: 'w-12',
            render: s => (
              <span
                onClick={e => e.stopPropagation()}
                onKeyDown={e => e.stopPropagation()}
                role="presentation"
              >
                <Dropdown
                  items={rowMenu(s)}
                  trigger={
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={t('sites.actions.rowMenu', { name: s.name })}
                    >
                      <MoreHorizontal aria-hidden="true" className="size-4" />
                    </Button>
                  }
                />
              </span>
            ),
          },
        ]
      : []),
  ];

  const saveEdit = async values => {
    const body = buildSitePayload(values, editing);
    if (Object.keys(body).length === 0) {
      toast(t('sites.messages.noChanges'));
    } else {
      await asMessage(sitesApi.update(editing.id, body));
      toast.success(t('sites.messages.updated'));
    }
    setEditing(null);
    load();
  };

  const linkMember = async values => {
    await asMessage(sitesApi.linkMember(linking.id, buildLinkPayload(values)));
    toast.success(t('sites.messages.linked', { name: linking.name }));
    setLinking(null);
    load();
  };

  const suspending = statusTarget?.status === 'ACTIVE';
  const changeStatus = async () => {
    setStatusBusy(true);
    try {
      await sitesApi.update(statusTarget.id, { status: suspending ? 'SUSPENDED' : 'ACTIVE' });
      toast.success(
        t(suspending ? 'sites.messages.suspended' : 'sites.messages.activated', {
          name: statusTarget.name,
        }),
      );
      setStatusTarget(null);
      load();
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setStatusBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        title={t('sites.title')}
        description={t('sites.subtitle')}
      />

      <div className="space-y-5">
        {!anyReports ? (
          <div className="flex items-center gap-4 rounded-xl bg-subtle p-5">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-surface text-muted">
              <Info aria-hidden="true" className="size-6" />
            </span>
            <div>
              <p className="text-lg font-bold text-ink">
                {t('sites.summary', { count: sites.length })}
              </p>
              <p className="text-sm text-muted">{t('sites.healthPending')}</p>
            </div>
          </div>
        ) : problems.length ? (
          <div className="flex items-center gap-4 rounded-xl bg-danger-soft p-5">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-danger-solid text-white">
              <X aria-hidden="true" className="size-6" />
            </span>
            <div>
              <p className="text-lg font-bold text-danger-fg">
                {t('sites.summaryProblems', {
                  count: sites.length,
                  normal: sites.length - withProblems,
                  problems: withProblems,
                })}
              </p>
              <p className="text-sm text-danger-fg">{t('sites.problemsFirst')}</p>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-4 rounded-xl bg-primary-soft p-5">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary text-white">
              <Check aria-hidden="true" className="size-6" />
            </span>
            <div>
              <p className="text-lg font-bold text-primary-ink">
                {t('sites.summaryNormal', { count: sites.length })}
              </p>
              <p className="text-sm text-primary-ink">{t('sites.allWorking')}</p>
            </div>
          </div>
        )}

        <StatRow>
          <StatCard label={t('sites.cards.sites')} value={sites.length} icon={Building2} />
          <StatCard
            label={t('sites.cards.gatesOnline')}
            value={`${gatesOnline} / ${gatesTotal}`}
            icon={DoorOpen}
          />
          <StatCard
            label={t('sites.cards.openProblems')}
            value={anyReports || problems.length ? problems.length : NONE}
            icon={Bell}
          />
        </StatRow>

        {problems.length ? (
          <Card className="p-5">
            <h2 className="mb-3 text-lg font-bold text-ink">{t('sites.problemsTitle')}</h2>
            <DataTable
              rowKey={p => `${p.siteId}-${p.kind}-${p.where}-${p.since}`}
              rows={problems}
              initialSort={null}
              columns={[
                {
                  key: 'level',
                  header: t('sites.problemColumns.level'),
                  render: p => (
                    <Badge tone={p.level === 'CRITICAL' ? 'danger' : 'warning'}>
                      {t(`health.levels.${p.level}`)}
                    </Badge>
                  ),
                },
                {
                  key: 'where',
                  header: t('sites.problemColumns.where'),
                  sortValue: p => `${p.siteName} ${p.where ?? ''}`,
                  render: p => (
                    <span>
                      {p.siteName} ›{' '}
                      <b>
                        {[p.where, t(`health.kinds.${p.kind}`, { defaultValue: p.kind })]
                          .filter(Boolean)
                          .join(' · ')}
                      </b>
                    </span>
                  ),
                },
                {
                  key: 'since',
                  header: t('sites.problemColumns.since'),
                  sortValue: p => (p.since ? new Date(p.since) : null),
                  render: p => ago(p.since),
                },
                {
                  key: 'open',
                  header: null,
                  sortable: false,
                  render: p => (
                    <Button
                      size="sm"
                      onClick={() =>
                        window.location.assign(`${siteUrl(subdomainOf(p.siteId))}system-health`)
                      }
                    >
                      {t('sites.openProblem')}
                    </Button>
                  ),
                },
              ]}
            />
          </Card>
        ) : null}

        <Card className="flex flex-wrap items-end gap-3 p-5">
          <Input
            label={t('sites.search')}
            type="search"
            value={query}
            onChange={event => setQuery(event.target.value)}
            className="w-full sm:w-60"
          />
          <Select
            label={t('sites.sort')}
            value={sortChoice}
            onChange={event => {
              setSortChoice(event.target.value);
              setSort(SORTS[event.target.value]);
            }}
            options={[
              { value: 'worst', label: t('sites.sortWorst') },
              { value: 'az', label: t('sites.sortAz') },
              { value: 'newest', label: t('sites.sortNewest') },
            ]}
            className="w-40"
          />
          <Checkbox
            label={t('sites.onlyProblems')}
            checked={problemsOnly}
            onCheckedChange={checked => setProblemsOnly(checked === true)}
            className="mb-2.5"
          />
          <Checkbox
            label={t('sites.showArchived')}
            checked={showArchived}
            onCheckedChange={checked => setShowArchived(checked === true)}
            className="mb-2.5"
          />
        </Card>

        <Card className="p-5">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-bold text-ink">{t('sites.tableTitle')}</h2>
            <p className="text-sm text-muted">{t('sites.clickHint')}</p>
          </div>
          <DataTable
            columns={columns}
            rows={rows}
            query={query}
            sort={sort}
            onSortChange={setSort}
            loading={state.loading}
            error={state.error}
            onRetry={load}
            empty={problemsOnly ? t('sites.noProblems') : t('sites.emptyTitle')}
            onRowClick={site => window.location.assign(siteUrl(site.subdomain))}
            rowLabel={site => t('sites.openSite', { name: site.name })}
          />
        </Card>

      </div>

      <Drawer
        size="lg"
        open={Boolean(editing)}
        onOpenChange={next => (next ? undefined : setEditing(null))}
        title={t('sites.editTitle')}
      >
        {editing ? (
          <SiteForm
            key={editing.id}
            site={editing}
            onSubmit={saveEdit}
            onCancel={() => setEditing(null)}
          />
        ) : null}
      </Drawer>

      <Drawer
        open={Boolean(linking)}
        onOpenChange={next => (next ? undefined : setLinking(null))}
        title={t('sites.linkTitle', { name: linking?.name ?? '' })}
        description={t('sites.hints.link')}
      >
        {linking ? (
          <LinkMemberForm
            key={linking.id}
            onSubmit={linkMember}
            onCancel={() => setLinking(null)}
          />
        ) : null}
      </Drawer>

      <ConfirmDialog
        open={Boolean(statusTarget)}
        onOpenChange={next => (next ? undefined : setStatusTarget(null))}
        tone={suspending ? 'danger' : 'primary'}
        title={t(suspending ? 'sites.suspend.title' : 'sites.activate.title', {
          name: statusTarget?.name ?? '',
        })}
        description={t(suspending ? 'sites.suspend.body' : 'sites.activate.body')}
        confirmLabel={t(suspending ? 'sites.actions.suspend' : 'sites.actions.activate')}
        loading={statusBusy}
        onConfirm={changeStatus}
      />
    </>
  );
}
