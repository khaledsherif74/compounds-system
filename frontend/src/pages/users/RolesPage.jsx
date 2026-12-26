import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { useDispatch } from 'react-redux';
import { rolesApi } from '@/api/roles.api';
import { PageHeader } from '@/components/common/PageHeader';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  ErrorState,
  Input,
  Modal,
  Select,
  Spinner,
} from '@/components/ui';
import { bootstrapSession } from '@/store/auth.slice';
import { getErrorMessage } from '@/utils/apiError';
import { cn } from '@/utils/cn';

const COLUMNS = ['see', 'edit', 'approve'];
const NOT_BUILT = [];
const CUSTOM_BASES = ['OFFICE', 'SUPERVISOR', 'GUARD'];

function AddCustomRole({ bases, onCancel, onSaved }) {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [baseRole, setBaseRole] = useState(bases[0]);
  const [busy, setBusy] = useState(false);
  const save = async event => {
    event.preventDefault();
    setBusy(true);
    try {
      const created = await rolesApi.createCustom({ name: name.trim(), baseRole });
      toast.success(t('usersRoles.custom.created', { name: created.name }));
      onSaved(created);
    } catch (error) {
      toast.error(getErrorMessage(error));
      setBusy(false);
    }
  };
  return (
    <form noValidate onSubmit={save} className="space-y-4">
      <Input
        label={t('usersRoles.custom.name')}
        hint={t('usersRoles.custom.nameHint')}
        required
        maxLength={40}
        autoFocus
        value={name}
        onChange={e => setName(e.target.value)}
      />
      <Select
        label={t('usersRoles.custom.base')}
        hint={t('usersRoles.custom.baseHint')}
        value={baseRole}
        onChange={e => setBaseRole(e.target.value)}
        options={bases.map(value => ({ value, label: t(`roles.${value}`) }))}
      />
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onCancel} disabled={busy}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" loading={busy} disabled={name.trim().length < 2}>
          {t('usersRoles.custom.create')}
        </Button>
      </div>
    </form>
  );
}

const draftOf = role => ({
  permissions: new Set(role.permissions),
  menuHidden: new Set(role.menuHidden),
  scopes: { ...role.scopes },
});

export function toggleCell(draft, feature, column, on) {
  const next = {
    permissions: new Set(draft.permissions),
    menuHidden: new Set(draft.menuHidden),
    scopes: { ...draft.scopes },
  };
  const perms = feature[column] ?? [];
  if (on) {
    perms.forEach(p => next.permissions.add(p));
    if (column !== 'see') feature.see.forEach(p => next.permissions.add(p));
  } else {
    perms.forEach(p => next.permissions.delete(p));
    if (column === 'see') {
      [...(feature.edit ?? []), ...(feature.approve ?? [])].forEach(p =>
        next.permissions.delete(p),
      );
      next.menuHidden.add(feature.key);
    }
  }
  return next;
}

export default function RolesPage() {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const [state, setState] = useState({ loading: true, data: null, error: null });
  const [selected, setSelected] = useState('GUARD');
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await rolesApi.list();
      setState({ loading: false, data, error: null });
    } catch (error) {
      setState({ loading: false, data: null, error: getErrorMessage(error) });
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const allRoles = useMemo(
    () => [...(state.data?.roles ?? []), ...(state.data?.customRoles ?? [])],
    [state.data],
  );
  const role = allRoles.find(r => r.role === selected);
  const nameOf = r => r.name ?? t(`roles.${r.role}`);
  useEffect(() => {
    if (role) setDraft(draftOf(role));
  }, [role]);
  const mine = useMemo(() => new Set(state.data?.myPermissions ?? []), [state.data]);

  if (state.loading) return <Spinner />;
  if (state.error) return <ErrorState message={state.error} onRetry={load} />;
  const { roles, features, scopes } = state.data;
  const customs = state.data.customRoles ?? [];
  const bases = roles.filter(r => r.canEdit && CUSTOM_BASES.includes(r.role)).map(r => r.role);
  const editable = Boolean(role?.canEdit);
  const has = (feature, column) => (feature[column] ?? []).length > 0;
  const checked = (feature, column) =>
    has(feature, column) && feature[column].every(p => draft?.permissions.has(p));
  const allowed = (feature, column) => editable && feature[column].every(p => mine.has(p));

  const save = async () => {
    setBusy(true);
    try {
      await rolesApi.save(selected, {
        permissions: [...draft.permissions],
        menuHidden: [...draft.menuHidden],
        scopes: draft.scopes,
      });
      toast.success(t('usersRoles.roles.saved', { role: nameOf(role) }));
      await load();
      dispatch(bootstrapSession());
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const box = (feature, column) =>
    has(feature, column) ? (
      <input
        type="checkbox"
        className="size-4 accent-[var(--color-primary,#1E7A55)]"
        aria-label={t(`usersRoles.grid.${column}Of`, {
          feature: t(`usersRoles.features.${feature.key}`),
        })}
        checked={checked(feature, column)}
        disabled={!allowed(feature, column)}
        onChange={e => setDraft(d => toggleCell(d, feature, column, e.target.checked))}
      />
    ) : (
      <span className="text-muted">—</span>
    );

  return (
    <>
      <PageHeader
        title={t('usersRoles.roles.title')}
        description={t('usersRoles.roles.subtitle')}
      />
      <div className="grid gap-5 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <Card className="p-4">
          <h2 className="font-bold text-ink">{t('usersRoles.roles.list')}</h2>
          <p className="mb-3 text-xs text-muted">{t('usersRoles.roles.onlyUnder')}</p>
          <ol className="space-y-1">
            {roles
              .filter(r => r.canEdit)
              .flatMap(r => [
                [r.role, r.rank],
                ...customs.filter(c => c.baseRole === r.role).map(c => [c.role, c.rank]),
              ])
              .map(([key, rank]) => {
                const live = allRoles.find(r => r.role === key);
                return (
                  <li key={key}>
                    <button
                      type="button"
                      disabled={!live}
                      onClick={() => setSelected(key)}
                      className={cn(
                        'flex w-full items-start gap-3 rounded-md px-2 py-2 text-start text-sm',
                        selected === key ? 'bg-subtle font-semibold' : 'hover:bg-subtle',
                        !live && 'cursor-default opacity-60 hover:bg-transparent',
                      )}
                    >
                      <span className="mt-0.5 w-4 text-muted">{rank}</span>
                      <span>
                        <span className="block text-ink">
                          {live?.name ?? t(`usersRoles.roleNames.${key}`)}
                        </span>
                        <span className="block text-xs text-muted">
                          {live?.name
                            ? t('usersRoles.custom.basedOn', { role: t(`roles.${live.baseRole}`) })
                            : live
                              ? t(
                                  live.role === 'MANAGER'
                                    ? 'usersRoles.roles.byElhelb'
                                    : `usersRoles.roleHints.${key}`,
                                )
                              : null}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
          </ol>
          {bases.length ? (
            <Button
              variant="outline"
              size="sm"
              className="mt-3 w-full"
              onClick={() => setAdding(true)}
            >
              {t('usersRoles.roles.addCustom')}
            </Button>
          ) : null}
        </Card>

        {role && draft ? (
          <Card className="p-5">
            <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-ink">{nameOf(role)}</h2>
                <p className="text-sm text-muted">
                  {t(
                    role.managedBy === 'ELHELB'
                      ? 'usersRoles.roles.managedElhelb'
                      : 'usersRoles.roles.managedManager',
                  )}
                  {' · '}
                  {role.name
                    ? `${t('usersRoles.custom.basedOn', { role: t(`roles.${role.baseRole}`) })} · `
                    : null}
                  {t('usersRoles.roles.people', { count: role.people })}
                  {role.isDefault ? (
                    <>
                      {' · '}
                      <Badge>{t('usersRoles.roles.default')}</Badge>
                    </>
                  ) : null}
                </p>
              </div>
              {editable ? (
                <div className="flex gap-2">
                  <Button onClick={save} loading={busy}>
                    {t('usersRoles.roles.save')}
                  </Button>
                  <Button
                    variant="outline"
                    disabled={role.isDefault}
                    onClick={() => setResetting(true)}
                  >
                    {t('usersRoles.roles.reset')}
                  </Button>
                  {role.name ? (
                    <Button
                      variant="outline"
                      className="text-danger"
                      disabled={role.people > 0}
                      title={role.people > 0 ? t('usersRoles.custom.inUse') : undefined}
                      onClick={() => setRemoving(true)}
                    >
                      {t('usersRoles.custom.delete')}
                    </Button>
                  ) : null}
                </div>
              ) : (
                <p className="text-sm text-muted">{t('usersRoles.roles.readOnly')}</p>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-line text-muted">
                    <th className="py-2 text-start font-semibold">
                      {t('usersRoles.grid.feature')}
                    </th>
                    <th className="px-2 py-2 font-semibold">{t('usersRoles.grid.menu')}</th>
                    {COLUMNS.map(c => (
                      <th key={c} className="px-2 py-2 font-semibold">
                        {t(`usersRoles.grid.${c}`)}
                      </th>
                    ))}
                    <th className="px-2 py-2 font-semibold">{t('usersRoles.grid.scope')}</th>
                  </tr>
                </thead>
                <tbody>
                  {features.map(f => (
                    <tr key={f.key} className="border-b border-line">
                      <td className="py-2 font-semibold text-ink">
                        {t(`usersRoles.features.${f.key}`)}
                      </td>
                      <td className="px-2 py-2 text-center">
                        <input
                          type="checkbox"
                          className="size-4"
                          aria-label={t('usersRoles.grid.menuOf', {
                            feature: t(`usersRoles.features.${f.key}`),
                          })}
                          checked={checked(f, 'see') && !draft.menuHidden.has(f.key)}
                          disabled={!editable || !checked(f, 'see')}
                          onChange={e =>
                            setDraft(d => {
                              const menuHidden = new Set(d.menuHidden);
                              if (e.target.checked) menuHidden.delete(f.key);
                              else menuHidden.add(f.key);
                              return { ...d, menuHidden };
                            })
                          }
                        />
                      </td>
                      {COLUMNS.map(c => (
                        <td key={c} className="px-2 py-2 text-center">
                          {box(f, c)}
                        </td>
                      ))}
                      <td className="px-2 py-2 text-center">
                        {f.scope ? (
                          <select
                            aria-label={t('usersRoles.grid.scopeOf', {
                              feature: t(`usersRoles.features.${f.key}`),
                            })}
                            className="rounded-md border border-line bg-surface px-2 py-1"
                            disabled={!editable}
                            value={draft.scopes[f.key] ?? 'ALL'}
                            onChange={e =>
                              setDraft(d => ({
                                ...d,
                                scopes: { ...d.scopes, [f.key]: e.target.value },
                              }))
                            }
                          >
                            {scopes.map(s => (
                              <option key={s} value={s}>
                                {t(`usersRoles.scopes.${s}`)}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="text-muted">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {NOT_BUILT.map(key => (
                    <tr key={key} className="border-b border-line">
                      <td className="py-2 font-semibold text-ink">
                        {t(`usersRoles.features.${key}`)}
                      </td>
                      <td colSpan={5} className="px-2 py-2 text-xs text-muted">
                        {t('usersRoles.grid.notBuilt')}
                      </td>
                    </tr>
                  ))}
                  <tr>
                    <td className="py-2 font-semibold text-ink">
                      {t('usersRoles.features.deleteLogs')}
                    </td>
                    <td colSpan={5} className="px-2 py-2 text-xs text-muted">
                      {t('usersRoles.grid.deleteLogsNote')}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-xs text-muted">{t('usersRoles.grid.legend')}</p>
            <p className="mt-1 text-xs text-muted">{t('usersRoles.grid.ceiling')}</p>
          </Card>
        ) : null}
      </div>

      <ConfirmDialog
        open={resetting}
        onOpenChange={setResetting}
        title={t('usersRoles.roles.resetTitle', { role: role ? nameOf(role) : '' })}
        description={t('usersRoles.roles.resetBody')}
        confirmLabel={t('usersRoles.roles.reset')}
        onConfirm={async () => {
          try {
            await rolesApi.reset(selected);
            toast.success(t('usersRoles.roles.resetDone'));
            await load();
            dispatch(bootstrapSession());
          } catch (error) {
            toast.error(getErrorMessage(error));
          }
          setResetting(false);
        }}
      />
      <Modal
        open={adding}
        onOpenChange={setAdding}
        title={t('usersRoles.roles.addCustom')}
        description={t('usersRoles.custom.intro')}
      >
        {adding ? (
          <AddCustomRole
            bases={bases}
            onCancel={() => setAdding(false)}
            onSaved={async created => {
              setAdding(false);
              await load();
              setSelected(`custom:${created.id}`);
            }}
          />
        ) : null}
      </Modal>
      <ConfirmDialog
        open={removing}
        onOpenChange={setRemoving}
        tone="danger"
        title={t('usersRoles.custom.deleteTitle', { name: role?.name ?? '' })}
        description={t('usersRoles.custom.deleteBody')}
        confirmLabel={t('usersRoles.custom.delete')}
        onConfirm={async () => {
          try {
            await rolesApi.removeCustom(role.id);
            toast.success(t('usersRoles.custom.deleted'));
            setSelected(role.baseRole);
            await load();
          } catch (error) {
            toast.error(getErrorMessage(error));
          }
          setRemoving(false);
        }}
      />
    </>
  );
}
