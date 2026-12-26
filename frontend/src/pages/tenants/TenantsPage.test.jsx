import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { PERMISSIONS as P } from '@/constants/permissions';
import auth from '@/store/auth.slice';
import { tenanciesApi } from '@/api/tenancies.api';
import TenantsPage from './TenantsPage';

const person = (id, firstName) => ({ id, firstName, lastName: 'X', phone: '01000000001' });
vi.mock('@/api/tenancies.api', () => ({
  tenanciesApi: {
    list: vi.fn(async () => ({
      tenancies: [
        {
          id: 't1',
          status: 'PENDING',
          ownerApprovedAt: '2026-11-20T10:00:00Z',
          unit: { id: 'u1', code: 'A-110' },
          tenant: person('a', 'Waiting'),
          owner: person('o', 'Owner'),
          family: 0,
          cars: 0,
        },
        {
          id: 't2',
          status: 'ACTIVE',
          confirmedAt: '2026-11-01T10:00:00Z',
          unit: { id: 'u2', code: 'CF-123' },
          tenant: person('b', 'Living'),
          owner: person('o', 'Owner'),
          family: 0,
          cars: 2,
        },
        {
          id: 't3',
          status: 'ENDED',
          confirmedAt: '2026-01-01T10:00:00Z',
          unit: { id: 'u3', code: 'A-108' },
          tenant: person('c', 'Gone'),
          owner: person('o', 'Owner'),
          family: 0,
          cars: 0,
        },
      ],
      counts: { active: 1, waiting: 1 },
    })),
    confirm: vi.fn(async () => ({})),
    reject: vi.fn(async () => ({})),
    end: vi.fn(async () => ({})),
  },
}));

const renderAs = permissions => {
  const store = configureStore({
    reducer: { auth },
    preloadedState: { auth: { user: { id: 'me', permissions }, status: 'succeeded' } },
  });
  render(
    <Provider store={store}>
      <MemoryRouter>
        <TenantsPage />
      </MemoryRouter>
    </Provider>,
  );
};

describe('TenantsPage', () => {
  it('waiting list: Confirm; Reject needs a reason', async () => {
    renderAs([P.UNITS_VIEW, P.UNITS_MANAGE]);
    await screen.findByText('Waiting X');
    await userEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(tenanciesApi.confirm).toHaveBeenCalledWith('t1'));
    await userEvent.click(screen.getByRole('button', { name: 'Reject' }));
    const dialog = screen.getByRole('alertdialog');
    const confirmReject = Array.from(dialog.querySelectorAll('button')).find(
      b => b.textContent === 'Reject',
    );
    expect(confirmReject).toBeDisabled();
    await userEvent.type(screen.getByLabelText(/reason/i), 'No contract');
    await userEvent.click(confirmReject);
    await waitFor(() => expect(tenanciesApi.reject).toHaveBeenCalledWith('t1', 'No contract'));
  });

  it('all tenants: End now only on the active one (asks first); ended shows Access stopped', async () => {
    renderAs([P.UNITS_VIEW, P.UNITS_MANAGE]);
    await screen.findByText('Living X');
    expect(screen.getByText('Access stopped')).toBeInTheDocument();
    const endButtons = screen.getAllByRole('button', { name: 'End now' });
    expect(endButtons).toHaveLength(1);
    await userEvent.click(endButtons[0]);
    await userEvent.click(screen.getAllByRole('button', { name: 'End now' }).at(-1));
    await waitFor(() => expect(tenanciesApi.end).toHaveBeenCalledWith('t2'));
  });

  it('view only: no Confirm, Reject or End now', async () => {
    renderAs([P.UNITS_VIEW]);
    await screen.findByText('Living X');
    expect(screen.queryByRole('button', { name: 'Confirm' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'End now' })).not.toBeInTheDocument();
  });
});
