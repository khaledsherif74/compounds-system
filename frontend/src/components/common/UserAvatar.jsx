import { cn } from '@/utils/cn';
import { fileUrl } from '@/utils/files';

const TONES = [
  'bg-primary-soft text-primary-ink',
  'bg-accent-soft text-accent-ink',
  'bg-info-soft text-info-fg',
  'bg-warning-soft text-warning-fg',
  'bg-success-soft text-success-fg',
];

const SIZES = { sm: 'size-7 text-xs', md: 'size-9 text-sm', lg: 'size-14 text-lg' };

const firstChar = value => Array.from(value ?? '')[0] ?? '';

const toneFor = seed => {
  const hash = Array.from(seed ?? '').reduce((sum, char) => sum + char.charCodeAt(0), 0);
  return TONES[hash % TONES.length];
};

export function UserAvatar({ user, size = 'md', className }) {
  const initials = `${firstChar(user?.firstName)}${firstChar(user?.lastName)}`.toUpperCase();
  if (user?.photo) {
    return (
      <img
        src={fileUrl(user.photo)}
        alt=""
        aria-hidden="true"
        className={cn('shrink-0 rounded-full object-cover', SIZES[size], className)}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full font-semibold',
        toneFor(user?.id ?? user?.username),
        SIZES[size],
        className,
      )}
    >
      {initials || '?'}
    </span>
  );
}
