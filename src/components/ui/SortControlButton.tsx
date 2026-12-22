import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Check } from 'lucide-react';
import type { SortFieldOption, SortState } from '../../utils/sortEngine';

interface SortControlButtonProps<K extends string> {
  state: SortState<K>;
  fields: readonly SortFieldOption<K>[];
  onChange: (next: SortState<K>) => void;
  compact?: boolean;
  className?: string;
  align?: 'left' | 'right';
}

export function SortControlButton<K extends string>({
  state,
  fields,
  onChange,
  compact = false,
  className = '',
  align = 'right',
}: SortControlButtonProps<K>) {
  const [menuOpen, setMenuOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  const activeField = fields.find((f) => f.id === state.field) || fields[0];
  const isSorted = state.direction !== 'default';

  const DirectionIcon =
    state.direction === 'asc'
      ? ArrowUp
      : state.direction === 'desc'
      ? ArrowDown
      : ArrowUpDown;

  const directionLabel =
    state.direction === 'asc'
      ? 'Ascending'
      : state.direction === 'desc'
      ? 'Descending'
      : 'Default order';

  const nextActionLabel =
    state.direction === 'default'
      ? 'Choose sort field'
      : state.direction === 'asc'
      ? 'Ascending'
      : 'Descending';

  const titleText = activeField
    ? `Sort by ${activeField.label}: ${directionLabel}`
    : `Sort: ${nextActionLabel}`;

  const heightCls = compact ? 'h-7' : 'h-8';

  return (
    <div ref={rootRef} className={`relative inline-flex items-center shrink-0 ${className}`}>
      <button
        type="button"
        onClick={() => setMenuOpen((v) => !v)}
        title={`${titleText} (Click to choose field & direction)`}
        aria-label={titleText}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        aria-pressed={isSorted}
        className={`inline-flex items-center justify-center rounded-lg border transition-colors cursor-pointer ${heightCls} ${
          compact ? 'w-7 px-0' : 'px-2 gap-1.5'
        } ${
          isSorted || menuOpen
            ? 'border-[#FF2469]/50 bg-rose-50/75 dark:bg-[#FF2469]/12 text-[#E11D58] dark:text-[#FF5C8D]'
            : 'border-zinc-200 dark:border-white/12 bg-white dark:bg-[#0D0D11] text-zinc-600 dark:text-zinc-300 hover:border-zinc-300 dark:hover:border-white/25 hover:text-zinc-900 dark:hover:text-white'
        }`}
      >
        <DirectionIcon className="w-3.5 h-3.5 shrink-0" />
        {isSorted && activeField && !compact && (
          <span className="text-[11px] font-medium whitespace-nowrap">
            {activeField.label}
          </span>
        )}
      </button>

      {menuOpen && fields.length > 0 && (
        <div
          role="menu"
          className={`absolute top-full mt-1.5 ${
            align === 'left' ? 'left-0' : 'right-0'
          } min-w-[176px] rounded-xl border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0D0D12] shadow-xl p-1 z-50`}
        >
          <div className="px-2 py-1 text-[10px] font-medium text-zinc-400">
            Sort by (click again for asc/desc)
          </div>
          {fields.map((field) => {
            const isCurrentField = field.id === state.field && isSorted;
            const FieldDirIcon =
              isCurrentField && state.direction === 'asc'
                ? ArrowUp
                : isCurrentField && state.direction === 'desc'
                ? ArrowDown
                : null;
            return (
              <button
                key={field.id}
                type="button"
                role="menuitem"
                onClick={() => {
                  if (field.id === state.field && state.direction !== 'default') {
                    onChange({
                      field: field.id,
                      direction: state.direction === 'asc' ? 'desc' : 'asc',
                    });
                  } else {
                    onChange({ field: field.id, direction: 'asc' });
                  }
                }}
                className={`w-full px-2.5 h-7 rounded-lg text-left text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                  isCurrentField
                    ? 'bg-rose-50/80 dark:bg-[#FF2469]/15 text-[#E11D58] dark:text-[#FF5C8D] font-medium'
                    : 'text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-white/6 hover:text-zinc-900 dark:hover:text-white'
                }`}
              >
                <span className="truncate">{field.label}</span>
                <span className="inline-flex items-center gap-1 shrink-0 text-[10px]">
                  {FieldDirIcon ? (
                    <>
                      <span>{state.direction === 'asc' ? 'Asc' : 'Desc'}</span>
                      <FieldDirIcon className="w-3 h-3 text-[#FF2469]" />
                    </>
                  ) : field.id === state.field ? (
                    <Check className="w-3 h-3 text-zinc-400" />
                  ) : null}
                </span>
              </button>
            );
          })}
          {isSorted && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onChange({ field: state.field, direction: 'default' });
                setMenuOpen(false);
              }}
              className="w-full mt-1 pt-1 border-t border-zinc-100 dark:border-white/8 px-2.5 h-7 rounded-lg text-left text-[11px] text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-50 dark:hover:bg-white/6 cursor-pointer"
            >
              Reset to default order
            </button>
          )}
        </div>
      )}
    </div>
  );
}
