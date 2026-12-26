import { useCallback, useEffect, useState } from 'react';
import { Clock, Lightbulb, LightbulbOff, Pencil, Plus, Trash2, WifiOff, Zap } from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { lightsApi } from '@/api/lights.api';
import { PageHeader } from '@/components/common/PageHeader';
import { StatCard, StatRow } from '@/components/common/StatCard';
import {
  Alert,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Modal,
  Skeleton,
  Switch,
} from '@/components/ui';
import { PERMISSIONS as P } from '@/constants/permissions';
import { usePermission } from '@/hooks/usePermission';
import { usePolling } from '@/hooks/usePolling';
import { getErrorMessage } from '@/utils/apiError';
import { cn } from '@/utils/cn';
import { LightForm } from './LightForm';
import { ScheduleForm } from './ScheduleForm';
import { areaSchedule, byArea, formatWatts, isLit, ruleText, wattsOf } from './lightParts';

const stateText = (light, t) => {
  if (!light.isOn) return t('lights.off');
  if (light.watts !== null) return formatWatts(light.watts);
  return t('lights.on');
};

function ScheduleLine({ items }) {
  const { t } = useTranslation();
  const schedule = areaSchedule(items);
  if (!schedule) return null;
  const parts = ['on', 'off'].flatMap(key =>
    schedule[key] ? t(`lights.schedule.${key}`, { when: ruleText(schedule[key], t) }) : [],
  );
  if (schedule.count < items.length)
    parts.push(t('lights.schedule.some', { n: schedule.count, total: items.length }));
  return (
    <p className="mb-2 flex items-center gap-1.5 text-sm text-muted">
      <Clock aria-hidden="true" className="size-4 shrink-0" />
      {parts.join(' · ')}
    </p>
  );
}

export default function LightsPage() {
  const { t } = useTranslation();
  const { can } = usePermission();
  const canSwitch = can(P.LIGHTS_CONTROL);
  const canManage = can(P.LIGHTS_MANAGE);
  const [state, setState] = useState({ data: null, error: null });
  const [busy, setBusy] = useState(null);
  const [offArea, setOffArea] = useState(null);
  const [form, setForm] = useState(null);
  const [removing, setRemoving] = useState(null);
  const [scheduling, setScheduling] = useState(null);

  const load = useCallback(async () => {
    try {
      setState({ data: await lightsApi.list(), error: null });
    } catch (error) {
      setState(s => ({ ...s, error: getErrorMessage(error) }));
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  usePolling(load, { interval: 15000, enabled: !busy });

  const run = async (key, action) => {
    setBusy(key);
    try {
      await action();
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      await load();
      setBusy(null);
    }
  };
  const toggle = (light, on) =>
    run(light.id, async () => {
      await lightsApi.set(light.id, on);
      toast.success(t(on ? 'lights.messages.on' : 'lights.messages.off', { name: light.name }));
    });
  const setArea = (area, on) =>
    run(area, async () => {
      const { done, total } = await lightsApi.setArea(area, on);
      const text = t('lights.messages.area', { done, total, area });
      if (done === total) toast.success(text);
      else toast.error(text, { duration: 8000 });
      setOffArea(null);
    });

  const { data, error } = state;
  const lights = data?.lights ?? [];
  const areas = byArea(lights);
  const count = test => lights.filter(test).length;

  return (
    <>
      <PageHeader
        title={t('lights.title')}
        description={t('lights.subtitle')}
        actions={
          canManage ? (
            <Button onClick={() => setForm({})}>
              <Plus aria-hidden="true" className="size-4" />
              {t('lights.add')}
            </Button>
          ) : null
        }
      />
      {!data ? (
        error ? (
          <ErrorState message={error} onRetry={load} />
        ) : (
          <Skeleton className="h-80 w-full" />
        )
      ) : (
        <div className="space-y-5">
          {data.configured ? null : <Alert tone="warning">{t('lights.notConfigured')}</Alert>}
          {data.configured && data.stale ? <Alert tone="warning">{t('lights.stale')}</Alert> : null}
          <StatRow>
            <StatCard label={t('lights.stats.on')} value={count(isLit)} icon={Lightbulb} />
            <StatCard
              label={t('lights.stats.off')}
              value={count(l => l.online && !l.isOn)}
              icon={LightbulbOff}
              tone="bg-subtle text-muted"
            />
            <StatCard
              label={t('lights.stats.offline')}
              value={count(l => !l.online)}
              icon={WifiOff}
              tone="bg-danger-soft text-danger-fg"
            />
            <StatCard
              label={t('lights.using')}
              value={<bdi dir="ltr">{formatWatts(wattsOf(lights))}</bdi>}
              icon={Zap}
              tone="bg-warning-soft text-warning-fg"
            />
          </StatRow>
          {areas.length === 0 ? (
            <Card className="p-5">
              <EmptyState compact title={t(canManage ? 'lights.emptyManage' : 'lights.empty')} />
            </Card>
          ) : (
            <div className="grid items-start gap-4 lg:grid-cols-2">
              {areas.map(({ area, items }) => (
                <Card key={area} className="p-5" aria-label={area}>
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <h2 className="min-w-0 truncate text-lg font-bold text-ink">{area}</h2>
                    {canSwitch ? (
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={Boolean(busy)}
                          onClick={() => setScheduling({ area, schedule: areaSchedule(items) })}
                        >
                          <Clock aria-hidden="true" className="size-4" />
                          {t('lights.schedule.title')}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={Boolean(busy)}
                          onClick={() => setArea(area, true)}
                        >
                          {t('lights.allOn')}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={Boolean(busy)}
                          onClick={() => setOffArea(area)}
                        >
                          {t('lights.allOff')}
                        </Button>
                      </div>
                    ) : null}
                  </div>
                  <ScheduleLine items={items} />
                  <ul className="divide-y divide-line">
                    {items.map(light => (
                      <li key={light.id} className="flex min-h-12 items-center gap-3 py-2 text-sm">
                        <Lightbulb
                          aria-hidden="true"
                          className={cn(
                            'size-5 shrink-0',
                            isLit(light) ? 'text-warning-fg' : 'text-faint',
                          )}
                        />
                        <span className="min-w-0 flex-1 truncate font-semibold text-ink">
                          {light.name}
                        </span>
                        {light.online ? (
                          <span dir="ltr" className="text-muted">
                            {stateText(light, t)}
                          </span>
                        ) : (
                          <Badge tone="danger">{t('lights.offline')}</Badge>
                        )}
                        {canSwitch && light.online ? (
                          <Switch
                            aria-label={t('lights.switchLabel', { name: light.name, area })}
                            checked={light.isOn}
                            disabled={Boolean(busy)}
                            onCheckedChange={on => toggle(light, on)}
                          />
                        ) : null}
                        {canManage ? (
                          <span className="flex gap-1">
                            <Button
                              size="sm"
                              variant="ghost"
                              aria-label={t('lights.edit', { name: light.name })}
                              onClick={() => setForm(light)}
                            >
                              <Pencil aria-hidden="true" className="size-4" />
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              aria-label={t('lights.remove', { name: light.name })}
                              onClick={() => setRemoving(light)}
                            >
                              <Trash2 aria-hidden="true" className="size-4" />
                            </Button>
                          </span>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={offArea !== null}
        onOpenChange={open => (open ? undefined : setOffArea(null))}
        title={t('lights.confirmOff.title', { area: offArea ?? '' })}
        description={t('lights.confirmOff.body')}
        confirmLabel={t('lights.allOff')}
        loading={Boolean(busy)}
        onConfirm={() => setArea(offArea, false)}
      />
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={open => (open ? undefined : setRemoving(null))}
        title={t('lights.removeTitle', { name: removing?.name ?? '' })}
        description={t('lights.removeBody')}
        confirmLabel={t('lights.remove', { name: removing?.name ?? '' })}
        loading={Boolean(busy)}
        onConfirm={() =>
          run(removing.id, async () => {
            const { scheduleLeft } = await lightsApi.remove(removing.id);
            if (scheduleLeft) toast.error(t('lights.schedule.left'), { duration: 12000 });
            else toast.success(t('lights.messages.removed'));
            setRemoving(null);
          })
        }
      />
      <Modal
        open={scheduling !== null}
        onOpenChange={open => (open ? undefined : setScheduling(null))}
        title={t('lights.schedule.of', { area: scheduling?.area ?? '' })}
        description={t('lights.schedule.hint')}
      >
        {scheduling ? (
          <ScheduleForm
            area={scheduling.area}
            schedule={scheduling.schedule}
            onCancel={() => setScheduling(null)}
            onSaved={complete => {
              if (complete) setScheduling(null);
              load();
            }}
          />
        ) : null}
      </Modal>
      <Modal
        open={form !== null}
        onOpenChange={open => (open ? undefined : setForm(null))}
        title={form?.id ? t('lights.edit', { name: form.name }) : t('lights.add')}
        description={form?.id ? undefined : t('lights.addHint')}
      >
        {form ? (
          <LightForm
            light={form.id ? form : null}
            areas={areas.map(a => a.area)}
            onCancel={() => setForm(null)}
            onSaved={() => {
              setForm(null);
              load();
            }}
          />
        ) : null}
      </Modal>
    </>
  );
}
