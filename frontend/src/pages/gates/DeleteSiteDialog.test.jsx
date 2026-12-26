import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { sitesApi } from '@/api/sites.api';
import { DeleteSiteDialog } from './DeleteSiteDialog';

vi.mock('@/api/sites.api', () => ({ sitesApi: { remove: vi.fn(async () => ({})) } }));

const site = { id: 's1', name: 'Palm Zayed' };
const assign = vi.fn();

beforeEach(() => {
  sitesApi.remove.mockClear();
  assign.mockClear();
  Object.defineProperty(window, 'location', {
    value: { ...window.location, assign },
    writable: true,
  });
});

describe('DeleteSiteDialog', () => {
  it('asks archive or delete; archive is the default and needs no typing', async () => {
    render(<DeleteSiteDialog site={site} open onOpenChange={() => {}} />);
    expect(
      screen.getByText('Do you want to archive this site or delete it forever?'),
    ).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /archive/i })).toBeChecked();
    await userEvent.click(screen.getByRole('button', { name: 'Archive' }));
    await waitFor(() => expect(sitesApi.remove).toHaveBeenCalledWith('s1', { mode: 'archive' }));
    expect(assign).toHaveBeenCalled();
  });

  it('delete forever stays off until the exact site name is typed', async () => {
    render(<DeleteSiteDialog site={site} open onOpenChange={() => {}} />);
    await userEvent.click(screen.getByRole('radio', { name: /delete forever/i }));
    const confirm = screen.getByRole('button', { name: 'Delete forever' });
    expect(confirm).toBeDisabled();
    await userEvent.type(screen.getByLabelText(/type the site name/i), 'Palm');
    expect(confirm).toBeDisabled();
    await userEvent.type(screen.getByLabelText(/type the site name/i), ' Zayed');
    await userEvent.click(confirm);
    await waitFor(() =>
      expect(sitesApi.remove).toHaveBeenCalledWith('s1', {
        mode: 'delete',
        confirmName: 'Palm Zayed',
      }),
    );
  });
});
