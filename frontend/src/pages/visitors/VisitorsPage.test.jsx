import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import VisitorsPage from './VisitorsPage';

vi.mock('@/hooks/usePermission', () => ({ usePermission: () => ({ can: () => true }) }));
vi.mock('@/api/units.api', () => ({ unitsApi: { list: vi.fn(async () => ({ units: [] })) } }));

const today = '2026-11-21';
const pass = extra => ({
  kind: 'GUEST',
  slot: 1,
  day: today,
  unitCode: 'A-108',
  invitedBy: 'Mohamed Samir',
  arrivedAt: null,
  leftAt: null,
  gateName: null,
  plateNumber: null,
  status: 'NOT_YET',
  ...extra,
});
vi.mock('@/api/visitors.api', () => ({
  visitorsApi: {
    list: vi.fn(async () => ({
      day: today,
      passes: [
        pass({
          id: 'p1',
          visitorName: 'Ali Guest',
          arrivedAt: '2026-11-21T07:42:00Z',
          status: 'ARRIVED',
          gateName: 'Staff Entry',
          plateNumber: 'و د ج 2939',
        }),
        pass({
          id: 'p2',
          visitorName: 'Sara Guest',
          slot: 2,
          invitedBy: 'Omar Lotfy',
          unitCode: 'B12-304',
        }),
        pass({ id: 'p3', visitorName: 'Late Guest', slot: 3, status: 'EXPIRED' }),
        pass({
          id: 'p4',
          visitorName: 'Talabat',
          kind: 'DELIVERY',
          unitCode: 'A-110',
          arrivedAt: '2026-11-21T07:00:00Z',
          leftAt: '2026-11-21T07:10:00Z',
          status: 'LEFT',
          gateName: 'Staff Entry',
        }),
      ],
    })),
  },
}));

describe('VisitorsPage', () => {
  it('cards, pass rows with inviter, status, gate and QR + plate / QR only; search', async () => {
    render(
      <MemoryRouter>
        <VisitorsPage />
      </MemoryRouter>,
    );
    expect(await screen.findByText('Ali Guest')).toBeInTheDocument();
    const card = name => within(screen.getAllByText(name)[0].closest('section'));
    expect(card('Visitors today').getByText('4')).toBeInTheDocument();
    expect(card('Arrived').getByText('2')).toBeInTheDocument();
    expect(card('Not yet').getByText('1')).toBeInTheDocument();

    const row = name => within(screen.getByText(name).closest('tr'));
    expect(row('Ali Guest').getByText('Invited by Mohamed Samir · A-108')).toBeInTheDocument();
    expect(row('Ali Guest').getByText('· QR + plate')).toBeInTheDocument();
    expect(row('Talabat').getByText('Delivery pass · A-110')).toBeInTheDocument();
    expect(row('Talabat').getByText('QR only (no plate read)')).toBeInTheDocument();
    expect(row('Talabat').getByText('D1')).toBeInTheDocument();
    expect(row('Late Guest').getByText('Expired')).toBeInTheDocument();

    await userEvent.type(screen.getByRole('searchbox', { name: 'Search table' }), 'B12');
    expect(screen.queryByText('Ali Guest')).not.toBeInTheDocument();
    expect(screen.getByText('Sara Guest')).toBeInTheDocument();
  });
});
