import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { PERMISSIONS as P } from '@/constants/permissions';
import auth from '@/store/auth.slice';
import { vehiclesApi } from '@/api/vehicles.api';
import { filesApi } from '@/api/files.api';
import ActivityLogPage, { applyFilters, rangeFor, resultOf } from './ActivityLogPage';
import GateEventPage from './GateEventPage';

const now = new Date().toISOString();
const logs = [
  {
    id: 'l1',
    timestamp: now,
    gateName: 'Main Gate',
    direction: 'GATE_IN',
    plateLetters: 'ص د ط',
    plateNumbers: '59',
    plateNumber: 'ص د ط 59',
    personType: 'OWNER',
    owner: 'Mohamed Samir',
    unit: 'A-108',
    method: 'PLATE',
    action: 'ENTRY',
  },
  {
    id: 'l2',
    timestamp: now,
    gateName: 'Staff Entry',
    direction: 'GATE_IN',
    plateLetters: null,
    plateNumbers: null,
    plateNumber: 'ع س ل 475',
    personType: 'UNREGISTERED',
    method: 'PLATE',
    action: 'DENIED',
    reason: 'Not registered',
    imagePath: 'local:s1/gate-event/00000000-0000-0000-0000-000000000000.jpg',
  },
];

vi.mock('@/api/accessLogs.api', () => ({
  accessLogsApi: {
    list: vi.fn(async () => ({ logs })),
    get: vi.fn(async id => logs.find(l => l.id === id)),
  },
}));
vi.mock('@/api/gates.api', () => ({
  gatesApi: { list: vi.fn(async () => ({ gates: [{ id: 'g1', gateName: 'Main Gate' }] })) },
}));
vi.mock('@/api/users.api', () => ({
  usersApi: {
    list: vi.fn(async () => ({
      users: [{ id: 'o1', firstName: 'Mohamed', lastName: 'Samir', username: 'mohamed' }],
    })),
  },
}));
vi.mock('@/api/tenancies.api', () => ({
  tenanciesApi: { list: vi.fn(async () => ({ tenancies: [] })) },
}));
vi.mock('@/api/vehicles.api', () => ({ vehiclesApi: { create: vi.fn(async () => ({})) } }));
vi.mock('@/api/files.api', () => ({
  filesApi: {
    upload: vi.fn(async (kind, file) => ({
      key: `local:s1/${kind}/${file.name === 'back.jpg' ? '1' : '2'}0000000-0000-0000-0000-000000000000.jpg`,
    })),
  },
}));

const renderAt = (path, permissions) => {
  const store = configureStore({
    reducer: { auth },
    preloadedState: { auth: { user: { id: 'me', permissions }, status: 'succeeded' } },
  });
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/access-logs" element={<ActivityLogPage />} />
          <Route path="/access-logs/:id" element={<GateEventPage />} />
        </Routes>
      </MemoryRouter>
    </Provider>,
  );
};

describe('activity log helpers', () => {
  it('result, filters and time range', () => {
    expect(resultOf({ action: 'EXIT' })).toBe('ALLOWED');
    expect(resultOf({ action: 'DENIED' })).toBe('DENIED');
    expect(applyFilters(logs, { unregisteredOnly: true }).map(l => l.id)).toEqual(['l2']);
    expect(applyFilters(logs, { gate: 'Main Gate', result: 'ALLOWED' }).map(l => l.id)).toEqual([
      'l1',
    ]);
    expect(applyFilters(logs, { type: 'OWNER', result: 'DENIED' })).toEqual([]);
    const today = new Date(rangeFor('TODAY').from);
    expect(today.getHours()).toBe(0);
    const week = new Date(rangeFor('WEEK').from);
    expect(Math.round((today - week) / 86400000)).toBe(6);
    expect(rangeFor('CUSTOM', { from: '', to: '' })).toEqual({ from: undefined, to: undefined });
  });
});

describe('ActivityLogPage', () => {
  it('cards count today; unregistered row can be added as a car with its plate and license photos', async () => {
    renderAt('/access-logs', [P.ACCESS_LOGS_VIEW, P.VEHICLES_CREATE]);
    expect(await screen.findByText('Mohamed Samir')).toBeInTheDocument();
    const events = screen.getByText('Events today').closest('section');
    expect(within(events).getByText('2')).toBeInTheDocument();
    const denied = screen.getByText('Denied today').closest('section');
    expect(within(denied).getByText('1')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('checkbox', { name: 'Unregistered only' }));
    expect(screen.queryByText('Mohamed Samir')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Add car' }));
    expect(await screen.findByLabelText('Plate letter 1')).toHaveValue('ع');
    expect(
      screen.getAllByRole('textbox', { name: /^plate letter \d/i }).map(box => box.value),
    ).toEqual(['ع', 'س', 'ل']);
    expect(screen.getByLabelText(/plate numbers/i)).toHaveValue('475');
    await userEvent.type(screen.getByLabelText(/brand/i), 'Kia');
    await userEvent.click(screen.getByLabelText(/color/i));
    await userEvent.click(await screen.findByRole('option', { name: 'White' }));
    await userEvent.type(screen.getByRole('combobox', { name: /belongs to/i }), 'Moh');
    await userEvent.click(await screen.findByRole('option', { name: /Mohamed Samir/ }));

    await userEvent.click(screen.getByRole('button', { name: /save/i }));
    expect(vehiclesApi.create).not.toHaveBeenCalled();

    const jpg = name =>
      new File([new Uint8Array([0xff, 0xd8, 0xff])], name, { type: 'image/jpeg' });
    // license back is optional; both sides still upload when given
    await userEvent.upload(screen.getByLabelText('License front'), jpg('front.jpg'));
    await userEvent.upload(screen.getByLabelText('License back'), jpg('back.jpg'));
    expect(filesApi.upload).toHaveBeenCalledWith('license', expect.any(File));
    await userEvent.click(screen.getByRole('button', { name: /save/i }));
    await waitFor(() =>
      expect(vehiclesApi.create).toHaveBeenCalledWith(
        expect.objectContaining({
          plateLetters: 'ع س ل',
          plateNumbers: '475',
          ownerId: 'o1',
          licenseImage: expect.stringMatching(/^local:s1\/license\/2/),
          licenseBackImage: expect.stringMatching(/^local:s1\/license\/1/),
        }),
      ),
    );
  });

  it('no Add car button without vehicles:create', async () => {
    renderAt('/access-logs', [P.ACCESS_LOGS_VIEW]);
    await screen.findByText('Mohamed Samir');
    expect(screen.queryByRole('button', { name: 'Add car' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Photo' })[0]).toHaveAttribute(
      'href',
      '/access-logs/l1',
    );
  });
});

describe('GateEventPage', () => {
  it('shows the stored photo through the files API and the event details', async () => {
    renderAt('/access-logs/l2', [P.ACCESS_LOGS_VIEW, P.VEHICLES_CREATE]);
    const img = await screen.findByRole('img', { name: 'Camera snapshot' });
    expect(img.getAttribute('src')).toMatch(
      /\/files\/local\/s1\/gate-event\/00000000-0000-0000-0000-000000000000\.jpg$/,
    );
    expect(screen.getByText('Not registered')).toBeInTheDocument();
    expect(screen.getByText('Camera (ANPR)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Register this car' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /fix plate/i })).toBeDisabled();
  });
});
