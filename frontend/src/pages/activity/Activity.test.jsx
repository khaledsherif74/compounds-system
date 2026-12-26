import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import ActivityPage, { groupByDay } from './ActivityPage';
import { notificationsApi } from '@/api/notifications.api';
const me = vi.hoisted(() => ({ role: 'HOUSEHOLD' }));
vi.mock('@/hooks/usePermission', () => ({ usePermission: () => me }));

vi.mock('@/api/notifications.api', () => ({
  notificationsApi: {
    list: vi.fn(),
    markRead: vi.fn(async () => ({ marked: 1 })),
    settings: vi.fn(),
    saveSettings: vi.fn(),
  },
}));

const now = new Date();
const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 12);

describe('Activity (O4)', () => {
  it('groups alerts into Today / Yesterday / older days', () => {
    const groups = groupByDay(
      [
        { id: 1, createdAt: now.toISOString() },
        { id: 2, createdAt: yesterday.toISOString() },
        { id: 3, createdAt: '2026-01-02T10:00:00Z' },
      ],
      now,
    );
    expect(groups.map(g => g.label).slice(0, 2)).toEqual(['today', 'yesterday']);
    expect(groups).toHaveLength(3);
  });

  it('shows alerts in the app language, marks them read; household has no settings', async () => {
    notificationsApi.list.mockResolvedValue({
      items: [
        {
          id: 'a',
          kind: 'GUEST_ARRIVED',
          data: { name: 'Ali', unit: 'A-1', gate: 'G1' },
          createdAt: now.toISOString(),
          readAt: null,
        },
        {
          id: 'b',
          kind: 'REQUEST_DECIDED',
          data: { what: 'CAR_EDIT', approved: false, reason: 'Blurry' },
          createdAt: now.toISOString(),
          readAt: now.toISOString(),
        },
      ],
    });
    render(<ActivityPage />, { wrapper: MemoryRouter });
    expect(await screen.findByText('Guest Ali arrived (A-1, G1).')).toBeInTheDocument();
    expect(screen.getByText('Rejected: Edit car. Reason: Blurry')).toBeInTheDocument();
    expect(notificationsApi.markRead).toHaveBeenCalled();
    expect(screen.queryByText('Alert settings')).not.toBeInTheDocument();
  });

  it('manager: each alert opens the page where it is handled', async () => {
    me.role = 'MANAGER';
    const at = { createdAt: now.toISOString(), readAt: null };
    notificationsApi.list.mockResolvedValue({
      items: [
        { id: 'a', kind: 'approvalRequest', data: { type: 'SIGNUP', name: 'Sara Adel', unit: 'A33' }, ...at },
        { id: 'b', kind: 'approvalRequest', data: { type: 'NEW_PERSON', who: 'MAID', name: 'Hoda', unit: 'A-1', unitId: 'u1' }, ...at },
        { id: 'c', kind: 'blockedPlate', data: { type: 'BLOCKED_PLATE', plate: 'A 1', gate: 'G1', logId: 'l1' }, ...at },
        { id: 'd', kind: 'x', text: 'Something newer', data: { type: 'NOT_KNOWN' }, ...at },
      ],
    });
    render(<ActivityPage />, { wrapper: MemoryRouter });
    const href = async name => (await screen.findByRole('link', { name })).getAttribute('href');
    expect(await href('New owner waiting for approval: Sara Adel (unit A33).')).toBe('/owners');
    expect(await href('Maid waiting for an ID check: Hoda (A-1).')).toBe('/units/u1');
    expect(await href('Blocked plate A 1 at G1.')).toBe('/access-logs/l1');
    expect(screen.getByText('Something newer')).toBeInTheDocument();
    expect(notificationsApi.settings).not.toHaveBeenCalled();
  });
});
