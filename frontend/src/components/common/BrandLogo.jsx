import { useTranslation } from 'react-i18next';
import { logoFor } from '@/config/brand';
import { cn } from '@/utils/cn';

export function BrandLogo({ collapsed = false, inverted = false, label, className }) {
  const { t } = useTranslation();
  const name = label || t('app.name');
  return (
    <div className={cn('flex items-center gap-3', className)}>
      <img
        src={logoFor()}
        alt={collapsed ? name : ''}
        className="size-10 shrink-0 rounded-full"
      />
      {collapsed ? null : (
        <span
          className={cn(
            'line-clamp-2 min-w-0 break-words text-sm font-semibold leading-tight',
            inverted ? 'text-white' : 'text-ink',
          )}
          title={name}
        >
          {name}
        </span>
      )}
    </div>
  );
}
