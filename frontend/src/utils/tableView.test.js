import { nextSort, tableView } from './tableView';

const columns = [
  { key: 'name' },
  { key: 'errors', sortValue: row => row.health.errors },
  { key: 'address', searchValue: row => `${row.sub}.example.com` },
];
const rows = [
  { name: 'Palm Zayed', sub: 'palm-zayed', health: { errors: 0 } },
  { name: 'ethmar', sub: 'ethmar', health: { errors: null } },
  { name: 'Palm October', sub: 'palm-october', health: { errors: 2 } },
];
const names = list => list.map(r => r.name);

describe('tableView', () => {
  it('one search box looks in every column (also computed ones), case-insensitive', () => {
    expect(names(tableView(rows, columns, { query: 'PALM' }))).toEqual([
      'Palm Zayed',
      'Palm October',
    ]);
    expect(names(tableView(rows, columns, { query: 'ethmar.example' }))).toEqual(['ethmar']);
    expect(tableView(rows, columns, { query: 'nothing' })).toEqual([]);
  });

  it('sorts text A to Z ignoring case, and back', () => {
    expect(names(tableView(rows, columns, { sort: { key: 'name', dir: 'asc' } }))).toEqual([
      'ethmar',
      'Palm October',
      'Palm Zayed',
    ]);
    expect(names(tableView(rows, columns, { sort: { key: 'name', dir: 'desc' } }))[0]).toBe(
      'Palm Zayed',
    );
  });

  it('numbers sort as numbers; empty values stay last in both directions', () => {
    expect(names(tableView(rows, columns, { sort: { key: 'errors', dir: 'desc' } }))).toEqual([
      'Palm October',
      'Palm Zayed',
      'ethmar',
    ]);
    expect(names(tableView(rows, columns, { sort: { key: 'errors', dir: 'asc' } })).at(-1)).toBe(
      'ethmar',
    );
  });

  it('does not change the input array', () => {
    const copy = [...rows];
    tableView(rows, columns, { sort: { key: 'name', dir: 'asc' } });
    expect(rows).toEqual(copy);
  });

  it('header click: new column asc, same column toggles', () => {
    expect(nextSort(null, 'name')).toEqual({ key: 'name', dir: 'asc' });
    expect(nextSort({ key: 'name', dir: 'asc' }, 'name')).toEqual({ key: 'name', dir: 'desc' });
    expect(nextSort({ key: 'name', dir: 'desc' }, 'errors')).toEqual({ key: 'errors', dir: 'asc' });
  });
});
