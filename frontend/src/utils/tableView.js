const text = value => (value == null ? '' : String(value)).toLowerCase();

const compare = (a, b) => {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  if (a instanceof Date || b instanceof Date) return new Date(a) - new Date(b);
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
};

const valueOf = (column, row) => (column.sortValue ? column.sortValue(row) : row[column.key]);

const searchOf = (column, row) =>
  column.searchValue ? column.searchValue(row) : valueOf(column, row);

export function tableView(rows, columns, { query = '', sort = null } = {}) {
  const q = text(query).trim();
  let out = q
    ? rows.filter(row => columns.some(column => text(searchOf(column, row)).includes(q)))
    : [...rows];
  const column = sort && columns.find(c => c.key === sort.key);
  if (column) {
    const sign = sort.dir === 'desc' ? -1 : 1;
    out = out.sort((a, b) => {
      const va = valueOf(column, a);
      const vb = valueOf(column, b);
      if (va == null || vb == null) return compare(va, vb);
      return sign * compare(va, vb);
    });
  }
  return out;
}

export const nextSort = (sort, key) =>
  sort?.key === key ? { key, dir: sort.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' };
