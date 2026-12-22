import assert from 'node:assert/strict';
import test from 'node:test';
import {
  compareSortableValues,
  cycleSortDirection,
  parseSortableNumber,
  sortItemsWithState,
  stepSortState,
  toSortableTimestampMs,
} from '../src/utils/sortEngine.ts';

test('cycleSortDirection steps default -> asc -> desc -> default', () => {
  assert.equal(cycleSortDirection('default'), 'asc');
  assert.equal(cycleSortDirection('asc'), 'desc');
  assert.equal(cycleSortDirection('desc'), 'default');
});

test('stepSortState resets to asc when switching fields', () => {
  const s1 = stepSortState({ field: 'title', direction: 'default' });
  assert.deepEqual(s1, { field: 'title', direction: 'asc' });

  const s2 = stepSortState(s1);
  assert.deepEqual(s2, { field: 'title', direction: 'desc' });

  const s3 = stepSortState(s2, 'price');
  assert.deepEqual(s3, { field: 'price', direction: 'asc' });

  const s4 = stepSortState({ field: 'price', direction: 'desc' });
  assert.deepEqual(s4, { field: 'price', direction: 'default' });
});

test('parseSortableNumber parses formatted currency and puts missing last', () => {
  assert.equal(parseSortableNumber('₹4,299.50'), 4299.5);
  assert.equal(parseSortableNumber('$129'), 129);
  assert.equal(parseSortableNumber(''), null);
  assert.equal(parseSortableNumber(undefined), null);

  assert.ok(compareSortableValues('₹100', '₹2,000', 'number', 'asc') < 0);
  assert.ok(compareSortableValues('₹100', '', 'number', 'asc') < 0);
  assert.ok(compareSortableValues('₹100', '', 'number', 'desc') < 0);
});

test('toSortableTimestampMs handles numbers, ISO dates, Date objects, and Firestore-like timestamps', () => {
  assert.equal(toSortableTimestampMs(1700000000000), 1700000000000);
  assert.equal(toSortableTimestampMs('2025-05-01T10:00:00Z'), Date.parse('2025-05-01T10:00:00Z'));
  assert.equal(toSortableTimestampMs({ seconds: 100, nanoseconds: 500_000_000 }), 100500);
  assert.equal(toSortableTimestampMs({ toMillis: () => 4242 }), 4242);
  assert.equal(toSortableTimestampMs(null), null);
});

test('sortItemsWithState sorts text, numeric, and date fields and preserves order on default', () => {
  const rows = [
    { id: '1', title: 'Item 10', price: '₹2,400', createdAt: '2025-01-03T00:00:00Z' },
    { id: '2', title: 'alpha desk', price: '₹950', createdAt: '2025-01-01T00:00:00Z' },
    { id: '3', title: 'Item 2', price: '', createdAt: '2025-01-02T00:00:00Z' },
  ];

  const accessors = {
    title: { type: 'text' as const, get: (r: (typeof rows)[number]) => r.title },
    price: { type: 'number' as const, get: (r: (typeof rows)[number]) => r.price },
    date: { type: 'date' as const, get: (r: (typeof rows)[number]) => r.createdAt },
  };

  assert.deepEqual(
    sortItemsWithState(rows, { field: 'title', direction: 'default' }, accessors).map((r) => r.id),
    ['1', '2', '3']
  );

  // Numeric natural collation on text
  assert.deepEqual(
    sortItemsWithState(rows, { field: 'title', direction: 'asc' }, accessors).map((r) => r.id),
    ['2', '3', '1']
  );

  // Missing price always sorts last
  assert.deepEqual(
    sortItemsWithState(rows, { field: 'price', direction: 'asc' }, accessors).map((r) => r.id),
    ['2', '1', '3']
  );
  assert.deepEqual(
    sortItemsWithState(rows, { field: 'price', direction: 'desc' }, accessors).map((r) => r.id),
    ['1', '2', '3']
  );

  // Dates descending
  assert.deepEqual(
    sortItemsWithState(rows, { field: 'date', direction: 'desc' }, accessors).map((r) => r.id),
    ['1', '3', '2']
  );
});
