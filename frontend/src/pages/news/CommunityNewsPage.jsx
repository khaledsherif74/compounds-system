import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { newsApi } from '@/api/news.api';
import { DateTime } from '@/components/common/DateTime';
import { PageHeader } from '@/components/common/PageHeader';
import { Alert, Button, Card, EmptyState, Skeleton } from '@/components/ui';
import { getErrorMessage } from '@/utils/apiError';

export default function CommunityNewsPage() {
  const { t } = useTranslation();
  const [state, setState] = useState({ loading: true, items: [], error: null });
  const load = useCallback(async () => {
    try {
      setState({ loading: false, items: await newsApi.mine(), error: null });
    } catch (error) {
      setState({ loading: false, items: [], error: getErrorMessage(error) });
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  return (
    <>
      <PageHeader title={t('news.title')} description={t('news.subtitle')} />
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
        <Card>
          <EmptyState title={t('news.empty')} />
        </Card>
      ) : (
        <div className="space-y-3">
          {state.items.map(n => (
            <Card key={n.id} className="p-5">
              <article>
                <h2 className="text-base font-semibold text-ink">{n.title}</h2>
                <p className="mt-1 text-xs text-muted">
                  <DateTime value={n.createdAt} withTime={false} />
                </p>
                <p className="mt-3 whitespace-pre-line text-sm text-ink">{n.body}</p>
              </article>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
