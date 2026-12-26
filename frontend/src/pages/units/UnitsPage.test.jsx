import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { PERMISSIONS as P } from '@/constants/permissions';
import auth from '@/store/auth.slice';
import { unitsApi } from '@/api/units.api';
import UnitsPage from './UnitsPage';
import UnitPage from './UnitPage';

const owner = {
  id: 'u1',
  firstName: 'Mohamed',
  lastName: 'Samir',
  phone: '01227374636',
  membershipId: 'mem1',
};
vi.mock('@/api/units.api', () => ({
  unitsApi: {
    list: vi.fn(async () => ({
      units: [
        { id: 'a', code: 'A-108', type: 'Apartment', owner: { ...owner }, status: 'LINKED' },
        { id: 'b', code: 'A-111', type: 'Chalet', owner: null, status: 'EMPTY' },
      ],
      counts: { units: 2, linked: 1, empty: 1, withTenant: 0 },
    })),
    get: vi.fn(async () => ({
      id: 'a',
      code: 'A-108',
      type: 'Apartment',
      owner: { ...owner },
      maxVehicles: 2,
      cars: [{ id: 'c1', plateLetters: 'ا ب ج', plateNumbers: '1234' }],
    })),
    create: vi.fn(async body => ({ id: 'n', ...body })),
    linkOwner: vi.fn(async () => ({})),
    setServices: vi.fn(async () => ({})),
  },
}));
vi.mock('@/api/users.api', () => ({
  usersApi: {
    list: vi.fn(async () => ({
      users: [
        {
          ...owner,
          id: 'u2',
          firstName: 'Omar',
          lastName: 'Lotfy',
          membershipId: 'mem2',
          username: 'omar',
        },
      ],
    })),
  },
}));

const renderAt = (permissions, path = '/units') => {
  const store = configureStore({
    reducer: { auth },
    preloadedState: { auth: { user: { id: 'me', permissions }, status: 'succeeded' } },
  });
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/units" element={<UnitsPage />} />
          <Route path="/units/:id" element={<UnitPage />} />
        </Routes>
      </MemoryRouter>
    </Provider>,
  );
};

describe('UnitsPage', () => {
  it('cards, owner and status; one search box filters; Excel import only with import rights', async () => {
    renderAt([P.UNITS_VIEW, P.UNITS_MANAGE]);
    await screen.findByText('A-108');
    expect(screen.getByText('Mohamed Samir')).toBeInTheDocument();
    expect(screen.getByText('No owner yet')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /import from excel/i })).toBeNull();
    await userEvent.type(screen.getByLabelText(/search unit code/i), 'chalet');
    expect(screen.queryByText('A-108')).not.toBeInTheDocument();
    expect(screen.getByText('A-111')).toBeInTheDocument();
  });

  it('add unit: code + type (+ optional owner)', async () => {
    renderAt([P.UNITS_VIEW, P.UNITS_MANAGE]);
    await screen.findByText('A-108');
    await userEvent.click(screen.getByRole('button', { name: 'Add unit' }));
    const form = screen.getByRole('dialog', { name: 'Add unit' });
    await userEvent.type(within(form).getByLabelText(/unit code/i), 'V-17');
    await userEvent.selectOptions(within(form).getByLabelText(/^type/i), 'Villa');
    await userEvent.click(within(form).getByRole('button', { name: 'Add unit' }));
    await waitFor(() =>
      expect(unitsApi.create).toHaveBeenCalledWith({ code: 'V-17', type: 'Villa' }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('view only (Elhelb support): no add, no link owner, every row opens its unit', async () => {
    renderAt([P.UNITS_VIEW]);
    await screen.findByText('A-108');
    expect(screen.queryByRole('button', { name: /add unit/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /link owner/i })).not.toBeInTheDocument();
    expect(screen.getAllByRole('row', { name: /open unit/i })).toHaveLength(2);
    await userEvent.click(screen.getByText('Apartment'));
    expect(await screen.findByRole('heading', { name: 'Unit A-108' })).toBeInTheDocument();
  });

  it('Link owner opens its dialog, not the unit', async () => {
    renderAt([P.UNITS_VIEW, P.UNITS_MANAGE]);
    await screen.findByText('A-108');
    await userEvent.click(screen.getByRole('button', { name: 'Link owner' }));
    expect(screen.getByRole('alertdialog', { name: /A-111/ })).toBeInTheDocument();
    expect(screen.getByText('A-108')).toBeInTheDocument();
  });

  it('unit page: owner, cars count against the limit, management can add a tenant', async () => {
    renderAt([P.UNITS_VIEW, P.UNITS_MANAGE], '/units/a');
    expect(await screen.findByRole('heading', { name: 'Unit A-108' })).toBeInTheDocument();
    expect(screen.getByText('Mohamed Samir')).toBeInTheDocument();
    expect(screen.getByText('Cars · 1 / 2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /add tenant/i })).toBeEnabled();
  });
});

describe('UnitsPage import button', () => {
  it('opens Bulk import for people with import rights', async () => {
    renderAt([P.UNITS_VIEW, P.UNITS_MANAGE, P.IMPORTS_MANAGE]);
    await screen.findByText('A-108');
    expect(screen.getByRole('button', { name: /import from excel/i })).toBeEnabled();
  });
});

describe('UnitPage guest passes (answers.md #11)', () => {
  it('management pauses passes with a reason', async () => {
    renderAt([P.UNITS_VIEW, P.UNITS_MANAGE], '/units/a');
    expect(await screen.findByText('The owner can invite guests.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Stop guests' }));
    const go = screen.getAllByRole('button', { name: 'Stop guests' }).at(-1);
    expect(go).toBeDisabled();
    await userEvent.type(screen.getByLabelText(/^reason/i), 'Fees not paid');
    await userEvent.click(go);
    await waitFor(() =>
      expect(unitsApi.setServices).toHaveBeenCalledWith('a', {
        visitorsPaused: true,
        reason: 'Fees not paid',
      }),
    );
  });

  it('view only: no pause button', async () => {
    renderAt([P.UNITS_VIEW], '/units/a');
    expect(await screen.findByText('The owner can invite guests.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Stop guests' })).toBeNull();
  });
});
