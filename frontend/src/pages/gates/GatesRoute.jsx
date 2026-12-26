import { PERMISSIONS } from '@/constants/permissions';
import { usePermission } from '@/hooks/usePermission';
import GateDeskPage from '@/pages/gate-desk/GateDeskPage';
import GatesPage from './GatesPage';

// Gate desk (live work) on top, gate list / setup below, on one page.
export default function GatesRoute() {
  const { can } = usePermission();
  const desk = can(PERMISSIONS.GATE_DESK_VIEW);
  const gates = can(PERMISSIONS.GATES_VIEW) || can(PERMISSIONS.GATES_MANAGE);
  return (
    <>
      {desk ? <GateDeskPage /> : null}
      {gates ? (
        <div className={desk ? 'mt-8 border-t border-line pt-6' : undefined}>
          <GatesPage />
        </div>
      ) : null}
    </>
  );
}
