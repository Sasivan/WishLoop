export type SortDirection = 'default' | 'asc' | 'desc';

export type SortValueType = 'text' | 'number' | 'date';

export interface SortFieldOption<K extends string = string> {
  id: K;
  label: string;
  type: SortValueType;
}

export interface SortState<K extends string = string> {
  field: K;
  direction: SortDirection;
}

export function cycleSortDirection(current: SortDirection): SortDirection {
  if (current === 'default') return 'asc';
  if (current === 'asc') return 'desc';
  return 'default';
}

export function stepSortState<K extends string>(
  current: SortState<K>,
  targetField?: K
): SortState<K> {
  if (targetField && targetField !== current.field) {
    return { field: targetField, direction: 'asc' };
  }
  return {
    field: current.field,
    direction: cycleSortDirection(current.direction),
  };
}

export function parseSortableNumber(raw: unknown): number | null {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : null;
  }
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const normalized = trimmed.replace(/,/g, '');
  const match = normalized.match(/-?\d+(?:\.\d+)?/);
  if (!match) return null;
  const parsed = Number(match[0]);
  return Number.isFinite(parsed) ? parsed : null;
}

export function toSortableTimestampMs(raw: unknown): number | null {
  if (raw == null) return null;
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : null;
  }
  if (raw instanceof Date) {
    const t = raw.getTime();
    return Number.isFinite(t) ? t : null;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const ms = Date.parse(trimmed);
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof raw === 'object') {
    const obj = raw as { toMillis?: () => number; seconds?: number; nanoseconds?: number };
    if (typeof obj.toMillis === 'function') {
      const ms = obj.toMillis();
      return Number.isFinite(ms) ? ms : null;
    }
    if (typeof obj.seconds === 'number' && Number.isFinite(obj.seconds)) {
      const nanos = typeof obj.nanoseconds === 'number' ? obj.nanoseconds : 0;
      return obj.seconds * 1000 + Math.floor(nanos / 1_000_000);
    }
  }
  return null;
}

function normalizeMissing(raw: unknown, type: SortValueType): number | string | null {
  if (type === 'number') return parseSortableNumber(raw);
  if (type === 'date') return toSortableTimestampMs(raw);
  if (raw == null) return null;
  const str = String(raw).trim();
  return str.length > 0 ? str : null;
}

export function compareSortableValues(
  rawA: unknown,
  rawB: unknown,
  type: SortValueType,
  direction: 'asc' | 'desc'
): number {
  const valA = normalizeMissing(rawA, type);
  const valB = normalizeMissing(rawB, type);

  if (valA === null && valB === null) return 0;
  if (valA === null) return 1;
  if (valB === null) return -1;

  const mult = direction === 'asc' ? 1 : -1;
  if (type === 'number' || type === 'date') {
    return ((valA as number) - (valB as number)) * mult;
  }

  return (
    String(valA).localeCompare(String(valB), undefined, {
      sensitivity: 'base',
      numeric: true,
    }) * mult
  );
}

export function sortItemsWithState<T, K extends string>(
  items: readonly T[],
  state: SortState<K>,
  accessors: Record<K, { type: SortValueType; get: (item: T) => unknown }>
): T[] {
  if (state.direction === 'default') {
    return [...items];
  }
  const spec = accessors[state.field];
  if (!spec) {
    return [...items];
  }
  const dir = state.direction;
  return items
    .map((item, idx) => ({ item, idx }))
    .sort((a, b) => {
      const cmp = compareSortableValues(spec.get(a.item), spec.get(b.item), spec.type, dir);
      return cmp !== 0 ? cmp : a.idx - b.idx;
    })
    .map((entry) => entry.item);
}
