import { render, screen, within } from '@testing-library/react';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import auth from '@/store/auth.slice';
import { sitesApi } from '@/api/sites.api';
import SystemHealthPage from './SystemHealthPage';

vi.mock('@/api/sites.api', () => ({ sitesApi: { health: vi.fn() } }));

const base = {
  site: { id: 's1', name: 'Compound 1' },
  offlineMinutes: 5,
  server: { ok: true, uptimeSeconds: 3 * 86400 },
  database: { ok: true, lastWriteAt: new Date().toISOString() },
  cameras: [],
  errors: [],
  reading: { platesToday: 7, avgReadMs: null, lowConfidencePct: null },
  versions: { gateApp: [], api: '1.0.0' },
  security: { failedLogins24h: 2, changes: [] },
  problems: [],
  machines: [],
};

const renderPage = async data => {
  sitesApi.health.mockResolvedValue(data);
  const store = configureStore({
    reducer: { auth },
    preloadedState: {
      auth: {
        user: {
          id: 'u',
          isSystemAdmin: true,
          site: { id: 's1', name: 'Compound 1' },
          permissions: [],
        },
        status: 'succeeded',
      },
    },
  });
  render(
    <Provider store={store}>
      <MemoryRouter>
        <SystemHealthPage />
      </MemoryRouter>
    </Provider>,
  );
  await screen.findByText('Gate devices', { selector: 'h2' });
};

describe('SystemHealthPage', () => {
  it('no machine yet: says so, never "no problems"; real numbers still shown', async () => {
    await renderPage(base);
    expect(sitesApi.health).toHaveBeenCalledWith('s1');
    expect(screen.getByText('No gate machine sends data yet')).toBeInTheDocument();
    expect(screen.queryByText('No problems right now.')).not.toBeInTheDocument();
    expect(screen.getByText('7')).toBeInTheDocument();
    expect(screen.getByText('Failed login ×2 (24 h)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reboot device' })).toBeDisabled();
  });

  it('offline machine: red banner, Offline badge, devices card says Down', async () => {
    await renderPage({
      ...base,
      machines: [
        { id: 'm1', name: 'Main Gate PC', status: 'OFFLINE', lastSeenAt: null, version: '2.4.1' },
        {
          id: 'm2',
          name: 'Staff PC',
          status: 'ONLINE',
          lastSeenAt: new Date().toISOString(),
          version: '2.4.1',
        },
      ],
      problems: [{ level: 'CRITICAL', kind: 'DEVICE_OFFLINE', where: 'Main Gate PC' }],
    });
    expect(screen.getByText('1 problem needs attention')).toBeInTheDocument();
    expect(screen.getByText('Main Gate PC device offline')).toBeInTheDocument();
    const row = screen.getByText('Main Gate PC', { selector: 'b' }).closest('tr');
    expect(within(row).getByText('Offline')).toBeInTheDocument();
    expect(screen.getByText('1 / 2 online')).toBeInTheDocument();
  });
});
