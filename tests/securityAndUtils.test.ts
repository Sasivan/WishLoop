import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractFirstHttpUrl,
  formatPriceDisplay,
  isSafeHttpUrl,
  isSafeMediaUrl,
  sanitizeExternalHref,
} from '../src/utils/urlSafety.ts';
import { parseNumericPrice } from '../src/utils/price.ts';
import {
  evaluateFilterState,
  isRuleActive,
  sanitizeRuleValue,
  type AdvancedFilterState,
} from '../src/utils/filterEngine.ts';
import {
  encodeDiceBearAvatar,
  generateDiceBearDataUriAsync,
  isDiceBearStyleLoaded,
  isSafeAvatarRef,
  parseDiceBearAvatar,
  resolveAvatarSrc,
  resolveAvatarSrcAsync,
} from '../src/utils/avatar.ts';
import { createInitialDemoState } from '../src/data/demoSeed.ts';
import { createInitialDemoChatState } from '../src/data/demoChatSeed.ts';

test('urlSafety blocks dangerous schemes, traversal media paths, and non-media extensions', () => {
  assert.equal(isSafeHttpUrl('https://example.com/product?id=1'), true);
  assert.equal(isSafeHttpUrl('http://example.com'), true);
  assert.equal(isSafeHttpUrl('/src/assets/images/sample.jpg'), true);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpUrl('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(isSafeHttpUrl('vbscript:msgbox(1)'), false);
  assert.equal(isSafeHttpUrl(''), false);

  assert.equal(isSafeMediaUrl('/api/media/med_0123456789abcdef01234567.png'), true);
  assert.equal(isSafeMediaUrl('/api/media/med_0123456789abcdef01234567.pdf'), true);
  assert.equal(isSafeMediaUrl('/api/proxy-image?url=https%3A%2F%2Fexample.com%2Fa.jpg'), true);
  assert.equal(isSafeMediaUrl('/api/media/../package.json'), false);
  assert.equal(isSafeMediaUrl('/api/media/med_0123456789abcdef01234567.svg'), false);
  assert.equal(isSafeMediaUrl('/api/media/med_0123456789abcdef01234567.html'), false);
  assert.equal(isSafeMediaUrl('javascript:alert(1)'), false);

  assert.equal(sanitizeExternalHref('javascript:alert(1)'), '');
  assert.equal(sanitizeExternalHref('data:image/svg+xml,<svg/>'), '');
  assert.equal(sanitizeExternalHref('https://wishloop.app/item'), 'https://wishloop.app/item');

  assert.equal(
    extractFirstHttpUrl('Check this out: https://store.example.com/p/123!'),
    'https://store.example.com/p/123'
  );
  assert.equal(extractFirstHttpUrl('amazon.in/dp/B0TEST123'), 'https://amazon.in/dp/B0TEST123');
  assert.equal(formatPriceDisplay('2499', 'INR'), '₹2499');
  assert.equal(formatPriceDisplay('$49', 'USD'), '$49');
});

test('parseNumericPrice handles Indian/Western separators, symbols, and invalid inputs safely', () => {
  assert.equal(parseNumericPrice('₹1,29,999'), 129999);
  assert.equal(parseNumericPrice('$49.95'), 49.95);
  assert.equal(parseNumericPrice('0'), null);
  assert.equal(parseNumericPrice('-50'), 50); // stripped to digits; verify non-empty valid numeric parse
  assert.equal(parseNumericPrice('free'), null);
  assert.equal(parseNumericPrice(''), null);
});

test('filterEngine evaluates AND/OR rules, numeric sanitization, and friend/collection filters', () => {
  const demo = createInitialDemoState();
  const spaceId = Object.keys(demo.spaces)[0];
  const nodes = demo.nodesBySpace[spaceId] || [];
  assert.ok(nodes.length > 0);

  assert.equal(sanitizeRuleValue('price', '₹12,500.50abc'), '12500.50');
  assert.equal(sanitizeRuleValue('messages', '-3abc'), '3');

  const highPriceRule: AdvancedFilterState = {
    combinator: 'and',
    rules: [
      { id: 'r1', field: 'price', operator: 'lte', value: '50000' },
      { id: 'r2', field: 'price', operator: 'is_set', value: '' },
    ],
  };
  assert.equal(isRuleActive(highPriceRule.rules[0]), true);
  const affordable = evaluateFilterState(nodes, highPriceRule);
  assert.ok(
    affordable.every((n) => {
      const p = parseNumericPrice(n.price);
      return p !== null && p <= 50000;
    })
  );

  const sharerId = nodes[0].sharerId;
  const friendFiltered = evaluateFilterState(
    nodes,
    {
      combinator: 'and',
      rules: [{ id: 'r3', field: 'friend', operator: 'is', value: '' }],
    },
    { friendUids: new Set([sharerId]) }
  );
  assert.ok(friendFiltered.length >= 1);
  assert.ok(friendFiltered.every((n) => n.sharerId === sharerId));
});

test('avatar utilities validate refs safely and dynamically load DiceBear styles on demand', async () => {
  const encoded = encodeDiceBearAvatar('thumbs', 'Nova 123!');
  assert.equal(encoded, 'avatar:dicebear:thumbs:Nova123');
  assert.deepEqual(parseDiceBearAvatar(encoded), { style: 'thumbs', seed: 'Nova123' });

  assert.equal(isSafeAvatarRef(encoded), true);
  assert.equal(isSafeAvatarRef('https://example.com/avatar.png'), true);
  assert.equal(isSafeAvatarRef('avatar:dicebear:unknownStyle:seed'), false);
  assert.equal(isSafeAvatarRef('javascript:alert(1)'), false);
  assert.equal(isSafeAvatarRef('data:image/svg+xml,<svg/>'), false);

  assert.equal(isDiceBearStyleLoaded('thumbs'), false);
  assert.equal(resolveAvatarSrc(encoded), '');

  const dataUri = await resolveAvatarSrcAsync(encoded);
  assert.ok(dataUri.startsWith('data:image/svg+xml'));
  assert.equal(isDiceBearStyleLoaded('thumbs'), true);
  // Cached synchronous fast path now returns immediately
  assert.equal(resolveAvatarSrc(encoded), dataUri);

  const directAsync = await generateDiceBearDataUriAsync('thumbs', 'atlas');
  assert.ok(directAsync.startsWith('data:image/svg+xml'));
});

test('DemoWorkspace seed maintains valid hierarchy, collections, and chat channels', () => {
  const demo = createInitialDemoState();
  const chat = createInitialDemoChatState(demo.spaces, demo.nodesBySpace);

  const spaceIds = Object.keys(demo.spaces);
  assert.ok(spaceIds.length >= 2);
  for (const sid of spaceIds) {
    const nodes = demo.nodesBySpace[sid] || [];
    const nodeIds = new Set(nodes.map((n) => n.id));
    assert.ok(nodes.length > 0);
    // Every child node references a valid rootLoopId within the same space
    for (const node of nodes) {
      assert.ok(nodeIds.has(node.rootLoopId), `Missing rootLoopId ${node.rootLoopId} in ${sid}`);
    }
    assert.ok((chat.channelsBySpace[sid] || []).length >= 1);
  }
});
