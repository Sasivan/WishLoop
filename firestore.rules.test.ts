import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';

const PROJECT_ID = 'demo-wishloop';
const OWNER_UID = 'owner_u1';
const EDITOR_UID = 'editor_u2';
const VIEWER_UID = 'viewer_u3';
const OUTSIDER_UID = 'outsider_u4';
const FRIEND_UID = 'friend_u5';

let testEnv: RulesTestEnvironment;

function makeUserPublic(uid: string, overrides: Record<string, unknown> = {}) {
  return {
    uid,
    username: `user_${uid.slice(0, 6).toLowerCase()}`,
    usernameLower: `user_${uid.slice(0, 6).toLowerCase()}`,
    displayName: `User ${uid}`,
    photoUrl: '',
    headline: 'Product researcher',
    bio: 'Testing WishLoop',
    location: 'Remote',
    website: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...overrides,
  };
}

function makeSpace(spaceId: string, ownerId: string, overrides: Record<string, unknown> = {}) {
  return {
    id: spaceId,
    name: 'Test Space',
    description: 'Space for emulator rules verification',
    visibility: 'private',
    sharedWithUids: [],
    ownerId,
    ownerName: 'Owner One',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...overrides,
  };
}

function makeMember(
  uid: string,
  role: 'owner' | 'editor' | 'viewer',
  overrides: Record<string, unknown> = {}
) {
  return {
    uid,
    displayName: `Member ${uid}`,
    photoUrl: '',
    role,
    inviteCode: role === 'owner' ? '' : 'inv_code_1',
    joinedAt: serverTimestamp(),
    ...overrides,
  };
}

function makeCollection(
  spaceId: string,
  collectionId: string,
  createdBy: string,
  overrides: Record<string, unknown> = {}
) {
  return {
    id: collectionId,
    spaceId,
    title: 'Office Setup',
    occasion: 'Q1',
    description: 'Ergonomic desk gear',
    visibility: 'public',
    parentId: '',
    kind: 'folder',
    sharedWithUids: [],
    createdBy,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...overrides,
  };
}

function makeLoopNode(
  spaceId: string,
  nodeId: string,
  sharerId: string,
  overrides: Record<string, unknown> = {}
) {
  return {
    id: nodeId,
    spaceId,
    collectionId: 'col_1',
    rootLoopId: nodeId,
    parentId: '',
    depth: 0,
    nodeType: 'loop',
    title: 'Herman Miller Aeron',
    url: 'https://store.hermanmiller.com/aeron',
    source: 'store.hermanmiller.com',
    imageUrl: '/src/assets/images/chair.jpg',
    price: '1299',
    currency: 'USD',
    notes: 'Ergonomic benchmark',
    specs: { Warranty: '12 years' },
    decisionStatus: 'exploring',
    decisionReason: '',
    decidedBy: '',
    decidedByName: '',
    decidedAt: '',
    sharerId,
    sharerName: 'Owner One',
    messageCount: 0,
    pendingRequestCount: 0,
    needsResponseFrom: '',
    reminderAt: '',
    visibility: 'public',
    sharedWithUids: [],
    mediaItems: [],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...overrides,
  };
}

function makeMediaItem(index: number, overrides: Record<string, unknown> = {}) {
  return {
    id: `med_item_${index}`,
    name: `attachment-${index}.png`,
    url: `/api/media/med_abcdefgh_${index}.png`,
    mimeType: 'image/png',
    kind: 'image',
    size: 1024 + index,
    ...overrides,
  };
}

function makeBranchMessage(
  spaceId: string,
  nodeId: string,
  messageId: string,
  authorId: string,
  overrides: Record<string, unknown> = {}
) {
  return {
    id: messageId,
    spaceId,
    nodeId,
    rootLoopId: nodeId,
    authorId,
    authorName: 'Author',
    authorPhoto: 'avatar:dicebear:notionists:seed123',
    body: 'Looks good to shortlist.',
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
    ...overrides,
  };
}

async function seedPublicAndPrivateSpaces() {
  const pastTs = Timestamp.fromDate(new Date('2026-01-01T00:00:00.000Z'));

  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();

    for (const [uid, email] of [
      [OWNER_UID, 'owner@example.com'],
      [EDITOR_UID, 'editor@example.com'],
      [VIEWER_UID, 'viewer@example.com'],
      [OUTSIDER_UID, 'outsider@example.com'],
      [FRIEND_UID, 'friend@example.com'],
    ] as const) {
      await setDoc(doc(db, 'users', uid), makeUserPublic(uid, { createdAt: pastTs, updatedAt: pastTs }));
      await setDoc(doc(db, 'users', uid, 'private', 'profile'), {
        uid,
        email,
        theme: 'light',
        seededDefaultSpace: true,
        updatedAt: pastTs,
      });
    }

    // Public Space with owner, editor, viewer members
    await setDoc(doc(db, 'spaces', 'sp_public'), makeSpace('sp_public', OWNER_UID, { visibility: 'public', createdAt: pastTs, updatedAt: pastTs }));
    await setDoc(doc(db, 'spaces', 'sp_public', 'members', OWNER_UID), makeMember(OWNER_UID, 'owner', { joinedAt: pastTs }));
    await setDoc(doc(db, 'spaces', 'sp_public', 'members', EDITOR_UID), makeMember(EDITOR_UID, 'editor', { inviteCode: 'inv_secret_ed', joinedAt: pastTs }));
    await setDoc(doc(db, 'spaces', 'sp_public', 'members', VIEWER_UID), makeMember(VIEWER_UID, 'viewer', { inviteCode: 'inv_secret_vw', joinedAt: pastTs }));

    // Collections inside public space: public, shared, private, legacy (no visibility field)
    await setDoc(doc(db, 'spaces', 'sp_public', 'collections', 'col_pub'), makeCollection('sp_public', 'col_pub', OWNER_UID, { visibility: 'public', createdAt: pastTs, updatedAt: pastTs }));
    await setDoc(doc(db, 'spaces', 'sp_public', 'collections', 'col_shared'), makeCollection('sp_public', 'col_shared', OWNER_UID, { visibility: 'shared', sharedWithUids: [EDITOR_UID], createdAt: pastTs, updatedAt: pastTs }));
    await setDoc(doc(db, 'spaces', 'sp_public', 'collections', 'col_priv'), makeCollection('sp_public', 'col_priv', OWNER_UID, { visibility: 'private', createdAt: pastTs, updatedAt: pastTs }));
    const legacyCol = makeCollection('sp_public', 'col_legacy', OWNER_UID, { createdAt: pastTs, updatedAt: pastTs }) as Record<string, unknown>;
    delete legacyCol.visibility;
    await setDoc(doc(db, 'spaces', 'sp_public', 'collections', 'col_legacy'), legacyCol);

    // Nodes inside public space: public, shared, private, legacy, finalized
    await setDoc(doc(db, 'spaces', 'sp_public', 'nodes', 'node_pub'), makeLoopNode('sp_public', 'node_pub', OWNER_UID, { collectionId: 'col_pub', visibility: 'public', createdAt: pastTs, updatedAt: pastTs }));
    await setDoc(doc(db, 'spaces', 'sp_public', 'nodes', 'node_shared'), makeLoopNode('sp_public', 'node_shared', OWNER_UID, { collectionId: 'col_shared', visibility: 'shared', sharedWithUids: [EDITOR_UID], createdAt: pastTs, updatedAt: pastTs }));
    await setDoc(doc(db, 'spaces', 'sp_public', 'nodes', 'node_priv'), makeLoopNode('sp_public', 'node_priv', OWNER_UID, { collectionId: 'col_priv', visibility: 'private', createdAt: pastTs, updatedAt: pastTs }));
    const legacyNode = makeLoopNode('sp_public', 'node_legacy', OWNER_UID, { collectionId: 'col_legacy', createdAt: pastTs, updatedAt: pastTs }) as Record<string, unknown>;
    delete legacyNode.visibility;
    await setDoc(doc(db, 'spaces', 'sp_public', 'nodes', 'node_legacy'), legacyNode);
    await setDoc(doc(db, 'spaces', 'sp_public', 'nodes', 'node_final'), makeLoopNode('sp_public', 'node_final', OWNER_UID, { collectionId: 'col_pub', visibility: 'public', decisionStatus: 'finalized', createdAt: pastTs, updatedAt: pastTs }));

    // Existing message & decision on node_pub
    await setDoc(doc(db, 'spaces', 'sp_public', 'nodes', 'node_pub', 'messages', 'msg_1'), makeBranchMessage('sp_public', 'node_pub', 'msg_1', OWNER_UID, { createdAt: pastTs, updatedAt: pastTs }));
    await setDoc(doc(db, 'spaces', 'sp_public', 'nodes', 'node_pub', 'decisions', 'dec_1'), {
      id: 'dec_1',
      spaceId: 'sp_public',
      nodeId: 'node_pub',
      rootLoopId: 'node_pub',
      fromStatus: 'exploring',
      toStatus: 'shortlisted',
      reason: 'Best fit',
      actorId: OWNER_UID,
      actorName: 'Owner One',
      createdAt: pastTs,
    });

    // Private Space
    await setDoc(doc(db, 'spaces', 'sp_private'), makeSpace('sp_private', OWNER_UID, { visibility: 'private', createdAt: pastTs, updatedAt: pastTs }));
    await setDoc(doc(db, 'spaces', 'sp_private', 'members', OWNER_UID), makeMember(OWNER_UID, 'owner', { joinedAt: pastTs }));
    await setDoc(doc(db, 'spaces', 'sp_private', 'nodes', 'node_p1'), makeLoopNode('sp_private', 'node_p1', OWNER_UID, { visibility: 'public', createdAt: pastTs, updatedAt: pastTs }));

    // Shared Space
    await setDoc(doc(db, 'spaces', 'sp_shared'), makeSpace('sp_shared', OWNER_UID, { visibility: 'shared', createdAt: pastTs, updatedAt: pastTs }));
    await setDoc(doc(db, 'spaces', 'sp_shared', 'members', OWNER_UID), makeMember(OWNER_UID, 'owner', { joinedAt: pastTs }));
    await setDoc(doc(db, 'spaces', 'sp_shared', 'members', FRIEND_UID), makeMember(FRIEND_UID, 'editor', { joinedAt: pastTs }));
  });
}

function dbFor(uid: string, email?: string, emailVerified = false): Firestore {
  return testEnv
    .authenticatedContext(uid, {
      ...(email ? { email } : {}),
      email_verified: emailVerified,
    })
    .firestore() as unknown as Firestore;
}

before(async () => {
  const rules = fs.readFileSync('firestore.rules', 'utf8');
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules,
      host: '127.0.0.1',
      port: 8080,
    },
  });
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  await seedPublicAndPrivateSpaces();
});

after(async () => {
  await testEnv.cleanup();
});

describe('1. Auth, Ownership, PII & Immutable History', () => {
  it('rejects unauthenticated reads across spaces, users, and subcollections', async () => {
    const anonDb = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(anonDb, 'spaces', 'sp_public')));
    await assertFails(getDoc(doc(anonDb, 'spaces', 'sp_public', 'nodes', 'node_pub')));
    await assertFails(getDoc(doc(anonDb, 'users', OWNER_UID)));
    await assertFails(getDoc(doc(anonDb, 'users', OWNER_UID, 'private', 'profile')));
  });

  it('allows owner to read/write private profile and denies outsiders', async () => {
    const ownerDb = dbFor(OWNER_UID, 'owner@example.com');
    const outsiderDb = dbFor(OUTSIDER_UID, 'outsider@example.com');
    await assertSucceeds(getDoc(doc(ownerDb, 'users', OWNER_UID, 'private', 'profile')));
    await assertSucceeds(
      updateDoc(doc(ownerDb, 'users', OWNER_UID, 'private', 'profile'), {
        theme: 'dark',
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(getDoc(doc(outsiderDb, 'users', OWNER_UID, 'private', 'profile')));
    await assertFails(getDocs(collection(outsiderDb, 'users', OWNER_UID, 'private')));
  });

  it('blocks ownerId spoofing, shadow fields, invalid IDs, and timestamp forgery', async () => {
    const db = dbFor(OWNER_UID, 'owner@example.com', false);

    // Unverified email is intentionally NOT blocked globally in Stage 3
    const validBatch = writeBatch(db);
    validBatch.set(doc(db, 'spaces', 'sp_unverified_ok'), makeSpace('sp_unverified_ok', OWNER_UID));
    validBatch.set(doc(db, 'spaces', 'sp_unverified_ok', 'members', OWNER_UID), makeMember(OWNER_UID, 'owner'));
    await assertSucceeds(validBatch.commit());

    // Spoofed ownerId
    const spoofBatch = writeBatch(db);
    spoofBatch.set(doc(db, 'spaces', 'sp_spoof'), makeSpace('sp_spoof', OUTSIDER_UID));
    spoofBatch.set(doc(db, 'spaces', 'sp_spoof', 'members', OWNER_UID), makeMember(OWNER_UID, 'owner'));
    await assertFails(spoofBatch.commit());

    // Shadow field on LoopNode
    await assertFails(
      setDoc(
        doc(db, 'spaces', 'sp_public', 'nodes', 'node_shadow'),
        makeLoopNode('sp_public', 'node_shadow', OWNER_UID, { isAdmin: true })
      )
    );

    // Oversized / invalid ID
    const longId = 'a'.repeat(160);
    await assertFails(
      setDoc(
        doc(db, 'spaces', 'sp_public', 'nodes', longId),
        makeLoopNode('sp_public', longId, OWNER_UID)
      )
    );
    await assertFails(
      setDoc(
        doc(db, 'spaces', 'sp_public', 'nodes', 'bad id!'),
        makeLoopNode('sp_public', 'bad id!', OWNER_UID)
      )
    );

    // Backdated createdAt on BranchMessage
    const msgBatch = writeBatch(db);
    msgBatch.set(
      doc(db, 'spaces', 'sp_public', 'nodes', 'node_pub', 'messages', 'msg_backdated'),
      makeBranchMessage('sp_public', 'node_pub', 'msg_backdated', OWNER_UID, {
        createdAt: Timestamp.fromDate(new Date('2020-01-01T00:00:00Z')),
      })
    );
    msgBatch.update(doc(db, 'spaces', 'sp_public', 'nodes', 'node_pub'), {
      messageCount: 1,
      pendingRequestCount: 0,
      needsResponseFrom: '',
      updatedAt: serverTimestamp(),
    });
    await assertFails(msgBatch.commit());
  });

  it('keeps branch messages and decision events undeletable and decisions immutable', async () => {
    const ownerDb = dbFor(OWNER_UID, 'owner@example.com');
    await assertFails(deleteDoc(doc(ownerDb, 'spaces', 'sp_public', 'nodes', 'node_pub', 'messages', 'msg_1')));
    await assertFails(deleteDoc(doc(ownerDb, 'spaces', 'sp_public', 'nodes', 'node_pub', 'decisions', 'dec_1')));
    await assertFails(
      updateDoc(doc(ownerDb, 'spaces', 'sp_public', 'nodes', 'node_pub', 'decisions', 'dec_1'), {
        reason: 'Tampered',
      })
    );
  });
});

describe('2. Space Visibility, P0 Subitem Leak Fix & Member Privacy', () => {
  it('enforces public/shared/private Space isolation', async () => {
    const outsiderDb = dbFor(OUTSIDER_UID);
    const friendDb = dbFor(FRIEND_UID);

    await assertSucceeds(getDoc(doc(outsiderDb, 'spaces', 'sp_public')));
    await assertSucceeds(
      getDocs(
        query(
          collection(outsiderDb, 'spaces'),
          where('ownerId', '==', OWNER_UID),
          where('visibility', '==', 'public'),
          limit(10)
        )
      )
    );
    await assertFails(getDocs(collection(outsiderDb, 'spaces')));
    await assertFails(
      getDocs(query(collection(outsiderDb, 'spaces'), where('visibility', '==', 'public'), limit(10)))
    );

    await assertFails(getDoc(doc(outsiderDb, 'spaces', 'sp_private')));
    await assertFails(getDoc(doc(outsiderDb, 'spaces', 'sp_private', 'nodes', 'node_p1')));
    await assertFails(getDoc(doc(outsiderDb, 'spaces', 'sp_shared')));
    await assertSucceeds(getDoc(doc(friendDb, 'spaces', 'sp_shared')));
  });

  it('blocks non-member unfiltered list and direct get on private/shared items in a public Space', async () => {
    const outsiderDb = dbFor(OUTSIDER_UID);

    // Unfiltered list MUST fail for non-member
    await assertFails(getDocs(collection(outsiderDb, 'spaces', 'sp_public', 'collections')));
    await assertFails(getDocs(collection(outsiderDb, 'spaces', 'sp_public', 'nodes')));

    // Filtered list with visibility == 'public' MUST succeed and return ONLY public docs
    const colSnap = await assertSucceeds(
      getDocs(query(collection(outsiderDb, 'spaces', 'sp_public', 'collections'), where('visibility', '==', 'public'), limit(50)))
    );
    assert.deepEqual(
      colSnap.docs.map((d) => d.id),
      ['col_pub']
    );

    const nodeSnap = await assertSucceeds(
      getDocs(query(collection(outsiderDb, 'spaces', 'sp_public', 'nodes'), where('visibility', '==', 'public'), limit(100)))
    );
    assert.deepEqual(
      nodeSnap.docs.map((d) => d.id).sort(),
      ['node_final', 'node_pub']
    );

    // Direct get of public & legacy (no visibility field) docs allowed; private & shared DENIED
    await assertSucceeds(getDoc(doc(outsiderDb, 'spaces', 'sp_public', 'collections', 'col_pub')));
    await assertSucceeds(getDoc(doc(outsiderDb, 'spaces', 'sp_public', 'collections', 'col_legacy')));
    await assertFails(getDoc(doc(outsiderDb, 'spaces', 'sp_public', 'collections', 'col_shared')));
    await assertFails(getDoc(doc(outsiderDb, 'spaces', 'sp_public', 'collections', 'col_priv')));

    await assertSucceeds(getDoc(doc(outsiderDb, 'spaces', 'sp_public', 'nodes', 'node_pub')));
    await assertSucceeds(getDoc(doc(outsiderDb, 'spaces', 'sp_public', 'nodes', 'node_legacy')));
    await assertFails(getDoc(doc(outsiderDb, 'spaces', 'sp_public', 'nodes', 'node_shared')));
    await assertFails(getDoc(doc(outsiderDb, 'spaces', 'sp_public', 'nodes', 'node_priv')));

    // Space member can still run unfiltered list and read all items
    const editorDb = dbFor(EDITOR_UID);
    const editorNodes = await assertSucceeds(getDocs(collection(editorDb, 'spaces', 'sp_public', 'nodes')));
    assert.equal(editorNodes.size, 5);
  });

  it('prevents non-members from reading or listing members (and inviteCode) on a public Space', async () => {
    const outsiderDb = dbFor(OUTSIDER_UID);
    const viewerDb = dbFor(VIEWER_UID);

    await assertFails(getDoc(doc(outsiderDb, 'spaces', 'sp_public', 'members', EDITOR_UID)));
    await assertFails(getDocs(collection(outsiderDb, 'spaces', 'sp_public', 'members')));
    await assertSucceeds(getDoc(doc(viewerDb, 'spaces', 'sp_public', 'members', EDITOR_UID)));
    await assertSucceeds(getDocs(collection(viewerDb, 'spaces', 'sp_public', 'members')));
  });
});

describe('3. Roles, Terminal State Lock, UID Lists, mediaItems & URL Validation', () => {
  it('enforces viewer restriction, blocks editor self-upgrade, and locks finalized nodes', async () => {
    const viewerDb = dbFor(VIEWER_UID);
    const editorDb = dbFor(EDITOR_UID);
    const ownerDb = dbFor(OWNER_UID);

    // Viewer cannot create nodes
    await assertFails(
      setDoc(
        doc(viewerDb, 'spaces', 'sp_public', 'nodes', 'node_vw'),
        makeLoopNode('sp_public', 'node_vw', VIEWER_UID)
      )
    );

    // Editor cannot upgrade self to owner
    await assertFails(
      updateDoc(doc(editorDb, 'spaces', 'sp_public', 'members', EDITOR_UID), {
        role: 'owner',
      })
    );

    // Orphaned node creation in nonexistent space fails
    await assertFails(
      setDoc(
        doc(editorDb, 'spaces', 'nonexistent_sp', 'nodes', 'node_orph'),
        makeLoopNode('nonexistent_sp', 'node_orph', EDITOR_UID)
      )
    );

    // Editor cannot modify finalized node; owner can
    await assertFails(
      updateDoc(doc(editorDb, 'spaces', 'sp_public', 'nodes', 'node_final'), {
        title: 'Tampered Finalized',
        updatedAt: serverTimestamp(),
      })
    );
    await assertSucceeds(
      updateDoc(doc(ownerDb, 'spaces', 'sp_public', 'nodes', 'node_final'), {
        title: 'Owner Updated Finalized',
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('validates every element of sharedWithUids (up to 50) and rejects invalid elements at any index', async () => {
    const ownerDb = dbFor(OWNER_UID);
    const valid50 = Array.from({ length: 50 }, (_, i) => `user_${i}`);
    await assertSucceeds(
      updateDoc(doc(ownerDb, 'spaces', 'sp_public', 'nodes', 'node_pub'), {
        visibility: 'shared',
        sharedWithUids: valid50,
        updatedAt: serverTimestamp(),
      })
    );

    // 51 UIDs rejected
    await assertFails(
      updateDoc(doc(ownerDb, 'spaces', 'sp_public', 'nodes', 'node_pub'), {
        visibility: 'shared',
        sharedWithUids: [...valid50, 'user_50'],
        updatedAt: serverTimestamp(),
      })
    );

    // Invalid element at indices 1, 25, 49 rejected (non-string or bad chars)
    for (const badIdx of [1, 25, 49]) {
      const badList: unknown[] = [...valid50];
      badList[badIdx] = badIdx === 25 ? 12345 : 'bad uid!';
      await assertFails(
        updateDoc(doc(ownerDb, 'spaces', 'sp_public', 'nodes', 'node_pub'), {
          visibility: 'shared',
          sharedWithUids: badList,
          updatedAt: serverTimestamp(),
        })
      );
    }

    // Comma injection, empty string, and >128-char UID rejected
    for (const badList of [['uid_a,uid_b', 'uid_c'], ['uid_a', ''], ['a'.repeat(129)]]) {
      await assertFails(
        updateDoc(doc(ownerDb, 'spaces', 'sp_public', 'nodes', 'node_pub'), {
          visibility: 'shared',
          sharedWithUids: badList,
          updatedAt: serverTimestamp(),
        })
      );
    }
  });

  it('validates mediaItems schema, URL schemes, and max 50 UIDs + 20 mediaItems within expression limit', async () => {
    const ownerDb = dbFor(OWNER_UID);
    const valid50Uids = Array.from({ length: 50 }, (_, i) => `uid_${i}`);
    const valid20Media = Array.from({ length: 20 }, (_, i) => makeMediaItem(i));

    // Combined worst-case create with 50 UIDs + 20 mediaItems
    await assertSucceeds(
      setDoc(
        doc(ownerDb, 'spaces', 'sp_public', 'nodes', 'node_max'),
        makeLoopNode('sp_public', 'node_max', OWNER_UID, {
          visibility: 'shared',
          sharedWithUids: valid50Uids,
          mediaItems: valid20Media,
        })
      )
    );

    // Accept safe proxy-image, https, asset, and case-insensitive /api/media/ URLs
    await assertSucceeds(
      updateDoc(doc(ownerDb, 'spaces', 'sp_public', 'nodes', 'node_pub'), {
        mediaItems: [
          makeMediaItem(1, { url: 'https://cdn.example.com/photo.jpg' }),
          makeMediaItem(2, { url: '/api/proxy-image?url=https%3A%2F%2Fexample.com%2Fa.png' }),
          makeMediaItem(3, { url: '/api/media/med_12345678abcd.PDF', kind: 'file', mimeType: 'application/pdf' }),
        ],
        updatedAt: serverTimestamp(),
      })
    );
    await assertSucceeds(
      updateDoc(doc(ownerDb, 'spaces', 'sp_public', 'nodes', 'node_pub'), {
        mediaItems: [makeMediaItem(1, { url: '/src/assets/images/sample.png' })],
        updatedAt: serverTimestamp(),
      })
    );

    // Reject javascript:, data:, vbscript:, bad kind, oversized size, extra key
    const badItems = [
      makeMediaItem(1, { url: 'javascript:alert(1)' }),
      makeMediaItem(1, { url: 'data:text/html,<script>alert(1)</script>' }),
      makeMediaItem(1, { url: 'vbscript:msgbox(1)' }),
      makeMediaItem(1, { kind: 'executable' }),
      makeMediaItem(1, { size: 10485761 }),
      makeMediaItem(1, { extra: true }),
    ];
    for (const item of badItems) {
      await assertFails(
        updateDoc(doc(ownerDb, 'spaces', 'sp_public', 'nodes', 'node_pub'), {
          mediaItems: [item],
          updatedAt: serverTimestamp(),
        })
      );
    }

    // Reject bad item at index 1 and appended bad item at index 19 (20th element)
    await assertFails(
      updateDoc(doc(ownerDb, 'spaces', 'sp_public', 'nodes', 'node_pub'), {
        mediaItems: [makeMediaItem(0), makeMediaItem(1, { url: 'javascript:alert(1)' })],
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(ownerDb, 'spaces', 'sp_public', 'nodes', 'node_pub'), {
        mediaItems: [...valid20Media.slice(0, 19), makeMediaItem(19, { url: 'data:text/html,xss' })],
        updatedAt: serverTimestamp(),
      })
    );

    // Reject >20 items
    await assertFails(
      updateDoc(doc(ownerDb, 'spaces', 'sp_public', 'nodes', 'node_pub'), {
        mediaItems: [...valid20Media, makeMediaItem(21)],
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('allows avatar:dicebear refs and blocks javascript:/data: in photoUrl, website, url, imageUrl, and attachmentUrl', async () => {
    const ownerDb = dbFor(OWNER_UID, 'owner@example.com');

    await assertSucceeds(
      updateDoc(doc(ownerDb, 'users', OWNER_UID), {
        photoUrl: 'avatar:dicebear:notionists:owner_seed-1',
        website: 'https://wishloop.example.com',
        updatedAt: serverTimestamp(),
      })
    );

    await assertFails(
      updateDoc(doc(ownerDb, 'users', OWNER_UID), {
        photoUrl: 'javascript:alert(1)',
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(ownerDb, 'users', OWNER_UID), {
        website: 'javascript:alert(1)',
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(ownerDb, 'spaces', 'sp_public', 'nodes', 'node_pub'), {
        url: 'data:text/html,hi',
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(ownerDb, 'spaces', 'sp_public', 'nodes', 'node_pub'), {
        imageUrl: 'javascript:alert(1)',
        updatedAt: serverTimestamp(),
      })
    );

    // Channel message attachmentUrl validation
    await assertSucceeds(
      setDoc(doc(ownerDb, 'spaces', 'sp_public', 'channels', 'ch_main'), {
        id: 'ch_main',
        spaceId: 'sp_public',
        name: 'general',
        description: 'Main channel',
        isDefault: true,
        createdBy: OWNER_UID,
        lastMessageText: '',
        lastMessageAuthor: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      setDoc(doc(ownerDb, 'spaces', 'sp_public', 'channels', 'ch_main', 'messages', 'cm_bad'), {
        id: 'cm_bad',
        spaceId: 'sp_public',
        channelId: 'ch_main',
        authorId: OWNER_UID,
        authorName: 'Owner',
        authorPhoto: '',
        body: 'Evil link',
        messageKind: 'image',
        codeLanguage: '',
        attachmentTitle: 'Bad',
        attachmentUrl: 'javascript:alert(1)',
        attachmentRefId: '',
        attachmentRefKind: '',
        replyToId: '',
        replyToAuthor: '',
        replyToExcerpt: '',
        reactions: {},
        pinned: false,
        edited: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });
});

describe('4. Space Invites Hardening', () => {
  it('protects email-restricted invites, validates email format, and blocks joining a private Space with a stale invite', async () => {
    const ownerDb = dbFor(OWNER_UID, 'owner@example.com');
    const outsiderDb = dbFor(OUTSIDER_UID, 'other@example.com', true);
    const verifiedRecipientDb = dbFor(OUTSIDER_UID, 'invitee@example.com', true);
    const unverifiedRecipientDb = dbFor(OUTSIDER_UID, 'invitee@example.com', false);

    // Cannot create invite for private Space
    await assertFails(
      setDoc(doc(ownerDb, 'spaceInvites', 'inv_private_1'), {
        code: 'inv_private_1',
        spaceId: 'sp_private',
        spaceName: 'Private Space',
        role: 'viewer',
        invitedEmail: '',
        createdBy: OWNER_UID,
        createdByName: 'Owner',
        active: true,
        createdAt: serverTimestamp(),
      })
    );

    // Invalid invitedEmail rejected
    await assertFails(
      setDoc(doc(ownerDb, 'spaceInvites', 'inv_bademail'), {
        code: 'inv_bademail',
        spaceId: 'sp_shared',
        spaceName: 'Shared Space',
        role: 'editor',
        invitedEmail: 'not-an-email',
        createdBy: OWNER_UID,
        createdByName: 'Owner',
        active: true,
        createdAt: serverTimestamp(),
      })
    );

    // Create valid email-restricted invite + open invite on shared Space
    await assertSucceeds(
      setDoc(doc(ownerDb, 'spaceInvites', 'inv_email_1'), {
        code: 'inv_email_1',
        spaceId: 'sp_shared',
        spaceName: 'Shared Space',
        role: 'editor',
        invitedEmail: 'invitee@example.com',
        createdBy: OWNER_UID,
        createdByName: 'Owner',
        active: true,
        createdAt: serverTimestamp(),
      })
    );
    await assertSucceeds(
      setDoc(doc(ownerDb, 'spaceInvites', 'inv_open_1'), {
        code: 'inv_open_1',
        spaceId: 'sp_shared',
        spaceName: 'Shared Space',
        role: 'viewer',
        invitedEmail: '',
        createdBy: OWNER_UID,
        createdByName: 'Owner',
        active: true,
        createdAt: serverTimestamp(),
      })
    );

    // Email-restricted invite: creator & verified recipient allowed; outsider & unverified recipient denied
    await assertSucceeds(getDoc(doc(ownerDb, 'spaceInvites', 'inv_email_1')));
    await assertSucceeds(getDoc(doc(verifiedRecipientDb, 'spaceInvites', 'inv_email_1')));
    await assertFails(getDoc(doc(outsiderDb, 'spaceInvites', 'inv_email_1')));
    await assertFails(getDoc(doc(unverifiedRecipientDb, 'spaceInvites', 'inv_email_1')));

    // Non-creator cannot update or delete invite
    await assertFails(updateDoc(doc(outsiderDb, 'spaceInvites', 'inv_open_1'), { active: false }));
    await assertFails(deleteDoc(doc(outsiderDb, 'spaceInvites', 'inv_open_1')));

    // Open invite readable by signed-in user
    await assertSucceeds(getDoc(doc(outsiderDb, 'spaceInvites', 'inv_open_1')));

    // Owner reverts sp_shared to private — stale active invite MUST NOT allow joining!
    await assertSucceeds(
      updateDoc(doc(ownerDb, 'spaces', 'sp_shared'), {
        visibility: 'private',
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      setDoc(
        doc(verifiedRecipientDb, 'spaces', 'sp_shared', 'members', OUTSIDER_UID),
        makeMember(OUTSIDER_UID, 'editor', { inviteCode: 'inv_email_1' })
      )
    );

    // Restore sp_shared to shared — verified recipient can now join with valid email invite
    await assertSucceeds(
      updateDoc(doc(ownerDb, 'spaces', 'sp_shared'), {
        visibility: 'shared',
        updatedAt: serverTimestamp(),
      })
    );
    const joinBatch = writeBatch(verifiedRecipientDb);
    joinBatch.set(
      doc(verifiedRecipientDb, 'spaces', 'sp_shared', 'members', OUTSIDER_UID),
      makeMember(OUTSIDER_UID, 'editor', { inviteCode: 'inv_email_1' })
    );
    joinBatch.set(doc(verifiedRecipientDb, 'users', OUTSIDER_UID, 'memberships', 'sp_shared'), {
      spaceId: 'sp_shared',
      spaceName: 'Shared Space',
      visibility: 'shared',
      role: 'editor',
      joinedAt: serverTimestamp(),
    });
    await assertSucceeds(joinBatch.commit());
  });
});

describe('5. Core Product Workflow Regressions', () => {
  it('supports Space creation batch, Collection, root + child LoopNode, BranchMessage, DecisionEvent, Chat, DirectChat, and FriendRequest', async () => {
    const ownerDb = dbFor(OWNER_UID, 'owner@example.com');
    const outsiderDb = dbFor(OUTSIDER_UID, 'outsider@example.com');

    // Space creation batch
    const spBatch = writeBatch(ownerDb);
    spBatch.set(doc(ownerDb, 'spaces', 'sp_new'), makeSpace('sp_new', OWNER_UID, { visibility: 'public' }));
    spBatch.set(doc(ownerDb, 'spaces', 'sp_new', 'members', OWNER_UID), makeMember(OWNER_UID, 'owner'));
    spBatch.set(doc(ownerDb, 'users', OWNER_UID, 'memberships', 'sp_new'), {
      spaceId: 'sp_new',
      spaceName: 'Test Space',
      visibility: 'public',
      role: 'owner',
      joinedAt: serverTimestamp(),
    });
    await assertSucceeds(spBatch.commit());

    // Collection + root LoopNode + child alternative
    await assertSucceeds(
      setDoc(doc(ownerDb, 'spaces', 'sp_new', 'collections', 'col_1'), makeCollection('sp_new', 'col_1', OWNER_UID))
    );
    const nodeBatch = writeBatch(ownerDb);
    nodeBatch.set(doc(ownerDb, 'spaces', 'sp_new', 'nodes', 'n_root'), makeLoopNode('sp_new', 'n_root', OWNER_UID));
    nodeBatch.set(
      doc(ownerDb, 'spaces', 'sp_new', 'nodes', 'n_child'),
      makeLoopNode('sp_new', 'n_child', OWNER_UID, {
        rootLoopId: 'n_root',
        parentId: 'n_root',
        depth: 1,
        nodeType: 'alternative',
      })
    );
    await assertSucceeds(nodeBatch.commit());

    // BranchMessage batch
    const msgBatch = writeBatch(ownerDb);
    msgBatch.set(
      doc(ownerDb, 'spaces', 'sp_new', 'nodes', 'n_root', 'messages', 'm_1'),
      makeBranchMessage('sp_new', 'n_root', 'm_1', OWNER_UID)
    );
    msgBatch.update(doc(ownerDb, 'spaces', 'sp_new', 'nodes', 'n_root'), {
      messageCount: 1,
      pendingRequestCount: 0,
      needsResponseFrom: '',
      updatedAt: serverTimestamp(),
    });
    await assertSucceeds(msgBatch.commit());

    // DecisionEvent batch
    const decBatch = writeBatch(ownerDb);
    decBatch.set(doc(ownerDb, 'spaces', 'sp_new', 'nodes', 'n_root', 'decisions', 'd_1'), {
      id: 'd_1',
      spaceId: 'sp_new',
      nodeId: 'n_root',
      rootLoopId: 'n_root',
      fromStatus: 'exploring',
      toStatus: 'shortlisted',
      reason: 'Great value',
      actorId: OWNER_UID,
      actorName: 'Owner One',
      createdAt: serverTimestamp(),
    });
    decBatch.update(doc(ownerDb, 'spaces', 'sp_new', 'nodes', 'n_root'), {
      decisionStatus: 'shortlisted',
      decisionReason: 'Great value',
      decidedBy: OWNER_UID,
      decidedByName: 'Owner One',
      decidedAt: '2026-12-21T00:00:00.000Z',
      messageCount: 2,
      updatedAt: serverTimestamp(),
    });
    await assertSucceeds(decBatch.commit());

    // Chat channel & message
    await assertSucceeds(
      setDoc(doc(ownerDb, 'spaces', 'sp_new', 'channels', 'ch_gen'), {
        id: 'ch_gen',
        spaceId: 'sp_new',
        name: 'general',
        description: 'Chat',
        isDefault: true,
        createdBy: OWNER_UID,
        lastMessageText: '',
        lastMessageAuthor: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await assertSucceeds(
      setDoc(doc(ownerDb, 'spaces', 'sp_new', 'channels', 'ch_gen', 'messages', 'cm_1'), {
        id: 'cm_1',
        spaceId: 'sp_new',
        channelId: 'ch_gen',
        authorId: OWNER_UID,
        authorName: 'Owner One',
        authorPhoto: 'avatar:dicebear:notionists:owner1',
        body: 'Welcome!',
        messageKind: 'text',
        codeLanguage: '',
        attachmentTitle: '',
        attachmentUrl: '',
        attachmentRefId: '',
        attachmentRefKind: '',
        replyToId: '',
        replyToAuthor: '',
        replyToExcerpt: '',
        reactions: {},
        pinned: false,
        edited: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    // DirectChat isolated to participants
    const [uidA, uidB] = [OWNER_UID, OUTSIDER_UID].sort();
    const chatId = `${uidA}__${uidB}`;
    await assertSucceeds(
      setDoc(doc(ownerDb, 'directChats', chatId), {
        id: chatId,
        uidA,
        uidB,
        nameA: 'A',
        nameB: 'B',
        photoA: '',
        photoB: '',
        lastMessageText: '',
        lastMessageAuthor: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await assertSucceeds(getDoc(doc(outsiderDb, 'directChats', chatId)));
    await assertFails(getDoc(doc(dbFor(VIEWER_UID), 'directChats', chatId)));

    // FriendRequest send & mutual accept
    const reqId = `${OWNER_UID}__${OUTSIDER_UID}`;
    await assertSucceeds(
      setDoc(doc(ownerDb, 'friendRequests', reqId), {
        id: reqId,
        fromUid: OWNER_UID,
        fromUsername: 'owner_u1',
        fromDisplayName: 'Owner One',
        fromPhotoUrl: '',
        toUid: OUTSIDER_UID,
        toUsername: 'outsider_u4',
        toDisplayName: 'Outsider Four',
        toPhotoUrl: '',
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    const acceptBatch = writeBatch(outsiderDb);
    acceptBatch.update(doc(outsiderDb, 'friendRequests', reqId), {
      status: 'accepted',
      updatedAt: serverTimestamp(),
    });
    acceptBatch.set(doc(outsiderDb, 'users', OUTSIDER_UID, 'friends', OWNER_UID), {
      uid: OWNER_UID,
      username: 'owner_u1',
      displayName: 'Owner One',
      photoUrl: '',
      addedAt: serverTimestamp(),
    });
    acceptBatch.set(doc(outsiderDb, 'users', OWNER_UID, 'friends', OUTSIDER_UID), {
      uid: OUTSIDER_UID,
      username: 'outsider_u4',
      displayName: 'Outsider Four',
      photoUrl: '',
      addedAt: serverTimestamp(),
    });
    await assertSucceeds(acceptBatch.commit());
  });
});
