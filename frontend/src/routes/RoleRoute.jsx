import { Navigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { ROUTES } from '@/constants/routes';
import { usePermission } from '@/hooks/usePermission';
import ForbiddenPage from '@/pages/errors/ForbiddenPage';
import { selectIsAdminArea } from '@/store/selectors';

export default function RoleRoute({ permission, area, children }) {
  const { canAny } = usePermission();
  const isAdminArea = useSelector(selectIsAdminArea);
  if (area === 'site' && isAdminArea) return <Navigate to={ROUTES.SITES} replace />;
  if (area === 'admin' && !isAdminArea) return <Navigate to={ROUTES.DASHBOARD} replace />;
  const required = Array.isArray(permission) ? permission : [permission];
  return canAny(required) ? children : <ForbiddenPage />;
}
