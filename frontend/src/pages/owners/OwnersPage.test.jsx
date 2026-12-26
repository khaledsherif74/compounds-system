import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { PERMISSIONS as P } from '@/constants/permissions';
import auth from '@/store/auth.slice';
import { usersApi } from '@/api/users.api';
import { ownerSignupsApi } from '@/api/ownerSignups.api';
import JoinPage from '@/pages/auth/JoinPage';
import { matchUnit } from './OwnerInvites';
import OwnersPage from './OwnersPage';

vi.mock('@/api/tenancies.api', () => ({
  tenanciesApi: {
    owners: vi.fn(async () => ({
      owners: [
        {
          id: 'o1',
          firstName: 'Omar',
          lastName: 'Lotfy',
          phone: '01000000005',
          email: 'o@x.com',
          isActive: true,
          units: [
            { id: 'u1', code: 'B12-304' },
            { id: 'u2', code: 'C-1' },
          ],
          tenants: [],
        },
        {
          id: 'o2',
          firstName: 'Mona',
          lastName: 'Ali',
          phone: '01000000009',
          email: null,
          isActive: false,
          units: [],
          tenants: [],
        },
      ],
      counts: { owners: 2, multiUnit: 1, noUnit: 1, invitesNotOpened: null },
    })),
  },
}));
vi.mock('@/api/units.api', () => ({
  unitsApi: {
    list: vi.fn(async () => ({
      units: [
        { id: 'u9', code: 'A-111', owner: null },
        { id: 'u8', code: 'B-200', owner: { firstName: 'Omar', lastName: 'Lotfy' } },
      ],
    })),
    linkOwner: vi.fn(),
  },
}));
vi.mock('@/api/users.api', () => ({
  usersApi: { list: vi.fn(async () => ({ users: [] })), create: vi.fn(async () => ({})) },
}));

vi.mock('@/api/ownerSignups.api', () => ({
  ownerSignupsApi: {
    list: vi.fn(async () => ({
      token: 'tok',
      signups: [
        { id: 's1', firstName: 'Sara', lastName: 'Adel', phone: '01155566677', email: null, unitCode: 'a 111', createdAt: '2026-12-26T10:00:00Z' },
      ],
    })),
    accept: vi.fn(async () => ({})),
    reject: vi.fn(async () => null),
    openLink: vi.fn(async () => ({ siteName: 'Ethmar' })),
    signUp: vi.fn(async () => ({ sent: true })),
  },
}));

const renderAs = (permissions, role) => {
  const store = configureStore({
    reducer: { auth },
    preloadedState: { auth: { user: { id: 'me', effectiveRole: role, permissions }, status: 'succeeded' } },
  });
  render(
    <Provider store={store}>
      <MemoryRouter>
        <Routes>
          <Route path="/" element={<OwnersPage />} />
          <Route path="/owners/:id" element={<p>owner page</p>} />
        </Routes>
      </MemoryRouter>
    </Provider>,
  );
};

describe('OwnersPage', () => {
  it('owner with 2 units shows both codes; cards; turned-off owner', async () => {
    renderAs([P.UNITS_VIEW, P.UNITS_MANAGE]);
    expect(await screen.findByText('B12-304, C-1')).toBeInTheDocument();
    expect(screen.getByText('Turned off')).toBeInTheDocument();
    expect(
      screen.getByText('With more than 1 unit', { selector: 'p' }).nextSibling,
    ).toHaveTextContent('1');
  });

  it('add new owner: full name split, phone is the login, unit picked from empty units', async () => {
    renderAs([P.UNITS_VIEW, P.UNITS_MANAGE]);
    await screen.findByText('B12-304, C-1');
    const openForm = () => userEvent.click(screen.getByRole('button', { name: 'Add owner' }));
    await openForm();
    await userEvent.type(screen.getByLabelText(/full name/i), 'Sara Mostafa Ali');
    // closed by mistake: what was typed is still there
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await openForm();
    const f = within(screen.getByRole('dialog', { name: 'Add new owner' }));
    expect(f.getByLabelText(/full name/i)).toHaveValue('Sara Mostafa Ali');
    await userEvent.type(f.getByLabelText(/^phone/i), '01012345678');
    await userEvent.click(f.getByRole('combobox', { name: /link to unit/i }));
    // a unit that already has an owner asks about co-ownership; "No" lets you pick again
    await userEvent.click(await screen.findByRole('option', { name: /B-200/ }));
    expect(await screen.findByText('Unit B-200 already has an owner')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'No, choose another unit' }));
    await userEvent.click(f.getByRole('combobox', { name: /link to unit/i }));
    await userEvent.click(await screen.findByRole('option', { name: /A-111/ }));
    await userEvent.click(f.getByRole('button', { name: 'Add owner' }));
    await waitFor(() =>
      expect(usersApi.create).toHaveBeenCalledWith({
        firstName: 'Sara',
        lastName: 'Mostafa Ali',
        username: '01012345678',
        phone: '01012345678',
        email: null,
        role: 'OWNER',
        unitCode: 'A-111',
      }),
    );
  });

  it('clicking the row opens the owner; buttons inside the row do not', async () => {
    renderAs([P.UNITS_VIEW, P.UNITS_MANAGE, P.USERS_MANAGE], 'MANAGER');
    const row = (await screen.findByText('B12-304, C-1')).closest('tr');
    await userEvent.click(within(row).getByRole('button', { name: /edit/i }));
    await userEvent.click(within(await screen.findByRole('dialog')).getByLabelText(/first name/i));
    expect(screen.queryByText('owner page')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await userEvent.click(within(row).getByText('Omar Lotfy'));
    expect(await screen.findByText('owner page')).toBeInTheDocument();
  });

  it('new sign-up: the manager corrects it and accepts; the invitation link can be shared', async () => {
    renderAs([P.UNITS_VIEW, P.UNITS_MANAGE, P.USERS_MANAGE], 'MANAGER');
    await userEvent.click(await screen.findByRole('button', { name: 'Review' }));
    const f = within(await screen.findByRole('dialog', { name: 'Review Sara Adel' }));
    const last = f.getByLabelText(/last name/i);
    await userEvent.clear(last);
    await userEvent.type(last, 'Fixed');
    await userEvent.click(f.getByRole('button', { name: 'Accept owner' }));
    await waitFor(() =>
      expect(ownerSignupsApi.accept).toHaveBeenCalledWith('s1', {
        firstName: 'Sara',
        lastName: 'Fixed',
        phone: '01155566677',
        email: '',
        unitId: 'u9',
      }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await userEvent.click(screen.getByRole('button', { name: 'Invite owners' }));
    expect(await screen.findByDisplayValue(/\/join\/tok$/)).toBeInTheDocument();
  });

  it('without the right to manage users there is no invite and no sign-up list', async () => {
    ownerSignupsApi.list.mockClear();
    renderAs([P.UNITS_VIEW]);
    await screen.findByText('B12-304, C-1');
    expect(screen.queryByRole('button', { name: 'Invite owners' })).toBeNull();
    expect(ownerSignupsApi.list).not.toHaveBeenCalled();
  });

  it('unit typed in another style still matches; an unknown one stays empty', () => {
    const units = [{ id: 'u9', code: 'A-111' }];
    expect(matchUnit(units, 'a 111')).toBe('u9');
    expect(matchUnit(units, 'B1')).toBe('');
  });
});

describe('JoinPage', () => {
  it('checks the form, then sends the request and says to wait', async () => {
    render(
      <MemoryRouter initialEntries={['/join/tok']}>
        <Routes>
          <Route path="/join/:token" element={<JoinPage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByText(/owner in Ethmar/)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(/first name/i), 'Sara');
    await userEvent.type(screen.getByLabelText(/last name/i), 'Adel');
    await userEvent.type(screen.getByLabelText(/^phone/i), '01155566677');
    await userEvent.type(screen.getByLabelText(/unit code/i), 'A-111');
    await userEvent.type(screen.getByLabelText(/choose a password/i), 'my-password');
    await userEvent.type(screen.getByLabelText(/confirm password/i), 'other');
    await userEvent.click(screen.getByRole('button', { name: 'Send request' }));
    expect(await screen.findByText('Passwords do not match')).toBeInTheDocument();
    expect(ownerSignupsApi.signUp).not.toHaveBeenCalled();
    await userEvent.clear(screen.getByLabelText(/confirm password/i));
    await userEvent.type(screen.getByLabelText(/confirm password/i), 'my-password');
    await userEvent.click(screen.getByRole('button', { name: 'Send request' }));
    expect(await screen.findByText('Request sent')).toBeInTheDocument();
    expect(ownerSignupsApi.signUp).toHaveBeenCalledWith('tok', {
      firstName: 'Sara',
      lastName: 'Adel',
      phone: '01155566677',
      email: '',
      unitCode: 'A-111',
      password: 'my-password',
    });
  });
});
