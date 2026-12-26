import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { newsApi } from '@/api/news.api';
import { sitesApi } from '@/api/sites.api';
import { DateTime } from '@/components/common/DateTime';
import { PageHeader } from '@/components/common/PageHeader';
import { Button, Card, ConfirmDialog, DataTable, Input, Select } from '@/components/ui';
import { FIELD_CLASS } from '@/components/ui/FormField';
import { getErrorMessage } from '@/utils/apiError';
import { cn } from '@/utils/cn';

const EVERY = 'ALL';

export default function NewsAdminPage() {
  const { t } = useTranslation();
  const [state, setState] = useState({ loading: true, items: [], error: null });
  const [sites, setSites] = useState([]);
  const [form, setForm] = useState({ title: '', body: '', siteId: '' });
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(null);
  const [editing, setEditing] = useState(null);
  const saveEdit = async () => {
    try {
      await newsApi.update(editing.id, { title: editing.title, body: editing.body });
      toast.success(t('news.updated'));
      setEditing(null);
      load();
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  };
  const [query, setQuery] = useState('');

  const load = useCallback(async () => {
    try {
      setState({ loading: false, items: await newsApi.all(), error: null });
    } catch (error) {
      setState({ loading: false, items: [], error: getErrorMessage(error) });
    }
  }, []);
  useEffect(() => {
    load();
    sitesApi
      .list({ page: 1, limit: 100 })
      .then(result => setSites(result.sites))
      .catch(() => setSites([]));
  }, [load]);

  const submit = async event => {
    event.preventDefault();
    setBusy(true);
    try {
      await newsApi.create({
        title: form.title,
        body: form.body,
        siteId: form.siteId === EVERY ? null : form.siteId,
      });
      toast.success(t('news.posted'));
      setForm({ title: '', body: '', siteId: '' });
      load();
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    try {
      await newsApi.remove(removing.id);
      toast.success(t('news.removed'));
      setRemoving(null);
      load();
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  };

  const author = n => (n.author ? `${n.author.firstName} ${n.author.lastName}` : '—');
  const columns = [
    {
      key: 'title',
      header: t('news.columns.title'),
      sortValue: n => n.title,
      searchValue: n => `${n.title} ${n.body}`,
      render: n => <span className="font-medium">{n.title}</span>,
    },
    {
      key: 'site',
      header: t('news.columns.compound'),
      sortValue: n => n.site?.name ?? '',
      searchValue: n => n.site?.name ?? t('news.everyCompound'),
      render: n => n.site?.name ?? t('news.everyCompound'),
    },
    {
      key: 'author',
      header: t('news.columns.by'),
      sortValue: author,
      searchValue: author,
      render: author,
    },
    {
      key: 'date',
      header: t('news.columns.date'),
      sortValue: n => n.createdAt,
      render: n => <DateTime value={n.createdAt} />,
    },
    {
      key: 'actions',
      header: <span className="sr-only">{t('news.columns.actions')}</span>,
      render: n => (
        <span className="flex justify-end gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => setEditing({ id: n.id, title: n.title, body: n.body })}
          >
            {t('news.edit')}
          </Button>
          <Button size="sm" variant="outline" onClick={() => setRemoving(n)}>
            {t('news.remove')}
          </Button>
        </span>
      ),
    },
  ];

  return (
    <>
      <PageHeader title={t('news.adminTitle')} description={t('news.adminSubtitle')} />
      <div className="grid gap-4 lg:grid-cols-[1fr_2fr]">
        <Card className="p-5">
          <form onSubmit={submit} className="space-y-4">
            <Select
              label={t('news.compound')}
              required
              value={form.siteId}
              onChange={event => setForm(f => ({ ...f, siteId: event.target.value }))}
              options={[
                { value: '', label: t('news.chooseCompound') },
                { value: EVERY, label: t('news.everyCompound') },
                ...sites.map(s => ({ value: s.id, label: s.name })),
              ]}
            />
            <Input
              label={t('news.fields.title')}
              required
              maxLength={150}
              value={form.title}
              onChange={event => setForm(f => ({ ...f, title: event.target.value }))}
            />
            <div>
              <label htmlFor="news-body" className="mb-1.5 block text-sm font-medium text-ink">
                {t('news.fields.body')}
              </label>
              <textarea
                id="news-body"
                required
                rows={6}
                maxLength={5000}
                className={cn(FIELD_CLASS, 'h-auto py-2')}
                value={form.body}
                onChange={event => setForm(f => ({ ...f, body: event.target.value }))}
              />
            </div>
            <Button
              type="submit"
              loading={busy}
              disabled={!form.siteId || form.title.trim().length < 3 || form.body.trim().length < 3}
            >
              {t('news.post')}
            </Button>
          </form>
        </Card>
        <Card className="p-5">
          <Input
            aria-label={t('news.search')}
            placeholder={t('news.search')}
            type="search"
            value={query}
            onChange={event => setQuery(event.target.value)}
            className="mb-3"
          />
          <DataTable
            columns={columns}
            rows={state.items}
            query={query}
            loading={state.loading}
            error={state.error}
            onRetry={load}
            empty={t('news.empty')}
            initialSort={{ key: 'date', dir: 'desc' }}
          />
        </Card>
      </div>
      <ConfirmDialog
        open={editing !== null}
        onOpenChange={next => (next ? undefined : setEditing(null))}
        title={t('news.edit')}
        description={t('news.editHint')}
        confirmLabel={t('profile.save')}
        tone="primary"
        confirmDisabled={
          (editing?.title ?? '').trim().length < 3 || (editing?.body ?? '').trim().length < 3
        }
        onConfirm={saveEdit}
      >
        <div className="space-y-3">
          <Input
            label={t('news.fields.title')}
            maxLength={150}
            value={editing?.title ?? ''}
            onChange={event => setEditing(e => ({ ...e, title: event.target.value }))}
          />
          <label htmlFor="news-edit-body" className="block text-sm font-medium text-ink">
            {t('news.fields.body')}
          </label>
          <textarea
            id="news-edit-body"
            rows={6}
            maxLength={5000}
            className={cn(FIELD_CLASS, 'h-auto py-2')}
            value={editing?.body ?? ''}
            onChange={event => setEditing(e => ({ ...e, body: event.target.value }))}
          />
        </div>
      </ConfirmDialog>
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={next => (next ? undefined : setRemoving(null))}
        title={t('news.removeTitle')}
        description={removing?.title}
        confirmLabel={t('news.remove')}
        onConfirm={remove}
      />
    </>
  );
}
