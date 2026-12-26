import { render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { selectIsAdminArea } from '@/store/selectors';
import { store } from '@/store';
import DashboardLayout from './DashboardLayout';

vi.mock('@/store/selectors', async original => ({
  ...(await original()),
  selectIsAdminArea: vi.fn(),
}));

const show = isAdmin => {
  selectIsAdminArea.mockReturnValue(isAdmin);
  render(
    <Provider store={store}>
      <MemoryRouter>
        <DashboardLayout />
      </MemoryRouter>
    </Provider>,
  );
};

describe('DashboardLayout footer', () => {
  it('compound pages say who made the system', () => {
    show(false);
    expect(screen.getByRole('contentinfo')).toHaveTextContent('Powered by Elhelb Smart Solutions');
  });

  it('Elhelb admin pages do not', () => {
    show(true);
    expect(screen.queryByRole('contentinfo')).toBeNull();
  });
});
