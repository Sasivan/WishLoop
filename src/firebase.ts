import { initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { getFirestore, doc, getDocFromServer } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { createSafeLogger, safeSerializeError } from './utils/safeLogger.ts';
import {
  classifyFirestoreError,
  getSafeFirestoreUserMessage,
  isRetryableFirestoreError,
  SafeAppError,
  sanitizeFirestorePath,
} from './utils/safeErrors.ts';

const firebaseLogger = createSafeLogger('firebase');

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      firebaseLogger.warn('Firestore client appears offline during connection check', {
        operation: 'firestore.testConnection',
        errorCode: 'unavailable',
      });
    }
  }
}

if (typeof window !== 'undefined') {
  void testConnection();
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const kind = classifyFirestoreError(error);
  const safePath = sanitizeFirestorePath(path);
  const retryable = isRetryableFirestoreError(kind);
  const userMessage = getSafeFirestoreUserMessage(kind);

  // Never log email, providerInfo, auth tokens, raw document data, or unredacted IDs.
  firebaseLogger.error('Firestore operation failed', {
    operation: `firestore.${operationType}`,
    errorCode: kind,
    retryable,
    resourcePath: safePath,
    authenticated: Boolean(auth.currentUser),
    error: safeSerializeError(error),
  });

  throw new SafeAppError({
    category: 'firestore',
    code: kind,
    userMessage,
    operationType,
    retryable,
  });
}

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signUpWithEmail(
  email: string,
  password: string,
  displayName?: string
): Promise<User> {
  const result = await createUserWithEmailAndPassword(auth, email.trim(), password);
  if (displayName?.trim()) {
    await updateProfile(result.user, { displayName: displayName.trim() });
  }
  return result.user;
}

export async function signInWithEmail(email: string, password: string): Promise<User> {
  const result = await signInWithEmailAndPassword(auth, email.trim(), password);
  return result.user;
}

export async function sendPasswordReset(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim());
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export { onAuthStateChanged, type User };
