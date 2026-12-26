import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { PERMISSIONS as P } from '@/constants/permissions';
import auth from '@/store/auth.slice';
import { gateDeskApi } from '@/api/gateDesk.api';
import GateDeskPage, { secondsLeft } from './GateDeskPage';

vi.mock('@/api/gateDesk.api', () => ({
  gateDeskApi: {
    waiting: vi.fn(async () => [
      {
        id: 'l1',
        timestamp: new Date().toISOString(),
        plateNumber: 'ع س ل 475',
        personType: 'OWNER',
        owner: 'Omar Lotfy',
        unit: 'B12-304',
        gateName: 'Main Gate',
        needsApproval: 'GUARD',
        reason: 'Needs guard approval (gate rules).',
      },
    ]),
    decide: vi.fn(async () => ({ gateOpened: true })),
    open: vi.fn(async () => ({ gateOpened: true })),
    search: vi.fn(async () => ({
      cars: [
        {
          id: 'c1',
          plateLetters: 'ع س ل',
          plateNumbers: '475',
          owner: 'Omar Lotfy',
          unitCode: 'B12-304',
          status: 'APPROVED',
          isBlocked: false,
        },
      ],
      banned: [],
      events: [],
    })),
    banned: vi.fn(async () => []),
    ban: vi.fn(async () => ({})),
    unban: vi.fn(),
  },
}));
vi.mock('@/api/gates.api', () => ({
  gatesApi: {
    list: vi.fn(async () => ({
      gates: [{ id: 'g1', gateName: 'Main Gate', gateCode: 'G1', isActive: true }],
    })),
  },
}));
vi.mock('@/api/auth.api', () => ({ authApi: { getMe: vi.fn(async () => ({})) } }));

const renderAs = permissions => {
  const store = configureStore({
    reducer: { auth },
    preloadedState: { auth: { user: { id: 'me', permissions }, status: 'succeeded' } },
  });
  render(
    <Provider store={store}>
      <MemoryRouter>
        <GateDeskPage />
      </MemoryRouter>
    </Provider>,
  );
};
const GUARD = [P.GATE_DESK_VIEW, P.GATES_OPEN, P.PLATES_SEARCH];

describe('Gate desk', () => {
  it('a waiting car can be approved; open by hand needs a reason and a confirm; plate search', async () => {
    renderAs(GUARD);
    expect(await screen.findByText('Omar Lotfy')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(gateDeskApi.decide).toHaveBeenCalledWith('l1', { approve: true }));

    const open = screen.getByRole('button', { name: 'Open gate' });
    expect(open).toBeDisabled();
    await userEvent.type(screen.getByLabelText(/^reason/i), 'Ambulance');
    await waitFor(() => expect(open).toBeEnabled());
    await userEvent.click(open);
    await userEvent.click(screen.getAllByRole('button', { name: 'Open gate' }).at(-1));
    await waitFor(() =>
      expect(gateDeskApi.open).toHaveBeenCalledWith(
        expect.objectContaining({ gateId: 'g1', direction: 'IN', reason: 'Ambulance' }),
      ),
    );

    await userEvent.type(screen.getByLabelText(/plate letters or numbers/i), '475');
    await userEvent.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() => expect(screen.getAllByText(/B12-304/)).toHaveLength(2));
    expect(screen.queryByRole('button', { name: 'Ban plate' })).toBeNull();
  });

  it('view only: no Approve and no open by hand', async () => {
    renderAs([P.GATE_DESK_VIEW]);
    expect(await screen.findByText('Omar Lotfy')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Open gate' })).toBeNull();
  });

  it('secondsLeft counts down from 2 minutes', () => {
    const now = Date.now();
    expect(secondsLeft(new Date(now - 30_000).toISOString(), now)).toBe(90);
    expect(secondsLeft(new Date(now - 300_000).toISOString(), now)).toBe(0);
  });
});
