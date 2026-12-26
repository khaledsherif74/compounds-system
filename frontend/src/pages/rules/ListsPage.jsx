import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { settingsApi } from '@/api/settings.api';
import { Button, Card, Input, Modal, Switch } from '@/components/ui';
import { clearListOptions } from '@/hooks/useListOptions';
import { getErrorMessage } from '@/utils/apiError';
import { cn } from '@/utils/cn';
import { Loading, PageTitle, ToggleRow, useCanEdit, useSettings } from './RulesShared';

const ORDER = ['unitTypes', 'carBrands', 'carColours', 'employeeJobs'];

export const bodyOf = (list, items = list.items) => ({
  items: items.map(({ value, hidden }) => ({ value, hidden: Boolean(hidden) })),
  showOther: list.showOther,
  autoAdd: list.autoAdd,
  ownersCanUseOther: list.ownersCanUseOther,
});
export const moveItem = (items, index, by) => {
  const next = [...items];
  const [item] = next.splice(index, 1);
  next.splice(Math.max(0, Math.min(next.length, index + by)), 0, item);
  return next;
};

function MergeDialog({ list, open, onClose, onMerge }) {
  const { t } = useTranslation();
  const [picked, setPicked] = useState([]);
  const [into, setInto] = useState('');
  useEffect(() => {
    if (open) {
      setPicked([]);
      setInto('');
    }
  }, [open]);
  return (
    <Modal open={open} onOpenChange={o => (o ? null : onClose())} title={t('rules.lists.merge')}>
      <p className="mb-3 text-sm text-muted">{t('rules.lists.mergeHint')}</p>
      <div className="mb-3 grid max-h-64 gap-1.5 overflow-y-auto sm:grid-cols-2">
        {list.items.map(i => (
          <label key={i.value} className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={picked.includes(i.value)}
              onChange={e =>
                setPicked(p => (e.target.checked ? [...p, i.value] : p.filter(v => v !== i.value)))
              }
            />
            {i.value} <span className="text-xs text-muted">({i.usedBy})</span>
          </label>
        ))}
      </div>
      <Input
        label={t('rules.lists.keepName')}
        value={into}
        list="merge-into"
        onChange={e => setInto(e.target.value)}
      />
      <datalist id="merge-into">
        {picked.map(v => (
          <option key={v} value={v} />
        ))}
      </datalist>
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          {t('common.cancel')}
        </Button>
        <Button
          disabled={picked.length < 2 || !into.trim()}
          onClick={() => onMerge({ from: picked, into: into.trim() })}
        >
          {t('rules.lists.mergeNow')}
        </Button>
      </div>
    </Modal>
  );
}

export default function ListsPage() {
  const { t } = useTranslation();
  const state = useSettings();
  const editable = useCanEdit();
  const [key, setKey] = useState('unitTypes');
  const [lists, setLists] = useState(null);
  const [adding, setAdding] = useState(null);
  const [renaming, setRenaming] = useState(null);
  const [merging, setMerging] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (state.data) setLists(state.data.lists);
  }, [state.data]);

  const run = async call => {
    setBusy(true);
    try {
      const list = await call();
      setLists(l => ({ ...l, [key]: list }));
      clearListOptions();
      toast.success(t('rules.saved'));
      setBusy(false);
      return true;
    } catch (error) {
      toast.error(getErrorMessage(error));
      setBusy(false);
      return false;
    }
  };
  const list = lists?.[key];
  const save = items => run(() => settingsApi.saveList(key, bodyOf(list, items)));
  const saveOptions = patch => run(() => settingsApi.saveList(key, bodyOf({ ...list, ...patch })));
  const source = i =>
    i.source === 'BUILT_IN'
      ? t('rules.lists.builtIn')
      : t(i.source === 'OTHER' ? 'rules.lists.fromOther' : 'rules.lists.addedBy', {
          name: i.addedBy ?? '—',
        });

  return (
    <>
      <PageTitle title={t('rules.lists.title')} text={t('rules.lists.subtitle')} />
      {!lists ? (
        <Loading state={state} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[16rem_minmax(0,1fr)]">
          <Card className="h-fit p-4">
            <h2 className="mb-2 font-bold text-ink">{t('rules.lists.all')}</h2>
            <ul className="space-y-1">
              {ORDER.map(k => (
                <li key={k}>
                  <button
                    type="button"
                    aria-current={k === key ? 'true' : undefined}
                    onClick={() => setKey(k)}
                    className={cn(
                      'flex w-full items-center justify-between rounded-lg px-3 py-2 text-start text-sm',
                      k === key
                        ? 'border border-primary bg-primary-soft font-semibold'
                        : 'hover:bg-subtle',
                    )}
                  >
                    <span>{t(`rules.lists.names.${k}`)}</span>
                    <span className="text-xs text-muted">{lists[k].items.length}</span>
                  </button>
                </li>
              ))}
            </ul>
          </Card>

          <div className="space-y-4">
            <Card className="p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-bold text-ink">{t(`rules.lists.names.${key}`)}</h2>
                {editable ? (
                  <div className="flex gap-2">
                    <Button onClick={() => setAdding('')} disabled={busy}>
                      <Plus aria-hidden="true" className="size-4" />
                      {t('rules.lists.addItem')}
                    </Button>
                    <Button variant="outline" onClick={() => setMerging(true)} disabled={busy}>
                      {t('rules.lists.merge')}
                    </Button>
                  </div>
                ) : null}
              </div>
              {adding !== null ? (
                <form
                  className="mb-3 flex items-end gap-2"
                  onSubmit={async e => {
                    e.preventDefault();
                    if (await save([...list.items, { value: adding.trim() }])) setAdding(null);
                  }}
                >
                  <Input
                    label={t('rules.lists.newItem')}
                    autoFocus
                    maxLength={50}
                    value={adding}
                    onChange={e => setAdding(e.target.value)}
                    className="flex-1"
                  />
                  <Button type="submit" loading={busy} disabled={!adding.trim()}>
                    {t('common.save')}
                  </Button>
                  <Button variant="outline" onClick={() => setAdding(null)}>
                    {t('common.cancel')}
                  </Button>
                </form>
              ) : null}
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-line text-xs text-muted">
                      <th className="w-16 py-2" aria-label={t('rules.lists.order')} />
                      <th className="py-2 text-start font-semibold">{t('rules.lists.item')}</th>
                      <th className="py-2 text-start font-semibold">{t('rules.lists.source')}</th>
                      <th className="py-2 text-start font-semibold">{t('rules.lists.usedBy')}</th>
                      <th className="py-2 text-start font-semibold">{t('rules.lists.shown')}</th>
                      <th className="py-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {list.items.map((item, index) => (
                      <tr key={item.value} className="border-b border-line">
                        <td className="py-2">
                          {editable ? (
                            <span className="flex">
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                aria-label={t('rules.lists.up', { name: item.value })}
                                disabled={busy || index === 0}
                                onClick={() => save(moveItem(list.items, index, -1))}
                              >
                                <ArrowUp aria-hidden="true" className="size-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                aria-label={t('rules.lists.down', { name: item.value })}
                                disabled={busy || index === list.items.length - 1}
                                onClick={() => save(moveItem(list.items, index, 1))}
                              >
                                <ArrowDown aria-hidden="true" className="size-4" />
                              </Button>
                            </span>
                          ) : null}
                        </td>
                        <td className="py-2 font-semibold text-ink">
                          {renaming?.from === item.value ? (
                            <form
                              className="flex gap-1"
                              onSubmit={async e => {
                                e.preventDefault();
                                const ok = await run(() =>
                                  settingsApi.merge(key, {
                                    from: [item.value],
                                    into: renaming.to.trim(),
                                  }),
                                );
                                if (ok) setRenaming(null);
                              }}
                            >
                              <Input
                                aria-label={t('rules.lists.rename', { name: item.value })}
                                autoFocus
                                maxLength={50}
                                value={renaming.to}
                                onChange={e => setRenaming(r => ({ ...r, to: e.target.value }))}
                              />
                              <Button type="submit" size="sm" disabled={!renaming.to.trim()}>
                                {t('common.save')}
                              </Button>
                            </form>
                          ) : (
                            item.value
                          )}
                        </td>
                        <td className="py-2 text-muted">{source(item)}</td>
                        <td className="py-2">{item.usedBy}</td>
                        <td className="py-2">
                          <Switch
                            aria-label={t('rules.lists.show', { name: item.value })}
                            checked={!item.hidden}
                            disabled={!editable || busy}
                            onCheckedChange={on =>
                              save(list.items.map(i => (i === item ? { ...i, hidden: !on } : i)))
                            }
                          />
                        </td>
                        <td className="py-2 text-end">
                          {editable ? (
                            <span className="flex justify-end">
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                aria-label={t('rules.lists.rename', { name: item.value })}
                                onClick={() => setRenaming({ from: item.value, to: item.value })}
                              >
                                <Pencil aria-hidden="true" className="size-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                aria-label={t('rules.lists.delete', { name: item.value })}
                                disabled={busy || item.usedBy > 0}
                                title={item.usedBy > 0 ? t('rules.lists.inUse') : undefined}
                                onClick={() => save(list.items.filter(i => i !== item))}
                              >
                                <Trash2 aria-hidden="true" className="size-4" />
                              </Button>
                            </span>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-2 text-xs text-muted">
                {t('rules.lists.orderHint')} · {t('rules.lists.inUse')}
              </p>
            </Card>

            <Card className="p-5">
              <h2 className="mb-1 text-lg font-bold text-ink">{t('rules.lists.otherRules')}</h2>
              <ToggleRow
                id="o-show"
                title={t('rules.lists.showOther')}
                checked={list.showOther}
                disabled={!editable || busy}
                onChange={v => saveOptions({ showOther: v })}
              />
              <ToggleRow
                id="o-auto"
                title={t('rules.lists.autoAdd')}
                hint={t('rules.lists.autoAddHint')}
                checked={list.autoAdd}
                disabled={!editable || busy}
                onChange={v => saveOptions({ autoAdd: v })}
              />
              <ToggleRow
                id="o-owners"
                title={t('rules.lists.ownersOther')}
                hint={`${t('rules.lists.ownersOtherHint')} · ${t('rules.notUsedYet')}`}
                checked={list.ownersCanUseOther}
                disabled={!editable || busy}
                onChange={v => saveOptions({ ownersCanUseOther: v })}
              />
              <p className="mt-2 text-xs text-muted">{t('rules.lists.everyDropdown')}</p>
            </Card>
          </div>
          <MergeDialog
            list={list}
            open={merging}
            onClose={() => setMerging(false)}
            onMerge={async body => {
              if (await run(() => settingsApi.merge(key, body))) setMerging(false);
            }}
          />
        </div>
      )}
    </>
  );
}
