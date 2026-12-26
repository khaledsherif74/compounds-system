import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import auth from '@/store/auth.slice';
import { auditLogsApi } from '@/api/auditLogs.api';
import AuditTrailPage, { areaOf, fromOf, sinceFor, whoMatches } from './AuditTrailPage';

const now = new Date().toISOString();
const LOGS = [
  {
    id: 'a1',
    action: 'GATE_TOGGLED',
    entity: 'Gate',
    target: 'Main Gate',
    reason: 'Barrier repair',
    role: 'MANAGER',
    userAgent: 'Mozilla/5.0',
    createdAt: now,
    user: { id: 'u1', firstName: 'Sara', lastName: 'Mostafa' },
  },
  {
    id: 'a2',
    action: 'VEHICLE_BLOCK',
    entity: 'Vehicle',
    target: 'ك ل م 9012',
    reason: 'Left the job',
    role: 'ELHELB_ENGINEER',
    userAgent: 'okhttp/4',
    createdAt: now,
    user: { id: 'u2', firstName: 'Elhelb', lastName: 'Engineer' },
  },
];
vi.mock('@/api/auditLogs.api', () => ({
  auditLogsApi: { list: vi.fn(async () => ({ logs: LOGS, total: 2 })) },
}));
vi.mock('@/api/auth.api', () => ({ authApi: { getMe: vi.fn(async () => ({})) } }));

const renderPage = () => {
  const store = configureStore({
    reducer: { auth },
    preloadedState: { auth: { user: { id: 'me', permissions: [] }, status: 'succeeded' } },
  });
  render(
    <Provider store={store}>
      <MemoryRouter>
        <AuditTrailPage />
      </MemoryRouter>
    </Provider>,
  );
};

describe('Audit log (screen 21)', () => {
  it('rows say who, area and what changed; Elhelb rows are purple; filters work', async () => {
    renderPage();
    expect(await screen.findByText('Gate switched on/off · Main Gate')).toBeInTheDocument();
    expect(screen.getByText('Barrier repair')).toBeInTheDocument();
    const elhelbRow = screen.getByText('Car blocked · ك ل م 9012').closest('tr');
    expect(elhelbRow.className).toMatch(/F3EEFF/);
    expect(within(elhelbRow).getByText('App')).toBeInTheDocument();
    expect(auditLogsApi.list).toHaveBeenCalledWith(expect.objectContaining({ limit: 500 }));

    await userEvent.selectOptions(screen.getByLabelText('Who'), 'ELHELB');
    expect(screen.queryByText('Gate switched on/off · Main Gate')).toBeNull();
    await userEvent.selectOptions(screen.getByLabelText('Who'), 'ALL');
    await userEvent.selectOptions(screen.getByLabelText('Area'), 'GATE');
    expect(screen.queryByText('Car blocked · ك ل م 9012')).toBeNull();

    await userEvent.selectOptions(screen.getByLabelText('Time'), 'TODAY');
    await waitFor(() =>
      expect(auditLogsApi.list).toHaveBeenLastCalledWith(
        expect.objectContaining({ from: sinceFor('TODAY').toISOString() }),
      ),
    );
  });

  it('helpers', () => {
    expect(areaOf({ action: 'LOGIN', entity: null })).toBe('SIGN_IN');
    expect(areaOf({ action: 'UNIT_LINK_OWNER', entity: 'Unit' })).toBe('OWNER');
    expect(whoMatches({ role: 'GUARD' }, 'SECURITY')).toBe(true);
    expect(whoMatches({ role: 'GUARD' }, 'MANAGEMENT')).toBe(false);
    expect(fromOf({ userAgent: null })).toBe('—');
    const week = sinceFor('7', new Date(2026, 10, 21, 15).getTime());
    expect(week.getDate()).toBe(15);
  });
});
