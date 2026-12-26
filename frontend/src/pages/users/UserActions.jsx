import { useState } from 'react';
import { KeyRound, Pencil } from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { usersApi } from '@/api/users.api';
import { Button, Drawer, Input, Modal, PasswordInput } from '@/components/ui';
import { getErrorMessage } from '@/utils/apiError';

const PHONE = /^01\d{9}$/;
const FIELDS = ['firstName', 'lastName', 'username', 'phone', 'email'];

function EditUser({ user, onSaved, onCancel }) {
  const { t } = useTranslation();
  const [form, setForm] = useState(() =>
    Object.fromEntries(FIELDS.map(f => [f, user[f] ?? ''])),
  );
  const [busy, setBusy] = useState(false);
  const set = patch => setForm(f => ({ ...f, ...patch }));

  const save = async event => {
    event.preventDefault();
    const clean = Object.fromEntries(FIELDS.map(f => [f, form[f].trim()]));
    if (
      clean.firstName.length < 2 ||
      clean.lastName.length < 2 ||
      !PHONE.test(clean.phone) ||
      (user.username && clean.username.length < 3)
    ) {
      toast.error(t('userEdit.fill'));
      return;
    }
    // only send what changed, so untouched login details are never re-checked
    const body = Object.fromEntries(
      FIELDS.filter(f => user[f] !== undefined && clean[f] !== (user[f] ?? '')).map(f => [
        f,
        clean[f],
      ]),
    );
    if (!Object.keys(body).length) {
      onCancel();
      return;
    }
    setBusy(true);
    try {
      await usersApi.update(user.id, body);
      toast.success(t('userEdit.saved'));
      onSaved();
    } catch (error) {
      toast.error(getErrorMessage(error));
      setBusy(false);
    }
  };

  return (
    <form noValidate onSubmit={save} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          label={t('users.fields.firstName')}
          required
          maxLength={50}
          value={form.firstName}
          onChange={e => set({ firstName: e.target.value })}
        />
        <Input
          label={t('users.fields.lastName')}
          required
          maxLength={50}
          value={form.lastName}
          onChange={e => set({ lastName: e.target.value })}
        />
      </div>
      {user.username !== undefined ? (
        <Input
          label={t('users.fields.username')}
          required
          dir="ltr"
          autoCapitalize="none"
          maxLength={50}
          value={form.username}
          onChange={e => set({ username: e.target.value })}
        />
      ) : null}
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
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onCancel} disabled={busy}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" loading={busy}>
          {t('common.save')}
        </Button>
      </div>
    </form>
  );
}

function ResetPassword({ user, onDone }) {
  const { t } = useTranslation();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(null);
  const canEmail = user.role === 'OWNER' && Boolean(user.email);

  const run = async (kind, fn, message) => {
    setBusy(kind);
    try {
      await fn();
      toast.success(message);
      onDone();
    } catch (error) {
      toast.error(getErrorMessage(error));
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      <form
        noValidate
        className="space-y-3"
        onSubmit={event => {
          event.preventDefault();
          run(
            'set',
            () => usersApi.update(user.id, { password }),
            t('userEdit.passwordSet'),
          );
        }}
      >
        <PasswordInput
          label={t('userEdit.newPassword')}
          hint={t('userEdit.newPasswordHint')}
          required
          autoComplete="new-password"
          value={password}
          onChange={e => setPassword(e.target.value)}
        />
        <Button type="submit" loading={busy === 'set'} disabled={password.length < 6 || Boolean(busy)}>
          {t('userEdit.setPassword')}
        </Button>
      </form>
      {canEmail ? (
        <div className="border-t border-line pt-4">
          <p className="mb-2 text-sm text-muted">{t('userEdit.orEmail', { email: user.email })}</p>
          <Button
            variant="outline"
            loading={busy === 'email'}
            disabled={Boolean(busy)}
            onClick={() =>
              run('email', () => usersApi.sendPasswordRecovery(user.id), t('userEdit.emailSent'))
            }
          >
            {t('userEdit.sendLink')}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

// Edit + reset password buttons for one person; `user` needs id, role and the identity fields.
export function UserActions({ user, onChanged }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(null);
  const name = `${user.firstName} ${user.lastName}`.trim();
  const close = () => setOpen(null);
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen('edit')}>
        <Pencil aria-hidden="true" className="size-4" />
        {t('userEdit.edit')}
      </Button>
      <Button size="sm" variant="outline" onClick={() => setOpen('password')}>
        <KeyRound aria-hidden="true" className="size-4" />
        {t('userEdit.resetPassword')}
      </Button>
      <Drawer
        open={open === 'edit'}
        onOpenChange={next => (next ? undefined : close())}
        title={t('userEdit.editTitle', { name })}
      >
        {open === 'edit' ? (
          <EditUser
            user={user}
            onCancel={close}
            onSaved={() => {
              close();
              onChanged();
            }}
          />
        ) : null}
      </Drawer>
      <Modal
        open={open === 'password'}
        onOpenChange={next => (next ? undefined : close())}
        title={t('userEdit.passwordTitle', { name })}
        description={t('userEdit.passwordBody')}
      >
        {open === 'password' ? <ResetPassword user={user} onDone={close} /> : null}
      </Modal>
    </>
  );
}
