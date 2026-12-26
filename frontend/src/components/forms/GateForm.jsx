import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Check, DoorOpen, Trash2, Video } from 'lucide-react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { gatesApi } from '@/api/gates.api';
import { Alert, Button, Input, Select } from '@/components/ui';
import { getErrorMessage } from '@/utils/apiError';
import { runAndWait } from '@/utils/machineCommand';
import { fieldError, serverMessage } from '@/utils/formErrors';
import { relaysToTest } from '@/utils/gatePayload';
import { findFieldForMessage } from '@/utils/serverFieldErrors';
import { gateFormSchema } from '@/validations/gate.schema';

const FIELDS = ['gateName', 'gateCode', 'direction', 'cameraStreamUrl', 'machineId'];
const HINTS = { gateCode: /gate code/i, gateName: /gate name/i, machineId: /machine/i };
const DIRECTION_CHOICES = { In: ['In'], Out: ['Out'], InOut: ['In', 'Out'] };
const choiceOf = direction =>
  direction.includes('In') && direction.includes('Out') ? 'InOut' : (direction[0] ?? 'In');

export function GateForm({
  mode,
  gate,
  machines = [],
  onSubmit,
  onCancel,
  onDelete,
  compact = false,
}) {
  const { t } = useTranslation();
  const isEdit = mode === 'edit';
  const [serverError, setServerError] = useState(null);
  const [tested, setTested] = useState({});
  const [testing, setTesting] = useState(false);
  const [testError, setTestError] = useState(null);

  const {
    register,
    handleSubmit,
    control,
    watch,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(gateFormSchema),
    defaultValues: {
      gateName: gate?.gateName ?? '',
      gateCode: gate?.gateCode ?? '',
      direction: gate?.direction ?? ['In'],
      cameraStreamUrl: gate?.cameraStreamUrl ?? '',
      machineId: gate?.machineId ?? '',
      relayEntryId: gate?.relayEntryId ?? '',
      relayExitId: gate?.relayExitId ?? '',
    },
  });
  const values = watch();
  const pending = relaysToTest(values, isEdit ? gate : null);
  const untested = pending.filter(r => !tested[`${r.direction}|${r.host}`]);

  const [cameraTesting, setCameraTesting] = useState(false);
  const [cameraResult, setCameraResult] = useState(null);
  const testCamera = async () => {
    setCameraTesting(true);
    setCameraResult(null);
    try {
      const r = await runAndWait(values.machineId, {
        kind: 'TEST_CAMERA',
        payload: { streamUrl: values.cameraStreamUrl.trim() },
      });
      setCameraResult(r);
    } catch (error) {
      setCameraResult({ status: 'FAILED', output: getErrorMessage(error) });
    } finally {
      setCameraTesting(false);
    }
  };

  const testOpen = async () => {
    setTestError(null);
    setTesting(true);
    try {
      for (const relay of untested) {
        const result = await gatesApi.testOpen(relay.host, relay.direction);
        if (!result.ok) {
          setTestError(t('gates.test.failed', { host: relay.host, error: result.error ?? '' }));
          return;
        }
        setTested(current => ({ ...current, [`${relay.direction}|${relay.host}`]: true }));
      }
    } catch (error) {
      setTestError(getErrorMessage(error));
    } finally {
      setTesting(false);
    }
  };

  const submit = async form => {
    setServerError(null);
    try {
      await onSubmit(form);
    } catch (message) {
      const field = findFieldForMessage(message, FIELDS, HINTS);
      if (field) setError(field, { message: serverMessage(message) }, { shouldFocus: true });
      else setServerError(message);
    }
  };

  const dirs = values.direction;
  const testPassed = pending.length > 0 && untested.length === 0;

  return (
    <form noValidate onSubmit={handleSubmit(submit)} className="space-y-4">
      {serverError ? <Alert tone="danger">{serverError}</Alert> : null}
      <div
        className={
          compact ? 'grid gap-4 sm:grid-cols-2' : 'grid gap-4 sm:grid-cols-2 lg:grid-cols-4'
        }
      >
        <Input
          label={t('gates.fields.gateName')}
          required
          maxLength={50}
          error={fieldError(t, errors.gateName)}
          {...register('gateName')}
        />
        <Input
          label={t('gates.fields.gateCode')}
          dir="ltr"
          required
          maxLength={50}
          autoCapitalize="none"
          error={fieldError(t, errors.gateCode)}
          {...register('gateCode')}
        />
        <Controller
          name="direction"
          control={control}
          render={({ field }) => (
            <Select
              label={t('gates.fields.direction')}
              required
              value={choiceOf(field.value)}
              onChange={event => field.onChange(DIRECTION_CHOICES[event.target.value])}
              options={Object.keys(DIRECTION_CHOICES).map(value => ({
                value,
                label: t(`gates.directionChoice.${value}`),
              }))}
              error={fieldError(t, errors.direction)}
            />
          )}
        />
        <Input
          label={t('gates.fields.cameraStream')}
          hint={t('gates.hints.cameraStream')}
          required
          dir="ltr"
          autoCapitalize="none"
          maxLength={500}
          error={fieldError(t, errors.cameraStreamUrl)}
          {...register('cameraStreamUrl')}
        />
        <Select
          label={t('gates.fields.machine')}
          hint={t('gates.hints.machine')}
          options={[
            {
              value: '',
              label: machines.length ? t('gates.chooseMachine') : t('gates.noMachines'),
            },
            ...machines.map(m => ({ value: m.id, label: m.name })),
          ]}
          error={fieldError(t, errors.machineId)}
          {...register('machineId')}
        />
        {dirs.includes('In') ? (
          <Input
            label={t(dirs.includes('Out') ? 'gates.fields.relayIn' : 'gates.fields.relay')}
            hint={t('gates.hints.relay')}
            required
            dir="ltr"
            autoCapitalize="none"
            maxLength={100}
            error={fieldError(t, errors.relayEntryId)}
            {...register('relayEntryId')}
          />
        ) : null}
        {dirs.includes('Out') ? (
          <Input
            label={t(dirs.includes('In') ? 'gates.fields.relayOut' : 'gates.fields.relay')}
            hint={t('gates.hints.relay')}
            required
            dir="ltr"
            autoCapitalize="none"
            maxLength={100}
            error={fieldError(t, errors.relayExitId)}
            {...register('relayExitId')}
          />
        ) : null}
      </div>

      {testError ? <Alert tone="danger">{testError}</Alert> : null}
      {cameraResult ? (
        <Alert
          tone={
            cameraResult.status === 'DONE'
              ? 'success'
              : cameraResult.status === 'TIMEOUT'
                ? 'warning'
                : 'danger'
          }
        >
          {t(`gates.test.camera${cameraResult.status}`)}
          {cameraResult.output ? ` ${cameraResult.output}` : ''}
        </Alert>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          onClick={testCamera}
          loading={cameraTesting}
          disabled={!values.machineId || !values.cameraStreamUrl}
          title={!values.machineId ? t('gates.test.cameraNeedsMachine') : undefined}
        >
          <Video aria-hidden="true" className="size-4" />
          {t('gates.test.camera')}
        </Button>
        <Button
          variant="outline"
          onClick={testOpen}
          loading={testing}
          disabled={pending.length === 0 || testPassed}
        >
          {testPassed ? (
            <Check aria-hidden="true" className="size-4" />
          ) : (
            <DoorOpen aria-hidden="true" className="size-4" />
          )}
          {testPassed ? t('gates.test.opened') : t('gates.test.open')}
        </Button>
        <Button type="submit" loading={isSubmitting} disabled={untested.length > 0}>
          <Check aria-hidden="true" className="size-4" />
          {t('gates.saveGate')}
        </Button>
        {onCancel ? (
          <Button variant="ghost" onClick={onCancel} disabled={isSubmitting}>
            {t('common.cancel')}
          </Button>
        ) : null}
        {onDelete ? (
          <Button variant="ghost" className="ms-auto text-danger" onClick={onDelete}>
            <Trash2 aria-hidden="true" className="size-4" />
            {t('gates.actions.delete')}
          </Button>
        ) : null}
      </div>
      <p className="text-sm text-muted">{t('gates.test.rule')}</p>
    </form>
  );
}
