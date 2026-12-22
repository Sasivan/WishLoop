import { createSafeLogger, redactString, safeSerializeError } from './safeLogger.ts';

export type SafeErrorCategory =
  | 'firestore'
  | 'auth'
  | 'api'
  | 'upload'
  | 'network'
  | 'runtime';

export type FirestoreErrorKind =
  | 'permission-denied'
  | 'unauthenticated'
  | 'not-found'
  | 'already-exists'
  | 'failed-precondition'
  | 'resource-exhausted'
  | 'unavailable'
  | 'network'
  | 'invalid-argument'
  | 'cancelled'
  | 'unknown';

export interface SafeAppErrorOptions {
  category: SafeErrorCategory;
  code: string;
  userMessage: string;
  operationType?: string;
  correlationId?: string;
  retryable?: boolean;
}

export class SafeAppError extends Error {
  public readonly category: SafeErrorCategory;
  public readonly code: string;
  public readonly userMessage: string;
  public readonly operationType?: string;
  public readonly correlationId?: string;
  public readonly retryable: boolean;

  constructor(options: SafeAppErrorOptions) {
    super(options.userMessage);
    this.name = 'SafeAppError';
    this.category = options.category;
    this.code = options.code;
    this.userMessage = options.userMessage;
    this.operationType = options.operationType;
    this.correlationId = options.correlationId;
    this.retryable = Boolean(options.retryable);
  }
}

export function classifyFirestoreError(error: unknown): FirestoreErrorKind {
  const errObj = error as { code?: unknown; message?: unknown } | null;
  const code = typeof errObj?.code === 'string' ? errObj.code.toLowerCase() : '';
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error ?? '').toLowerCase();

  if (code === 'permission-denied' || msg.includes('missing or insufficient permissions') || msg.includes('permission_denied')) {
    return 'permission-denied';
  }
  if (code === 'unauthenticated' || msg.includes('unauthenticated')) {
    return 'unauthenticated';
  }
  if (code === 'not-found' || msg.includes('not-found') || msg.includes('no document to update')) {
    return 'not-found';
  }
  if (code === 'already-exists' || msg.includes('already exists')) {
    return 'already-exists';
  }
  if (code === 'resource-exhausted' || msg.includes('quota exceeded')) {
    return 'resource-exhausted';
  }
  if (
    code === 'unavailable' ||
    code === 'deadline-exceeded' ||
    msg.includes('client is offline') ||
    msg.includes('service unavailable') ||
    msg.includes('deadline exceeded')
  ) {
    return 'unavailable';
  }
  if (
    msg.includes('network error') ||
    msg.includes('failed to fetch') ||
    msg.includes('network request failed') ||
    msg.includes('err_network')
  ) {
    return 'network';
  }
  if (code === 'failed-precondition' || msg.includes('failed-precondition') || msg.includes('requires an index')) {
    return 'failed-precondition';
  }
  if (code === 'invalid-argument' || msg.includes('invalid argument') || msg.includes('unsupported field value')) {
    return 'invalid-argument';
  }
  if (code === 'cancelled' || code === 'aborted' || msg.includes('aborted')) {
    return 'cancelled';
  }
  return 'unknown';
}

export function getSafeFirestoreUserMessage(kind: FirestoreErrorKind): string {
  switch (kind) {
    case 'permission-denied':
      // Generic message avoids confirming whether a private document exists
      return 'You do not have permission to perform this action.';
    case 'unauthenticated':
      return 'Please sign in to continue.';
    case 'not-found':
      return 'The requested item could not be found.';
    case 'already-exists':
      return 'This item already exists.';
    case 'resource-exhausted':
      return 'Service quota reached. Please try again later.';
    case 'unavailable':
      return 'The database is temporarily unavailable. Please try again shortly.';
    case 'network':
      return 'Network connection error. Check your connection and try again.';
    case 'failed-precondition':
      return 'This action cannot be completed right now. Please refresh and try again.';
    case 'invalid-argument':
      return 'Some submitted information is invalid. Please review and try again.';
    case 'cancelled':
      return 'The operation was cancelled. Please try again.';
    default:
      return 'Unable to complete this request right now. Please try again.';
  }
}

export function isRetryableFirestoreError(kind: FirestoreErrorKind): boolean {
  return kind === 'unavailable' || kind === 'network' || kind === 'cancelled';
}

/**
 * Strips document IDs from sensitive Firestore paths for safe diagnostic logging.
 * Example: "spaces/sp_123/nodes/n_456/messages/m_789" -> "spaces/:id/nodes/:id/messages/:id"
 */
export function sanitizeFirestorePath(path: string | null): string {
  if (!path) return 'unknown';
  const segments = path.split('/').filter(Boolean);
  return segments
    .map((seg, idx) => (idx % 2 === 1 ? ':id' : seg))
    .join('/');
}

export function getSafeAuthUserMessage(error: unknown): string {
  const errObj = error as { code?: unknown } | null;
  const code = typeof errObj?.code === 'string' ? errObj.code.toLowerCase() : '';
  const raw = error instanceof Error ? error.message.toLowerCase() : String(error ?? '').toLowerCase();

  const matches = (token: string) => code === token || raw.includes(token);

  if (matches('auth/email-already-in-use')) return 'An account with this email already exists.';
  if (matches('auth/invalid-credential') || matches('auth/wrong-password')) {
    return 'Incorrect email or password.';
  }
  if (matches('auth/user-not-found')) return 'No account found with that email.';
  if (matches('auth/weak-password')) return 'Password must be at least 6 characters.';
  if (matches('auth/invalid-email')) return 'Enter a valid email address.';
  if (matches('auth/operation-not-allowed')) {
    return 'This sign-in method is currently unavailable. Please try Google sign-in.';
  }
  if (matches('auth/popup-closed-by-user')) return 'Sign-in popup was closed.';
  if (matches('auth/popup-blocked')) return 'Sign-in popup was blocked by the browser.';
  if (matches('auth/too-many-requests')) {
    return 'Too many attempts. Please wait a moment and try again.';
  }
  if (matches('auth/network-request-failed')) {
    return 'Network connection error. Please check your connection and try again.';
  }
  if (matches('auth/user-disabled')) return 'This account has been disabled.';
  if (matches('auth/requires-recent-login')) {
    return 'Please sign in again to complete this action.';
  }
  return 'Authentication failed. Please try again.';
}

const INTERNAL_LEAK_RE =
  /(firebaseerror|firestore|missing or insufficient permissions|permission_denied|unauthenticated|deadline_exceeded|econnrefused|enotfound|eai_again|\n\s+at\s+|\{.*"authInfo"|\/(?:app|home|Users|var|tmp|srv)\/|[A-Za-z]:\\|eyJ[A-Za-z0-9_-]{8,}\.)/i;

export function toUserFacingError(
  error: unknown,
  fallback = 'Something went wrong. Please try again.'
): string {
  if (error instanceof SafeAppError) {
    return error.userMessage;
  }
  if (!(error instanceof Error)) {
    return fallback;
  }
  const msg = error.message?.trim() || '';
  if (!msg) return fallback;

  // Never surface serialized JSON blobs, stack traces, internal paths, or raw Firebase internals
  if (msg.startsWith('{') || msg.startsWith('[') || INTERNAL_LEAK_RE.test(msg)) {
    return fallback;
  }

  // Handle browser network errors safely
  if (/failed to fetch|networkerror|load failed/i.test(msg)) {
    return 'Network connection error. Please check your connection and try again.';
  }

  const cleaned = redactString(msg, { isProd: true }).trim();
  if (!cleaned || cleaned.includes('[REDACTED_PATH]')) {
    return fallback;
  }
  return cleaned.length > 220 ? `${cleaned.slice(0, 217)}...` : cleaned;
}

const runtimeLogger = createSafeLogger('client-runtime');
let globalHandlersInstalled = false;

export function installGlobalErrorHandlers(): void {
  if (globalHandlersInstalled || typeof window === 'undefined') return;
  globalHandlersInstalled = true;

  window.addEventListener('unhandledrejection', (event: PromiseRejectionEvent) => {
    const reason = event.reason;
    const isSafe = reason instanceof SafeAppError;
    runtimeLogger.error('Unhandled promise rejection', {
      operation: 'window.unhandledrejection',
      errorCode: isSafe ? reason.code : 'unhandled_rejection',
      error: safeSerializeError(reason),
    });
  });

  window.addEventListener('error', (event: ErrorEvent) => {
    runtimeLogger.error('Uncaught client error', {
      operation: 'window.error',
      errorCode: 'uncaught_error',
      error: safeSerializeError(event.error ?? event.message),
    });
  });
}

export function resetGlobalErrorHandlersForTest(): void {
  globalHandlersInstalled = false;
}
