import 'dotenv/config';
import express from 'express';
import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as cheerio from 'cheerio';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const UPLOADS_DIR = path.resolve(__dirname, 'uploads');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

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

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const normalized = ip.toLowerCase();
    if (
      normalized === '::' ||
      normalized === '::1' ||
      normalized.startsWith('fc') ||
      normalized.startsWith('fd') ||
      normalized.startsWith('fe80') ||
      normalized.startsWith('::ffff:')
    ) {
      if (normalized.startsWith('::ffff:')) {
        const mapped = normalized.slice(7);
        if (net.isIPv4(mapped)) return isPrivateIp(mapped);
      }
      return true;
    }
    return false;
  }
  return true;
}

async function assertSafeExternalUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid URL format.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http and https links are supported.');
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    throw new Error('Local or internal hostnames are not allowed.');
  }

  if (net.isIP(host)) {
    if (isPrivateIp(host)) {
      throw new Error('Private IP addresses are not allowed.');
    }
    return parsed;
  }

  const records = await dns.lookup(host, { all: true });
  if (!records || records.length === 0) {
    throw new Error('Could not resolve host.');
  }
  for (const rec of records) {
    if (isPrivateIp(rec.address)) {
      throw new Error('Resolved IP is private or restricted.');
    }
  }

  return parsed;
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

async function tryYouTubeOEmbed(parsed: URL): Promise<ExtractedFields | null> {
  const host = parsed.hostname.toLowerCase();
  if (!/(?:^|\.)youtube\.com$|(?:^|\.)youtu\.be$/i.test(host)) return null;
  try {
    const endpoint = `https://www.youtube.com/oembed?url=${encodeURIComponent(parsed.toString())}&format=json`;
    const res = await fetch(endpoint, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const data = (await res.json()) as { title?: string; thumbnail_url?: string; author_name?: string };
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
  storeLabel: string
): Promise<string[]> {
  const cleanQuery = queryText.replace(/\s+/g, ' ').trim().slice(0, 120);
  if (!isHumanReadableSearchTitle(cleanQuery)) return [];

  const qWithStore = storeLabel && !cleanQuery.toLowerCase().includes(storeLabel.toLowerCase().split(' ')[0])
    ? `${cleanQuery} ${storeLabel}`
    : cleanQuery;
  const searchUrl = `https://www.bing.com/images/search?q=${encodeURIComponent(qWithStore)}&form=HDRSC2&first=1`;

  try {
    const res = await fetch(searchUrl, {
      method: 'GET',
      signal: AbortSignal.timeout(8000),
      headers: {
        'User-Agent': FETCH_PROFILES.chrome.userAgent,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-IN,en-US;q=0.9,en;q=0.8',
      },
    });
    if (!res.ok) return [];
    const html = (await res.text()).slice(0, 1_500_000);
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
  profile: FetchProfile
): Promise<{ html: string; finalUrl: string; ok: boolean; status: number }> {
  let currentUrl = startUrl;
  for (let hop = 0; hop < 8; hop++) {
    const validated = await assertSafeExternalUrl(currentUrl);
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

    const response = await fetch(validated.toString(), {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(8500),
      headers,
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) {
        return { html: '', finalUrl: validated.toString(), ok: false, status: response.status };
      }
      currentUrl = new URL(location, validated).toString();
      continue;
    }

    if (!response.ok) {
      return { html: '', finalUrl: validated.toString(), ok: false, status: response.status };
    }

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    if (
      contentType &&
      !contentType.includes('text/html') &&
      !contentType.includes('application/xhtml')
    ) {
      return { html: '', finalUrl: validated.toString(), ok: false, status: response.status };
    }

    const reader = response.body?.getReader();
    if (!reader) {
      const text = await response.text();
      return { html: text.slice(0, 2_000_000), finalUrl: validated.toString(), ok: true, status: response.status };
    }

    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    const maxBytes = 2_000_000;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        totalBytes += value.byteLength;
        chunks.push(value);
        if (totalBytes >= maxBytes) {
          await reader.cancel();
          break;
        }
      }
    }
    const decoder = new TextDecoder('utf-8', { fatal: false });
    const html = decoder.decode(Buffer.concat(chunks));
    return { html, finalUrl: validated.toString(), ok: true, status: response.status };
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

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  // SSRF-safe image proxy fallback for hotlink-protected external images
  app.get('/api/proxy-image', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl || rawUrl.length > 2000) {
      res.status(400).send('Invalid image URL.');
      return;
    }

    let currentUrl = rawUrl;
    try {
      for (let hop = 0; hop < 5; hop++) {
        const validated = await assertSafeExternalUrl(currentUrl);
        const upstream = await fetch(validated.toString(), {
          method: 'GET',
          redirect: 'manual',
          signal: AbortSignal.timeout(8000),
          headers: {
            'User-Agent': FETCH_PROFILES.chrome.userAgent,
            Accept: 'image/avif,image/webp,image/png,image/jpeg,image/gif,*/*;q=0.5',
            Referer: `${validated.protocol}//${validated.hostname}/`,
          },
        });

        if (upstream.status >= 300 && upstream.status < 400) {
          const location = upstream.headers.get('location');
          if (!location) {
            res.status(502).send('Redirect missing location.');
            return;
          }
          currentUrl = new URL(location, validated).toString();
          continue;
        }

        if (!upstream.ok) {
          res.status(upstream.status >= 400 && upstream.status < 500 ? 404 : 502).send('Upstream image unavailable.');
          return;
        }

        const contentType = (upstream.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
        if (!contentType.startsWith('image/') || contentType === 'image/svg+xml') {
          res.status(415).send('Unsupported image content type.');
          return;
        }

        const maxBytes = 5 * 1024 * 1024;
        const reader = upstream.body?.getReader();
        if (!reader) {
          const buf = Buffer.from(await upstream.arrayBuffer());
          if (buf.length > maxBytes) {
            res.status(413).send('Image too large.');
            return;
          }
          res.setHeader('Content-Type', contentType);
          res.setHeader('X-Content-Type-Options', 'nosniff');
          res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
          res.setHeader('Cache-Control', 'public, max-age=86400');
          res.send(buf);
          return;
        }

        const chunks: Uint8Array[] = [];
        let total = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            total += value.byteLength;
            if (total > maxBytes) {
              await reader.cancel();
              res.status(413).send('Image too large.');
              return;
            }
            chunks.push(value);
          }
        }
        res.setHeader('Content-Type', contentType);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
        res.setHeader('Cache-Control', 'public, max-age=86400');
        res.send(Buffer.concat(chunks));
        return;
      }
      res.status(502).send('Too many redirects.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Invalid URL.';
      const status = /private|local|invalid|http/i.test(msg) ? 400 : 502;
      res.status(status).send(msg);
    }
  });

  // Direct local media upload with strict magic-byte validation (no SVG/HTML/JS)
  app.post('/api/upload-media', express.json({ limit: '16mb' }), (req, res) => {
    const rawDataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl.trim() : '';
    const match = rawDataUrl.match(
      /^data:(image\/(?:png|jpeg|jpg|webp|gif|avif)|video\/(?:mp4|webm)|audio\/(?:mpeg|mp3|wav|x-wav|ogg|mp4|x-m4a|aac)|application\/pdf|text\/plain);base64,([A-Za-z0-9+/=\s]+)$/i
    );
    if (!match) {
      res.status(400).json({
        error:
          'Supported formats: PNG, JPG, WebP, GIF, AVIF images; MP4, WebM videos; MP3, WAV, OGG, M4A audio; PDF or TXT files.',
      });
      return;
    }

    const declaredMime = match[1].toLowerCase();
    const base64Body = match[2].replace(/\s+/g, '');
    const buf = Buffer.from(base64Body, 'base64');
    const maxBytes = 10 * 1024 * 1024;
    if (buf.length === 0 || buf.length > maxBytes) {
      res.status(400).json({ error: 'File must be non-empty and under 10 MB.' });
      return;
    }

    const detected = detectMediaMagicBytes(buf, declaredMime);
    if (!detected) {
      res.status(400).json({ error: 'File content does not match a valid supported format.' });
      return;
    }

    const filename = `med_${crypto.randomBytes(12).toString('hex')}.${detected.ext}`;
    const targetPath = path.resolve(UPLOADS_DIR, filename);
    if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(400).json({ error: 'Invalid destination path.' });
      return;
    }

    try {
      fs.writeFileSync(targetPath, buf);
      res.json({
        url: `/api/media/${filename}`,
        mimeType: detected.mimeType,
        mediaKind: detected.mediaKind,
        size: buf.length,
      });
    } catch {
      res.status(500).json({ error: 'Failed to store uploaded media.' });
    }
  });

  app.get('/api/media/:filename', (req, res) => {
    const filename = String(req.params.filename || '');
    const match = filename.match(SAFE_MEDIA_FILENAME_RE);
    if (!match) {
      res.status(404).send('Not found.');
      return;
    }
    const ext = match[1].toLowerCase();
    const mime = ALLOWED_MEDIA_EXT_MIME[ext];
    if (!mime) {
      res.status(404).send('Not found.');
      return;
    }
    const resolved = path.resolve(UPLOADS_DIR, filename);
    if (!resolved.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).send('Not found.');
      return;
    }
    res.setHeader('Content-Type', mime);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (ext === 'txt' || ext === 'pdf') {
      res.setHeader('Content-Disposition', 'attachment');
    }
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.sendFile(resolved);
  });

  app.post('/api/extract-metadata', express.json({ limit: '64kb' }), async (req, res) => {
    const rawInput = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    const titleHint = typeof req.body?.titleHint === 'string' ? req.body.titleHint.trim().slice(0, 160) : '';
    if (!rawInput || rawInput.length > 2000) {
      res.status(400).json({ error: 'Please provide a valid URL under 2000 characters.' });
      return;
    }

    const normalizedInput = extractFirstUrlFromInput(rawInput);

    let parsedInitial: URL;
    try {
      parsedInitial = await assertSafeExternalUrl(normalizedInput);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Invalid or disallowed URL.',
      });
      return;
    }

    const initialStore = inferStoreInfo(parsedInitial);

    // Fast path for YouTube via official oEmbed
    const ytData = await tryYouTubeOEmbed(parsedInitial);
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
        const attempt = await fetchWithSafeRedirects(parsedInitial.toString(), profile);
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
        if (attempt.status === 404 || attempt.status === 410) {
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
          finalStore.source || initialStore.source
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
        finalSource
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
  });

  // Explicit JSON 404 for unknown /api routes so they never return SPA HTML
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  if (!IS_PROD) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`WishLoop server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
