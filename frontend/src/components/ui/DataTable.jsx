import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { nextSort, tableView } from '@/utils/tableView';
import { cn } from '@/utils/cn';
import { EmptyState } from './EmptyState';
import { ErrorState } from './ErrorState';
import { Pagination } from './Pagination';
import { Table, TableSkeleton, TBody, Td, Th, THead, Tr } from './Table';

export function DataTable({
  columns,
  rows,
  rowKey = row => row.id,
  query = '',
  sort: controlledSort,
  onSortChange,
  initialSort = null,
  loading = false,
  error = null,
  onRetry,
  empty,
  onRowClick,
  rowLabel,
  rowClassName,
  pageSize = 20,
  className,
}) {
  const { t } = useTranslation();
  const [ownSort, setOwnSort] = useState(initialSort);
  const sort = controlledSort === undefined ? ownSort : controlledSort;
  const setSort = onSortChange ?? setOwnSort;
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(pageSize);

  const view = useMemo(
    () => tableView(rows, columns, { query, sort }),
    [rows, columns, query, sort],
  );
  const totalPages = Math.max(1, Math.ceil(view.length / limit));
  const current = Math.min(page, totalPages);
  const shown = view.slice((current - 1) * limit, current * limit);

  if (error && rows.length === 0) {
    return (
      <ErrorState
        message={error}
        onRetry={onRetry}
        className="rounded-lg border border-line bg-surface"
      />
    );
  }
  if (!loading && view.length === 0) {
    return (
      <EmptyState
        compact
        title={query ? t('table.noMatch') : (empty ?? t('table.empty'))}
        className="rounded-lg border border-line bg-surface"
      />
    );
  }

  const open = row => onRowClick?.(row);

  return (
    <div className={className}>
      <Table aria-busy={loading}>
        <THead>
          <tr>
            {columns.map(column => {
              const active = sort?.key === column.key;
              const Icon = active ? (sort.dir === 'asc' ? ArrowUp : ArrowDown) : ArrowUpDown;
              return (
                <Th
                  key={column.key}
                  aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}
                  className={column.headerClassName}
                >
                  {column.sortable === false || !column.header ? (
                    (column.header ?? null)
                  ) : (
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 hover:text-ink"
                      onClick={() => {
                        setSort(nextSort(sort, column.key));
                        setPage(1);
                      }}
                    >
                      {column.header}
                      <Icon
                        aria-hidden="true"
                        className={cn('size-3.5', !active && 'opacity-40')}
                      />
                    </button>
                  )}
                </Th>
              );
            })}
          </tr>
        </THead>
        <TBody>
          {loading && rows.length === 0 ? (
            <TableSkeleton rows={4} columns={columns.length} />
          ) : (
            shown.map(row => (
              <Tr
                key={rowKey(row)}
                className={[onRowClick && 'cursor-pointer', rowClassName?.(row)].filter(Boolean).join(' ') || undefined}
                onClick={onRowClick ? () => open(row) : undefined}
                tabIndex={onRowClick ? 0 : undefined}
                aria-label={onRowClick && rowLabel ? rowLabel(row) : undefined}
                onKeyDown={
                  onRowClick
                    ? event => {
                        if (event.key === 'Enter' && event.target === event.currentTarget)
                          open(row);
                      }
                    : undefined
                }
              >
                {columns.map(column => (
                  <Td key={column.key} className={column.className}>
                    {column.render ? column.render(row) : (row[column.key] ?? '—')}
                  </Td>
                ))}
              </Tr>
            ))
          )}
        </TBody>
      </Table>
      <Pagination
        page={current}
        limit={limit}
        total={view.length}
        totalPages={totalPages}
        onPageChange={setPage}
        onLimitChange={next => {
          setLimit(next);
          setPage(1);
        }}
      />
    </div>
  );
}
