import { type ButtonHTMLAttributes, type ReactNode } from 'react';
import {
  BarChart3,
  Code2,
  FolderOpen,
  Image as ImageIcon,
  MessageSquare,
  MessagesSquare,
  Search,
  Smile,
  Ticket,
  Type,
  X,
} from 'lucide-react';
import type { HomeBlockType } from '../home/homeCanvasTypes';

/**
 * Single canonical icon map shared across Home canvas, Add popup,
 * Block Studio modal, and empty starter cards.
 */
export const BLOCK_TYPE_ICONS: Record<
  HomeBlockType,
  React.ComponentType<{ className?: string }>
> = {
  text: Type,
  code: Code2,
  emoji: Smile,
  sticker: Ticket,
  visual: ImageIcon,
  insight: BarChart3,
  item: FolderOpen,
  conversation: MessageSquare,
  live_chat: MessagesSquare,
};

/* -------------------------------------------------------------------------- */
/* Color contrast helpers (eliminates illegible card color combinations)       */
/* -------------------------------------------------------------------------- */

export function parseHexColor(input?: string): [number, number, number] | null {
  if (!input) return null;
  const clean = input.trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(clean)) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ];
  }
  if (/^[0-9a-f]{6}$/i.test(clean)) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  return null;
}

export function relativeLuminance(hex?: string): number | null {
  const rgb = parseHexColor(hex);
  if (!rgb) return null;
  const toLinear = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const [r, g, b] = rgb;
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export function contrastRatio(hexA?: string, hexB?: string): number | null {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  if (lumA === null || lumB === null) return null;
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

export function isHexColorDark(hex?: string): boolean {
  const lum = relativeLuminance(hex);
  if (lum === null) return false;
  return lum < 0.42;
}

export function contrastInkForHex(hex?: string): '#FFFFFF' | '#18181B' {
  return isHexColorDark(hex) ? '#FFFFFF' : '#18181B';
}

export interface SurfaceInkTokens {
  isDark: boolean;
  heading: string;
  body: string;
  muted: string;
  divider: string;
  subtleSurface: string;
}

export function resolveSurfaceInk(
  bgHex: string | undefined,
  fallbackDark: boolean
): SurfaceInkTokens {
  const isDark = bgHex && parseHexColor(bgHex) ? isHexColorDark(bgHex) : fallbackDark;
  if (isDark) {
    return {
      isDark: true,
      heading: '#FFFFFF',
      body: '#E4E4E7',
      muted: '#A1A1AA',
      divider: 'rgba(255,255,255,0.12)',
      subtleSurface: 'rgba(255,255,255,0.06)',
    };
  }
  return {
    isDark: false,
    heading: '#18181B',
    body: '#3F3F46',
    muted: '#71717A',
    divider: 'rgba(24,24,27,0.10)',
    subtleSurface: 'rgba(24,24,27,0.04)',
  };
}

/* -------------------------------------------------------------------------- */
/* Universal Workspace UI Primitives                                           */
/* -------------------------------------------------------------------------- */

export type IconButtonSize = 'xs' | 'sm' | 'md';
export type IconButtonTone = 'default' | 'ghost' | 'active' | 'primary' | 'danger';

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  size?: IconButtonSize;
  tone?: IconButtonTone;
  label: string;
  children: ReactNode;
}

const ICON_BTN_SIZE: Record<IconButtonSize, string> = {
  xs: 'w-6 h-6 rounded-md',
  sm: 'w-7 h-7 rounded-lg',
  md: 'w-8 h-8 rounded-lg',
};

const ICON_BTN_TONE: Record<IconButtonTone, string> = {
  default:
    'border border-zinc-200 dark:border-white/12 bg-white dark:bg-[#0D0D10] text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-50 dark:hover:bg-white/10',
  ghost:
    'border border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10',
  active:
    'border border-[#FF2469]/45 bg-rose-50/80 dark:bg-[#FF2469]/15 text-[#E11D58] dark:text-[#FF5C8D]',
  primary: 'border border-transparent bg-[#FF2469] text-white hover:bg-[#E11D58]',
  danger:
    'border border-transparent text-zinc-500 dark:text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/15',
};

export function IconButton({
  size = 'sm',
  tone = 'default',
  label,
  className = '',
  type = 'button',
  title,
  children,
  ...rest
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={title ?? label}
      className={`inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:opacity-35 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF2469]/45 ${ICON_BTN_SIZE[size]} ${ICON_BTN_TONE[tone]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

export interface SegmentedOption<T extends string> {
  id: T;
  label?: string;
  title?: string;
  icon?: React.ComponentType<{ className?: string }>;
}

interface SegmentedControlProps<T extends string> {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (next: T) => void;
  size?: 'xs' | 'sm';
  ariaLabel: string;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  size = 'sm',
  ariaLabel,
}: SegmentedControlProps<T>) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className="inline-flex items-center p-0.5 rounded-lg border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-[#0D0D10] shrink-0"
    >
      {options.map((opt) => {
        const Icon = opt.icon;
        const active = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            title={opt.title || opt.label}
            aria-label={opt.title || opt.label || opt.id}
            aria-pressed={active}
            onClick={() => onChange(opt.id)}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF2469]/45 ${
              size === 'xs'
                ? opt.label
                  ? 'h-6 px-2 text-[11px]'
                  : 'w-6 h-6'
                : opt.label
                ? 'h-7 px-2.5 text-xs'
                : 'w-7 h-6'
            } ${
              active
                ? 'bg-white dark:bg-white/15 text-zinc-900 dark:text-white shadow-xs'
                : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-white'
            }`}
          >
            {Icon && <Icon className="w-3.5 h-3.5 shrink-0" />}
            {opt.label && <span>{opt.label}</span>}
          </button>
        );
      })}
    </div>
  );
}

interface SearchInputProps {
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  size?: 'sm' | 'md';
  autoFocus?: boolean;
  className?: string;
}

export function SearchInput({
  value,
  onChange,
  placeholder = 'Search...',
  ariaLabel = 'Search',
  size = 'sm',
  autoFocus = false,
  className = '',
}: SearchInputProps) {
  return (
    <div className={`relative ${className}`}>
      <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
      <input
        type="text"
        value={value}
        autoFocus={autoFocus}
        aria-label={ariaLabel}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && value) {
            e.stopPropagation();
            onChange('');
          }
        }}
        placeholder={placeholder}
        className={`w-full rounded-lg border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-[#111116] text-xs text-zinc-900 dark:text-white placeholder:text-zinc-400 focus:outline-none focus:border-[#FF2469] ${
          size === 'md' ? 'h-9 pl-8 pr-7' : 'h-8 pl-8 pr-7'
        }`}
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="Clear search"
          title="Clear search"
          className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 rounded flex items-center justify-center text-zinc-400 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
        >
          <X className="w-3 h-3" />
        </button>
      )}
    </div>
  );
}

interface PageHeaderBarProps {
  title: string;
  subtitle?: ReactNode;
  right?: ReactNode;
  className?: string;
}

export function PageHeaderBar({ title, subtitle, right, className = '' }: PageHeaderBarProps) {
  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#080808] ${className}`}
    >
      <div className="min-w-0">
        <h1 className="text-base font-semibold tracking-tight text-zinc-900 dark:text-white truncate">
          {title}
        </h1>
        {subtitle && (
          <div className="text-[11px] text-zinc-400 font-mono tabular-nums truncate">
            {subtitle}
          </div>
        )}
      </div>
      {right && <div className="flex flex-wrap items-center gap-2 shrink-0">{right}</div>}
    </div>
  );
}

interface EmptyCardSlotProps {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryLabel?: string;
  onSecondaryAction?: () => void;
  compact?: boolean;
  darkSurface?: boolean;
}

export function EmptyCardSlot({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
  secondaryLabel,
  onSecondaryAction,
  compact = false,
  darkSurface = false,
}: EmptyCardSlotProps) {
  return (
    <div
      className={`h-full w-full flex flex-col items-center justify-center text-center gap-2 ${
        compact ? 'p-3' : 'p-5'
      } ${darkSurface ? 'text-zinc-200' : 'text-zinc-700 dark:text-zinc-200'}`}
    >
      <div
        className={`rounded-xl border border-dashed flex items-center justify-center shrink-0 ${
          compact ? 'w-8 h-8' : 'w-10 h-10'
        } ${
          darkSurface
            ? 'border-white/25 bg-white/8 text-zinc-200'
            : 'border-zinc-300 dark:border-white/20 bg-zinc-50 dark:bg-white/5 text-zinc-400'
        }`}
      >
        <Icon className={compact ? 'w-4 h-4' : 'w-4.5 h-4.5'} />
      </div>
      <div className="space-y-0.5 max-w-[260px]">
        <div
          className={`font-semibold tracking-tight ${compact ? 'text-xs' : 'text-sm'} ${
            darkSurface ? 'text-white' : 'text-zinc-900 dark:text-white'
          }`}
        >
          {title}
        </div>
        <p
          className={`leading-relaxed ${compact ? 'text-[11px]' : 'text-xs'} ${
            darkSurface ? 'text-zinc-400' : 'text-zinc-500 dark:text-zinc-400'
          }`}
        >
          {description}
        </p>
      </div>
      {(actionLabel || secondaryLabel) && (
        <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1">
          {actionLabel && onAction && (
            <button
              type="button"
              onClick={onAction}
              className={`rounded-lg bg-[#FF2469] text-white font-semibold hover:bg-[#E11D58] transition-colors cursor-pointer whitespace-nowrap ${
                compact ? 'h-7 px-2.5 text-[11px]' : 'h-8 px-3 text-xs'
              }`}
            >
              {actionLabel}
            </button>
          )}
          {secondaryLabel && onSecondaryAction && (
            <button
              type="button"
              onClick={onSecondaryAction}
              className={`rounded-lg border font-medium transition-colors cursor-pointer whitespace-nowrap ${
                compact ? 'h-7 px-2.5 text-[11px]' : 'h-8 px-3 text-xs'
              } ${
                darkSurface
                  ? 'border-white/20 text-zinc-200 hover:bg-white/10'
                  : 'border-zinc-200 dark:border-white/15 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10'
              }`}
            >
              {secondaryLabel}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
