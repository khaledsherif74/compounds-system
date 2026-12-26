import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { authApi } from '@/api/auth.api';
import { requestsApi } from '@/api/requests.api';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { useDispatch } from 'react-redux';
import { DateTime } from '@/components/common/DateTime';
import { PageHeader } from '@/components/common/PageHeader';
import { RoleBadge } from '@/components/common/RoleBadge';
import { StatusBadge } from '@/components/common/StatusBadge';
import { UserAvatar } from '@/components/common/UserAvatar';
import { FileUpload } from '@/components/common/FileUpload';
import { FIELD_CLASS } from '@/components/ui/FormField';
import { PasswordForm } from '@/components/forms/PasswordForm';
import { LanguageToggle } from '@/components/layout/LanguageToggle';
import { ThemeMenu } from '@/components/layout/ThemeMenu';
import { Button, Card, CardBody, CardHeader, ConfirmDialog, Input } from '@/components/ui';
import { MyRequestsTable } from '@/pages/requests/RequestParts';
import { getErrorMessage } from '@/utils/apiError';
import { DEFAULT_MAX_VEHICLES } from '@/constants/enums';
import { ROLES, isResident } from '@/constants/roles';
import { ROUTES } from '@/constants/routes';
import { useAuth } from '@/hooks/useAuth';
import { changePassword, refreshMe } from '@/store/auth.slice';

function Row({ label, children }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3 text-sm">
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0 text-end text-ink">{children}</dd>
    </div>
  );
}

export default function ProfilePage() {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { user } = useAuth();
  const isOwner = isResident(user.role);

  useEffect(() => {
    dispatch(refreshMe());
  }, [dispatch]);

  const [mine, setMine] = useState({ loading: isOwner, rows: [], error: null });
  const loadMine = useCallback(async () => {
    if (!isOwner) return;
    try {
      setMine({ loading: false, rows: await requestsApi.mine(), error: null });
    } catch (error) {
      setMine({ loading: false, rows: [], error: getErrorMessage(error) });
    }
  }, [isOwner]);
  useEffect(() => {
    loadMine();
  }, [loadMine]);

  const [phone, setPhone] = useState(null);
  const [phoneBusy, setPhoneBusy] = useState(false);
  const sendPhone = async () => {
    setPhoneBusy(true);
    try {
      await requestsApi.create({ kind: 'PHONE_CHANGE', phone });
      toast.success(t('requests.sent'));
      setPhone(null);
      loadMine();
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setPhoneBusy(false);
    }
  };

  const [details, setDetails] = useState(null);
  const [detailsBusy, setDetailsBusy] = useState(false);
  const saveDetails = async () => {
    setDetailsBusy(true);
    try {
      await authApi.updateMe(details);
      await dispatch(refreshMe());
      toast.success(t('profile.detailsSaved'));
      setDetails(null);
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setDetailsBusy(false);
    }
  };
  const livesHere = isOwner || user.role === ROLES.HOUSEHOLD;

  const savePhoto = async photo => {
    try {
      await authApi.updateMe({ photo: photo || null });
      await dispatch(refreshMe());
      toast.success(t('profile.photoSaved'));
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  };
  const [feedback, setFeedback] = useState('');
  const [feedbackBusy, setFeedbackBusy] = useState(false);
  const sendFeedback = async event => {
    event.preventDefault();
    setFeedbackBusy(true);
    try {
      await authApi.feedback(feedback.trim());
      toast.success(t('profile.feedbackSent'));
      setFeedback('');
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setFeedbackBusy(false);
    }
  };
  const cancelRequest = async r => {
    try {
      await requestsApi.cancel(r.id);
      toast.success(t('requests.cancelled'));
      loadMine();
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  };

  const handleChangePassword = async body => {
    await dispatch(changePassword(body)).unwrap();
    toast.success(t('profile.passwordChanged'));
  };

  return (
    <>
      <PageHeader title={t('profile.title')} description={t('profile.subtitle')} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title={t('profile.account')} />
          <CardBody>
            <div className="flex items-center gap-4 border-b border-line pb-5">
              <UserAvatar user={user} size="lg" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-lg font-semibold text-ink">
                  {user.firstName} {user.lastName}
                </p>
                <RoleBadge role={user.role} label={user.customRoleName} />
              </div>
            </div>
            {user.site ? (
              <div className="border-b border-line py-4">
                <FileUpload
                  label={t('profile.photo')}
                  kind="photo"
                  value={user.photo ?? ''}
                  onChange={savePhoto}
                />
              </div>
            ) : null}
            <div className="flex flex-wrap gap-2 border-b border-line py-4">
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  setDetails({
                    firstName: user.firstName,
                    lastName: user.lastName,
                    email: user.email ?? '',
                  })
                }
              >
                {t('profile.editDetails')}
              </Button>
              {livesHere ? (
                <>
                  <Button size="sm" variant="outline" onClick={() => navigate(ROUTES.APP_ID)}>
                    {t('profile.myAppId')}
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => navigate(ROUTES.ACTIVITY)}>
                    {t('profile.notifications')}
                  </Button>
                </>
              ) : null}
            </div>
            <dl className="divide-y divide-line">
              <Row label={t('profile.fields.username')}>
                <span dir="ltr">@{user.username}</span>
              </Row>
              <Row label={t('profile.fields.phone')}>
                <span className="inline-flex items-center gap-2">
                  <span dir="ltr">{user.phone}</span>
                  {isOwner ? (
                    <Button size="sm" variant="outline" onClick={() => setPhone('')}>
                      {t('requests.changePhone')}
                    </Button>
                  ) : null}
                </span>
              </Row>
              <Row label={t('profile.fields.email')}>
                {user.email ? (
                  <span dir="ltr">{user.email}</span>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setDetails({ firstName: user.firstName, lastName: user.lastName, email: '' })
                    }
                  >
                    {t('profile.addEmail')}
                  </Button>
                )}
              </Row>
              {isOwner ? (
                <>
                  <Row label={t('profile.fields.unit')}>{user.unitCode || t('common.none')}</Row>
                  <Row label={t('profile.fields.vehicles')}>
                    {t('users.vehiclesUsed', {
                      used: user.vehicleCount ?? 0,
                      max: user.maxVehicles ?? DEFAULT_MAX_VEHICLES,
                    })}
                  </Row>
                </>
              ) : null}
              <Row label={t('profile.fields.status')}>
                <StatusBadge kind="active" value={user.isActive} />
              </Row>
              <Row label={t('profile.fields.memberSince')}>
                <DateTime value={user.createdAt} withTime={false} />
              </Row>
            </dl>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title={t('profile.preferences')} description={t('profile.preferencesHint')} />
          <CardBody className="flex flex-wrap items-center gap-3">
            <LanguageToggle />
            <ThemeMenu />
          </CardBody>
        </Card>

        <Card>
          <CardHeader title={t('profile.security')} description={t('profile.securityHint')} />
          <CardBody>
            <PasswordForm onSubmit={handleChangePassword} />
          </CardBody>
        </Card>

        {user.site && !user.isSystemAdmin ? (
          <Card>
            <CardHeader title={t('profile.help')} description={t('profile.helpHint')} />
            <CardBody>
              <form onSubmit={sendFeedback} className="space-y-3">
                <label htmlFor="feedback" className="sr-only">
                  {t('profile.help')}
                </label>
                <textarea
                  id="feedback"
                  rows={4}
                  maxLength={2000}
                  className={`${FIELD_CLASS} h-auto py-2`}
                  value={feedback}
                  onChange={event => setFeedback(event.target.value)}
                />
                <Button type="submit" loading={feedbackBusy} disabled={feedback.trim().length < 5}>
                  {t('profile.sendFeedback')}
                </Button>
              </form>
            </CardBody>
          </Card>
        ) : null}

        {isOwner ? (
          <Card className="lg:col-span-2">
            <CardHeader title={t('requests.mineTitle')} description={t('requests.mineHint')} />
            <CardBody>
              <MyRequestsTable
                onCancel={cancelRequest}
                rows={mine.rows}
                loading={mine.loading}
                error={mine.error}
                onRetry={loadMine}
              />
            </CardBody>
          </Card>
        ) : null}
      </div>

      <ConfirmDialog
        open={details !== null}
        onOpenChange={next => (next ? undefined : setDetails(null))}
        title={t('profile.editDetails')}
        description={t('profile.editHint')}
        confirmLabel={t('profile.save')}
        tone="primary"
        loading={detailsBusy}
        confirmDisabled={
          (details?.firstName ?? '').trim().length < 2 ||
          (details?.lastName ?? '').trim().length < 2
        }
        onConfirm={saveDetails}
      >
        <div className="space-y-3">
          <Input
            label={t('profile.fields.firstName')}
            required
            maxLength={50}
            value={details?.firstName ?? ''}
            onChange={event => setDetails(d => ({ ...d, firstName: event.target.value }))}
          />
          <Input
            label={t('profile.fields.lastName')}
            required
            maxLength={50}
            value={details?.lastName ?? ''}
            onChange={event => setDetails(d => ({ ...d, lastName: event.target.value }))}
          />
          <Input
            label={t('profile.fields.email')}
            type="email"
            dir="ltr"
            maxLength={150}
            value={details?.email ?? ''}
            onChange={event => setDetails(d => ({ ...d, email: event.target.value }))}
          />
        </div>
      </ConfirmDialog>

      <ConfirmDialog
        open={phone !== null}
        onOpenChange={next => (next ? undefined : setPhone(null))}
        title={t('requests.changePhone')}
        description={t('requests.phoneBody')}
        confirmLabel={t('requests.send')}
        tone="primary"
        loading={phoneBusy}
        confirmDisabled={!/^01\d{9}$/.test(phone ?? '')}
        onConfirm={sendPhone}
      >
        <Input
          label={t('requests.newPhone')}
          hint={t('owners.new.phoneHint')}
          required
          dir="ltr"
          inputMode="tel"
          maxLength={11}
          value={phone ?? ''}
          onChange={event => setPhone(event.target.value.replace(/\D/g, ''))}
        />
      </ConfirmDialog>
    </>
  );
}
