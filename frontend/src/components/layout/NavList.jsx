import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Tooltip } from '@/components/ui';
import { useNavEntries } from '@/hooks/useNavEntries';
import { cn } from '@/utils/cn';

const linkClass = (dark, collapsed, active) =>
  cn(
    'flex h-10 items-center gap-3 rounded-md px-3 text-sm font-medium transition-colors',
    collapsed && 'justify-center px-0',
    dark
      ? active
        ? 'bg-white/15 font-semibold text-white'
        : 'text-white/75 hover:bg-white/10 hover:text-white'
      : active
        ? 'bg-primary-soft text-primary-ink'
        : 'text-muted hover:bg-subtle hover:text-ink',
  );

function Item({ item, label, collapsed, dark, onNavigate, tooltipSide, active }) {
  const { t } = useTranslation();
  const icon = <item.icon aria-hidden="true" className="size-[18px] shrink-0" />;
  if (!item.path) {
    return (
      <Tooltip content={t('nav.notReady', { name: label })} side={tooltipSide}>
        <span
          aria-disabled="true"
          className={cn(
            linkClass(dark, collapsed, false),
            'cursor-not-allowed opacity-50 hover:bg-transparent',
          )}
        >
          {icon}
          {collapsed ? (
            <span className="sr-only">{label}</span>
          ) : (
            <span className="truncate">{label}</span>
          )}
        </span>
      </Tooltip>
    );
  }
  return (
    <Tooltip content={collapsed ? label : null} side={tooltipSide}>
      <span className="block">
        <Link
          to={item.path}
          aria-current={active ? 'page' : undefined}
          onClick={onNavigate}
          aria-label={collapsed ? label : undefined}
          className={linkClass(dark, collapsed, active)}
        >
          <span className="relative">
            {icon}
          </span>
          {collapsed ? null : <span className="truncate">{label}</span>}
        </Link>
      </span>
    </Tooltip>
  );
}

export function NavList({ collapsed = false, dark = false, onNavigate }) {
  const { t, i18n } = useTranslation();
  const entries = useNavEntries();
  const tooltipSide = i18n.dir() === 'rtl' ? 'left' : 'right';
  const props = { collapsed, dark, onNavigate, tooltipSide };

  return (
    <nav aria-label={t('nav.primary')}>
      <ul className={collapsed ? 'space-y-3' : 'space-y-1'}>
        {entries.map(entry => (
          <li key={entry.key}>
            <Item
              item={entry}
              label={entry.label}
              active={entry.active}
              {...props}
            />
          </li>
        ))}
      </ul>
    </nav>
  );
}
