import { useEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useNavEntries } from '@/hooks/useNavEntries';
import { cn } from '@/utils/cn';

export function SectionTabs() {
  const { pathname } = useLocation();
  const section = useNavEntries().find(entry => entry.tabs?.some(tab => tab.path === pathname));
  const activeRef = useRef(null);

  // On a phone the row scrolls sideways, so the open tab could start out of sight.
  useEffect(() => {
    activeRef.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [pathname]);

  if (!section) return null;

  return (
    <nav
      aria-label={section.label}
      className="mb-4 flex gap-1 overflow-x-auto border-b border-line sm:flex-wrap print:hidden"
    >
      {section.tabs.map(tab => (
        <Link
          key={tab.key}
          ref={tab.active ? activeRef : undefined}
          to={tab.path}
          aria-current={tab.active ? 'page' : undefined}
          className={cn(
            'shrink-0 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-semibold',
            tab.active ? 'border-primary text-ink' : 'border-transparent text-muted hover:text-ink',
          )}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
