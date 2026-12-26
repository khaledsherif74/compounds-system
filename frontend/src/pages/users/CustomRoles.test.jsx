import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { PERMISSIONS as P } from '@/constants/permissions';
import auth from '@/store/auth.slice';
import { rolesApi } from '@/api/roles.api';
import { usersApi } from '@/api/users.api';
import RolesPage from './RolesPage';
import StaffPage from './StaffPage';

const ID = '11111111-2222-3333-4444-555555555555';
const guard = {
  role: 'GUARD',
  rank: 5,
  managedBy: 'MANAGER',
  canEdit: true,
  isDefault: true,
  people: 2,
  permissions: [],
  scopes: {},
  menuHidden: [],
};
vi.mock('@/api/roles.api', () => ({
  rolesApi: {
    list: vi.fn(async () => ({
      features: [],
      scopes: ['ALL', 'TODAY'],
      myPermissions: [],
      roles: [guard],
      customRoles: [
        {
          ...guard,
          role: `custom:${ID}`,
          id: ID,
          name: 'Gate Lead',
          baseRole: 'GUARD',
          people: 0,
        },
      ],
    })),
    createCustom: vi.fn(async body => ({ id: ID, ...body })),
    removeCustom: vi.fn(async () => ({})),
    save: vi.fn(),
    reset: vi.fn(),
  },
}));
vi.mock('@/api/users.api', () => ({
  usersApi: {
    list: vi.fn(async () => ({ users: [] })),
    create: vi.fn(async () => ({})),
    setActive: vi.fn(),
  },
}));
vi.mock('@/api/auth.api', () => ({ authApi: { getMe: vi.fn(async () => ({})) } }));

const renderAs = Page => {
  const store = configureStore({
    reducer: { auth },
    preloadedState: {
      auth: {
        user: {
          id: 'me',
          role: 'MANAGER',
          effectiveRole: 'MANAGER',
          permissions: [P.ROLES_MANAGE, P.USERS_VIEW, P.USERS_MANAGE],
        },
        status: 'succeeded',
      },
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

describe('custom roles (screen 16 "Add custom role")', () => {
  it('lists the custom role under its base, adds one, deletes an unused one', async () => {
    renderAs(RolesPage);
    const item = await screen.findByRole('button', { name: /gate lead/i });
    expect(item).toHaveTextContent('Based on Security Guard');
    await userEvent.click(screen.getByRole('button', { name: 'Add custom role' }));
    await userEvent.type(screen.getByLabelText(/role name/i), 'Night Guard');
    await userEvent.click(screen.getByRole('button', { name: 'Add role' }));
    await waitFor(() =>
      expect(rolesApi.createCustom).toHaveBeenCalledWith({
        name: 'Night Guard',
        baseRole: 'GUARD',
      }),
    );
    await userEvent.click(await screen.findByRole('button', { name: /gate lead/i }));
    await userEvent.click(screen.getByRole('button', { name: 'Delete role' }));
    await userEvent.click(screen.getAllByRole('button', { name: 'Delete role' }).at(-1));
    await waitFor(() => expect(rolesApi.removeCustom).toHaveBeenCalledWith(ID));
  });

  it('Add user offers the custom role and sends its base role + id', async () => {
    renderAs(StaffPage);
    await userEvent.click((await screen.findAllByRole('button', { name: 'Add user' }))[0]);
    await waitFor(() =>
      expect(
        screen.getByRole('option', { name: 'Gate Lead (Security Guard)' }),
      ).toBeInTheDocument(),
    );
    await userEvent.type(screen.getByLabelText(/full name/i), 'Nabil Hassan');
    await userEvent.type(screen.getByLabelText(/^phone/i), '01234567890');
    await userEvent.type(screen.getByLabelText(/^password/i), 'secret12');
    await userEvent.selectOptions(screen.getByLabelText(/^role/i), `custom:${ID}`);
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }));
    await waitFor(() =>
      expect(usersApi.create).toHaveBeenCalledWith(
        expect.objectContaining({ role: 'GUARD', customRoleId: ID }),
      ),
    );
  });
});
