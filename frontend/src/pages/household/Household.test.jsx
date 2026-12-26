import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { householdApi } from '@/api/household.api';
import { HouseholdTable, MemberForm } from './HouseholdParts';

vi.mock('@/api/household.api', () => ({
  householdApi: {
    approve: vi.fn(async () => ({})),
    pause: vi.fn(async () => ({})),
    add: vi.fn(async () => ({})),
  },
}));
vi.mock('@/components/common/FileUpload', () => ({
  FileUpload: ({ label, onChange }) => (
    <button type="button" onClick={() => onChange('local:s1/papers/x.jpg')}>
      {label}
    </button>
  ),
}));

const maid = {
  id: 'm1',
  kind: 'MAID',
  fullName: 'Fatma Ali',
  phone: '01012345678',
  status: 'PENDING',
  state: 'WAITING',
  idFront: 'local:s1/papers/x.jpg',
};
const wife = {
  id: 'w1',
  kind: 'FAMILY',
  relation: 'WIFE',
  fullName: 'Nour Samir',
  phone: '01012345679',
  status: 'ACTIVE',
  state: 'ACTIVE',
  canInvite: true,
  idFront: 'local:s1/papers/y.jpg',
};

describe('household (O2)', () => {
  it('management approves a maid only after choosing how long; family shows "Can invite"', async () => {
    render(<HouseholdTable members={[maid, wife]} staff onChanged={vi.fn()} />);
    expect(
      within(screen.getByText('Nour Samir').closest('tr')).getByText('Can invite'),
    ).toBeInTheDocument();
    const row = screen.getByText('Fatma Ali').closest('tr');
    expect(within(row).getAllByText('Waiting check')).toHaveLength(2);
    await userEvent.click(within(row).getByRole('button', { name: 'Approve ID' }));
    const dialog = await screen.findByRole('alertdialog');
    const confirm = within(dialog).getByRole('button', { name: 'Approve ID' });
    expect(confirm).toBeDisabled();
    await userEvent.selectOptions(within(dialog).getByLabelText(/Approval valid for/), '2');
    await userEvent.click(confirm);
    await waitFor(() => expect(householdApi.approve).toHaveBeenCalledWith('m1', { months: 2 }));
  });

  it('owner adds a family member: relation and ID photo needed, sent for approval', async () => {
    const onSaved = vi.fn();
    render(<MemberForm open kind="FAMILY" unitId="u1" onClose={vi.fn()} onSaved={onSaved} />);
    const send = screen.getByRole('button', { name: 'Send for approval' });
    await userEvent.type(screen.getByLabelText(/Full name/), 'Omar Junior');
    await userEvent.type(screen.getByLabelText(/Mobile/), '01011112222');
    await userEvent.selectOptions(screen.getByLabelText(/Relation/), 'SON');
    expect(send).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'ID card front' }));
    await userEvent.click(send);
    await waitFor(() =>
      expect(householdApi.add).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: 'FAMILY',
          relation: 'SON',
          unitId: 'u1',
          idFront: 'local:s1/papers/x.jpg',
        }),
      ),
    );
    expect(onSaved).toHaveBeenCalled();
  });
});
