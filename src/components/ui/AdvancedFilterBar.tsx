import { useState } from 'react';
import { Filter, Plus, Trash2, X } from 'lucide-react';
import type { CollectionItem, SpaceMember } from '../../types/wishloop';
import { DECISION_LABELS, NODE_TYPE_LABELS } from '../../types/wishloop';
import {
  FILTER_FIELDS,
  getDefaultRuleForField,
  type AdvancedFilterState,
  type FilterField,
  type FilterOperator,
  type FilterRule,
} from '../../utils/filterEngine';
import { CustomSelect } from './CustomSelect';

interface AdvancedFilterBarProps {
  value: AdvancedFilterState;
  onChange: (next: AdvancedFilterState) => void;
  members: SpaceMember[];
  collections: CollectionItem[];
  compact?: boolean;
}

export function AdvancedFilterBar({
  value,
  onChange,
  members,
  collections,
  compact = false,
}: AdvancedFilterBarProps) {
  const [open, setOpen] = useState(!compact);

  const addRule = () => {
    const base = getDefaultRuleForField('status', members, collections);
    const rule: FilterRule = {
      id: `f_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      ...base,
    };
    onChange({
      ...value,
      rules: [...value.rules, rule],
    });
    setOpen(true);
  };

  const updateRule = (id: string, patch: Partial<FilterRule>) => {
    onChange({
      ...value,
      rules: value.rules.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    });
  };

  const removeRule = (id: string) => {
    onChange({
      ...value,
      rules: value.rules.filter((r) => r.id !== id),
    });
  };

  const renderValueControl = (rule: FilterRule) => {
    const fieldMeta = FILTER_FIELDS.find((f) => f.field === rule.field);
    const opMeta = fieldMeta?.operators.find((o) => o.value === rule.operator);
    if (!opMeta?.needsValue) return null;

    if (rule.field === 'status') {
      return (
        <CustomSelect
          ariaLabel="Filter status value"
          value={rule.value || 'shortlisted'}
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
          ariaLabel="Filter node type value"
          value={rule.value || 'loop'}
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
          ariaLabel="Filter sharer value"
          value={rule.value || members[0]?.uid || ''}
          options={
            members.length > 0
              ? members.map((m) => ({ value: m.uid, label: m.displayName }))
              : [{ value: '', label: 'Any member' }]
          }
          onChange={(val) => updateRule(rule.id, { value: val })}
        />
      );
    }

    if (rule.field === 'collection') {
      return (
        <CustomSelect
          ariaLabel="Filter folder value"
          value={rule.value || collections[0]?.id || ''}
          options={
            collections.length > 0
              ? collections.map((c) => ({ value: c.id, label: c.title }))
              : [{ value: '', label: 'No folders' }]
          }
          onChange={(val) => updateRule(rule.id, { value: val })}
        />
      );
    }

    const isNumber = rule.field === 'price' || rule.field === 'messages';

    return (
      <input
        type={isNumber ? 'number' : 'text'}
        value={rule.value}
        onChange={(e) => updateRule(rule.id, { value: e.target.value })}
        placeholder={isNumber ? '0' : 'Value...'}
        aria-label="Filter value"
        className="w-28 sm:w-36 px-2.5 h-8 text-xs rounded-lg border border-zinc-200 dark:border-white/12 bg-white dark:bg-[#0B0B0E] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#FF2469]/25 focus:border-[#FF2469]"
      />
    );
  };

  return (
    <div className="space-y-2">
      {/* Compact Trigger Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {compact ? (
            <button
              type="button"
              onClick={() => setOpen((o) => !o)}
              className={`inline-flex items-center gap-1.5 px-2.5 h-7 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                value.rules.length > 0 || open
                  ? 'border-[#FF2469]/50 text-[#E11D58] dark:text-[#FF4081] bg-rose-50/60 dark:bg-[#FF2469]/12'
                  : 'border-zinc-200/80 dark:border-white/12 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-white/8'
              }`}
            >
              <Filter className="w-3 h-3" />
              <span>Filter</span>
              {value.rules.length > 0 && (
                <span className="font-mono text-[11px] tabular-nums">{value.rules.length}</span>
              )}
            </button>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-400">
              <Filter className="w-3.5 h-3.5" />
              <span>Rules</span>
            </span>
          )}

          <button
            type="button"
            onClick={addRule}
            className="inline-flex items-center gap-1 px-2 h-7 text-xs font-medium rounded-lg border border-dashed border-zinc-300 dark:border-white/15 text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:border-zinc-400 dark:hover:border-white/30 transition-colors cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            <span>Add rule</span>
          </button>
        </div>

        {value.rules.length > 0 && (
          <div className="flex items-center gap-2">
            {value.rules.length > 1 && (
              <div className="inline-flex items-center rounded-md border border-zinc-200 dark:border-white/12 p-0.5 bg-zinc-50 dark:bg-white/5 text-[11px]">
                <button
                  type="button"
                  onClick={() => onChange({ ...value, combinator: 'and' })}
                  className={`px-2 py-0.5 rounded font-mono font-medium cursor-pointer transition-colors ${
                    value.combinator === 'and'
                      ? 'bg-white dark:bg-white/15 text-zinc-900 dark:text-white shadow-2xs'
                      : 'text-zinc-500 dark:text-zinc-400'
                  }`}
                >
                  AND
                </button>
                <button
                  type="button"
                  onClick={() => onChange({ ...value, combinator: 'or' })}
                  className={`px-2 py-0.5 rounded font-mono font-medium cursor-pointer transition-colors ${
                    value.combinator === 'or'
                      ? 'bg-white dark:bg-white/15 text-zinc-900 dark:text-white shadow-2xs'
                      : 'text-zinc-500 dark:text-zinc-400'
                  }`}
                >
                  OR
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => onChange({ combinator: value.combinator, rules: [] })}
              aria-label="Clear all filters"
              className="inline-flex items-center gap-1 text-[11px] text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white cursor-pointer"
            >
              <X className="w-3 h-3" />
              <span>Clear</span>
            </button>
          </div>
        )}
      </div>

      {/* Expandable Notion-Style Filter Rule List */}
      {open && value.rules.length > 0 && (
        <div className="space-y-1.5 pt-1">
          {value.rules.map((rule, index) => {
            const fieldMeta = FILTER_FIELDS.find((f) => f.field === rule.field) || FILTER_FIELDS[0];
            return (
              <div
                key={rule.id}
                className="flex flex-wrap items-center gap-1.5 p-2 rounded-lg border border-zinc-200/80 dark:border-white/10 bg-zinc-50/70 dark:bg-[#0C0C10]"
              >
                <span className="text-[11px] font-mono text-zinc-400 dark:text-zinc-500 w-10 shrink-0">
                  {index === 0 ? 'Where' : value.combinator.toUpperCase()}
                </span>

                <CustomSelect
                  ariaLabel="Filter field"
                  value={rule.field}
                  options={FILTER_FIELDS.map((f) => ({ value: f.field, label: f.label }))}
                  onChange={(nextField: FilterField) => {
                    const defaults = getDefaultRuleForField(nextField, members, collections);
                    updateRule(rule.id, defaults);
                  }}
                />

                <CustomSelect
                  ariaLabel="Filter operator"
                  value={rule.operator}
                  options={fieldMeta.operators.map((op) => ({
                    value: op.value,
                    label: op.label,
                  }))}
                  onChange={(nextOp: FilterOperator) => updateRule(rule.id, { operator: nextOp })}
                />

                {renderValueControl(rule)}

                <button
                  type="button"
                  onClick={() => removeRule(rule.id)}
                  aria-label="Remove filter rule"
                  className="ml-auto w-7 h-7 rounded-md flex items-center justify-center text-zinc-400 hover:text-rose-600 hover:bg-zinc-200/60 dark:hover:bg-white/10 cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
