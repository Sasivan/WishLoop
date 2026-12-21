import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType, type User } from '../firebase';
import {
  FIELD_LIMITS,
  type ChatChannel,
  type ChatMessage,
  type ChatMessageKind,
  type DirectChat,
} from '../types/wishloop';
import { isSafeAvatarRef } from '../utils/avatar';
import { isSafeHttpUrl, slugId } from '../utils/urlSafety';

function clamp(val: string | undefined | null, max: number): string {
  return (val ?? '').trim().slice(0, max);
}

export function deterministicChatId(uid1: string, uid2: string): string {
  return uid1 < uid2 ? `${uid1}__${uid2}` : `${uid2}__${uid1}`;
}

export function normalizeChannelSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^#+/, '')
    .replace(/[^a-z0-9\s-_]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
}

export function subscribeSpaceChannels(
  spaceId: string,
  onData: (channels: ChatChannel[]) => void
): Unsubscribe {
  const path = `spaces/${spaceId}/channels`;
  const q = query(collection(db, 'spaces', spaceId, 'channels'), orderBy('createdAt', 'asc'), limit(40));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => d.data() as ChatChannel));
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export async function ensureDefaultChannel(
  spaceId: string,
  user: User,
  name = 'general',
  description = 'Space-wide discussion, links, and quick updates.'
): Promise<string> {
  const channelId = 'general';
  const ref = doc(db, 'spaces', spaceId, 'channels', channelId);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) return channelId;
    await setDoc(ref, {
      id: channelId,
      spaceId,
      name: clamp(name, FIELD_LIMITS.channelName),
      description: clamp(description, FIELD_LIMITS.channelDescription),
      isDefault: true,
      createdBy: user.uid,
      lastMessageText: '',
      lastMessageAuthor: '',
      lastMessageAt: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return channelId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `spaces/${spaceId}/channels/${channelId}`);
  }
}

export async function createSpaceChannel(
  spaceId: string,
  user: User,
  input: { name: string; description?: string }
): Promise<ChatChannel> {
  const cleanName = normalizeChannelSlug(input.name) || 'topic';
  const channelId = slugId('ch');
  const payload = {
    id: channelId,
    spaceId,
    name: clamp(cleanName, FIELD_LIMITS.channelName),
    description: clamp(input.description, FIELD_LIMITS.channelDescription),
    isDefault: false,
    createdBy: user.uid,
    lastMessageText: '',
    lastMessageAuthor: '',
    lastMessageAt: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'spaces', spaceId, 'channels', channelId), payload);
    return { ...payload, lastMessageAt: null, createdAt: null, updatedAt: null };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `spaces/${spaceId}/channels/${channelId}`);
  }
}

export function subscribeChannelMessages(
  spaceId: string,
  channelId: string,
  onData: (messages: ChatMessage[]) => void
): Unsubscribe {
  const path = `spaces/${spaceId}/channels/${channelId}/messages`;
  const q = query(
    collection(db, 'spaces', spaceId, 'channels', channelId, 'messages'),
    orderBy('createdAt', 'asc'),
    limit(150)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => d.data() as ChatMessage));
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export interface SendChatPayload {
  body: string;
  messageKind?: ChatMessageKind;
  codeLanguage?: string;
  attachmentTitle?: string;
  attachmentUrl?: string;
  attachmentRefId?: string;
  attachmentRefKind?: '' | 'node' | 'collection';
  replyTo?: ChatMessage | null;
}

export async function sendChannelMessage(
  spaceId: string,
  channelId: string,
  user: User,
  input: SendChatPayload
): Promise<void> {
  const messageId = slugId('cmsg');
  const authorName = clamp(
    user.displayName || user.email?.split('@')[0] || 'Member',
    FIELD_LIMITS.displayName
  );
  const authorPhoto = isSafeHttpUrl(user.photoURL)
    ? clamp(user.photoURL, FIELD_LIMITS.photoUrl)
    : '';
  const body = clamp(input.body, FIELD_LIMITS.messageBody);
  if (!body) return;
  const kind: ChatMessageKind = input.messageKind || 'text';
  const safeAttachUrl = isSafeHttpUrl(input.attachmentUrl)
    ? clamp(input.attachmentUrl, FIELD_LIMITS.url)
    : '';
  const previewText = clamp(
    kind === 'code'
      ? `Code (${input.codeLanguage || 'txt'}): ${body.split('\n')[0]}`
      : kind === 'item'
      ? input.attachmentTitle || body
      : body,
    200
  );

  const batch = writeBatch(db);
  batch.set(doc(db, 'spaces', spaceId, 'channels', channelId, 'messages', messageId), {
    id: messageId,
    spaceId,
    channelId,
    authorId: user.uid,
    authorName,
    authorPhoto,
    body,
    messageKind: kind,
    codeLanguage: clamp(input.codeLanguage, FIELD_LIMITS.codeLanguage),
    attachmentTitle: clamp(input.attachmentTitle, FIELD_LIMITS.attachmentTitle),
    attachmentUrl: safeAttachUrl,
    attachmentRefId: clamp(input.attachmentRefId, FIELD_LIMITS.id),
    attachmentRefKind: input.attachmentRefKind || '',
    replyToId: clamp(input.replyTo?.id, FIELD_LIMITS.id),
    replyToAuthor: clamp(input.replyTo?.authorName, FIELD_LIMITS.displayName),
    replyToExcerpt: clamp(input.replyTo?.body, FIELD_LIMITS.replyExcerpt),
    reactions: {},
    pinned: false,
    edited: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'spaces', spaceId, 'channels', channelId), {
    lastMessageText: previewText,
    lastMessageAuthor: authorName,
    lastMessageAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.CREATE,
      `spaces/${spaceId}/channels/${channelId}/messages/${messageId}`
    );
  }
}

export async function editChannelMessage(
  spaceId: string,
  channelId: string,
  messageId: string,
  body: string,
  codeLanguage?: string
): Promise<void> {
  const cleanBody = clamp(body, FIELD_LIMITS.messageBody);
  if (!cleanBody) return;
  try {
    await updateDoc(doc(db, 'spaces', spaceId, 'channels', channelId, 'messages', messageId), {
      body: cleanBody,
      codeLanguage: clamp(codeLanguage, FIELD_LIMITS.codeLanguage),
      edited: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `spaces/${spaceId}/channels/${channelId}/messages/${messageId}`
    );
  }
}

export async function deleteChannelMessage(
  spaceId: string,
  channelId: string,
  messageId: string
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'spaces', spaceId, 'channels', channelId, 'messages', messageId));
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.DELETE,
      `spaces/${spaceId}/channels/${channelId}/messages/${messageId}`
    );
  }
}

function buildNextReactions(
  existing: Record<string, string[]> | undefined,
  emoji: string,
  uid: string
): Record<string, string[]> {
  const next: Record<string, string[]> = { ...(existing || {}) };
  const current = Array.isArray(next[emoji]) ? [...next[emoji]] : [];
  if (current.includes(uid)) {
    const filtered = current.filter((id) => id !== uid);
    if (filtered.length === 0) {
      delete next[emoji];
    } else {
      next[emoji] = filtered;
    }
  } else {
    if (!next[emoji] && Object.keys(next).length >= 20) return next;
    next[emoji] = [...current, uid].slice(0, 50);
  }
  return next;
}

export async function toggleChannelReaction(
  spaceId: string,
  channelId: string,
  msg: ChatMessage,
  emoji: string,
  uid: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'spaces', spaceId, 'channels', channelId, 'messages', msg.id), {
      reactions: buildNextReactions(msg.reactions, emoji, uid),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `spaces/${spaceId}/channels/${channelId}/messages/${msg.id}`
    );
  }
}

export async function toggleChannelPin(
  spaceId: string,
  channelId: string,
  msg: ChatMessage
): Promise<void> {
  try {
    await updateDoc(doc(db, 'spaces', spaceId, 'channels', channelId, 'messages', msg.id), {
      pinned: !msg.pinned,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `spaces/${spaceId}/channels/${channelId}/messages/${msg.id}`
    );
  }
}

// --- Direct 1-on-1 Chats ---

export function subscribeDirectChats(
  uid: string,
  onData: (chats: DirectChat[]) => void
): Unsubscribe {
  const mapA = new Map<string, DirectChat>();
  const mapB = new Map<string, DirectChat>();

  const emit = () => {
    const merged = new Map<string, DirectChat>();
    mapA.forEach((v, k) => merged.set(k, v));
    mapB.forEach((v, k) => merged.set(k, v));
    const list = Array.from(merged.values()).sort((a, b) => {
      const am = a.lastMessageAt?.toMillis?.() ?? a.updatedAt?.toMillis?.() ?? 0;
      const bm = b.lastMessageAt?.toMillis?.() ?? b.updatedAt?.toMillis?.() ?? 0;
      return bm - am;
    });
    onData(list);
  };

  const unsubA = onSnapshot(
    query(collection(db, 'directChats'), where('uidA', '==', uid), limit(40)),
    (snap) => {
      mapA.clear();
      snap.docs.forEach((d) => mapA.set(d.id, d.data() as DirectChat));
      emit();
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'directChats')
  );

  const unsubB = onSnapshot(
    query(collection(db, 'directChats'), where('uidB', '==', uid), limit(40)),
    (snap) => {
      mapB.clear();
      snap.docs.forEach((d) => mapB.set(d.id, d.data() as DirectChat));
      emit();
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'directChats')
  );

  return () => {
    unsubA();
    unsubB();
  };
}

export async function getOrCreateDirectChat(
  me: User,
  peer: { uid: string; displayName: string; photoUrl?: string }
): Promise<DirectChat> {
  const chatId = deterministicChatId(me.uid, peer.uid);
  const ref = doc(db, 'directChats', chatId);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      return existing.data() as DirectChat;
    }

    const meFirst = me.uid < peer.uid;
    const myName = clamp(
      me.displayName || me.email?.split('@')[0] || 'Member',
      FIELD_LIMITS.displayName
    );
    const myPhoto = isSafeAvatarRef(me.photoURL) ? clamp(me.photoURL, FIELD_LIMITS.photoUrl) : '';
    const peerName = clamp(peer.displayName || 'Member', FIELD_LIMITS.displayName);
    const peerPhoto = isSafeAvatarRef(peer.photoUrl) ? clamp(peer.photoUrl, FIELD_LIMITS.photoUrl) : '';

    const payload = {
      id: chatId,
      uidA: meFirst ? me.uid : peer.uid,
      uidB: meFirst ? peer.uid : me.uid,
      nameA: meFirst ? myName : peerName,
      nameB: meFirst ? peerName : myName,
      photoA: meFirst ? myPhoto : peerPhoto,
      photoB: meFirst ? peerPhoto : myPhoto,
      lastMessageText: '',
      lastMessageAuthor: '',
      lastMessageAt: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, payload);
    return { ...payload, lastMessageAt: null, createdAt: null, updatedAt: null };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `directChats/${chatId}`);
  }
}

export function subscribeDirectMessages(
  chatId: string,
  onData: (messages: ChatMessage[]) => void
): Unsubscribe {
  const path = `directChats/${chatId}/messages`;
  const q = query(
    collection(db, 'directChats', chatId, 'messages'),
    orderBy('createdAt', 'asc'),
    limit(150)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => d.data() as ChatMessage));
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export async function sendDirectMessage(
  chatId: string,
  user: User,
  input: SendChatPayload
): Promise<void> {
  const messageId = slugId('dmsg');
  const authorName = clamp(
    user.displayName || user.email?.split('@')[0] || 'Member',
    FIELD_LIMITS.displayName
  );
  const authorPhoto = isSafeHttpUrl(user.photoURL)
    ? clamp(user.photoURL, FIELD_LIMITS.photoUrl)
    : '';
  const body = clamp(input.body, FIELD_LIMITS.messageBody);
  if (!body) return;
  const kind: ChatMessageKind = input.messageKind || 'text';
  const safeAttachUrl = isSafeHttpUrl(input.attachmentUrl)
    ? clamp(input.attachmentUrl, FIELD_LIMITS.url)
    : '';
  const previewText = clamp(
    kind === 'code'
      ? `Code (${input.codeLanguage || 'txt'}): ${body.split('\n')[0]}`
      : kind === 'item'
      ? input.attachmentTitle || body
      : body,
    200
  );

  const batch = writeBatch(db);
  batch.set(doc(db, 'directChats', chatId, 'messages', messageId), {
    id: messageId,
    chatId,
    authorId: user.uid,
    authorName,
    authorPhoto,
    body,
    messageKind: kind,
    codeLanguage: clamp(input.codeLanguage, FIELD_LIMITS.codeLanguage),
    attachmentTitle: clamp(input.attachmentTitle, FIELD_LIMITS.attachmentTitle),
    attachmentUrl: safeAttachUrl,
    attachmentRefId: clamp(input.attachmentRefId, FIELD_LIMITS.id),
    attachmentRefKind: input.attachmentRefKind || '',
    replyToId: clamp(input.replyTo?.id, FIELD_LIMITS.id),
    replyToAuthor: clamp(input.replyTo?.authorName, FIELD_LIMITS.displayName),
    replyToExcerpt: clamp(input.replyTo?.body, FIELD_LIMITS.replyExcerpt),
    reactions: {},
    pinned: false,
    edited: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'directChats', chatId), {
    lastMessageText: previewText,
    lastMessageAuthor: authorName,
    lastMessageAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `directChats/${chatId}/messages/${messageId}`);
  }
}

export async function editDirectMessage(
  chatId: string,
  messageId: string,
  body: string,
  codeLanguage?: string
): Promise<void> {
  const cleanBody = clamp(body, FIELD_LIMITS.messageBody);
  if (!cleanBody) return;
  try {
    await updateDoc(doc(db, 'directChats', chatId, 'messages', messageId), {
      body: cleanBody,
      codeLanguage: clamp(codeLanguage, FIELD_LIMITS.codeLanguage),
      edited: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `directChats/${chatId}/messages/${messageId}`);
  }
}

export async function deleteDirectMessage(chatId: string, messageId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'directChats', chatId, 'messages', messageId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `directChats/${chatId}/messages/${messageId}`);
  }
}

export async function toggleDirectReaction(
  chatId: string,
  msg: ChatMessage,
  emoji: string,
  uid: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'directChats', chatId, 'messages', msg.id), {
      reactions: buildNextReactions(msg.reactions, emoji, uid),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `directChats/${chatId}/messages/${msg.id}`);
  }
}

export async function toggleDirectPin(chatId: string, msg: ChatMessage): Promise<void> {
  try {
    await updateDoc(doc(db, 'directChats', chatId, 'messages', msg.id), {
      pinned: !msg.pinned,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `directChats/${chatId}/messages/${msg.id}`);
  }
}
