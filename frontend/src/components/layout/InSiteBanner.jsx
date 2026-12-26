import { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import toast from 'react-hot-toast';
import { Trans, useTranslation } from 'react-i18next';
import { useDispatch, useSelector } from 'react-redux';
import { authApi } from '@/api/auth.api';
import { refreshMe } from '@/store/auth.slice';
import { selectCurrentUser } from '@/store/selectors';
import { getErrorMessage } from '@/utils/apiError';
import { cn } from '@/utils/cn';
import { adminUrl } from '@/utils/siteHost';
import { getViewMode, hasChosenViewMode, setViewMode } from '@/utils/viewMode';

export function InSiteBanner() {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const user = useSelector(selectCurrentUser);
  const [mode, setMode] = useState(getViewMode);
  const inSite = Boolean(user?.isSystemAdmin && user.site);
  const canEdit = user?.adminLevel !== 'SUPPORT';

  useEffect(() => {
    if (!inSite || hasChosenViewMode()) return;
    setViewMode('view');
    authApi.viewMode('view').catch(() => {});
  }, [inSite]);

  if (!inSite) return null;

  const choose = async next => {
    if (next === mode) return;
    setViewMode(next);
    setMode(next);
    try {
      await authApi.viewMode(next);
      await dispatch(refreshMe()).unwrap();
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 bg-[#3C3489] px-4 py-2.5 text-white sm:px-7">
      <span className="flex items-center gap-2.5 text-sm font-bold">
        <ShieldCheck aria-hidden="true" className="size-[18px]" />
        <span>
          <Trans
            i18nKey="adminBanner.youAreIn"
            values={{ site: user.site.name }}
            components={{ b: <b /> }}
          />
        </span>
      </span>
      <span className="flex flex-wrap items-center gap-2.5">
        <span
          role="group"
          aria-label={t('adminBanner.mode')}
          className="inline-flex rounded-xl bg-white/15 p-[3px]"
        >
          {(canEdit ? ['view', 'edit'] : ['view']).map(value => (
            <button
              key={value}
              type="button"
              aria-pressed={mode === value}
              onClick={() => choose(value)}
              className={cn(
                'min-h-[38px] rounded-[10px] px-3.5 text-[13px]',
                mode === value ? 'bg-white font-extrabold text-[#3C3489]' : 'font-bold text-white',
              )}
            >
              {t(`adminBanner.${value}`)}
            </button>
          ))}
        </span>
        <a
          href={adminUrl()}
          className="inline-flex min-h-[44px] items-center text-sm font-bold text-white underline"
        >
          {t('adminBanner.back')}
        </a>
      </span>
    </div>
  );
}
