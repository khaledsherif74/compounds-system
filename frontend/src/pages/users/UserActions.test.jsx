import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { usersApi } from '@/api/users.api';
import { UserActions } from './UserActions';

vi.mock('@/api/users.api', () => ({
  usersApi: { update: vi.fn(async () => ({})), sendPasswordRecovery: vi.fn(async () => ({})) },
}));

const owner = {
  id: 'u1',
  role: 'OWNER',
  firstName: 'Sara',
  lastName: 'Ali',
  username: '01012345678',
  phone: '01012345678',
  email: 'sara@example.com',
};

describe('UserActions', () => {
  it('edit sends only the changed fields', async () => {
    const onChanged = vi.fn();
    render(<UserActions user={owner} onChanged={onChanged} />);
    await userEvent.click(screen.getByRole('button', { name: 'Edit' }));
    const last = screen.getByLabelText(/last name/i);
    await userEvent.clear(last);
    await userEvent.type(last, 'Mostafa');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(usersApi.update).toHaveBeenCalledWith('u1', { lastName: 'Mostafa' }));
    expect(onChanged).toHaveBeenCalled();
  });

  it('reset password: set a new one, or email a link for an owner with email', async () => {
    render(<UserActions user={owner} onChanged={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Reset password' }));
    expect(screen.getByRole('button', { name: 'Set new password' })).toBeDisabled();
    await userEvent.type(screen.getByLabelText(/new password/i), 'secret77');
    await userEvent.click(screen.getByRole('button', { name: 'Set new password' }));
    await waitFor(() =>
      expect(usersApi.update).toHaveBeenCalledWith('u1', { password: 'secret77' }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Reset password' }));
    await userEvent.click(screen.getByRole('button', { name: 'Email reset link' }));
    await waitFor(() => expect(usersApi.sendPasswordRecovery).toHaveBeenCalledWith('u1'));
  });
});
