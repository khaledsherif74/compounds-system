import { render, screen } from '@testing-library/react';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { PERMISSIONS as P } from '@/constants/permissions';
import auth from '@/store/auth.slice';
import EmployeesPage from './EmployeesPage';

vi.mock('@/hooks/useListOptions', () => ({
  useListOptions: (key, values) => ({ values, showOther: false }),
}));
vi.mock('@/api/vehicles.api', () => ({
  vehiclesApi: {
    list: vi.fn(async () => ({
      vehicles: [
        {
          id: 'e1',
          vehicleType: 'EMPLOYEE',
          employeeName: 'Hany Guard',
          employeeType: 'Guard',
          plateLetters: 'ر ج ط',
          plateNumbers: '9012',
        },
      ],
    })),
  },
}));

const renderWith = async permissions => {
  const store = configureStore({
    reducer: { auth },
    preloadedState: { auth: { user: { id: 'me', permissions }, status: 'succeeded' } },
  });
  render(
    <Provider store={store}>
      <MemoryRouter>
        <EmployeesPage />
      </MemoryRouter>
    </Provider>,
  );
  await screen.findByText(/Hany Guard/);
};

describe('EmployeesPage', () => {
  it('view only: the list, but nothing that changes data', async () => {
    await renderWith([P.UNITS_VIEW, P.VEHICLES_VIEW]);
    expect(screen.queryByRole('button', { name: /add employee/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /block car/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /turn off/i })).toBeNull();
  });

  it('can edit: add form and access buttons', async () => {
    await renderWith([P.VEHICLES_VIEW, P.VEHICLES_CREATE_EMPLOYEE, P.VEHICLES_REVIEW]);
    expect(screen.getByRole('button', { name: /add employee/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /block car/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /turn off/i })).toBeInTheDocument();
  });
});
