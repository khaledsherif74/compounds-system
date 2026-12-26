import { Bell } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { NavLink } from 'react-router-dom';
import { NAV_ITEMS } from '@/constants/navigation';
import { usePermission } from '@/hooks/usePermission';
import { useUnreadActivity } from '@/hooks/useUnreadActivity';
import { cn } from '@/utils/cn';

const ACTIVITY = NAV_ITEMS.find(item => item.key === 'activity');

export function NotificationBell() {
  const { t } = useTranslation();
  const { role } = usePermission();
  const allowed = ACTIVITY.roles.includes(role);
  const unread = useUnreadActivity(allowed);
  if (!allowed) return null;
  return (
    <NavLink
      to={ACTIVITY.path}
      title={t('nav.activity')}
      aria-label={unread ? `${t('nav.activity')} · ${t('notify.unreadDot')}: ${unread}` : t('nav.activity')}
      className={({ isActive }) =>
        cn(
          'relative grid size-10 place-items-center rounded-md transition-colors hover:bg-subtle hover:text-ink',
          isActive ? 'bg-subtle text-ink' : 'text-muted',
        )
      }
    >
      <Bell aria-hidden="true" className="size-5" />
      {unread ? (
        <span
          aria-hidden="true"
          className="absolute end-0.5 top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-red-600 px-1 text-[10px] font-bold leading-none text-white"
        >
          {unread > 9 ? '9+' : unread}
        </span>
      ) : null}
    </NavLink>
  );
}
