import { isResident } from '@/constants/roles';
import { usePermission } from '@/hooks/usePermission';
import VehiclesPage from '@/pages/vehicles/VehiclesPage';
import CarsPage from './CarsPage';

export default function CarsRoute() {
  const { role } = usePermission();
  return isResident(role) ? <VehiclesPage /> : <CarsPage />;
}
