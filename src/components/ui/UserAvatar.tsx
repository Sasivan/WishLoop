import { useEffect, useState } from 'react';
import {
  parseDiceBearAvatar,
  resolveAvatarSrc,
  resolveAvatarSrcAsync,
} from '../../utils/avatar';

export type UserAvatarSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

interface UserAvatarProps {
  name?: string;
  photoUrl?: string | null;
  size?: UserAvatarSize;
  shape?: 'circle' | 'rounded';
  accent?: boolean;
  className?: string;
  alt?: string;
}

const SIZE_CLASSES: Record<UserAvatarSize, string> = {
  xs: 'w-6 h-6 text-[10px]',
  sm: 'w-7 h-7 text-[11px]',
  md: 'w-8 h-8 text-xs',
  lg: 'w-14 h-14 text-lg',
  xl: 'w-16 h-16 text-xl',
};

export function UserAvatar({
  name = 'Member',
  photoUrl,
  size = 'md',
  shape = 'rounded',
  accent = false,
  className = '',
  alt,
}: UserAvatarProps) {
  const syncSrc = resolveAvatarSrc(photoUrl);
  const [asyncSrc, setAsyncSrc] = useState<string>('');

  useEffect(() => {
    if (syncSrc || !parseDiceBearAvatar(photoUrl)) {
      setAsyncSrc('');
      return;
    }
    let cancelled = false;
    void resolveAvatarSrcAsync(photoUrl).then((uri) => {
      if (!cancelled && uri) setAsyncSrc(uri);
    });
    return () => {
      cancelled = true;
    };
  }, [photoUrl, syncSrc]);

  const resolvedSrc = syncSrc || asyncSrc;
  const initial = (name.trim().charAt(0) || '?').toUpperCase();
  const radiusClass =
    shape === 'circle'
      ? 'rounded-full'
      : size === 'lg' || size === 'xl'
      ? 'rounded-2xl'
      : 'rounded-lg';

  if (resolvedSrc) {
    return (
      <img
        src={resolvedSrc}
        alt={alt || name}
        referrerPolicy="no-referrer"
        decoding="async"
        className={`${SIZE_CLASSES[size]} ${radiusClass} object-cover border border-zinc-200 dark:border-white/15 bg-zinc-100 dark:bg-[#141418] shrink-0 ${className}`}
      />
    );
  }

  return (
    <span
      aria-label={alt || name}
      className={`${SIZE_CLASSES[size]} ${radiusClass} inline-flex items-center justify-center font-semibold shrink-0 select-none ${
        accent
          ? 'bg-[#FF2469] text-white'
          : 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900'
      } ${className}`}
    >
      {initial}
    </span>
  );
}
