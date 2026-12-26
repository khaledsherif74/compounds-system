import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { PERMISSIONS as P } from '@/constants/permissions';
import auth from '@/store/auth.slice';
import { systemApi } from '@/api/system.api';
import { ErrorsPage, SettingsPage, UpdatesPage } from './SystemPages';

vi.mock('@/api/system.api', () => ({
  systemApi: {
    errors: vi.fn(async () => [
      {
        id: 'e1',
        siteName: 'Palm October',
        gate: 'Main Gate · G1',
        level: 'CRITICAL',
        kind: 'CAMERA',
        message: 'Camera stopped reading',
        count: 3,
        lastSeenAt: new Date().toISOString(),
        resolvedAt: null,
      },
    ]),
    resolve: vi.fn(async () => ({})),
    settings: vi.fn(async () => ({
      apiVersion: '1.2.0',
      mailReady: false,
      baseDomain: null,
      deviceOfflineMinutes: 5,
    })),
  },
}));
vi.mock('@/api/machines.api', () => ({
  machinesApi: {
    list: vi.fn(async () => [
      {
        id: 'm1',
        siteName: 'Palm October',
        name: 'Gate Pi 1',
        version: '0.9.1',
        status: 'ONLINE',
        gates: [],
        lastSeenAt: null,
      },
    ]),
  },
}));
vi.mock('@/api/auth.api', () => ({ authApi: { getMe: vi.fn(async () => ({})) } }));

const renderAs = (ui, permissions) => {
  const store = configureStore({
    reducer: { auth },
    preloadedState: { auth: { user: { id: 'me', permissions }, status: 'succeeded' } },
  });
  render(
    <Provider store={store}>
      <MemoryRouter>{ui}</MemoryRouter>
    </Provider>,
  );
};

describe('System Admin simple pages (answers.md #1)', () => {
  it('Errors: lists problems; "Mark solved" only with devices:control', async () => {
    renderAs(<ErrorsPage />, [P.SITES_VIEW]);
    const row = (await screen.findByText('Camera stopped reading')).closest('tr');
    expect(within(row).queryByRole('button', { name: 'Mark solved' })).toBeNull();
  });

  it('Errors: an engineer marks a problem solved', async () => {
    renderAs(<ErrorsPage />, [P.SITES_VIEW, P.DEVICES_CONTROL]);
    const row = (await screen.findByText('Camera stopped reading')).closest('tr');
    await userEvent.click(within(row).getByRole('button', { name: 'Mark solved' }));
    await userEvent.click(screen.getAllByRole('button', { name: 'Mark solved' }).at(-1));
    await waitFor(() => expect(systemApi.resolve).toHaveBeenCalledWith('e1'));
  });

  it('Updates and Settings show versions and read-only values', async () => {
    renderAs(<UpdatesPage />, [P.SITES_VIEW]);
    expect(await screen.findByText('Gate Pi 1')).toBeInTheDocument();
    expect(screen.getAllByText('0.9.1').length).toBeGreaterThan(0);
    expect(await screen.findByText('1.2.0')).toBeInTheDocument();
  });

  it('Settings: yes / no / not set', async () => {
    renderAs(<SettingsPage />, [P.SITES_VIEW]);
    expect((await screen.findByText('Email set up')).closest('tr')).toHaveTextContent('No');
    expect(screen.getByText('Base domain').closest('tr')).toHaveTextContent('Not set');
  });
});
