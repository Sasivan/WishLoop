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
  | 'collection'
  | 'messages'
  | 'reminder';

export type FilterOperator =
  | 'is'
  | 'is_not'
  | 'contains'
  | 'not_contains'
  | 'gt'
  | 'lt'
  | 'is_set'
  | 'is_empty';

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

export interface FilterFieldMeta {
  field: FilterField;
  label: string;
  operators: { value: FilterOperator; label: string; needsValue: boolean }[];
}

export const FILTER_FIELDS: FilterFieldMeta[] = [
  {
    field: 'status',
    label: 'Decision',
    operators: [
      { value: 'is', label: 'is', needsValue: true },
      { value: 'is_not', label: 'is not', needsValue: true },
    ],
  },
  {
    field: 'nodeType',
    label: 'Type',
    operators: [
      { value: 'is', label: 'is', needsValue: true },
      { value: 'is_not', label: 'is not', needsValue: true },
    ],
  },
  {
    field: 'title',
    label: 'Title / Notes',
    operators: [
      { value: 'contains', label: 'contains', needsValue: true },
      { value: 'not_contains', label: 'does not contain', needsValue: true },
    ],
  },
  {
    field: 'source',
    label: 'Source',
    operators: [
      { value: 'contains', label: 'contains', needsValue: true },
      { value: 'not_contains', label: 'does not contain', needsValue: true },
      { value: 'is_empty', label: 'is empty', needsValue: false },
    ],
  },
  {
    field: 'price',
    label: 'Price',
    operators: [
      { value: 'is_set', label: 'has price', needsValue: false },
      { value: 'is_empty', label: 'no price', needsValue: false },
      { value: 'lt', label: 'under ($)', needsValue: true },
      { value: 'gt', label: 'over ($)', needsValue: true },
    ],
  },
  {
    field: 'sharer',
    label: 'Shared by',
    operators: [
      { value: 'is', label: 'is', needsValue: true },
      { value: 'is_not', label: 'is not', needsValue: true },
    ],
  },
  {
    field: 'collection',
    label: 'Folder',
    operators: [
      { value: 'is', label: 'is', needsValue: true },
      { value: 'is_not', label: 'is not', needsValue: true },
      { value: 'is_empty', label: 'unfiled', needsValue: false },
    ],
  },
  {
    field: 'messages',
    label: 'Discussion',
    operators: [
      { value: 'is_set', label: 'has replies', needsValue: false },
      { value: 'is_empty', label: 'no replies', needsValue: false },
      { value: 'gt', label: 'more than', needsValue: true },
    ],
  },
  {
    field: 'reminder',
    label: 'Reminder',
    operators: [
      { value: 'is_set', label: 'scheduled', needsValue: false },
      { value: 'is_empty', label: 'none', needsValue: false },
    ],
  },
];

export function getDefaultRuleForField(
  field: FilterField,
  members: SpaceMember[],
  collections: CollectionItem[]
): Omit<FilterRule, 'id'> {
  const meta = FILTER_FIELDS.find((f) => f.field === field) || FILTER_FIELDS[0];
  const op = meta.operators[0].value;
  let defaultValue = '';
  if (field === 'status') defaultValue = 'shortlisted' satisfies DecisionStatus;
  else if (field === 'nodeType') defaultValue = 'loop' satisfies NodeType;
  else if (field === 'sharer') defaultValue = members[0]?.uid || '';
  else if (field === 'collection') defaultValue = collections[0]?.id || '';
  else if (field === 'price') defaultValue = '500';
  else if (field === 'messages') defaultValue = '1';

  return { field, operator: op, value: defaultValue };
}

export function matchesRule(node: LoopNode, rule: FilterRule): boolean {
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
      const hay = `${node.title} ${node.notes}`.toLowerCase();
      return operator === 'not_contains' ? !hay.includes(v) : hay.includes(v);
    }
    case 'source': {
      const src = (node.source || '').toLowerCase();
      if (operator === 'is_empty') return src.length === 0;
      if (!v) return true;
      return operator === 'not_contains' ? !src.includes(v) : src.includes(v);
    }
    case 'price': {
      const numeric = parseNumericPrice(node.price);
      if (operator === 'is_set') return numeric !== null;
      if (operator === 'is_empty') return numeric === null;
      const threshold = Number.parseFloat(value);
      if (!Number.isFinite(threshold) || numeric === null) return false;
      return operator === 'lt' ? numeric < threshold : numeric > threshold;
    }
    case 'sharer':
      if (!value) return true;
      return operator === 'is_not' ? node.sharerId !== value : node.sharerId === value;
    case 'collection':
      if (operator === 'is_empty') return !node.collectionId;
      if (!value) return true;
      return operator === 'is_not' ? node.collectionId !== value : node.collectionId === value;
    case 'messages': {
      if (operator === 'is_set') return node.messageCount > 0;
      if (operator === 'is_empty') return node.messageCount === 0;
      const count = Number.parseInt(value, 10);
      if (!Number.isFinite(count)) return true;
      return node.messageCount > count;
    }
    case 'reminder':
      return operator === 'is_set' ? Boolean(node.reminderAt) : !node.reminderAt;
    default:
      return true;
  }
}

export function evaluateFilterState(
  nodes: LoopNode[],
  state: AdvancedFilterState
): LoopNode[] {
  if (state.rules.length === 0) return nodes;
  return nodes.filter((node) => {
    if (state.combinator === 'and') {
      return state.rules.every((rule) => matchesRule(node, rule));
    }
    return state.rules.some((rule) => matchesRule(node, rule));
  });
}
