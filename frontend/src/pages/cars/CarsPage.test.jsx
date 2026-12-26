import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { PERMISSIONS as P } from '@/constants/permissions';
import auth from '@/store/auth.slice';
import { vehiclesApi } from '@/api/vehicles.api';
import { requestsApi } from '@/api/requests.api';
import CarsPage, { AddCar, carStatus, carType } from './CarsPage';
import CarsRoute from './CarsRoute';
import EmployeesPage from '@/pages/employees/EmployeesPage';

const base = {
  plateLetters: 'ا ب ج',
  plateNumbers: '1234',
  brand: 'Kia',
  color: 'Grey',
  isBlocked: false,
  isActive: true,
  createdAt: '2026-11-20T10:00:00Z',
};
vi.mock('@/api/vehicles.api', () => ({
  vehiclesApi: {
    list: vi.fn(async () => ({
      vehicles: [
        {
          ...base,
          id: 'p1',
          status: 'PENDING',
          vehicleType: 'OWNER',
          ownerRole: 'OWNER',
          unitCode: 'A-108',
          owner: { firstName: 'Mohamed', lastName: 'Samir' },
          brand: 'Chery',
          color: 'Black',
        },
        {
          ...base,
          id: 'c1',
          status: 'APPROVED',
          vehicleType: 'OWNER',
          ownerRole: 'TENANT',
          unitCode: 'A-110',
          owner: { firstName: 'Tarek', lastName: 'T' },
        },
        {
          ...base,
          id: 'e1',
          status: 'APPROVED',
          vehicleType: 'EMPLOYEE',
          employeeName: 'Abbas Helmy',
          employeeType: 'Engineer',
          employeeHours: 'Sun-Thu 9-17',
          brand: null,
          isBlocked: true,
        },
      ],
    })),
    setStatus: vi.fn(async () => ({})),
    setAccess: vi.fn(async () => ({})),
    create: vi.fn(async () => ({})),
    remove: vi.fn(async () => ({})),
  },
}));

vi.mock('@/api/files.api', () => ({
  filesApi: { upload: vi.fn(async kind => ({ key: `local:s1/${kind}/front.jpg` })) },
}));
vi.mock('@/api/requests.api', () => ({
  requestsApi: {
    list: vi.fn(async () => [
      {
        id: 'r1',
        kind: 'CAR_EDIT',
        status: 'PENDING',
        vehicleId: 'c1',
        vehicle: {
          id: 'c1',
          plateLetters: 'ا ب ج',
          plateNumbers: '1234',
          brand: 'Kia',
          color: 'Grey',
        },
        details: { changes: { color: 'Red' } },
        note: 'Painted',
        user: { firstName: 'Tarek', lastName: 'T' },
        role: 'TENANT',
        unitCode: 'A-110',
        createdAt: '2026-11-21T10:00:00Z',
      },
      {
        id: 'r2',
        kind: 'PHONE_CHANGE',
        status: 'PENDING',
        details: { phone: '01011112222' },
        user: { firstName: 'X', lastName: 'Y' },
      },
    ]),
    decide: vi.fn(async () => ({})),
  },
}));

const STAFF = [P.VEHICLES_REVIEW, P.VEHICLES_CREATE, P.VEHICLES_DELETE, P.VEHICLES_CREATE_EMPLOYEE];
const renderPage = (Page, permissions = STAFF, role = 'MANAGER') => {
  const store = configureStore({
    reducer: { auth },
    preloadedState: {
      auth: {
        user: { id: 'me', effectiveRole: role, permissions },
        status: 'succeeded',
      },
    },
  });
  render(
    <Provider store={store}>
      <MemoryRouter>
        <Page />
      </MemoryRouter>
    </Provider>,
  );
};

describe('car helpers', () => {
  it('type from vehicle + owner role; status: blocked first; brand is optional', () => {
    expect(carType({ vehicleType: 'OWNER', ownerRole: 'TENANT' })).toBe('TENANT');
    expect(carType({ vehicleType: 'EMPLOYEE' })).toBe('EMPLOYEE');
    expect(carStatus({ status: 'APPROVED', isBlocked: true }).key).toBe('BLOCKED');
    expect(carStatus({ status: 'APPROVED', brand: null }).key).toBe('APPROVED');
    expect(carStatus({ status: 'PENDING', brand: 'Kia' }).key).toBe('PENDING');
  });
});

describe('CarsPage', () => {
  it('waiting approval first: approve calls the server', async () => {
    renderPage(CarsPage);
    const waiting = (await screen.findAllByText('Chery · Black'))[0].closest('section');
    await userEvent.click(within(waiting).getAllByRole('button', { name: 'Approve' })[0]);
    await waitFor(() => expect(vehiclesApi.setStatus).toHaveBeenCalledWith('p1', 'APPROVED'));
  });

  it('owner requests wait in the same table: edit shows before → after; reject needs a reason; phone changes are not here', async () => {
    renderPage(CarsPage);
    const row = (await screen.findByText('Kia · Grey → Kia · Red')).closest('tr');
    expect(within(row).getByText('Edit car')).toBeInTheDocument();
    expect(within(row).getByText('Painted')).toBeInTheDocument();
    expect(screen.queryByText(/01011112222/)).not.toBeInTheDocument();
    await userEvent.click(within(row).getByRole('button', { name: 'Reject' }));
    const dialog = await screen.findByRole('alertdialog');
    const confirm = within(dialog).getByRole('button', { name: 'Reject' });
    expect(confirm).toBeDisabled();
    await userEvent.type(within(dialog).getByLabelText(/Reason/), 'Wrong colour');
    await userEvent.click(confirm);
    await waitFor(() =>
      expect(requestsApi.decide).toHaveBeenCalledWith('r1', {
        approve: false,
        reason: 'Wrong colour',
      }),
    );
    await userEvent.click(within(row).getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(requestsApi.decide).toHaveBeenCalledWith('r1', { approve: true }));
  });

  it('all cars: tenant car type, blocked employee car can be unblocked, delete asks first', async () => {
    renderPage(CarsPage);
    await screen.findAllByText('Chery · Black');
    expect(screen.getAllByText('Tenant car').length).toBeGreaterThan(0);
    await userEvent.click(screen.getByRole('button', { name: 'Unblock' }));
    await waitFor(() =>
      expect(vehiclesApi.setAccess).toHaveBeenCalledWith('e1', { isBlocked: false }),
    );
    await userEvent.click(screen.getAllByRole('button', { name: 'Delete' })[0]);
    expect(await screen.findByText(/old gate events of this car stay/i)).toBeInTheDocument();
  });
});

describe('Cars in View mode', () => {
  it('shows the same page as Edit mode, only without the buttons that change something', async () => {
    requestsApi.list.mockClear();
    renderPage(CarsRoute, [P.VEHICLES_VIEW], 'ELHELB_OWNER');
    await screen.findAllByText('Chery · Black');
    for (const name of [/add (car|vehicle)/i, 'Approve', 'Reject', 'Block', 'Unblock', 'Delete'])
      expect(screen.queryByRole('button', { name })).toBeNull();
    expect(requestsApi.list).not.toHaveBeenCalled();
  });
});

describe('AddCar', () => {
  it('plate preview comes first and follows typing; no employee type; brand and color can stay empty', async () => {
    const onSaved = vi.fn();
    renderPage(() => (
      <AddCar
        onSaved={onSaved}
        onCancel={() => {}}
        initialOwnerId="o1"
        initialPlate={{ plateLetters: 'ن ى', plateNumbers: '' }}
      />
    ));
    await userEvent.type(screen.getByLabelText(/plate numbers/i), '649');
    const preview = screen.getByRole('img', { name: /649|٦٤٩/ });
    expect(
      preview.compareDocumentPosition(screen.getByLabelText(/plate numbers/i)) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.queryByRole('option', { name: 'Employee car' })).toBeNull();
    await userEvent.upload(
      screen.getByLabelText('License front'),
      new File([new Uint8Array([0xff, 0xd8, 0xff])], 'front.jpg', { type: 'image/jpeg' }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Save car' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(vehiclesApi.create).toHaveBeenCalledWith(
      expect.objectContaining({ brand: null, color: null, ownerId: 'o1', plateNumbers: '649' }),
    );
  });
});

describe('EmployeesPage', () => {
  beforeEach(() => vehiclesApi.create.mockClear());

  it('lists only employees; turn off; add employee + car in one step', async () => {
    renderPage(EmployeesPage);
    expect(await screen.findByText('Sun-Thu 9-17')).toBeInTheDocument();
    expect(screen.queryByText('Tarek T')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Turn off' }));
    await waitFor(() =>
      expect(vehiclesApi.setAccess).toHaveBeenCalledWith('e1', { isActive: false }),
    );

    const form = screen.getByRole('heading', { name: 'Add employee' }).closest('section');
    const f = within(form);
    await userEvent.type(f.getByLabelText(/full name/i), 'Nabil Guard');
    await userEvent.type(f.getByLabelText(/^phone/i), '01012345678');
    await userEvent.click(f.getByLabelText('Plate letter 1'));
    await userEvent.paste('ن ى ا');
    await userEvent.type(f.getByLabelText(/plate numbers/i), '6493');
    await userEvent.type(f.getByLabelText(/brand/i), 'Fiat');
    await userEvent.click(f.getByLabelText(/color/i));
    await userEvent.click(await screen.findByRole('option', { name: 'White' }));
    await userEvent.click(f.getByRole('button', { name: /add employee \+ car/i }));
    expect(vehiclesApi.create).not.toHaveBeenCalled();
    await userEvent.upload(
      f.getByLabelText('License front'),
      new File([new Uint8Array([0xff, 0xd8, 0xff])], 'front.jpg', { type: 'image/jpeg' }),
    );
    await userEvent.click(f.getByRole('button', { name: /add employee \+ car/i }));
    await waitFor(() =>
      expect(vehiclesApi.create).toHaveBeenCalledWith(
        expect.objectContaining({
          vehicleType: 'EMPLOYEE',
          employeeName: 'Nabil Guard',
          employeeType: 'Guard',
          plateNumbers: '6493',
          brand: 'Fiat',
          color: 'White',
          licenseImage: 'local:s1/license/front.jpg',
          licenseBackImage: null,
        }),
      ),
    );
  });
});
