import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { PERMISSIONS as P } from '@/constants/permissions';
import auth from '@/store/auth.slice';
import { machinesApi } from '@/api/machines.api';
import MachinesPage from './MachinesPage';

const base = {
  siteId: 's1',
  siteName: 'Palm',
  isActive: true,
  openErrors: 0,
  deviceType: 'mini-pc',
};
vi.mock('@/api/machines.api', () => ({
  machinesApi: {
    list: vi.fn(async () => [
      {
        ...base,
        id: 'm1',
        name: 'Main PC',
        gates: ['Main · G1'],
        status: 'ONLINE',
        needsAttention: false,
      },
      {
        ...base,
        id: 'm2',
        name: 'Staff PC',
        gates: ['Staff · G2'],
        status: 'OFFLINE',
        needsAttention: true,
      },
    ]),
    create: vi.fn(async () => ({ machine: { id: 'm3', name: 'New PC' }, key: 'cgm_secretkey123' })),
    commands: vi.fn(async () => [
      { id: 'c1', kind: 'GET_LOGS', status: 'DONE', output: 'anpr started', createdAt: '2026-11-23T08:00:00Z' },
    ]),
    sessions: vi.fn(async () => []),
    queueCommand: vi.fn(async () => ({ id: 'c2' })),
  },
}));
vi.mock('@/api/sites.api', () => ({
  sitesApi: { list: vi.fn(async () => ({ sites: [{ id: 's1', name: 'Palm' }] })) },
}));

const renderAs = permissions => {
  const store = configureStore({
    reducer: { auth },
    preloadedState: { auth: { user: { id: 'u', permissions }, status: 'succeeded' } },
  });
  render(
    <Provider store={store}>
      <MemoryRouter>
        <MachinesPage />
      </MemoryRouter>
    </Provider>,
  );
};

describe('MachinesPage', () => {
  it('cards, Offline filter; Remote opens the machine panel with its commands, Reboot is sent (F5)', async () => {
    renderAs([P.SITES_VIEW, P.DEVICES_CONTROL]);
    await screen.findByText('Main · G1');
    expect(screen.getByText('Palm · Staff · G2')).toBeInTheDocument();
    await userEvent.click(screen.getAllByRole('button', { name: 'Remote' })[0]);
    expect(await screen.findByText('anpr started')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Connect' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Reboot' }));
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(machinesApi.queueCommand).toHaveBeenCalledWith('m1', { kind: 'REBOOT', reason: null }));
    await userEvent.selectOptions(screen.getByLabelText('Status'), 'offline');
    expect(screen.queryByText('Main · G1')).not.toBeInTheDocument();
    expect(screen.getByText('Staff · G2')).toBeInTheDocument();
  });

  it('add machine: pick the site from the dropdown, the key is shown once', async () => {
    renderAs([P.SITES_VIEW, P.DEVICES_CONTROL]);
    await screen.findByText('Main · G1');
    await userEvent.click(screen.getAllByRole('button', { name: 'Add machine' })[0]);
    const drawer = screen.getByRole('dialog');
    await userEvent.type(within(drawer).getByRole('combobox', { name: /^site/i }), 'pal');
    await userEvent.click(await within(drawer).findByRole('option', { name: /Palm/ }));
    await userEvent.type(within(drawer).getByLabelText(/machine name/i), 'New PC');
    await userEvent.click(within(drawer).getByRole('button', { name: 'Add machine' }));
    await waitFor(() =>
      expect(machinesApi.create).toHaveBeenCalledWith('s1', { name: 'New PC', deviceType: null }),
    );
    expect(await screen.findByText('cgm_secretkey123')).toBeInTheDocument();
  });

  it('support (no devices:control): no add, no row menu', async () => {
    renderAs([P.SITES_VIEW]);
    await screen.findByText('Main · G1');
    expect(screen.queryByRole('button', { name: 'Add machine' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /actions for/i })).not.toBeInTheDocument();
  });
});
