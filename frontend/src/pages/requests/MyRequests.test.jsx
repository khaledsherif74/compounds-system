import { fireEvent, render, screen } from '@testing-library/react';
import { MyRequestsTable } from './RequestParts';

const rows = [
  { id: 'a', kind: 'MORE_PEOPLE', status: 'PENDING', details: { count: 2, household: 'FAMILY', unitCode: 'B12-304' }, createdAt: '2026-11-23T08:00:00Z' },
  { id: 'b', kind: 'MORE_CARS', status: 'REJECTED', details: { count: 1 }, decisionNote: 'No space', createdAt: '2026-11-22T08:00:00Z' },
];

describe('My requests (F2)', () => {
  it('a waiting request can be taken back; an answered one cannot', () => {
    const onCancel = vi.fn();
    render(<MyRequestsTable rows={rows} loading={false} error={null} onRetry={() => {}} onCancel={onCancel} />);
    expect(screen.getByText(/\+2 Family places/)).toBeInTheDocument();
    expect(screen.getByText('B12-304')).toBeInTheDocument();
    const buttons = screen.getAllByRole('button', { name: 'Take back' });
    expect(buttons).toHaveLength(1);
    fireEvent.click(buttons[0]);
    expect(onCancel).toHaveBeenCalledWith(rows[0]);
  });
});
