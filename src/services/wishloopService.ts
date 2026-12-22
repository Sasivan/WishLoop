import {
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  deleteDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType, type User } from '../firebase';
import { createSafeLogger, safeSerializeError } from '../utils/safeLogger.ts';
import { classifyFirestoreError, SafeAppError, toUserFacingError } from '../utils/safeErrors.ts';

const serviceLogger = createSafeLogger('wishloop-service');
import {
  FIELD_LIMITS,
  ID_PATTERN,
  USERNAME_PATTERN,
  type BranchMessage,
  type CollectionItem,
  type CollectionKind,
  type DecisionEvent,
  type DecisionStatus,
  type ExtractedLinkMetadata,
  type FriendRecord,
  type FriendRequest,
  type LoopNode,
  type MemberRole,
  type MessageType,
  type NodeType,
  type SiteMediaItem,
  type SiteMediaKind,
  type Space,
  type SpaceInvite,
  type SpaceMember,
  type SpaceVisibility,
  type UserMembership,
  type UsernameRecord,
  type UserPublicProfile,
} from '../types/wishloop';
import { isSafeAvatarRef, parseDiceBearAvatar } from '../utils/avatar';
import { extractDomain, isSafeHttpUrl, isSafeMediaUrl, slugId } from '../utils/urlSafety';
import {
  canAccessResolved,
  resolveCollectionVisibility,
  resolveNodeVisibility,
  type VisibilityMutationPlan,
} from '../utils/visibility';

function clamp(val: string | undefined | null, max: number): string {
  return (val ?? '').trim().slice(0, max);
}

function sanitizeUidList(uids?: string[]): string[] {
  if (!Array.isArray(uids)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of uids) {
    const clean = clamp(raw, FIELD_LIMITS.id);
    if (clean && ID_PATTERN.test(clean) && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
      if (out.length >= 50) break;
    }
  }
  return out;
}

function sanitizeSpecs(specs: Record<string, string> | undefined): Record<string, string> {
  if (!specs) return {};
  const entries = Object.entries(specs)
    .map(([k, v]) => [k.trim().slice(0, 40), String(v ?? '').trim().slice(0, 120)] as const)
    .filter(([k, v]) => k.length > 0 && v.length > 0)
    .slice(0, FIELD_LIMITS.maxSpecs);
  return Object.fromEntries(entries);
}

async function parseApiJsonSafely<T>(res: Response): Promise<(T & { error?: string; code?: string; requestId?: string }) | null> {
  try {
    return (await res.json()) as T & { error?: string; code?: string; requestId?: string };
  } catch {
    return null;
  }
}

export async function extractUrlMetadata(
  rawUrl: string,
  titleHint?: string
): Promise<ExtractedLinkMetadata> {
  let res: Response;
  try {
    res = await fetch('/api/extract-metadata', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: rawUrl.trim(),
        titleHint: titleHint ? titleHint.trim().slice(0, 160) : undefined,
      }),
    });
  } catch (err) {
    throw new SafeAppError({
      category: 'network',
      code: 'network_error',
      userMessage: toUserFacingError(err, 'Could not reach the link preview service. Please check your connection.'),
      retryable: true,
    });
  }
  const data = await parseApiJsonSafely<ExtractedLinkMetadata>(res);
  if (!res.ok || !data) {
    const fallback =
      res.status === 429
        ? 'Too many link preview requests. Please wait a moment and try again.'
        : 'Could not inspect this link.';
    throw new SafeAppError({
      category: 'api',
      code: data?.code || `http_${res.status}`,
      userMessage: data?.error ? toUserFacingError(new Error(data.error), fallback) : fallback,
      correlationId: data?.requestId || res.headers.get('X-Request-Id') || undefined,
      retryable: res.status === 429 || res.status >= 500,
    });
  }
  return data;
}

export async function uploadMediaFile(
  file: File
): Promise<{ url: string; mimeType: string; mediaKind: SiteMediaKind; size: number }> {
  const MAX_BYTES = 10 * 1024 * 1024;
  if (file.size > MAX_BYTES) {
    throw new SafeAppError({
      category: 'upload',
      code: 'invalid_file_size',
      userMessage: 'File is too large. Please upload a file under 10 MB.',
    });
  }
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new SafeAppError({
      category: 'auth',
      code: 'auth_required',
      userMessage: 'Please sign in to upload media files.',
    });
  }
  let idToken: string;
  try {
    idToken = await currentUser.getIdToken();
  } catch {
    throw new SafeAppError({
      category: 'auth',
      code: 'token_error',
      userMessage: 'Your sign-in session could not be verified. Please sign in again.',
    });
  }
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () =>
      reject(
        new SafeAppError({
          category: 'upload',
          code: 'file_read_error',
          userMessage: 'Could not read the selected file.',
        })
      );
    reader.readAsDataURL(file);
  });
  let res: Response;
  try {
    res = await fetch('/api/upload-media', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        dataUrl,
        filename: file.name,
      }),
    });
  } catch (err) {
    throw new SafeAppError({
      category: 'network',
      code: 'network_error',
      userMessage: toUserFacingError(err, 'Network error while uploading media. Please try again.'),
      retryable: true,
    });
  }
  const data = await parseApiJsonSafely<{
    url?: string;
    mimeType?: string;
    mediaKind?: SiteMediaKind;
    size?: number;
  }>(res);
  if (!res.ok || !data?.url) {
    const fallback =
      res.status === 401
        ? 'Please sign in again to upload media files.'
        : res.status === 429
        ? 'Too many uploads. Please wait a moment before trying again.'
        : res.status === 413
        ? 'File is too large. Please upload a file under 10 MB.'
        : res.status === 507
        ? 'Upload storage quota reached. Please try again later.'
        : 'Could not upload media file.';
    throw new SafeAppError({
      category: 'upload',
      code: data?.code || `http_${res.status}`,
      userMessage: data?.error ? toUserFacingError(new Error(data.error), fallback) : fallback,
      correlationId: data?.requestId || res.headers.get('X-Request-Id') || undefined,
      retryable: res.status === 429 || res.status >= 500,
    });
  }
  const allowedKind: SiteMediaKind =
    data.mediaKind === 'video' || data.mediaKind === 'audio' || data.mediaKind === 'file'
      ? data.mediaKind
      : 'image';
  return {
    url: data.url,
    mimeType: data.mimeType || file.type || 'image/png',
    mediaKind: allowedKind,
    size: data.size || file.size,
  };
}

const profileSyncInFlight = new Map<string, Promise<void>>();

export async function syncUserProfile(user: User, theme: 'light' | 'dark'): Promise<void> {
  const existing = profileSyncInFlight.get(user.uid);
  if (existing) return existing;

  const task = (async () => {
    const uid = user.uid;
    const displayName = clamp(user.displayName || user.email?.split('@')[0] || 'Member', FIELD_LIMITS.displayName);
    const photoUrl = isSafeHttpUrl(user.photoURL) ? clamp(user.photoURL, FIELD_LIMITS.photoUrl) : '';
    const email = clamp(user.email || '', FIELD_LIMITS.email);

    const publicRef = doc(db, 'users', uid);
    try {
      const existingPublic = await getDoc(publicRef);
      if (!existingPublic.exists()) {
        await setDoc(publicRef, {
          uid,
          displayName,
          photoUrl,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        const data = existingPublic.data();
        const existingPhoto = typeof data.photoUrl === 'string' ? data.photoUrl : '';
        const keepCustomAvatar = Boolean(parseDiceBearAvatar(existingPhoto));
        const nextPhoto = keepCustomAvatar ? existingPhoto : photoUrl;
        if (data.displayName !== displayName || data.photoUrl !== nextPhoto) {
          await updateDoc(publicRef, {
            displayName,
            photoUrl: nextPhoto,
            updatedAt: serverTimestamp(),
          });
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
    }

    const privateRef = doc(db, 'users', uid, 'private', 'profile');
    let shouldSeedDefault = false;
    try {
      const existingSpaces = await getDocs(
        query(collection(db, 'users', uid, 'memberships'), limit(1))
      );
      shouldSeedDefault = existingSpaces.empty;

      await setDoc(
        privateRef,
        {
          uid,
          email,
          theme,
          seededDefaultSpace: !shouldSeedDefault,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}/private/profile`);
    }

    if (shouldSeedDefault) {
      await createSpace(user, {
        name: 'My Workspace',
        description: '',
        visibility: 'private',
      });
      try {
        await setDoc(
          privateRef,
          {
            uid,
            email,
            theme,
            seededDefaultSpace: true,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/private/profile`);
      }
    }
  })().finally(() => {
    profileSyncInFlight.delete(user.uid);
  });

  profileSyncInFlight.set(user.uid, task);
  return task;
}

export async function updateUserThemePreference(uid: string, email: string, theme: 'light' | 'dark'): Promise<void> {
  const privateRef = doc(db, 'users', uid, 'private', 'profile');
  try {
    await setDoc(
      privateRef,
      {
        uid,
        email: clamp(email, FIELD_LIMITS.email),
        theme,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/private/profile`);
  }
}

export function subscribeUserMemberships(
  uid: string,
  onData: (memberships: UserMembership[]) => void
): Unsubscribe {
  const path = `users/${uid}/memberships`;
  const q = query(collection(db, 'users', uid, 'memberships'), orderBy('joinedAt', 'desc'), limit(40));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .filter((d) => !d.metadata.hasPendingWrites)
        .map((d) => d.data() as UserMembership);
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export function subscribeSpaceBundle(
  spaceId: string,
  handlers: {
    onSpace: (space: Space | null) => void;
    onMembers: (members: SpaceMember[]) => void;
    onCollections: (collections: CollectionItem[]) => void;
    onNodes: (nodes: LoopNode[]) => void;
  }
): () => void {
  const unsubSpace = onSnapshot(
    doc(db, 'spaces', spaceId),
    (snap) => {
      handlers.onSpace(snap.exists() ? (snap.data() as Space) : null);
    },
    (err) => handleFirestoreError(err, OperationType.GET, `spaces/${spaceId}`)
  );

  const unsubMembers = onSnapshot(
    query(collection(db, 'spaces', spaceId, 'members'), orderBy('joinedAt', 'asc'), limit(50)),
    (snap) => {
      handlers.onMembers(snap.docs.map((d) => d.data() as SpaceMember));
    },
    (err) => handleFirestoreError(err, OperationType.LIST, `spaces/${spaceId}/members`)
  );

  const unsubCollections = onSnapshot(
    query(collection(db, 'spaces', spaceId, 'collections'), orderBy('createdAt', 'asc'), limit(50)),
    (snap) => {
      handlers.onCollections(snap.docs.map((d) => d.data() as CollectionItem));
    },
    (err) => handleFirestoreError(err, OperationType.LIST, `spaces/${spaceId}/collections`)
  );

  const unsubNodes = onSnapshot(
    query(collection(db, 'spaces', spaceId, 'nodes'), orderBy('createdAt', 'asc'), limit(200)),
    (snap) => {
      handlers.onNodes(snap.docs.map((d) => d.data() as LoopNode));
    },
    (err) => handleFirestoreError(err, OperationType.LIST, `spaces/${spaceId}/nodes`)
  );

  return () => {
    unsubSpace();
    unsubMembers();
    unsubCollections();
    unsubNodes();
  };
}

export function subscribeNodeThread(
  spaceId: string,
  nodeId: string,
  onMessages: (messages: BranchMessage[]) => void,
  onDecisions: (decisions: DecisionEvent[]) => void
): () => void {
  const unsubMsgs = onSnapshot(
    query(
      collection(db, 'spaces', spaceId, 'nodes', nodeId, 'messages'),
      orderBy('createdAt', 'asc'),
      limit(150)
    ),
    (snap) => {
      onMessages(snap.docs.map((d) => d.data() as BranchMessage));
    },
    (err) => handleFirestoreError(err, OperationType.LIST, `spaces/${spaceId}/nodes/${nodeId}/messages`)
  );

  const unsubDecs = onSnapshot(
    query(
      collection(db, 'spaces', spaceId, 'nodes', nodeId, 'decisions'),
      orderBy('createdAt', 'desc'),
      limit(50)
    ),
    (snap) => {
      onDecisions(snap.docs.map((d) => d.data() as DecisionEvent));
    },
    (err) => handleFirestoreError(err, OperationType.LIST, `spaces/${spaceId}/nodes/${nodeId}/decisions`)
  );

  return () => {
    unsubMsgs();
    unsubDecs();
  };
}

export async function createSpace(
  user: User,
  input: {
    name: string;
    description: string;
    visibility: SpaceVisibility;
    starterFolders?: {
      tempId: string;
      title: string;
      parentId: string;
      kind: CollectionKind;
    }[];
  }
): Promise<string> {
  const spaceId = slugId('space');
  const ownerName = clamp(user.displayName || user.email?.split('@')[0] || 'Owner', FIELD_LIMITS.displayName);
  const photoUrl = isSafeHttpUrl(user.photoURL) ? clamp(user.photoURL, FIELD_LIMITS.photoUrl) : '';
  const cleanName = clamp(input.name, FIELD_LIMITS.spaceName);
  const cleanDesc = clamp(input.description, FIELD_LIMITS.spaceDescription);

  const batch = writeBatch(db);
  batch.set(doc(db, 'spaces', spaceId), {
    id: spaceId,
    name: cleanName,
    description: cleanDesc,
    visibility: input.visibility,
    ownerId: user.uid,
    ownerName,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'spaces', spaceId, 'members', user.uid), {
    uid: user.uid,
    displayName: ownerName,
    photoUrl,
    role: 'owner',
    inviteCode: '',
    joinedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'users', user.uid, 'memberships', spaceId), {
    spaceId,
    spaceName: cleanName,
    visibility: input.visibility,
    role: 'owner',
    joinedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `spaces/${spaceId}`);
  }

  if (input.starterFolders && input.starterFolders.length > 0) {
    const idMap = new Map<string, string>();
    for (const sf of input.starterFolders) {
      if (!sf.title.trim()) continue;
      const mappedParentId = sf.parentId ? idMap.get(sf.parentId) || '' : '';
      const createdId = await createCollection(spaceId, user, {
        title: sf.title.trim(),
        occasion: '',
        description: '',
        visibility: input.visibility,
        parentId: mappedParentId,
        kind: sf.kind || 'folder',
      });
      idMap.set(sf.tempId, createdId);
    }
  }

  return spaceId;
}

export async function updateSpaceDetails(
  spaceId: string,
  uid: string,
  input: {
    name: string;
    description: string;
    visibility: SpaceVisibility;
    sharedWithUids?: string[];
  }
): Promise<void> {
  const cleanName = clamp(input.name, FIELD_LIMITS.spaceName);
  const cleanDesc = clamp(input.description, FIELD_LIMITS.spaceDescription);
  const cleanUids =
    input.visibility === 'shared' ? sanitizeUidList(input.sharedWithUids) : [];
  const batch = writeBatch(db);
  batch.update(doc(db, 'spaces', spaceId), {
    name: cleanName,
    description: cleanDesc,
    visibility: input.visibility,
    sharedWithUids: cleanUids,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'users', uid, 'memberships', spaceId), {
    spaceName: cleanName,
    visibility: input.visibility,
  });
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `spaces/${spaceId}`);
  }
}

export async function fetchSpaceCollections(spaceId: string): Promise<CollectionItem[]> {
  if (!spaceId) return [];
  try {
    const snap = await getDocs(
      query(collection(db, 'spaces', spaceId, 'collections'), orderBy('createdAt', 'asc'), limit(60))
    );
    return snap.docs.map((d) => d.data() as CollectionItem);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `spaces/${spaceId}/collections`);
  }
}

export async function createCollection(
  spaceId: string,
  user: User,
  input: {
    title: string;
    occasion: string;
    description: string;
    visibility?: SpaceVisibility;
    parentId?: string;
    kind?: CollectionKind;
    sharedWithUids?: string[];
  }
): Promise<string> {
  const collectionId = slugId('col');
  const cleanParentId = clamp(input.parentId, FIELD_LIMITS.id);
  const visibility = input.visibility ?? 'shared';
  const sharedWithUids = visibility === 'shared' ? sanitizeUidList(input.sharedWithUids) : [];
  try {
    await setDoc(doc(db, 'spaces', spaceId, 'collections', collectionId), {
      id: collectionId,
      spaceId,
      title: clamp(input.title, FIELD_LIMITS.collectionTitle),
      occasion: clamp(input.occasion, FIELD_LIMITS.occasion),
      description: clamp(input.description, FIELD_LIMITS.collectionDescription),
      visibility,
      parentId: cleanParentId,
      kind: input.kind ?? 'folder',
      sharedWithUids,
      createdBy: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return collectionId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `spaces/${spaceId}/collections/${collectionId}`);
  }
}

export async function updateCollectionDetails(
  spaceId: string,
  collectionId: string,
  input: {
    title?: string;
    occasion?: string;
    description?: string;
    visibility?: SpaceVisibility;
    parentId?: string;
    kind?: CollectionKind;
    sharedWithUids?: string[];
  }
): Promise<void> {
  const patch: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (input.title !== undefined) patch.title = clamp(input.title, FIELD_LIMITS.collectionTitle);
  if (input.occasion !== undefined) patch.occasion = clamp(input.occasion, FIELD_LIMITS.occasion);
  if (input.description !== undefined) patch.description = clamp(input.description, FIELD_LIMITS.collectionDescription);
  if (input.visibility !== undefined) patch.visibility = input.visibility;
  if (input.parentId !== undefined) patch.parentId = clamp(input.parentId, FIELD_LIMITS.id);
  if (input.kind !== undefined) patch.kind = input.kind;
  if (input.sharedWithUids !== undefined) {
    patch.sharedWithUids = input.visibility && input.visibility !== 'shared' ? [] : sanitizeUidList(input.sharedWithUids);
  } else if (input.visibility && input.visibility !== 'shared') {
    patch.sharedWithUids = [];
  }
  try {
    await updateDoc(doc(db, 'spaces', spaceId, 'collections', collectionId), patch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `spaces/${spaceId}/collections/${collectionId}`);
  }
}

export async function cascadeCollectionVisibility(
  spaceId: string,
  collectionId: string,
  visibility: SpaceVisibility,
  sharedWithUids: string[] = [],
  descendantCollectionIds: string[] = [],
  descendantNodeIds: string[] = []
): Promise<void> {
  const cleanUids = visibility === 'shared' ? sanitizeUidList(sharedWithUids) : [];
  const ops: { kind: 'col' | 'node'; id: string }[] = [
    { kind: 'col', id: collectionId },
    ...descendantCollectionIds.map((id) => ({ kind: 'col' as const, id })),
    ...descendantNodeIds.map((id) => ({ kind: 'node' as const, id })),
  ];
  const CHUNK_SIZE = 400;
  try {
    for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      for (const op of ops.slice(i, i + CHUNK_SIZE)) {
        const ref = doc(
          db,
          'spaces',
          spaceId,
          op.kind === 'col' ? 'collections' : 'nodes',
          op.id
        );
        batch.update(ref, {
          visibility,
          sharedWithUids: cleanUids,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `spaces/${spaceId}/collections/${collectionId}`);
  }
}

export async function applyVisibilityMutationPlan(
  spaceId: string,
  ownerUid: string,
  plan: VisibilityMutationPlan
): Promise<void> {
  if (!plan.ops.length) return;
  const CHUNK_SIZE = 380;
  try {
    // Firestore batch updates: include owner membership visibility whenever Space visibility changes.
    const spaceOp = plan.ops.find((o) => o.kind === 'space');
    const entityOps = plan.ops.filter((o) => o.kind !== 'space');

    if (spaceOp && ownerUid) {
      const cleanSpaceUids =
        spaceOp.visibility === 'shared' ? sanitizeUidList(spaceOp.sharedWithUids) : [];
      const batch = writeBatch(db);
      batch.update(doc(db, 'spaces', spaceId), {
        visibility: spaceOp.visibility,
        sharedWithUids: cleanSpaceUids,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'users', ownerUid, 'memberships', spaceId), {
        visibility: spaceOp.visibility,
      });
      await batch.commit();
    }

    for (let i = 0; i < entityOps.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      for (const op of entityOps.slice(i, i + CHUNK_SIZE)) {
        const cleanUids = op.visibility === 'shared' ? sanitizeUidList(op.sharedWithUids) : [];
        const ref = doc(
          db,
          'spaces',
          spaceId,
          op.kind === 'collection' ? 'collections' : 'nodes',
          op.id
        );
        batch.update(ref, {
          visibility: op.visibility,
          sharedWithUids: cleanUids,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `spaces/${spaceId}`);
  }
}

export async function createLoopNode(
  spaceId: string,
  user: User,
  input: {
    collectionId?: string;
    parentNode?: LoopNode | null;
    nodeType: NodeType;
    title: string;
    url?: string;
    source?: string;
    imageUrl?: string;
    price?: string;
    currency?: string;
    notes?: string;
    specs?: Record<string, string>;
    reminderAt?: string;
    needsResponseFrom?: string;
    visibility?: SpaceVisibility;
    sharedWithUids?: string[];
  }
): Promise<string> {
  const nodeId = slugId('node');
  const isRoot = input.nodeType === 'loop' || !input.parentNode;
  const parentId = isRoot ? '' : input.parentNode!.id;
  const rootLoopId = isRoot ? nodeId : input.parentNode!.rootLoopId;
  const depth = isRoot ? 0 : Math.min(FIELD_LIMITS.maxDepth, input.parentNode!.depth + 1);
  const collectionId = clamp(
    input.collectionId !== undefined ? input.collectionId : input.parentNode?.collectionId || '',
    FIELD_LIMITS.id
  );
  const cleanUrl = isSafeHttpUrl(input.url) ? clamp(input.url, FIELD_LIMITS.url) : '';
  const cleanSource = clamp(input.source || extractDomain(cleanUrl) || 'Direct note', FIELD_LIMITS.source);
  const cleanImg = isSafeMediaUrl(input.imageUrl) ? clamp(input.imageUrl, FIELD_LIMITS.imageUrl) : '';
  const sharerName = clamp(user.displayName || user.email?.split('@')[0] || 'Member', FIELD_LIMITS.displayName);
  const visibility = input.visibility ?? 'shared';
  const sharedWithUids = visibility === 'shared' ? sanitizeUidList(input.sharedWithUids) : [];

  try {
    await setDoc(doc(db, 'spaces', spaceId, 'nodes', nodeId), {
      id: nodeId,
      spaceId,
      collectionId,
      rootLoopId,
      parentId,
      depth,
      nodeType: isRoot ? 'loop' : input.nodeType,
      title: clamp(input.title, FIELD_LIMITS.nodeTitle),
      url: cleanUrl,
      source: cleanSource,
      imageUrl: cleanImg,
      price: clamp(input.price, FIELD_LIMITS.price),
      currency: clamp(input.currency, FIELD_LIMITS.currency),
      notes: clamp(input.notes, FIELD_LIMITS.notes),
      specs: sanitizeSpecs(input.specs),
      decisionStatus: 'exploring',
      decisionReason: '',
      decidedBy: '',
      decidedByName: '',
      decidedAt: '',
      sharerId: user.uid,
      sharerName,
      messageCount: 0,
      pendingRequestCount: 0,
      needsResponseFrom: clamp(input.needsResponseFrom, FIELD_LIMITS.id),
      reminderAt: clamp(input.reminderAt, 40),
      visibility,
      sharedWithUids,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return nodeId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `spaces/${spaceId}/nodes/${nodeId}`);
  }
}

export async function updateNodeDetails(
  spaceId: string,
  nodeId: string,
  input: {
    title: string;
    url: string;
    source: string;
    imageUrl: string;
    price: string;
    currency: string;
    notes: string;
    specs: Record<string, string>;
    collectionId: string;
    reminderAt: string;
    needsResponseFrom: string;
  }
): Promise<void> {
  const cleanUrl = isSafeHttpUrl(input.url) ? clamp(input.url, FIELD_LIMITS.url) : '';
  const cleanImg = isSafeMediaUrl(input.imageUrl) ? clamp(input.imageUrl, FIELD_LIMITS.imageUrl) : '';
  try {
    await updateDoc(doc(db, 'spaces', spaceId, 'nodes', nodeId), {
      title: clamp(input.title, FIELD_LIMITS.nodeTitle),
      url: cleanUrl,
      source: clamp(input.source || extractDomain(cleanUrl), FIELD_LIMITS.source),
      imageUrl: cleanImg,
      price: clamp(input.price, FIELD_LIMITS.price),
      currency: clamp(input.currency, FIELD_LIMITS.currency),
      notes: clamp(input.notes, FIELD_LIMITS.notes),
      specs: sanitizeSpecs(input.specs),
      collectionId: clamp(input.collectionId, FIELD_LIMITS.id),
      reminderAt: clamp(input.reminderAt, 40),
      needsResponseFrom: clamp(input.needsResponseFrom, FIELD_LIMITS.id),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `spaces/${spaceId}/nodes/${nodeId}`);
  }
}

export async function moveNodeToCollection(
  spaceId: string,
  nodeId: string,
  collectionId: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'spaces', spaceId, 'nodes', nodeId), {
      collectionId: clamp(collectionId, FIELD_LIMITS.id),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `spaces/${spaceId}/nodes/${nodeId}`);
  }
}

export async function deleteLoopNode(
  spaceId: string,
  nodeId: string
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'spaces', spaceId, 'nodes', nodeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `spaces/${spaceId}/nodes/${nodeId}`);
  }
}

export async function moveCollectionToParent(
  spaceId: string,
  collectionId: string,
  parentId: string,
  allCollections: CollectionItem[]
): Promise<void> {
  if (parentId === collectionId) {
    throw new Error('A folder cannot be moved into itself.');
  }
  if (parentId) {
    let cur = allCollections.find((c) => c.id === parentId);
    const seen = new Set<string>();
    while (cur && !seen.has(cur.id)) {
      if (cur.id === collectionId) {
        throw new Error('A folder cannot be moved inside its own subfolder.');
      }
      seen.add(cur.id);
      cur = cur.parentId ? allCollections.find((c) => c.id === cur!.parentId) : undefined;
    }
  }
  await updateCollectionDetails(spaceId, collectionId, { parentId });
}

export async function copyNodeToCollection(
  spaceId: string,
  user: User,
  source: LoopNode,
  destinationCollectionId: string
): Promise<string> {
  return createLoopNode(spaceId, user, {
    collectionId: destinationCollectionId,
    parentNode: null,
    nodeType: 'loop',
    title: clamp(`${source.title} (copy)`, FIELD_LIMITS.nodeTitle),
    url: source.url,
    source: source.source,
    imageUrl: source.imageUrl,
    price: source.price,
    currency: source.currency,
    notes: source.notes,
    specs: source.specs,
    reminderAt: source.reminderAt,
    visibility: source.visibility,
    sharedWithUids: source.sharedWithUids,
  });
}

export async function copyCollectionToParent(
  spaceId: string,
  user: User,
  source: CollectionItem,
  destinationParentId: string,
  allNodes: LoopNode[]
): Promise<string> {
  const newColId = await createCollection(spaceId, user, {
    title: clamp(`${source.title} (copy)`, FIELD_LIMITS.collectionTitle),
    occasion: source.occasion,
    description: source.description,
    visibility: source.visibility,
    parentId: destinationParentId,
    kind: source.kind,
    sharedWithUids: source.sharedWithUids,
  });
  const directNodes = allNodes.filter((n) => n.collectionId === source.id);
  for (const node of directNodes) {
    await copyNodeToCollection(spaceId, user, node, newColId);
  }
  return newColId;
}

export async function updateNodeVisibility(
  spaceId: string,
  nodeId: string,
  visibility: SpaceVisibility,
  sharedWithUids?: string[]
): Promise<void> {
  try {
    await updateDoc(doc(db, 'spaces', spaceId, 'nodes', nodeId), {
      visibility,
      sharedWithUids: visibility === 'shared' ? sanitizeUidList(sharedWithUids) : [],
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `spaces/${spaceId}/nodes/${nodeId}`);
  }
}

export async function updateNodeMedia(
  spaceId: string,
  nodeId: string,
  mediaItems: SiteMediaItem[]
): Promise<void> {
  const sanitized = mediaItems
    .filter((item) => item && isSafeMediaUrl(item.url))
    .slice(0, 20)
    .map((item) => ({
      id: clamp(item.id || slugId('med'), FIELD_LIMITS.id),
      name: clamp(item.name || 'Attachment', 160),
      url: clamp(item.url, FIELD_LIMITS.imageUrl),
      mimeType: clamp(item.mimeType || 'application/octet-stream', 100),
      kind:
        item.kind === 'video' || item.kind === 'audio' || item.kind === 'file'
          ? item.kind
          : ('image' as SiteMediaKind),
      size: Math.max(0, Math.min(10 * 1024 * 1024, Math.floor(Number(item.size) || 0))),
    }));
  try {
    await updateDoc(doc(db, 'spaces', spaceId, 'nodes', nodeId), {
      mediaItems: sanitized,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `spaces/${spaceId}/nodes/${nodeId}`);
  }
}

export async function updateNodeDecision(
  spaceId: string,
  node: LoopNode,
  user: User,
  toStatus: DecisionStatus,
  reason: string
): Promise<void> {
  const decisionId = slugId('dec');
  const messageId = slugId('msg');
  const actorName = clamp(user.displayName || user.email?.split('@')[0] || 'Member', FIELD_LIMITS.displayName);
  const photoUrl = isSafeHttpUrl(user.photoURL) ? clamp(user.photoURL, FIELD_LIMITS.photoUrl) : '';
  const cleanReason = clamp(reason, FIELD_LIMITS.decisionReason);
  const nowIso = new Date().toISOString().slice(0, 40);

  const batch = writeBatch(db);
  const nodeRef = doc(db, 'spaces', spaceId, 'nodes', node.id);

  batch.update(nodeRef, {
    decisionStatus: toStatus,
    decisionReason: cleanReason,
    decidedBy: user.uid,
    decidedByName: actorName,
    decidedAt: nowIso,
    messageCount: increment(1),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'spaces', spaceId, 'nodes', node.id, 'decisions', decisionId), {
    id: decisionId,
    spaceId,
    nodeId: node.id,
    rootLoopId: node.rootLoopId,
    fromStatus: node.decisionStatus,
    toStatus,
    reason: cleanReason,
    actorId: user.uid,
    actorName,
    createdAt: serverTimestamp(),
  });

  const statusText = `${actorName} marked this ${node.nodeType} as ${toStatus.toUpperCase()}${cleanReason ? ` — "${cleanReason}"` : ''}`;

  batch.set(doc(db, 'spaces', spaceId, 'nodes', node.id, 'messages', messageId), {
    id: messageId,
    spaceId,
    nodeId: node.id,
    rootLoopId: node.rootLoopId,
    authorId: user.uid,
    authorName: actorName,
    authorPhoto: photoUrl,
    body: clamp(statusText, FIELD_LIMITS.messageBody),
    messageType: 'decision_event',
    replyToId: '',
    replyToAuthor: '',
    replyToExcerpt: '',
    requestedFromId: '',
    requestedFromName: '',
    resolved: true,
    decisionSnapshot: toStatus,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `spaces/${spaceId}/nodes/${node.id}`);
  }
}

export async function postBranchMessage(
  spaceId: string,
  node: LoopNode,
  user: User,
  input: {
    body: string;
    messageType: MessageType;
    replyTo?: BranchMessage | null;
    requestedFromId?: string;
    requestedFromName?: string;
  }
): Promise<void> {
  const messageId = slugId('msg');
  const authorName = clamp(user.displayName || user.email?.split('@')[0] || 'Member', FIELD_LIMITS.displayName);
  const authorPhoto = isSafeHttpUrl(user.photoURL) ? clamp(user.photoURL, FIELD_LIMITS.photoUrl) : '';
  const isRequest = input.messageType === 'request';

  const batch = writeBatch(db);
  const nodeRef = doc(db, 'spaces', spaceId, 'nodes', node.id);

  batch.set(doc(db, 'spaces', spaceId, 'nodes', node.id, 'messages', messageId), {
    id: messageId,
    spaceId,
    nodeId: node.id,
    rootLoopId: node.rootLoopId,
    authorId: user.uid,
    authorName,
    authorPhoto,
    body: clamp(input.body, FIELD_LIMITS.messageBody),
    messageType: input.messageType,
    replyToId: clamp(input.replyTo?.id, FIELD_LIMITS.id),
    replyToAuthor: clamp(input.replyTo?.authorName, FIELD_LIMITS.displayName),
    replyToExcerpt: clamp(input.replyTo?.body, FIELD_LIMITS.replyExcerpt),
    requestedFromId: isRequest ? clamp(input.requestedFromId || 'all', FIELD_LIMITS.id) : '',
    requestedFromName: isRequest ? clamp(input.requestedFromName || 'Everyone', FIELD_LIMITS.displayName) : '',
    resolved: !isRequest,
    decisionSnapshot: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const nodeUpdate: Record<string, unknown> = {
    messageCount: increment(1),
    updatedAt: serverTimestamp(),
  };

  if (isRequest) {
    nodeUpdate.pendingRequestCount = increment(1);
    nodeUpdate.needsResponseFrom = clamp(input.requestedFromId || 'all', FIELD_LIMITS.id);
  }

  batch.update(nodeRef, nodeUpdate);

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `spaces/${spaceId}/nodes/${node.id}/messages/${messageId}`);
  }
}

export async function resolveBranchRequest(
  spaceId: string,
  node: LoopNode,
  messageId: string
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'spaces', spaceId, 'nodes', node.id, 'messages', messageId), {
    resolved: true,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'spaces', spaceId, 'nodes', node.id), {
    pendingRequestCount: Math.max(0, node.pendingRequestCount - 1),
    needsResponseFrom: node.pendingRequestCount <= 1 ? '' : node.needsResponseFrom,
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `spaces/${spaceId}/nodes/${node.id}/messages/${messageId}`);
  }
}

export async function createSpaceInvite(
  space: Space,
  user: User,
  role: 'editor' | 'viewer',
  invitedEmail: string
): Promise<SpaceInvite> {
  const code = `wl_${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-4)}`;
  const createdByName = clamp(user.displayName || user.email?.split('@')[0] || 'Owner', FIELD_LIMITS.displayName);
  const cleanEmail = clamp(invitedEmail.toLowerCase(), FIELD_LIMITS.email);

  const payload = {
    code,
    spaceId: space.id,
    spaceName: space.name,
    role,
    invitedEmail: cleanEmail,
    createdBy: user.uid,
    createdByName,
    active: true,
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'spaceInvites', code), payload);
    return { ...payload, createdAt: null };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `spaceInvites/${code}`);
  }
}

export async function listMySpaceInvites(uid: string, spaceId: string): Promise<SpaceInvite[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'spaceInvites'), where('createdBy', '==', uid), limit(40))
    );
    return snap.docs
      .map((d) => d.data() as SpaceInvite)
      .filter((inv) => inv.spaceId === spaceId);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'spaceInvites');
  }
}

export async function revokeInvite(code: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'spaceInvites', code), { active: false });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `spaceInvites/${code}`);
  }
}

export async function lookupInvite(code: string): Promise<SpaceInvite | null> {
  const cleanCode = code.trim();
  if (!cleanCode || cleanCode.length < 6) return null;
  try {
    const snap = await getDoc(doc(db, 'spaceInvites', cleanCode));
    if (!snap.exists()) return null;
    return snap.data() as SpaceInvite;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `spaceInvites/${cleanCode}`);
  }
}

export async function acceptSpaceInvite(invite: SpaceInvite, user: User): Promise<void> {
  const displayName = clamp(user.displayName || user.email?.split('@')[0] || 'Member', FIELD_LIMITS.displayName);
  const photoUrl = isSafeHttpUrl(user.photoURL) ? clamp(user.photoURL, FIELD_LIMITS.photoUrl) : '';

  const batch = writeBatch(db);
  batch.set(doc(db, 'spaces', invite.spaceId, 'members', user.uid), {
    uid: user.uid,
    displayName,
    photoUrl,
    role: invite.role,
    inviteCode: invite.code,
    joinedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'users', user.uid, 'memberships', invite.spaceId), {
    spaceId: invite.spaceId,
    spaceName: invite.spaceName,
    visibility: 'shared',
    role: invite.role,
    joinedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `spaces/${invite.spaceId}/members/${user.uid}`);
  }
}

export async function updateMemberRole(
  spaceId: string,
  memberId: string,
  role: 'editor' | 'viewer'
): Promise<void> {
  try {
    await updateDoc(doc(db, 'spaces', spaceId, 'members', memberId), { role });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `spaces/${spaceId}/members/${memberId}`);
  }
}

export async function removeSpaceMember(spaceId: string, memberId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'spaces', spaceId, 'members', memberId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `spaces/${spaceId}/members/${memberId}`);
  }
}

export async function syncMembershipMetadata(
  uid: string,
  space: Space,
  role: MemberRole
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid, 'memberships', space.id), {
      spaceName: space.name,
      visibility: space.visibility,
      role,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/memberships/${space.id}`);
  }
}

export interface GlobalSearchResult {
  nodes: LoopNode[];
  messages: BranchMessage[];
  decisions: DecisionEvent[];
}

export async function fetchMultiSpaceIndex(spaceIds: string[]): Promise<GlobalSearchResult> {
  const allNodes: LoopNode[] = [];
  const allMessages: BranchMessage[] = [];
  const allDecisions: DecisionEvent[] = [];

  for (const spaceId of spaceIds.slice(0, 12)) {
    try {
      const nodeSnap = await getDocs(
        query(collection(db, 'spaces', spaceId, 'nodes'), orderBy('updatedAt', 'desc'), limit(60))
      );
      const nodes = nodeSnap.docs.map((d) => d.data() as LoopNode);
      allNodes.push(...nodes);

      const activeNodes = nodes.filter((n) => n.messageCount > 0 || n.decisionStatus !== 'exploring').slice(0, 15);
      for (const n of activeNodes) {
        const [msgSnap, decSnap] = await Promise.all([
          getDocs(
            query(
              collection(db, 'spaces', spaceId, 'nodes', n.id, 'messages'),
              orderBy('createdAt', 'desc'),
              limit(20)
            )
          ),
          getDocs(
            query(
              collection(db, 'spaces', spaceId, 'nodes', n.id, 'decisions'),
              orderBy('createdAt', 'desc'),
              limit(10)
            )
          ),
        ]);
        allMessages.push(...msgSnap.docs.map((d) => d.data() as BranchMessage));
        allDecisions.push(...decSnap.docs.map((d) => d.data() as DecisionEvent));
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, `spaces/${spaceId}/nodes`);
    }
  }

  return { nodes: allNodes, messages: allMessages, decisions: allDecisions };
}

export async function createSampleCollaborativeSpace(user: User): Promise<string> {
  const spaceId = slugId('space');
  const colOfficeId = slugId('col');
  const colTravelId = slugId('col');
  const chairLoopId = slugId('node');
  const chairAltId = slugId('node');
  const chairVarId = slugId('node');
  const chairSubId = slugId('node');
  const kbLoopId = slugId('node');
  const kettleLoopId = slugId('node');
  const bagLoopId = slugId('node');

  const ownerName = clamp(user.displayName || user.email?.split('@')[0] || 'Creator', FIELD_LIMITS.displayName);
  const photoUrl = isSafeHttpUrl(user.photoURL) ? clamp(user.photoURL, FIELD_LIMITS.photoUrl) : '';

  const bootstrapBatch = writeBatch(db);

  bootstrapBatch.set(doc(db, 'spaces', spaceId), {
    id: spaceId,
    name: 'Studio & Home Upgrades',
    description: 'Shared wishlist and product decisions for the workspace refresh and upcoming weekend trip.',
    visibility: 'shared',
    ownerId: user.uid,
    ownerName,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  bootstrapBatch.set(doc(db, 'spaces', spaceId, 'members', user.uid), {
    uid: user.uid,
    displayName: ownerName,
    photoUrl,
    role: 'owner',
    inviteCode: '',
    joinedAt: serverTimestamp(),
  });

  bootstrapBatch.set(doc(db, 'users', user.uid, 'memberships', spaceId), {
    spaceId,
    spaceName: 'Studio & Home Upgrades',
    visibility: 'shared',
    role: 'owner',
    joinedAt: serverTimestamp(),
  });

  try {
    await bootstrapBatch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `spaces/${spaceId}`);
  }

  const batch = writeBatch(db);

  batch.set(doc(db, 'spaces', spaceId, 'collections', colOfficeId), {
    id: colOfficeId,
    spaceId,
    title: 'Home Office Refresh',
    occasion: 'Q1 Workspace',
    description: 'Seating, input gear, and desk ergonomics.',
    createdBy: user.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'spaces', spaceId, 'collections', colTravelId), {
    id: colTravelId,
    spaceId,
    title: 'Kitchen & Travel',
    occasion: 'Weekend Cabin',
    description: 'Morning pour-over setup and carry-on luggage.',
    createdBy: user.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // Root Loop 1: Ergonomic Chair
  batch.set(doc(db, 'spaces', spaceId, 'nodes', chairLoopId), {
    id: chairLoopId,
    spaceId,
    collectionId: colOfficeId,
    rootLoopId: chairLoopId,
    parentId: '',
    depth: 0,
    nodeType: 'loop',
    title: 'Herman Miller Aeron Ergonomic Chair',
    url: 'https://store.hermanmiller.com',
    source: 'store.hermanmiller.com',
    imageUrl: '/src/assets/images/product_ergonomic_chair_1797437792980.jpg',
    price: '1,19,900',
    currency: 'INR',
    notes: 'Original benchmark option for full-day posture support with breathable Pellicle mesh.',
    specs: { Frame: 'Graphite', Warranty: '12 years', Seat: '8Z Pellicle Mesh', Weight: '41 lbs' },
    decisionStatus: 'shortlisted',
    decisionReason: 'Best breathability and 12-year warranty coverage.',
    decidedBy: user.uid,
    decidedByName: ownerName,
    decidedAt: new Date().toISOString().slice(0, 40),
    sharerId: user.uid,
    sharerName: ownerName,
    messageCount: 0,
    pendingRequestCount: 0,
    needsResponseFrom: '',
    reminderAt: '2026-12-22',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // Parallel Choice Alternative
  batch.set(doc(db, 'spaces', spaceId, 'nodes', chairAltId), {
    id: chairAltId,
    spaceId,
    collectionId: colOfficeId,
    rootLoopId: chairLoopId,
    parentId: chairLoopId,
    depth: 1,
    nodeType: 'alternative',
    title: 'Steelcase Leap V2 Upholstered',
    url: 'https://store.steelcase.com',
    source: 'store.steelcase.com',
    imageUrl: '',
    price: '1,07,900',
    currency: 'INR',
    notes: 'Cushioned seat edge and flexible LiveBack lumbar mechanism.',
    specs: { Frame: 'Matte Black', Warranty: '12 years', Seat: 'Fabric Cushion', Weight: '45 lbs' },
    decisionStatus: 'exploring',
    decisionReason: '',
    decidedBy: '',
    decidedByName: '',
    decidedAt: '',
    sharerId: user.uid,
    sharerName: ownerName,
    messageCount: 0,
    pendingRequestCount: 0,
    needsResponseFrom: 'all',
    reminderAt: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // Variant under Aeron
  batch.set(doc(db, 'spaces', spaceId, 'nodes', chairVarId), {
    id: chairVarId,
    spaceId,
    collectionId: colOfficeId,
    rootLoopId: chairLoopId,
    parentId: chairLoopId,
    depth: 1,
    nodeType: 'variant',
    title: 'Size B · Graphite + PostureFit SL',
    url: 'https://store.hermanmiller.com',
    source: 'store.hermanmiller.com',
    imageUrl: '',
    price: '1,19,900',
    currency: 'INR',
    notes: 'Standard medium frame fitting 5 ft 3 in to 6 ft 1 in height.',
    specs: { Size: 'B (Medium)', Finish: 'Graphite', Lumbar: 'PostureFit SL' },
    decisionStatus: 'selected',
    decisionReason: 'Fits desk height and posture requirements.',
    decidedBy: user.uid,
    decidedByName: ownerName,
    decidedAt: new Date().toISOString().slice(0, 40),
    sharerId: user.uid,
    sharerName: ownerName,
    messageCount: 0,
    pendingRequestCount: 0,
    needsResponseFrom: '',
    reminderAt: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // Subtopic under Variant
  batch.set(doc(db, 'spaces', spaceId, 'nodes', chairSubId), {
    id: chairSubId,
    spaceId,
    collectionId: colOfficeId,
    rootLoopId: chairLoopId,
    parentId: chairVarId,
    depth: 2,
    nodeType: 'subtopic',
    title: 'Hardwood Casters & Armrest Height Clearance',
    url: '',
    source: 'Spec check',
    imageUrl: '',
    price: '',
    currency: '',
    notes: 'Confirm quiet roll casters for oak floors and 28.5-inch desk apron clearance.',
    specs: { Clearance: '28.5 in', Floor: 'Hardwood Casters' },
    decisionStatus: 'exploring',
    decisionReason: '',
    decidedBy: '',
    decidedByName: '',
    decidedAt: '',
    sharerId: user.uid,
    sharerName: ownerName,
    messageCount: 0,
    pendingRequestCount: 0,
    needsResponseFrom: '',
    reminderAt: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // Root Loop 2: Mechanical Keyboard
  batch.set(doc(db, 'spaces', spaceId, 'nodes', kbLoopId), {
    id: kbLoopId,
    spaceId,
    collectionId: colOfficeId,
    rootLoopId: kbLoopId,
    parentId: '',
    depth: 0,
    nodeType: 'loop',
    title: 'Keychron Q2 Pro Aluminum 65% Keyboard',
    url: 'https://www.keychron.com',
    source: 'keychron.com',
    imageUrl: '/src/assets/images/product_mechanical_keyboard_1797437794265.jpg',
    price: '16,999',
    currency: 'INR',
    notes: 'QMK/VIA wireless CNC aluminum board with silent tactile switches for shared office calls.',
    specs: { Layout: '65% Compact', Connectivity: 'Bluetooth 5.1 / USB-C', Case: 'CNC Aluminum' },
    decisionStatus: 'exploring',
    decisionReason: '',
    decidedBy: '',
    decidedByName: '',
    decidedAt: '',
    sharerId: user.uid,
    sharerName: ownerName,
    messageCount: 0,
    pendingRequestCount: 0,
    needsResponseFrom: '',
    reminderAt: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // Root Loop 3: Kettle
  batch.set(doc(db, 'spaces', spaceId, 'nodes', kettleLoopId), {
    id: kettleLoopId,
    spaceId,
    collectionId: colTravelId,
    rootLoopId: kettleLoopId,
    parentId: '',
    depth: 0,
    nodeType: 'loop',
    title: 'Fellow Stagg EKG Pro Kettle (Walnut Handle)',
    url: 'https://fellowproducts.com',
    source: 'fellowproducts.com',
    imageUrl: '/src/assets/images/product_ceramic_kettle_1797437794074.jpg',
    price: '16,499',
    currency: 'INR',
    notes: 'Precision PID temperature control for pour-over coffee.',
    specs: { Capacity: '0.9 L', Finish: 'Matte Black + Walnut', Wattage: '1200W' },
    decisionStatus: 'finalized',
    decisionReason: 'Agreed on matte black + walnut finish for the kitchen counter.',
    decidedBy: user.uid,
    decidedByName: ownerName,
    decidedAt: new Date().toISOString().slice(0, 40),
    sharerId: user.uid,
    sharerName: ownerName,
    messageCount: 0,
    pendingRequestCount: 0,
    needsResponseFrom: '',
    reminderAt: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // Root Loop 4: Weekender
  batch.set(doc(db, 'spaces', spaceId, 'nodes', bagLoopId), {
    id: bagLoopId,
    spaceId,
    collectionId: colTravelId,
    rootLoopId: bagLoopId,
    parentId: '',
    depth: 0,
    nodeType: 'loop',
    title: 'Full-Grain Leather Cabin Weekender Bag',
    url: 'https://bennettandco.example.com',
    source: 'bennettandco.example.com',
    imageUrl: '/src/assets/images/product_leather_weekender_1797437793573.jpg',
    price: '29,900',
    currency: 'INR',
    notes: 'Carry-on compliant leather duffel with padded 16-inch laptop sleeve.',
    specs: { Volume: '38 L', Material: 'Full-grain leather', CarryOn: 'Yes' },
    decisionStatus: 'postponed',
    decisionReason: 'Revisit before the spring trip.',
    decidedBy: user.uid,
    decidedByName: ownerName,
    decidedAt: new Date().toISOString().slice(0, 40),
    sharerId: user.uid,
    sharerName: ownerName,
    messageCount: 0,
    pendingRequestCount: 0,
    needsResponseFrom: '',
    reminderAt: '2026-12-28',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();

    const followUpBatch = writeBatch(db);
    const m1Id = slugId('msg');
    followUpBatch.set(doc(db, 'spaces', spaceId, 'nodes', chairLoopId, 'messages', m1Id), {
      id: m1Id,
      spaceId,
      nodeId: chairLoopId,
      rootLoopId: chairLoopId,
      authorId: user.uid,
      authorName: ownerName,
      authorPhoto: photoUrl,
      body: 'Pinned this as our baseline chair Loop. Let us compare alternatives and check Size B vs Size C.',
      messageType: 'comment',
      replyToId: '',
      replyToAuthor: '',
      replyToExcerpt: '',
      requestedFromId: '',
      requestedFromName: '',
      resolved: true,
      decisionSnapshot: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    followUpBatch.update(doc(db, 'spaces', spaceId, 'nodes', chairLoopId), {
      messageCount: increment(1),
      updatedAt: serverTimestamp(),
    });

    const m2Id = slugId('msg');
    followUpBatch.set(doc(db, 'spaces', spaceId, 'nodes', chairAltId, 'messages', m2Id), {
      id: m2Id,
      spaceId,
      nodeId: chairAltId,
      rootLoopId: chairLoopId,
      authorId: user.uid,
      authorName: ownerName,
      authorPhoto: photoUrl,
      body: 'Do we prefer cushioned fabric here over the Aeron mesh? Need confirmation before ordering.',
      messageType: 'request',
      replyToId: '',
      replyToAuthor: '',
      replyToExcerpt: '',
      requestedFromId: 'all',
      requestedFromName: 'Everyone',
      resolved: false,
      decisionSnapshot: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    followUpBatch.update(doc(db, 'spaces', spaceId, 'nodes', chairAltId), {
      messageCount: increment(1),
      pendingRequestCount: increment(1),
      updatedAt: serverTimestamp(),
    });

    const decId = slugId('dec');
    followUpBatch.set(doc(db, 'spaces', spaceId, 'nodes', kettleLoopId, 'decisions', decId), {
      id: decId,
      spaceId,
      nodeId: kettleLoopId,
      rootLoopId: kettleLoopId,
      fromStatus: 'shortlisted',
      toStatus: 'finalized',
      reason: 'Agreed on matte black + walnut finish for the kitchen counter.',
      actorId: user.uid,
      actorName: ownerName,
      createdAt: serverTimestamp(),
    });

    await followUpBatch.commit();
    return spaceId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `spaces/${spaceId}`);
  }
}

// --- Usernames & Friends Directory ---

export function normalizeUsername(raw: string): string {
  return raw.trim().replace(/^@+/, '').toLowerCase();
}

export function isValidUsernameFormat(raw: string): boolean {
  return USERNAME_PATTERN.test(normalizeUsername(raw));
}

export async function checkUsernameAvailability(
  rawUsername: string
): Promise<{ valid: boolean; available: boolean; normalized: string }> {
  const normalized = normalizeUsername(rawUsername);
  if (!USERNAME_PATTERN.test(normalized)) {
    return { valid: false, available: false, normalized };
  }
  try {
    const snap = await getDoc(doc(db, 'usernames', normalized));
    return { valid: true, available: !snap.exists(), normalized };
  } catch {
    return { valid: true, available: false, normalized };
  }
}

export async function claimUsername(user: User, rawUsername: string): Promise<string> {
  const normalized = normalizeUsername(rawUsername);
  if (!USERNAME_PATTERN.test(normalized)) {
    throw new Error('Username must be 3–24 characters using a-z, 0-9, or _.');
  }
  const displayName = clamp(
    user.displayName || user.email?.split('@')[0] || normalized,
    FIELD_LIMITS.displayName
  );
  const photoUrl = isSafeHttpUrl(user.photoURL)
    ? clamp(user.photoURL, FIELD_LIMITS.photoUrl)
    : '';

  const ref = doc(db, 'usernames', normalized);
  const snap = await getDoc(ref);
  if (snap.exists()) {
    const owner = snap.data() as UsernameRecord;
    if (owner.uid !== user.uid) {
      throw new Error('Username is already taken.');
    }
    return normalized;
  }

  const batch = writeBatch(db);
  batch.set(ref, {
    usernameLower: normalized,
    username: normalized,
    uid: user.uid,
    displayName,
    photoUrl,
    createdAt: serverTimestamp(),
  });
  batch.set(
    doc(db, 'users', user.uid),
    {
      uid: user.uid,
      displayName,
      photoUrl,
      username: normalized,
      usernameLower: normalized,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );

  try {
    await batch.commit();
    return normalized;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `usernames/${normalized}`);
  }
}

export async function getUserPublicUsername(uid: string): Promise<string> {
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return '';
    return String(snap.data()?.username || '');
  } catch {
    return '';
  }
}

export async function getUserPublicProfile(uid: string): Promise<UserPublicProfile | null> {
  if (!uid) return null;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    return snap.data() as UserPublicProfile;
  } catch {
    return null;
  }
}

export async function updateUserPublicProfile(
  user: User,
  input: {
    displayName: string;
    headline: string;
    bio: string;
    location: string;
    website: string;
    photoUrl?: string;
  }
): Promise<UserPublicProfile> {
  const cleanName = clamp(
    input.displayName || user.displayName || user.email?.split('@')[0] || 'Member',
    FIELD_LIMITS.displayName
  );
  const cleanWebsite = input.website.trim()
    ? isSafeHttpUrl(input.website.trim())
      ? clamp(input.website.trim(), FIELD_LIMITS.website)
      : isSafeHttpUrl(`https://${input.website.trim()}`)
      ? clamp(`https://${input.website.trim()}`, FIELD_LIMITS.website)
      : ''
    : '';
  const fallbackPhoto = isSafeHttpUrl(user.photoURL)
    ? clamp(user.photoURL, FIELD_LIMITS.photoUrl)
    : '';

  const publicRef = doc(db, 'users', user.uid);

  try {
    const existing = await getDoc(publicRef);
    const existingPhoto =
      existing.exists() && typeof existing.data().photoUrl === 'string'
        ? (existing.data().photoUrl as string)
        : fallbackPhoto;
    const resolvedPhotoUrl =
      input.photoUrl !== undefined
        ? input.photoUrl.trim() === ''
          ? ''
          : isSafeAvatarRef(input.photoUrl)
          ? clamp(input.photoUrl, FIELD_LIMITS.photoUrl)
          : existingPhoto
        : existingPhoto;

    const payload = {
      uid: user.uid,
      displayName: cleanName,
      photoUrl: resolvedPhotoUrl,
      headline: clamp(input.headline, FIELD_LIMITS.headline),
      bio: clamp(input.bio, FIELD_LIMITS.bio),
      location: clamp(input.location, FIELD_LIMITS.location),
      website: cleanWebsite,
      updatedAt: serverTimestamp(),
    };

    if (!existing.exists()) {
      await setDoc(publicRef, {
        ...payload,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(publicRef, payload);
    }
    const refreshed = await getDoc(publicRef);
    return refreshed.data() as UserPublicProfile;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
  }
}

export async function searchUsersByUsername(rawQuery: string): Promise<UsernameRecord[]> {
  const qText = normalizeUsername(rawQuery);
  if (!qText) {
    try {
      const snap = await getDocs(
        query(collection(db, 'usernames'), orderBy('usernameLower', 'asc'), limit(8))
      );
      return snap.docs.map((d) => d.data() as UsernameRecord);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'usernames');
    }
  }

  try {
    const snap = await getDocs(
      query(
        collection(db, 'usernames'),
        where('usernameLower', '>=', qText),
        where('usernameLower', '<=', `${qText}\uf8ff`),
        limit(8)
      )
    );
    return snap.docs.map((d) => d.data() as UsernameRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'usernames');
  }
}

export function subscribeUserFriends(
  uid: string,
  onFriends: (friends: FriendRecord[]) => void
): Unsubscribe {
  const path = `users/${uid}/friends`;
  const q = query(collection(db, 'users', uid, 'friends'), orderBy('addedAt', 'desc'), limit(60));
  return onSnapshot(
    q,
    (snap) => {
      onFriends(snap.docs.map((d) => d.data() as FriendRecord));
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export function subscribeFriendRequests(
  uid: string,
  onRequests: (requests: FriendRequest[]) => void
): Unsubscribe {
  const incomingMap = new Map<string, FriendRequest>();
  const outgoingMap = new Map<string, FriendRequest>();

  const emit = () => {
    const merged = new Map<string, FriendRequest>();
    incomingMap.forEach((v, k) => merged.set(k, v));
    outgoingMap.forEach((v, k) => merged.set(k, v));
    const list = Array.from(merged.values()).sort((a, b) => {
      const am = a.updatedAt?.toMillis?.() ?? a.createdAt?.toMillis?.() ?? 0;
      const bm = b.updatedAt?.toMillis?.() ?? b.createdAt?.toMillis?.() ?? 0;
      return bm - am;
    });
    onRequests(list);
  };

  const unsubIn = onSnapshot(
    query(collection(db, 'friendRequests'), where('toUid', '==', uid), limit(60)),
    (snap) => {
      incomingMap.clear();
      snap.docs.forEach((d) => incomingMap.set(d.id, d.data() as FriendRequest));
      emit();
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'friendRequests')
  );

  const unsubOut = onSnapshot(
    query(collection(db, 'friendRequests'), where('fromUid', '==', uid), limit(60)),
    (snap) => {
      outgoingMap.clear();
      snap.docs.forEach((d) => outgoingMap.set(d.id, d.data() as FriendRequest));
      emit();
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'friendRequests')
  );

  return () => {
    unsubIn();
    unsubOut();
  };
}

export async function sendFriendRequest(
  sender: { uid: string; username?: string; displayName: string; photoUrl?: string },
  target: UsernameRecord
): Promise<FriendRequest> {
  if (!target.uid || target.uid === sender.uid) {
    throw new Error('Cannot send a friend request to yourself.');
  }
  const cleanSenderUsername = normalizeUsername(sender.username || '');
  if (!USERNAME_PATTERN.test(cleanSenderUsername)) {
    throw new Error('Claim your @username in your profile before sending friend requests.');
  }
  const requestId = `${sender.uid}__${target.uid}`;
  const ref = doc(db, 'friendRequests', requestId);

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      const prev = existing.data() as FriendRequest;
      if (prev.status === 'pending') return prev;
      if (prev.status === 'declined') {
        await deleteDoc(ref);
      }
    }

    const fromDisplayName = clamp(sender.displayName || cleanSenderUsername, FIELD_LIMITS.displayName);
    const fromPhotoUrl = isSafeAvatarRef(sender.photoUrl) ? clamp(sender.photoUrl, FIELD_LIMITS.photoUrl) : '';
    const toDisplayName = clamp(target.displayName || target.username, FIELD_LIMITS.displayName);
    const toPhotoUrl = isSafeAvatarRef(target.photoUrl) ? clamp(target.photoUrl, FIELD_LIMITS.photoUrl) : '';

    const payload = {
      id: requestId,
      fromUid: sender.uid,
      fromUsername: cleanSenderUsername,
      fromDisplayName,
      fromPhotoUrl,
      toUid: target.uid,
      toUsername: target.username,
      toDisplayName,
      toPhotoUrl,
      status: 'pending' as const,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(ref, payload);
    return {
      ...payload,
      createdAt: null,
      updatedAt: null,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `friendRequests/${requestId}`);
  }
}

export async function respondToFriendRequest(
  req: FriendRequest,
  decision: 'accepted' | 'declined'
): Promise<void> {
  const reqRef = doc(db, 'friendRequests', req.id);
  if (decision === 'declined') {
    try {
      await updateDoc(reqRef, {
        status: 'declined',
        updatedAt: serverTimestamp(),
      });
      return;
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `friendRequests/${req.id}`);
    }
  }

  const batch = writeBatch(db);
  batch.update(reqRef, {
    status: 'accepted',
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'users', req.toUid, 'friends', req.fromUid), {
    uid: req.fromUid,
    username: req.fromUsername,
    displayName: clamp(req.fromDisplayName || req.fromUsername, FIELD_LIMITS.displayName),
    photoUrl: isSafeAvatarRef(req.fromPhotoUrl) ? clamp(req.fromPhotoUrl, FIELD_LIMITS.photoUrl) : '',
    addedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'users', req.fromUid, 'friends', req.toUid), {
    uid: req.toUid,
    username: req.toUsername,
    displayName: clamp(req.toDisplayName || req.toUsername, FIELD_LIMITS.displayName),
    photoUrl: isSafeAvatarRef(req.toPhotoUrl) ? clamp(req.toPhotoUrl, FIELD_LIMITS.photoUrl) : '',
    addedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `friendRequests/${req.id}`);
  }
}

export async function cancelFriendRequest(requestId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'friendRequests', requestId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `friendRequests/${requestId}`);
  }
}

export async function addFriendByRecord(
  currentUid: string,
  target: UsernameRecord
): Promise<void> {
  const me = await getUserPublicProfile(currentUid);
  await sendFriendRequest(
    {
      uid: currentUid,
      username: me?.username,
      displayName: me?.displayName || 'Member',
      photoUrl: me?.photoUrl,
    },
    target
  );
}

export async function removeFriend(currentUid: string, friendUid: string): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'users', currentUid, 'friends', friendUid));
    batch.delete(doc(db, 'users', friendUid, 'friends', currentUid));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${currentUid}/friends/${friendUid}`);
  }
}

export async function shareSpaceWithFriend(
  space: Space,
  friend: FriendRecord,
  role: 'editor' | 'viewer'
): Promise<void> {
  if (space.visibility === 'private') {
    throw new Error('Switch Space visibility to Shared or Public before adding collaborators.');
  }
  const batch = writeBatch(db);
  batch.set(doc(db, 'spaces', space.id, 'members', friend.uid), {
    uid: friend.uid,
    displayName: clamp(friend.displayName || friend.username, FIELD_LIMITS.displayName),
    photoUrl: isSafeAvatarRef(friend.photoUrl) ? clamp(friend.photoUrl, FIELD_LIMITS.photoUrl) : '',
    role,
    inviteCode: 'friend_share',
    joinedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'users', friend.uid, 'memberships', space.id), {
    spaceId: space.id,
    spaceName: space.name,
    visibility: space.visibility,
    role,
    joinedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `spaces/${space.id}/members/${friend.uid}`);
  }
}

export interface PublicShowcaseBundle {
  spaces: Space[];
  collections: CollectionItem[];
  nodes: LoopNode[];
}

export async function fetchUserPublicShowcase(
  targetUid: string,
  viewerUid?: string,
  isAcceptedFriend = false
): Promise<PublicShowcaseBundle> {
  if (!targetUid) return { spaces: [], collections: [], nodes: [] };
  const isSelf = Boolean(viewerUid && viewerUid === targetUid);

  try {
    const spacesSnap = await getDocs(
      query(
        collection(db, 'spaces'),
        where('ownerId', '==', targetUid),
        where('visibility', '==', 'public'),
        limit(10)
      )
    );
    const spaceMap = new Map<string, Space>();
    spacesSnap.docs.forEach((d) => {
      const s = d.data() as Space;
      spaceMap.set(s.id, s);
    });

    const memberSpaceIds = new Set<string>();

    // Include shared spaces only when viewer is an accepted friend AND already a member of that shared space
    if (viewerUid && (isAcceptedFriend || isSelf)) {
      const viewerMemSnap = await getDocs(query(collection(db, 'users', viewerUid, 'memberships'), limit(30)));
      const viewerMemberships = viewerMemSnap.docs.map((d) => d.data() as UserMembership);
      viewerMemberships.forEach((m) => memberSpaceIds.add(m.spaceId));

      const sharedCandidateIds = viewerMemberships
        .filter((m) => !spaceMap.has(m.spaceId) && (m.visibility === 'shared' || isSelf))
        .map((m) => m.spaceId)
        .slice(0, 8);

      for (const sid of sharedCandidateIds) {
        try {
          const spDoc = await getDoc(doc(db, 'spaces', sid));
          if (spDoc.exists()) {
            const sp = spDoc.data() as Space;
            if (sp.ownerId === targetUid && (sp.visibility !== 'private' || isSelf)) {
              spaceMap.set(sp.id, sp);
            }
          }
        } catch {
          // Ignore non-member shared spaces
        }
      }
    }

    const spaces = Array.from(spaceMap.values());
    const collections: CollectionItem[] = [];
    const nodes: LoopNode[] = [];

    for (const sp of spaces) {
      const canQueryAll = isSelf || memberSpaceIds.has(sp.id);
      const colQuery = canQueryAll
        ? query(collection(db, 'spaces', sp.id, 'collections'), limit(50))
        : query(collection(db, 'spaces', sp.id, 'collections'), where('visibility', '==', 'public'), limit(50));
      const nodeQuery = canQueryAll
        ? query(collection(db, 'spaces', sp.id, 'nodes'), limit(100))
        : query(collection(db, 'spaces', sp.id, 'nodes'), where('visibility', '==', 'public'), limit(100));
      const [colSnap, nodeSnap] = await Promise.all([getDocs(colQuery), getDocs(nodeQuery)]);
      const allCols = colSnap.docs.map((d) => d.data() as CollectionItem);
      const visibleCols = allCols.filter((c) => {
        const resolved = resolveCollectionVisibility(sp.visibility, allCols, c, sp.name);
        if (isSelf) return true;
        if (resolved.visibility === 'private') return false;
        if (resolved.visibility === 'public') return true;
        if (!isAcceptedFriend) return false;
        return canAccessResolved(resolved, viewerUid || '', false, c.createdBy);
      });
      const visibleColIds = new Set(visibleCols.map((c) => c.id));
      collections.push(...visibleCols);
      nodes.push(
        ...nodeSnap.docs
          .map((d) => d.data() as LoopNode)
          .filter((n) => {
            if (isSelf) return true;
            if (n.collectionId && !visibleColIds.has(n.collectionId)) return false;
            const resolved = resolveNodeVisibility(sp.visibility, allCols, n, sp.name);
            if (resolved.visibility === 'private') return false;
            if (resolved.visibility === 'public') return true;
            if (!isAcceptedFriend) return false;
            return canAccessResolved(resolved, viewerUid || '', false, n.sharerId);
          })
      );
    }

    return { spaces, collections, nodes };
  } catch (err) {
    serviceLogger.warn('Failed to fetch user public showcase', {
      operation: 'firestore.fetchUserPublicShowcase',
      errorCode: classifyFirestoreError(err),
      error: safeSerializeError(err),
    });
    return { spaces: [], collections: [], nodes: [] };
  }
}

