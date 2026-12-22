export type LogLevel = 'DEBUG' | 'INFO' | 'WARN' | 'ERROR';

export interface LogMetadata {
  category?: string;
  operation?: string;
  status?: number;
  correlationId?: string;
  errorCode?: string;
  route?: string;
  method?: string;
  retryable?: boolean;
  [key: string]: unknown;
}

export interface SafeLogEntry {
  timestamp: string;
  level: LogLevel;
  category: string;
  message: string;
  operation?: string;
  status?: number;
  correlationId?: string;
  errorCode?: string;
  meta?: Record<string, unknown>;
}

export type LogSink = (entry: SafeLogEntry) => void;

export interface SafeLoggerOptions {
  isProd?: boolean;
  minLevel?: LogLevel;
  sink?: LogSink;
}

const LOG_LEVEL_WEIGHT: Record<LogLevel, number> = {
  DEBUG: 10,
  INFO: 20,
  WARN: 30,
  ERROR: 40,
};

const SENSITIVE_KEY_NAMES = new Set([
  'authorization',
  'proxyauthorization',
  'cookie',
  'setcookie',
  'password',
  'passwd',
  'pwd',
  'passcode',
  'secret',
  'clientsecret',
  'privatekey',
  'token',
  'idtoken',
  'accesstoken',
  'refreshtoken',
  'csrftoken',
  'session',
  'sessionid',
  'apikey',
  'credential',
  'credentials',
  'email',
  'fromemail',
  'toemail',
  'invitedemail',
  'useremail',
  'phone',
  'phonenumber',
  'mobile',
  'invitecode',
  'dataurl',
  'rawbody',
  'requestbody',
  'messagebody',
  'privatemessage',
  'providerinfo',
  'authinfo',
  'headers',
]);

const MAX_REDACT_DEPTH = 8;
const MAX_STRING_LENGTH = 500;
const MAX_ARRAY_ITEMS = 50;

function normalizeKey(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function isSensitiveKey(key: string): boolean {
  const norm = normalizeKey(key);
  if (!norm) return false;
  if (SENSITIVE_KEY_NAMES.has(norm)) return true;
  if (
    norm.endsWith('token') ||
    norm.endsWith('secret') ||
    norm.endsWith('password') ||
    norm.endsWith('passwd') ||
    norm.endsWith('apikey') ||
    norm.endsWith('cookie') ||
    norm.endsWith('email') ||
    norm.endsWith('phone') ||
    norm.endsWith('phonenumber') ||
    norm.endsWith('credential') ||
    norm.endsWith('privatekey')
  ) {
    return true;
  }
  return false;
}

export function detectProductionEnv(): boolean {
  try {
    if (typeof process !== 'undefined' && process?.env?.NODE_ENV) {
      return process.env.NODE_ENV === 'production';
    }
  } catch {
    // Browser environment without process global
  }
  try {
    const meta = import.meta as { env?: { PROD?: boolean } };
    if (typeof meta?.env?.PROD === 'boolean') {
      return meta.env.PROD;
    }
  } catch {
    // Ignore when import.meta.env is unavailable
  }
  return false;
}

export function redactString(input: string, options: { isProd?: boolean } = {}): string {
  const isProd = options.isProd ?? detectProductionEnv();
  let text = input;

  // Redact inline data URLs (potential uploaded file contents)
  text = text.replace(
    /data:[a-z0-9/+.-]+(?:;[a-z0-9=.-]+)*;base64,[A-Za-z0-9+/=\s]+/gi,
    '[REDACTED_DATA_URL]'
  );

  // Redact Bearer / Basic authorization values
  text = text.replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi, '$1 [REDACTED]');

  // Redact JWT tokens (three base64url segments starting with eyJ)
  text = text.replace(/\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*/g, '[REDACTED_JWT]');

  // Redact Google/Firebase API keys
  text = text.replace(/\bAIza[0-9A-Za-z_-]{20,}\b/g, '[REDACTED_KEY]');

  // Redact common header/key=value secret assignments
  text = text.replace(
    /\b(authorization|cookie|set-cookie|id_token|idToken|access_token|accessToken|refresh_token|refreshToken|password|passwd|secret|api_key|apiKey)\s*[:=]\s*("[^"]*"|'[^']*'|[^\s,;&}]+)/gi,
    '$1=[REDACTED]'
  );

  // Redact email addresses
  text = text.replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '[REDACTED_EMAIL]');

  // Redact invite codes (WishLoop wl_ prefix)
  text = text.replace(/\bwl_[a-z0-9]{6,}\b/gi, '[REDACTED_INVITE]');

  // Redact phone numbers (3-3-4 and 5-5 formats; avoid touching ISO timestamps like 2026-12-21T06:48:10 or UUIDs)
  text = text.replace(
    /(?<![A-Za-z0-9-])(?:\+\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)[\s.-]?|\d{2,4}[\s.-])?\d{3,5}[\s.-]\d{3,5}(?:[\s.-]\d{3,4})?(?![A-Za-z0-9-T])/g,
    (match) => {
      const digits = match.replace(/\D/g, '');
      // Require at least 10 digits (or 7+ when explicitly prefixed with + or formatted with parentheses)
      if (digits.length >= 10 || (match.startsWith('+') && digits.length >= 8)) {
        return '[REDACTED_PHONE]';
      }
      return match;
    }
  );

  // Redact absolute filesystem paths in production output
  if (isProd) {
    text = text.replace(/(?:\/(?:app|Users|home|var|tmp|etc|opt|srv|root)\/[^\s:'",)]+)/g, '[REDACTED_PATH]');
    text = text.replace(/[A-Za-z]:\\[^\s:'",)]+/g, '[REDACTED_PATH]');
  }

  if (text.length > MAX_STRING_LENGTH) {
    text = `${text.slice(0, MAX_STRING_LENGTH)}...[truncated]`;
  }
  return text;
}

export function safeSerializeError(
  error: unknown,
  options: { isProd?: boolean; depth?: number; seen?: WeakSet<object> } = {}
): Record<string, unknown> {
  const isProd = options.isProd ?? detectProductionEnv();
  const seen = options.seen ?? new WeakSet<object>();

  if (error instanceof Error) {
    if (seen.has(error)) {
      return { name: error.name || 'Error', message: '[Circular]' };
    }
    seen.add(error);
    const errWithCode = error as Error & { code?: unknown; status?: unknown; cause?: unknown };
    const serialized: Record<string, unknown> = {
      name: redactString(error.name || 'Error', { isProd }),
      message: redactString(error.message || 'Unknown error', { isProd }),
    };
    if (typeof errWithCode.code === 'string' || typeof errWithCode.code === 'number') {
      serialized.code = String(errWithCode.code).slice(0, 64);
    }
    if (typeof errWithCode.status === 'number') {
      serialized.status = errWithCode.status;
    }
    // Keep stack traces strictly out of production logs
    if (!isProd && typeof error.stack === 'string' && error.stack) {
      serialized.stack = redactString(error.stack, { isProd: false });
    }
    if (errWithCode.cause !== undefined && (options.depth ?? 0) < 2) {
      serialized.cause = redactSensitive(errWithCode.cause, {
        isProd,
        depth: (options.depth ?? 0) + 1,
        seen,
      });
    }
    return serialized;
  }

  if (typeof error === 'object' && error !== null) {
    const obj = error as Record<string, unknown>;
    const code = typeof obj.code === 'string' || typeof obj.code === 'number' ? String(obj.code).slice(0, 64) : undefined;
    const message = typeof obj.message === 'string' ? redactString(obj.message, { isProd }) : 'Non-error object thrown';
    return code ? { code, message } : { message };
  }

  return { message: redactString(String(error), { isProd }) };
}

export function redactSensitive(
  value: unknown,
  options: { isProd?: boolean; depth?: number; seen?: WeakSet<object> } = {}
): unknown {
  const isProd = options.isProd ?? detectProductionEnv();
  const depth = options.depth ?? 0;
  const seen = options.seen ?? new WeakSet<object>();

  if (value === null || value === undefined) return value;
  if (typeof value === 'boolean' || typeof value === 'number') return value;
  if (typeof value === 'string') return redactString(value, { isProd });
  if (typeof value === 'bigint') return value.toString();
  if (typeof value === 'symbol') return value.toString();
  if (typeof value === 'function') return '[Function]';

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? 'Invalid Date' : value.toISOString();
  }
  if (value instanceof Error) {
    return safeSerializeError(value, { isProd, depth, seen });
  }
  if (typeof value !== 'object') {
    return redactString(String(value), { isProd });
  }

  if (seen.has(value)) return '[Circular]';
  if (depth >= MAX_REDACT_DEPTH) return '[MaxDepth]';
  seen.add(value);

  if (Array.isArray(value)) {
    const out = value
      .slice(0, MAX_ARRAY_ITEMS)
      .map((item) => redactSensitive(item, { isProd, depth: depth + 1, seen }));
    if (value.length > MAX_ARRAY_ITEMS) {
      out.push(`[+${value.length - MAX_ARRAY_ITEMS} more items]`);
    }
    return out;
  }

  const result: Record<string, unknown> = {};
  for (const [key, entryVal] of Object.entries(value as Record<string, unknown>)) {
    if (isSensitiveKey(key)) {
      result[key] = '[REDACTED]';
      continue;
    }
    result[key] = redactSensitive(entryVal, { isProd, depth: depth + 1, seen });
  }
  return result;
}

export function createCorrelationId(): string {
  try {
    if (typeof globalThis.crypto?.randomUUID === 'function') {
      return globalThis.crypto.randomUUID();
    }
  } catch {
    // Fallback below
  }
  return `req_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function defaultSink(entry: SafeLogEntry): void {
  const payload = JSON.stringify(entry);
  if (entry.level === 'ERROR') {
    console.error(payload);
  } else if (entry.level === 'WARN') {
    console.warn(payload);
  } else if (entry.level === 'DEBUG') {
    console.debug(payload);
  } else {
    console.info(payload);
  }
}

export interface SafeLogger {
  debug: (message: string, meta?: LogMetadata) => void;
  info: (message: string, meta?: LogMetadata) => void;
  warn: (message: string, meta?: LogMetadata) => void;
  error: (message: string, meta?: LogMetadata) => void;
}

export function createSafeLogger(category: string, options: SafeLoggerOptions = {}): SafeLogger {
  const isProd = options.isProd ?? detectProductionEnv();
  const minLevel: LogLevel = options.minLevel ?? (isProd ? 'INFO' : 'DEBUG');
  const sink: LogSink = options.sink ?? defaultSink;

  const emit = (level: LogLevel, message: string, rawMeta?: LogMetadata) => {
    if (LOG_LEVEL_WEIGHT[level] < LOG_LEVEL_WEIGHT[minLevel]) return;

    const redactedMeta = rawMeta
      ? (redactSensitive(rawMeta, { isProd }) as Record<string, unknown>)
      : undefined;

    const entry: SafeLogEntry = {
      timestamp: new Date().toISOString(),
      level,
      category,
      message: redactString(message, { isProd }),
    };

    if (redactedMeta) {
      if (typeof redactedMeta.operation === 'string') {
        entry.operation = redactedMeta.operation;
        delete redactedMeta.operation;
      }
      if (typeof redactedMeta.status === 'number') {
        entry.status = redactedMeta.status;
        delete redactedMeta.status;
      }
      if (typeof redactedMeta.correlationId === 'string') {
        entry.correlationId = redactedMeta.correlationId;
        delete redactedMeta.correlationId;
      }
      if (typeof redactedMeta.errorCode === 'string') {
        entry.errorCode = redactedMeta.errorCode;
        delete redactedMeta.errorCode;
      }
      if (typeof redactedMeta.category === 'string') {
        entry.category = redactedMeta.category;
        delete redactedMeta.category;
      }
      if (Object.keys(redactedMeta).length > 0) {
        entry.meta = redactedMeta;
      }
    }

    sink(entry);
  };

  return {
    debug: (message, meta) => emit('DEBUG', message, meta),
    info: (message, meta) => emit('INFO', message, meta),
    warn: (message, meta) => emit('WARN', message, meta),
    error: (message, meta) => emit('ERROR', message, meta),
  };
}

export const logger = createSafeLogger('app');
