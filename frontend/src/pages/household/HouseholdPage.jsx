import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { householdApi } from '@/api/household.api';
import { requestsApi } from '@/api/requests.api';
import { AskMoreDialog } from '@/pages/requests/RequestParts';
import { vehiclesApi } from '@/api/vehicles.api';
import { PageHeader } from '@/components/common/PageHeader';
import { Button, Card, Select } from '@/components/ui';
import { getErrorMessage } from '@/utils/apiError';
import { HouseholdTable, KINDS, LimitChips, MemberForm, countsOf } from './HouseholdParts';

export default function HouseholdPage() {
  const { t } = useTranslation();
  const [state, setState] = useState({
    loading: true,
    units: [],
    limits: null,
    members: [],
    error: null,
  });
  const [cars, setCars] = useState([]);
  const [unitId, setUnitId] = useState('');
  const [form, setForm] = useState(null);

  const load = useCallback(async () => {
    try {
      const result = await householdApi.mine();
      setState({ loading: false, ...result, error: null });
      setUnitId(current => current || result.units[0]?.id || '');
    } catch (error) {
      setState(current => ({ ...current, loading: false, error: getErrorMessage(error) }));
    }
  }, []);
  useEffect(() => {
    load();
    vehiclesApi
      .list({ page: 1, limit: 100 })
      .then(result => setCars(result.vehicles))
      .catch(() => setCars([]));
  }, [load]);

  const members = state.members.filter(m => m.unitId === unitId);
  const counts = countsOf(members);
  const limits = state.units.find(u => u.id === unitId)?.limits ?? state.limits;
  const [askMore, setAskMore] = useState(null);
  const [askBusy, setAskBusy] = useState(false);
  const askForMore = async count => {
    setAskBusy(true);
    try {
      await requestsApi.create({ kind: 'MORE_PEOPLE', unitId, household: askMore, count });
      toast.success(t('requests.sent'));
      setAskMore(null);
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setAskBusy(false);
    }
  };

  return (
    <>
      <PageHeader title={t('household.title')} description={t('household.subtitle')} />
      <Card className="p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <LimitChips members={members} limits={limits} />
          {state.units.length > 1 ? (
            <Select
              aria-label={t('household.unit')}
              value={unitId}
              onChange={event => setUnitId(event.target.value)}
              options={state.units.map(u => ({ value: u.id, label: u.code }))}
            />
          ) : null}
        </div>
        {!state.loading && !state.units.length ? (
          <p className="text-sm text-muted">{t('household.noUnit')}</p>
        ) : (
          <>
            <div className="mb-4 flex flex-wrap gap-2">
              {KINDS.map(kind => (
                <Button
                  key={kind}
                  variant={kind === 'FAMILY' ? 'primary' : 'outline'}
                  disabled={!unitId || counts[kind] >= (limits?.[kind] ?? 0)}
                  onClick={() => setForm({ kind })}
                >
                  <Plus aria-hidden="true" className="size-4" />
                  {t(`household.addTitle.${kind}`)}
                </Button>
              ))}
            </div>
            {KINDS.some(kind => counts[kind] >= (limits?.[kind] ?? 0)) ? (
              <p className="mb-4 flex flex-wrap items-center gap-2 text-sm text-muted">
                {t('household.needMore')}
                {KINDS.filter(kind => counts[kind] >= (limits?.[kind] ?? 0)).map(kind => (
                  <Button key={kind} size="sm" variant="outline" onClick={() => setAskMore(kind)}>
                    {t('household.askMore', { who: t(`household.kinds.${kind}`) })}
                  </Button>
                ))}
              </p>
            ) : null}
            {askMore ? (
              <AskMoreDialog
                open
                title={t('household.askMore', { who: t(`household.kinds.${askMore}`) })}
                busy={askBusy}
                onClose={() => setAskMore(null)}
                onSend={askForMore}
              />
            ) : null}
            <HouseholdTable
              members={members}
              loading={state.loading}
              error={state.error}
              onRetry={load}
              onChanged={load}
              onEdit={member => setForm({ member })}
            />
            <p className="mt-3 text-sm text-muted">{t('household.needMore')}</p>
          </>
        )}
      </Card>
      {form ? (
        <MemberForm
          open
          kind={form.kind}
          member={form.member}
          unitId={unitId}
          cars={cars}
          onClose={() => setForm(null)}
          onSaved={load}
        />
      ) : null}
    </>
  );
}
