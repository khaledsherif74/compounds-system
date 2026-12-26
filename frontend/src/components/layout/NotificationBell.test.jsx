import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { NotificationBell } from './NotificationBell';

const me = vi.hoisted(() => ({ role: 'MANAGER' }));
vi.mock('@/hooks/usePermission', () => ({ usePermission: () => me }));
vi.mock('@/hooks/useUnreadActivity', () => ({ useUnreadActivity: () => 12 }));

it('bell opens the notifications and shows how many are new; hidden for other roles', () => {
  const { rerender } = render(<NotificationBell />, { wrapper: MemoryRouter });
  const bell = screen.getByRole('link', { name: /notifications.*12/i });
  expect(bell).toHaveAttribute('href', '/activity');
  expect(bell).toHaveTextContent('9+');
  me.role = 'ELHELB_OWNER';
  rerender(<NotificationBell />);
  expect(screen.queryByRole('link')).toBeNull();
});
