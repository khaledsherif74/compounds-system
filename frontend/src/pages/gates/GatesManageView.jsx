import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { auditLogsApi } from '@/api/auditLogs.api';
import { gatesApi } from '@/api/gates.api';
import { DateTime } from '@/components/common/DateTime';
import { PageHeader } from '@/components/common/PageHeader';
import { Badge, Button, Card, ConfirmDialog, ErrorState, Input, Spinner } from '@/components/ui';
import { PERMISSIONS } from '@/constants/permissions';
import { usePermission } from '@/hooks/usePermission';
import { getErrorMessage } from '@/utils/apiError';

const REASON_MIN = 5;
const REASON_MAX = 255;
const NONE = '—';
const ALL = { page: 1, limit: 100 };

export function GatesManageView() {
  const { t } = useTranslation();
  const { can } = usePermission();
  const canToggle = can(PERMISSIONS.GATES_TOGGLE);
  const canAudit = can(PERMISSIONS.AUDIT_LOGS_VIEW);
  const [state, setState] = useState({ loading: true, gates: [], error: null });
  const [changes, setChanges] = useState([]);
  const [target, setTarget] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const result = await gatesApi.list(ALL);
      setState({ loading: false, gates: result.gates, error: null });
    } catch (error) {
      setState(s => ({ ...s, loading: false, error: getErrorMessage(error) }));
    }
    if (canAudit) {
      Promise.all(
        ['GATE_TOGGLED', 'CAMERA_TOGGLED'].map(action =>
          auditLogsApi.list({ action, page: 1, limit: 5 }).then(r => r.logs),
        ),
      )
        .then(lists =>
          setChanges(
            lists
              .flat()
              .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
              .slice(0, 5),
          ),
        )
        .catch(() => setChanges([]));
    }
  }, [canAudit]);
  useEffect(() => {
    load();
  }, [load]);

  const open = (kind, item, on) => {
    setReason('');
    setTarget({ kind, item, on });
  };
  const confirm = async () => {
    setBusy(true);
    try {
      if (target.kind === 'gate') await gatesApi.toggle(target.item.id, !target.on, reason.trim());
      else await gatesApi.toggleCamera(target.item.id, !target.on, reason.trim());
      toast.success(
        t(target.on ? 'gatesView.messages.off' : 'gatesView.messages.on', { name: nameOf(target) }),
      );
      setTarget(null);
      load();
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };
  const nameOf = x => (x?.kind === 'gate' ? x.item.gateName : (x?.item.name ?? ''));

  const gates = state.gates;
  const cards = [
    ['gates', gates.length],
    ['working', gates.filter(g => g.isActive).length],
    ['off', gates.filter(g => !g.isActive).length],
  ];
  const direction = g => g.direction.map(d => t(`gates.directions.${d}`)).join(' · ');
  const changeText = row => {
    const name = row.details?.gateName ?? row.details?.cameraName ?? '';
    const on = row.action === 'GATE_TOGGLED' ? row.details?.isActive : row.details?.isEnabled;
    return t(on ? 'gatesView.turnedOn' : 'gatesView.turnedOff', { name });
  };

  if (state.loading) return <Spinner />;

  return (
    <>
      <PageHeader title={t('gates.title')} description={t('gatesView.subtitle')} />
      <div className="space-y-5">
        <p className="rounded-md bg-subtle p-3 text-sm text-muted">{t('gatesView.note')}</p>
        <div className="grid gap-4 sm:grid-cols-3">
          {cards.map(([key, value]) => (
            <Card key={key} className="p-4">
              <p className="text-sm font-semibold text-muted">{t(`gatesView.cards.${key}`)}</p>
              <p className="mt-1 text-3xl font-extrabold text-ink">{value}</p>
            </Card>
          ))}
        </div>

        {state.error ? <ErrorState message={state.error} onRetry={load} /> : null}

        <div className="grid gap-4 lg:grid-cols-2">
          {gates.map(g => (
            <Card key={g.id} className="space-y-3 p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-bold text-ink">
                    {g.gateName} · {g.gateCode}
                  </h2>
                  <p className="text-sm text-muted">
                    {t('gatesView.direction')}: {direction(g)}
                  </p>
                </div>
                <Badge tone={g.isActive ? 'success' : 'danger'}>
                  {t(g.isActive ? 'gatesView.on' : 'gatesView.gateOff')}
                </Badge>
              </div>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                <dt className="text-muted">{t('gatesView.camera')}</dt>
                <dd className="text-ink">
                  {g.cameras?.length
                    ? g.cameras.map(c => (
                        <span key={c.id} className="me-2">
                          {c.name}
                          {c.isEnabled ? '' : ` (${t('gatesView.cameraOff')})`}
                        </span>
                      ))
                    : NONE}
                </dd>
                <dt className="text-muted">{t('gatesView.machine')}</dt>
                <dd className="text-ink">{g.machineName ?? NONE}</dd>
                <dt className="text-muted">{t('gatesView.barrier')}</dt>
                <dd className="text-ink">{g.hasBarrier ? t('gatesView.barrierSet') : NONE}</dd>
              </dl>
              {canToggle ? (
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    className={g.isActive ? 'text-danger' : undefined}
                    onClick={() => open('gate', g, g.isActive)}
                  >
                    {t(g.isActive ? 'gatesView.gateOffBtn' : 'gatesView.gateOnBtn', {
                      name: g.gateName,
                    })}
                  </Button>
                  {(g.cameras ?? []).map(c => (
                    <Button
                      key={c.id}
                      size="sm"
                      variant="outline"
                      className={c.isEnabled ? 'text-danger' : undefined}
                      onClick={() => open('camera', c, c.isEnabled)}
                    >
                      {t(c.isEnabled ? 'gatesView.cameraOffBtn' : 'gatesView.cameraOnBtn', {
                        name: c.name,
                      })}
                    </Button>
                  ))}
                </div>
              ) : null}
              {g.offInfo ? (
                <p className="text-sm text-danger">
                  {t('gatesView.offInfo', {
                    reason: g.offInfo.reason ?? NONE,
                    by: g.offInfo.by ?? NONE,
                  })}
                </p>
              ) : null}
              {(g.cameras ?? [])
                .filter(c => !c.isEnabled && c.offReason)
                .map(c => (
                  <p key={c.id} className="text-sm text-danger">
                    {c.name}: {c.offReason}
                  </p>
                ))}
              <Button size="sm" variant="ghost" disabled title={t('gatesView.rulesLater')}>
                {t('gatesView.rules')}
              </Button>
            </Card>
          ))}
        </div>

        {canAudit ? (
          <Card className="p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-bold text-ink">{t('gatesView.recent')}</h2>
              <Link to="/audit-logs" className="text-sm font-semibold text-primary-ink underline">
                {t('gatesView.fullAudit')}
              </Link>
            </div>
            {changes.length ? (
              <ul className="divide-y divide-line text-sm">
                {changes.map(row => (
                  <li key={row.id} className="py-2">
                    <p className="font-semibold text-ink">{changeText(row)}</p>
                    <p className="text-muted">
                      {[
                        row.user ? `${row.user.firstName} ${row.user.lastName}` : null,
                        row.role ? t(`roles.${row.role}`, { defaultValue: row.role }) : null,
                        row.reason ? t('gatesView.reason', { reason: row.reason }) : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}{' '}
                      · <DateTime value={row.createdAt} />
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">{t('gatesView.noChanges')}</p>
            )}
          </Card>
        ) : null}
      </div>

      <ConfirmDialog
        open={Boolean(target)}
        onOpenChange={next => (next ? undefined : setTarget(null))}
        tone={target?.on ? 'danger' : 'primary'}
        title={t(target?.on ? 'gates.toggle.offTitle' : 'gates.toggle.onTitle', {
          name: nameOf(target),
        })}
        description={t('gates.toggle.body')}
        confirmLabel={t(target?.on ? 'gates.toggle.off' : 'gates.toggle.on')}
        loading={busy}
        confirmDisabled={reason.trim().length < REASON_MIN}
        onConfirm={confirm}
      >
        <Input
          label={t('gates.toggle.reason')}
          hint={t('gates.toggle.reasonHint', { min: REASON_MIN, max: REASON_MAX })}
          required
          minLength={REASON_MIN}
          maxLength={REASON_MAX}
          value={reason}
          onChange={event => setReason(event.target.value)}
        />
      </ConfirmDialog>
    </>
  );
}
