import 'dotenv/config';
import express from 'express';
import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import * as cheerio from 'cheerio';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type Auth as FirebaseAdminAuth } from 'firebase-admin/auth';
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
const METADATA_TOTAL_BUDGET_MS = 13_500;
const METADATA_PROFILE_TIMEOUT_MS = 4_500;
const METADATA_BING_RESERVE_MS = 3_500;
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

function remainingBudgetMs(deadlineAt: number, capMs: number): number {
  const left = deadlineAt - Date.now();
  if (left <= 0) return 0;
  return Math.min(capMs, left);
}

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

function toSafeUrlValidationMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : '';
  if (raw === 'Invalid URL format.') return raw;
  if (raw === 'Only http and https links are supported.') return raw;
  if (raw === 'URLs with embedded credentials are not allowed.') return raw;
  if (raw === 'Local or internal hostnames are not allowed.') return raw;
  if (raw === 'Private IP addresses are not allowed.') return raw;
  if (raw === 'Resolved IP is private or restricted.') return raw;
  if (raw === 'Could not resolve host.') return raw;
  return 'Invalid or disallowed URL.';
}

interface FetchProfile {
  label: string;
  userAgent: string;
  isBot: boolean;
}

const FETCH_PROFILES: Record<string, FetchProfile> = {
  chrome: {
    label: 'Chrome UA',
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    isBot: false,
  },
  discordbot: {
    label: 'Discordbot/2.0 UA',
    userAgent: 'Discordbot/2.0; +https://discordapp.com',
    isBot: true,
  },
  whatsapp: {
    label: 'WhatsApp UA',
    userAgent: 'WhatsApp/2.24.22.79 A',
    isBot: true,
  },
  twitterbot: {
    label: 'Twitterbot/1.0 UA',
    userAgent: 'Twitterbot/1.0',
    isBot: true,
  },
  safari: {
    label: 'Mobile Safari UA',
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
    isBot: false,
  },
};

function getFetchProfilesForHost(hostname: string): FetchProfile[] {
  const lower = hostname.toLowerCase();
  if (/(?:^|\.)amazon\.|(?:^|\.)amzn\.|wikipedia\.org$|nykaa\.com$|nykaafashion\.com$/i.test(lower)) {
    return [
      FETCH_PROFILES.discordbot,
      FETCH_PROFILES.whatsapp,
      FETCH_PROFILES.chrome,
      FETCH_PROFILES.twitterbot,
      FETCH_PROFILES.safari,
    ];
  }
  return [
    FETCH_PROFILES.chrome,
    FETCH_PROFILES.discordbot,
    FETCH_PROFILES.whatsapp,
    FETCH_PROFILES.twitterbot,
    FETCH_PROFILES.safari,
  ];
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

const KNOWN_STORE_NAMES: [RegExp, string, string][] = [
  [/(?:^|\.)amazon\.in$/i, 'Amazon India', 'INR'],
  [/(?:^|\.)amzn\.in$/i, 'Amazon India', 'INR'],
  [/(?:^|\.)amazon\.co\.uk$/i, 'Amazon UK', 'GBP'],
  [/(?:^|\.)amazon\.de$/i, 'Amazon DE', 'EUR'],
  [/(?:^|\.)amazon\.fr$/i, 'Amazon FR', 'EUR'],
  [/(?:^|\.)amazon\.it$/i, 'Amazon IT', 'EUR'],
  [/(?:^|\.)amazon\.es$/i, 'Amazon ES', 'EUR'],
  [/(?:^|\.)amazon\.ca$/i, 'Amazon Canada', 'CAD'],
  [/(?:^|\.)amazon\.com\.au$/i, 'Amazon AU', 'AUD'],
  [/(?:^|\.)amazon\.com$|(?:^|\.)amzn\.to$/i, 'Amazon', 'USD'],
  [/(?:^|\.)flipkart\.com$|(?:^|\.)fkrt\.it$/i, 'Flipkart', 'INR'],
  [/(?:^|\.)myntra\.com$|(?:^|\.)myntr\.it$/i, 'Myntra', 'INR'],
  [/(?:^|\.)ajio\.com$/i, 'Ajio', 'INR'],
  [/(?:^|\.)meesho\.com$/i, 'Meesho', 'INR'],
  [/(?:^|\.)nykaa\.com$/i, 'Nykaa', 'INR'],
  [/(?:^|\.)nykaafashion\.com$/i, 'Nykaa Fashion', 'INR'],
  [/(?:^|\.)tatacliq\.com$/i, 'Tata CLiQ', 'INR'],
  [/(?:^|\.)snapdeal\.com$/i, 'Snapdeal', 'INR'],
  [/(?:^|\.)croma\.com$/i, 'Croma', 'INR'],
  [/(?:^|\.)reliancedigital\.in$/i, 'Reliance Digital', 'INR'],
  [/(?:^|\.)jiomart\.com$/i, 'JioMart', 'INR'],
  [/(?:^|\.)bigbasket\.com$/i, 'BigBasket', 'INR'],
  [/(?:^|\.)blinkit\.com$/i, 'Blinkit', 'INR'],
  [/(?:^|\.)firstcry\.com$/i, 'FirstCry', 'INR'],
  [/(?:^|\.)lenskart\.com$/i, 'Lenskart', 'INR'],
  [/(?:^|\.)urbanladder\.com$/i, 'Urban Ladder', 'INR'],
  [/(?:^|\.)pepperfry\.com$/i, 'Pepperfry', 'INR'],
  [/(?:^|\.)ikea\.com$/i, 'IKEA', ''],
  [/(?:^|\.)nike\.com$/i, 'Nike', ''],
  [/(?:^|\.)adidas\./i, 'Adidas', ''],
  [/(?:^|\.)apple\.com$/i, 'Apple', ''],
  [/(?:^|\.)target\.com$/i, 'Target', 'USD'],
  [/(?:^|\.)walmart\.com$/i, 'Walmart', 'USD'],
  [/(?:^|\.)bestbuy\.com$/i, 'Best Buy', 'USD'],
  [/(?:^|\.)ebay\./i, 'eBay', ''],
  [/(?:^|\.)etsy\.com$/i, 'Etsy', ''],
  [/(?:^|\.)zara\.com$/i, 'Zara', ''],
  [/(?:^|\.)hm\.com$/i, 'H&M', ''],
  [/(?:^|\.)youtube\.com$|(?:^|\.)youtu\.be$/i, 'YouTube', ''],
  [/(?:^|\.)github\.com$/i, 'GitHub', ''],
];

function stripIpBracketsAndZone(rawHost: string): string {
  let host = rawHost.trim().toLowerCase();
  if (host.startsWith('[') && host.endsWith(']')) {
    host = host.slice(1, -1);
  }
  const zoneIdx = host.indexOf('%');
  if (zoneIdx !== -1) {
    host = host.slice(0, zoneIdx);
  }
  return host;
}

function expandIpv6Hextets(rawIp: string): number[] | null {
  let ip = stripIpBracketsAndZone(rawIp);
  if (!net.isIPv6(ip)) return null;

  // Convert trailing dotted-quad IPv4 (e.g. ::ffff:127.0.0.1) to two hex groups
  const lastColon = ip.lastIndexOf(':');
  if (lastColon !== -1) {
    const tail = ip.slice(lastColon + 1);
    if (net.isIPv4(tail)) {
      const octets = tail.split('.').map(Number);
      const hi = ((octets[0] << 8) | octets[1]).toString(16);
      const lo = ((octets[2] << 8) | octets[3]).toString(16);
      ip = `${ip.slice(0, lastColon)}:${hi}:${lo}`;
    }
  }

  const halves = ip.split('::');
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(':').filter(Boolean) : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(':').filter(Boolean) : [];
  if (halves.length === 1 && left.length !== 8) return null;
  if (halves.length === 2 && left.length + right.length >= 8) return null;

  const zeros = halves.length === 2 ? new Array<string>(8 - left.length - right.length).fill('0') : [];
  const full = [...left, ...zeros, ...right];
  if (full.length !== 8) return null;
  const parsed = full.map((part) => Number.parseInt(part, 16));
  if (parsed.some((n) => Number.isNaN(n) || n < 0 || n > 0xffff)) return null;
  return parsed;
}

function isPrivateIp(rawIp: string): boolean {
  const ip = stripIpBracketsAndZone(rawIp);
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return true;
    const [a, b, c] = parts;
    if (a === 0) return true; // 0.0.0.0/8 (unspecified / this network)
    if (a === 10) return true; // 10.0.0.0/8 (RFC 1918)
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
    if (a === 127) return true; // 127.0.0.0/8 (loopback)
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local & metadata)
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 (RFC 1918)
    if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24 (IETF protocol assignments)
    if (a === 192 && b === 0 && c === 2) return true; // 192.0.2.0/24 (TEST-NET-1)
    if (a === 192 && b === 88 && c === 99) return true; // 192.88.99.0/24 (deprecated 6to4 relay)
    if (a === 192 && b === 168) return true; // 192.168.0.0/16 (RFC 1918)
    if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 (benchmarking)
    if (a === 198 && b === 51 && c === 100) return true; // 198.51.100.0/24 (TEST-NET-2)
    if (a === 203 && b === 0 && c === 113) return true; // 203.0.113.0/24 (TEST-NET-3)
    if (a >= 224) return true; // 224.0.0.0/4 (multicast) & 240.0.0.0/4 (reserved/broadcast)
    return false;
  }

  if (net.isIPv6(ip)) {
    const h = expandIpv6Hextets(ip);
    if (!h) return true;
    const isAllZeroPrefix5 = h[0] === 0 && h[1] === 0 && h[2] === 0 && h[3] === 0 && h[4] === 0;
    // ::/96 (unspecified ::, loopback ::1, IPv4-compatible)
    if (isAllZeroPrefix5 && h[5] === 0) return true;
    // ::ffff:0:0/96 (IPv4-mapped IPv6, covers both dotted-quad and hex forms)
    if (isAllZeroPrefix5 && h[5] === 0xffff) return true;
    // ::ffff:0:0:0/96 (IPv4-translated)
    if (h[0] === 0 && h[1] === 0 && h[2] === 0 && h[3] === 0 && h[4] === 0xffff && h[5] === 0) return true;
    // 64:ff9b::/96 & 64:ff9b:1::/48 (NAT64)
    if (h[0] === 0x0064 && h[1] === 0xff9b && ((h[2] === 0 && h[3] === 0 && h[4] === 0 && h[5] === 0) || h[2] === 0x0001)) {
      return true;
    }
    // 100::/64 (discard-only)
    if (h[0] === 0x0100 && h[1] === 0 && h[2] === 0 && h[3] === 0) return true;
    // 2001:0000::/32 (Teredo)
    if (h[0] === 0x2001 && h[1] === 0x0000) return true;
    // 2001:0002::/48 (benchmarking)
    if (h[0] === 0x2001 && h[1] === 0x0002 && h[2] === 0x0000) return true;
    // 2001:db8::/32 (documentation)
    if (h[0] === 0x2001 && h[1] === 0x0db8) return true;
    // 2002::/16 (6to4)
    if (h[0] === 0x2002) return true;
    // fc00::/7 (unique local)
    if ((h[0] & 0xfe00) === 0xfc00) return true;
    // fe80::/10 (link-local)
    if ((h[0] & 0xffc0) === 0xfe80) return true;
    // fec0::/10 (deprecated site-local)
    if ((h[0] & 0xffc0) === 0xfec0) return true;
    // ff00::/8 (multicast)
    if ((h[0] & 0xff00) === 0xff00) return true;
    return false;
  }

  return true;
}

interface ValidatedTarget {
  url: URL;
  hostname: string;
  address: string;
  family: 4 | 6;
}

async function resolveValidatedTarget(rawUrl: string): Promise<ValidatedTarget> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid URL format.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http and https links are supported.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('URLs with embedded credentials are not allowed.');
  }

  const rawHost = stripIpBracketsAndZone(parsed.hostname);
  const hostNoDot = rawHost.endsWith('.') ? rawHost.slice(0, -1) : rawHost;
  if (
    !hostNoDot ||
    hostNoDot === 'localhost' ||
    hostNoDot.endsWith('.localhost') ||
    hostNoDot.endsWith('.local') ||
    hostNoDot.endsWith('.internal') ||
    hostNoDot === 'metadata.google.internal'
  ) {
    throw new Error('Local or internal hostnames are not allowed.');
  }

  const literalFamily = net.isIP(rawHost);
  if (literalFamily === 4 || literalFamily === 6) {
    if (isPrivateIp(rawHost)) {
      throw new Error('Private IP addresses are not allowed.');
    }
    return {
      url: parsed,
      hostname: rawHost,
      address: rawHost,
      family: literalFamily,
    };
  }

  const records = await dns.lookup(rawHost, { all: true, verbatim: true });
  if (!records || records.length === 0) {
    throw new Error('Could not resolve host.');
  }
  for (const rec of records) {
    if (isPrivateIp(rec.address)) {
      throw new Error('Resolved IP is private or restricted.');
    }
  }

  const chosen = records[0];
  return {
    url: parsed,
    hostname: rawHost,
    address: stripIpBracketsAndZone(chosen.address),
    family: chosen.family === 6 ? 6 : 4,
  };
}

interface PinnedHttpResponse {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: Buffer;
  truncated: boolean;
  tooLarge: boolean;
}

function pinnedHttpGet(
  target: ValidatedTarget,
  options: {
    headers: Record<string, string>;
    timeoutMs: number;
    maxBytes: number;
    truncateAtMax?: boolean;
    decompress?: boolean;
  }
): Promise<PinnedHttpResponse> {
  return new Promise((resolve, reject) => {
    const isHttps = target.url.protocol === 'https:';
    const transport = isHttps ? https : http;
    const isIpLiteral = net.isIP(target.hostname) !== 0;

    let settled = false;
    let hardTimer: ReturnType<typeof setTimeout> | null = null;
    let activeReq: http.ClientRequest | null = null;
    let activeStream: NodeJS.ReadableStream | null = null;

    const cleanup = () => {
      if (hardTimer) {
        clearTimeout(hardTimer);
        hardTimer = null;
      }
    };

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (activeStream && 'destroy' in activeStream && typeof activeStream.destroy === 'function') {
        activeStream.destroy();
      }
      if (activeReq) activeReq.destroy();
      reject(err);
    };

    const succeed = (resp: PinnedHttpResponse) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(resp);
    };

    hardTimer = setTimeout(() => {
      fail(new Error('Request timed out.'));
    }, Math.max(250, options.timeoutMs));

    const pinnedLookup: http.RequestOptions['lookup'] = (_hostname, opts, cb) => {
      if (typeof opts === 'object' && opts !== null && opts.all) {
        (cb as (err: NodeJS.ErrnoException | null, addresses: { address: string; family: number }[]) => void)(
          null,
          [{ address: target.address, family: target.family }]
        );
      } else {
        (cb as (err: NodeJS.ErrnoException | null, address: string, family: number) => void)(
          null,
          target.address,
          target.family
        );
      }
    };

    const reqOptions: https.RequestOptions & { autoSelectFamily?: boolean } = {
      protocol: target.url.protocol,
      hostname: target.hostname,
      port: target.url.port ? Number(target.url.port) : isHttps ? 443 : 80,
      path: `${target.url.pathname}${target.url.search}`,
      method: 'GET',
      headers: {
        ...options.headers,
        Host: target.url.host,
        ...(options.decompress ? { 'Accept-Encoding': 'gzip, deflate, br' } : {}),
      },
      agent: false,
      autoSelectFamily: false,
      lookup: pinnedLookup,
      ...(isHttps
        ? {
            rejectUnauthorized: true,
            ...(isIpLiteral ? {} : { servername: target.hostname }),
          }
        : {}),
    };

    const req = transport.request(reqOptions, (res) => {
      const status = res.statusCode || 0;
      const headers = res.headers;

      // Avoid downloading body for redirects or error status responses when caller only inspects status/location
      if (status >= 300 && status < 400) {
        res.resume();
        succeed({ status, headers, body: Buffer.alloc(0), truncated: false, tooLarge: false });
        return;
      }

      const encoding = options.decompress
        ? String(headers['content-encoding'] || '').trim().toLowerCase()
        : '';

      let stream: NodeJS.ReadableStream = res;
      if (encoding === 'gzip' || encoding === 'x-gzip') {
        const gunzip = zlib.createGunzip();
        res.on('error', (err) => fail(err));
        res.pipe(gunzip);
        stream = gunzip;
      } else if (encoding === 'deflate') {
        const inflate = zlib.createInflate();
        res.on('error', (err) => fail(err));
        res.pipe(inflate);
        stream = inflate;
      } else if (encoding === 'br') {
        const brotli = zlib.createBrotliDecompress();
        res.on('error', (err) => fail(err));
        res.pipe(brotli);
        stream = brotli;
      }
      activeStream = stream;

      const chunks: Buffer[] = [];
      let totalBytes = 0;

      stream.on('data', (chunk: Buffer | string) => {
        if (settled) return;
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        totalBytes += buf.length;
        if (totalBytes > options.maxBytes) {
          if (options.truncateAtMax) {
            const keep = buf.subarray(0, Math.max(0, options.maxBytes - (totalBytes - buf.length)));
            if (keep.length > 0) chunks.push(keep);
            res.destroy();
            if (stream !== res && 'destroy' in stream && typeof stream.destroy === 'function') {
              stream.destroy();
            }
            succeed({
              status,
              headers,
              body: Buffer.concat(chunks),
              truncated: true,
              tooLarge: false,
            });
          } else {
            res.destroy();
            if (stream !== res && 'destroy' in stream && typeof stream.destroy === 'function') {
              stream.destroy();
            }
            succeed({
              status,
              headers,
              body: Buffer.alloc(0),
              truncated: false,
              tooLarge: true,
            });
          }
          return;
        }
        chunks.push(buf);
      });

      stream.on('end', () => {
        succeed({
          status,
          headers,
          body: Buffer.concat(chunks),
          truncated: false,
          tooLarge: false,
        });
      });

      stream.on('error', (err) => {
        fail(err instanceof Error ? err : new Error('Stream read error.'));
      });
    });

    activeReq = req;
    req.setTimeout(Math.max(250, options.timeoutMs), () => {
      fail(new Error('Request timed out.'));
    });
    req.on('error', (err) => {
      fail(err instanceof Error ? err : new Error('Network request failed.'));
    });
    req.end();
  });
}

function getHeaderString(headers: http.IncomingHttpHeaders, name: string): string {
  const val = headers[name.toLowerCase()];
  if (typeof val === 'string') return val;
  if (Array.isArray(val) && val.length > 0) return String(val[0]);
  return '';
}

function extractFirstUrlFromInput(input: string): string {
  const trimmed = input.trim();
  const match = trimmed.match(/https?:\/\/[^\s"'<>]+/i);
  if (match) {
    return match[0].replace(/[),.;!?]+$/, '');
  }
  if (!/^https?:\/\//i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return trimmed;
}

function resolveHttpUrl(candidate: string | undefined, baseUrl: string): string {
  if (!candidate) return '';
  let trimmed = candidate.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('data:') || trimmed.startsWith('blob:')) return '';
  if (trimmed.startsWith('//')) trimmed = `https:${trimmed}`;
  try {
    const resolved = new URL(trimmed, baseUrl);
    if (resolved.protocol === 'http:' || resolved.protocol === 'https:') {
      return resolved.toString().slice(0, 1000);
    }
  } catch {
    return '';
  }
  return '';
}

function normalizeProductImageUrl(candidate: string | undefined, baseUrl: string): string {
  let resolved = resolveHttpUrl(candidate, baseUrl);
  if (!resolved) return '';

  // Upgrade Myntra templates, strip leading low-res transform segment & http -> https
  if (/myntassets\.com/i.test(resolved)) {
    resolved = resolved
      .replace(/^http:\/\//i, 'https://')
      .replace(/\(\$height\)/gi, '960')
      .replace(/\(\$width\)/gi, '720')
      .replace(/\(\$qualityPercentage\)/gi, '85')
      .replace(
        /^(https:\/\/assets\.myntassets\.com\/)(?:h_\d+|w_\d+|q_\d+|c_[^/]+|g_[^/]+|f_[^/]+|dpr_[^/]+)(?:,(?:h_\d+|w_\d+|q_\d+|c_[^/]+|g_[^/]+|f_[^/]+|dpr_[^/]+))*\//i,
        '$1'
      );
  }

  // Upgrade Flipkart templates & tiny thumbnails
  if (/flixcart\.com/i.test(resolved)) {
    resolved = resolved
      .replace(/^http:\/\//i, 'https://')
      .replace(/\{@width\}/gi, '832')
      .replace(/\{@height\}/gi, '832')
      .replace(/\{@quality\}/gi, '85')
      .replace(/\/image\/(?:64|100|128|200|312)\/(?:64|100|128|200|312)\//i, '/image/832/832/');
  }

  // Clean Amazon badge overlays (._BO30,...) and tiny thumbnail suffixes
  if (/media-amazon\.com|ssl-images-amazon\.com/i.test(resolved)) {
    // Strip trailing overlay specs after .jpg / .png / .webp (e.g. .jpg_BO30,255,255,255_...)
    resolved = resolved.replace(/(\.(?:jpe?g|png|webp))_.*$/i, '$1');
    // Keep high-res _SL1000+_, otherwise strip thumbnail modifier back to original full-res file
    if (!/\._(?:AC_)?SL1\d{3}_\.(?:jpe?g|png|webp)$/i.test(resolved)) {
      resolved = resolved.replace(/\._[^/]+_\.(jpe?g|png|webp)$/i, '.$1');
    }
  }

  // Upgrade Shopify small thumbnail variants
  if (/cdn\.shopify\.com|\/cdn\/shop\//i.test(resolved)) {
    resolved = resolved.replace(
      /_(?:pico|icon|thumb|small|compact|medium|\d{1,3}x\d{0,3})(\.(?:jpe?g|png|webp))(\?|$)/i,
      '_1024x$1$2'
    );
  }

  return resolved.slice(0, 1000);
}

function isLikelyBadImageUrl(raw: string): boolean {
  if (!raw) return true;
  const lower = raw.toLowerCase();
  if (lower.startsWith('data:') || lower.startsWith('javascript:')) return true;
  const pathOnly = lower.split(/[?#]/)[0];
  if (pathOnly.endsWith('.svg') || pathOnly.endsWith('.ico')) return true;
  if (
    /1x1|spacer|blank\.|pixel\.|grey-pixel|transparent-pixel|nav-sprite|sprite|play-icon|play-button|360-icon|loader\.|loading\.|spinner\.|favicon|doubleclick|amazon-adsystem|fls-na\.amazon|fls-eu\.amazon|google-analytics|googletagmanager|adservice|badge|placeholder|watermark|arrow-left|arrow-right/i.test(
      lower
    )
  ) {
    return true;
  }
  return false;
}

function canonicalImageDedupKey(raw: string): string {
  const amzMatch = raw.match(/\/images\/I\/([A-Za-z0-9+_-]+)\.(?:_[^/]+_)?(?:jpe?g|png|webp)/i);
  if (amzMatch) return `amz:${amzMatch[1]}`;
  return raw.split(/[?#]/)[0].toLowerCase();
}

function inferStoreInfo(parsed: URL): { source: string; currency: string } {
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  for (const [pattern, name, currency] of KNOWN_STORE_NAMES) {
    if (pattern.test(host)) {
      return { source: name, currency };
    }
  }
  if (host.endsWith('.in') || parsed.pathname.toLowerCase().includes('/en-in/')) {
    return { source: host, currency: 'INR' };
  }
  if (host.endsWith('.co.uk')) return { source: host, currency: 'GBP' };
  if (host.endsWith('.ca')) return { source: host, currency: 'CAD' };
  if (host.endsWith('.com.au')) return { source: host, currency: 'AUD' };
  if (/\.(de|fr|es|it|nl|eu)$/i.test(host)) return { source: host, currency: 'EUR' };
  return { source: host.slice(0, 120), currency: '' };
}

function cleanPageTitle(rawTitle: string, source: string): string {
  let t = rawTitle.replace(/\s+/g, ' ').trim();
  // Strip common e-commerce title prefixes/suffixes
  t = t
    .replace(/^Amazon\.(?:in|com|co\.uk|de|fr|ca|com\.au)\s*:\s*/i, '')
    .replace(/\s*[:|-]\s*Amazon\.(?:in|com|co\.uk|de|fr|ca|com\.au).*$/i, '')
    .replace(/\s*[-|]\s*Buy\s+.+?\s+at Best Price in India.*$/i, '')
    .replace(/\s*[-|]\s*Flipkart\.com.*$/i, '')
    .replace(/\s*[-|]\s*Buy Online at.*Flipkart.*$/i, '')
    .replace(/^Buy\s+/i, '')
    .replace(/\s*[-|]\s*Myntra.*$/i, '')
    .replace(/\s*[-|]\s*AJIO(?:\.com)?.*$/i, '')
    .replace(/\s*[-|]\s*Meesho.*$/i, '')
    .replace(/\s*[-|]\s*Nykaa(?:\s*Fashion)?.*$/i, '')
    .replace(/\s*:\s*Buy Online.*$/i, '')
    .trim();

  if (!t && source) return '';
  return t.slice(0, 200);
}

function isBlockedPage(title: string, html: string): boolean {
  const lowerTitle = title.toLowerCase().trim();
  const blockedTitles = [
    'robot check',
    'access denied',
    'just a moment...',
    'attention required',
    'are you a human',
    'captcha',
    'verify you are human',
    '403 forbidden',
    'security check',
    'pardon our interruption',
    'request blocked',
    'site maintenance',
    'under maintenance',
    'temporarily unavailable',
    'page not found',
    'something went wrong',
    'oops!',
  ];
  if (blockedTitles.some((b) => lowerTitle === b || lowerTitle.includes(b))) {
    return true;
  }
  const headSample = html.slice(0, 12000).toLowerCase();
  if (
    headSample.includes('op=captchavalidation') ||
    headSample.includes('cf-browser-verification') ||
    headSample.includes('__cf_chl_opt') ||
    headSample.includes('errors/validatecaptcha') ||
    headSample.includes('api-services-support@amazon.com')
  ) {
    return true;
  }
  return false;
}

function cleanSlugTitleFromUrl(parsed: URL): string {
  const segments = parsed.pathname
    .split('/')
    .map((s) => {
      try {
        return decodeURIComponent(s).trim();
      } catch {
        return s.trim();
      }
    })
    .filter(Boolean);

  // Drop common routing segments & short opaque IDs
  const ignore = new Set([
    'p',
    'dp',
    'gp',
    'd',
    's',
    'buy',
    'product',
    'products',
    'item',
    'items',
    'shop',
    'store',
    'ref',
    'in',
    'en',
    'en-in',
    'en-us',
  ]);

  let best = '';
  for (const seg of segments) {
    const clean = seg.split('?')[0].replace(/\.(html?|php|aspx)$/i, '');
    if (ignore.has(clean.toLowerCase())) continue;
    // Skip pure numbers, ASINs, or Flipkart ITM IDs
    if (/^\d+$/.test(clean)) continue;
    if (/^B0[A-Z0-9]{8}$/i.test(clean)) continue;
    if (/^itm[a-z0-9]{8,}$/i.test(clean)) continue;
    if (/^[a-z0-9]{1,4}$/i.test(clean)) continue;
    const score = clean.replace(/[-_]+/g, ' ').trim().length;
    if (score > best.length && clean.includes('-')) {
      best = clean;
    } else if (!best && score >= 6) {
      best = clean;
    }
  }

  if (!best) return '';
  const spaced = best
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (spaced.length < 3 || /^https?$/i.test(spaced)) return '';
  return spaced
    .split(' ')
    .map((word) => {
      if (word.length <= 2 && /^[a-z0-9]+$/i.test(word)) return word.toUpperCase();
      if (/^[A-Z0-9]{2,}$/.test(word)) return word;
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(' ')
    .slice(0, 140);
}

interface ExtractedFields {
  price: string;
  currency: string;
  image: string;
  images: string[];
  title: string;
  description: string;
  parserUsed?: string;
}

function walkJsonLdNode(node: unknown, out: ExtractedFields, depth = 0): void {
  if (!node || typeof node !== 'object' || depth > 5) return;
  if (Array.isArray(node)) {
    for (const item of node) walkJsonLdNode(item, out, depth + 1);
    return;
  }
  const obj = node as Record<string, unknown>;
  const rawType = obj['@type'];
  const types = Array.isArray(rawType) ? rawType : rawType ? [rawType] : [];
  const isProduct = types.some((t) => typeof t === 'string' && /product|offer/i.test(t));

  if (!out.title && typeof obj.name === 'string' && (isProduct || depth <= 2)) {
    out.title = obj.name.trim();
  }
  if (!out.description && typeof obj.description === 'string' && (isProduct || depth <= 2)) {
    out.description = obj.description.trim();
  }
  if (typeof obj.thumbnailUrl === 'string') {
    if (!out.image) out.image = obj.thumbnailUrl;
    out.images.push(obj.thumbnailUrl);
  } else if (Array.isArray(obj.thumbnailUrl)) {
    for (const t of obj.thumbnailUrl) {
      if (typeof t === 'string') {
        if (!out.image) out.image = t;
        out.images.push(t);
      }
    }
  }

  if (obj.image) {
    const pushImg = (v: unknown) => {
      if (typeof v === 'string' && v.trim()) {
        if (!out.image) out.image = v;
        out.images.push(v);
      } else if (v && typeof v === 'object') {
        const rec = v as Record<string, unknown>;
        const u = rec.url ?? rec.contentUrl;
        if (typeof u === 'string' && u.trim()) {
          if (!out.image) out.image = u;
          out.images.push(u);
        }
      }
    };
    if (Array.isArray(obj.image)) {
      for (const item of obj.image) pushImg(item);
    } else {
      pushImg(obj.image);
    }
  }

  const offersRaw = obj.offers;
  const offersList = Array.isArray(offersRaw) ? offersRaw : offersRaw ? [offersRaw] : [];
  for (const offer of offersList) {
    if (!offer || typeof offer !== 'object') continue;
    const o = offer as Record<string, unknown>;
    const rawPrice = o.price ?? o.lowPrice ?? (o.priceSpecification && typeof o.priceSpecification === 'object' ? (o.priceSpecification as Record<string, unknown>).price : undefined);
    if (!out.price && (typeof rawPrice === 'number' || typeof rawPrice === 'string')) {
      const p = String(rawPrice).replace(/[^\d.,]/g, '').trim();
      if (/^\d[\d.,]*$/.test(p)) {
        out.price = p;
      }
    }
    if (!out.currency && typeof o.priceCurrency === 'string') {
      out.currency = o.priceCurrency.trim().slice(0, 12);
    }
  }

  if (obj['@graph']) walkJsonLdNode(obj['@graph'], out, depth + 1);
  if (obj.mainEntity) walkJsonLdNode(obj.mainEntity, out, depth + 1);
  if (obj.hasVariant) walkJsonLdNode(obj.hasVariant, out, depth + 1);
}

function extractFromJsonLd($: cheerio.CheerioAPI): ExtractedFields {
  const result: ExtractedFields = {
    price: '',
    currency: '',
    image: '',
    images: [],
    title: '',
    description: '',
  };
  const scripts = $('script[type="application/ld+json"]');
  for (let i = 0; i < scripts.length; i++) {
    const raw = $(scripts[i]).text();
    if (!raw || raw.length > 350000) continue;
    try {
      const parsed = JSON.parse(raw) as unknown;
      walkJsonLdNode(parsed, result);
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  }
  return result;
}

function extractPriceAndCurrencyFromText(raw: string): { price: string; currency: string } {
  if (!raw) return { price: '', currency: '' };
  const clean = raw.replace(/\s+/g, ' ').trim();
  const match = clean.match(/([$€£₹]|INR|USD|EUR|GBP|Rs\.?)\s?(\d{1,3}(?:,\d{2,3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)/i);
  if (!match) return { price: '', currency: '' };
  const token = match[1].toUpperCase();
  const map: Record<string, string> = {
    $: 'USD',
    '€': 'EUR',
    '£': 'GBP',
    '₹': 'INR',
    RS: 'INR',
    'RS.': 'INR',
    INR: 'INR',
    USD: 'USD',
    EUR: 'EUR',
    GBP: 'GBP',
  };
  return { price: match[2], currency: map[token] || '' };
}

function extractStoreSpecificData($: cheerio.CheerioAPI, html: string, host: string): ExtractedFields {
  const out: ExtractedFields = {
    price: '',
    currency: '',
    image: '',
    images: [],
    title: '',
    description: '',
  };

  // Amazon (amazon.*, amzn.*)
  if (/amazon\.|amzn\./i.test(host)) {
    out.parserUsed = 'Amazon Parser';
    const amzTitle = $('#productTitle').text().trim() || $('#title').text().trim();
    if (amzTitle) out.title = amzTitle;

    const landingImg = $('#landingImage');
    const hiRes = landingImg.attr('data-old-hires');
    const dynImg = landingImg.attr('data-a-dynamic-image');
    if (hiRes) {
      out.image = hiRes;
      out.images.push(hiRes);
    }
    if (dynImg) {
      try {
        const parsedDyn = JSON.parse(dynImg) as Record<string, number[]>;
        const sorted = Object.entries(parsedDyn).sort((a, b) => {
          const areaA = (a[1]?.[0] || 0) * (a[1]?.[1] || 0);
          const areaB = (b[1]?.[0] || 0) * (b[1]?.[1] || 0);
          return areaB - areaA;
        });
        for (const [imgUrl] of sorted.slice(0, 4)) {
          if (!out.image) out.image = imgUrl;
          out.images.push(imgUrl);
        }
      } catch {
        // ignore
      }
    }
    const fallbackLanding = landingImg.attr('src') || $('#imgBlkFront').attr('src');
    if (fallbackLanding) {
      if (!out.image) out.image = fallbackLanding;
      out.images.push(fallbackLanding);
    }

    // Extract gallery hiRes images from embedded Amazon image JSON
    const hiResMatches = html.matchAll(/"hiRes"\s*:\s*"(https:\/\/m\.media-amazon\.com\/images\/I\/[^"]+)"/gi);
    for (const m of hiResMatches) {
      if (m[1]) out.images.push(m[1]);
      if (out.images.length >= 12) break;
    }
    if (out.images.length < 2) {
      const largeMatches = html.matchAll(/"large"\s*:\s*"(https:\/\/m\.media-amazon\.com\/images\/I\/[^"]+)"/gi);
      for (const m of largeMatches) {
        if (m[1]) out.images.push(m[1]);
        if (out.images.length >= 12) break;
      }
    }

    const amzPriceRaw =
      $('#corePriceDisplay_desktop_feature_div .a-offscreen').first().text().trim() ||
      $('#corePrice_feature_div .a-offscreen').first().text().trim() ||
      $('#priceblock_dealprice').text().trim() ||
      $('#priceblock_ourprice').text().trim() ||
      $('.a-price .a-offscreen').first().text().trim() ||
      '';
    if (amzPriceRaw) {
      const parsedPrice = extractPriceAndCurrencyFromText(amzPriceRaw);
      if (parsedPrice.price) {
        out.price = parsedPrice.price;
        out.currency = parsedPrice.currency;
      }
    }
    if (!out.price) {
      const whole = $('.a-price-whole').first().text().replace(/[^\d,]/g, '').trim();
      const frac = $('.a-price-fraction').first().text().replace(/[^\d]/g, '').trim();
      if (whole) out.price = frac ? `${whole}.${frac}` : whole;
    }
  }

  // Flipkart
  if (/flipkart\./i.test(host)) {
    out.parserUsed = 'Flipkart Parser';
    const fkTitle =
      $('.VU-ZEz').first().text().trim() ||
      $('.B_NuCI').first().text().trim() ||
      $('h1 span').first().text().trim() ||
      $('h1').first().text().trim();
    if (fkTitle) out.title = fkTitle;

    const fkPrice =
      $('.Nx9bqj').first().text().trim() ||
      $('._30jeq3').first().text().trim() ||
      $('._16Jk6d').first().text().trim();
    if (fkPrice) {
      const parsedPrice = extractPriceAndCurrencyFromText(fkPrice);
      out.price = parsedPrice.price || fkPrice.replace(/[^\d.,]/g, '');
      out.currency = 'INR';
    }

    $('img._0DkuPH, img._396cs4, img.DByuf4').each((_i, el) => {
      const s = $(el).attr('src');
      if (s) {
        if (!out.image) out.image = s;
        out.images.push(s);
      }
    });

    // Scan embedded Flipkart image templates
    const fkTemplateMatches = html.matchAll(/(https?:\\?\/\\?\/rukminim\d*\.flixcart\.com\\?\/image\\?\/[^"'\\\s]+)/gi);
    for (const m of fkTemplateMatches) {
      if (m[1]) out.images.push(m[1].replace(/\\\//g, '/'));
      if (out.images.length >= 12) break;
    }
  }

  // Myntra (parses embedded window.__myx pdpData JSON safely without eval)
  if (/myntra\./i.test(host)) {
    out.parserUsed = 'Myntra Parser';
    const myxMatch = html.match(/window\.__myx\s*=\s*(\{[\s\S]*?\})\s*;?\s*<\/script>/);
    if (myxMatch && myxMatch[1].length < 800000) {
      try {
        const myx = JSON.parse(myxMatch[1]) as Record<string, unknown>;
        const pdp = (myx.pdpData || {}) as Record<string, unknown>;
        const brandObj = (pdp.brand || {}) as Record<string, unknown>;
        const name = typeof pdp.name === 'string' ? pdp.name.trim() : '';
        const brand = typeof brandObj.name === 'string' ? brandObj.name.trim() : '';
        if (name) {
          out.title = brand && !name.toLowerCase().startsWith(brand.toLowerCase()) ? `${brand} ${name}` : name;
        }
        const priceObj = (pdp.price || {}) as Record<string, unknown>;
        const disc = priceObj.discounted ?? priceObj.mrp;
        if (typeof disc === 'number' || typeof disc === 'string') {
          out.price = String(disc);
          out.currency = 'INR';
        }
        const mediaObj = (pdp.media || {}) as Record<string, unknown>;
        const albums = Array.isArray(mediaObj.albums) ? (mediaObj.albums as Record<string, unknown>[]) : [];
        const imgs = albums[0] && Array.isArray(albums[0].images) ? (albums[0].images as Record<string, unknown>[]) : [];
        for (const item of imgs.slice(0, 8)) {
          if (item && typeof item.src === 'string' && item.src) {
            if (!out.image) out.image = item.src;
            out.images.push(item.src);
          }
        }
      } catch {
        // ignore parse errors
      }
    }
  }

  // Generic embedded price patterns for Ajio, Meesho, Nykaa, Shopify, etc.
  if (!out.price) {
    const pricePatterns = [
      /"discountedPrice"\s*:\s*(\d+(?:\.\d{1,2})?)/i,
      /"sellingPrice"\s*:\s*(\d+(?:\.\d{1,2})?)/i,
      /"final_price"\s*:\s*(\d+(?:\.\d{1,2})?)/i,
      /"offer_price"\s*:\s*(\d+(?:\.\d{1,2})?)/i,
    ];
    for (const pat of pricePatterns) {
      const m = html.match(pat);
      if (m && m[1]) {
        out.price = m[1];
        break;
      }
    }
  }

  return out;
}

function scanNextDataImages(node: unknown, out: string[], depth = 0): void {
  if (!node || typeof node !== 'object' || depth > 7 || out.length >= 16) return;
  if (Array.isArray(node)) {
    for (const item of node.slice(0, 20)) scanNextDataImages(item, out, depth + 1);
    return;
  }
  const obj = node as Record<string, unknown>;
  for (const [key, val] of Object.entries(obj)) {
    if (out.length >= 16) break;
    if (/^(image|imageUrl|image_url|thumbnail|thumbnailUrl|featuredImage|heroImage|mediaUrl|coverImage)$/i.test(key)) {
      if (typeof val === 'string' && /^https?:\/\//i.test(val)) out.push(val);
      else if (val && typeof val === 'object' && typeof (val as Record<string, unknown>).url === 'string') {
        out.push((val as Record<string, unknown>).url as string);
      }
    } else if (/^images$/i.test(key) && Array.isArray(val)) {
      for (const item of val.slice(0, 8)) {
        if (typeof item === 'string' && /^https?:\/\//i.test(item)) out.push(item);
        else if (item && typeof item === 'object' && typeof (item as Record<string, unknown>).url === 'string') {
          out.push((item as Record<string, unknown>).url as string);
        }
      }
    } else if (val && typeof val === 'object') {
      scanNextDataImages(val, out, depth + 1);
    }
  }
}

function parseBestSrcsetUrl(srcset: string | undefined): string {
  if (!srcset) return '';
  let bestUrl = '';
  let bestScore = -1;
  for (const part of srcset.split(',')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const pieces = trimmed.split(/\s+/);
    const urlPart = pieces[0];
    const descriptor = pieces[1] || '';
    let score = 1;
    const wMatch = descriptor.match(/(\d+)w/i);
    const xMatch = descriptor.match(/([\d.]+)x/i);
    if (wMatch) score = Number(wMatch[1]);
    else if (xMatch) score = Number(xMatch[1]) * 500;
    if (urlPart && score > bestScore) {
      bestScore = score;
      bestUrl = urlPart;
    }
  }
  return bestUrl;
}

function collectImageCandidates(
  $: cheerio.CheerioAPI,
  baseUrl: string,
  storeData: ExtractedFields,
  jsonLd: ExtractedFields,
  titleHint: string
): string[] {
  const isAmazon = /amazon\.|amzn\./i.test(baseUrl);
  const rawQueue: string[] = [];

  const metaImages = [
    $('meta[property="og:image:secure_url"]').attr('content') || '',
    $('meta[property="og:image:url"]').attr('content') || '',
    $('meta[property="og:image"]').attr('content') || '',
    $('meta[name="twitter:image"]').attr('content') || '',
    $('meta[name="twitter:image:src"]').attr('content') || '',
    $('link[rel="image_src"]').attr('href') || '',
    $('meta[itemprop="image"]').attr('content') || '',
  ].filter(Boolean);

  // On Amazon, prefer crisp product gallery images before og:image (which often adds overlay badges)
  if (isAmazon) {
    rawQueue.push(...storeData.images, ...jsonLd.images, ...metaImages);
  } else {
    rawQueue.push(...metaImages, ...storeData.images, ...jsonLd.images);
  }

  // Next.js __NEXT_DATA__ embedded images
  const nextDataRaw = $('script#__NEXT_DATA__').text();
  if (nextDataRaw && nextDataRaw.length < 600000) {
    try {
      const nextJson = JSON.parse(nextDataRaw) as unknown;
      const nextImgs: string[] = [];
      scanNextDataImages(nextJson, nextImgs);
      rawQueue.push(...nextImgs);
    } catch {
      // ignore malformed __NEXT_DATA__
    }
  }

  // Scored fallback scan of <img> and <source> tags
  const titleWords = titleHint
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 4)
    .slice(0, 6);

  const scoredDom: { url: string; score: number }[] = [];
  $('img, picture source').each((_i, el) => {
    const $el = $(el);
    if ($el.closest('header nav, footer, .nav-sprite, #nav-belt').length > 0) return;

    const candidate =
      $el.attr('data-old-hires') ||
      $el.attr('data-zoom-image') ||
      $el.attr('data-hi-res-src') ||
      parseBestSrcsetUrl($el.attr('srcset')) ||
      parseBestSrcsetUrl($el.attr('data-srcset')) ||
      $el.attr('data-src') ||
      $el.attr('data-lazy-src') ||
      $el.attr('data-original') ||
      $el.attr('src') ||
      '';
    if (!candidate) return;

    const wAttr = Number($el.attr('width') || 0);
    const hAttr = Number($el.attr('height') || 0);
    if ((wAttr > 0 && wAttr < 80) || (hAttr > 0 && hAttr < 80)) return;

    let score = 0;
    if ($el.closest('main, article, [role="main"]').length > 0) score += 20;
    if (wAttr >= 400 || hAttr >= 400) score += 30;
    else if (wAttr >= 200 || hAttr >= 200) score += 15;
    if (/product|hero|gallery|main|featured|cover/i.test(($el.attr('class') || '') + ' ' + ($el.attr('id') || ''))) {
      score += 20;
    }
    const alt = ($el.attr('alt') || '').toLowerCase();
    for (const word of titleWords) {
      if (alt.includes(word)) score += 8;
    }
    if (score >= 0) scoredDom.push({ url: candidate, score });
  });

  scoredDom.sort((a, b) => b.score - a.score);
  for (const item of scoredDom.slice(0, 12)) {
    rawQueue.push(item.url);
  }

  const seen = new Set<string>();
  const deduped: string[] = [];
  for (const raw of rawQueue) {
    const normalized = normalizeProductImageUrl(raw, baseUrl);
    if (!normalized || isLikelyBadImageUrl(normalized)) continue;
    const key = canonicalImageDedupKey(normalized);
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(normalized);
    if (deduped.length >= 8) break;
  }

  return deduped;
}

async function tryYouTubeOEmbed(parsed: URL, deadlineAt: number): Promise<ExtractedFields | null> {
  const host = parsed.hostname.toLowerCase();
  if (!/(?:^|\.)youtube\.com$|(?:^|\.)youtu\.be$/i.test(host)) return null;
  const timeoutMs = remainingBudgetMs(deadlineAt, 5_000);
  if (timeoutMs < 400) return null;
  try {
    const endpoint = `https://www.youtube.com/oembed?url=${encodeURIComponent(parsed.toString())}&format=json`;
    const target = await resolveValidatedTarget(endpoint);
    const res = await pinnedHttpGet(target, {
      headers: {
        'User-Agent': FETCH_PROFILES.chrome.userAgent,
        Accept: 'application/json',
      },
      timeoutMs,
      maxBytes: 256_000,
      decompress: true,
    });
    if (res.status < 200 || res.status >= 300 || res.tooLarge) return null;
    const data = JSON.parse(res.body.toString('utf8')) as {
      title?: string;
      thumbnail_url?: string;
      author_name?: string;
    };
    if (!data.title) return null;
    const img = normalizeProductImageUrl(data.thumbnail_url, 'https://www.youtube.com');
    return {
      title: data.title.trim().slice(0, 200),
      image: img,
      images: img ? [img] : [],
      price: '',
      currency: '',
      description: data.author_name ? `Video by ${data.author_name}` : '',
    };
  } catch {
    return null;
  }
}

function isHumanReadableSearchTitle(raw: string): boolean {
  const clean = raw.replace(/\s+/g, ' ').trim();
  if (!clean || clean.length < 5) return false;
  // Reject bare Amazon ASINs, Flipkart ITM IDs, or opaque numeric/alphanumeric IDs
  if (/^B0[A-Z0-9]{8}$/i.test(clean)) return false;
  if (/^itm[a-z0-9]{8,}$/i.test(clean)) return false;
  if (/^\d+$/.test(clean)) return false;
  const words = clean.split(/\s+/).filter((w) => /[a-z]{2,}/i.test(w));
  return words.length >= 2 || clean.length >= 10;
}

function getPreferredCdnPattern(hostname: string): RegExp | null {
  const h = hostname.toLowerCase();
  if (/amazon\.|amzn\./i.test(h)) return /media-amazon\.com|ssl-images-amazon\.com/i;
  if (/flipkart\./i.test(h)) return /flixcart\.com/i;
  if (/myntra\./i.test(h)) return /myntassets\.com/i;
  if (/ajio\./i.test(h)) return /assets\.ajio\.com|ajio\.com/i;
  if (/meesho\./i.test(h)) return /images\.meesho\.com/i;
  if (/nykaa\./i.test(h)) return /nykaa\.com|nykaafashion\.com/i;
  if (/nike\./i.test(h)) return /static\.nike\.com/i;
  if (/apple\./i.test(h)) return /storeimages\.cdn-apple\.com|apple\.com/i;
  if (/ikea\./i.test(h)) return /ikea\.com/i;
  return null;
}

function decodeHtmlEntityBasic(raw: string): string {
  return raw
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#x2F;/gi, '/')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>');
}

async function searchProductImagesViaBing(
  queryText: string,
  storeHostname: string,
  storeLabel: string,
  deadlineAt: number
): Promise<string[]> {
  const cleanQuery = queryText.replace(/\s+/g, ' ').trim().slice(0, 120);
  if (!isHumanReadableSearchTitle(cleanQuery)) return [];

  const timeoutMs = remainingBudgetMs(deadlineAt, 6_000);
  if (timeoutMs < 400) return [];

  const qWithStore = storeLabel && !cleanQuery.toLowerCase().includes(storeLabel.toLowerCase().split(' ')[0])
    ? `${cleanQuery} ${storeLabel}`
    : cleanQuery;
  const searchUrl = `https://www.bing.com/images/search?q=${encodeURIComponent(qWithStore)}&form=HDRSC2&first=1`;

  try {
    const target = await resolveValidatedTarget(searchUrl);
    const res = await pinnedHttpGet(target, {
      timeoutMs,
      maxBytes: 1_500_000,
      truncateAtMax: true,
      decompress: true,
      headers: {
        'User-Agent': FETCH_PROFILES.chrome.userAgent,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-IN,en-US;q=0.9,en;q=0.8',
      },
    });
    if (res.status < 200 || res.status >= 300) return [];
    const html = res.body.toString('utf8').slice(0, 1_500_000);
    const rawMatches: string[] = [];
    const regex = /murl&quot;:&quot;(https?:\/\/[^&]+)&quot;/gi;
    let m: RegExpExecArray | null;
    while ((m = regex.exec(html)) !== null && rawMatches.length < 40) {
      if (m[1]) rawMatches.push(decodeHtmlEntityBasic(m[1]));
    }
    if (rawMatches.length === 0) return [];

    const preferredRe = getPreferredCdnPattern(storeHostname);
    const preferred: string[] = [];
    const general: string[] = [];
    const seen = new Set<string>();

    for (const candidate of rawMatches) {
      const normalized = normalizeProductImageUrl(candidate, `https://${storeHostname}`);
      if (!normalized || isLikelyBadImageUrl(normalized)) continue;
      // Skip common noisy stock/wallpaper domains
      if (/shutterstock|gettyimages|istockphoto|alamy|depositphotos|dreamstime|123rf|vecteezy|pinimg\.com\/75x/i.test(normalized)) {
        continue;
      }
      const key = canonicalImageDedupKey(normalized);
      if (seen.has(key)) continue;
      seen.add(key);
      if (preferredRe && preferredRe.test(normalized)) {
        preferred.push(normalized);
      } else {
        general.push(normalized);
      }
    }

    return [...preferred, ...general].slice(0, 8);
  } catch {
    return [];
  }
}

async function fetchWithSafeRedirects(
  startUrl: string,
  profile: FetchProfile,
  deadlineAt: number
): Promise<{ html: string; finalUrl: string; ok: boolean; status: number }> {
  let currentUrl = startUrl;
  for (let hop = 0; hop < 6; hop++) {
    const hopTimeoutMs = remainingBudgetMs(deadlineAt, METADATA_PROFILE_TIMEOUT_MS);
    if (hopTimeoutMs < 400) {
      return { html: '', finalUrl: currentUrl, ok: false, status: 504 };
    }
    const target = await resolveValidatedTarget(currentUrl);
    const headers: Record<string, string> = profile.isBot
      ? {
          'User-Agent': profile.userAgent,
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-IN,en-US;q=0.9,en;q=0.8',
        }
      : {
          'User-Agent': profile.userAgent,
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
          'Accept-Language': 'en-IN,en-US;q=0.9,en;q=0.8',
          'Cache-Control': 'no-cache',
          'Upgrade-Insecure-Requests': '1',
          'Sec-Fetch-Dest': 'document',
          'Sec-Fetch-Mode': 'navigate',
          'Sec-Fetch-Site': 'none',
        };

    const response = await pinnedHttpGet(target, {
      headers,
      timeoutMs: hopTimeoutMs,
      maxBytes: 2_000_000,
      truncateAtMax: true,
      decompress: true,
    });

    if (response.status >= 300 && response.status < 400) {
      const location = getHeaderString(response.headers, 'location');
      if (!location) {
        return { html: '', finalUrl: target.url.toString(), ok: false, status: response.status };
      }
      currentUrl = new URL(location, target.url).toString();
      continue;
    }

    if (response.status < 200 || response.status >= 300) {
      return { html: '', finalUrl: target.url.toString(), ok: false, status: response.status };
    }

    const contentType = getHeaderString(response.headers, 'content-type').toLowerCase();
    if (
      contentType &&
      !contentType.includes('text/html') &&
      !contentType.includes('application/xhtml')
    ) {
      return { html: '', finalUrl: target.url.toString(), ok: false, status: response.status };
    }

    const html = new TextDecoder('utf-8', { fatal: false }).decode(response.body);
    return { html, finalUrl: target.url.toString(), ok: true, status: response.status };
  }
  return { html: '', finalUrl: currentUrl, ok: false, status: 310 };
}

function parseFetchedHtmlMetadata(html: string, finalUrl: string, initialStore: { source: string; currency: string }) {
  let finalParsed: URL;
  try {
    finalParsed = new URL(finalUrl);
  } catch {
    finalParsed = new URL('https://example.com');
  }
  const finalStore = inferStoreInfo(finalParsed);
  const $ = cheerio.load(html);
  const rawPageTitle = $('title').first().text() || '';
  if (isBlockedPage(rawPageTitle, html)) {
    return null;
  }

  const jsonLd = extractFromJsonLd($);
  const storeData = extractStoreSpecificData($, html, finalParsed.hostname);

  const rawTitle =
    storeData.title ||
    $('meta[property="og:title"]').attr('content') ||
    $('meta[name="twitter:title"]').attr('content') ||
    $('meta[itemprop="name"]').attr('content') ||
    jsonLd.title ||
    rawPageTitle ||
    '';

  const siteName =
    $('meta[property="og:site_name"]').attr('content') ||
    finalStore.source ||
    initialStore.source;

  const cleanedTitle = cleanPageTitle(rawTitle, siteName);
  const imageCandidates = collectImageCandidates($, finalParsed.toString(), storeData, jsonLd, cleanedTitle || rawTitle);

  const metaPrice =
    storeData.price ||
    $('meta[property="product:price:amount"]').attr('content') ||
    $('meta[property="og:price:amount"]').attr('content') ||
    $('meta[itemprop="price"]').attr('content') ||
    $('meta[name="twitter:data1"]').attr('content') ||
    jsonLd.price ||
    '';

  const metaCurrency =
    storeData.currency ||
    $('meta[property="product:price:currency"]').attr('content') ||
    $('meta[property="og:price:currency"]').attr('content') ||
    $('meta[itemprop="priceCurrency"]').attr('content') ||
    jsonLd.currency ||
    finalStore.currency ||
    '';

  const description =
    storeData.description ||
    $('meta[property="og:description"]').attr('content') ||
    $('meta[name="description"]').attr('content') ||
    jsonLd.description ||
    '';

  let cleanPrice = metaPrice.replace(/[^\d.,]/g, '').trim();
  let cleanCurrency = metaCurrency.trim().toUpperCase();

  if (!cleanPrice) {
    const parsedFromMeta = extractPriceAndCurrencyFromText(
      $('meta[name="twitter:data1"]').attr('content') || ''
    );
    if (parsedFromMeta.price) {
      cleanPrice = parsedFromMeta.price;
      cleanCurrency = cleanCurrency || parsedFromMeta.currency;
    }
  }

  const isNonCommerceHost =
    /(?:^|\.)(?:wikipedia\.org|wikimedia\.org|github\.com|gitlab\.com|stackoverflow\.com|reddit\.com|medium\.com|substack\.com|notion\.so|docs\.|mdn\.)/i.test(
      finalParsed.hostname
    );

  if (!cleanPrice && !isNonCommerceHost) {
    const bodySample = $('body').text().slice(0, 8000);
    const fromBody = extractPriceAndCurrencyFromText(bodySample);
    if (fromBody.price) {
      cleanPrice = fromBody.price;
      cleanCurrency = cleanCurrency || fromBody.currency;
    }
  }

  const methodParts = ['Local Cheerio'];
  if (storeData.parserUsed) methodParts.push(storeData.parserUsed);
  if (jsonLd.title || jsonLd.image || jsonLd.price) methodParts.push('JSON-LD');
  if (imageCandidates.length > 0 && !storeData.parserUsed) methodParts.push('OpenGraph / DOM');

  return {
    finalParsed,
    finalStore,
    siteName,
    cleanedTitle,
    imageCandidates,
    cleanPrice,
    cleanCurrency,
    description,
    methodParts,
  };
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
      const deadlineAt = Date.now() + METADATA_TOTAL_BUDGET_MS;
      const rawInput = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
      const titleHint = typeof req.body?.titleHint === 'string' ? req.body.titleHint.trim().slice(0, 160) : '';
      if (!rawInput || rawInput.length > 2000) {
        sendApiError(res, 400, 'Please provide a valid URL under 2000 characters.', 'invalid_url');
        return;
      }

      const normalizedInput = extractFirstUrlFromInput(rawInput);

      let parsedInitial: URL;
      try {
        const initialTarget = await resolveValidatedTarget(normalizedInput);
        parsedInitial = initialTarget.url;
      } catch (err) {
        sendApiError(res, 400, toSafeUrlValidationMessage(err), 'invalid_url');
        return;
      }

      const initialStore = inferStoreInfo(parsedInitial);

      // Fast path for YouTube via official oEmbed
      const ytData = await tryYouTubeOEmbed(parsedInitial, deadlineAt);
      if (ytData && ytData.title) {
        res.json({
          ok: true,
          manualRequired: false,
          previewSource: 'oembed',
          extractionMethod: 'Official YouTube oEmbed (no API key)',
          url: parsedInitial.toString().slice(0, 1000),
          source: 'YouTube',
          title: ytData.title,
          imageUrl: ytData.image,
          imageCandidates: ytData.images,
          price: '',
          currency: '',
          description: ytData.description,
        });
        return;
      }

      const profiles = getFetchProfilesForHost(parsedInitial.hostname);
      let lastFinalUrl = parsedInitial.toString();
      let bestParsed: ReturnType<typeof parseFetchedHtmlMetadata> = null;
      let bestProfileLabel = '';
      let hadBlockedPage = false;

      try {
        for (const profile of profiles) {
          // Reserve time for Bing image fallback so stalled stores never exhaust the entire budget
          if (deadlineAt - Date.now() <= METADATA_BING_RESERVE_MS) {
            break;
          }
          const attempt = await fetchWithSafeRedirects(parsedInitial.toString(), profile, deadlineAt);
          if (attempt.finalUrl) lastFinalUrl = attempt.finalUrl;

          if (attempt.ok && attempt.html) {
            const parsedMeta = parseFetchedHtmlMetadata(attempt.html, attempt.finalUrl, initialStore);
            if (parsedMeta) {
              // Best case: real title AND at least one clean image candidate
              if (parsedMeta.cleanedTitle && parsedMeta.imageCandidates.length > 0) {
                bestParsed = parsedMeta;
                bestProfileLabel = profile.label;
                break;
              }
              // Keep partial result while trying next profile for richer data / images
              if (
                !bestParsed ||
                (parsedMeta.imageCandidates.length > bestParsed.imageCandidates.length) ||
                (!bestParsed.cleanedTitle && parsedMeta.cleanedTitle)
              ) {
                bestParsed = parsedMeta;
                bestProfileLabel = profile.label;
              }
              // If we already have a title and no image, keep trying up to remaining bot/browser profiles
              continue;
            } else {
              hadBlockedPage = true;
            }
          }
          // Only abort early on hard HTTP errors like 404/410
          if (attempt.status === 404 || attempt.status === 410 || attempt.status === 504) {
            break;
          }
        }
      } catch {
        // Fall through cleanly to URL-slug fallback
      }

      let finalParsed = parsedInitial;
      try {
        finalParsed = new URL(bestParsed?.finalParsed.toString() || lastFinalUrl || parsedInitial.toString());
      } catch {
        finalParsed = parsedInitial;
      }
      const finalStore = inferStoreInfo(finalParsed);
      const slugTitle = cleanSlugTitleFromUrl(finalParsed);

      const searchCandidateTitle = titleHint || bestParsed?.cleanedTitle || slugTitle;
      const storeDisplay =
        (bestParsed?.siteName || '').replace(/\s+/g, ' ').trim().slice(0, 120) ||
        finalStore.source ||
        initialStore.source;

      if (!bestParsed) {
        let fallbackImages: string[] = [];
        if (isHumanReadableSearchTitle(searchCandidateTitle)) {
          fallbackImages = await searchProductImagesViaBing(
            searchCandidateTitle,
            finalParsed.hostname,
            finalStore.source || initialStore.source,
            deadlineAt
          );
        }

        if (fallbackImages.length > 0) {
          res.json({
            ok: true,
            manualRequired: false,
            previewSource: 'live',
            extractionMethod: `Bing Image Search Fallback (${hadBlockedPage ? 'site captcha bypass' : 'direct fetch blocked'})`,
            url: finalParsed.toString().slice(0, 1000),
            source: storeDisplay,
            title: titleHint || slugTitle,
            imageUrl: fallbackImages[0],
            imageCandidates: fallbackImages,
            price: '',
            currency: finalStore.currency || initialStore.currency || '',
            description: '',
            reason: `${storeDisplay || 'This store'} blocked direct preview — found ${fallbackImages.length} matching product images automatically. Pick your favorite or click the preview box to upload.`,
          });
          return;
        }

        const reason = isHumanReadableSearchTitle(searchCandidateTitle)
          ? `${storeDisplay || 'This website'} blocked server previews. Click the image box to upload your own image.`
          : `Type the product name in Title and click Fetch to auto-find product images, or click the image box to upload.`;
        res.json({
          ok: Boolean(slugTitle),
          manualRequired: true,
          previewSource: 'blocked',
          extractionMethod: hadBlockedPage
            ? 'URL Slug Fallback (site returned security/captcha check)'
            : 'URL Slug Fallback (site blocked datacenter fetch)',
          url: finalParsed.toString().slice(0, 1000),
          source: storeDisplay,
          title: titleHint || slugTitle,
          imageUrl: '',
          imageCandidates: [],
          price: '',
          currency: finalStore.currency || initialStore.currency || '',
          description: '',
          reason,
        });
        return;
      }

      const finalTitle = bestParsed.cleanedTitle || titleHint || slugTitle;
      const finalSource = storeDisplay;
      let finalImages = bestParsed.imageCandidates;
      let extractionMethod = `${bestParsed.methodParts.join(' + ')} (${bestProfileLabel})`;

      if (finalImages.length === 0 && isHumanReadableSearchTitle(finalTitle)) {
        const bingFallback = await searchProductImagesViaBing(
          finalTitle,
          finalParsed.hostname,
          finalSource,
          deadlineAt
        );
        if (bingFallback.length > 0) {
          finalImages = bingFallback;
          extractionMethod = `${extractionMethod} + Bing Image Search Fallback`;
        }
      }

      if (!finalTitle) {
        res.json({
          ok: finalImages.length > 0,
          manualRequired: finalImages.length === 0,
          previewSource: finalImages.length > 0 ? 'live' : 'slug',
          extractionMethod,
          url: finalParsed.toString().slice(0, 1000),
          source: finalSource,
          title: '',
          imageUrl: finalImages[0] || '',
          imageCandidates: finalImages,
          price: bestParsed.cleanPrice.slice(0, 40),
          currency: (bestParsed.cleanCurrency || (bestParsed.cleanPrice ? finalStore.currency || 'INR' : '')).slice(0, 12),
          description: bestParsed.description.replace(/\s+/g, ' ').trim().slice(0, 500),
          reason: `Limited preview data from ${finalSource}. Add a title or click the image box to upload media.`,
        });
        return;
      }

      const hasImage = finalImages.length > 0;
      const reason = !bestParsed.cleanedTitle
        ? 'Preview was limited — title inferred from the link. Pick an image or click the image box to upload.'
        : !hasImage
        ? `${finalSource} didn't expose a preview image — click the image box to upload.`
        : undefined;

      res.json({
        ok: Boolean(bestParsed.cleanedTitle || hasImage),
        manualRequired: !bestParsed.cleanedTitle && !hasImage,
        previewSource: bestParsed.cleanedTitle || hasImage ? 'live' : 'slug',
        extractionMethod,
        url: finalParsed.toString().slice(0, 1000),
        source: finalSource,
        title: finalTitle,
        imageUrl: finalImages[0] || '',
        imageCandidates: finalImages,
        price: bestParsed.cleanPrice.slice(0, 40),
        currency: (bestParsed.cleanCurrency || (bestParsed.cleanPrice ? finalStore.currency || 'INR' : '')).slice(0, 12),
        description: bestParsed.description.replace(/\s+/g, ' ').trim().slice(0, 500),
        reason,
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
