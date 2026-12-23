import 'dotenv/config';
import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type Auth as FirebaseAdminAuth } from 'firebase-admin/auth';
import {
  FETCH_PROFILES,
  extractLinkMetadata,
  getHeaderString,
  pinnedHttpGet,
  remainingBudgetMs,
  resolveValidatedTarget,
  toSafeUrlValidationMessage,
} from './metadataExtractor.ts';
import { createSafeLogger, safeSerializeError } from './src/utils/safeLogger.ts';
import {
  correlationIdMiddleware,
  createApiNotFoundHandler,
  createFinalErrorHandler,
  getCorrelationId,
  sendApiError,
} from './src/utils/apiErrorMiddleware.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const serverLogger = createSafeLogger('server', { isProd: IS_PROD });

const UPLOADS_DIR = path.resolve(__dirname, 'uploads');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

function loadFirebaseProjectId(): string {
  const envProjectId = (process.env.FIREBASE_PROJECT_ID || '').trim();
  if (envProjectId && envProjectId !== 'remixed-project-id') {
    return envProjectId;
  }
  try {
    const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf8')) as { projectId?: unknown };
    const cfgProjectId = typeof raw.projectId === 'string' ? raw.projectId.trim() : '';
    if (cfgProjectId && cfgProjectId !== 'remixed-project-id') {
      return cfgProjectId;
    }
  } catch {
    // Missing or unreadable config leaves auth unconfigured (uploads fail closed with 401/503)
  }
  return '';
}

const FIREBASE_PROJECT_ID = loadFirebaseProjectId();
let firebaseAdminAuth: FirebaseAdminAuth | null = null;
if (FIREBASE_PROJECT_ID) {
  const adminApp = getApps().length ? getApp() : initializeApp({ projectId: FIREBASE_PROJECT_ID });
  firebaseAdminAuth = getAuth(adminApp);
}

async function requireFirebaseAuth(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
): Promise<void> {
  const correlationId = getCorrelationId(res);
  res.setHeader('Cache-Control', 'no-store');
  if (!firebaseAdminAuth) {
    serverLogger.error('Auth middleware rejected request because Firebase Admin auth is unconfigured', {
      operation: 'auth.verify',
      status: 503,
      errorCode: 'auth_unconfigured',
      correlationId,
      route: req.path,
    });
    sendApiError(res, 503, 'Authentication service is not configured.', 'auth_unconfigured');
    return;
  }
  const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization.trim() : '';
  const match = authHeader.match(/^Bearer\s+([^\s]+)$/i);
  const idToken = match ? match[1] : '';
  if (!idToken || idToken.length > 4096) {
    serverLogger.warn('Rejected request missing valid Bearer token', {
      operation: 'auth.verify',
      status: 401,
      errorCode: 'auth_required',
      correlationId,
      route: req.path,
    });
    sendApiError(res, 401, 'Authentication required.', 'auth_required');
    return;
  }
  try {
    // verifyIdToken without checkRevoked requires no IAM role and validates signature, exp, aud, and iss.
    const decoded = await firebaseAdminAuth.verifyIdToken(idToken);
    if (!decoded || typeof decoded.uid !== 'string' || !decoded.uid) {
      serverLogger.warn('Rejected authentication token without valid subject', {
        operation: 'auth.verify',
        status: 401,
        errorCode: 'invalid_token',
        correlationId,
        route: req.path,
      });
      sendApiError(res, 401, 'Invalid authentication token.', 'invalid_token');
      return;
    }
    res.locals.authUid = decoded.uid;
    next();
  } catch {
    serverLogger.warn('Rejected invalid or expired authentication token', {
      operation: 'auth.verify',
      status: 401,
      errorCode: 'invalid_or_expired_token',
      correlationId,
      route: req.path,
    });
    sendApiError(res, 401, 'Invalid or expired authentication token.', 'invalid_or_expired_token');
  }
}

// Stage 1 backend protection constants
const MAX_UPLOAD_FILE_BYTES = 10 * 1024 * 1024;
const MAX_UPLOADS_TOTAL_BYTES = Math.max(
  MAX_UPLOAD_FILE_BYTES,
  Number(process.env.UPLOAD_MAX_TOTAL_BYTES) || 250 * 1024 * 1024
);
const MAX_UPLOADS_FILE_COUNT = Math.max(1, Number(process.env.UPLOAD_MAX_FILES) || 500);
const UPLOAD_TTL_MS = Math.max(60_000, Number(process.env.UPLOAD_MAX_AGE_MS) || 7 * 24 * 60 * 60 * 1000);
const TEMP_UPLOAD_STALE_MS = 5 * 60 * 1000;
const UPLOAD_SWEEP_INTERVAL_MS = 30 * 60 * 1000;
const MAX_RATE_LIMIT_KEYS = 10_000;

const activeMediaReads = new Map<string, number>();

function getClientIp(req: express.Request): string {
  const ip = typeof req.ip === 'string' && req.ip.trim() ? req.ip.trim() : '';
  return ip || req.socket.remoteAddress || 'unknown';
}

function createRateLimiter(options: {
  windowMs: number;
  max: number;
  message: string;
}): express.RequestHandler {
  const hits = new Map<string, { count: number; resetAt: number }>();

  const sweepTimer = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits) {
      if (now >= entry.resetAt) hits.delete(key);
    }
  }, Math.max(30_000, options.windowMs));
  sweepTimer.unref();

  return (req, res, next) => {
    const now = Date.now();
    const key = getClientIp(req);
    let entry = hits.get(key);

    if (!entry || now >= entry.resetAt) {
      if (hits.size >= MAX_RATE_LIMIT_KEYS && !hits.has(key)) {
        const oldestKey = hits.keys().next().value;
        if (oldestKey !== undefined) hits.delete(oldestKey);
      }
      entry = { count: 0, resetAt: now + options.windowMs };
      hits.set(key, entry);
    }

    entry.count += 1;
    const remaining = Math.max(0, options.max - entry.count);
    const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));

    res.setHeader('RateLimit-Limit', String(options.max));
    res.setHeader('RateLimit-Remaining', String(remaining));
    res.setHeader('RateLimit-Reset', String(retryAfterSec));

    if (entry.count > options.max) {
      res.setHeader('Retry-After', String(retryAfterSec));
      serverLogger.warn('Rate limit exceeded', {
        operation: 'http.rateLimit',
        status: 429,
        errorCode: 'rate_limited',
        correlationId: getCorrelationId(res),
        route: req.path,
      });
      sendApiError(res, 429, options.message, 'rate_limited');
      return;
    }

    next();
  };
}

function getUploadsUsage(): { totalBytes: number; fileCount: number } {
  let totalBytes = 0;
  let fileCount = 0;
  try {
    const entries = fs.readdirSync(UPLOADS_DIR, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      if (!SAFE_MEDIA_FILENAME_RE.test(entry.name)) continue;
      const fullPath = path.resolve(UPLOADS_DIR, entry.name);
      if (!fullPath.startsWith(UPLOADS_DIR + path.sep)) continue;
      try {
        const st = fs.statSync(fullPath);
        totalBytes += st.size;
        fileCount += 1;
      } catch {
        // File removed concurrently
      }
    }
  } catch {
    // Directory inaccessible — caller handles write errors safely
  }
  return { totalBytes, fileCount };
}

function cleanupUploads(options: { forceExpiredOnly?: boolean } = {}): number {
  const now = Date.now();
  let removed = 0;
  try {
    const entries = fs.readdirSync(UPLOADS_DIR, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const name = entry.name;
      const fullPath = path.resolve(UPLOADS_DIR, name);
      if (!fullPath.startsWith(UPLOADS_DIR + path.sep)) continue;

      // Never delete a file currently being streamed to a client
      if ((activeMediaReads.get(name) || 0) > 0) continue;

      let st: fs.Stats;
      try {
        st = fs.statSync(fullPath);
      } catch {
        continue;
      }

      const ageMs = now - st.mtimeMs;
      const isAbandonedTemp = name.endsWith('.tmp') && name.startsWith('med_');
      if (isAbandonedTemp && ageMs >= TEMP_UPLOAD_STALE_MS) {
        try {
          fs.unlinkSync(fullPath);
          removed += 1;
        } catch {
          // Ignore concurrent unlink
        }
        continue;
      }

      if (SAFE_MEDIA_FILENAME_RE.test(name) && ageMs >= UPLOAD_TTL_MS) {
        try {
          fs.unlinkSync(fullPath);
          removed += 1;
        } catch {
          // Ignore concurrent unlink
        }
      } else if (!options.forceExpiredOnly && !isAbandonedTemp && !SAFE_MEDIA_FILENAME_RE.test(name)) {
        // Leave unknown files untouched rather than deleting unexpectedly
      }
    }
  } catch {
    // Ignore sweep errors
  }
  return removed;
}

const ALLOWED_MEDIA_EXT_MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  avif: 'image/avif',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  m4a: 'audio/mp4',
  pdf: 'application/pdf',
  txt: 'text/plain; charset=utf-8',
};

const SAFE_MEDIA_FILENAME_RE = /^med_[a-f0-9]{24}\.(png|jpg|webp|gif|avif|mp4|webm|mp3|wav|ogg|m4a|pdf|txt)$/;

type DetectedMediaKind = 'image' | 'video' | 'audio' | 'file';

function isSafePlainTextBuffer(buf: Buffer): boolean {
  if (buf.length === 0) return false;
  // Reject binary/null bytes
  for (let i = 0; i < Math.min(buf.length, 4096); i++) {
    if (buf[i] === 0x00) return false;
  }
  const head = buf.toString('utf8', 0, Math.min(buf.length, 1024)).trimStart().toLowerCase();
  // Reject HTML/SVG/XML/script disguised as plain text
  if (
    head.startsWith('<!doctype html') ||
    head.startsWith('<html') ||
    head.startsWith('<svg') ||
    head.startsWith('<?xml') ||
    head.startsWith('<script')
  ) {
    return false;
  }
  return true;
}

function detectMediaMagicBytes(
  buf: Buffer,
  declaredMime?: string
): { ext: string; mimeType: string; mediaKind: DetectedMediaKind } | null {
  if (buf.length === 0) return null;

  // Plain text (verified UTF-8, no null bytes, no HTML/SVG/XML sniff)
  if (declaredMime === 'text/plain' && isSafePlainTextBuffer(buf)) {
    return { ext: 'txt', mimeType: 'text/plain; charset=utf-8', mediaKind: 'file' };
  }

  if (buf.length < 4) return null;

  // PDF: %PDF-
  if (buf.toString('ascii', 0, 5) === '%PDF-') {
    return { ext: 'pdf', mimeType: 'application/pdf', mediaKind: 'file' };
  }

  // OGG: OggS
  if (buf.toString('ascii', 0, 4) === 'OggS') {
    return { ext: 'ogg', mimeType: 'audio/ogg', mediaKind: 'audio' };
  }

  // MP3: ID3 tag or MPEG frame sync (FF FB / FF F3 / FF F2 / FF E3)
  if (
    buf.toString('ascii', 0, 3) === 'ID3' ||
    (buf[0] === 0xff && (buf[1] === 0xfb || buf[1] === 0xf3 || buf[1] === 0xf2 || buf[1] === 0xe3))
  ) {
    return { ext: 'mp3', mimeType: 'audio/mpeg', mediaKind: 'audio' };
  }

  if (buf.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { ext: 'png', mimeType: 'image/png', mediaKind: 'image' };
  }

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: 'jpg', mimeType: 'image/jpeg', mediaKind: 'image' };
  }

  // GIF: GIF8
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38) {
    return { ext: 'gif', mimeType: 'image/gif', mediaKind: 'image' };
  }

  // WebP: RIFF....WEBP
  if (
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return { ext: 'webp', mimeType: 'image/webp', mediaKind: 'image' };
  }

  // WAV: RIFF....WAVE
  if (
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WAVE'
  ) {
    return { ext: 'wav', mimeType: 'audio/wav', mediaKind: 'audio' };
  }

  // ISO BMFF (AVIF / M4A / MP4): ....ftyp<brand>
  if (buf.toString('ascii', 4, 8) === 'ftyp') {
    const brand = buf.toString('ascii', 8, 12).toLowerCase();
    if (brand === 'avif' || brand === 'avis' || brand === 'mif1' || brand === 'msf1') {
      return { ext: 'avif', mimeType: 'image/avif', mediaKind: 'image' };
    }
    if (brand.startsWith('m4a') || brand === 'm4b ' || brand === 'm4p ') {
      return { ext: 'm4a', mimeType: 'audio/mp4', mediaKind: 'audio' };
    }
    return { ext: 'mp4', mimeType: 'video/mp4', mediaKind: 'video' };
  }

  // WebM / Matroska: 1A 45 DF A3
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
    return { ext: 'webm', mimeType: 'video/webm', mediaKind: 'video' };
  }

  return null;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(correlationIdMiddleware);

  // Run periodic background cleanup for expired or abandoned temporary uploads
  cleanupUploads();
  const uploadSweepTimer = setInterval(() => {
    cleanupUploads();
  }, UPLOAD_SWEEP_INTERVAL_MS);
  uploadSweepTimer.unref();

  // Global safe HTTP security headers (preserves AI Studio iframe embedding — no X-Frame-Options)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    if (IS_PROD) {
      res.setHeader(
        'Content-Security-Policy',
        [
          "default-src 'self'",
          "script-src 'self' 'unsafe-inline' https://apis.google.com https://accounts.google.com",
          "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
          "font-src 'self' data: https://fonts.gstatic.com",
          "img-src 'self' data: blob: https: http:",
          "media-src 'self' blob: https: http:",
          "connect-src 'self' https://*.googleapis.com https://*.firebaseio.com https://*.firebaseapp.com wss://*.firebaseio.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firestore.googleapis.com",
          "frame-src 'self' https://*.firebaseapp.com https://accounts.google.com",
          "object-src 'none'",
          "base-uri 'self'",
        ].join('; ')
      );
    }
    next();
  });

  const proxyImageLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 120,
    message: 'Too many image proxy requests. Please wait a moment and try again.',
  });
  const uploadMediaLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 15,
    message: 'Too many uploads. Please wait a moment before uploading more files.',
  });
  const extractMetadataLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 20,
    message: 'Too many link preview requests. Please wait a moment and try again.',
  });

  app.get('/api/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ status: 'ok' });
  });

  // SSRF-safe & DNS-pinned image proxy fallback for hotlink-protected external images
  app.get('/api/proxy-image', proxyImageLimiter, async (req, res, next) => {
    try {
      const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
      if (!rawUrl || rawUrl.length > 2000) {
        sendApiError(res, 400, 'Invalid image URL.', 'invalid_image_url');
        return;
      }

      let currentUrl = rawUrl;
      const proxyDeadlineAt = Date.now() + 10_000;
      try {
        for (let hop = 0; hop < 5; hop++) {
          const hopTimeoutMs = remainingBudgetMs(proxyDeadlineAt, 8_000);
          if (hopTimeoutMs < 400) {
            sendApiError(res, 504, 'Image request timed out.', 'upstream_timeout');
            return;
          }
          const target = await resolveValidatedTarget(currentUrl);
          const upstream = await pinnedHttpGet(target, {
            timeoutMs: hopTimeoutMs,
            maxBytes: 5 * 1024 * 1024,
            truncateAtMax: false,
            decompress: true,
            headers: {
              'User-Agent': FETCH_PROFILES.chrome.userAgent,
              Accept: 'image/avif,image/webp,image/png,image/jpeg,image/gif,*/*;q=0.5',
              Referer: `${target.url.protocol}//${target.hostname}/`,
            },
          });

          if (upstream.status >= 300 && upstream.status < 400) {
            const location = getHeaderString(upstream.headers, 'location');
            if (!location) {
              sendApiError(res, 502, 'Redirect missing location.', 'upstream_bad_redirect');
              return;
            }
            currentUrl = new URL(location, target.url).toString();
            continue;
          }

          if (upstream.status < 200 || upstream.status >= 300) {
            const status = upstream.status >= 400 && upstream.status < 500 ? 404 : 502;
            sendApiError(res, status, 'Upstream image unavailable.', 'upstream_unavailable');
            return;
          }

          const contentType = getHeaderString(upstream.headers, 'content-type').split(';')[0].trim().toLowerCase();
          if (!contentType.startsWith('image/') || contentType === 'image/svg+xml') {
            sendApiError(res, 415, 'Unsupported image content type.', 'unsupported_media_type');
            return;
          }

          if (upstream.tooLarge) {
            sendApiError(res, 413, 'Image too large.', 'image_too_large');
            return;
          }

          res.setHeader('Content-Type', contentType);
          res.setHeader('X-Content-Type-Options', 'nosniff');
          res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
          res.setHeader('Cache-Control', 'public, max-age=86400');
          res.send(upstream.body);
          return;
        }
        sendApiError(res, 502, 'Too many redirects.', 'too_many_redirects');
      } catch (err) {
        const safeMsg = toSafeUrlValidationMessage(err);
        const isClientErr = safeMsg !== 'Invalid or disallowed URL.' && safeMsg !== 'Could not resolve host.';
        const status = isClientErr ? 400 : 502;
        serverLogger.warn('Image proxy request failed', {
          operation: 'proxy.image',
          status,
          errorCode: isClientErr ? 'invalid_url' : 'upstream_fetch_failed',
          correlationId: getCorrelationId(res),
        });
        if (isClientErr) {
          sendApiError(res, 400, safeMsg, 'invalid_url');
        } else {
          sendApiError(res, 502, 'Unable to fetch upstream image.', 'upstream_fetch_failed');
        }
      }
    } catch (err) {
      next(err);
    }
  });

  // Direct local media upload (authenticated) with strict magic-byte validation (no SVG/HTML/JS) + disk quota
  app.post('/api/upload-media', uploadMediaLimiter, requireFirebaseAuth, express.json({ limit: '16mb' }), (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const rawDataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl.trim() : '';
    const match = rawDataUrl.match(
      /^data:(image\/(?:png|jpeg|jpg|webp|gif|avif)|video\/(?:mp4|webm)|audio\/(?:mpeg|mp3|wav|x-wav|ogg|mp4|x-m4a|aac)|application\/pdf|text\/plain);base64,([A-Za-z0-9+/=\s]+)$/i
    );
    if (!match) {
      sendApiError(
        res,
        400,
        'Supported formats: PNG, JPG, WebP, GIF, AVIF images; MP4, WebM videos; MP3, WAV, OGG, M4A audio; PDF or TXT files.',
        'unsupported_upload_format'
      );
      return;
    }

    const declaredMime = match[1].toLowerCase();
    const base64Body = match[2].replace(/\s+/g, '');
    const buf = Buffer.from(base64Body, 'base64');
    if (buf.length === 0 || buf.length > MAX_UPLOAD_FILE_BYTES) {
      sendApiError(res, 400, 'File must be non-empty and under 10 MB.', 'invalid_file_size');
      return;
    }

    const detected = detectMediaMagicBytes(buf, declaredMime);
    if (!detected) {
      sendApiError(res, 400, 'File content does not match a valid supported format.', 'invalid_file_signature');
      return;
    }

    // Check upload disk quota (sweep expired/abandoned files first if near limit)
    let usage = getUploadsUsage();
    if (
      usage.fileCount >= MAX_UPLOADS_FILE_COUNT ||
      usage.totalBytes + buf.length > MAX_UPLOADS_TOTAL_BYTES
    ) {
      cleanupUploads({ forceExpiredOnly: true });
      usage = getUploadsUsage();
      if (
        usage.fileCount >= MAX_UPLOADS_FILE_COUNT ||
        usage.totalBytes + buf.length > MAX_UPLOADS_TOTAL_BYTES
      ) {
        serverLogger.warn('Upload storage quota reached', {
          operation: 'media.upload',
          status: 507,
          errorCode: 'storage_quota_exceeded',
          correlationId: getCorrelationId(res),
        });
        sendApiError(
          res,
          507,
          'Upload storage quota reached. Please try again later.',
          'storage_quota_exceeded'
        );
        return;
      }
    }

    const filename = `med_${crypto.randomBytes(12).toString('hex')}.${detected.ext}`;
    const tempPath = path.resolve(UPLOADS_DIR, `${filename}.tmp`);
    const targetPath = path.resolve(UPLOADS_DIR, filename);
    if (
      !tempPath.startsWith(UPLOADS_DIR + path.sep) ||
      !targetPath.startsWith(UPLOADS_DIR + path.sep)
    ) {
      sendApiError(res, 400, 'Invalid destination path.', 'invalid_destination');
      return;
    }

    try {
      // Atomic write-then-rename so partial uploads are never served
      fs.writeFileSync(tempPath, buf);
      fs.renameSync(tempPath, targetPath);
      res.json({
        url: `/api/media/${filename}`,
        mimeType: detected.mimeType,
        mediaKind: detected.mediaKind,
        size: buf.length,
      });
    } catch (err) {
      try {
        if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
      } catch {
        // Ignore cleanup failure
      }
      serverLogger.error('Failed to persist uploaded media', {
        operation: 'media.upload',
        status: 500,
        errorCode: 'upload_write_failed',
        correlationId: getCorrelationId(res),
        error: safeSerializeError(err, { isProd: IS_PROD }),
      });
      sendApiError(res, 500, 'Failed to store uploaded media.', 'upload_write_failed');
    }
  });

  app.get('/api/media/:filename', (req, res) => {
    const filename = String(req.params.filename || '');
    const match = filename.match(SAFE_MEDIA_FILENAME_RE);
    if (!match) {
      sendApiError(res, 404, 'Not found.', 'media_not_found');
      return;
    }
    const ext = match[1].toLowerCase();
    const mime = ALLOWED_MEDIA_EXT_MIME[ext];
    if (!mime) {
      sendApiError(res, 404, 'Not found.', 'media_not_found');
      return;
    }
    const resolved = path.resolve(UPLOADS_DIR, filename);
    if (!resolved.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
      sendApiError(res, 404, 'Not found.', 'media_not_found');
      return;
    }

    // Track active streams so background cleanup never deletes in-flight files
    activeMediaReads.set(filename, (activeMediaReads.get(filename) || 0) + 1);
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      const next = (activeMediaReads.get(filename) || 1) - 1;
      if (next <= 0) activeMediaReads.delete(filename);
      else activeMediaReads.set(filename, next);
    };
    res.on('finish', release);
    res.on('close', release);

    res.setHeader('Content-Type', mime);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (ext === 'txt' || ext === 'pdf') {
      res.setHeader('Content-Disposition', 'attachment');
    }
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.sendFile(resolved, (err) => {
      release();
      if (err && !res.headersSent) {
        sendApiError(res, 404, 'Not found.', 'media_not_found');
      }
    });
  });

  app.post('/api/extract-metadata', extractMetadataLimiter, express.json({ limit: '64kb' }), async (req, res, next) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const rawInput = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
      const titleHint = typeof req.body?.titleHint === 'string' ? req.body.titleHint.trim().slice(0, 160) : '';
      if (!rawInput || rawInput.length > 2000) {
        sendApiError(res, 400, 'Please provide a valid URL under 2000 characters.', 'invalid_url');
        return;
      }

      let result;
      try {
        result = await extractLinkMetadata(rawInput, titleHint);
      } catch (err) {
        sendApiError(res, 400, toSafeUrlValidationMessage(err), 'invalid_url');
        return;
      }

      res.json({
        ok: result.ok,
        manualRequired: result.manualRequired,
        previewSource: result.previewSource,
        extractionMethod: result.extractionMethod,
        url: result.url,
        source: result.source,
        title: result.title,
        imageUrl: result.imageUrl,
        imageCandidates: result.imageCandidates,
        price: result.price,
        currency: result.currency,
        description: result.description,
        reason: result.reason,
      });
    } catch (err) {
      next(err);
    }
  });

  // Explicit JSON 404 for unknown /api routes so they never return SPA HTML
  app.use('/api', createApiNotFoundHandler());

  if (!IS_PROD) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distDir, {
        setHeaders(res, filePath) {
          if (filePath.endsWith('index.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  // Safe final error handler (never leaks stack traces, tokens, or internal filesystem paths)
  app.use(createFinalErrorHandler({ isProd: IS_PROD, logger: serverLogger }));

  const server = app.listen(PORT, '0.0.0.0', () => {
    serverLogger.info('WishLoop server listening', {
      operation: 'server.start',
      port: PORT,
      mode: IS_PROD ? 'production' : 'development',
    });
  });

  const shutdown = () => {
    clearInterval(uploadSweepTimer);
    server.close(() => {
      process.exit(0);
    });
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

void startServer();
