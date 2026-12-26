import { cn } from '@/utils/cn';

// One row on every screen size: cards shrink instead of wrapping.
export function StatRow({ className, children }) {
  return (
    <div className={cn('grid auto-cols-fr grid-flow-col gap-2 sm:gap-3 lg:gap-4', className)}>
      {children}
    </div>
  );
}

export function StatCard({
  label,
  value,
  sub,
  icon: Icon,
  tone = 'bg-primary-soft text-primary',
  valueClassName,
  onClick,
  active = false,
  title,
}) {
  const Tag = onClick ? 'button' : 'section';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      aria-pressed={onClick ? active : undefined}
      title={title}
      className={cn(
        'flex min-w-0 items-start justify-between gap-2 rounded-lg border border-line bg-surface p-2 text-start shadow-sm sm:p-3 lg:p-4',
        onClick && 'transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
        active && 'border-primary ring-1 ring-primary',
      )}
    >
      <div className="min-w-0">
        <p className="truncate text-[11px] font-semibold text-muted sm:text-sm">{label}</p>
        <p
          className={cn(
            'mt-0.5 truncate text-lg font-extrabold text-ink sm:mt-1 sm:text-2xl lg:text-3xl',
            valueClassName,
          )}
        >
          {value ?? '—'}
        </p>
        {sub ? <p className="hidden truncate text-xs text-muted sm:block">{sub}</p> : null}
      </div>
      {Icon ? (
        <span
          className={cn(
            'hidden size-9 shrink-0 items-center justify-center rounded-lg md:flex lg:size-11',
            tone,
          )}
        >
          <Icon aria-hidden="true" className="size-5" />
        </span>
      ) : null}
    </Tag>
  );
}
