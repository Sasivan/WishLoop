import type { FC, ImgHTMLAttributes } from 'react';

export interface WishLoopLogoProps extends Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'> {
  theme?: 'light' | 'dark' | 'auto';
  variant?: 'symbol' | 'full';
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl' | 'full';
  square?: boolean;
  showWordmark?: boolean;
  wordmarkClassName?: string;
  imageClassName?: string;
}

const SIZE_MAP = {
  xs: {
    wide: 'h-4 w-auto',
    square: 'w-4 h-4',
    text: 'text-xs',
  },
  sm: {
    wide: 'h-6 w-auto',
    square: 'w-6 h-6',
    text: 'text-sm',
  },
  md: {
    wide: 'h-7 w-auto',
    square: 'w-7 h-7',
    text: 'text-base',
  },
  lg: {
    wide: 'h-9 w-auto',
    square: 'w-9 h-9',
    text: 'text-lg',
  },
  xl: {
    wide: 'h-14 w-auto',
    square: 'w-14 h-14',
    text: 'text-xl',
  },
  '2xl': {
    wide: 'h-20 w-auto',
    square: 'w-20 h-20',
    text: 'text-2xl',
  },
  full: {
    wide: 'w-full h-auto',
    square: 'w-full h-full',
    text: 'text-2xl',
  },
};

export const WishLoopLogo: FC<WishLoopLogoProps> = ({
  theme = 'auto',
  variant = 'symbol',
  size = 'md',
  square = false,
  showWordmark = false,
  wordmarkClassName = '',
  imageClassName = '',
  className = '',
  alt = 'WishLoop',
  ...rest
}) => {
  const sizeConfig = SIZE_MAP[size] || SIZE_MAP.md;
  const imgClass = square ? sizeConfig.square : sizeConfig.wide;

  const darkSrc = square
    ? '/assets/brand/wishloop_logo_dark_square_trans.png'
    : '/assets/brand/wishloop_logo_dark_symbol_trans.png';

  const lightSrc = square
    ? '/assets/brand/wishloop_logo_light_square_trans.png'
    : '/assets/brand/wishloop_logo_light_symbol_trans.png';

  // Luminous brightness styling matching reference: radiant star nucleus, crimson/coral loop, high contrast
  const darkImageStyle = 'brightness-110 contrast-105 drop-shadow-[0_0_8px_rgba(255,36,105,0.4)]';
  const lightImageStyle = 'brightness-95 contrast-105 drop-shadow-[0_0_4px_rgba(255,36,105,0.2)]';

  const renderImages = () => {
    if (theme === 'dark') {
      return (
        <img
          src={darkSrc}
          alt={alt}
          decoding="async"
          className={`${imgClass} object-contain shrink-0 ${darkImageStyle} ${imageClassName}`}
          {...rest}
        />
      );
    }
    if (theme === 'light') {
      return (
        <img
          src={lightSrc}
          alt={alt}
          decoding="async"
          className={`${imgClass} object-contain shrink-0 ${lightImageStyle} ${imageClassName}`}
          {...rest}
        />
      );
    }

    // Auto: Seamless CSS toggle for dark and light mode
    return (
      <>
        <img
          src={lightSrc}
          alt={alt}
          decoding="async"
          className={`${imgClass} object-contain shrink-0 dark:hidden ${lightImageStyle} ${imageClassName}`}
          {...rest}
        />
        <img
          src={darkSrc}
          alt={alt}
          decoding="async"
          className={`${imgClass} object-contain shrink-0 hidden dark:block ${darkImageStyle} ${imageClassName}`}
          {...rest}
        />
      </>
    );
  };

  if (!showWordmark) {
    return <span className={`inline-flex items-center justify-center shrink-0 ${className}`}>{renderImages()}</span>;
  }

  return (
    <span className={`inline-flex items-center gap-2.5 shrink-0 ${className}`}>
      {renderImages()}
      <span
        className={`font-display font-bold uppercase tracking-tight text-zinc-900 dark:text-white select-none ${sizeConfig.text} ${wordmarkClassName}`}
      >
        WISHLOOP
      </span>
    </span>
  );
};
