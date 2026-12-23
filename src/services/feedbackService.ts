import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType, type User } from '../firebase';
import type {
  FeedbackCategory,
  FeedbackItem,
  FeedbackSource,
  FeedbackStatus,
} from '../types/wishloop';
import { isFeedbackAdmin } from '../utils/feedbackAdmin';
import { isSafeHttpUrl } from '../utils/urlSafety';
import { parseDiceBearAvatar } from '../utils/avatar';

function clamp(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

function makeFeedbackId(): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  return `fb_${Date.now().toString(36)}_${rand}`;
}

function safeAuthorPhoto(raw: string | null | undefined): string {
  if (!raw) return '';
  if (parseDiceBearAvatar(raw)) return clamp(raw, 500);
  return isSafeHttpUrl(raw) ? clamp(raw, 500) : '';
}

function toMs(ts: FeedbackItem['createdAt']): number {
  if (!ts) return 0;
  try {
    return typeof ts.toMillis === 'function' ? ts.toMillis() : 0;
  } catch {
    return 0;
  }
}

export async function submitFeedback(
  user: User,
  input: {
    category: FeedbackCategory;
    subject: string;
    message: string;
    source: FeedbackSource;
    authorNameOverride?: string;
    authorPhotoOverride?: string;
  }
): Promise<string> {
  const id = makeFeedbackId();
  const cleanSubject = clamp(input.subject, 120);
  const cleanMessage = clamp(input.message, 2000);
  if (!cleanSubject) throw new Error('Please enter a short subject.');
  if (!cleanMessage) throw new Error('Please describe your feedback.');

  const rawEmail = (user.email || '').trim().slice(0, 254);
  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail) ? rawEmail : '';
  const authorName =
    clamp(
      input.authorNameOverride || user.displayName || validEmail.split('@')[0] || 'Member',
      100
    ) || 'Member';

  try {
    await setDoc(doc(db, 'feedback', id), {
      id,
      authorId: user.uid,
      authorName,
      authorEmail: validEmail,
      authorPhoto: safeAuthorPhoto(input.authorPhotoOverride ?? user.photoURL),
      category: input.category,
      subject: cleanSubject,
      message: cleanMessage,
      source: input.source,
      status: 'open',
      adminNote: '',
      reviewedBy: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `feedback/${id}`);
  }
}

export function subscribeMyFeedback(
  uid: string,
  onData: (items: FeedbackItem[]) => void
): Unsubscribe {
  const q = query(
    collection(db, 'feedback'),
    where('authorId', '==', uid),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => d.data() as FeedbackItem)
        .sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt));
      onData(items);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, 'feedback');
    }
  );
}

export function subscribeAllFeedbackForAdmin(
  user: User,
  onData: (items: FeedbackItem[]) => void
): Unsubscribe {
  if (!isFeedbackAdmin(user)) {
    onData([]);
    return () => {};
  }
  const q = query(collection(db, 'feedback'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => d.data() as FeedbackItem)
        .sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt));
      onData(items);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, 'feedback');
    }
  );
}

export async function updateFeedbackAdminAction(
  feedbackId: string,
  adminUser: User,
  payload: {
    status: FeedbackStatus;
    adminNote: string;
  }
): Promise<void> {
  if (!isFeedbackAdmin(adminUser)) {
    throw new Error('Only the feedback admin can perform this action.');
  }
  try {
    await updateDoc(doc(db, 'feedback', feedbackId), {
      status: payload.status,
      adminNote: clamp(payload.adminNote, 1000),
      reviewedBy: clamp(adminUser.uid, 128),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `feedback/${feedbackId}`);
  }
}

export async function deleteFeedbackItem(
  feedbackId: string,
  adminUser: User
): Promise<void> {
  if (!isFeedbackAdmin(adminUser)) {
    throw new Error('Only the feedback admin can delete feedback.');
  }
  try {
    await deleteDoc(doc(db, 'feedback', feedbackId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `feedback/${feedbackId}`);
  }
}
