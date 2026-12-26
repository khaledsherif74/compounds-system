import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import auth from '@/store/auth.slice';
import { importsApi } from '@/api/imports.api';
import ImportPage from './ImportPage';
import { parseCsv, toRows } from './sheet';

const PREVIEW = {
  rows: [
    {
      row: 2,
      unitCode: 'A-108',
      type: 'Apartment',
      ownerName: 'Mohamed Samir',
      ownerPhone: '01227374636',
      plate: 'م ب ف 7931',
      brand: 'Mercedes',
      result: 'ADD',
      problems: [],
    },
    {
      row: 3,
      unitCode: 'A-110',
      ownerName: 'Mahmoud',
      ownerPhone: '0106421808',
      result: 'ERROR',
      problems: ['OWNER_PHONE_INVALID'],
    },
    { row: 4, unitCode: 'A-108', result: 'SKIP', why: 'DUPLICATE', firstRow: 2, problems: [] },
  ],
  summary: { total: 3, add: 1, skip: 1, errors: 1, newOwners: 1, linkedOwners: 0, cars: 1 },
};
vi.mock('@/api/imports.api', () => ({
  importsApi: {
    preview: vi.fn(async () => PREVIEW),
    commit: vi.fn(async () => ({
      batch: {
        id: 'b1',
        fileName: 'units.csv',
        added: 1,
        skipped: 1,
        errors: 1,
        userName: 'Sara Mostafa',
        canUndo: true,
        createdAt: new Date().toISOString(),
      },
      summary: { ...PREVIEW.summary, invitesSent: 0 },
    })),
    history: vi.fn(async () => []),
    undo: vi.fn(async () => ({ kept: { users: 0, memberships: 0 } })),
    report: vi.fn(),
  },
}));
vi.mock('@/api/settings.api', () => ({ settingsApi: { options: vi.fn(async () => ({})) } }));
vi.mock('@/api/auth.api', () => ({ authApi: { getMe: vi.fn(async () => ({})) } }));

File.prototype.text ??= function text() {
  return new Promise(resolve => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.readAsText(this);
  });
};

const renderPage = () => {
  const store = configureStore({
    reducer: { auth },
    preloadedState: {
      auth: { user: { id: 'me', permissions: ['imports:manage'] }, status: 'succeeded' },
    },
  });
  render(
    <Provider store={store}>
      <MemoryRouter>
        <ImportPage />
      </MemoryRouter>
    </Provider>,
  );
};

describe('sheet reading', () => {
  it('reads CSV with quotes and semicolons; maps the template titles; refuses other columns', () => {
    expect(parseCsv('a;"b;c"\n"x ""y""";2\r\n')).toEqual([
      ['a', 'b;c'],
      ['x "y"', '2'],
    ]);
    const rows = toRows([
      ['Unit code*', 'Type*', 'Owner phone', 'اللون'],
      ['A-1', 'Villa', 1227374636, 'White'],
      ['', '', '', ''],
      ['A-2', 'Villa', '', ''],
    ]);
    expect(rows).toEqual([
      { row: 2, unitCode: 'A-1', type: 'Villa', ownerPhone: '1227374636', colour: 'White' },
      { row: 4, unitCode: 'A-2', type: 'Villa', ownerPhone: '', colour: '' },
    ]);
    expect(() =>
      toRows([
        ['Unit code', 'Type', 'Fees'],
        ['A', 'B', 'C'],
      ]),
    ).toThrow('UNKNOWN_COLUMNS');
    expect(() => toRows([['Owner name'], ['x']])).toThrow('MISSING_COLUMNS');
  });
});

describe('Bulk import page (screens 03 + 23)', () => {
  it('upload, check table with reasons, tick, import good rows', async () => {
    renderPage();
    const file = new File(['Unit code,Type\nA-108,Apartment\n'], 'units.csv', { type: 'text/csv' });
    await userEvent.upload(document.getElementById('import-file'), file);
    expect(await screen.findByText('Phone not valid (11 digits, 01…)')).toBeInTheDocument();
    expect(screen.getByText('Same code earlier in this file (row 2)')).toBeInTheDocument();
    expect(importsApi.preview).toHaveBeenCalledWith({
      fileName: 'units.csv',
      rows: [{ row: 2, unitCode: 'A-108', type: 'Apartment' }],
    });
    const go = screen.getByRole('button', { name: 'Import 1 good rows' });
    expect(go).toBeDisabled();
    await userEvent.click(screen.getByRole('checkbox', { name: 'I checked the preview' }));
    await userEvent.click(go);
    await waitFor(() => expect(importsApi.commit).toHaveBeenCalled());
    expect(await screen.findByText(/Import finished: 1 added/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Undo this import' })).toBeInTheDocument();
  });

  it('a file with unknown columns is refused before anything is sent', async () => {
    importsApi.preview.mockClear();
    renderPage();
    const file = new File(['Unit code,Type,Fees\nA,B,C\n'], 'bad.csv', { type: 'text/csv' });
    await userEvent.upload(document.getElementById('import-file'), file);
    await new Promise(r => setTimeout(r, 50));
    expect(importsApi.preview).not.toHaveBeenCalled();
    expect(screen.queryByText(/Check before import/)).toBeNull();
  });
});
