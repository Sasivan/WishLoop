import type { CollectionItem, LoopNode, SpaceVisibility } from '../types/wishloop';

export interface VisibilityOptions {
  /** When true on a folder/page update, cascade visibility to all nested sub-folders and items. */
  applyToChildren?: boolean;
  /** When true on a nested update, widen constrained ancestor folders (and Space if owner) so the new visibility takes effect without leaking unrelated siblings. */
  widenParents?: boolean;
}

export interface ResolvedVisibility {
  /** Single canonical effective visibility state displayed & enforced everywhere. */
  visibility: SpaceVisibility;
  /** Effective allowed UIDs when visibility === 'shared' ([] means all Space members). */
  sharedWithUids: string[];
  /** True when an ancestor Space or Folder forces this item to stay private. */
  lockedByParent: boolean;
  /** Label of the ancestor that locked this item private, if any. */
  lockedByLabel?: string;
  /** Label of the nearest ancestor currently constraining this item (private lock or shared cap). */
  constrainedByLabel?: string;
  /** Visibility tier of the constraining ancestor, if any. */
  constrainedByVisibility?: SpaceVisibility;
  /** True when the effective state is narrower than the item's own stored state. */
  inheritedFromParent: boolean;
  /** Ancestor collection IDs from root down to immediate parent. */
  ancestorCollectionIds: string[];
}

export interface DescendantTargets {
  collectionIds: string[];
  nodeIds: string[];
}

export interface VisibilityPatchOp {
  kind: 'space' | 'collection' | 'node';
  id: string;
  visibility: SpaceVisibility;
  sharedWithUids: string[];
}

export interface VisibilityMutationPlan {
  ops: VisibilityPatchOp[];
  newSpaceVisibility?: SpaceVisibility;
  newSpaceSharedWithUids?: string[];
  widenedAncestorIds: string[];
  pinnedSiblingIds: string[];
  blockedBySpace: boolean;
}

function normalizeUids(uids?: string[]): string[] {
  if (!Array.isArray(uids) || uids.length === 0) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of uids) {
    const clean = typeof id === 'string' ? id.trim() : '';
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

function buildCollectionMap(collections: CollectionItem[]): Map<string, CollectionItem> {
  return new Map(collections.map((c) => [c.id, c]));
}

/**
 * Returns ancestor folders ordered from top-level root down to immediate parent (cycle-safe).
 */
export function getAncestorCollections(
  collectionId: string,
  colMap: Map<string, CollectionItem>
): CollectionItem[] {
  const chain: CollectionItem[] = [];
  const visited = new Set<string>([collectionId]);
  let curParentId = colMap.get(collectionId)?.parentId || '';

  while (curParentId && !visited.has(curParentId)) {
    visited.add(curParentId);
    const parent = colMap.get(curParentId);
    if (!parent) break;
    chain.unshift(parent);
    curParentId = parent.parentId || '';
  }

  return chain;
}

/**
 * Strict monotonic visibility combiner (child can never exceed parent scope):
 * - private (strict enclosure) overrides everything below it.
 * - shared parent + private child => child is private (allowed narrower override).
 * - shared parent [A, B] + shared child [B, C] => shared [B] (intersection prevents leaks).
 * - shared parent [A, B] + public child => shared [A, B] (cannot widen past parent).
 * - public parent + private/shared child => child's narrower state wins.
 *
 * Public is strictly one-side: whenever resolved visibility is 'public', sharedWithUids is [].
 */
function combineVisibilityStep(
  parentVis: SpaceVisibility,
  parentUids: string[],
  ownVis: SpaceVisibility | undefined,
  ownUidsRaw: string[] | undefined,
  parentLabel: string
): {
  visibility: SpaceVisibility;
  sharedWithUids: string[];
  lockedByParent: boolean;
  lockedByLabel?: string;
  constrainedByLabel?: string;
  constrainedByVisibility?: SpaceVisibility;
  inheritedFromParent: boolean;
} {
  if (parentVis === 'private') {
    return {
      visibility: 'private',
      sharedWithUids: [],
      lockedByParent: true,
      lockedByLabel: parentLabel,
      constrainedByLabel: parentLabel,
      constrainedByVisibility: 'private',
      inheritedFromParent: ownVis !== undefined && ownVis !== 'private',
    };
  }

  const ownUids = normalizeUids(ownUidsRaw);
  const resolvedOwnVis = ownVis ?? parentVis;

  if (resolvedOwnVis === 'private') {
    return {
      visibility: 'private',
      sharedWithUids: [],
      lockedByParent: false,
      inheritedFromParent: false,
    };
  }

  if (resolvedOwnVis === 'public') {
    if (parentVis === 'shared') {
      return {
        visibility: 'shared',
        sharedWithUids: parentUids,
        lockedByParent: false,
        constrainedByLabel: parentLabel,
        constrainedByVisibility: 'shared',
        inheritedFromParent: true,
      };
    }
    return {
      visibility: 'public',
      sharedWithUids: [],
      lockedByParent: false,
      inheritedFromParent: false,
    };
  }

  // resolvedOwnVis === 'shared'
  if (parentVis === 'public' || parentUids.length === 0) {
    return {
      visibility: 'shared',
      sharedWithUids: ownUids,
      lockedByParent: false,
      inheritedFromParent: false,
    };
  }

  if (ownUids.length === 0) {
    return {
      visibility: 'shared',
      sharedWithUids: parentUids,
      lockedByParent: false,
      constrainedByLabel: parentLabel,
      constrainedByVisibility: 'shared',
      inheritedFromParent: true,
    };
  }

  const parentSet = new Set(parentUids);
  const intersection = ownUids.filter((id) => parentSet.has(id));
  if (intersection.length === 0) {
    return {
      visibility: 'private',
      sharedWithUids: [],
      lockedByParent: false,
      constrainedByLabel: parentLabel,
      constrainedByVisibility: 'shared',
      inheritedFromParent: true,
    };
  }

  const narrowed = intersection.length !== ownUids.length;
  return {
    visibility: 'shared',
    sharedWithUids: intersection,
    lockedByParent: false,
    constrainedByLabel: narrowed ? parentLabel : undefined,
    constrainedByVisibility: narrowed ? 'shared' : undefined,
    inheritedFromParent: narrowed,
  };
}

/**
 * Resolves the single effective visibility state for a Folder or Page (CollectionItem).
 */
export function resolveCollectionVisibility(
  spaceVisibility: SpaceVisibility,
  collections: CollectionItem[],
  collection: CollectionItem,
  spaceName = 'Space',
  spaceSharedWithUids: string[] = []
): ResolvedVisibility {
  const colMap = buildCollectionMap(collections);
  const ancestors = getAncestorCollections(collection.id, colMap);

  let effVis: SpaceVisibility = spaceVisibility;
  let effUids: string[] = spaceVisibility === 'shared' ? normalizeUids(spaceSharedWithUids) : [];
  let lockedByParent = false;
  let lockedByLabel: string | undefined;
  let constrainedByLabel: string | undefined;
  let constrainedByVisibility: SpaceVisibility | undefined;
  let inheritedFromParent = false;

  for (const anc of ancestors) {
    const step = combineVisibilityStep(
      effVis,
      effUids,
      anc.visibility,
      anc.sharedWithUids,
      lockedByLabel || (effVis === spaceVisibility && !lockedByParent ? spaceName : anc.title)
    );
    effVis = step.visibility;
    effUids = step.sharedWithUids;
    if (step.lockedByParent && !lockedByParent) {
      lockedByParent = true;
      lockedByLabel = step.lockedByLabel;
    } else if (effVis === 'private' && !lockedByLabel) {
      lockedByLabel = anc.title;
    }
    if (step.constrainedByLabel) {
      constrainedByLabel = step.constrainedByLabel;
      constrainedByVisibility = step.constrainedByVisibility;
    }
    if (step.inheritedFromParent) inheritedFromParent = true;
  }

  const nearestLabel =
    lockedByLabel ||
    (ancestors.length > 0 ? ancestors[ancestors.length - 1].title : spaceName);

  const finalStep = combineVisibilityStep(
    effVis,
    effUids,
    collection.visibility,
    collection.sharedWithUids,
    nearestLabel
  );

  // Even when a child matches its parent's tier, if parent itself is narrower than 'public', expose it as constraint context.
  const fallbackConstraintLabel =
    finalStep.constrainedByLabel ||
    constrainedByLabel ||
    (effVis !== 'public' ? nearestLabel : undefined);
  const fallbackConstraintVis =
    finalStep.constrainedByVisibility ||
    constrainedByVisibility ||
    (effVis !== 'public' ? effVis : undefined);

  return {
    visibility: finalStep.visibility,
    sharedWithUids: finalStep.visibility === 'shared' ? finalStep.sharedWithUids : [],
    lockedByParent: lockedByParent || finalStep.lockedByParent,
    lockedByLabel:
      lockedByParent || finalStep.lockedByParent
        ? lockedByLabel || finalStep.lockedByLabel
        : undefined,
    constrainedByLabel: fallbackConstraintLabel,
    constrainedByVisibility: fallbackConstraintVis,
    inheritedFromParent: inheritedFromParent || finalStep.inheritedFromParent,
    ancestorCollectionIds: ancestors.map((a) => a.id),
  };
}

/**
 * Resolves the single effective visibility state for a LoopNode (item/branch).
 */
export function resolveNodeVisibility(
  spaceVisibility: SpaceVisibility,
  collections: CollectionItem[],
  node: LoopNode,
  spaceName = 'Space',
  spaceSharedWithUids: string[] = []
): ResolvedVisibility {
  const colMap = buildCollectionMap(collections);
  const parentCol = node.collectionId ? colMap.get(node.collectionId) : undefined;
  const normSpaceUids = spaceVisibility === 'shared' ? normalizeUids(spaceSharedWithUids) : [];

  if (!parentCol) {
    const step = combineVisibilityStep(
      spaceVisibility,
      normSpaceUids,
      node.visibility,
      node.sharedWithUids,
      spaceName
    );
    return {
      visibility: step.visibility,
      sharedWithUids: step.visibility === 'shared' ? step.sharedWithUids : [],
      lockedByParent: step.lockedByParent,
      lockedByLabel: step.lockedByParent ? step.lockedByLabel : undefined,
      constrainedByLabel:
        step.constrainedByLabel || (spaceVisibility !== 'public' ? spaceName : undefined),
      constrainedByVisibility:
        step.constrainedByVisibility || (spaceVisibility !== 'public' ? spaceVisibility : undefined),
      inheritedFromParent: step.inheritedFromParent,
      ancestorCollectionIds: [],
    };
  }

  const folderResolved = resolveCollectionVisibility(
    spaceVisibility,
    collections,
    parentCol,
    spaceName,
    normSpaceUids
  );
  const step = combineVisibilityStep(
    folderResolved.visibility,
    folderResolved.sharedWithUids,
    node.visibility,
    node.sharedWithUids,
    folderResolved.lockedByLabel || parentCol.title
  );

  return {
    visibility: step.visibility,
    sharedWithUids: step.visibility === 'shared' ? step.sharedWithUids : [],
    lockedByParent: folderResolved.lockedByParent || step.lockedByParent,
    lockedByLabel:
      folderResolved.lockedByParent || step.lockedByParent
        ? folderResolved.lockedByLabel || step.lockedByLabel
        : undefined,
    constrainedByLabel:
      step.constrainedByLabel ||
      folderResolved.constrainedByLabel ||
      (folderResolved.visibility !== 'public' ? parentCol.title : undefined),
    constrainedByVisibility:
      step.constrainedByVisibility ||
      folderResolved.constrainedByVisibility ||
      (folderResolved.visibility !== 'public' ? folderResolved.visibility : undefined),
    inheritedFromParent: folderResolved.inheritedFromParent || step.inheritedFromParent,
    ancestorCollectionIds: [...folderResolved.ancestorCollectionIds, parentCol.id],
  };
}

/**
 * Determines whether a viewer can see a resource given its ResolvedVisibility.
 */
export function canAccessResolved(
  resolved: ResolvedVisibility,
  viewerUid: string,
  isSpaceOwner: boolean,
  creatorUid?: string
): boolean {
  if (isSpaceOwner) return true;
  if (viewerUid && creatorUid && viewerUid === creatorUid) return true;
  if (resolved.visibility === 'private') return false;
  if (resolved.visibility === 'public') return true;
  if (resolved.sharedWithUids.length === 0) return true;
  return Boolean(viewerUid && resolved.sharedWithUids.includes(viewerUid));
}

/**
 * Collects all descendant sub-folder IDs (recursive, cycle-safe) and all LoopNode IDs
 * contained in `rootCollectionId` or any of its descendant sub-folders.
 */
export function collectDescendantTargets(
  rootCollectionId: string,
  collections: CollectionItem[],
  nodes: LoopNode[]
): DescendantTargets {
  const childrenByParent = new Map<string, string[]>();
  for (const col of collections) {
    if (col.parentId && col.parentId !== col.id) {
      const list = childrenByParent.get(col.parentId) || [];
      list.push(col.id);
      childrenByParent.set(col.parentId, list);
    }
  }

  const visited = new Set<string>([rootCollectionId]);
  const descendantColIds: string[] = [];
  const queue: string[] = [rootCollectionId];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    const kids = childrenByParent.get(cur) || [];
    for (const kidId of kids) {
      if (visited.has(kidId)) continue;
      visited.add(kidId);
      descendantColIds.push(kidId);
      queue.push(kidId);
    }
  }

  const nodeIds = nodes
    .filter((n) => n.collectionId && visited.has(n.collectionId))
    .map((n) => n.id);

  return {
    collectionIds: descendantColIds,
    nodeIds,
  };
}

/**
 * Checks whether assigning `nextVisibility` / `nextSharedWithUids` to a collection inside `parentId`
 * (or directly under the Space root when `parentId` is empty) requires widening parent(s).
 */
export function getParentPathConstraint(
  spaceVisibility: SpaceVisibility,
  collections: CollectionItem[],
  parentId: string,
  nextVisibility: SpaceVisibility,
  nextSharedWithUids: string[] = [],
  spaceName = 'Space'
): { needsWiden: boolean; blockedLabel?: string; ancestorCount: number } {
  if (nextVisibility === 'private') {
    return { needsWiden: false, ancestorCount: 0 };
  }
  const colMap = buildCollectionMap(collections);
  const parentCol = parentId ? colMap.get(parentId) : undefined;
  const chain = parentCol
    ? [...getAncestorCollections(parentCol.id, colMap), parentCol]
    : [];

  const reqUids = nextVisibility === 'shared' ? normalizeUids(nextSharedWithUids) : [];
  let needsWiden = false;
  let blockedLabel: string | undefined;
  let ancestorCount = 0;

  // Space check
  if (
    spaceVisibility === 'private' ||
    (spaceVisibility === 'shared' && nextVisibility === 'public')
  ) {
    needsWiden = true;
    blockedLabel = spaceName;
    ancestorCount += 1;
  }

  for (const anc of chain) {
    const ancVis = anc.visibility ?? spaceVisibility;
    const ancUids = normalizeUids(anc.sharedWithUids);
    const blocksTier =
      ancVis === 'private' ||
      (ancVis === 'shared' && nextVisibility === 'public');
    const blocksUsers =
      ancVis === 'shared' &&
      nextVisibility === 'shared' &&
      ancUids.length > 0 &&
      (reqUids.length === 0 || reqUids.some((id) => !ancUids.includes(id)));

    if (blocksTier || blocksUsers) {
      needsWiden = true;
      if (!blockedLabel) blockedLabel = anc.title;
      ancestorCount += 1;
    }
  }

  return { needsWiden, blockedLabel, ancestorCount };
}

/**
 * Computes an atomic, leak-free mutation plan for changing visibility at any layer (L1/L2/L3/node).
 * - Public is strictly one-side (always writes sharedWithUids: []).
 * - When `applyToChildren` is true, cascades down to all nested sub-folders and items.
 * - When `widenParents` is true, widens ONLY the constraining ancestor chain (and Space if owner),
 *   and pins unrelated sibling collections that relied on the parent's previous restriction so they never leak.
 */
export function buildVisibilityMutationPlan(params: {
  spaceId: string;
  spaceVisibility: SpaceVisibility;
  spaceSharedWithUids?: string[];
  collections: CollectionItem[];
  nodes: LoopNode[];
  targetKind: 'collection' | 'node';
  targetId: string;
  nextVisibility: SpaceVisibility;
  nextSharedWithUids?: string[];
  options?: VisibilityOptions;
  canWidenSpace: boolean;
}): VisibilityMutationPlan {
  const {
    spaceId,
    spaceVisibility,
    collections,
    nodes,
    targetKind,
    targetId,
    nextVisibility,
    options,
    canWidenSpace,
  } = params;

  const normSpaceUids =
    spaceVisibility === 'shared' ? normalizeUids(params.spaceSharedWithUids) : [];
  const cleanUids = nextVisibility === 'shared' ? normalizeUids(params.nextSharedWithUids) : [];
  const colMap = buildCollectionMap(collections);
  const opMap = new Map<string, VisibilityPatchOp>();
  const setOp = (op: VisibilityPatchOp) => {
    opMap.set(`${op.kind}:${op.id}`, op);
  };

  setOp({
    kind: targetKind,
    id: targetId,
    visibility: nextVisibility,
    sharedWithUids: cleanUids,
  });

  if (options?.applyToChildren && targetKind === 'collection') {
    const descendants = collectDescendantTargets(targetId, collections, nodes);
    for (const cid of descendants.collectionIds) {
      setOp({ kind: 'collection', id: cid, visibility: nextVisibility, sharedWithUids: cleanUids });
    }
    for (const nid of descendants.nodeIds) {
      setOp({ kind: 'node', id: nid, visibility: nextVisibility, sharedWithUids: cleanUids });
    }
  }

  const widenedAncestorIds: string[] = [];
  const pinnedSiblingIds: string[] = [];
  let newSpaceVisibility: SpaceVisibility | undefined;
  let newSpaceSharedWithUids: string[] | undefined;
  let blockedBySpace = false;

  if (options?.widenParents && nextVisibility !== 'private') {
    let parentChain: CollectionItem[] = [];
    let directChildCollectionId = targetKind === 'collection' ? targetId : '';
    if (targetKind === 'collection') {
      parentChain = getAncestorCollections(targetId, colMap);
    } else {
      const targetNode = nodes.find((n) => n.id === targetId);
      const immediateCol = targetNode?.collectionId ? colMap.get(targetNode.collectionId) : undefined;
      if (immediateCol) {
        parentChain = [...getAncestorCollections(immediateCol.id, colMap), immediateCol];
        directChildCollectionId = '';
      }
    }

    // Track the path collection IDs (target collection + all its ancestors) so we never pin our own path!
    const pathColIds = new Set<string>([
      ...(targetKind === 'collection' ? [targetId] : []),
      ...parentChain.map((c) => c.id),
    ]);

    // Walk top-down or bottom-up: compute each ancestor's previous effective visibility first.
    const prevResolvedById = new Map<string, ResolvedVisibility>();
    for (const anc of parentChain) {
      prevResolvedById.set(
        anc.id,
        resolveCollectionVisibility(spaceVisibility, collections, anc, 'Space', normSpaceUids)
      );
    }

    const shouldPinSibling = (
      ownVis: SpaceVisibility | undefined,
      ownUidsRaw: string[] | undefined,
      parentPrevVis: SpaceVisibility,
      parentPrevUids: string[]
    ): boolean => {
      if (!ownVis) return true;
      if (ownVis === 'public' && parentPrevVis !== 'public') return true;
      if (
        ownVis === 'shared' &&
        parentPrevVis === 'shared' &&
        parentPrevUids.length > 0 &&
        normalizeUids(ownUidsRaw).length === 0
      ) {
        return true;
      }
      return false;
    };

    // Widen Space if needed (tier upgrade OR expanding Space's selected-UID list)
    const spaceMissingUids =
      spaceVisibility === 'shared' &&
      normSpaceUids.length > 0 &&
      nextVisibility === 'shared' &&
      (cleanUids.length === 0 || cleanUids.some((id) => !normSpaceUids.includes(id)));
    const spaceBlocks =
      spaceVisibility === 'private' ||
      (spaceVisibility === 'shared' && nextVisibility === 'public') ||
      spaceMissingUids;
    if (spaceBlocks) {
      if (canWidenSpace) {
        const nextSpaceVis: SpaceVisibility =
          nextVisibility === 'public' || spaceVisibility === 'private'
            ? nextVisibility
            : spaceVisibility;
        const nextSpaceUids =
          nextSpaceVis === 'shared'
            ? cleanUids.length === 0
              ? []
              : normalizeUids([...normSpaceUids, ...cleanUids])
            : [];
        newSpaceVisibility = nextSpaceVis;
        newSpaceSharedWithUids = nextSpaceUids;
        setOp({
          kind: 'space',
          id: spaceId,
          visibility: nextSpaceVis,
          sharedWithUids: nextSpaceUids,
        });
        // Pin unrelated root collections that relied on the Space restriction so they never leak.
        for (const rootCol of collections) {
          if (rootCol.parentId && colMap.has(rootCol.parentId)) continue;
          if (pathColIds.has(rootCol.id)) continue;
          if (
            shouldPinSibling(
              rootCol.visibility,
              rootCol.sharedWithUids,
              spaceVisibility,
              normSpaceUids
            )
          ) {
            setOp({
              kind: 'collection',
              id: rootCol.id,
              visibility: spaceVisibility,
              sharedWithUids: normSpaceUids,
            });
            pinnedSiblingIds.push(rootCol.id);
          }
        }
        // Pin unfiled nodes that relied on the Space restriction so they do not accidentally leak.
        for (const node of nodes) {
          if (node.id === targetId && targetKind === 'node') continue;
          if (node.collectionId && colMap.has(node.collectionId)) continue;
          if (shouldPinSibling(node.visibility, node.sharedWithUids, spaceVisibility, normSpaceUids)) {
            setOp({
              kind: 'node',
              id: node.id,
              visibility: spaceVisibility,
              sharedWithUids: normSpaceUids,
            });
          }
        }
      } else {
        blockedBySpace = true;
      }
    }

    // Widen each constraining ancestor collection and pin its unrelated direct siblings.
    for (const anc of parentChain) {
      const prev = prevResolvedById.get(anc.id)!;
      const ancPrevVis = prev.visibility;
      const ancPrevUids = prev.sharedWithUids;

      const needsTierWiden =
        ancPrevVis === 'private' ||
        (ancPrevVis === 'shared' && nextVisibility === 'public');
      const needsUidWiden =
        ancPrevVis === 'shared' &&
        nextVisibility === 'shared' &&
        ancPrevUids.length > 0 &&
        (cleanUids.length === 0 || cleanUids.some((id) => !ancPrevUids.includes(id)));

      if (!needsTierWiden && !needsUidWiden) continue;

      const nextAncVis: SpaceVisibility = needsTierWiden ? nextVisibility : 'shared';
      const nextAncUids: string[] =
        nextAncVis === 'shared'
          ? cleanUids.length === 0
            ? []
            : normalizeUids([...ancPrevUids, ...cleanUids])
          : [];

      setOp({
        kind: 'collection',
        id: anc.id,
        visibility: nextAncVis,
        sharedWithUids: nextAncUids,
      });
      widenedAncestorIds.push(anc.id);

      // Pin direct sibling sub-folders under this ancestor that are NOT on the promoted path
      // and relied on the parent's previous restriction (inherited, capped public, or all-member shared).
      const directKids = collections.filter((c) => c.parentId === anc.id && !pathColIds.has(c.id));
      for (const sib of directKids) {
        if (opMap.has(`collection:${sib.id}`)) continue;
        if (shouldPinSibling(sib.visibility, sib.sharedWithUids, ancPrevVis, ancPrevUids)) {
          setOp({
            kind: 'collection',
            id: sib.id,
            visibility: ancPrevVis,
            sharedWithUids: ancPrevVis === 'shared' ? ancPrevUids : [],
          });
          pinnedSiblingIds.push(sib.id);
        }
      }

      // Pin direct nodes inside this ancestor (unless it's our own target node).
      for (const n of nodes) {
        if (n.collectionId !== anc.id) continue;
        if (targetKind === 'node' && n.id === targetId) continue;
        if (opMap.has(`node:${n.id}`)) continue;
        if (shouldPinSibling(n.visibility, n.sharedWithUids, ancPrevVis, ancPrevUids)) {
          setOp({
            kind: 'node',
            id: n.id,
            visibility: ancPrevVis,
            sharedWithUids: ancPrevVis === 'shared' ? ancPrevUids : [],
          });
        }
      }
    }

    // Silence unused-var check intent: directChildCollectionId is represented via pathColIds
    void directChildCollectionId;
  }

  return {
    ops: Array.from(opMap.values()),
    newSpaceVisibility,
    newSpaceSharedWithUids,
    widenedAncestorIds,
    pinnedSiblingIds,
    blockedBySpace,
  };
}

