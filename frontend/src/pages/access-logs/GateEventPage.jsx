import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, ImageOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router-dom';
import { accessLogsApi } from '@/api/accessLogs.api';
import { DateTime } from '@/components/common/DateTime';
import { PageHeader } from '@/components/common/PageHeader';
import { PlateBadge } from '@/components/common/PlateBadge';
import { RawPlate } from '@/components/common/RawPlate';
import { Badge, Button, Card, Drawer, ErrorState, Spinner } from '@/components/ui';
import { PERMISSIONS } from '@/constants/permissions';
import { usePermission } from '@/hooks/usePermission';
import { AddCar } from '@/pages/cars/CarsPage';
import { getErrorMessage } from '@/utils/apiError';
import { fileUrl } from '@/utils/files';
import { splitPlateText } from '@/utils/plate';
import { resultOf } from './ActivityLogPage';

export default function GateEventPage() {
  const { t } = useTranslation();
  const { id } = useParams();
  const { can } = usePermission();
  const [state, setState] = useState({ loading: true, log: null, error: null });
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    setState(s => ({ ...s, loading: true }));
    try {
      setState({ loading: false, log: await accessLogsApi.get(id), error: null });
    } catch (error) {
      setState({ loading: false, log: null, error: getErrorMessage(error) });
    }
  }, [id]);
  useEffect(() => {
    load();
  }, [load]);

  const back = (
    <Link
      to="/access-logs"
      className="inline-flex h-9 items-center gap-2 rounded-md border border-line px-3 text-sm font-semibold text-ink hover:bg-subtle"
    >
      <ArrowLeft aria-hidden="true" className="size-4 rtl:rotate-180" />
      {t('event.back')}
    </Link>
  );

  const { log, loading, error } = state;
  if (loading) return <Spinner />;
  if (error) {
    return (
      <>
        <PageHeader title={t('event.title')} actions={back} />
        <ErrorState message={error} onRetry={load} />
      </>
    );
  }

  const result = resultOf(log);
  const plate = splitPlateText(log.plateNumber);
  const rows = [
    ['time', <DateTime key="t" value={log.timestamp} />],
    ['gate', log.gateName ?? log.gate ?? t('common.none')],
    ['direction', t(`activity.direction.${log.direction}`)],
    [
      'result',
      <Badge key="r" tone={result === 'DENIED' ? 'danger' : 'success'}>
        {t(`activity.result.${result}`)}
      </Badge>,
    ],
    ['reason', log.reason || t('common.none')],
    ['readBy', t(`event.readBy.${log.method}`)],
  ];

  return (
    <>
      <PageHeader title={t('event.title')} description={t('event.subtitle')} actions={back} />
      <div className="grid gap-5 lg:grid-cols-[3fr_2fr]">
        <Card className="overflow-hidden p-0">
          {log.imagePath ? (
            <a
              href={fileUrl(log.imagePath)}
              target="_blank"
              rel="noreferrer"
              title={t('event.enlarge')}
            >
              <img
                src={fileUrl(log.imagePath)}
                alt={t('event.photoAlt')}
                className="max-h-[480px] w-full bg-subtle object-contain"
              />
            </a>
          ) : (
            <div className="flex h-72 flex-col items-center justify-center gap-2 bg-subtle text-muted">
              <ImageOff aria-hidden="true" className="size-8" />
              <p className="text-sm">{t('event.noPhoto')}</p>
            </div>
          )}
        </Card>
        <Card className="space-y-4 p-5">
          {log.plateLetters ? (
            <PlateBadge plateLetters={log.plateLetters} plateNumbers={log.plateNumbers} />
          ) : log.plateNumber ? (
            <RawPlate value={log.plateNumber} size="md" />
          ) : (
            <p className="text-sm text-muted">{t('activity.noPlate')}</p>
          )}
          <dl className="divide-y divide-line text-sm">
            {rows.map(([key, value]) => (
              <div key={key} className="flex justify-between gap-4 py-2">
                <dt className="text-muted">{t(`event.fields.${key}`)}</dt>
                <dd className="text-end font-semibold text-ink">{value}</dd>
              </div>
            ))}
          </dl>
          <div className="flex flex-wrap gap-2">
            {log.personType === 'UNREGISTERED' &&
            log.plateNumber &&
            can(PERMISSIONS.VEHICLES_CREATE) ? (
              <Button onClick={() => setAdding(true)}>{t('event.register')}</Button>
            ) : null}
            <Button variant="outline" disabled title={t('event.fixLater')}>
              {t('event.fixPlate')}
            </Button>
          </div>
        </Card>
      </div>

      <Drawer
        size="lg"
        open={adding}
        onOpenChange={setAdding}
        title={t('cars.add')}
        description={t('cars.addHint')}
      >
        {adding ? (
          <AddCar
            initialPlate={{ plateLetters: plate.letters, plateNumbers: plate.numbers }}
            onCancel={() => setAdding(false)}
            onSaved={() => {
              setAdding(false);
              load();
            }}
          />
        ) : null}
      </Drawer>
    </>
  );
}
