import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { tenanciesApi } from '@/api/tenancies.api';
import { unitsApi } from '@/api/units.api';
import { usersApi } from '@/api/users.api';
import { vehiclesApi } from '@/api/vehicles.api';
import { PERMISSIONS as P } from '@/constants/permissions';
import auth from '@/store/auth.slice';
import OwnerPage from './OwnerPage';

const car = { plateLetters: 'A B', brand: 'Kia', color: 'White', vehicleType: 'OWNER', isActive: true };
vi.mock('@/api/tenancies.api', () => ({
  tenanciesApi: { owner: vi.fn(), list: vi.fn(async () => ({ tenancies: [] })) },
}));
vi.mock('@/api/vehicles.api', () => ({
  vehiclesApi: {
    setStatus: vi.fn(async () => ({})),
    setAccess: vi.fn(async () => ({})),
    remove: vi.fn(async () => ({})),
  },
}));
vi.mock('@/api/users.api', () => ({
  usersApi: { list: vi.fn(async () => ({ users: [] })), update: vi.fn(async () => ({})) },
}));
vi.mock('@/api/units.api', () => ({
  unitsApi: { setLimits: vi.fn(async () => ({})), setServices: vi.fn(async () => ({})) },
}));
vi.mock('@/api/household.api', () => ({
  householdApi: {
    ofUnit: vi.fn(async () => ({ limits: { FAMILY: 8, DRIVER: 1, MAID: 1 }, members: [] })),
  },
}));

const renderAs = (permissions, units = []) => {
  tenanciesApi.owner.mockResolvedValue({
    owner: { id: 'o1', firstName: 'Omar', lastName: 'Lotfy', phone: '01000000005', isActive: true, maxVehicles: 3 },
    units,
    cars: [
      { ...car, id: 'c1', plateNumbers: '11', status: 'PENDING' },
      { ...car, id: 'c2', plateNumbers: '22', status: 'APPROVED' },
    ],
    payments: [],
    requests: [],
    guests: null,
  });
  const store = configureStore({
    reducer: { auth },
    preloadedState: { auth: { user: { id: 'me', effectiveRole: 'MANAGER', permissions } } },
  });
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={['/owners/o1']}>
        <Routes>
          <Route path="/owners/:id" element={<OwnerPage />} />
        </Routes>
      </MemoryRouter>
    </Provider>,
  );
};

describe('OwnerPage cars', () => {
  it('approve only on the waiting car; block and delete reload the page data', async () => {
    renderAs([P.UNITS_VIEW, P.VEHICLES_REVIEW, P.VEHICLES_CREATE, P.VEHICLES_DELETE]);
    const approve = await screen.findAllByRole('button', { name: 'Approve' });
    expect(approve).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Add car' })).toBeInTheDocument();
    await userEvent.click(approve[0]);
    expect(vehiclesApi.setStatus).toHaveBeenCalledWith('c1', 'APPROVED');
    await waitFor(() => expect(tenanciesApi.owner).toHaveBeenCalledTimes(2));
    await userEvent.click(screen.getAllByRole('button', { name: 'Block' })[1]);
    expect(vehiclesApi.setAccess).toHaveBeenCalledWith('c2', { isBlocked: true });
    await userEvent.click(screen.getAllByRole('button', { name: 'Delete' })[1]);
    expect(vehiclesApi.remove).not.toHaveBeenCalled();
    const dialog = await screen.findByRole('alertdialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
    expect(vehiclesApi.remove).toHaveBeenCalledWith('c2');
  });

  it('manager changes the car and household numbers and pauses the guests of this owner', async () => {
    renderAs([P.UNITS_VIEW, P.UNITS_MANAGE, P.USERS_MANAGE], [{ id: 'u1', code: 'A-1', tenant: null }]);
    await screen.findByText('Family 0 / 8');
    const [cars, household] = screen.getAllByRole('button', { name: 'Change limits' });
    const change = async (button, label, value) => {
      await userEvent.click(button);
      const dialog = within(await screen.findByRole('dialog'));
      await userEvent.clear(dialog.getByLabelText(label));
      if (value) await userEvent.type(dialog.getByLabelText(label), value);
      await userEvent.click(dialog.getByRole('button', { name: /^save/i }));
    };
    await change(cars, 'Car limit', '5');
    await waitFor(() => expect(usersApi.update).toHaveBeenCalledWith('o1', { maxVehicles: 5 }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await change(household, 'Driver', '2');
    await waitFor(() =>
      expect(unitsApi.setLimits).toHaveBeenCalledWith('u1', { FAMILY: 8, DRIVER: 2, MAID: 1 }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await change(household, 'Maid', '');
    expect(unitsApi.setLimits).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await userEvent.click(screen.getByRole('button', { name: 'Stop guests' }));
    const dialog = within(await screen.findByRole('dialog'));
    await userEvent.type(dialog.getByLabelText(/^reason/i), 'Too many guests');
    await userEvent.click(dialog.getByRole('button', { name: 'Stop guests' }));
    expect(unitsApi.setServices).toHaveBeenCalledWith('u1', {
      visitorsPaused: true,
      reason: 'Too many guests',
    });
  });

  it('view only: no car buttons', async () => {
    renderAs([P.UNITS_VIEW]);
    await screen.findByText('Cars (2 of 3)');
    for (const name of ['Add car', 'Approve', 'Reject', 'Block', 'Delete', 'Change limits', 'Stop guests'])
      expect(screen.queryByRole('button', { name })).toBeNull();
  });
});
