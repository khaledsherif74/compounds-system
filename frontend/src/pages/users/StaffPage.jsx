import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { rolesApi } from '@/api/roles.api';
import { usersApi } from '@/api/users.api';
import { PageHeader } from '@/components/common/PageHeader';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  DataTable,
  Drawer,
  Input,
  Select,
} from '@/components/ui';
import { canManageUser, getAssignableRoles, PERMISSIONS } from '@/constants/permissions';
import { STAFF_ROLES } from '@/constants/roles';
import { usePermission } from '@/hooks/usePermission';
import { getErrorMessage } from '@/utils/apiError';
import { PersonCell } from '@/pages/units/UnitsPage';
import { UserActions } from './UserActions';

const EGYPT_MOBILE = /^01[0125][0-9]{8}$/;
const ALL = { staff: true, page: 1, limit: 100 };

const CREATED_BY = [
  ['MANAGER', 'usersRoles.createdBy.elhelb'],
  ['OFFICE', 'usersRoles.createdBy.manager'],
  ['SUPERVISOR', 'usersRoles.createdBy.manager'],
  ['GUARD', 'usersRoles.createdBy.managerOffice'],
];

export const splitName = full => {
  const parts = full.trim().split(/\s+/);
  return { firstName: parts[0] ?? '', lastName: parts.slice(1).join(' ') };
};

function AddStaff({ roles, customs = [], onSaved, onCancel }) {
  const { t } = useTranslation();
  const [form, setForm] = useState({
    name: '',
    phone: '',
    email: '',
    role: roles[0] ?? '',
    password: '',
  });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const set = key => e => setForm(f => ({ ...f, [key]: e.target.value }));

  const save = async event => {
    event.preventDefault();
    const { firstName, lastName } = splitName(form.name);
    const next = {};
    if (firstName.length < 2 || lastName.length < 2) next.name = t('usersRoles.add.nameHint');
    if (!EGYPT_MOBILE.test(form.phone.trim())) next.phone = t('usersRoles.add.phoneHint');
    if (!form.role) next.role = t('validation.required');
    if (form.password && form.password.length < 6)
      next.password = t('validation.minLength', { min: 6 });
    if (!form.password && !form.email.trim()) next.email = t('usersRoles.add.needEmail');
    setErrors(next);
    if (Object.keys(next).length) return;
    const custom = customs.find(c => c.role === form.role);
    setBusy(true);
    try {
      const result = await usersApi.create({
        firstName,
        lastName,
        username: form.phone.trim(),
        phone: form.phone.trim(),
        email: form.email.trim() || null,
        role: custom ? custom.baseRole : form.role,
        ...(custom ? { customRoleId: custom.id } : {}),
        ...(form.password ? { password: form.password } : {}),
      });
      toast.success(t('usersRoles.add.created'));
      if (result?.data?.inviteSent === true) toast.success(t('usersRoles.add.invited'));
      if (result?.data?.inviteSent === false)
        toast.error(t('usersRoles.add.inviteFailed'), { duration: 10000 });
      onSaved();
    } catch (error) {
      toast.error(getErrorMessage(error));
      setBusy(false);
    }
  };

  return (
    <form noValidate onSubmit={save} className="space-y-4">
      <h3 className="font-bold text-ink">{t('usersRoles.add.details')}</h3>
      <Input
        label={t('usersRoles.add.fullName')}
        required
        value={form.name}
        onChange={set('name')}
        error={errors.name}
      />
      <Input
        label={t('usersRoles.add.phone')}
        required
        inputMode="numeric"
        hint={t('usersRoles.add.phoneHint')}
        value={form.phone}
        onChange={set('phone')}
        error={errors.phone}
      />
      <Input
        label={t('usersRoles.add.email')}
        hint={t('usersRoles.add.optional')}
        type="email"
        value={form.email}
        onChange={set('email')}
        error={errors.email}
      />
      <Select
        label={t('usersRoles.add.role')}
        required
        value={form.role}
        onChange={set('role')}
        error={errors.role}
        options={roles.flatMap(value => [
          { value, label: t(`roles.${value}`) },
          ...customs
            .filter(c => c.baseRole === value)
            .map(c => ({ value: c.role, label: `${c.name} (${t(`roles.${value}`)})` })),
        ])}
      />
      <Input
        label={t('usersRoles.add.password')}
        hint={t('usersRoles.add.passwordHint')}
        type="password"
        autoComplete="new-password"
        value={form.password}
        onChange={set('password')}
        error={errors.password}
      />
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onCancel} disabled={busy}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" loading={busy}>
          {t('usersRoles.add.create')}
        </Button>
      </div>
      <Card className="p-4">
        <h3 className="mb-2 font-bold text-ink">{t('usersRoles.add.whoTitle')}</h3>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-start text-muted">
              <th className="py-1 text-start font-semibold">{t('usersRoles.add.roleCol')}</th>
              <th className="py-1 text-start font-semibold">{t('usersRoles.add.createdByCol')}</th>
            </tr>
          </thead>
          <tbody>
            {CREATED_BY.map(([role, by]) => (
              <tr key={role} className="border-t border-line">
                <td className="py-1.5">{t(`roles.${role}`)}</td>
                <td className="py-1.5">{t(by)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-xs text-muted">{t('usersRoles.add.ceiling')}</p>
      </Card>
    </form>
  );
}

export default function StaffPage() {
  const { t } = useTranslation();
  const { role: myRole, can } = usePermission();
  const [state, setState] = useState({ loading: true, users: [], error: null });
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const [turning, setTurning] = useState(null);
  const [customs, setCustoms] = useState([]);
  const canRoles = can(PERMISSIONS.ROLES_MANAGE);
  useEffect(() => {
    if (!canRoles) return;
    rolesApi
      .list()
      .then(r => setCustoms(r.customRoles ?? []))
      .catch(() => setCustoms([]));
  }, [canRoles]);

  const load = useCallback(async () => {
    setState(s => ({ ...s, loading: true }));
    try {
      const result = await usersApi.list(ALL);
      setState({ loading: false, users: result.users, error: null });
    } catch (error) {
      setState(s => ({ ...s, loading: false, error: getErrorMessage(error) }));
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const canManage = can(PERMISSIONS.USERS_MANAGE);
  const staffRoles = getAssignableRoles(myRole).filter(r => STAFF_ROLES.includes(r));
  const name = u => `${u.firstName} ${u.lastName}`.trim();

  const columns = [
    {
      key: 'user',
      header: t('usersRoles.columns.user'),
      sortValue: name,
      searchValue: u => `${name(u)} ${u.username}`,
      render: u => <PersonCell person={u} sub={`@${u.username}`} />,
    },
    {
      key: 'phone',
      header: t('usersRoles.columns.phone'),
      sortValue: u => u.phone,
      render: u => <span dir="ltr">{u.phone}</span>,
    },
    {
      key: 'role',
      header: t('usersRoles.columns.role'),
      sortValue: u => STAFF_ROLES.indexOf(u.role),
      searchValue: u => u.customRoleName ?? t(`roles.${u.role}`),
      render: u => u.customRoleName ?? t(`roles.${u.role}`),
    },
    {
      key: 'status',
      header: t('usersRoles.columns.status'),
      sortValue: u => (u.isActive ? 0 : 1),
      searchValue: u => t(u.isActive ? 'usersRoles.active' : 'usersRoles.off'),
      render: u => (
        <Badge tone={u.isActive ? 'success' : 'neutral'}>
          {t(u.isActive ? 'usersRoles.active' : 'usersRoles.off')}
        </Badge>
      ),
    },
    {
      key: 'act',
      header: null,
      sortable: false,
      searchValue: () => '',
      render: u =>
        canManage && canManageUser(myRole, u.role) ? (
          <span className="flex justify-end gap-2">
            <UserActions user={u} onChanged={load} />
            <Button
              size="sm"
              variant="outline"
              className={u.isActive ? 'text-danger' : undefined}
              onClick={() => setTurning(u)}
            >
              {t(u.isActive ? 'usersRoles.turnOff' : 'usersRoles.turnOn')}
            </Button>
          </span>
        ) : null,
    },
  ];

  const addButton =
    canManage && staffRoles.length ? (
      <Button onClick={() => setAdding(true)}>
        <Plus aria-hidden="true" className="size-4" />
        {t('usersRoles.addUser')}
      </Button>
    ) : null;

  return (
    <>
      <PageHeader
        title={t('usersRoles.title')}
        description={t('usersRoles.subtitle')}
        actions={addButton}
      />
      <Card className="p-5">
        <h2 className="mb-3 text-lg font-bold text-ink">{t('usersRoles.tableTitle')}</h2>
        <Input
          aria-label={t('usersRoles.search')}
          placeholder={t('usersRoles.search')}
          type="search"
          value={query}
          onChange={e => setQuery(e.target.value)}
          className="mb-3"
        />
        <DataTable
          columns={columns}
          rows={state.users}
          query={query}
          loading={state.loading}
          error={state.error}
          onRetry={load}
          empty={t('usersRoles.empty')}
        />
        <p className="mt-2 text-xs text-muted">{t('units.sortHint')}</p>
        <p className="text-xs text-muted">{t('usersRoles.ownersElsewhere')}</p>
      </Card>

      <Drawer
        size="lg"
        open={adding}
        onOpenChange={setAdding}
        title={t('usersRoles.addUser')}
        description={t('usersRoles.add.subtitle')}
      >
        {adding ? (
          <AddStaff
            roles={staffRoles}
            customs={customs}
            onCancel={() => setAdding(false)}
            onSaved={() => {
              setAdding(false);
              load();
            }}
          />
        ) : null}
      </Drawer>

      <ConfirmDialog
        open={Boolean(turning)}
        onOpenChange={open => (open ? undefined : setTurning(null))}
        tone={turning?.isActive ? 'danger' : 'primary'}
        title={t(turning?.isActive ? 'usersRoles.turnOffTitle' : 'usersRoles.turnOnTitle', {
          name: turning ? name(turning) : '',
        })}
        description={t(turning?.isActive ? 'usersRoles.turnOffBody' : 'usersRoles.turnOnBody')}
        confirmLabel={t(turning?.isActive ? 'usersRoles.turnOff' : 'usersRoles.turnOn')}
        onConfirm={async () => {
          try {
            await usersApi.setActive(turning.id, !turning.isActive);
            toast.success(t(turning.isActive ? 'usersRoles.turnedOff' : 'usersRoles.turnedOn'));
            load();
          } catch (error) {
            toast.error(getErrorMessage(error));
          }
          setTurning(null);
        }}
      />
    </>
  );
}
