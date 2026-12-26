import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { PERMISSIONS as P } from '@/constants/permissions';
import auth from '@/store/auth.slice';
import { vehiclesApi } from '@/api/vehicles.api';
import { dashboardApi } from '@/api/dashboard.api';
import { tenanciesApi } from '@/api/tenancies.api';
import CompoundDashboard, { greetingKey } from './CompoundDashboard';

const rhythm = Array(24).fill(0);
rhythm[8] = 4;
const DATA = {
  checkedAt: new Date().toISOString(),
  health: {
    ok: false,
    gatesOnline: 1,
    gates: 2,
    problems: [{ kind: 'GATE_OFFLINE', where: 'Staff Entry · G2' }],
  },
  counts: {
    carsInside: 9,
    entriesToday: 12,
    lastEntryAt: new Date().toISOString(),
    visitorsToday: 3,
    visitorsExpected: 1,
    deniedToday: 0,
    deniedLevel: 'NORMAL',
  },
  gates: [
    { id: 'g1', gateName: 'Main Gate', gateCode: 'G1', status: 'ONLINE', lastReadAt: null },
    { id: 'g2', gateName: 'Staff Entry', gateCode: 'G2', status: 'OFFLINE', lastReadAt: null },
  ],
  waiting: {
    total: 2,
    items: [
      { kind: 'CAR', id: 'v1', who: 'Mohamed Samir', brand: 'Chery', color: 'Black', plate: 'س 9' },
      { kind: 'TENANT', id: 't1', who: 'Omar Elsherbiny', unitCode: 'B12-304' },
    ],
  },
  rhythm,
  live: [
    {
      id: 'l1',
      timestamp: new Date().toISOString(),
      gateName: 'Staff Entry',
      gate: 'G2',
      direction: 'GATE_IN',
      plateNumber: 'ع س ل 475',
      personType: 'UNREGISTERED',
      action: 'DENIED',
    },
  ],
};
vi.mock('@/api/dashboard.api', () => ({ dashboardApi: { get: vi.fn(async () => DATA) } }));
vi.mock('@/api/vehicles.api', () => ({ vehiclesApi: { setStatus: vi.fn(async () => ({})) } }));
vi.mock('@/api/tenancies.api', () => ({
  tenanciesApi: { confirm: vi.fn(async () => ({})), reject: vi.fn(async () => ({})) },
}));
vi.mock('@/api/auth.api', () => ({ authApi: { getMe: vi.fn(async () => ({})) } }));

const renderAs = permissions => {
  const store = configureStore({
    reducer: { auth },
    preloadedState: {
      auth: {
        user: {
          id: 'me',
          firstName: 'Sara',
          role: 'MANAGER',
          effectiveRole: 'MANAGER',
          permissions,
          site: { name: 'Palm October' },
        },
        status: 'succeeded',
      },
    },
  });
  render(
    <Provider store={store}>
      <MemoryRouter>
        <CompoundDashboard />
      </MemoryRouter>
    </Provider>,
  );
};

describe('Compound dashboard (screens 01 + 24)', () => {
  it('shows problems, counts, gates, approvals, live events; approve and reject call the right API', async () => {
    renderAs([P.DASHBOARD_VIEW, P.ACCESS_LOGS_VIEW, P.VEHICLES_CREATE, P.UNITS_MANAGE]);
    expect(await screen.findByText('Overview of Palm October.')).toBeInTheDocument();
    expect(screen.getByText('Staff Entry · G2 offline')).toBeInTheDocument();
    expect(screen.getByText('1 still expected')).toBeInTheDocument();
    expect(screen.getByRole('listitem', { name: '8: 4' })).toBeInTheDocument();
    expect(screen.getByText('Unknown car')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Register car' })).toBeInTheDocument();
    expect(screen.getByText('Site activity')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Vehicles/ })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Tenants/ })).toBeInTheDocument();

    const car = screen.getByText('Mohamed Samir').closest('li');
    await userEvent.click(within(car).getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(vehiclesApi.setStatus).toHaveBeenCalledWith('v1', 'APPROVED'));
    const tenant = screen.getByText('Omar Elsherbiny').closest('li');
    await userEvent.click(within(tenant).getByRole('button', { name: 'Reject' }));
    await waitFor(() => expect(tenanciesApi.reject).toHaveBeenCalledWith('t1', expect.any(String)));
  });

  it('hides the status card while everything is normal', async () => {
    const data = await dashboardApi.get();
    dashboardApi.get.mockResolvedValueOnce({
      ...data,
      health: { ...data.health, ok: true, problems: [] },
    });
    renderAs([P.DASHBOARD_VIEW]);
    expect(await screen.findByText('Overview of Palm October.')).toBeInTheDocument();
    expect(await screen.findByText('1 still expected')).toBeInTheDocument();
    expect(screen.queryByText('All systems normal')).toBeNull();
  });

  it('greeting by time of day', () => {
    expect([greetingKey(8), greetingKey(13), greetingKey(20)]).toEqual([
      'morning',
      'afternoon',
      'evening',
    ]);
  });
});
