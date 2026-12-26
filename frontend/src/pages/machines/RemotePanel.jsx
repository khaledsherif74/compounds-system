import { useCallback, useEffect, useState } from 'react';
import { Download, Power, RotateCcw, SquareTerminal, Upload } from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { machinesApi } from '@/api/machines.api';
import { CopyButton } from '@/components/common/CopyButton';
import { DateTime } from '@/components/common/DateTime';
import { Badge, Button, Card, ConfirmDialog, Input, Switch } from '@/components/ui';
import { usePolling } from '@/hooks/usePolling';
import { getErrorMessage } from '@/utils/apiError';

const TONE = { QUEUED: 'warning', SENT: 'info', DONE: 'success', FAILED: 'danger' };
const BUTTONS = [
  ['RESTART_SERVICE', RotateCcw],
  ['REBOOT', Power],
  ['GET_LOGS', Download],
  ['UPDATE', Upload],
];

export function RemotePanel({ machine, canControl }) {
  const { t } = useTranslation();
  const [commands, setCommands] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [ask, setAsk] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [ssh, setSsh] = useState(null);

  const load = useCallback(async () => {
    if (!machine) return;
    try {
      const [c, s] = await Promise.all([
        machinesApi.commands(machine.id),
        machinesApi.sessions(machine.id),
      ]);
      setCommands(c);
      setSessions(s);
    } catch {
      // the list stays as it was; the next poll tries again
    }
  }, [machine]);
  useEffect(() => {
    setSsh(null);
    load();
  }, [load]);
  const waiting = commands.some(c => c.status === 'QUEUED' || c.status === 'SENT');
  usePolling(load, { enabled: Boolean(machine) && waiting, interval: 5000 });

  const confirm = async () => {
    setBusy(true);
    try {
      if (ask.connect) {
        setSsh(await machinesApi.openSession(machine.id, reason.trim()));
      } else {
        await machinesApi.queueCommand(machine.id, {
          kind: ask.kind,
          reason: reason.trim() || null,
        });
        toast.success(t('machines.remote.queued'));
      }
      setAsk(null);
      setReason('');
      load();
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };
  const cancel = async c => {
    try {
      await machinesApi.cancelCommand(machine.id, c.id);
      load();
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  };

  if (!machine) {
    return (
      <Card className="p-5">
        <h2 className="mb-1 text-lg font-bold text-ink">{t('machines.session.title')}</h2>
        <p className="text-sm text-muted">{t('machines.remote.pick')}</p>
      </Card>
    );
  }

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card className="p-5">
        <h2 className="mb-1 text-lg font-bold text-ink">
          {t('machines.session.title')} · {machine.name}
        </h2>
        <p className="mb-3 text-sm text-muted">
          {machine.remoteAddress ? (
            <bdi dir="ltr">{machine.remoteAddress}</bdi>
          ) : (
            t('machines.remote.noAddress')
          )}
        </p>
        {ssh ? (
          <div className="mb-3 flex items-center gap-2">
            <code
              className="min-w-0 flex-1 break-all rounded-md bg-[#0B1117] p-3 font-mono text-xs text-white"
              dir="ltr"
            >
              $ {ssh.command}
            </code>
            <CopyButton value={ssh.command} label={t('machines.remote.copy')} />
          </div>
        ) : null}
        {canControl ? (
          <div className="mb-4 flex flex-wrap gap-2">
            <Button disabled={!machine.remoteAddress} onClick={() => setAsk({ connect: true })}>
              <SquareTerminal aria-hidden="true" className="size-4" />
              {t('machines.remote.connect')}
            </Button>
            {BUTTONS.map(([kind, Icon]) => (
              <Button
                key={kind}
                variant="outline"
                disabled={!machine.isActive}
                onClick={() => setAsk({ kind })}
              >
                <Icon aria-hidden="true" className="size-4" />
                {t(`machines.remote.kinds.${kind}`)}
              </Button>
            ))}
          </div>
        ) : null}
        <h3 className="mb-2 text-sm font-semibold text-ink">{t('machines.remote.history')}</h3>
        {commands.length ? (
          <ul className="divide-y divide-line text-sm">
            {commands.map(c => (
              <li key={c.id} className="py-2">
                <span className="flex flex-wrap items-center gap-2">
                  <b>{t(`machines.remote.kinds.${c.kind}`)}</b>
                  <Badge tone={TONE[c.status]}>{t(`machines.remote.status.${c.status}`)}</Badge>
                  <span className="text-xs text-muted">
                    <DateTime value={c.createdAt} />
                  </span>
                  {canControl && c.status === 'QUEUED' ? (
                    <Button size="sm" variant="ghost" onClick={() => cancel(c)}>
                      {t('machines.remote.cancel')}
                    </Button>
                  ) : null}
                </span>
                {c.reason ? <span className="block text-xs text-muted">{c.reason}</span> : null}
                {c.output ? (
                  <pre
                    className="mt-1 max-h-48 overflow-auto rounded bg-subtle p-2 text-xs"
                    dir="ltr"
                  >
                    {c.output}
                  </pre>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">{t('machines.remote.none')}</p>
        )}
      </Card>
      <div className="space-y-5">
        <Card className="p-5">
          <h2 className="mb-2 text-lg font-bold text-ink">{t('machines.remote.sessions')}</h2>
          {sessions.length ? (
            <ul className="divide-y divide-line text-sm">
              {sessions.map(s => (
                <li key={s.id} className="py-2">
                  <b>{s.by ?? '—'}</b> · <DateTime value={s.at} />
                  {s.reason ? <span className="block text-xs text-muted">{s.reason}</span> : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">{t('machines.connected.none')}</p>
          )}
        </Card>
        <Card className="p-5">
          <h2 className="mb-1 text-lg font-bold text-ink">{t('machines.rules.title')}</h2>
          <p className="mb-2 text-sm text-muted">{t('machines.remote.rulesHint')}</p>
          <ul className="divide-y divide-line">
            {[
              ['onlyElhelb', true],
              ['record', true],
              ['notifyManager', true],
              ['autoClose', false],
            ].map(([key, on]) => (
              <li
                key={key}
                className="flex items-center justify-between gap-3 py-2.5 text-sm font-semibold text-ink"
              >
                {t(`machines.rules.${key}`)}
                <Switch checked={on} disabled aria-label={t(`machines.rules.${key}`)} />
              </li>
            ))}
          </ul>
        </Card>
      </div>
      <ConfirmDialog
        open={ask !== null}
        onOpenChange={next => (next ? undefined : setAsk(null))}
        title={
          ask?.connect
            ? t('machines.remote.connectTitle', { name: machine.name })
            : t(`machines.remote.kinds.${ask?.kind ?? 'REBOOT'}`)
        }
        description={
          ask?.connect ? t('machines.remote.connectBody') : t('machines.remote.queueBody')
        }
        confirmLabel={ask?.connect ? t('machines.remote.connect') : t('machines.remote.send')}
        tone={ask?.kind === 'REBOOT' ? 'danger' : 'primary'}
        loading={busy}
        confirmDisabled={
          ask?.connect
            ? reason.trim().length < 3
            : reason.trim().length > 0 && reason.trim().length < 3
        }
        onConfirm={confirm}
      >
        <Input
          label={t('machines.remote.reason')}
          required={Boolean(ask?.connect)}
          maxLength={255}
          value={reason}
          onChange={event => setReason(event.target.value)}
        />
      </ConfirmDialog>
    </div>
  );
}
