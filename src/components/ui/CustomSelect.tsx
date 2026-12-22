import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
  description?: string;
  dotClass?: string;
}

interface CustomSelectProps<T extends string = string> {
  value: T;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  ariaLabel?: string;
  id?: string;
  icon?: ReactNode;
  placeholder?: string;
  align?: 'left' | 'right';
  size?: 'sm' | 'md';
  fullWidth?: boolean;
  iconOnly?: boolean;
  compact?: boolean;
  className?: string;
}

interface MenuPosition {
  top: number;
  left: number;
  minWidth: number;
  maxHeight: number;
  openUpward: boolean;
}

export function CustomSelect<T extends string = string>({
  value,
  options,
  onChange,
  ariaLabel,
  id,
  icon,
  placeholder = 'Select...',
  align = 'left',
  size = 'sm',
  fullWidth = false,
  iconOnly = false,
  compact = false,
  className = '',
}: CustomSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<MenuPosition | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const generatedId = useId();
  const listboxId = `${id || generatedId}-listbox`;

  const selected = options.find((o) => o.value === value);

  const computePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 8;

    const estimatedMenuWidth = Math.min(280, Math.max(rect.width, 176));
    const spaceBelow = vh - rect.bottom - margin;
    const spaceAbove = rect.top - margin;
    const openUpward = spaceBelow < 210 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(120, Math.min(256, openUpward ? spaceAbove : spaceBelow));

    let left = align === 'right' ? rect.right - estimatedMenuWidth : rect.left;
    if (left + estimatedMenuWidth > vw - margin) {
      left = vw - estimatedMenuWidth - margin;
    }
    if (left < margin) {
      left = margin;
    }

    const top = openUpward ? rect.top - 6 : rect.bottom + 6;
    setPos({
      top,
      left,
      minWidth: Math.min(rect.width, vw - margin * 2),
      maxHeight,
      openUpward,
    });
  }, [align]);

  useLayoutEffect(() => {
    if (!open) return;
    computePosition();
    const handleRelayout = () => computePosition();
    window.addEventListener('resize', handleRelayout);
    window.addEventListener('scroll', handleRelayout, true);
    return () => {
      window.removeEventListener('resize', handleRelayout);
      window.removeEventListener('scroll', handleRelayout, true);
    };
  }, [open, computePosition]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current &&
        !triggerRef.current.contains(target) &&
        (!menuRef.current || !menuRef.current.contains(target))
      ) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const heightCls =
    size === 'md'
      ? 'min-h-[38px] px-3 py-2 text-xs sm:text-sm'
      : 'min-h-[32px] px-2.5 py-1 text-xs';

  const menuPortal =
    typeof document !== 'undefined'
      ? createPortal(
          <AnimatePresence>
            {open && pos && (
              <motion.div
                ref={menuRef}
                id={listboxId}
                role="listbox"
                data-portal-dropdown="true"
                style={{
                  position: 'fixed',
                  top: pos.openUpward ? undefined : pos.top,
                  bottom: pos.openUpward ? window.innerHeight - pos.top : undefined,
                  left: pos.left,
                  minWidth: pos.minWidth,
                  maxWidth: Math.min(280, window.innerWidth - 16),
                  maxHeight: pos.maxHeight,
                }}
                initial={{ opacity: 0, y: pos.openUpward ? 4 : -4, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: pos.openUpward ? 4 : -4, scale: 0.98 }}
                transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
                className="z-[90] overflow-y-auto saasto-scrollbar rounded-xl border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0C0C10] shadow-xl shadow-black/15 dark:shadow-black/70 p-1.5"
              >
                {options.map((option) => {
                  const isSelected = option.value === value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onClick={() => {
                        onChange(option.value);
                        setOpen(false);
                      }}
                      className={`w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-lg text-left text-xs transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-rose-50/90 dark:bg-[#FF2469]/15 text-[#E11D58] dark:text-[#FF4081] font-semibold'
                          : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/8 hover:text-zinc-900 dark:hover:text-white'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        {option.dotClass && (
                          <span
                            className={`w-1.5 h-1.5 rounded-full shrink-0 ${option.dotClass}`}
                          />
                        )}
                        <span className="min-w-0">
                          <span className="block truncate">{option.label}</span>
                          {option.description && (
                            <span className="block text-[11px] font-normal text-zinc-500 dark:text-zinc-400 truncate">
                              {option.description}
                            </span>
                          )}
                        </span>
                      </span>
                      {isSelected && <Check className="w-3.5 h-3.5 shrink-0 text-[#FF2469]" />}
                    </button>
                  );
                })}
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )
      : null;

  return (
    <div className={`relative ${fullWidth ? 'w-full' : 'inline-block'} ${className}`}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        onClick={() => setOpen((o) => !o)}
        title={selected ? selected.label : ariaLabel}
        className={
          iconOnly
            ? `w-7 h-7 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
                open
                  ? 'border-[#FF2469] text-[#E11D58] dark:text-[#FF4081] bg-rose-50/70 dark:bg-[#FF2469]/15'
                  : 'border-zinc-200/80 dark:border-white/12 text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/10'
              }`
            : `group flex items-center justify-between gap-1.5 ${
                fullWidth ? 'w-full' : compact ? 'min-w-[80px]' : 'min-w-[116px]'
              } ${heightCls} font-medium rounded-lg border transition-colors cursor-pointer select-none whitespace-nowrap ${
                open
                  ? 'border-[#FF2469] ring-2 ring-[#FF2469]/20 bg-white dark:bg-[#111115] text-zinc-900 dark:text-white'
                  : 'border-zinc-200 dark:border-white/12 bg-white dark:bg-[#0B0B0E] text-zinc-800 dark:text-zinc-200 hover:border-zinc-300 dark:hover:border-white/25 hover:bg-zinc-50/70 dark:hover:bg-[#121216]'
              }`
        }
      >
        {iconOnly ? (
          icon || <ChevronDown className="w-3.5 h-3.5" />
        ) : (
          <>
            <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
              {icon && <span className="text-zinc-400 dark:text-zinc-500 shrink-0">{icon}</span>}
              {selected?.dotClass && (
                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${selected.dotClass}`} />
              )}
              <span className="truncate">{selected ? selected.label : placeholder}</span>
            </span>
            {!compact && (
              <ChevronDown
                className={`w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500 shrink-0 transition-transform duration-150 ${
                  open ? 'rotate-180 text-[#FF2469]' : ''
                }`}
              />
            )}
          </>
        )}
      </button>
      {menuPortal}
    </div>
  );
}
