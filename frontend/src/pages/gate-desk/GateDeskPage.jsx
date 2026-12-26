import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, DoorOpen, Search, ShieldBan, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { gateDeskApi } from '@/api/gateDesk.api';
import { gatesApi } from '@/api/gates.api';
import { PlateBadge } from '@/components/common/PlateBadge';
import { PageHeader } from '@/components/common/PageHeader';
import { Badge, Button, Card, ConfirmDialog, Input, Select, Switch } from '@/components/ui';
import { PERMISSIONS } from '@/constants/permissions';
import { usePermission } from '@/hooks/usePermission';
import { usePolling } from '@/hooks/usePolling';
import { PlateInputs } from '@/pages/cars/CarFields';
import { whoOf } from '@/pages/access-logs/ActivityLogPage';
import { getErrorMessage } from '@/utils/apiError';
import { EmergencyCard } from './EmergencyCard';

const WAIT_SECONDS = 120;
const time = (v, i18n) =>
  v ? new Date(v).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' }) : '—';

export const secondsLeft = (createdAt, now = Date.now()) =>
  Math.max(0, WAIT_SECONDS - Math.floor((now - new Date(createdAt).getTime()) / 1000));

const beep = ctx => {
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.frequency.value = 880;
  gain.gain.value = 0.15;
  osc.connect(gain).connect(ctx.destination);
  osc.start();
  osc.stop(ctx.currentTime + 0.35);
};

function Plate({ log }) {
  return log.plateLetters ? (
    <PlateBadge size="sm" plateLetters={log.plateLetters} plateNumbers={log.plateNumbers} />
  ) : (
    <span dir="auto" className="font-semibold">
      {log.plateNumber}
    </span>
  );
}

function Waiting({ canOpen }) {
  const { t, i18n } = useTranslation();
  const [cars, setCars] = useState([]);
  const [busy, setBusy] = useState(null);
  const [sound, setSound] = useState(false);
  const [, tick] = useState(0);
  const audio = useRef(null);
  const seen = useRef(new Set());

  const load = useCallback(async () => {
    try {
      const list = await gateDeskApi.waiting();
      const fresh = list.filter(c => !seen.current.has(c.id));
      fresh.forEach(c => seen.current.add(c.id));
      if (fresh.length && sound) beep(audio.current);
      setCars(list);
    } catch {
      // the list keeps its last value; the next poll tries again
    }
  }, [sound]);
  useEffect(() => {
    load();
  }, [load]);
  usePolling(load, { interval: 3000 });
  usePolling(() => tick(n => n + 1), { interval: 1000 });

  const toggleSound = on => {
    if (on && !audio.current)
      audio.current = new (window.AudioContext || window.webkitAudioContext)();
    setSound(on);
  };
  const decide = async (car, approve) => {
    setBusy(car.id);
    try {
      const r = await gateDeskApi.decide(car.id, { approve });
      if (approve && !r.gateOpened)
        toast.error(t('gateDesk.notOpened', { error: r.gateError ?? '' }));
      else toast.success(t(approve ? 'gateDesk.approved' : 'gateDesk.denied'));
      load();
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
    setBusy(null);
  };
  const live = cars.filter(c => secondsLeft(c.timestamp) > 0);

  return (
    <Card className="p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-ink">
          {t('gateDesk.waiting')} {live.length ? <Badge tone="warning">{live.length}</Badge> : null}
        </h2>
        <Switch label={t('gateDesk.sound')} checked={sound} onCheckedChange={toggleSound} />
      </div>
      <div aria-live="polite">
        {live.length === 0 ? (
          <p className="text-sm text-muted">{t('gateDesk.noneWaiting')}</p>
        ) : (
          <ul className="space-y-3">
            {live.map(car => {
              const who = whoOf(car, t);
              return (
                <li key={car.id} className="rounded-lg border-2 border-warning p-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-3">
                      <Plate log={car} />
                      <div>
                        <p className="font-semibold text-ink">{who.name}</p>
                        <p className="text-xs text-muted">
                          {who.sub} · {car.gateName ?? car.gate} · {time(car.timestamp, i18n)}
                        </p>
                        <p className="text-xs text-muted">{car.reason}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {car.needsApproval === 'SUPERVISOR' ? (
                        <Badge tone="info">{t('gateDesk.supervisorOnly')}</Badge>
                      ) : null}
                      <span className="text-sm tabular-nums text-muted">
                        {t('gateDesk.left', { s: secondsLeft(car.timestamp) })}
                      </span>
                      {canOpen ? (
                        <>
                          <Button
                            size="sm"
                            loading={busy === car.id}
                            onClick={() => decide(car, true)}
                          >
                            <Check aria-hidden="true" className="size-4" />
                            {t('gateDesk.approve')}
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="text-danger"
                            disabled={busy === car.id}
                            onClick={() => decide(car, false)}
                          >
                            <X aria-hidden="true" className="size-4" />
                            {t('gateDesk.deny')}
                          </Button>
                        </>
                      ) : null}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Card>
  );
}

function OpenByHand() {
  const { t } = useTranslation();
  const [gates, setGates] = useState([]);
  const [form, setForm] = useState({ gateId: '', direction: 'IN', plate: '', reason: '' });
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    gatesApi
      .list({ page: 1, limit: 100 })
      .then(r => {
        const on = r.gates.filter(g => g.isActive !== false);
        setGates(on);
        setForm(f => ({ ...f, gateId: f.gateId || on[0]?.id || '' }));
      })
      .catch(() => setGates([]));
  }, []);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const ready = form.gateId && form.reason.trim().length >= 3;
  return (
    <Card className="p-5">
      <h2 className="mb-3 text-lg font-bold text-ink">{t('gateDesk.openTitle')}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <Select
          label={t('gateDesk.gate')}
          value={form.gateId}
          onChange={e => set('gateId', e.target.value)}
          options={gates.map(g => ({ value: g.id, label: `${g.gateName} · ${g.gateCode}` }))}
        />
        <Select
          label={t('gateDesk.direction')}
          value={form.direction}
          onChange={e => set('direction', e.target.value)}
          options={['IN', 'OUT'].map(value => ({
            value,
            label: t(`gateDesk.directions.${value}`),
          }))}
        />
        <Input
          label={t('gateDesk.plate')}
          hint={t('gateDesk.optional')}
          value={form.plate}
          onChange={e => set('plate', e.target.value)}
        />
        <Input
          label={t('gateDesk.reason')}
          hint={t('gateDesk.reasonHint')}
          required
          value={form.reason}
          onChange={e => set('reason', e.target.value)}
        />
      </div>
      <Button className="mt-3" disabled={!ready} onClick={() => setConfirm(true)}>
        <DoorOpen aria-hidden="true" className="size-4" />
        {t('gateDesk.open')}
      </Button>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={t('gateDesk.openConfirm')}
        description={form.reason}
        confirmLabel={t('gateDesk.open')}
        onConfirm={async () => {
          try {
            const r = await gateDeskApi.open(form);
            if (r.gateOpened) toast.success(t('gateDesk.opened'));
            else toast.error(t('gateDesk.notOpened', { error: r.gateError ?? '' }));
            setForm(f => ({ ...f, plate: '', reason: '' }));
          } catch (error) {
            toast.error(getErrorMessage(error));
          }
          setConfirm(false);
        }}
      />
    </Card>
  );
}

function AppIdCheck() {
  const { t } = useTranslation();
  const [code, setCode] = useState('');
  const [result, setResult] = useState(null);
  const check = async e => {
    e.preventDefault();
    try {
      setResult(await gateDeskApi.appId(code.trim()));
      setCode('');
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  };
  return (
    <Card className="p-5">
      <h2 className="mb-3 text-lg font-bold text-ink">{t('gateDesk.appIdTitle')}</h2>
      <form onSubmit={check} className="flex items-start gap-2">
        <Input
          label={t('gateDesk.appIdLabel')}
          hint={t('gateDesk.appIdHint')}
          value={code}
          onChange={e => setCode(e.target.value)}
          dir="ltr"
          autoComplete="off"
          className="flex-1"
        />
        <Button type="submit" className="mt-[1.625rem]" disabled={!code.trim()}>
          {t('gateDesk.appIdCheck')}
        </Button>
      </form>
      {result ? (
        <p
          aria-live="polite"
          className={`mt-4 rounded-md p-3 text-sm font-semibold ${result.ok ? 'bg-success-soft text-success-fg' : 'bg-danger-soft text-danger-fg'}`}
        >
          {result.ok
            ? t('gateDesk.appIdOk', {
                name: result.name,
                unit: result.unit,
                role: t(`roles.${result.role}`),
              })
            : [result.name, result.unit, result.reason].filter(Boolean).join(' · ')}
        </p>
      ) : null}
    </Card>
  );
}

function PlateSearch() {
  const { t, i18n } = useTranslation();
  const [q, setQ] = useState('');
  const [result, setResult] = useState(null);
  const search = async e => {
    e.preventDefault();
    try {
      setResult(await gateDeskApi.search(q.trim()));
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  };
  return (
    <Card className="p-5">
      <h2 className="mb-3 text-lg font-bold text-ink">{t('gateDesk.searchTitle')}</h2>
      <form onSubmit={search} className="flex items-start gap-2">
        <Input
          label={t('gateDesk.searchLabel')}
          hint={t('gateDesk.searchHint')}
          value={q}
          onChange={e => setQ(e.target.value)}
          className="flex-1"
        />
        <Button type="submit" className="mt-[1.625rem]" disabled={!q.trim()}>
          <Search aria-hidden="true" className="size-4" />
          {t('gateDesk.search')}
        </Button>
      </form>
      {result ? (
        <div className="mt-4 space-y-3 text-sm" aria-live="polite">
          {result.banned.map(b => (
            <p key={b.id} className="rounded-md bg-danger-soft p-2 font-semibold text-danger-fg">
              {t('gateDesk.isBanned', {
                plate: `${b.plateLetters} ${b.plateNumbers}`,
                reason: b.reason,
              })}
            </p>
          ))}
          {result.cars.length === 0 ? <p className="text-muted">{t('gateDesk.noCar')}</p> : null}
          {result.cars.map(c => (
            <div
              key={c.id}
              className="flex flex-wrap items-center gap-3 rounded-md border border-line p-2"
            >
              <PlateBadge size="sm" plateLetters={c.plateLetters} plateNumbers={c.plateNumbers} />
              <span className="font-semibold text-ink">{c.owner ?? '—'}</span>
              <span className="text-muted">
                {[c.unitCode, c.brand, c.color].filter(Boolean).join(' · ')}
              </span>
              <Badge
                tone={c.isBlocked ? 'danger' : c.status === 'APPROVED' ? 'success' : 'warning'}
              >
                {c.isBlocked
                  ? t('gateDesk.blocked')
                  : t(`cars.status.${c.status}`, { defaultValue: c.status })}
              </Badge>
            </div>
          ))}
          {result.events.length ? (
            <div>
              <p className="mb-1 font-semibold text-ink">{t('gateDesk.lastSeen')}</p>
              <ul className="space-y-1">
                {result.events.map(l => (
                  <li key={l.id} className="text-muted">
                    {time(l.timestamp, i18n)} · {l.gateName ?? l.gate} ·{' '}
                    {t(l.action === 'DENIED' ? 'gateDesk.wasDenied' : 'gateDesk.wasAllowed')}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}
    </Card>
  );
}

function BannedPlates({ canBan }) {
  const { t, i18n } = useTranslation();
  const [rows, setRows] = useState([]);
  const [plate, setPlate] = useState({ plateLetters: '', plateNumbers: '' });
  const [reason, setReason] = useState('');
  const [removing, setRemoving] = useState(null);
  const load = useCallback(
    () =>
      gateDeskApi
        .banned()
        .then(setRows)
        .catch(() => setRows([])),
    [],
  );
  useEffect(() => {
    load();
  }, [load]);
  const add = async e => {
    e.preventDefault();
    try {
      await gateDeskApi.ban({ ...plate, reason: reason.trim() });
      toast.success(t('gateDesk.bannedDone'));
      setPlate({ plateLetters: '', plateNumbers: '' });
      setReason('');
      load();
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  };
  return (
    <Card className="p-5">
      <h2 className="mb-1 text-lg font-bold text-ink">{t('gateDesk.bannedTitle')}</h2>
      <p className="mb-3 text-sm text-muted">{t('gateDesk.bannedHint')}</p>
      {canBan ? (
        <form onSubmit={add} className="mb-4 space-y-3">
          <PlateInputs anyLetter value={plate} onChange={setPlate} />
          <Input
            label={t('gateDesk.reason')}
            required
            value={reason}
            onChange={e => setReason(e.target.value)}
          />
          <Button
            type="submit"
            disabled={
              !plate.plateLetters.trim() || !plate.plateNumbers.trim() || reason.trim().length < 3
            }
          >
            <ShieldBan aria-hidden="true" className="size-4" />
            {t('gateDesk.ban')}
          </Button>
        </form>
      ) : null}
      {rows.length === 0 ? (
        <p className="text-sm text-muted">{t('gateDesk.noBanned')}</p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-line text-xs text-muted">
              <th className="py-2 text-start font-semibold">{t('gateDesk.plate')}</th>
              <th className="py-2 text-start font-semibold">{t('gateDesk.reason')}</th>
              <th className="py-2 text-start font-semibold">{t('gateDesk.since')}</th>
              <th className="py-2" />
            </tr>
          </thead>
          <tbody>
            {rows.map(b => (
              <tr key={b.id} className="border-b border-line">
                <td className="py-2">
                  <PlateBadge
                    size="sm"
                    plateLetters={b.plateLetters}
                    plateNumbers={b.plateNumbers}
                  />
                </td>
                <td className="py-2">{b.reason}</td>
                <td className="py-2 text-muted">
                  {new Date(b.createdAt).toLocaleDateString(i18n.language)}
                </td>
                <td className="py-2 text-end">
                  {canBan ? (
                    <Button size="sm" variant="outline" onClick={() => setRemoving(b)}>
                      {t('gateDesk.unban')}
                    </Button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <ConfirmDialog
        open={Boolean(removing)}
        onOpenChange={o => (o ? undefined : setRemoving(null))}
        title={t('gateDesk.unbanTitle', {
          plate: removing ? `${removing.plateLetters} ${removing.plateNumbers}` : '',
        })}
        confirmLabel={t('gateDesk.unban')}
        onConfirm={async () => {
          try {
            await gateDeskApi.unban(removing.id);
            load();
          } catch (error) {
            toast.error(getErrorMessage(error));
          }
          setRemoving(null);
        }}
      />
    </Card>
  );
}

export default function GateDeskPage() {
  const { t } = useTranslation();
  const { can } = usePermission();
  const canOpen = can(PERMISSIONS.GATES_OPEN);
  return (
    <>
      <PageHeader title={t('gateDesk.title')} description={t('gateDesk.subtitle')} />
      <div className="space-y-4">
        <Waiting canOpen={canOpen} />
        <div className="grid gap-4 lg:grid-cols-2">
          {canOpen ? <OpenByHand /> : null}
          {can(PERMISSIONS.PLATES_SEARCH) ? <PlateSearch /> : null}
          <AppIdCheck />
        </div>
        {can(PERMISSIONS.PLATES_SEARCH) ? (
          <BannedPlates canBan={can(PERMISSIONS.PLATES_BAN)} />
        ) : null}
        {can(PERMISSIONS.GATES_EMERGENCY) ? <EmergencyCard /> : null}
      </div>
    </>
  );
}
