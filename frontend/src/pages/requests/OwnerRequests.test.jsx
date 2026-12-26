import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { PERMISSIONS as P } from '@/constants/permissions';
import auth from '@/store/auth.slice';
import ui from '@/store/ui.slice';
import { requestsApi } from '@/api/requests.api';
import ProfilePage from '@/pages/profile/ProfilePage';
import { buildVehicleMenu } from '@/pages/vehicles/vehicleMenu';

const owner = {
  id: 'me',
  role: 'OWNER',
  firstName: 'Omar',
  lastName: 'Lotfy',
  username: 'omar',
  phone: '01000000001',
  isActive: true,
  createdAt: '2026-11-01T10:00:00Z',
  permissions: [P.PROFILE_VIEW, P.VEHICLES_VIEW, P.VEHICLES_CREATE],
};
vi.mock('@/api/auth.api', () => ({ authApi: { getMe: vi.fn(async () => owner) } }));
vi.mock('@/api/requests.api', () => ({
  requestsApi: {
    mine: vi.fn(async () => [
      {
        id: 'r1',
        kind: 'CAR_REMOVE',
        status: 'REJECTED',
        decisionNote: 'Car still parked here',
        vehicle: { plateLetters: 'ا ب ج', plateNumbers: '1234' },
        createdAt: '2026-11-21T10:00:00Z',
      },
    ]),
    create: vi.fn(async () => ({})),
  },
}));

const renderProfile = () => {
  const store = configureStore({
    reducer: { auth, ui },
    preloadedState: { auth: { user: owner, status: 'succeeded' } },
  });
  render(
    <Provider store={store}>
      <MemoryRouter>
        <ProfilePage />
      </MemoryRouter>
    </Provider>,
  );
};

describe('owner requests (O1)', () => {
  it('profile: my requests with the answer; a phone change is sent for approval', async () => {
    renderProfile();
    const row = (await screen.findByText('Car still parked here')).closest('tr');
    expect(row).toHaveTextContent('Remove car · ا ب ج 1234');
    expect(within(row).getByText('Rejected')).toBeInTheDocument();
    expect(within(row).getByText('Car still parked here')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Change phone' }));
    const dialog = await screen.findByRole('alertdialog');
    const send = within(dialog).getByRole('button', { name: 'Send to admin' });
    await userEvent.type(within(dialog).getByLabelText(/New phone/), '0109');
    expect(send).toBeDisabled();
    await userEvent.type(within(dialog).getByLabelText(/New phone/), '9998888');
    await userEvent.click(send);
    await waitFor(() =>
      expect(requestsApi.create).toHaveBeenCalledWith({
        kind: 'PHONE_CHANGE',
        phone: '01099998888',
      }),
    );
  });

  it('car menu: an owner asks to edit or remove; staff without rights see neither', () => {
    const t = key => key;
    const vehicle = { id: 'c1', status: 'APPROVED' };
    const noRights = () => false;
    const ownerItems = buildVehicleMenu({
      t,
      vehicle,
      can: noRights,
      handlers: { onRequestEdit: vi.fn(), onRequestRemove: vi.fn() },
    }).map(i => i.key);
    expect(ownerItems).toEqual(['requestEdit', 'requestRemove']);
    expect(buildVehicleMenu({ t, vehicle, can: noRights, handlers: {} })).toEqual([]);
  });
});
