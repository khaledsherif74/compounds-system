import { useCallback, useEffect, useState } from 'react';
import { MessageCircle, RefreshCw } from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { ownerSignupsApi } from '@/api/ownerSignups.api';
import { CopyButton } from '@/components/common/CopyButton';
import { DateTime } from '@/components/common/DateTime';
import { OwnerSelect } from '@/components/forms/OwnerSelect';
import { Alert, Badge, Button, Card, ConfirmDialog, DataTable, Drawer, Input, Modal } from '@/components/ui';
import { usePolling } from '@/hooks/usePolling';
import { getErrorMessage } from '@/utils/apiError';
import { siteSlug, siteUrl } from '@/utils/siteHost';
import { PersonCell } from '@/pages/units/UnitsPage';

const nameOf = s => `${s.firstName} ${s.lastName}`;
// "a 101" and "A-101" are the same unit to a person typing it
const plain = code => code.toLowerCase().replace(/[\s\-_.]/g, '');
export const matchUnit = (units, typed) => units.find(u => plain(u.code) === plain(typed))?.id ?? '';

function Review({ signup, units, onDone, onCancel }) {
  const { t } = useTranslation();
  const [form, setForm] = useState({
    firstName: signup.firstName,
    lastName: signup.lastName,
    phone: signup.phone,
    email: signup.email ?? '',
    unitId: matchUnit(units, signup.unitCode),
  });
  const [busy, setBusy] = useState(false);
  const set = patch => setForm(f => ({ ...f, ...patch }));

  const save = async event => {
    event.preventDefault();
    const body = {
      ...form,
      firstName: form.firstName.trim(),
      lastName: form.lastName.trim(),
      email: form.email.trim(),
    };
    if (body.firstName.length < 2 || body.lastName.length < 2 || !/^01\d{9}$/.test(body.phone) || !body.unitId) {
      toast.error(t('signups.fill'));
      return;
    }
    setBusy(true);
    try {
      await ownerSignupsApi.accept(signup.id, body);
      toast.success(t('signups.accepted', { name: nameOf(body) }));
      onDone();
    } catch (error) {
      toast.error(getErrorMessage(error));
      setBusy(false);
    }
  };

  return (
    <form noValidate onSubmit={save} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label={t('users.fields.firstName')} required maxLength={50} value={form.firstName} onChange={e => set({ firstName: e.target.value })} />
        <Input label={t('users.fields.lastName')} required maxLength={50} value={form.lastName} onChange={e => set({ lastName: e.target.value })} />
      </div>
      <Input
        label={t('users.fields.phone')}
        required
        dir="ltr"
        inputMode="tel"
        maxLength={11}
        value={form.phone}
        onChange={e => set({ phone: e.target.value.replace(/\D/g, '') })}
      />
      <Input
        label={t('users.fields.email')}
        hint={t('owners.new.optional')}
        type="email"
        dir="ltr"
        value={form.email}
        onChange={e => set({ email: e.target.value })}
      />
      <OwnerSelect
        owners={units}
        value={form.unitId}
        onChange={unitId => set({ unitId })}
        label={t('signups.unit')}
        hint={t('signups.unitHint', { unit: signup.unitCode })}
        placeholder={t('owners.typeUnit')}
        required
        labelOf={u => u?.code ?? ''}
        subOf={() => null}
        matchOf={(u, q) => u.code.toLowerCase().includes(q)}
      />
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onCancel} disabled={busy}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" loading={busy}>
          {t('signups.accept')}
        </Button>
      </div>
    </form>
  );
}

export function OwnerInvites({ units, open, onClose, onAccepted }) {
  const { t } = useTranslation();
  const [state, setState] = useState({ token: null, signups: [], error: null });
  const [reviewing, setReviewing] = useState(null);
  const [rejecting, setRejecting] = useState(null);
  const [reason, setReason] = useState('');
  const [renewing, setRenewing] = useState(false);
  const [busy, setBusy] = useState(false);
  const freeUnits = units.filter(u => !u.owner);

  const load = useCallback(async () => {
    try {
      setState({ ...(await ownerSignupsApi.list()), error: null });
    } catch (error) {
      setState(s => ({ ...s, error: getErrorMessage(error) }));
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  usePolling(load, { interval: 30000 });

  const run = async fn => {
    setBusy(true);
    try {
      await fn();
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
    setBusy(false);
  };
  const newLink = () =>
    run(async () => {
      const { token } = await ownerSignupsApi.newLink();
      setState(s => ({ ...s, token }));
      setRenewing(false);
      toast.success(t('signups.created'));
    });
  const reject = () =>
    run(async () => {
      await ownerSignupsApi.reject(rejecting.id, reason.trim());
      toast.success(t('signups.rejected'));
      setRejecting(null);
      load();
    });

  const link = state.token ? `${siteUrl(siteSlug)}join/${state.token}` : null;
  const share = () =>
    window.open(
      `https://wa.me/?text=${encodeURIComponent(t('signups.whatsappText', { link }))}`,
      '_blank',
      'noopener',
    );

  const columns = [
    {
      key: 'name',
      header: t('owners.columns.owner'),
      sortValue: nameOf,
      render: s => <PersonCell person={s} sub={s.email ?? '—'} />,
    },
    { key: 'phone', header: t('owners.columns.phone'), render: s => <span dir="ltr">{s.phone}</span> },
    { key: 'unitCode', header: t('signups.unitTyped'), render: s => <b dir="ltr">{s.unitCode}</b> },
    {
      key: 'createdAt',
      header: t('signups.sent'),
      sortValue: s => new Date(s.createdAt),
      render: s => <DateTime value={s.createdAt} />,
    },
    {
      key: 'act',
      header: null,
      sortable: false,
      render: s => (
        <span className="flex justify-end gap-2">
          <Button size="sm" onClick={() => setReviewing(s)}>
            {t('signups.review')}
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="text-danger"
            onClick={() => {
              setReason('');
              setRejecting(s);
            }}
          >
            {t('cars.reject')}
          </Button>
        </span>
      ),
    },
  ];

  return (
    <>
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.signups.length ? (
        <Card className="border-warning p-5">
          <h2 className="flex items-center gap-2 text-lg font-bold text-ink">
            {t('signups.waitingTitle')} <Badge tone="warning">{state.signups.length}</Badge>
          </h2>
          <p className="mb-3 text-sm text-muted">{t('signups.waitingHint')}</p>
          <DataTable columns={columns} rows={state.signups} />
        </Card>
      ) : null}

      <Modal
        open={open}
        onOpenChange={next => (next ? undefined : onClose())}
        title={t('signups.linkTitle')}
        description={t('signups.linkBody')}
      >
        {link ? (
          <div className="space-y-4">
            <div className="flex items-end gap-2">
              <Input
                label={t('signups.link')}
                readOnly
                dir="ltr"
                value={link}
                onFocus={event => event.target.select()}
              />
              <CopyButton value={link} label={t('signups.link')} />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button onClick={share}>
                <MessageCircle aria-hidden="true" className="size-4" />
                {t('signups.whatsapp')}
              </Button>
              <Button variant="outline" onClick={() => setRenewing(true)}>
                <RefreshCw aria-hidden="true" className="size-4" />
                {t('signups.renew')}
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-muted">{t('signups.none')}</p>
            <Button onClick={newLink} loading={busy}>
              {t('signups.create')}
            </Button>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={renewing}
        onOpenChange={setRenewing}
        title={t('signups.renewTitle')}
        description={t('signups.renewBody')}
        confirmLabel={t('signups.renew')}
        loading={busy}
        onConfirm={newLink}
      />

      <Drawer
        open={Boolean(reviewing)}
        onOpenChange={next => (next ? undefined : setReviewing(null))}
        title={t('signups.reviewTitle', { name: reviewing ? nameOf(reviewing) : '' })}
      >
        {reviewing ? (
          <Review
            signup={reviewing}
            units={freeUnits}
            onCancel={() => setReviewing(null)}
            onDone={() => {
              setReviewing(null);
              load();
              onAccepted();
            }}
          />
        ) : null}
      </Drawer>

      <ConfirmDialog
        open={Boolean(rejecting)}
        onOpenChange={next => (next ? undefined : setRejecting(null))}
        title={t('signups.rejectTitle', { name: rejecting ? nameOf(rejecting) : '' })}
        description={t('signups.rejectBody')}
        confirmLabel={t('cars.reject')}
        loading={busy}
        confirmDisabled={reason.trim().length < 3}
        onConfirm={reject}
      >
        <Input
          label={t('requests.reason')}
          required
          maxLength={255}
          value={reason}
          onChange={event => setReason(event.target.value)}
        />
      </ConfirmDialog>
    </>
  );
}
