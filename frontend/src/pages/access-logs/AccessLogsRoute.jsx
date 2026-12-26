import { PERMISSIONS } from '@/constants/permissions';
import { usePermission } from '@/hooks/usePermission';
import AccessLogsPage from './AccessLogsPage';
import ActivityLogPage from './ActivityLogPage';

export default function AccessLogsRoute() {
  const { can } = usePermission();
  return can(PERMISSIONS.ACCESS_LOGS_VIEW) ? <ActivityLogPage /> : <AccessLogsPage />;
}
