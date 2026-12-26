import { useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { NAV_GROUPS, NAV_ITEMS } from '@/constants/navigation';
import { isResident } from '@/constants/roles';
import { selectCurrentUser, selectIsAdminArea } from '@/store/selectors';
import { useCurrentNav } from './useCurrentNav';
import { usePermission } from './usePermission';

export function useNavEntries() {
  const { t } = useTranslation();
  const { role, canAny } = usePermission();
  const user = useSelector(selectCurrentUser);
  const area = useSelector(selectIsAdminArea) ? 'admin' : 'site';
  const { item: current } = useCurrentNav();

  const items = NAV_ITEMS.filter(
    item =>
      item.inNav &&
      item.areas.includes(area) &&
      canAny(item.permissions) &&
      (!item.roles || item.roles.includes(role)) &&
      (!item.systemAdminOnly || user?.isSystemAdmin) &&
      !(item.feature && user?.menuHidden?.includes(item.feature)),
  ).map(item => ({
    ...item,
    label: t(isResident(role) && item.ownerLabelKey ? item.ownerLabelKey : item.labelKey),
    active: item.key === current?.key,
  }));

  return items.flatMap(item => {
    const tabs = item.group ? items.filter(other => other.group === item.group) : [];
    // A group with one allowed page stays a plain menu item.
    if (tabs.length < 2) return [item];
    if (tabs[0] !== item) return [];
    const group = NAV_GROUPS[item.group];
    return [
      {
        key: item.group,
        path: item.path,
        icon: group.icon,
        label: t(group.labelKey),
        active: tabs.some(tab => tab.active),
        tabs,
      },
    ];
  });
}
