import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { PERMISSIONS as P } from '@/constants/permissions';
import auth from '@/store/auth.slice';
import gates from '@/store/gates.slice';
import GatesPage from './GatesPage';

const gate = {
  id: 'g1',
  gateName: 'Main gate',
  gateCode: 'MAIN',
  direction: ['In'],
  isActive: true,
  cameraStreamUrl: 'rtsp://cam/1',
  machineId: 'm1',
  relayEntryId: '10.0.0.5',
  relayExitId: null,
  createdAt: '2026-11-01T10:00:00Z',
  machineName: 'Main PC',
  hasBarrier: true,
  cameras: [{ id: 'c1', name: 'Camera 1', isEnabled: true, offReason: null }],
  offInfo: null,
};

vi.mock('@/api/gates.api', () => ({
  gatesApi: {
    list: vi.fn(async () => ({ gates: [gate], total: 1, page: 1, limit: 100, totalPages: 1 })),
    toggle: vi.fn(async (id, isActive) => ({ ...gate, isActive })),
    toggleCamera: vi.fn(async () => ({})),
    testOpen: vi.fn(async () => ({ ok: true })),
    create: vi.fn(async body => ({ ...body, id: 'g2', isActive: true })),
  },
}));
vi.mock('@/api/sites.api', () => ({
  sitesApi: { machines: vi.fn(async () => [{ id: 'm1', name: 'Main PC' }]) },
}));

vi.mock('@/api/auditLogs.api', () => ({
  auditLogsApi: {
    list: vi.fn(async ({ action }) => ({
      logs:
        action === 'GATE_TOGGLED'
          ? [
              {
                id: 'a1',
                action,
                reason: 'Barrier repair',
                role: 'MANAGER',
                createdAt: '2026-11-20T10:00:00Z',
                user: { firstName: 'Sara', lastName: 'Mostafa' },
                details: { gateName: 'Main gate', isActive: false },
              },
            ]
          : [],
    })),
  },
}));

const { gatesApi } = await import('@/api/gates.api');

const renderAs = (permissions, user = {}) => {
  const store = configureStore({
    reducer: { auth, gates },
    preloadedState: {
      auth: {
        user: { id: 'u1', permissions, site: { id: 's1', name: 'C1', subdomain: 'c1' }, ...user },
        status: 'succeeded',
      },
    },
  });
  render(
    <Provider store={store}>
      <MemoryRouter>
        <GatesPage />
      </MemoryRouter>
    </Provider>,
  );
};

describe('GatesPage', () => {
  it('manager: cards view, no device details, gate and camera off with a reason, recent changes', async () => {
    renderAs([P.GATES_VIEW, P.GATES_TOGGLE, P.AUDIT_LOGS_VIEW]);
    await screen.findByText('Main gate · MAIN');
    expect(screen.getByText('Main PC')).toBeInTheDocument();
    expect(screen.getByText('Set')).toBeInTheDocument();
    expect(screen.queryByText('10.0.0.5')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /edit/i })).not.toBeInTheDocument();
    expect(await screen.findByText('Main gate turned off')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Gate off' }));
    const confirm = screen.getByRole('button', { name: 'Switch off' });
    expect(confirm).toBeDisabled();
    await userEvent.type(screen.getByLabelText(/reason/i), 'Broken barrier');
    await userEvent.click(confirm);
    await waitFor(() =>
      expect(gatesApi.toggle).toHaveBeenCalledWith('g1', false, 'Broken barrier'),
    );

    await userEvent.click(screen.getByRole('button', { name: 'Camera 1 off' }));
    await userEvent.type(screen.getByLabelText(/reason/i), 'Lens broken');
    await userEvent.click(screen.getByRole('button', { name: 'Switch off' }));
    await waitFor(() =>
      expect(gatesApi.toggleCamera).toHaveBeenCalledWith('c1', false, 'Lens broken'),
    );
  });

  it('read-only (supervisor): no on/off, no recent changes', async () => {
    renderAs([P.GATES_VIEW]);
    await screen.findByText('Main gate · MAIN');
    expect(screen.queryByRole('button', { name: /off$/i })).not.toBeInTheDocument();
    expect(screen.queryByText('Recent changes')).not.toBeInTheDocument();
  });

  it('Elhelb (gates:manage): device columns, machine name, edit and add', async () => {
    renderAs([P.GATES_VIEW, P.GATES_TOGGLE, P.GATES_MANAGE]);
    const row = (await screen.findByText('Main gate')).closest('tr');
    expect(await within(row).findByText('Main PC')).toBeInTheDocument();
    expect(within(row).getByText('10.0.0.5')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit Main gate' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Add gate' })).toBeInTheDocument();
  });

  it('add gate: Save stays off until Test open passed; Test camera waits for remote access', async () => {
    renderAs([P.GATES_VIEW, P.GATES_TOGGLE, P.GATES_MANAGE]);
    await screen.findByText('Main gate');
    const form = screen.getByRole('heading', { name: 'Add gate' }).closest('section');
    const f = within(form);
    await userEvent.type(f.getByLabelText(/gate name/i), 'Side');
    await userEvent.type(f.getByLabelText(/^code/i), 'G9');
    await userEvent.type(f.getByLabelText(/camera stream address/i), 'rtsp://cam/9');
    await userEvent.type(f.getByLabelText(/barrier relay/i), '10.0.0.9');

    expect(f.getByRole('button', { name: /save gate/i })).toBeDisabled();
    expect(f.getByRole('button', { name: /test camera/i })).toBeDisabled();
    await userEvent.click(f.getByRole('button', { name: /test open/i }));
    await waitFor(() => expect(gatesApi.testOpen).toHaveBeenCalledWith('10.0.0.9', 'ENTRY'));
    await waitFor(() => expect(f.getByRole('button', { name: /save gate/i })).toBeEnabled());
    await userEvent.click(f.getByRole('button', { name: /save gate/i }));
    await waitFor(() =>
      expect(gatesApi.create).toHaveBeenCalledWith(
        expect.objectContaining({
          gateCode: 'G9',
          relayEntryId: '10.0.0.9',
          cameraStreamUrl: 'rtsp://cam/9',
        }),
      ),
    );
  });
});
