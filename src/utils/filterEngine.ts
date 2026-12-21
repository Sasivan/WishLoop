import type {
  CollectionItem,
  DecisionStatus,
  LoopNode,
  NodeType,
  SpaceMember,
} from '../types/wishloop';
import { parseNumericPrice } from '../components/LiveWorkspaceCharts';

export type FilterCombinator = 'and' | 'or';

export type FilterField =
  | 'status'
  | 'nodeType'
  | 'title'
  | 'source'
  | 'price'
  | 'sharer'
  | 'friend'
  | 'collection'
  | 'messages'
  | 'pending'
  | 'reminder';

export type FilterOperator =
  | 'is'
  | 'is_not'
  | 'contains'
  | 'not_contains'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'eq'
  | 'before'
  | 'after'
  | 'is_set'
  | 'is_empty';

export type FilterValueKind = 'select' | 'text' | 'number' | 'integer' | 'date';

export interface FilterRule {
  id: string;
  field: FilterField;
  operator: FilterOperator;
  value: string;
}

export interface AdvancedFilterState {
  combinator: FilterCombinator;
  rules: FilterRule[];
}

export const EMPTY_FILTER_STATE: AdvancedFilterState = {
  combinator: 'and',
  rules: [],
};

export interface FilterOperatorMeta {
  value: FilterOperator;
  label: string;
  needsValue: boolean;
}

export interface FilterFieldMeta {
  field: FilterField;
  label: string;
  valueKind: FilterValueKind;
  placeholder?: string;
  min?: number;
  maxLength?: number;
  operators: FilterOperatorMeta[];
}

export const FILTER_FIELDS: FilterFieldMeta[] = [
  {
    field: 'status',
    label: 'Decision',
    valueKind: 'select',
    operators: [
      { value: 'is', label: 'is', needsValue: true },
      { value: 'is_not', label: 'is not', needsValue: true },
    ],
  },
  {
    field: 'nodeType',
    label: 'Type',
    valueKind: 'select',
    operators: [
      { value: 'is', label: 'is', needsValue: true },
      { value: 'is_not', label: 'is not', needsValue: true },
    ],
  },
  {
    field: 'title',
    label: 'Title & Notes',
    valueKind: 'text',
    placeholder: 'Keyword or spec...',
    maxLength: 120,
    operators: [
      { value: 'contains', label: 'contains', needsValue: true },
      { value: 'not_contains', label: 'does not contain', needsValue: true },
      { value: 'is', label: 'exact match', needsValue: true },
    ],
  },
  {
    field: 'source',
    label: 'Source',
    valueKind: 'text',
    placeholder: 'Domain or store...',
    maxLength: 100,
    operators: [
      { value: 'contains', label: 'contains', needsValue: true },
      { value: 'not_contains', label: 'does not contain', needsValue: true },
      { value: 'is', label: 'is', needsValue: true },
      { value: 'is_empty', label: 'is empty', needsValue: false },
    ],
  },
  {
    field: 'price',
    label: 'Price (₹)',
    valueKind: 'number',
    placeholder: 'e.g. 500',
    min: 0,
    operators: [
      { value: 'lt', label: 'under', needsValue: true },
      { value: 'lte', label: 'at most', needsValue: true },
      { value: 'gt', label: 'over', needsValue: true },
      { value: 'gte', label: 'at least', needsValue: true },
      { value: 'eq', label: 'equals', needsValue: true },
      { value: 'is_set', label: 'has price', needsValue: false },
      { value: 'is_empty', label: 'no price', needsValue: false },
    ],
  },
  {
    field: 'sharer',
    label: 'Shared by',
    valueKind: 'select',
    operators: [
      { value: 'is', label: 'is', needsValue: true },
      { value: 'is_not', label: 'is not', needsValue: true },
    ],
  },
  {
    field: 'friend',
    label: 'Friend',
    valueKind: 'select',
    operators: [
      { value: 'is', label: 'by friend', needsValue: false },
      { value: 'is_not', label: 'not by friend', needsValue: false },
    ],
  },
  {
    field: 'collection',
    label: 'Folder',
    valueKind: 'select',
    operators: [
      { value: 'is', label: 'is', needsValue: true },
      { value: 'is_not', label: 'is not', needsValue: true },
      { value: 'is_empty', label: 'unfiled', needsValue: false },
    ],
  },
  {
    field: 'messages',
    label: 'Replies',
    valueKind: 'integer',
    placeholder: 'e.g. 2',
    min: 0,
    operators: [
      { value: 'gt', label: 'more than', needsValue: true },
      { value: 'lt', label: 'fewer than', needsValue: true },
      { value: 'eq', label: 'equals', needsValue: true },
      { value: 'is_set', label: 'has replies', needsValue: false },
      { value: 'is_empty', label: 'none', needsValue: false },
    ],
  },
  {
    field: 'pending',
    label: 'Ask / Review',
    valueKind: 'select',
    operators: [
      { value: 'is_set', label: 'needs reply', needsValue: false },
      { value: 'is_empty', label: 'resolved', needsValue: false },
      { value: 'is', label: 'assigned to', needsValue: true },
      { value: 'is_not', label: 'not assigned to', needsValue: true },
    ],
  },
  {
    field: 'reminder',
    label: 'Reminder',
    valueKind: 'date',
    operators: [
      { value: 'is_set', label: 'scheduled', needsValue: false },
      { value: 'is_empty', label: 'none', needsValue: false },
      { value: 'before', label: 'before date', needsValue: true },
      { value: 'after', label: 'after date', needsValue: true },
      { value: 'is', label: 'on date', needsValue: true },
    ],
  },
];

export function getFieldMeta(field: FilterField): FilterFieldMeta {
  return FILTER_FIELDS.find((f) => f.field === field) || FILTER_FIELDS[0];
}

export function getOperatorMeta(field: FilterField, operator: FilterOperator): FilterOperatorMeta {
  const meta = getFieldMeta(field);
  return meta.operators.find((o) => o.value === operator) || meta.operators[0];
}

export function sanitizeRuleValue(field: FilterField, rawValue: string): string {
  const meta = getFieldMeta(field);
  if (meta.valueKind === 'number') {
    if (!rawValue.trim()) return '';
    const cleaned = rawValue.replace(/[^\d.]/g, '');
    const parts = cleaned.split('.');
    const normalized = parts.length > 2 ? `${parts[0]}.${parts.slice(1).join('')}` : cleaned;
    const n = Number.parseFloat(normalized);
    if (!Number.isFinite(n) || n < 0) return '';
    return normalized;
  }
  if (meta.valueKind === 'integer') {
    if (!rawValue.trim()) return '';
    const digitsOnly = rawValue.replace(/\D/g, '');
    if (!digitsOnly) return '';
    const n = Number.parseInt(digitsOnly, 10);
    return Number.isFinite(n) && n >= 0 ? String(n) : '';
  }
  if (meta.valueKind === 'date') {
    return rawValue.trim().slice(0, 10);
  }
  if (meta.maxLength) {
    return rawValue.slice(0, meta.maxLength);
  }
  return rawValue;
}

export function getDefaultRuleForField(
  field: FilterField,
  members: SpaceMember[],
  collections: CollectionItem[]
): Omit<FilterRule, 'id'> {
  const meta = getFieldMeta(field);
  const op = meta.operators[0].value;
  let defaultValue = '';
  if (field === 'status') defaultValue = 'shortlisted' satisfies DecisionStatus;
  else if (field === 'nodeType') defaultValue = 'loop' satisfies NodeType;
  else if (field === 'sharer') defaultValue = members[0]?.uid || '';
  else if (field === 'collection') defaultValue = collections[0]?.id || '';
  else if (field === 'pending') defaultValue = 'all';

  return { field, operator: op, value: defaultValue };
}

export function matchesRule(
  node: LoopNode,
  rule: FilterRule,
  context?: FilterContext
): boolean {
  const { field, operator, value } = rule;
  const v = value.trim().toLowerCase();

  switch (field) {
    case 'status':
      if (!v) return true;
      return operator === 'is_not' ? node.decisionStatus !== v : node.decisionStatus === v;
    case 'nodeType':
      if (!v) return true;
      return operator === 'is_not' ? node.nodeType !== v : node.nodeType === v;
    case 'title': {
      if (!v) return true;
      const specText = Object.entries(node.specs || {})
        .map(([k, val]) => `${k} ${val}`)
        .join(' ');
      const hay = `${node.title} ${node.notes} ${specText}`.toLowerCase();
      if (operator === 'is') return node.title.trim().toLowerCase() === v;
      return operator === 'not_contains' ? !hay.includes(v) : hay.includes(v);
    }
    case 'source': {
      const src = (node.source || '').trim().toLowerCase();
      if (operator === 'is_empty') return src.length === 0;
      if (!v) return true;
      if (operator === 'is') return src === v;
      return operator === 'not_contains' ? !src.includes(v) : src.includes(v);
    }
    case 'price': {
      const numeric = parseNumericPrice(node.price);
      if (operator === 'is_set') return numeric !== null;
      if (operator === 'is_empty') return numeric === null;
      const threshold = Number.parseFloat(value);
      if (!Number.isFinite(threshold) || numeric === null) return false;
      if (operator === 'lt') return numeric < threshold;
      if (operator === 'lte') return numeric <= threshold;
      if (operator === 'gte') return numeric >= threshold;
      if (operator === 'eq') return Math.abs(numeric - threshold) < 0.005;
      return numeric > threshold;
    }
    case 'sharer':
      if (!value) return true;
      return operator === 'is_not' ? node.sharerId !== value : node.sharerId === value;
    case 'friend': {
      const isFriend = Boolean(context?.friendUids && context.friendUids.has(node.sharerId));
      return operator === 'is_not' ? !isFriend : isFriend;
    }
    case 'collection':
      if (operator === 'is_empty') return !node.collectionId;
      if (!value) return true;
      return operator === 'is_not' ? node.collectionId !== value : node.collectionId === value;
    case 'messages': {
      if (operator === 'is_set') return node.messageCount > 0;
      if (operator === 'is_empty') return node.messageCount === 0;
      const count = Number.parseInt(value, 10);
      if (!Number.isFinite(count)) return true;
      if (operator === 'lt') return node.messageCount < count;
      if (operator === 'eq') return node.messageCount === count;
      return node.messageCount > count;
    }
    case 'pending': {
      const hasPending = node.pendingRequestCount > 0 || Boolean(node.needsResponseFrom);
      if (operator === 'is_set') return hasPending;
      if (operator === 'is_empty') return !hasPending;
      if (!value) return true;
      return operator === 'is_not'
        ? node.needsResponseFrom !== value
        : node.needsResponseFrom === value;
    }
    case 'reminder': {
      const dateStr = (node.reminderAt || '').trim();
      if (operator === 'is_set') return Boolean(dateStr);
      if (operator === 'is_empty') return !dateStr;
      if (!value || !dateStr) return false;
      if (operator === 'before') return dateStr < value;
      if (operator === 'after') return dateStr > value;
      return dateStr === value;
    }
    default:
      return true;
  }
}

export function isRuleActive(rule: FilterRule): boolean {
  const fieldMeta = getFieldMeta(rule.field);
  const opMeta = fieldMeta.operators.find((o) => o.value === rule.operator);
  if (!opMeta) return false;
  if (!opMeta.needsValue) return true;

  const trimmed = rule.value.trim();
  if (!trimmed) return false;

  if (fieldMeta.valueKind === 'number') {
    const n = Number.parseFloat(trimmed);
    return Number.isFinite(n) && n >= 0;
  }
  if (fieldMeta.valueKind === 'integer') {
    const n = Number.parseInt(trimmed, 10);
    return Number.isFinite(n) && n >= 0;
  }
  if (fieldMeta.valueKind === 'date') {
    return /^\d{4}-\d{2}-\d{2}$/.test(trimmed);
  }
  return true;
}

export function countActiveRules(state: AdvancedFilterState): number {
  return state.rules.filter(isRuleActive).length;
}

export interface FilterContext {
  friendUids?: Set<string>;
}

export function evaluateFilterState(
  nodes: LoopNode[],
  state: AdvancedFilterState,
  context?: { friendUids?: Set<string> | string[] }
): LoopNode[] {
  const activeRules = state.rules.filter(isRuleActive);
  if (activeRules.length === 0) return nodes;
  const ctx: FilterContext = {
    friendUids: context?.friendUids
      ? context.friendUids instanceof Set
        ? context.friendUids
        : new Set(context.friendUids)
      : undefined,
  };
  return nodes.filter((node) => {
    if (state.combinator === 'and') {
      return activeRules.every((rule) => matchesRule(node, rule, ctx));
    }
    return activeRules.some((rule) => matchesRule(node, rule, ctx));
  });
}
