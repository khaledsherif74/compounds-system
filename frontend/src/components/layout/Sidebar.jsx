import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { useDispatch, useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { BrandLogo } from '@/components/common/BrandLogo';
import { Button } from '@/components/ui';
import { selectCurrentSite, selectIsAdminArea, selectSidebarCollapsed } from '@/store/selectors';
import { toggleSidebar } from '@/store/ui.slice';
import { cn } from '@/utils/cn';
import { NavList } from './NavList';

export function Sidebar() {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const collapsed = useSelector(selectSidebarCollapsed);
  const isAdminArea = useSelector(selectIsAdminArea);
  const site = useSelector(selectCurrentSite);
  const Icon = collapsed ? PanelLeftOpen : PanelLeftClose;

  return (
    <aside
      className={cn(
        'sticky top-0 hidden h-screen shrink-0 flex-col text-white transition-[width] duration-200 lg:flex print:hidden',
        isAdminArea ? 'bg-[#16212B]' : 'bg-[#0F3D2C]',
        collapsed ? 'w-[4.5rem]' : 'w-64',
      )}
    >
      <div
        className={cn(
          'flex h-16 items-center border-b border-white/10',
          collapsed ? 'justify-center' : 'px-4',
        )}
      >
        <BrandLogo collapsed={collapsed} inverted label={site?.name} />
      </div>
      <div className="flex-1 overflow-y-auto p-3">
        <NavList collapsed={collapsed} dark />
      </div>
      <div className="border-t border-white/10 p-3">
        <Button
          variant="ghost"
          size={collapsed ? 'icon' : 'md'}
          className={cn(
            'text-white/75 hover:bg-white/10 hover:text-white',
            collapsed ? 'mx-auto flex' : 'w-full justify-start',
          )}
          aria-label={collapsed ? t('nav.expand') : t('nav.collapse')}
          aria-expanded={!collapsed}
          onClick={() => dispatch(toggleSidebar())}
        >
          <Icon aria-hidden="true" className="size-[18px] rtl:rotate-180" />
          {collapsed ? null : t('nav.collapse')}
        </Button>
      </div>
    </aside>
  );
}
