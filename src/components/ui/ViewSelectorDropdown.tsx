import { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';

export interface ViewSelectorOption<T extends string> {
  id: T;
  label: string;
  description?: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface ViewSelectorDropdownProps<T extends string> {
  options: ViewSelectorOption<T>[];
  value: T;
  onChange: (next: T) => void;
  onReselect?: (id: T) => boolean | void;
  ariaLabel?: string;
  align?: 'left' | 'right';
  size?: 'sm' | 'md';
  showLabel?: boolean;
  className?: string;
}

export function ViewSelectorDropdown<T extends string>({
  options,
  value,
  onChange,
  onReselect,
  ariaLabel = 'Change view layout',
  align = 'right',
  size = 'sm',
  showLabel = false,
  className = '',
}: ViewSelectorDropdownProps<T>) {
  const [open, setOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const menuId = useId();

  const current = options.find((o) => o.id === value) || options[0];
  const ActiveIcon = current?.icon;

  useEffect(() => {
    if (!open) return;
    const idx = Math.max(0, options.findIndex((o) => o.id === value));
    setActiveIdx(idx);
    const timer = window.setTimeout(() => {
      const items = menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]');
      items?.[idx]?.focus();
    }, 0);
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, options, value]);

  if (!current || options.length === 0) return null;

  const focusItem = (idx: number) => {
    const clamped = ((idx % options.length) + options.length) % options.length;
    setActiveIdx(clamped);
    const items = menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]');
    items?.[clamped]?.focus();
  };

  const handleSelect = (next: T) => {
    if (next === value && onReselect) {
      const keepOpen = onReselect(next);
      if (keepOpen) return;
    } else {
      onChange(next);
    }
    setOpen(false);
    triggerRef.current?.focus();
  };

  return (
    <div ref={rootRef} className={`relative inline-flex ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            setOpen(true);
          }
        }}
        title={`View: ${current.label}`}
        aria-label={`${ariaLabel}: ${current.label}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        className={`inline-flex items-center justify-center gap-1 rounded-lg border transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF2469]/45 ${
          size === 'md' ? 'h-8 px-2.5 text-xs' : 'h-7 px-2 text-xs'
        } ${
          open
            ? 'border-[#FF2469]/60 bg-rose-50/70 dark:bg-[#FF2469]/15 text-[#E11D58] dark:text-[#FF5C8D]'
            : 'border-zinc-200 dark:border-white/12 bg-white dark:bg-[#0D0D10] text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-50 dark:hover:bg-white/10'
        }`}
      >
        {ActiveIcon && <ActiveIcon className="w-3.5 h-3.5 shrink-0" />}
        {showLabel && (
          <>
            <span className="font-medium whitespace-nowrap">{current.label}</span>
            <ChevronDown
              className={`w-3 h-3 opacity-70 transition-transform duration-150 motion-reduce:transition-none shrink-0 ${
                open ? 'rotate-180' : ''
              }`}
            />
          </>
        )}
      </button>

      {open && (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label={ariaLabel}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              focusItem(activeIdx + 1);
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              focusItem(activeIdx - 1);
            } else if (e.key === 'Home') {
              e.preventDefault();
              focusItem(0);
            } else if (e.key === 'End') {
              e.preventDefault();
              focusItem(options.length - 1);
            }
          }}
          className={`absolute top-full mt-1.5 z-50 min-w-[168px] rounded-xl border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0E0E13] shadow-xl p-1 ${
            align === 'left' ? 'left-0' : 'right-0'
          }`}
        >
          {options.map((opt, idx) => {
            const Icon = opt.icon;
            const active = opt.id === value;
            return (
              <button
                key={opt.id}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                onMouseEnter={() => setActiveIdx(idx)}
                onClick={() => handleSelect(opt.id)}
                className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-lg text-left text-xs transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF2469]/45 ${
                  active
                    ? 'bg-zinc-100 dark:bg-white/10 text-zinc-900 dark:text-white font-medium'
                    : 'text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-white/[0.06] hover:text-zinc-900 dark:hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Icon
                    className={`w-3.5 h-3.5 shrink-0 ${
                      active ? 'text-[#FF2469]' : 'text-zinc-400'
                    }`}
                  />
                  <span className="min-w-0">
                    <span className="block truncate">{opt.label}</span>
                    {opt.description && (
                      <span className="block text-[10px] font-normal text-zinc-400 truncate">
                        {opt.description}
                      </span>
                    )}
                  </span>
                </span>
                {active && <Check className="w-3.5 h-3.5 text-[#FF2469] shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
