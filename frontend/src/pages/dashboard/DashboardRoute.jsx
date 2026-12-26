import { PERMISSIONS } from '@/constants/permissions';
import { isResident } from '@/constants/roles';
import { useAuth } from '@/hooks/useAuth';
import { usePermission } from '@/hooks/usePermission';
import CompoundDashboard from './CompoundDashboard';
import DashboardPage from './DashboardPage';
import AppIdPage from '@/pages/app-id/AppIdPage';

export default function DashboardRoute() {
  const { role } = useAuth();
  const { can } = usePermission();
  if (role === 'HOUSEHOLD') return <AppIdPage />;
  return can(PERMISSIONS.ACCESS_LOGS_VIEW) && !isResident(role) ? (
    <CompoundDashboard />
  ) : (
    <DashboardPage />
  );
}
