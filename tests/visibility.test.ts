import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildVisibilityMutationPlan,
  canAccessResolved,
  collectDescendantTargets,
  getParentPathConstraint,
  resolveCollectionVisibility,
  resolveNodeVisibility,
} from '../src/utils/visibility';
import type { CollectionItem, LoopNode, SpaceVisibility } from '../src/types/wishloop';

function makeCol(
  id: string,
  title: string,
  opts: {
    parentId?: string;
    visibility?: SpaceVisibility;
    sharedWithUids?: string[];
    createdBy?: string;
  } = {}
): CollectionItem {
  return {
    id,
    spaceId: 'sp_1',
    title,
    occasion: '',
    description: '',
    parentId: opts.parentId || '',
    kind: 'folder',
    visibility: opts.visibility,
    sharedWithUids: opts.sharedWithUids,
    createdBy: opts.createdBy || 'owner_1',
    createdAt: null,
    updatedAt: null,
  };
}

function makeNode(
  id: string,
  title: string,
  opts: {
    collectionId?: string;
    visibility?: SpaceVisibility;
    sharedWithUids?: string[];
    sharerId?: string;
  } = {}
): LoopNode {
  return {
    id,
    spaceId: 'sp_1',
    collectionId: opts.collectionId || '',
    rootLoopId: id,
    parentId: '',
    depth: 0,
    nodeType: 'loop',
    title,
    url: '',
    source: '',
    imageUrl: '',
    price: '',
    currency: 'INR',
    notes: '',
    specs: {},
    decisionStatus: 'exploring',
    decisionReason: '',
    decidedBy: '',
    decidedByName: '',
    decidedAt: '',
    sharerId: opts.sharerId || 'owner_1',
    sharerName: 'Owner',
    messageCount: 0,
    pendingRequestCount: 0,
    needsResponseFrom: '',
    reminderAt: '',
    visibility: opts.visibility,
    sharedWithUids: opts.sharedWithUids,
    createdAt: null,
    updatedAt: null,
  };
}

test('Folder shared + Sub-folder private: owner sees both, collaborator sees folder only', () => {
  const folder = makeCol('f_parent', 'Trip', { visibility: 'shared', sharedWithUids: ['alice', 'bob'] });
  const sub = makeCol('f_sub', 'Surprise Gift', { parentId: 'f_parent', visibility: 'private' });
  const itemInSub = makeNode('n_sub', 'Ring', { collectionId: 'f_sub', visibility: 'public' });
  const itemInFolder = makeNode('n_pub', 'Hotel', { collectionId: 'f_parent', visibility: 'shared' });
  const cols = [folder, sub];

  const rFolder = resolveCollectionVisibility('shared', cols, folder);
  const rSub = resolveCollectionVisibility('shared', cols, sub);
  const rItemInSub = resolveNodeVisibility('shared', cols, itemInSub);
  const rItemInFolder = resolveNodeVisibility('shared', cols, itemInFolder);

  assert.equal(rFolder.visibility, 'shared');
  assert.deepEqual(rFolder.sharedWithUids, ['alice', 'bob']);
  assert.equal(rSub.visibility, 'private');
  assert.equal(rSub.lockedByParent, false);
  assert.equal(rItemInSub.visibility, 'private');
  assert.equal(rItemInSub.lockedByParent, true);
  assert.equal(rItemInSub.lockedByLabel, 'Surprise Gift');
  assert.equal(rItemInFolder.visibility, 'shared');
  assert.deepEqual(rItemInFolder.sharedWithUids, ['alice', 'bob']);

  // Owner always sees everything
  assert.equal(canAccessResolved(rSub, 'owner_1', true), true);
  assert.equal(canAccessResolved(rItemInSub, 'owner_1', true), true);
  // Collaborators see parent folder and its shared item, NOT private sub-folder or its items
  assert.equal(canAccessResolved(rFolder, 'alice', false), true);
  assert.equal(canAccessResolved(rItemInFolder, 'alice', false), true);
  assert.equal(canAccessResolved(rSub, 'alice', false), false);
  assert.equal(canAccessResolved(rItemInSub, 'alice', false), false);
  assert.equal(canAccessResolved(rFolder, 'stranger', false), false);
});

test('Space private overrides public folder and public item strictly', () => {
  const folder = makeCol('f_1', 'Showcase', { visibility: 'public' });
  const item = makeNode('n_1', 'Lamp', { collectionId: 'f_1', visibility: 'public' });

  const rFolder = resolveCollectionVisibility('private', [folder], folder, 'Private Space');
  const rItem = resolveNodeVisibility('private', [folder], item, 'Private Space');

  assert.equal(rFolder.visibility, 'private');
  assert.equal(rFolder.lockedByParent, true);
  assert.equal(rFolder.lockedByLabel, 'Private Space');
  assert.equal(rItem.visibility, 'private');
  assert.equal(rItem.lockedByParent, true);
  assert.equal(canAccessResolved(rFolder, 'alice', false), false);
  assert.equal(canAccessResolved(rItem, 'alice', false), false);
  assert.equal(canAccessResolved(rItem, 'owner_1', true), true);
});

test('Parent shared [alice, bob] + child shared [bob, charlie] intersects strictly to [bob]', () => {
  const parent = makeCol('f_p', 'Work', { visibility: 'shared', sharedWithUids: ['alice', 'bob'] });
  const child = makeCol('f_c', 'Budget', {
    parentId: 'f_p',
    visibility: 'shared',
    sharedWithUids: ['bob', 'charlie'],
  });
  const cols = [parent, child];
  const rChild = resolveCollectionVisibility('public', cols, child);

  assert.equal(rChild.visibility, 'shared');
  assert.deepEqual(rChild.sharedWithUids, ['bob']);
  assert.equal(rChild.inheritedFromParent, true);
  assert.equal(canAccessResolved(rChild, 'bob', false), true);
  assert.equal(canAccessResolved(rChild, 'alice', false), false);
  assert.equal(canAccessResolved(rChild, 'charlie', false), false);
});

test('Disjoint shared scopes collapse safely to private', () => {
  const parent = makeCol('f_p', 'Team A', { visibility: 'shared', sharedWithUids: ['alice'] });
  const child = makeCol('f_c', 'Team B', {
    parentId: 'f_p',
    visibility: 'shared',
    sharedWithUids: ['bob'],
  });
  const rChild = resolveCollectionVisibility('shared', [parent, child], child);

  assert.equal(rChild.visibility, 'private');
  assert.equal(canAccessResolved(rChild, 'alice', false), false);
  assert.equal(canAccessResolved(rChild, 'bob', false), false);
});

test('Shared parent prevents child from widening to public', () => {
  const parent = makeCol('f_p', 'Friends Only', { visibility: 'shared', sharedWithUids: ['alice'] });
  const child = makeCol('f_c', 'Attempt Public', { parentId: 'f_p', visibility: 'public' });
  const rChild = resolveCollectionVisibility('public', [parent, child], child);

  assert.equal(rChild.visibility, 'shared');
  assert.deepEqual(rChild.sharedWithUids, ['alice']);
  assert.equal(rChild.inheritedFromParent, true);
  assert.equal(canAccessResolved(rChild, 'alice', false), true);
  assert.equal(canAccessResolved(rChild, 'stranger', false), false);
});

test('Public parent allows private sub-folder without hiding parent', () => {
  const parent = makeCol('f_p', 'Public List', { visibility: 'public' });
  const sub = makeCol('f_s', 'Draft Notes', { parentId: 'f_p', visibility: 'private' });
  const cols = [parent, sub];

  assert.equal(canAccessResolved(resolveCollectionVisibility('public', cols, parent), 'anyone', false), true);
  assert.equal(canAccessResolved(resolveCollectionVisibility('public', cols, sub), 'anyone', false), false);
});

test('collectDescendantTargets returns recursive sub-folders and nested items safely', () => {
  const root = makeCol('f_root', 'Root');
  const child = makeCol('f_child', 'Child', { parentId: 'f_root' });
  const grand = makeCol('f_grand', 'Grand', { parentId: 'f_child' });
  const other = makeCol('f_other', 'Other');

  const nRoot = makeNode('n_1', 'A', { collectionId: 'f_root' });
  const nChild = makeNode('n_2', 'B', { collectionId: 'f_child' });
  const nGrand = makeNode('n_3', 'C', { collectionId: 'f_grand' });
  const nOther = makeNode('n_4', 'D', { collectionId: 'f_other' });

  const targets = collectDescendantTargets(
    'f_root',
    [root, child, grand, other],
    [nRoot, nChild, nGrand, nOther]
  );

  assert.deepEqual(targets.collectionIds.sort(), ['f_child', 'f_grand']);
  assert.deepEqual(targets.nodeIds.sort(), ['n_1', 'n_2', 'n_3']);
});

test('Creator always keeps access to their own private sub-folder inside a shared folder', () => {
  const parent = makeCol('f_p', 'Shared', { visibility: 'shared', sharedWithUids: ['alice', 'bob'], createdBy: 'owner_1' });
  const alicePrivate = makeCol('f_a', 'Alice Scratchpad', {
    parentId: 'f_p',
    visibility: 'private',
    createdBy: 'alice',
  });
  const r = resolveCollectionVisibility('shared', [parent, alicePrivate], alicePrivate);
  assert.equal(r.visibility, 'private');
  assert.equal(canAccessResolved(r, 'alice', false, alicePrivate.createdBy), true);
  assert.equal(canAccessResolved(r, 'bob', false, alicePrivate.createdBy), false);
  assert.equal(canAccessResolved(r, 'owner_1', true, alicePrivate.createdBy), true);
});

test('3-layer widenParents promotes L3 -> L2 -> L1 -> Space and pins unrelated siblings', () => {
  const l1 = makeCol('l1', 'Home', { visibility: 'private' });
  const l1Sib = makeCol('l1_sib', 'Private Taxes'); // undefined => inherited private from Space
  const l2 = makeCol('l2', 'Living Room', { parentId: 'l1' });
  const l2Sib = makeCol('l2_sib', 'Receipts', { parentId: 'l1' }); // undefined => inherited private from L1
  const l3 = makeCol('l3', 'Sofa Picks', { parentId: 'l2' });

  const plan = buildVisibilityMutationPlan({
    spaceId: 'sp_1',
    spaceVisibility: 'private',
    collections: [l1, l1Sib, l2, l2Sib, l3],
    nodes: [],
    targetKind: 'collection',
    targetId: 'l3',
    nextVisibility: 'public',
    nextSharedWithUids: ['should_be_dropped'],
    options: { widenParents: true },
    canWidenSpace: true,
  });

  assert.equal(plan.blockedBySpace, false);
  assert.equal(plan.newSpaceVisibility, 'public');
  assert.deepEqual(plan.widenedAncestorIds, ['l1', 'l2']);
  assert.ok(plan.pinnedSiblingIds.includes('l1_sib'));
  assert.ok(plan.pinnedSiblingIds.includes('l2_sib'));

  const l3Op = plan.ops.find((op) => op.kind === 'collection' && op.id === 'l3');
  assert.equal(l3Op?.visibility, 'public');
  assert.deepEqual(l3Op?.sharedWithUids, []);

  const l1SibOp = plan.ops.find((op) => op.kind === 'collection' && op.id === 'l1_sib');
  assert.equal(l1SibOp?.visibility, 'private');
  const l2SibOp = plan.ops.find((op) => op.kind === 'collection' && op.id === 'l2_sib');
  assert.equal(l2SibOp?.visibility, 'private');
});

test('3-layer widenParents unions shared UIDs when adding a new person to L3', () => {
  const l1 = makeCol('l1', 'Trip', { visibility: 'shared', sharedWithUids: ['alice', 'bob'] });
  const l2 = makeCol('l2', 'Hotels', { parentId: 'l1', visibility: 'shared', sharedWithUids: ['alice'] });
  const l3 = makeCol('l3', 'Goa', { parentId: 'l2', visibility: 'shared', sharedWithUids: ['alice'] });

  const constraint = getParentPathConstraint('shared', [l1, l2, l3], 'l2', 'shared', ['charlie']);
  assert.equal(constraint.needsWiden, true);
  assert.equal(constraint.ancestorCount, 2);

  const plan = buildVisibilityMutationPlan({
    spaceId: 'sp_1',
    spaceVisibility: 'shared',
    collections: [l1, l2, l3],
    nodes: [],
    targetKind: 'collection',
    targetId: 'l3',
    nextVisibility: 'shared',
    nextSharedWithUids: ['alice', 'charlie'],
    options: { widenParents: true },
    canWidenSpace: true,
  });

  const l1Op = plan.ops.find((op) => op.kind === 'collection' && op.id === 'l1');
  const l2Op = plan.ops.find((op) => op.kind === 'collection' && op.id === 'l2');
  assert.deepEqual(l1Op?.sharedWithUids.sort(), ['alice', 'bob', 'charlie']);
  assert.deepEqual(l2Op?.sharedWithUids.sort(), ['alice', 'charlie']);
});

test('Non-owner attempting to widen a private Space flags blockedBySpace', () => {
  const l1 = makeCol('l1', 'Docs');
  const plan = buildVisibilityMutationPlan({
    spaceId: 'sp_1',
    spaceVisibility: 'private',
    collections: [l1],
    nodes: [],
    targetKind: 'collection',
    targetId: 'l1',
    nextVisibility: 'public',
    options: { widenParents: true },
    canWidenSpace: false,
  });

  assert.equal(plan.blockedBySpace, true);
  assert.equal(plan.newSpaceVisibility, undefined);
});

test('widenParents pins siblings that relied on parent shared cap (capped public or empty sharedWithUids)', () => {
  const l1 = makeCol('l1', 'Parent', { visibility: 'shared', sharedWithUids: ['alice'] });
  const sibCappedPublic = makeCol('sib_pub', 'Capped Public', { parentId: 'l1', visibility: 'public' });
  const sibAllShared = makeCol('sib_all', 'Implicit Shared', { parentId: 'l1', visibility: 'shared', sharedWithUids: [] });
  const target = makeCol('target', 'Promote Me', { parentId: 'l1', visibility: 'shared', sharedWithUids: ['alice'] });
  const nodeCapped = makeNode('n_cap', 'Item', { collectionId: 'l1', visibility: 'public' });

  const plan = buildVisibilityMutationPlan({
    spaceId: 'sp_1',
    spaceVisibility: 'public',
    collections: [l1, sibCappedPublic, sibAllShared, target],
    nodes: [nodeCapped],
    targetKind: 'collection',
    targetId: 'target',
    nextVisibility: 'public',
    options: { widenParents: true },
    canWidenSpace: true,
  });

  const sibPubOp = plan.ops.find((op) => op.kind === 'collection' && op.id === 'sib_pub');
  const sibAllOp = plan.ops.find((op) => op.kind === 'collection' && op.id === 'sib_all');
  const nodeOp = plan.ops.find((op) => op.kind === 'node' && op.id === 'n_cap');

  assert.equal(sibPubOp?.visibility, 'shared');
  assert.deepEqual(sibPubOp?.sharedWithUids, ['alice']);
  assert.equal(sibAllOp?.visibility, 'shared');
  assert.deepEqual(sibAllOp?.sharedWithUids, ['alice']);
  assert.equal(nodeOp?.visibility, 'shared');
  assert.deepEqual(nodeOp?.sharedWithUids, ['alice']);
});

test('Space sharedWithUids caps folder & sibling pages accurately (1 person, 3 people, private)', () => {
  const folder = makeCol('f_mix', 'Mixed Folder', { visibility: 'shared', sharedWithUids: [] });
  const p1 = makeNode('n_1', 'One Person Page', {
    collectionId: 'f_mix',
    visibility: 'shared',
    sharedWithUids: ['alice'],
  });
  const p3 = makeNode('n_3', 'Three People Page', {
    collectionId: 'f_mix',
    visibility: 'shared',
    sharedWithUids: ['alice', 'bob', 'charlie'],
  });
  const pPriv = makeNode('n_p', 'Private Page', {
    collectionId: 'f_mix',
    visibility: 'private',
  });

  const spaceUids = ['alice', 'bob', 'charlie'];
  const rFolder = resolveCollectionVisibility('shared', [folder], folder, 'Home', spaceUids);
  const r1 = resolveNodeVisibility('shared', [folder], p1, 'Home', spaceUids);
  const r3 = resolveNodeVisibility('shared', [folder], p3, 'Home', spaceUids);
  const rPriv = resolveNodeVisibility('shared', [folder], pPriv, 'Home', spaceUids);

  assert.deepEqual(rFolder.sharedWithUids, ['alice', 'bob', 'charlie']);
  assert.deepEqual(r1.sharedWithUids, ['alice']);
  assert.deepEqual(r3.sharedWithUids, ['alice', 'bob', 'charlie']);
  assert.equal(rPriv.visibility, 'private');
  assert.deepEqual(rPriv.sharedWithUids, []);

  // Narrowing Space to ['alice'] caps Folder and Page 3 immediately while leaving Private alone
  const narrowFolder = resolveCollectionVisibility('shared', [folder], folder, 'Home', ['alice']);
  const narrow3 = resolveNodeVisibility('shared', [folder], p3, 'Home', ['alice']);
  const narrowPriv = resolveNodeVisibility('shared', [folder], pPriv, 'Home', ['alice']);
  assert.deepEqual(narrowFolder.sharedWithUids, ['alice']);
  assert.deepEqual(narrow3.sharedWithUids, ['alice']);
  assert.equal(narrowPriv.visibility, 'private');
  assert.deepEqual(narrowPriv.sharedWithUids, []);

  // Widening Page 3 to include 'dave' promotes Space sharedWithUids to union and pins sibling
  const sibRoot = makeCol('f_sib', 'Root Sibling');
  const plan = buildVisibilityMutationPlan({
    spaceId: 'sp_1',
    spaceVisibility: 'shared',
    spaceSharedWithUids: ['alice', 'bob'],
    collections: [folder, sibRoot],
    nodes: [p1, p3, pPriv],
    targetKind: 'node',
    targetId: 'n_3',
    nextVisibility: 'shared',
    nextSharedWithUids: ['alice', 'bob', 'dave'],
    options: { widenParents: true },
    canWidenSpace: true,
  });
  assert.equal(plan.blockedBySpace, false);
  assert.equal(plan.newSpaceVisibility, 'shared');
  assert.deepEqual(plan.newSpaceSharedWithUids, ['alice', 'bob', 'dave']);
  const sibOp = plan.ops.find((op) => op.kind === 'collection' && op.id === 'f_sib');
  assert.equal(sibOp?.visibility, 'shared');
  assert.deepEqual(sibOp?.sharedWithUids, ['alice', 'bob']);
});
