import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { notificationsApi } from '@/api/notifications.api';
import { PageHeader } from '@/components/common/PageHeader';
import { Alert, Button, Card, Checkbox, EmptyState, Skeleton, Switch } from '@/components/ui';
import { ROUTES } from '@/constants/routes';
import { isResident } from '@/constants/roles';
import { usePermission } from '@/hooks/usePermission';
import { ACTIVITY_READ_EVENT } from '@/hooks/useUnreadActivity';
import { getErrorMessage } from '@/utils/apiError';

const dayKey = date => new Date(date).toDateString();

export const groupByDay = (items, now = new Date()) => {
  const today = dayKey(now);
  const yesterday = dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  const groups = [];
  for (const item of items) {
    const key = dayKey(item.createdAt);
    const label = key === today ? 'today' : key === yesterday ? 'yesterday' : key;
    const last = groups.at(-1);
    if (last?.label === label) last.items.push(item);
    else groups.push({ label, items: [item] });
  }
  return groups;
};

// where a manager deals with the alert; gate events open their own page
const STAFF_PAGE = {
  NEW_CAR: ROUTES.VEHICLES,
  CAR_EDIT: ROUTES.VEHICLES,
  CAR_REMOVE: ROUTES.VEHICLES,
  MORE_CARS: ROUTES.VEHICLES,
  PHONE_CHANGE: ROUTES.OWNERS,
  MORE_PEOPLE: ROUTES.OWNERS,
  SIGNUP: ROUTES.OWNERS,
  IMPORT_DONE: ROUTES.UNITS,
  MACHINE_OFFLINE: ROUTES.GATES,
  MACHINE_HOT: ROUTES.GATES,
  CAMERA_STOPPED: ROUTES.GATES,
  EMERGENCY_OPEN: ROUTES.GATES,
  EMERGENCY_CLOSED: ROUTES.GATES,
};
const linkOf = ({ data: d }) => {
  if (d?.logId) return `/access-logs/${d.logId}`;
  if (d?.unitId) return `/units/${d.unitId}`;
  return STAFF_PAGE[d?.type] ?? null;
};

export function useActivityText() {
  const { t } = useTranslation();
  return n => {
    const d = n.data ?? {};
    if (d.type)
      return t(`notify.staff.${d.type}`, {
        ...d,
        who: d.who ? t(`household.kinds.${d.who}`) : '',
        defaultValue: n.text,
      });
    if (n.kind === 'GUEST_ARRIVED')
      return t('notify.text.guest', { name: d.name, unit: d.unit, gate: d.gate });
    if (n.kind === 'MAID_MOVED' || n.kind === 'DRIVER_MOVED')
      return t(d.out ? 'notify.text.left' : 'notify.text.entered', {
        who: t(`notify.who.${d.who}`),
        name: d.name,
        gate: d.gate,
      });
    if (n.kind === 'CAR_MOVED')
      return t(d.out ? 'notify.text.carLeft' : 'notify.text.carEntered', {
        car: [d.brand, d.plate].filter(Boolean).join(' '),
        gate: d.gate,
      });
    if (n.kind === 'CAR_BLOCKED')
      return t(d.blocked ? 'notify.text.carBlocked' : 'notify.text.carUnblocked', { car: d.plate });
    if (n.kind === 'GUESTS_PAUSED')
      return t(d.paused ? 'notify.text.guestsPaused' : 'notify.text.guestsResumed', { unit: d.unit });
    if (n.kind === 'PAYMENT_RECORDED') return t('notify.text.payment', { month: d.month });
    if (n.kind === 'NEWS') return t('notify.text.news', { title: d.title });
    if (n.kind === 'REQUEST_DECIDED') {
      const what = t(`notify.what.${d.what}`) + (d.subject ? ` (${d.subject})` : '');
      return d.approved
        ? t('notify.text.approved', { what })
        : t('notify.text.rejected', { what }) +
            (d.reason ? ` ${t('notify.text.reason', { reason: d.reason })}` : '');
    }
    return n.text;
  };
}

function Settings() {
  const { t } = useTranslation();
  const [s, setS] = useState(null);
  const [msg, setMsg] = useState(null);
  useEffect(() => {
    notificationsApi
      .settings()
      .then(setS)
      .catch(error => setMsg({ tone: 'danger', text: getErrorMessage(error) }));
  }, []);
  if (!s) return msg ? <Alert tone={msg.tone}>{msg.text}</Alert> : <Skeleton className="h-32" />;

  const toggleKind = (kind, on) =>
    setS(cur => ({ ...cur, off: on ? cur.off.filter(k => k !== kind) : [...cur.off, kind] }));
  const toggleFamily = (id, on) =>
    setS(cur => ({ ...cur, family: on ? [...cur.family, id] : cur.family.filter(f => f !== id) }));
  const save = async () => {
    try {
      setS(await notificationsApi.saveSettings({ off: s.off, email: s.email, family: s.family }));
      setMsg({ tone: 'success', text: t('notify.saved') });
    } catch (error) {
      setMsg({ tone: 'danger', text: getErrorMessage(error) });
    }
  };

  return (
    <Card className="p-5">
      <h2 className="mb-3 text-base font-semibold text-ink">{t('notify.settings')}</h2>
      <div className="space-y-3">
        {s.kinds.map(kind => (
          <Switch
            key={kind}
            label={t(`notify.kind.${kind}`)}
            checked={!s.off.includes(kind)}
            onCheckedChange={on => toggleKind(kind, on)}
          />
        ))}
        <Switch
          label={t('notify.emailCopy')}
          checked={s.email}
          onCheckedChange={on => setS(cur => ({ ...cur, email: on }))}
        />
      </div>
      <h3 className="mb-1 mt-5 text-sm font-semibold text-ink">{t('notify.whoGets')}</h3>
      <p className="mb-3 text-sm text-muted">{t('notify.whoGetsHelp')}</p>
      {s.familyOptions.length ? (
        <div className="space-y-2">
          {s.familyOptions.map(f => (
            <Checkbox
              key={f.id}
              label={`${f.fullName}${f.relation ? ` · ${t(`household.relations.${f.relation}`)}` : ''}`}
              checked={s.family.includes(f.id)}
              onCheckedChange={on => toggleFamily(f.id, on === true)}
            />
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted">{t('notify.noFamily')}</p>
      )}
      {msg ? (
        <Alert tone={msg.tone} className="mt-4">
          {msg.text}
        </Alert>
      ) : null}
      <Button className="mt-4" onClick={save}>
        {t('notify.save')}
      </Button>
    </Card>
  );
}

export default function ActivityPage() {
  const { t, i18n } = useTranslation();
  const { role } = usePermission();
  const textOf = useActivityText();
  const resident = isResident(role);
  const [state, setState] = useState({ loading: true, items: [], error: null });

  const load = useCallback(async () => {
    try {
      const { items } = await notificationsApi.list();
      setState({ loading: false, items, error: null });
      if (items.some(n => !n.readAt)) {
        await notificationsApi.markRead();
        window.dispatchEvent(new Event(ACTIVITY_READ_EVENT));
      }
    } catch (error) {
      setState({ loading: false, items: [], error: getErrorMessage(error) });
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const time = date =>
    new Date(date).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' });
  const dayLabel = label =>
    label === 'today' || label === 'yesterday'
      ? t(`notify.${label}`)
      : new Date(label).toLocaleDateString(i18n.language, {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        });

  return (
    <>
      <PageHeader title={t('notify.title')} description={t(resident ? 'notify.subtitle' : 'notify.staffSubtitle')} />
      <div className={resident ? 'grid gap-4 lg:grid-cols-[2fr_1fr]' : undefined}>
        <Card className="p-5">
          {state.loading ? (
            <Skeleton className="h-40" />
          ) : state.error ? (
            <Alert tone="danger">
              <span className="flex flex-wrap items-center justify-between gap-2">
                {state.error}
                <Button size="sm" variant="outline" onClick={load}>
                  {t('notify.retry')}
                </Button>
              </span>
            </Alert>
          ) : !state.items.length ? (
            <EmptyState title={t('notify.empty')} description={t(resident ? 'notify.emptyHelp' : 'notify.staffEmptyHelp')} />
          ) : (
            groupByDay(state.items).map(group => (
              <section key={group.label} className="mb-4 last:mb-0">
                <h2 className="mb-2 text-xs font-bold uppercase tracking-wide text-muted">
                  {dayLabel(group.label)}
                </h2>
                <ul className="divide-y divide-line">
                  {group.items.map(n => (
                    <li key={n.id} className="flex items-start gap-3 py-2.5">
                      <span
                        aria-hidden="true"
                        className={`mt-1.5 size-2 shrink-0 rounded-full ${n.readAt ? 'bg-transparent' : 'bg-red-600'}`}
                      />
                      <span className="flex-1 text-sm text-ink">
                        {linkOf(n) ? (
                          <Link to={linkOf(n)} className="hover:underline">
                            {textOf(n)}
                          </Link>
                        ) : (
                          textOf(n)
                        )}
                        {n.readAt ? null : <span className="sr-only"> · {t('notify.unread')}</span>}
                      </span>
                      <time className="shrink-0 text-xs text-muted" dateTime={n.createdAt}>
                        {time(n.createdAt)}
                      </time>
                    </li>
                  ))}
                </ul>
              </section>
            ))
          )}
        </Card>
        {role === 'OWNER' || role === 'TENANT' ? <Settings /> : null}
      </div>
    </>
  );
}
