import dns from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import zlib from 'node:zlib';
import * as cheerio from 'cheerio';
import { decode as heDecode } from 'he';
import ogsLite from 'open-graph-scraper-lite';

export const METADATA_TOTAL_BUDGET_MS = 13_500;
export const METADATA_PROFILE_TIMEOUT_MS = 4_500;
export const METADATA_BING_RESERVE_MS = 3_500;

export function remainingBudgetMs(deadlineAt: number, capMs: number): number {
  const left = deadlineAt - Date.now();
  if (left <= 0) return 0;
  return Math.min(capMs, left);
}

export function decodeHtmlEntities(raw: string | undefined | null): string {
  if (!raw) return '';
  try {
    return heDecode(raw);
  } catch {
    return raw
      .replace(/&amp;/gi, '&')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'")
      .replace(/&#x2F;/gi, '/')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>');
  }
}

export function toSafeUrlValidationMessage(err: unknown): string {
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

export interface FetchProfile {
  label: string;
  userAgent: string;
  isBot: boolean;
}

export const FETCH_PROFILES: Record<string, FetchProfile> = {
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

export function getFetchProfilesForHost(hostname: string): FetchProfile[] {
  const lower = hostname.toLowerCase();
  if (
    /(?:^|\.)amazon\.|(?:^|\.)amzn\.|wikipedia\.org$|nykaa\.com$|nykaafashion\.com$|walmart\.com$|target\.com$|bestbuy\.com$|ebay\.|etsy\.com$|reddit\.com$/i.test(
      lower
    )
  ) {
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

export const KNOWN_STORE_NAMES: [RegExp, string, string][] = [
  // Global & Indian E-Commerce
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
  [/(?:^|\.)puma\.com$/i, 'Puma', ''],
  [/(?:^|\.)apple\.com$/i, 'Apple', ''],
  [/(?:^|\.)samsung\.com$/i, 'Samsung', ''],
  [/(?:^|\.)sony\./i, 'Sony', ''],
  [/(?:^|\.)target\.com$/i, 'Target', 'USD'],
  [/(?:^|\.)walmart\.com$/i, 'Walmart', 'USD'],
  [/(?:^|\.)bestbuy\.com$/i, 'Best Buy', 'USD'],
  [/(?:^|\.)ebay\./i, 'eBay', ''],
  [/(?:^|\.)etsy\.com$/i, 'Etsy', ''],
  [/(?:^|\.)zara\.com$/i, 'Zara', ''],
  [/(?:^|\.)hm\.com$/i, 'H&M', ''],
  [/(?:^|\.)uniqlo\.com$/i, 'Uniqlo', ''],
  [/(?:^|\.)decathlon\./i, 'Decathlon', ''],
  [/(?:^|\.)sephora\.com$/i, 'Sephora', 'USD'],
  [/(?:^|\.)boat-lifestyle\.com$/i, 'boAt', 'INR'],
  [/(?:^|\.)noise\.in$|(?:^|\.)gonoise\.com$/i, 'Noise', 'INR'],
  [/(?:^|\.)bewakoof\.com$/i, 'Bewakoof', 'INR'],
  // Video, Audio & Media
  [/(?:^|\.)youtube\.com$|(?:^|\.)youtu\.be$/i, 'YouTube', ''],
  [/(?:^|\.)vimeo\.com$/i, 'Vimeo', ''],
  [/(?:^|\.)spotify\.com$/i, 'Spotify', ''],
  [/(?:^|\.)soundcloud\.com$/i, 'SoundCloud', ''],
  [/(?:^|\.)tiktok\.com$/i, 'TikTok', ''],
  [/(?:^|\.)flickr\.com$|(?:^|\.)flic\.kr$/i, 'Flickr', ''],
  [/(?:^|\.)imdb\.com$/i, 'IMDb', ''],
  [/(?:^|\.)goodreads\.com$/i, 'Goodreads', ''],
  [/(?:^|\.)steampowered\.com$|(?:^|\.)store\.steampowered\.com$/i, 'Steam', ''],
  // Dev, Docs & Knowledge
  [/(?:^|\.)github\.com$/i, 'GitHub', ''],
  [/(?:^|\.)gitlab\.com$/i, 'GitLab', ''],
  [/(?:^|\.)npmjs\.com$/i, 'npm', ''],
  [/(?:^|\.)pypi\.org$/i, 'PyPI', ''],
  [/(?:^|\.)stackoverflow\.com$/i, 'Stack Overflow', ''],
  [/(?:^|\.)developer\.mozilla\.org$/i, 'MDN Web Docs', ''],
  [/(?:^|\.)codepen\.io$/i, 'CodePen', ''],
  [/(?:^|\.)huggingface\.co$/i, 'Hugging Face', ''],
  [/(?:^|\.)wikipedia\.org$/i, 'Wikipedia', ''],
  [/(?:^|\.)reddit\.com$/i, 'Reddit', ''],
  [/(?:^|\.)medium\.com$/i, 'Medium', ''],
  [/(?:^|\.)substack\.com$/i, 'Substack', ''],
  [/(?:^|\.)dev\.to$/i, 'DEV Community', ''],
  [/(?:^|\.)news\.ycombinator\.com$/i, 'Hacker News', ''],
  // News & Tech Editorial
  [/(?:^|\.)bbc\.com$|(?:^|\.)bbc\.co\.uk$/i, 'BBC', ''],
  [/(?:^|\.)theverge\.com$/i, 'The Verge', ''],
  [/(?:^|\.)techcrunch\.com$/i, 'TechCrunch', ''],
  [/(?:^|\.)wired\.com$/i, 'Wired', ''],
  [/(?:^|\.)arstechnica\.com$/i, 'Ars Technica', ''],
  // Travel & Design
  [/(?:^|\.)airbnb\./i, 'Airbnb', ''],
  [/(?:^|\.)booking\.com$/i, 'Booking.com', ''],
  [/(?:^|\.)tripadvisor\./i, 'TripAdvisor', ''],
  [/(?:^|\.)figma\.com$/i, 'Figma', ''],
  [/(?:^|\.)notion\.so$|(?:^|\.)notion\.site$/i, 'Notion', ''],
  [/(?:^|\.)producthunt\.com$/i, 'Product Hunt', ''],
  [/(?:^|\.)pinterest\./i, 'Pinterest', ''],
  [/(?:^|\.)behance\.net$/i, 'Behance', ''],
  [/(?:^|\.)dribbble\.com$/i, 'Dribbble', ''],
];

const NON_COMMERCE_HOST_RE =
  /(?:^|\.)(?:wikipedia\.org|wikimedia\.org|github\.com|gitlab\.com|stackoverflow\.com|stackexchange\.com|npmjs\.com|pypi\.org|developer\.mozilla\.org|codepen\.io|huggingface\.co|reddit\.com|medium\.com|substack\.com|dev\.to|hashnode\.dev|news\.ycombinator\.com|notion\.so|notion\.site|figma\.com|youtube\.com|youtu\.be|vimeo\.com|spotify\.com|soundcloud\.com|tiktok\.com|flickr\.com|imdb\.com|goodreads\.com|bbc\.com|bbc\.co\.uk|cnn\.com|reuters\.com|nytimes\.com|theguardian\.com|theverge\.com|techcrunch\.com|wired\.com|arstechnica\.com|pinterest\.|behance\.net|dribbble\.com|producthunt\.com|linkedin\.com|x\.com|twitter\.com|instagram\.com|facebook\.com|docs\.|mdn\.|w3\.org|mozilla\.org|archive\.org)/i;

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

export function isPrivateIp(rawIp: string): boolean {
  const ip = stripIpBracketsAndZone(rawIp);
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return true;
    const [a, b, c] = parts;
    if (a === 0) return true;
    if (a === 10) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 0 && c === 0) return true;
    if (a === 192 && b === 0 && c === 2) return true;
    if (a === 192 && b === 88 && c === 99) return true;
    if (a === 192 && b === 168) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a === 198 && b === 51 && c === 100) return true;
    if (a === 203 && b === 0 && c === 113) return true;
    if (a >= 224) return true;
    return false;
  }

  if (net.isIPv6(ip)) {
    const h = expandIpv6Hextets(ip);
    if (!h) return true;
    const isAllZeroPrefix5 = h[0] === 0 && h[1] === 0 && h[2] === 0 && h[3] === 0 && h[4] === 0;
    if (isAllZeroPrefix5 && h[5] === 0) return true;
    if (isAllZeroPrefix5 && h[5] === 0xffff) return true;
    if (h[0] === 0 && h[1] === 0 && h[2] === 0 && h[3] === 0 && h[4] === 0xffff && h[5] === 0) return true;
    if (h[0] === 0x0064 && h[1] === 0xff9b && ((h[2] === 0 && h[3] === 0 && h[4] === 0 && h[5] === 0) || h[2] === 0x0001)) {
      return true;
    }
    if (h[0] === 0x0100 && h[1] === 0 && h[2] === 0 && h[3] === 0) return true;
    if (h[0] === 0x2001 && h[1] === 0x0000) return true;
    if (h[0] === 0x2001 && h[1] === 0x0002 && h[2] === 0x0000) return true;
    if (h[0] === 0x2001 && h[1] === 0x0db8) return true;
    if (h[0] === 0x2002) return true;
    if ((h[0] & 0xfe00) === 0xfc00) return true;
    if ((h[0] & 0xffc0) === 0xfe80) return true;
    if ((h[0] & 0xffc0) === 0xfec0) return true;
    if ((h[0] & 0xff00) === 0xff00) return true;
    return false;
  }

  return true;
}

export interface ValidatedTarget {
  url: URL;
  hostname: string;
  address: string;
  family: 4 | 6;
}

export async function resolveValidatedTarget(rawUrl: string): Promise<ValidatedTarget> {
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

export interface PinnedHttpResponse {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: Buffer;
  truncated: boolean;
  tooLarge: boolean;
}

export function pinnedHttpGet(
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

export function getHeaderString(headers: http.IncomingHttpHeaders, name: string): string {
  const val = headers[name.toLowerCase()];
  if (typeof val === 'string') return val;
  if (Array.isArray(val) && val.length > 0) return String(val[0]);
  return '';
}

export function extractFirstUrlFromInput(input: string): string {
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
  let trimmed = decodeHtmlEntities(candidate).trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('data:') || trimmed.startsWith('blob:')) return '';
  if (trimmed.startsWith('//')) trimmed = `https:${trimmed}`;
  try {
    const resolved = new URL(trimmed, baseUrl);
    if (resolved.protocol === 'http:' || resolved.protocol === 'https:') {
      const full = resolved.toString();
      return full.length <= 1000 ? full : '';
    }
  } catch {
    return '';
  }
  return '';
}

function normalizeProductImageUrl(candidate: string | undefined, baseUrl: string): string {
  let resolved = resolveHttpUrl(candidate, baseUrl);
  if (!resolved) return '';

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

  if (/flixcart\.com/i.test(resolved)) {
    resolved = resolved
      .replace(/^http:\/\//i, 'https://')
      .replace(/\{@width\}/gi, '832')
      .replace(/\{@height\}/gi, '832')
      .replace(/\{@quality\}/gi, '85')
      .replace(/\/image\/(?:64|100|128|200|312)\/(?:64|100|128|200|312)\//i, '/image/832/832/');
  }

  if (/media-amazon\.com|ssl-images-amazon\.com/i.test(resolved)) {
    resolved = resolved.replace(/(\.(?:jpe?g|png|webp))_.*$/i, '$1');
    if (!/\._(?:AC_)?SL1\d{3}_\.(?:jpe?g|png|webp)$/i.test(resolved)) {
      resolved = resolved.replace(/\._[^/]+_\.(?:jpe?g|png|webp)$/i, '.$1');
    }
  }

  if (/cdn\.shopify\.com|\/cdn\/shop\//i.test(resolved)) {
    resolved = resolved.replace(
      /_(?:pico|icon|thumb|small|compact|medium|\d{1,3}x\d{0,3})(\.(?:jpe?g|png|webp))(\?|$)/i,
      '_1024x$1$2'
    );
  }

  return resolved.length <= 1000 ? resolved : '';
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

export function inferStoreInfo(parsed: URL): { source: string; currency: string } {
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

export function cleanPageTitle(rawTitle: string, source: string): string {
  let t = decodeHtmlEntities(rawTitle).replace(/\s+/g, ' ').trim();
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
    .replace(/\s*[-|]\s*Tata\s*CLiQ.*$/i, '')
    .replace(/\s*[-|]\s*Snapdeal(?:\.com)?.*$/i, '')
    .replace(/\s*[-|]\s*Croma(?:\.com)?.*$/i, '')
    .replace(/\s*[-|]\s*Reliance\s*Digital.*$/i, '')
    .replace(/\s*[-|]\s*JioMart.*$/i, '')
    .replace(/\s*[-|]\s*Decathlon.*$/i, '')
    .replace(/\s*[-|]\s*Target\s*$/i, '')
    .replace(/\s*[-|]\s*Walmart\.com\s*$/i, '')
    .replace(/\s*[-|]\s*Best\s*Buy\s*$/i, '')
    .replace(/\s*[-|]\s*eBay\s*$/i, '')
    .replace(/\s*[-|]\s*Etsy(?:\s+India)?\s*$/i, '')
    .replace(/\s*[-|]\s*IKEA\s*$/i, '')
    .replace(/\s*[-|]\s*Sephora\s*$/i, '')
    .replace(/\s*[-–—|]\s*Wikipedia\s*$/i, '')
    .replace(/\s*[-–—|]\s*YouTube\s*$/i, '')
    .replace(/\s*[-–—|]\s*IMDb\s*$/i, '')
    .replace(/\s*[-–—|]\s*Goodreads\s*$/i, '')
    .replace(/\s*[-–—|]\s*Stack Overflow\s*$/i, '')
    .replace(/\s*[-–—|]\s*MDN(?:\s+Web\s+Docs)?\s*$/i, '')
    .replace(/\s*[-–—|]\s*npm\s*$/i, '')
    .replace(/\s*[-–—|]\s*PyPI\s*$/i, '')
    .replace(/^GitHub\s*[-–—:]\s*/i, '')
    .replace(/\s*:\s*Buy Online.*$/i, '')
    .trim();

  if (!t && source) return '';
  return t.slice(0, 200);
}

export function isBlockedPage(title: string, html: string): boolean {
  const lowerTitle = decodeHtmlEntities(title).toLowerCase().trim();
  const blockedTitles = [
    'robot check',
    'robot or human',
    'access denied',
    'access to this page has been denied',
    'just a moment...',
    'attention required',
    'are you a human',
    'human verification',
    'bot protection',
    'captcha',
    'verify you are human',
    'verify your identity',
    'please verify',
    'press & hold',
    'not a robot',
    'unusual traffic',
    'checking your browser',
    '403 forbidden',
    '404 not found',
    'security check',
    'pardon our interruption',
    'request blocked',
    'site maintenance',
    'under maintenance',
    'temporarily unavailable',
    'page not found',
    'something went wrong',
    'oops!',
    'enable javascript',
    'ddos protection',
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
    headSample.includes('api-services-support@amazon.com') ||
    headSample.includes('px-captcha') ||
    (headSample.includes('datadome') && headSample.includes('captcha'))
  ) {
    return true;
  }
  return false;
}

export function cleanSlugTitleFromUrl(parsed: URL): string {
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
    'wiki',
    'package',
    'project',
    'questions',
    'r',
    'comments',
    'title',
    'book',
    'show',
    'app',
    'track',
    'album',
    'playlist',
    'video',
    'watch',
    'browse',
    'category',
    'categories',
    'collections',
    'tag',
    'tags',
  ]);

  let best = '';
  for (const seg of segments) {
    const clean = seg.split('?')[0].replace(/\.(html?|php|aspx|pdf|png|jpe?g|webp|gif)$/i, '');
    if (ignore.has(clean.toLowerCase())) continue;
    if (/^\d+$/.test(clean)) continue;
    if (/^B0[A-Z0-9]{8}$/i.test(clean)) continue;
    if (/^itm[a-z0-9]{8,}$/i.test(clean)) continue;
    if (/^tt\d{6,}$/i.test(clean)) continue;
    if (/^[a-z0-9]{1,2}$/i.test(clean)) continue;
    const score = clean.replace(/[-_]+/g, ' ').trim().length;
    if (score > best.length && (clean.includes('-') || clean.includes('_'))) {
      best = clean;
    } else if (!best && score >= 3) {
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
    out.title = decodeHtmlEntities(obj.name).trim();
  }
  if (!out.description && typeof obj.description === 'string' && (isProduct || depth <= 2)) {
    out.description = decodeHtmlEntities(obj.description).trim();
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
    const rawPrice =
      o.price ??
      o.lowPrice ??
      (o.priceSpecification && typeof o.priceSpecification === 'object'
        ? (o.priceSpecification as Record<string, unknown>).price
        : undefined);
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

export function extractPriceAndCurrencyFromText(raw: string): { price: string; currency: string } {
  if (!raw) return { price: '', currency: '' };
  const clean = decodeHtmlEntities(raw).replace(/\s+/g, ' ').trim();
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

  if (/amazon\.|amzn\./i.test(host)) {
    out.parserUsed = 'Amazon Parser';
    const amzTitle = $('#productTitle').text().trim() || $('#title').text().trim();
    if (amzTitle) out.title = decodeHtmlEntities(amzTitle);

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

  if (/flipkart\./i.test(host)) {
    out.parserUsed = 'Flipkart Parser';
    const fkTitle =
      $('.VU-ZEz').first().text().trim() ||
      $('.B_NuCI').first().text().trim() ||
      $('h1 span').first().text().trim() ||
      $('h1').first().text().trim();
    if (fkTitle) out.title = decodeHtmlEntities(fkTitle);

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

    const fkTemplateMatches = html.matchAll(/(https?:\\?\/\\?\/rukminim\d*\.flixcart\.com\\?\/image\\?\/[^"'\\\s]+)/gi);
    for (const m of fkTemplateMatches) {
      if (m[1]) out.images.push(m[1].replace(/\\\//g, '/'));
      if (out.images.length >= 12) break;
    }
  }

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
          out.title = decodeHtmlEntities(
            brand && !name.toLowerCase().startsWith(brand.toLowerCase()) ? `${brand} ${name}` : name
          );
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

  if (!out.price && !NON_COMMERCE_HOST_RE.test(host)) {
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
  ogsImages: string[],
  titleHint: string
): string[] {
  const isAmazon = /amazon\.|amzn\./i.test(baseUrl);
  const rawQueue: string[] = [];

  const metaImages = [
    ...ogsImages,
    $('meta[property="og:image:secure_url"]').attr('content') || '',
    $('meta[property="og:image:url"]').attr('content') || '',
    $('meta[property="og:image"]').attr('content') || '',
    $('meta[name="twitter:image"]').attr('content') || '',
    $('meta[name="twitter:image:src"]').attr('content') || '',
    $('link[rel="image_src"]').attr('href') || '',
    $('meta[itemprop="image"]').attr('content') || '',
  ].filter(Boolean);

  if (isAmazon) {
    rawQueue.push(...storeData.images, ...jsonLd.images, ...metaImages);
  } else {
    rawQueue.push(...metaImages, ...storeData.images, ...jsonLd.images);
  }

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

interface OEmbedResult {
  source: string;
  method: string;
  title: string;
  image: string;
  images: string[];
  description: string;
}

async function fetchJsonSafely(endpoint: string, deadlineAt: number, capMs = 4_500): Promise<Record<string, unknown> | null> {
  const timeoutMs = remainingBudgetMs(deadlineAt, capMs);
  if (timeoutMs < 400) return null;
  try {
    const target = await resolveValidatedTarget(endpoint);
    const res = await pinnedHttpGet(target, {
      headers: {
        'User-Agent': FETCH_PROFILES.chrome.userAgent,
        Accept: 'application/json',
      },
      timeoutMs,
      maxBytes: 384_000,
      decompress: true,
    });
    if (res.status < 200 || res.status >= 300 || res.tooLarge) return null;
    const data = JSON.parse(res.body.toString('utf8')) as unknown;
    return data && typeof data === 'object' ? (data as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

async function tryZeroCostOEmbedOrApi(parsed: URL, deadlineAt: number): Promise<OEmbedResult | null> {
  const host = parsed.hostname.toLowerCase();
  const encoded = encodeURIComponent(parsed.toString());

  // YouTube official oEmbed (no key)
  if (/(?:^|\.)youtube\.com$|(?:^|\.)youtu\.be$/i.test(host)) {
    const data = await fetchJsonSafely(`https://www.youtube.com/oembed?url=${encoded}&format=json`, deadlineAt);
    if (data && typeof data.title === 'string' && data.title.trim()) {
      const img = normalizeProductImageUrl(typeof data.thumbnail_url === 'string' ? data.thumbnail_url : '', 'https://www.youtube.com');
      return {
        source: 'YouTube',
        method: 'Official YouTube oEmbed (no API key)',
        title: decodeHtmlEntities(data.title).trim().slice(0, 200),
        image: img,
        images: img ? [img] : [],
        description: typeof data.author_name === 'string' ? `Video by ${decodeHtmlEntities(data.author_name)}` : '',
      };
    }
  }

  // Vimeo official oEmbed (no key)
  if (/(?:^|\.)vimeo\.com$/i.test(host)) {
    const data = await fetchJsonSafely(`https://vimeo.com/api/oembed.json?url=${encoded}`, deadlineAt);
    if (data && typeof data.title === 'string' && data.title.trim()) {
      const img = normalizeProductImageUrl(typeof data.thumbnail_url === 'string' ? data.thumbnail_url : '', 'https://vimeo.com');
      return {
        source: 'Vimeo',
        method: 'Official Vimeo oEmbed (no API key)',
        title: decodeHtmlEntities(data.title).trim().slice(0, 200),
        image: img,
        images: img ? [img] : [],
        description: typeof data.author_name === 'string' ? `Video by ${decodeHtmlEntities(data.author_name)}` : '',
      };
    }
  }

  // Spotify official oEmbed (no key)
  if (/(?:^|\.)open\.spotify\.com$/i.test(host)) {
    const data = await fetchJsonSafely(`https://open.spotify.com/oembed?url=${encoded}`, deadlineAt);
    if (data && typeof data.title === 'string' && data.title.trim()) {
      const img = normalizeProductImageUrl(typeof data.thumbnail_url === 'string' ? data.thumbnail_url : '', 'https://open.spotify.com');
      return {
        source: 'Spotify',
        method: 'Official Spotify oEmbed (no API key)',
        title: decodeHtmlEntities(data.title).trim().slice(0, 200),
        image: img,
        images: img ? [img] : [],
        description: typeof data.provider_name === 'string' ? decodeHtmlEntities(data.provider_name) : '',
      };
    }
  }

  // SoundCloud official oEmbed (no key)
  if (/(?:^|\.)soundcloud\.com$/i.test(host)) {
    const data = await fetchJsonSafely(`https://soundcloud.com/oembed?format=json&url=${encoded}`, deadlineAt);
    if (data && typeof data.title === 'string' && data.title.trim()) {
      const img = normalizeProductImageUrl(typeof data.thumbnail_url === 'string' ? data.thumbnail_url : '', 'https://soundcloud.com');
      return {
        source: 'SoundCloud',
        method: 'Official SoundCloud oEmbed (no API key)',
        title: decodeHtmlEntities(data.title).trim().slice(0, 200),
        image: img,
        images: img ? [img] : [],
        description: typeof data.author_name === 'string' ? `Audio by ${decodeHtmlEntities(data.author_name)}` : '',
      };
    }
  }

  // TikTok official oEmbed (no key)
  if (/(?:^|\.)tiktok\.com$/i.test(host)) {
    const data = await fetchJsonSafely(`https://www.tiktok.com/oembed?url=${encoded}`, deadlineAt);
    if (data && typeof data.title === 'string' && data.title.trim()) {
      const img = normalizeProductImageUrl(typeof data.thumbnail_url === 'string' ? data.thumbnail_url : '', 'https://www.tiktok.com');
      return {
        source: 'TikTok',
        method: 'Official TikTok oEmbed (no API key)',
        title: decodeHtmlEntities(data.title).trim().slice(0, 200),
        image: img,
        images: img ? [img] : [],
        description: typeof data.author_name === 'string' ? `Video by ${decodeHtmlEntities(data.author_name)}` : '',
      };
    }
  }

  // CodePen official oEmbed (no key)
  if (/(?:^|\.)codepen\.io$/i.test(host) && /\/pen\//i.test(parsed.pathname)) {
    const data = await fetchJsonSafely(`https://codepen.io/api/oembed?format=json&url=${encoded}`, deadlineAt);
    if (data && typeof data.title === 'string' && data.title.trim()) {
      const img = normalizeProductImageUrl(typeof data.thumbnail_url === 'string' ? data.thumbnail_url : '', 'https://codepen.io');
      return {
        source: 'CodePen',
        method: 'Official CodePen oEmbed (no API key)',
        title: decodeHtmlEntities(data.title).trim().slice(0, 200),
        image: img,
        images: img ? [img] : [],
        description: typeof data.author_name === 'string' ? `Pen by ${decodeHtmlEntities(data.author_name)}` : '',
      };
    }
  }

  // Flickr official oEmbed (no key)
  if (/(?:^|\.)flickr\.com$|(?:^|\.)flic\.kr$/i.test(host) && /\/photos\//i.test(parsed.pathname)) {
    const data = await fetchJsonSafely(`https://www.flickr.com/services/oembed/?format=json&url=${encoded}`, deadlineAt);
    if (data && typeof data.title === 'string' && data.title.trim()) {
      const img = normalizeProductImageUrl(typeof data.url === 'string' ? data.url : (typeof data.thumbnail_url === 'string' ? data.thumbnail_url : ''), 'https://www.flickr.com');
      return {
        source: 'Flickr',
        method: 'Official Flickr oEmbed (no API key)',
        title: decodeHtmlEntities(data.title).trim().slice(0, 200),
        image: img,
        images: img ? [img] : [],
        description: typeof data.author_name === 'string' ? `Photo by ${decodeHtmlEntities(data.author_name)}` : '',
      };
    }
  }

  // Reddit official oEmbed (no key)
  if (/(?:^|\.)reddit\.com$/i.test(host) && /\/comments\//i.test(parsed.pathname)) {
    const data = await fetchJsonSafely(`https://www.reddit.com/oembed?url=${encoded}`, deadlineAt);
    if (data && typeof data.title === 'string' && data.title.trim()) {
      return {
        source: 'Reddit',
        method: 'Official Reddit oEmbed (no API key)',
        title: decodeHtmlEntities(data.title).trim().slice(0, 200),
        image: '',
        images: [],
        description: typeof data.author_name === 'string' ? `Posted by u/${decodeHtmlEntities(data.author_name)}` : '',
      };
    }
  }

  // Wikipedia official Wikimedia REST API (no key, 0 cost)
  const wikiMatch = host.match(/^([a-z]{2,3})(?:\.m)?\.wikipedia\.org$/i);
  if (wikiMatch && parsed.pathname.startsWith('/wiki/')) {
    const lang = wikiMatch[1].toLowerCase();
    const articleTitle = parsed.pathname.slice('/wiki/'.length).split('#')[0];
    if (articleTitle && !articleTitle.includes(':')) {
      const data = await fetchJsonSafely(
        `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${articleTitle}`,
        deadlineAt
      );
      if (data && typeof data.title === 'string' && data.title.trim()) {
        const thumbObj = data.thumbnail && typeof data.thumbnail === 'object' ? (data.thumbnail as Record<string, unknown>) : null;
        const origObj = data.originalimage && typeof data.originalimage === 'object' ? (data.originalimage as Record<string, unknown>) : null;
        const rawImg =
          (typeof origObj?.source === 'string' ? origObj.source : '') ||
          (typeof thumbObj?.source === 'string' ? thumbObj.source : '');
        const img = normalizeProductImageUrl(rawImg, `https://${lang}.wikipedia.org`);
        return {
          source: 'Wikipedia',
          method: 'Wikimedia REST Summary API (no API key)',
          title: decodeHtmlEntities(data.title).trim().slice(0, 200),
          image: img,
          images: img ? [img] : [],
          description: typeof data.extract === 'string' ? decodeHtmlEntities(data.extract).trim().slice(0, 500) : '',
        };
      }
    }
  }

  // npm official public registry API (no key, 0 cost)
  if (/(?:^|\.)npmjs\.com$/i.test(host)) {
    const pkgMatch = parsed.pathname.match(/^\/package\/([^/?#]+(?:\/[^/?#]+)?)/i);
    if (pkgMatch && pkgMatch[1]) {
      let pkgName = pkgMatch[1];
      try {
        pkgName = decodeURIComponent(pkgName);
      } catch {
        // keep encoded
      }
      const encodedPkg = encodeURIComponent(pkgName).replace(/%2F/gi, '%2f');
      const data = await fetchJsonSafely(`https://registry.npmjs.org/${encodedPkg}/latest`, deadlineAt);
      if (data && typeof data.name === 'string' && data.name.trim()) {
        const distTags = data['dist-tags'] && typeof data['dist-tags'] === 'object' ? (data['dist-tags'] as Record<string, unknown>) : null;
        const latestVer =
          (typeof data.version === 'string' ? data.version.trim() : '') ||
          (typeof distTags?.latest === 'string' ? distTags.latest.trim() : '');
        const desc = typeof data.description === 'string' ? decodeHtmlEntities(data.description).trim().slice(0, 500) : '';
        return {
          source: 'npm',
          method: 'Official npm Registry API (no API key)',
          title: `${data.name.trim()}${latestVer ? ` v${latestVer}` : ''}`.slice(0, 200),
          image: '',
          images: [],
          description: desc,
        };
      }
    }
  }

  // Stack Overflow official public Stack Exchange API (no key, 0 cost)
  if (/(?:^|\.)stackoverflow\.com$/i.test(host)) {
    const qMatch = parsed.pathname.match(/^\/questions\/(\d+)/i);
    if (qMatch && qMatch[1]) {
      const data = await fetchJsonSafely(
        `https://api.stackexchange.com/2.3/questions/${qMatch[1]}?site=stackoverflow`,
        deadlineAt
      );
      const items = data && Array.isArray(data.items) ? (data.items as Record<string, unknown>[]) : [];
      const q = items[0];
      if (q && typeof q.title === 'string' && q.title.trim()) {
        const tags = Array.isArray(q.tags) ? q.tags.slice(0, 5).join(', ') : '';
        const score = typeof q.score === 'number' ? q.score : null;
        const descParts = [];
        if (score !== null) descParts.push(`Score: ${score}`);
        if (tags) descParts.push(`Tags: ${tags}`);
        return {
          source: 'Stack Overflow',
          method: 'Official Stack Exchange API (no API key)',
          title: decodeHtmlEntities(q.title).trim().slice(0, 200),
          image: '',
          images: [],
          description: descParts.join(' · ').slice(0, 500),
        };
      }
    }
  }

  return null;
}

export function isHumanReadableSearchTitle(raw: string): boolean {
  const clean = raw.replace(/\s+/g, ' ').trim();
  if (!clean || clean.length < 5) return false;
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

  const qWithStore =
    storeLabel && !cleanQuery.toLowerCase().includes(storeLabel.toLowerCase().split(' ')[0])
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
      if (m[1]) rawMatches.push(decodeHtmlEntities(m[1]));
    }
    if (rawMatches.length === 0) return [];

    const preferredRe = getPreferredCdnPattern(storeHostname);
    const preferred: string[] = [];
    const general: string[] = [];
    const seen = new Set<string>();

    for (const candidate of rawMatches) {
      const normalized = normalizeProductImageUrl(candidate, `https://${storeHostname}`);
      if (!normalized || isLikelyBadImageUrl(normalized)) continue;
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

function decodeHtmlBuffer(body: Buffer, contentType: string): string {
  const ctMatch = contentType.match(/charset\s*=\s*["']?([a-z0-9._-]+)/i);
  let charset = ctMatch?.[1]?.toLowerCase() || '';
  if (!charset) {
    const asciiHead = body.subarray(0, 2048).toString('latin1');
    const metaMatch =
      asciiHead.match(/<meta[^>]+charset=["']?([a-z0-9._-]+)/i) ||
      asciiHead.match(/content=["'][^"']*charset=([a-z0-9._-]+)/i);
    charset = metaMatch?.[1]?.toLowerCase() || 'utf-8';
  }
  try {
    return new TextDecoder(charset, { fatal: false }).decode(body);
  } catch {
    return new TextDecoder('utf-8', { fatal: false }).decode(body);
  }
}

export interface FetchAttemptResult {
  html: string;
  finalUrl: string;
  ok: boolean;
  status: number;
  contentType: string;
  directKind?: 'image' | 'pdf';
  error?: string;
}

async function fetchWithSafeRedirects(
  startUrl: string,
  profile: FetchProfile,
  deadlineAt: number,
  profileTimeoutMs = METADATA_PROFILE_TIMEOUT_MS
): Promise<FetchAttemptResult> {
  let currentUrl = startUrl;
  for (let hop = 0; hop < 6; hop++) {
    const hopTimeoutMs = remainingBudgetMs(deadlineAt, profileTimeoutMs);
    if (hopTimeoutMs < 400) {
      return { html: '', finalUrl: currentUrl, ok: false, status: 504, contentType: '', error: 'timeout' };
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
        return { html: '', finalUrl: target.url.toString(), ok: false, status: response.status, contentType: '', error: 'redirect_missing_location' };
      }
      currentUrl = new URL(location, target.url).toString();
      continue;
    }

    const contentType = getHeaderString(response.headers, 'content-type').toLowerCase();

    if (response.status < 200 || response.status >= 300) {
      return { html: '', finalUrl: target.url.toString(), ok: false, status: response.status, contentType, error: `http_${response.status}` };
    }

    if (contentType.startsWith('image/') && contentType !== 'image/svg+xml') {
      return { html: '', finalUrl: target.url.toString(), ok: true, status: response.status, contentType, directKind: 'image' };
    }
    if (contentType.includes('application/pdf')) {
      return { html: '', finalUrl: target.url.toString(), ok: true, status: response.status, contentType, directKind: 'pdf' };
    }

    if (
      contentType &&
      !contentType.includes('text/html') &&
      !contentType.includes('application/xhtml')
    ) {
      return { html: '', finalUrl: target.url.toString(), ok: false, status: response.status, contentType, error: `unsupported_content_type:${contentType.split(';')[0]}` };
    }

    const html = decodeHtmlBuffer(response.body, contentType);
    return { html, finalUrl: target.url.toString(), ok: true, status: response.status, contentType };
  }
  return { html: '', finalUrl: currentUrl, ok: false, status: 310, contentType: '', error: 'too_many_redirects' };
}

export interface ParsedHtmlMetadata {
  finalParsed: URL;
  finalStore: { source: string; currency: string };
  siteName: string;
  cleanedTitle: string;
  imageCandidates: string[];
  cleanPrice: string;
  cleanCurrency: string;
  description: string;
  methodParts: string[];
}

export async function parseFetchedHtmlMetadata(
  html: string,
  finalUrl: string,
  initialStore: { source: string; currency: string }
): Promise<ParsedHtmlMetadata | null> {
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

  // Open-source GitHub library: open-graph-scraper-lite (MIT) — runs strictly on already-fetched HTML
  let ogsTitle = '';
  let ogsDesc = '';
  let ogsSiteName = '';
  const ogsImages: string[] = [];
  let ogsUsed = false;
  try {
    const ogsRes = await ogsLite({ html });
    if (!ogsRes.error && ogsRes.result) {
      const r = ogsRes.result;
      if (typeof r.ogTitle === 'string' && r.ogTitle.trim()) {
        ogsTitle = decodeHtmlEntities(r.ogTitle).trim();
        ogsUsed = true;
      } else if (typeof r.twitterTitle === 'string' && r.twitterTitle.trim()) {
        ogsTitle = decodeHtmlEntities(r.twitterTitle).trim();
        ogsUsed = true;
      }
      if (typeof r.ogDescription === 'string' && r.ogDescription.trim()) {
        ogsDesc = decodeHtmlEntities(r.ogDescription).trim();
      } else if (typeof r.twitterDescription === 'string' && r.twitterDescription.trim()) {
        ogsDesc = decodeHtmlEntities(r.twitterDescription).trim();
      }
      if (typeof r.ogSiteName === 'string' && r.ogSiteName.trim()) {
        ogsSiteName = decodeHtmlEntities(r.ogSiteName).trim();
      }
      if (Array.isArray(r.ogImage)) {
        for (const im of r.ogImage) {
          if (im && typeof im.url === 'string' && im.url.trim()) {
            ogsImages.push(im.url.trim());
            ogsUsed = true;
          }
        }
      }
      if (Array.isArray(r.twitterImage)) {
        for (const im of r.twitterImage) {
          if (im && typeof im.url === 'string' && im.url.trim()) {
            ogsImages.push(im.url.trim());
            ogsUsed = true;
          }
        }
      }
    }
  } catch {
    // Fall through cleanly to Cheerio + JSON-LD extraction
  }

  const jsonLd = extractFromJsonLd($);
  const storeData = extractStoreSpecificData($, html, finalParsed.hostname);

  const rawTitle =
    storeData.title ||
    ogsTitle ||
    $('meta[property="og:title"]').attr('content') ||
    $('meta[name="twitter:title"]').attr('content') ||
    $('meta[itemprop="name"]').attr('content') ||
    jsonLd.title ||
    rawPageTitle ||
    '';

  const siteName = decodeHtmlEntities(
    finalStore.source && finalStore.source !== finalParsed.hostname.toLowerCase().replace(/^www\./, '')
      ? finalStore.source
      : ogsSiteName ||
        $('meta[property="og:site_name"]').attr('content') ||
        finalStore.source ||
        initialStore.source
  ).trim();

  const cleanedTitle = cleanPageTitle(rawTitle, siteName);
  const imageCandidates = collectImageCandidates(
    $,
    finalParsed.toString(),
    storeData,
    jsonLd,
    ogsImages,
    cleanedTitle || rawTitle
  );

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

  const description = decodeHtmlEntities(
    storeData.description ||
      ogsDesc ||
      $('meta[property="og:description"]').attr('content') ||
      $('meta[name="description"]').attr('content') ||
      jsonLd.description ||
      ''
  );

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

  const isNonCommerceHost = NON_COMMERCE_HOST_RE.test(finalParsed.hostname);
  const pathLower = finalParsed.pathname.toLowerCase();
  const isListingOrHomepage =
    pathLower === '/' ||
    pathLower === '' ||
    /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?$/i.test(pathLower) ||
    /\/(?:c|cl|browse|collections|products|shop|category|categories|tag|tags)\//i.test(pathLower);

  if (!cleanPrice && !isNonCommerceHost && !isListingOrHomepage) {
    const bodySample = $('body').text().slice(0, 8000);
    const fromBody = extractPriceAndCurrencyFromText(bodySample);
    if (fromBody.price) {
      cleanPrice = fromBody.price;
      cleanCurrency = cleanCurrency || fromBody.currency;
    }
  }

  // Reject zero, negative, or malformed prices (e.g. "0", "0.00", promo placeholders)
  if (cleanPrice) {
    const numeric = Number(cleanPrice.replace(/,/g, ''));
    if (!/^\d[\d.,]*$/.test(cleanPrice) || !Number.isFinite(numeric) || numeric <= 0) {
      cleanPrice = '';
    }
  }
  // Suppress homepage/category banner noise like "₹1.5 Cr" or "₹0"
  if (isListingOrHomepage && cleanPrice) {
    const numeric = Number(cleanPrice.replace(/,/g, ''));
    if (!storeData.parserUsed || numeric < 10) {
      cleanPrice = '';
    }
  }

  const methodParts: string[] = [];
  if (ogsUsed) methodParts.push('open-graph-scraper-lite');
  methodParts.push('Cheerio');
  if (storeData.parserUsed) methodParts.push(storeData.parserUsed);
  if (jsonLd.title || jsonLd.image || jsonLd.price) methodParts.push('JSON-LD');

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

export interface MetadataExtractionResponse {
  ok: boolean;
  manualRequired: boolean;
  previewSource: 'live' | 'oembed' | 'slug' | 'blocked';
  extractionMethod: string;
  url: string;
  source: string;
  title: string;
  imageUrl: string;
  imageCandidates: string[];
  price: string;
  currency: string;
  description: string;
  reason?: string;
  /** Diagnostic info for audit/scripts (optional) */
  lastHttpStatus?: number;
  lastError?: string;
}

export async function extractLinkMetadata(
  rawInput: string,
  titleHint?: string,
  options?: {
    skipBingFallback?: boolean;
    totalBudgetMs?: number;
    profileTimeoutMs?: number;
    maxProfiles?: number;
  }
): Promise<MetadataExtractionResponse> {
  const totalBudget = options?.totalBudgetMs ?? METADATA_TOTAL_BUDGET_MS;
  const profileTimeout = options?.profileTimeoutMs ?? METADATA_PROFILE_TIMEOUT_MS;
  const deadlineAt = Date.now() + totalBudget;
  const cleanTitleHint = (titleHint || '').trim().slice(0, 160);
  const normalizedInput = extractFirstUrlFromInput(rawInput);

  const initialTarget = await resolveValidatedTarget(normalizedInput);
  const parsedInitial = initialTarget.url;
  const initialStore = inferStoreInfo(parsedInitial);

  // Fast path: official zero-cost no-API-key oEmbed & Wikimedia REST endpoints
  const oembed = await tryZeroCostOEmbedOrApi(parsedInitial, deadlineAt);
  if (oembed && oembed.title) {
    return {
      ok: true,
      manualRequired: false,
      previewSource: 'oembed',
      extractionMethod: oembed.method,
      url: parsedInitial.toString().slice(0, 1000),
      source: oembed.source,
      title: oembed.title,
      imageUrl: oembed.image,
      imageCandidates: oembed.images,
      price: '',
      currency: '',
      description: oembed.description,
      lastHttpStatus: 200,
    };
  }

  const allProfiles = getFetchProfilesForHost(parsedInitial.hostname);
  const profiles = options?.maxProfiles ? allProfiles.slice(0, options.maxProfiles) : allProfiles;
  let lastFinalUrl = parsedInitial.toString();
  let bestParsed: ParsedHtmlMetadata | null = null;
  let bestProfileLabel = '';
  let hadBlockedPage = false;
  let lastHttpStatus: number | undefined;
  let lastError: string | undefined;

  try {
    for (const profile of profiles) {
      const reserveMs = options?.skipBingFallback ? 0 : METADATA_BING_RESERVE_MS;
      if (deadlineAt - Date.now() <= reserveMs) {
        break;
      }
      let attempt: FetchAttemptResult;
      try {
        attempt = await fetchWithSafeRedirects(parsedInitial.toString(), profile, deadlineAt, profileTimeout);
      } catch (err) {
        lastError = err instanceof Error ? err.message : 'fetch_error';
        continue;
      }
      if (attempt.finalUrl) lastFinalUrl = attempt.finalUrl;
      lastHttpStatus = attempt.status;
      if (attempt.error) lastError = attempt.error;

      // Direct image or PDF URLs
      if (attempt.ok && attempt.directKind === 'image') {
        const directUrl = attempt.finalUrl.slice(0, 1000);
        const filename = cleanSlugTitleFromUrl(new URL(directUrl)) || 'Image';
        return {
          ok: true,
          manualRequired: false,
          previewSource: 'live',
          extractionMethod: `Direct Image (${attempt.contentType.split(';')[0]})`,
          url: directUrl,
          source: inferStoreInfo(new URL(directUrl)).source,
          title: cleanTitleHint || filename,
          imageUrl: directUrl,
          imageCandidates: [directUrl],
          price: '',
          currency: '',
          description: '',
          lastHttpStatus: attempt.status,
        };
      }
      if (attempt.ok && attempt.directKind === 'pdf') {
        const docUrl = attempt.finalUrl.slice(0, 1000);
        const filename = cleanSlugTitleFromUrl(new URL(docUrl)) || 'PDF Document';
        return {
          ok: true,
          manualRequired: false,
          previewSource: 'live',
          extractionMethod: 'Direct PDF Document',
          url: docUrl,
          source: inferStoreInfo(new URL(docUrl)).source,
          title: cleanTitleHint || filename,
          imageUrl: '',
          imageCandidates: [],
          price: '',
          currency: '',
          description: 'PDF document',
          lastHttpStatus: attempt.status,
        };
      }

      if (attempt.ok && attempt.html) {
        const parsedMeta = await parseFetchedHtmlMetadata(attempt.html, attempt.finalUrl, initialStore);
        const isEmptyChallenge202 =
          attempt.status === 202 &&
          parsedMeta &&
          !parsedMeta.cleanedTitle &&
          parsedMeta.imageCandidates.length === 0;
        if (parsedMeta && !isEmptyChallenge202) {
          lastError = undefined;
          if (parsedMeta.cleanedTitle && parsedMeta.imageCandidates.length > 0) {
            bestParsed = parsedMeta;
            bestProfileLabel = profile.label;
            break;
          }
          if (
            !bestParsed ||
            parsedMeta.imageCandidates.length > bestParsed.imageCandidates.length ||
            (!bestParsed.cleanedTitle && parsedMeta.cleanedTitle)
          ) {
            bestParsed = parsedMeta;
            bestProfileLabel = profile.label;
          }
          continue;
        } else {
          hadBlockedPage = true;
          lastError = 'blocked_or_captcha_page';
        }
      }
      if (attempt.status === 404 || attempt.status === 410 || attempt.status === 504) {
        break;
      }
    }
  } catch (err) {
    lastError = err instanceof Error ? err.message : 'fetch_failed';
  }

  let finalParsed = parsedInitial;
  try {
    finalParsed = new URL(bestParsed?.finalParsed.toString() || lastFinalUrl || parsedInitial.toString());
  } catch {
    finalParsed = parsedInitial;
  }
  const isBlockedRedirectPath = /^\/(?:blocked|captcha|challenge|verify|checkpoint|bot-check|access-denied|error|security)(?:\/|$)/i.test(
    finalParsed.pathname
  );
  const slugSourceParsed = !bestParsed || isBlockedRedirectPath ? parsedInitial : finalParsed;
  const finalStore = inferStoreInfo(slugSourceParsed);
  const slugTitle = cleanSlugTitleFromUrl(slugSourceParsed);
  const searchCandidateTitle = cleanTitleHint || bestParsed?.cleanedTitle || slugTitle;
  const storeDisplay =
    (bestParsed?.siteName || '').replace(/\s+/g, ' ').trim().slice(0, 120) ||
    finalStore.source ||
    initialStore.source;

  if (!bestParsed) {
    let fallbackImages: string[] = [];
    if (!options?.skipBingFallback && isHumanReadableSearchTitle(searchCandidateTitle)) {
      fallbackImages = await searchProductImagesViaBing(
        searchCandidateTitle,
        finalParsed.hostname,
        finalStore.source || initialStore.source,
        deadlineAt
      );
    }

    if (fallbackImages.length > 0) {
      return {
        ok: true,
        manualRequired: false,
        previewSource: 'live',
        extractionMethod: `Bing Image Search Fallback (${hadBlockedPage ? 'site captcha bypass' : 'direct fetch blocked'})`,
        url: parsedInitial.toString().slice(0, 1000),
        source: storeDisplay,
        title: cleanTitleHint || slugTitle,
        imageUrl: fallbackImages[0],
        imageCandidates: fallbackImages,
        price: '',
        currency: finalStore.currency || initialStore.currency || '',
        description: '',
        reason: `${storeDisplay || 'This store'} blocked direct preview — found ${fallbackImages.length} matching images automatically. Pick your favorite or upload your own.`,
        lastHttpStatus,
        lastError,
      };
    }

    const fallbackBlockedTitle = cleanTitleHint || slugTitle || storeDisplay;
    const reason = isHumanReadableSearchTitle(searchCandidateTitle)
      ? `${storeDisplay || 'This website'} blocked server previews. Click the image box to upload your own image.`
      : `Type the product name in Title and click Fetch to auto-find images, or click the image box to upload.`;
    return {
      ok: Boolean(slugTitle),
      manualRequired: true,
      previewSource: 'blocked',
      extractionMethod: hadBlockedPage
        ? 'URL Slug Fallback (site returned security/captcha check)'
        : 'URL Slug Fallback (site blocked datacenter fetch)',
      url: parsedInitial.toString().slice(0, 1000),
      source: storeDisplay,
      title: fallbackBlockedTitle,
      imageUrl: '',
      imageCandidates: [],
      price: '',
      currency: '',
      description: '',
      reason,
      lastHttpStatus,
      lastError,
    };
  }

  const finalTitle = bestParsed.cleanedTitle || cleanTitleHint || slugTitle;
  const finalSource = storeDisplay;
  let finalImages = bestParsed.imageCandidates;
  let extractionMethod = `${bestParsed.methodParts.join(' + ')} (${bestProfileLabel})`;

  if (!options?.skipBingFallback && finalImages.length === 0 && isHumanReadableSearchTitle(finalTitle)) {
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
    return {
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
      lastHttpStatus,
      lastError,
    };
  }

  const hasImage = finalImages.length > 0;
  const reason = !bestParsed.cleanedTitle
    ? 'Preview was limited — title inferred from the link. Pick an image or click the image box to upload.'
    : !hasImage
    ? `${finalSource} didn't expose a preview image — click the image box to upload.`
    : undefined;

  return {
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
    lastHttpStatus,
    lastError,
  };
}
