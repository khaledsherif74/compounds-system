import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { PERMISSIONS as P } from '@/constants/permissions';
import auth from '@/store/auth.slice';
import { usersApi } from '@/api/users.api';
import { rolesApi } from '@/api/roles.api';
import StaffPage, { splitName } from './StaffPage';
import RolesPage, { toggleCell } from './RolesPage';

vi.mock('@/api/users.api', () => ({
  usersApi: {
    list: vi.fn(async () => ({
      users: [
        {
          id: 'u1',
          firstName: 'Sara',
          lastName: 'Mostafa',
          username: 'subadmin',
          phone: '01000000002',
          role: 'MANAGER',
          isActive: true,
        },
        {
          id: 'u2',
          firstName: 'Khaled',
          lastName: 'Sherif',
          username: 'guard1',
          phone: '01000000004',
          role: 'GUARD',
          isActive: true,
        },
      ],
    })),
    create: vi.fn(async () => ({})),
    setActive: vi.fn(async () => ({})),
  },
}));
vi.mock('@/api/auth.api', () => ({ authApi: { getMe: vi.fn(async () => ({})) } }));

const cars = {
  key: 'cars',
  see: ['vehicles:view'],
  edit: ['vehicles:create'],
  approve: ['vehicles:review'],
};
const logs = {
  key: 'accessLogs',
  see: ['access-logs:view'],
  edit: ['access-logs:create'],
  scope: true,
};
vi.mock('@/api/roles.api', () => ({
  rolesApi: {
    list: vi.fn(async () => ({
      features: [cars, logs],
      scopes: ['ALL', 'TODAY'],
      myPermissions: ['vehicles:view', 'vehicles:create', 'access-logs:view', 'access-logs:create'],
      roles: [
        {
          role: 'MANAGER',
          rank: 2,
          managedBy: 'ELHELB',
          canEdit: false,
          isDefault: true,
          people: 1,
          permissions: [],
          scopes: {},
          menuHidden: [],
        },
        {
          role: 'GUARD',
          rank: 5,
          managedBy: 'MANAGER',
          canEdit: true,
          isDefault: true,
          people: 6,
          permissions: ['access-logs:view', 'access-logs:create'],
          scopes: { accessLogs: 'TODAY' },
          menuHidden: [],
        },
      ],
    })),
    save: vi.fn(async () => ({})),
    reset: vi.fn(async () => ({})),
  },
}));

const renderAs = (Page, role, permissions) => {
  const store = configureStore({
    reducer: { auth },
    preloadedState: {
      auth: { user: { id: 'me', role, effectiveRole: role, permissions }, status: 'succeeded' },
    },
  });
  render(
    <Provider store={store}>
      <MemoryRouter>
        <Page />
      </MemoryRouter>
    </Provider>,
  );
};

describe('StaffPage (screen 14 + 15)', () => {
  it('lists staff; manager adds a staff account with a role under his own; no turn off on another manager', async () => {
    renderAs(StaffPage, 'MANAGER', [P.USERS_VIEW, P.USERS_MANAGE, P.ROLES_MANAGE]);
    expect(await screen.findByText('Sara Mostafa')).toBeInTheDocument();
    expect(
      within(screen.getByText('Sara Mostafa').closest('tr')).queryByRole('button', {
        name: 'Turn off',
      }),
    ).toBeNull();
    expect(
      within(screen.getByText('Khaled Sherif').closest('tr')).getByRole('button', {
        name: 'Turn off',
      }),
    ).toBeInTheDocument();

    await userEvent.click(screen.getAllByRole('button', { name: 'Add user' })[0]);
    const role = screen.getByLabelText(/^role/i);
    const options = within(role)
      .getAllByRole('option')
      .map(o => o.value);
    expect(options).toEqual(['OFFICE', 'SUPERVISOR', 'GUARD']);

    await userEvent.type(screen.getByLabelText(/full name/i), 'Nabil Hassan Ali');
    await userEvent.type(screen.getByLabelText(/^phone/i), '0123');
    await userEvent.type(screen.getByLabelText(/^password/i), 'secret12');
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }));
    expect(usersApi.create).not.toHaveBeenCalled();
    await userEvent.clear(screen.getByLabelText(/^phone/i));
    await userEvent.type(screen.getByLabelText(/^phone/i), '01234567890');
    await userEvent.selectOptions(role, 'GUARD');
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }));
    await waitFor(() =>
      expect(usersApi.create).toHaveBeenCalledWith(
        expect.objectContaining({
          firstName: 'Nabil',
          lastName: 'Hassan Ali',
          username: '01234567890',
          role: 'GUARD',
        }),
      ),
    );
  });

  it('splitName', () => {
    expect(splitName('  Omar   El Sayed ')).toEqual({ firstName: 'Omar', lastName: 'El Sayed' });
  });
});

describe('RolesPage (screen 16)', () => {
  it('grid rules: no "See" removes add/edit/delete and the menu icon; ticking add/edit ticks See', () => {
    const d = {
      permissions: new Set(['vehicles:view', 'vehicles:create', 'vehicles:review']),
      menuHidden: new Set(),
      scopes: {},
    };
    const off = toggleCell(d, cars, 'see', false);
    expect([...off.permissions]).toEqual([]);
    expect(off.menuHidden.has('cars')).toBe(true);
    const on = toggleCell(
      { permissions: new Set(), menuHidden: new Set(), scopes: {} },
      cars,
      'edit',
      true,
    );
    expect([...on.permissions].sort()).toEqual(['vehicles:create', 'vehicles:view']);
  });

  it('edits the guard role: rights I lack are locked, roles above me are hidden, save sends the grid', async () => {
    renderAs(RolesPage, 'MANAGER', [P.ROLES_MANAGE, P.USERS_VIEW]);
    expect(await screen.findByText(/6 people have this role/)).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Delete or approve Cars' })).toBeDisabled();
    await userEvent.click(screen.getByRole('checkbox', { name: 'Add or edit Cars' }));
    expect(screen.getByRole('checkbox', { name: 'See Cars' })).toBeChecked();
    expect(screen.getByRole('combobox', { name: 'Data scope for Access logs' })).toHaveValue(
      'TODAY',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(rolesApi.save).toHaveBeenCalledWith(
        'GUARD',
        expect.objectContaining({
          permissions: expect.arrayContaining([
            'vehicles:view',
            'vehicles:create',
            'access-logs:view',
          ]),
          scopes: { accessLogs: 'TODAY' },
        }),
      ),
    );

    expect(screen.queryByRole('button', { name: /compound manager/i })).not.toBeInTheDocument();
  });
});
