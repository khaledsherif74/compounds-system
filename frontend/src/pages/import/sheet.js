export const COLUMNS = [
  ['unitCode', 'Unit code*', ['unit code', 'unit', 'كود الوحدة', 'الوحدة']],
  ['type', 'Type*', ['type', 'unit type', 'النوع', 'نوع الوحدة']],
  ['ownerName', 'Owner name', ['owner name', 'owner', 'اسم المالك', 'المالك']],
  ['ownerPhone', 'Owner phone', ['owner phone', 'هاتف المالك', 'موبايل المالك']],
  ['tenantName', 'Tenant name', ['tenant name', 'tenant', 'اسم المستأجر', 'المستأجر']],
  ['tenantPhone', 'Tenant phone', ['tenant phone', 'هاتف المستأجر', 'موبايل المستأجر']],
  ['plate', 'Plate', ['plate', 'car plate', 'اللوحة', 'رقم اللوحة']],
  ['brand', 'Brand', ['brand', 'car brand', 'الماركة']],
  ['colour', 'Color', ['colour', 'color', 'اللون']],
];
const norm = h =>
  String(h ?? '')
    .replace(/\*/g, '')
    .trim()
    .toLowerCase();
const KEY_OF = new Map(COLUMNS.flatMap(([key, , names]) => names.map(n => [n, key])));

export class SheetError extends Error {
  constructor(code, detail) {
    super(code);
    this.code = code;
    this.detail = detail;
  }
}

export const parseCsv = text => {
  const body = text.replace(/^\uFEFF/, '');
  const sep =
    (body.split('\n')[0].match(/;/g)?.length ?? 0) > (body.split('\n')[0].match(/,/g)?.length ?? 0)
      ? ';'
      : ',';
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < body.length; i += 1) {
    const c = body[i];
    if (quoted) {
      if (c === '"' && body[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && body[i + 1] === '\n') i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell || row.length) rows.push([...row, cell]);
  return rows;
};

export const toRows = table => {
  const [head = [], ...body] = table;
  const keys = head.map(h => (norm(h) ? (KEY_OF.get(norm(h)) ?? null) : undefined));
  const unknown = head.filter((h, i) => keys[i] === null);
  if (unknown.length) throw new SheetError('UNKNOWN_COLUMNS', unknown.join(', '));
  if (!keys.includes('unitCode') || !keys.includes('type')) throw new SheetError('MISSING_COLUMNS');
  const rows = [];
  body.forEach((cells, i) => {
    if (!cells.some(c => String(c ?? '').trim())) return;
    const row = { row: i + 2 };
    keys.forEach((key, c) => {
      if (key) row[key] = cells[c] == null ? '' : String(cells[c]).trim();
    });
    rows.push(row);
  });
  if (!rows.length) throw new SheetError('EMPTY');
  if (rows.length > 2000) throw new SheetError('TOO_MANY');
  return rows;
};

export async function readFile(file) {
  const name = file.name.toLowerCase();
  if (name.endsWith('.csv')) return toRows(parseCsv(await file.text()));
  if (!name.endsWith('.xlsx')) throw new SheetError('WRONG_TYPE');
  const { readSheet } = await import('read-excel-file/browser');
  return toRows(await readSheet(file, 1));
}

export async function saveXlsx(fileName, sheets) {
  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  await writeXlsxFile(sheets).toFile(fileName);
}

const cells = values => values.map(value => ({ value: value ?? '', type: String }));
export const titleRow = () => COLUMNS.map(([, title]) => ({ value: title, fontWeight: 'bold' }));

export const templateSheets = (types, howTo) => [
  {
    sheet: 'Units',
    data: [
      titleRow(),
      cells([
        'A-108',
        types[0] ?? 'Apartment',
        'Mohamed Samir',
        '01227374636',
        '',
        '',
        'م ب ف 7931',
        'Mercedes',
        'White',
      ]),
      cells([
        'V-17',
        types[1] ?? 'Villa',
        'Omar Ali',
        '01000000005',
        'Tarek Nabil',
        '01111111111',
        '',
        '',
        '',
      ]),
    ],
    columns: COLUMNS.map(() => ({ width: 18 })),
  },
  { sheet: 'How to fill it', data: howTo.map(line => [{ value: line }]), columns: [{ width: 90 }] },
];
