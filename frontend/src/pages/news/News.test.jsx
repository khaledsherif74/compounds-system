import { render, screen } from '@testing-library/react';
import CommunityNewsPage from './CommunityNewsPage';
import { newsApi } from '@/api/news.api';

vi.mock('@/api/news.api', () => ({ newsApi: { mine: vi.fn() } }));

describe('Community news (O5)', () => {
  it('shows posts as real text with their date; empty state when none', async () => {
    newsApi.mine.mockResolvedValueOnce([
      {
        id: 'n1',
        title: 'Water cut',
        body: 'Tuesday 10-12\nBuilding B',
        createdAt: '2026-11-23T08:00:00Z',
      },
    ]);
    const { unmount } = render(<CommunityNewsPage />);
    expect(await screen.findByRole('heading', { name: 'Water cut' })).toBeInTheDocument();
    expect(screen.getByText(/Tuesday 10-12/)).toBeInTheDocument();
    unmount();

    newsApi.mine.mockResolvedValueOnce([]);
    render(<CommunityNewsPage />);
    expect(await screen.findByText('No news yet')).toBeInTheDocument();
  });
});
