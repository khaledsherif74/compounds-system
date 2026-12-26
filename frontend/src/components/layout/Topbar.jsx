import { Building2, History, Menu } from 'lucide-react';
import { useDispatch, useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { Badge, Button } from '@/components/ui';
import { selectCurrentUser, selectIsAdminArea } from '@/store/selectors';
import { REFRESH_EVENT } from '@/hooks/useRefreshEvent';
import { setMobileNavOpen } from '@/store/ui.slice';
import { Breadcrumbs } from './Breadcrumbs';
import { NotificationBell } from './NotificationBell';
import { UserMenu } from './UserMenu';

export function Topbar() {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const user = useSelector(selectCurrentUser);
  const isAdminArea = useSelector(selectIsAdminArea);
  const siteLabel = user?.site?.name ?? null;

  return (
    <header className="sticky top-0 z-30 flex h-16 print:hidden items-center gap-3 border-b border-line bg-surface/90 px-4 backdrop-blur sm:px-6">
      <Button
        variant="ghost"
        size="icon"
        className="lg:hidden"
        aria-label={t('nav.openMenu')}
        onClick={() => dispatch(setMobileNavOpen(true))}
      >
        <Menu aria-hidden="true" className="size-5" />
      </Button>
      {isAdminArea ? null : <Breadcrumbs />}
      {isAdminArea ? (
        <span className="flex items-center gap-2 text-[15px] font-bold text-ink">
          <Building2 aria-hidden="true" className="size-[18px] text-primary" />
          {t('nav.adminScope')}
        </span>
      ) : null}
      {siteLabel ? (
        <Badge tone="brand" className="hidden sm:inline-flex">
          <Building2 aria-hidden="true" className="size-3.5" />
          <span className="sr-only">{t('nav.currentSite')}: </span>
          {siteLabel}
        </Badge>
      ) : null}
      <div className="ms-auto flex items-center gap-1">
        {isAdminArea ? (
          <Button variant="outline" onClick={() => window.dispatchEvent(new Event(REFRESH_EVENT))}>
            <History aria-hidden="true" className="size-4" />
            {t('nav.refresh')}
          </Button>
        ) : null}
        {isAdminArea ? null : <NotificationBell />}
        <UserMenu />
      </div>
    </header>
  );
}
