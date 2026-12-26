import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui';
import { ROLES } from '@/constants/roles';

const ROLE_TONES = {
  [ROLES.ELHELB_OWNER]: 'danger',
  [ROLES.ELHELB_ENGINEER]: 'warning',
  [ROLES.ELHELB_SUPPORT]: 'warning',
  [ROLES.MANAGER]: 'info',
  [ROLES.SUPERVISOR]: 'brand',
  [ROLES.OWNER]: 'neutral',
  [ROLES.TENANT]: 'neutral',
};

export function RoleBadge({ role, label }) {
  const { t } = useTranslation();
  return <Badge tone={ROLE_TONES[role] ?? 'neutral'}>{label ?? t(`roles.${role}`, role ?? '')}</Badge>;
}
