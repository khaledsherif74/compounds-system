import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import auth from '@/store/auth.slice';
import { reportsApi } from '@/api/reports.api';
import ReportsPage, { lastMonths } from './ReportsPage';

vi.mock('@/api/reports.api', () => {
  const busy = Array(24).fill(0);
  busy[8] = 5;
  return {
    reportsApi: {
      monthly: vi.fn(async month => ({
        month,
        summary: { entries: 12, exits: 9, denied: 2, visitorPasses: 4, newCars: 1, newUnits: 0 },
        busyHours: busy,
        deniedByWeekday: [0, 0, 0, 0, 0, 2, 0],
        topHosts: [{ unitCode: 'A-108', owner: 'Mohamed Samir', visitors: 4 }],
        attendance: [{ name: 'Nabil', job: 'Guard', plate: 'س 1', days: 3 }],
      })),
    },
  };
});
vi.mock('@/api/auth.api', () => ({ authApi: { getMe: vi.fn(async () => ({})) } }));

describe('Reports (screen 22)', () => {
  it('monthly summary shows every part; picking one report shows only it', async () => {
    const store = configureStore({
      reducer: { auth },
      preloadedState: { auth: { user: { id: 'me', permissions: [] }, status: 'succeeded' } },
    });
    render(
      <Provider store={store}>
        <MemoryRouter>
          <ReportsPage />
        </MemoryRouter>
      </Provider>,
    );
    expect(await screen.findByText('Mohamed Samir')).toBeInTheDocument();
    expect(screen.getByRole('listitem', { name: '8: 5' })).toBeInTheDocument();
    const denied = screen.getByRole('list', { name: 'Denied per day' });
    expect(within(denied).getByRole('listitem', { name: 'Fri: 2' })).toBeInTheDocument();
    expect(reportsApi.monthly).toHaveBeenCalledWith(lastMonths()[0]);
    await userEvent.selectOptions(screen.getByLabelText('Report'), 'attendance');
    expect(screen.queryByText('Mohamed Samir')).toBeNull();
    expect(screen.getByText('Nabil')).toBeInTheDocument();
  });

  it('lastMonths', () => {
    expect(lastMonths(3, new Date(2026, 0, 15))).toEqual(['2026-01', '2025-12', '2025-11']);
  });
});
