import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { PERMISSIONS as P } from '@/constants/permissions';
import auth from '@/store/auth.slice';
import { settingsApi } from '@/api/settings.api';
import { UnitTypeField } from '@/pages/units/UnitFields';
import SiteRulesPage from './SiteRulesPage';
import GateRulesPage, { cleanRule } from './GateRulesPage';
import ListsPage, { moveItem } from './ListsPage';

const RULES = {
  visitorsPerOwner: 4,
  householdPerUnit: 8,
  driversPerUnit: 1,
  maidsPerUnit: 1,
  carsPerUnit: null,
  ownerLogDays: 3,
  blockVisitorsUnpaid: true,
  householdCanInvite: false,
  carChangeNeedsApproval: true,
  employeeOutsideHoursAlert: true,
  tenantsAddHousehold: true,
  gateCallSeconds: 30,
  gateCallAction: 'DENY',
};
const DATA = {
  rules: RULES,
  gateRules: { rules: [], holidaysAsFriday: true, supervisorApprovesFromPhone: true },
  notifications: {},
  gates: [{ id: 'g1', gateName: 'Main Gate', gateCode: 'G1', isActive: true }],
  lists: {
    unitTypes: {
      showOther: true,
      autoAdd: true,
      ownersCanUseOther: true,
      items: [
        { value: 'Apartment', source: 'BUILT_IN', hidden: false, usedBy: 42 },
        { value: 'Shop', source: 'BUILT_IN', hidden: false, usedBy: 0 },
        { value: 'Chalet', source: 'OTHER', addedBy: 'Sara Mostafa', hidden: false, usedBy: 1 },
      ],
    },
    carBrands: { items: [] },
    carColours: { items: [] },
    employeeJobs: { items: [] },
  },
};

vi.mock('@/api/settings.api', () => ({
  settingsApi: {
    get: vi.fn(async () => DATA),
    save: vi.fn(async () => ({})),
    saveList: vi.fn(async (key, body) => ({
      ...body,
      items: body.items.map(i => ({ ...i, usedBy: 0 })),
    })),
    merge: vi.fn(async () => DATA.lists.unitTypes),
    options: vi.fn(async () => ({
      unitTypes: { values: ['Apartment', 'Penthouse'], showOther: false },
    })),
  },
}));
vi.mock('@/api/auth.api', () => ({ authApi: { getMe: vi.fn(async () => ({})) } }));

const renderAs = (ui, permissions) => {
  const store = configureStore({
    reducer: { auth },
    preloadedState: {
      auth: {
        user: { id: 'me', role: 'MANAGER', effectiveRole: 'MANAGER', permissions },
        status: 'succeeded',
      },
    },
  });
  render(
    <Provider store={store}>
      <MemoryRouter>{ui}</MemoryRouter>
    </Provider>,
  );
};
const MANAGER = [P.SETTINGS_VIEW, P.SETTINGS_MANAGE];

describe('Site rules (screen 17)', () => {
  it('manager changes a limit and saves numbers', async () => {
    renderAs(<SiteRulesPage />, MANAGER);
    const field = await screen.findByLabelText('Active visitors per owner');
    await userEvent.clear(field);
    await userEvent.type(field, '6');
    await userEvent.click(screen.getByRole('switch', { name: /household members can invite/i }));
    await userEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    await waitFor(() =>
      expect(settingsApi.save).toHaveBeenCalledWith(
        'rules',
        expect.objectContaining({
          visitorsPerOwner: 6,
          carsPerUnit: null,
          householdCanInvite: true,
        }),
      ),
    );
  });

  it('view only: fields locked, no save button', async () => {
    renderAs(<SiteRulesPage />, [P.SETTINGS_VIEW]);
    expect(await screen.findByLabelText('Active visitors per owner')).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Save settings' })).toBeNull();
  });
});

describe('Gate rules (screen 18)', () => {
  it('adds an entry rule for the chosen gate', async () => {
    settingsApi.save.mockClear();
    renderAs(<GateRulesPage />, MANAGER);
    const entry = (await screen.findByText('Entry (In)')).closest('section');
    await userEvent.click(within(entry).getByRole('button', { name: 'Add rule' }));
    await userEvent.selectOptions(screen.getByLabelText('Who opens automatically'), 'EMPLOYEES');
    await userEvent.selectOptions(screen.getByLabelText('Everyone else'), 'DENY');
    await userEvent.click(screen.getByRole('button', { name: 'Save rule' }));
    await waitFor(() =>
      expect(settingsApi.save).toHaveBeenCalledWith('gate-rules', {
        holidaysAsFriday: true,
        supervisorApprovesFromPhone: true,
        rules: [
          {
            id: 'r1',
            gateId: 'g1',
            direction: 'IN',
            days: 'ALL',
            from: '22:00',
            to: '06:00',
            who: 'EMPLOYEES',
            otherwise: 'DENY',
          },
        ],
      }),
    );
  });

  it('cleanRule keeps custom days only for "Custom"', () => {
    const plain = cleanRule({ days: 'ALL', customDays: [1], key: 'k' }, 'r1');
    expect(plain).not.toHaveProperty('customDays');
    expect(plain).not.toHaveProperty('key');
    expect(cleanRule({ days: 'CUSTOM', customDays: [5] }, 'r1').customDays).toEqual([5]);
  });
});

describe('Dropdown lists (screen 20)', () => {
  it('in-use items cannot be deleted; hiding and moving save the list', async () => {
    renderAs(<ListsPage />, MANAGER);
    expect(await screen.findByRole('button', { name: 'Delete Apartment' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Delete Shop' })).toBeEnabled();
    expect(screen.getByText('Added by Sara Mostafa · from “Other”')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('switch', { name: 'Show Shop' }));
    await waitFor(() =>
      expect(settingsApi.saveList).toHaveBeenCalledWith(
        'unitTypes',
        expect.objectContaining({
          items: [
            { value: 'Apartment', hidden: false },
            { value: 'Shop', hidden: true },
            { value: 'Chalet', hidden: false },
          ],
        }),
      ),
    );
    expect(screen.queryByRole('button', { name: /^Buildings/ })).not.toBeInTheDocument();
  });

  it('moveItem', () => {
    expect(moveItem(['a', 'b', 'c'], 2, -1)).toEqual(['a', 'c', 'b']);
    expect(moveItem(['a', 'b'], 0, -1)).toEqual(['a', 'b']);
  });
});

describe('dropdowns read the compound list', () => {
  it('unit type shows the compound values and hides "Other" when it is off', async () => {
    renderAs(<UnitTypeField value="" onChange={() => {}} />, []);
    await waitFor(() =>
      expect(screen.getByRole('option', { name: 'Penthouse' })).toBeInTheDocument(),
    );
    expect(screen.queryByRole('option', { name: /other/i })).toBeNull();
  });
});
