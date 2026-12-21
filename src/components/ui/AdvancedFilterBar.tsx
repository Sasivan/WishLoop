import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Filter, Plus, Trash2, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { CollectionItem, SpaceMember } from '../../types/wishloop';
import { DECISION_LABELS, NODE_TYPE_LABELS } from '../../types/wishloop';
import {
  countActiveRules,
  FILTER_FIELDS,
  getDefaultRuleForField,
  getFieldMeta,
  getOperatorMeta,
  isRuleActive,
  sanitizeRuleValue,
  type AdvancedFilterState,
  type FilterField,
  type FilterOperator,
  type FilterRule,
} from '../../utils/filterEngine';
import { CustomSelect } from './CustomSelect';

interface NotionFilterButtonProps {
  value: AdvancedFilterState;
  onChange: (next: AdvancedFilterState) => void;
  members: SpaceMember[];
  collections: CollectionItem[];
  align?: 'left' | 'right';
  size?: 'sm' | 'md';
}

interface PopoverPosition {
  top: number;
  left: number;
  width: number;
  openUpward: boolean;
}

export function NotionFilterButton({
  value,
  onChange,
  members,
  collections,
  align = 'right',
  size = 'sm',
}: NotionFilterButtonProps) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<PopoverPosition | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const activeCount = countActiveRules(value);

  const makeRule = useCallback(
    (field: FilterField = 'status', blankValue = true): FilterRule => {
      const base = getDefaultRuleForField(field, members, collections);
      return {
        id: `f_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        ...base,
        value: blankValue ? '' : base.value,
      };
    },
    [members, collections]
  );

  const handleToggle = () => {
    setOpen((prev) => {
      const next = !prev;
      if (next && value.rules.length === 0) {
        onChange({
          ...value,
          rules: [makeRule('status', true)],
        });
      }
      return next;
    });
  };

  const updatePosition = useCallback(() => {
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const popWidth = Math.min(580, vw - 16);
    const spaceBelow = vh - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUpward = spaceBelow < 230 && spaceAbove > spaceBelow;
    const top = openUpward ? rect.top - 6 : rect.bottom + 6;
    const preferredLeft = align === 'right' ? rect.right - popWidth : rect.left;
    const left = Math.max(8, Math.min(preferredLeft, vw - popWidth - 8));
    setPos({ top, left, width: popWidth, openUpward });
  }, [align]);

  useLayoutEffect(() => {
    if (!open) {
      setPos(null);
      return;
    }
    updatePosition();
    const onResize = () => updatePosition();
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onResize, true);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onResize, true);
    };
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (triggerRef.current?.contains(target)) return;
      if (popoverRef.current?.contains(target)) return;
      if (target.closest('[data-portal-dropdown="true"]')) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const addRule = () => {
    onChange({
      ...value,
      rules: [...value.rules, makeRule('status', true)],
    });
  };

  const updateRule = (id: string, patch: Partial<FilterRule>) => {
    onChange({
      ...value,
      rules: value.rules.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    });
  };

  const handleFieldChange = (rule: FilterRule, nextField: FilterField) => {
    const defaults = getDefaultRuleForField(nextField, members, collections);
    const meta = getFieldMeta(nextField);
    const firstOp = meta.operators[0];
    // For enum/select fields without free typing, keep blank until chosen unless operator has no value
    const nextValue = !firstOp.needsValue ? '' : meta.valueKind === 'select' ? defaults.value : '';
    updateRule(rule.id, {
      field: nextField,
      operator: firstOp.value,
      value: nextValue,
    });
  };

  const handleOperatorChange = (rule: FilterRule, nextOp: FilterOperator) => {
    const prevOpMeta = getOperatorMeta(rule.field, rule.operator);
    const nextOpMeta = getOperatorMeta(rule.field, nextOp);
    if (!nextOpMeta.needsValue) {
      updateRule(rule.id, { operator: nextOp, value: '' });
      return;
    }
    if (!prevOpMeta.needsValue) {
      const defaults = getDefaultRuleForField(rule.field, members, collections);
      const meta = getFieldMeta(rule.field);
      updateRule(rule.id, {
        operator: nextOp,
        value: meta.valueKind === 'select' ? defaults.value : '',
      });
      return;
    }
    updateRule(rule.id, { operator: nextOp });
  };

  const removeRule = (id: string) => {
    const next = value.rules.filter((r) => r.id !== id);
    onChange({
      ...value,
      rules: next,
    });
    if (next.length === 0) setOpen(false);
  };

  const clearAll = () => {
    onChange({ combinator: value.combinator, rules: [] });
    setOpen(false);
  };

  const renderValueBox = (rule: FilterRule) => {
    const fieldMeta = getFieldMeta(rule.field);
    const opMeta = getOperatorMeta(rule.field, rule.operator);

    if (!opMeta.needsValue) {
      const hint =
        rule.field === 'friend'
          ? rule.operator === 'is_not'
            ? 'Not in friends list'
            : 'Approved friends only'
          : 'No value needed';
      return (
        <div className="h-8 px-2.5 rounded-lg border border-dashed border-zinc-200 dark:border-white/10 flex items-center text-[11px] text-zinc-400 dark:text-zinc-500 select-none truncate">
          {hint}
        </div>
      );
    }

    if (rule.field === 'status') {
      return (
        <CustomSelect
          ariaLabel="Filter decision status"
          compact
          fullWidth
          placeholder="Pick status..."
          value={rule.value}
          options={(Object.keys(DECISION_LABELS) as (keyof typeof DECISION_LABELS)[]).map((k) => ({
            value: k,
            label: DECISION_LABELS[k],
          }))}
          onChange={(val) => updateRule(rule.id, { value: val })}
        />
      );
    }

    if (rule.field === 'nodeType') {
      return (
        <CustomSelect
          ariaLabel="Filter branch type"
          compact
          fullWidth
          placeholder="Pick type..."
          value={rule.value}
          options={(Object.keys(NODE_TYPE_LABELS) as (keyof typeof NODE_TYPE_LABELS)[]).map((k) => ({
            value: k,
            label: NODE_TYPE_LABELS[k],
          }))}
          onChange={(val) => updateRule(rule.id, { value: val })}
        />
      );
    }

    if (rule.field === 'sharer') {
      return (
        <CustomSelect
          ariaLabel="Filter shared by member"
          compact
          fullWidth
          placeholder="Pick member..."
          value={rule.value}
          options={
            members.length > 0
              ? members.map((m) => ({ value: m.uid, label: m.displayName }))
              : [{ value: '', label: 'No members' }]
          }
          onChange={(val) => updateRule(rule.id, { value: val })}
        />
      );
    }

    if (rule.field === 'pending') {
      return (
        <CustomSelect
          ariaLabel="Filter awaiting response member"
          compact
          fullWidth
          placeholder="Pick assignee..."
          value={rule.value}
          options={[
            { value: 'all', label: 'Everyone' },
            ...members.map((m) => ({ value: m.uid, label: m.displayName })),
          ]}
          onChange={(val) => updateRule(rule.id, { value: val })}
        />
      );
    }

    if (rule.field === 'collection') {
      return (
        <CustomSelect
          ariaLabel="Filter folder"
          compact
          fullWidth
          placeholder="Pick folder..."
          value={rule.value}
          options={
            collections.length > 0
              ? collections.map((c) => ({ value: c.id, label: c.title }))
              : [{ value: '', label: 'No folders' }]
          }
          onChange={(val) => updateRule(rule.id, { value: val })}
        />
      );
    }

    if (fieldMeta.valueKind === 'date') {
      return (
        <input
          type="date"
          value={rule.value}
          onChange={(e) =>
            updateRule(rule.id, { value: sanitizeRuleValue(rule.field, e.target.value) })
          }
          aria-label="Filter reminder date"
          className="w-full px-2.5 h-8 text-xs font-mono rounded-lg border border-zinc-200 dark:border-white/12 bg-white dark:bg-[#0B0B0E] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#FF2469]/25 focus:border-[#FF2469]"
        />
      );
    }

    const isNumeric = fieldMeta.valueKind === 'number' || fieldMeta.valueKind === 'integer';
    return (
      <input
        type={isNumeric ? 'number' : 'text'}
        min={fieldMeta.min}
        step={fieldMeta.valueKind === 'number' ? 'any' : fieldMeta.valueKind === 'integer' ? 1 : undefined}
        maxLength={fieldMeta.maxLength}
        value={rule.value}
        onKeyDown={(e) => {
          if (isNumeric && ['-', '+', 'e', 'E'].includes(e.key)) {
            e.preventDefault();
          }
        }}
        onChange={(e) =>
          updateRule(rule.id, { value: sanitizeRuleValue(rule.field, e.target.value) })
        }
        placeholder={fieldMeta.placeholder || (isNumeric ? '0' : 'Type...')}
        aria-label="Filter value"
        className="w-full px-2.5 h-8 text-xs rounded-lg border border-zinc-200 dark:border-white/12 bg-white dark:bg-[#0B0B0E] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#FF2469]/25 focus:border-[#FF2469]"
      />
    );
  };

  const btnDims = size === 'md' ? 'w-8 h-8' : 'w-7 h-7';

  const popoverPortal =
    typeof document !== 'undefined'
      ? createPortal(
          <AnimatePresence>
            {open && pos && (
              <motion.div
                ref={popoverRef}
                data-portal-dropdown="true"
                style={{
                  position: 'fixed',
                  top: pos.openUpward ? undefined : pos.top,
                  bottom: pos.openUpward ? window.innerHeight - pos.top : undefined,
                  left: pos.left,
                  width: pos.width,
                }}
                initial={{ opacity: 0, y: pos.openUpward ? 4 : -4, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: pos.openUpward ? 4 : -4, scale: 0.98 }}
                transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
                className="z-[80] rounded-xl border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0B0B0F] shadow-xl shadow-black/15 dark:shadow-black/75 p-3 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2 px-0.5">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                      Filter
                    </span>
                    {activeCount > 0 && (
                      <span className="font-mono text-[10px] text-[#E11D58] dark:text-[#FF4081] tabular-nums">
                        {activeCount} active
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {value.rules.length > 0 && (
                      <button
                        type="button"
                        onClick={clearAll}
                        className="text-[11px] text-zinc-400 hover:text-zinc-800 dark:hover:text-white cursor-pointer"
                      >
                        Reset
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setOpen(false)}
                      aria-label="Close filter"
                      className="w-5 h-5 rounded flex items-center justify-center text-zinc-400 hover:text-zinc-800 dark:hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Notion-style Aligned Rule Grid: Where/And·Or | Field | Operator | Value | Remove */}
                <div className="space-y-2 max-h-[54vh] overflow-y-auto saasto-scrollbar pr-0.5">
                  {value.rules.map((rule, index) => {
                    const fieldMeta = getFieldMeta(rule.field);
                    const applied = isRuleActive(rule);
                    return (
                      <div
                        key={rule.id}
                        className={`grid grid-cols-[64px_1fr_auto] sm:grid-cols-[68px_124px_132px_minmax(0,1fr)_28px] items-center gap-1.5 rounded-lg ${
                          applied ? '' : 'opacity-90'
                        }`}
                      >
                        {/* Column 1: Where | AND/OR selector | passive AND/OR */}
                        <div className="flex items-center">
                          {index === 0 ? (
                            <span className="text-xs text-zinc-500 dark:text-zinc-400 pl-1">
                              Where
                            </span>
                          ) : index === 1 ? (
                            <CustomSelect
                              ariaLabel="Combine rules with AND or OR"
                              compact
                              fullWidth
                              value={value.combinator}
                              options={[
                                { value: 'and', label: 'And' },
                                { value: 'or', label: 'Or' },
                              ]}
                              onChange={(comb) => onChange({ ...value, combinator: comb })}
                            />
                          ) : (
                            <span className="text-xs text-zinc-500 dark:text-zinc-400 pl-2 capitalize">
                              {value.combinator}
                            </span>
                          )}
                        </div>

                        {/* Box 1: Field */}
                        <CustomSelect
                          ariaLabel="Filter field"
                          compact
                          fullWidth
                          value={rule.field}
                          options={FILTER_FIELDS.map((f) => ({ value: f.field, label: f.label }))}
                          onChange={(nextField: FilterField) => handleFieldChange(rule, nextField)}
                        />

                        {/* Mobile delete placement / Desktop spans nicely */}
                        <button
                          type="button"
                          onClick={() => removeRule(rule.id)}
                          aria-label="Delete filter rule"
                          className="sm:hidden w-7 h-7 rounded-md flex items-center justify-center text-zinc-400 hover:text-rose-600 hover:bg-zinc-100 dark:hover:bg-white/10 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>

                        {/* Box 2: Operator */}
                        <div className="col-span-2 sm:col-span-1">
                          <CustomSelect
                            ariaLabel="Filter operator"
                            compact
                            fullWidth
                            value={rule.operator}
                            options={fieldMeta.operators.map((op) => ({
                              value: op.value,
                              label: op.label,
                            }))}
                            onChange={(nextOp: FilterOperator) =>
                              handleOperatorChange(rule, nextOp)
                            }
                          />
                        </div>

                        {/* Box 3: Value */}
                        <div className="col-span-3 sm:col-span-1 min-w-0">
                          {renderValueBox(rule)}
                        </div>

                        <button
                          type="button"
                          onClick={() => removeRule(rule.id)}
                          aria-label="Delete filter rule"
                          className="hidden sm:flex w-7 h-7 rounded-md items-center justify-center text-zinc-400 hover:text-rose-600 hover:bg-zinc-100 dark:hover:bg-white/10 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>

                {/* Add Rule */}
                <div className="pt-1.5 border-t border-zinc-100 dark:border-white/10 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={addRule}
                    className="inline-flex items-center gap-1.5 px-2 py-1 text-xs font-medium rounded-md text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add filter rule</span>
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )
      : null;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={handleToggle}
        aria-label="Filter"
        aria-expanded={open}
        title="Filter"
        className={`relative ${btnDims} rounded-lg border flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
          open || activeCount > 0
            ? 'border-[#FF2469]/60 text-[#E11D58] dark:text-[#FF4081] bg-rose-50/70 dark:bg-[#FF2469]/15'
            : 'border-zinc-200/80 dark:border-white/12 text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/10'
        }`}
      >
        <Filter className="w-3.5 h-3.5" />
        {activeCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[14px] h-3.5 px-1 rounded-full bg-[#FF2469] text-white font-mono text-[9px] font-bold flex items-center justify-center tabular-nums">
            {activeCount}
          </span>
        )}
      </button>
      {popoverPortal}
    </>
  );
}

export const AdvancedFilterBar = NotionFilterButton;
