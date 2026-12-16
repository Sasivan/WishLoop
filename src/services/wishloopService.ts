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
import { db, handleFirestoreError, OperationType, type User } from '../firebase';
import {
  FIELD_LIMITS,
  type BranchMessage,
  type CollectionItem,
  type DecisionEvent,
  type DecisionStatus,
  type ExtractedLinkMetadata,
  type LoopNode,
  type MemberRole,
  type MessageType,
  type NodeType,
  type Space,
  type SpaceInvite,
  type SpaceMember,
  type SpaceVisibility,
  type UserMembership,
} from '../types/wishloop';
import { extractDomain, isSafeHttpUrl, slugId } from '../utils/urlSafety';

function clamp(val: string | undefined | null, max: number): string {
  return (val ?? '').trim().slice(0, max);
}

function sanitizeSpecs(specs: Record<string, string> | undefined): Record<string, string> {
  if (!specs) return {};
  const entries = Object.entries(specs)
    .map(([k, v]) => [k.trim().slice(0, 40), String(v ?? '').trim().slice(0, 120)] as const)
    .filter(([k, v]) => k.length > 0 && v.length > 0)
    .slice(0, FIELD_LIMITS.maxSpecs);
  return Object.fromEntries(entries);
}

export async function extractUrlMetadata(rawUrl: string): Promise<ExtractedLinkMetadata> {
  const res = await fetch('/api/extract-metadata', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url: rawUrl.trim() }),
  });
  const data = (await res.json()) as ExtractedLinkMetadata & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Could not inspect this link.');
  }
  return data;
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
        if (data.displayName !== displayName || data.photoUrl !== photoUrl) {
          await updateDoc(publicRef, {
            displayName,
            photoUrl,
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
      await createSampleCollaborativeSpace(user);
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
  input: { name: string; description: string; visibility: SpaceVisibility }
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
    return spaceId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `spaces/${spaceId}`);
  }
}

export async function updateSpaceDetails(
  spaceId: string,
  uid: string,
  input: { name: string; description: string; visibility: SpaceVisibility }
): Promise<void> {
  const cleanName = clamp(input.name, FIELD_LIMITS.spaceName);
  const cleanDesc = clamp(input.description, FIELD_LIMITS.spaceDescription);
  const batch = writeBatch(db);
  batch.update(doc(db, 'spaces', spaceId), {
    name: cleanName,
    description: cleanDesc,
    visibility: input.visibility,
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

export async function createCollection(
  spaceId: string,
  user: User,
  input: { title: string; occasion: string; description: string }
): Promise<string> {
  const collectionId = slugId('col');
  try {
    await setDoc(doc(db, 'spaces', spaceId, 'collections', collectionId), {
      id: collectionId,
      spaceId,
      title: clamp(input.title, FIELD_LIMITS.collectionTitle),
      occasion: clamp(input.occasion, FIELD_LIMITS.occasion),
      description: clamp(input.description, FIELD_LIMITS.collectionDescription),
      createdBy: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return collectionId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `spaces/${spaceId}/collections/${collectionId}`);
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
  const cleanImg = isSafeHttpUrl(input.imageUrl) ? clamp(input.imageUrl, FIELD_LIMITS.imageUrl) : '';
  const sharerName = clamp(user.displayName || user.email?.split('@')[0] || 'Member', FIELD_LIMITS.displayName);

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
  const cleanImg = isSafeHttpUrl(input.imageUrl) ? clamp(input.imageUrl, FIELD_LIMITS.imageUrl) : '';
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
    price: '1,445',
    currency: 'USD',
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
    price: '1,299',
    currency: 'USD',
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
    price: '1,445',
    currency: 'USD',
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
    price: '199',
    currency: 'USD',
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
    price: '195',
    currency: 'USD',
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
    price: '365',
    currency: 'USD',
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
