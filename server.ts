import 'dotenv/config';
import express from 'express';
import dns from 'node:dns/promises';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as cheerio from 'cheerio';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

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

function resolveHttpUrl(candidate: string | undefined, baseUrl: string): string {
  if (!candidate) return '';
  const trimmed = candidate.trim();
  if (!trimmed) return '';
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

function extractPriceFromJsonLd($: cheerio.CheerioAPI): { price: string; currency: string; image: string; title: string } {
  const result = { price: '', currency: '', image: '', title: '' };
  const scripts = $('script[type="application/ld+json"]');
  for (let i = 0; i < scripts.length; i++) {
    const raw = $(scripts[i]).text();
    if (!raw || raw.length > 200000) continue;
    try {
      const parsed = JSON.parse(raw) as unknown;
      const items = Array.isArray(parsed) ? parsed : [parsed];
      for (const item of items) {
        if (!item || typeof item !== 'object') continue;
        const obj = item as Record<string, unknown>;
        const graph = Array.isArray(obj['@graph']) ? (obj['@graph'] as Record<string, unknown>[]) : [obj];
        for (const node of graph) {
          if (!node || typeof node !== 'object') continue;
          if (!result.title && typeof node.name === 'string') {
            result.title = node.name.trim();
          }
          if (!result.image) {
            if (typeof node.image === 'string') {
              result.image = node.image;
            } else if (Array.isArray(node.image) && typeof node.image[0] === 'string') {
              result.image = node.image[0];
            } else if (node.image && typeof node.image === 'object' && typeof (node.image as Record<string, unknown>).url === 'string') {
              result.image = (node.image as Record<string, unknown>).url as string;
            }
          }
          const offersRaw = node.offers;
          const offersList = Array.isArray(offersRaw) ? offersRaw : offersRaw ? [offersRaw] : [];
          for (const offer of offersList) {
            if (!offer || typeof offer !== 'object') continue;
            const o = offer as Record<string, unknown>;
            const rawPrice = o.price ?? o.lowPrice;
            if (!result.price && (typeof rawPrice === 'number' || typeof rawPrice === 'string')) {
              const p = String(rawPrice).trim();
              if (/^\d[\d.,]*$/.test(p)) {
                result.price = p;
              }
            }
            if (!result.currency && typeof o.priceCurrency === 'string') {
              result.currency = o.priceCurrency.trim().slice(0, 12);
            }
          }
        }
      }
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  }
  return result;
}

async function fetchWithSafeRedirects(startUrl: string): Promise<{ html: string; finalUrl: string; ok: boolean; status: number }> {
  let currentUrl = startUrl;
  for (let hop = 0; hop < 4; hop++) {
    const validated = await assertSafeExternalUrl(currentUrl);
    const response = await fetch(validated.toString(), {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(7000),
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; WishLoopMetadataBot/1.0)',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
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

    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('text/html') && !contentType.includes('application/xhtml')) {
      return { html: '', finalUrl: validated.toString(), ok: false, status: response.status };
    }

    const reader = response.body?.getReader();
    if (!reader) {
      const text = await response.text();
      return { html: text.slice(0, 1_500_000), finalUrl: validated.toString(), ok: true, status: response.status };
    }

    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    const maxBytes = 1_500_000;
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

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.post('/api/extract-metadata', async (req, res) => {
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    if (!rawUrl || rawUrl.length > 1000) {
      res.status(400).json({ error: 'Please provide a valid URL under 1000 characters.' });
      return;
    }

    let normalizedInput = rawUrl;
    if (!/^https?:\/\//i.test(normalizedInput)) {
      normalizedInput = `https://${normalizedInput}`;
    }

    let parsedInitial: URL;
    try {
      parsedInitial = await assertSafeExternalUrl(normalizedInput);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Invalid or disallowed URL.',
      });
      return;
    }

    const fallbackSource = parsedInitial.hostname.replace(/^www\./i, '').slice(0, 120);

    try {
      const fetched = await fetchWithSafeRedirects(parsedInitial.toString());
      if (!fetched.ok || !fetched.html) {
        res.json({
          ok: false,
          manualRequired: true,
          url: fetched.finalUrl,
          source: fallbackSource,
          title: '',
          imageUrl: '',
          price: '',
          currency: '',
          description: '',
          reason: `Website returned status ${fetched.status}; you can fill in card details manually.`,
        });
        return;
      }

      const $ = cheerio.load(fetched.html);
      const jsonLd = extractPriceFromJsonLd($);

      const ogTitle =
        $('meta[property="og:title"]').attr('content') ||
        $('meta[name="twitter:title"]').attr('content') ||
        jsonLd.title ||
        $('title').first().text() ||
        '';

      const ogImage =
        $('meta[property="og:image"]').attr('content') ||
        $('meta[property="og:image:secure_url"]').attr('content') ||
        $('meta[name="twitter:image"]').attr('content') ||
        $('link[rel="image_src"]').attr('href') ||
        jsonLd.image ||
        '';

      const siteName =
        $('meta[property="og:site_name"]').attr('content') ||
        fallbackSource;

      const metaPrice =
        $('meta[property="product:price:amount"]').attr('content') ||
        $('meta[property="og:price:amount"]').attr('content') ||
        $('meta[name="twitter:data1"]').attr('content') ||
        jsonLd.price ||
        '';

      const metaCurrency =
        $('meta[property="product:price:currency"]').attr('content') ||
        $('meta[property="og:price:currency"]').attr('content') ||
        jsonLd.currency ||
        '';

      const description =
        $('meta[property="og:description"]').attr('content') ||
        $('meta[name="description"]').attr('content') ||
        '';

      let cleanPrice = metaPrice.replace(/[^\d.,]/g, '').trim();
      let cleanCurrency = metaCurrency.trim().toUpperCase();

      if (!cleanPrice) {
        const bodySample = $('body').text().slice(0, 6000);
        const match = bodySample.match(/([$€£₹])\s?(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/);
        if (match) {
          const symbolMap: Record<string, string> = { '$': 'USD', '€': 'EUR', '£': 'GBP', '₹': 'INR' };
          cleanCurrency = cleanCurrency || symbolMap[match[1]] || 'USD';
          cleanPrice = match[2];
        }
      }

      const finalTitle = ogTitle.replace(/\s+/g, ' ').trim().slice(0, 200);
      const finalImage = resolveHttpUrl(ogImage, fetched.finalUrl);
      const finalSource = siteName.replace(/\s+/g, ' ').trim().slice(0, 120) || fallbackSource;

      res.json({
        ok: Boolean(finalTitle),
        manualRequired: !finalTitle,
        url: fetched.finalUrl.slice(0, 1000),
        source: finalSource,
        title: finalTitle,
        imageUrl: finalImage,
        price: cleanPrice.slice(0, 40),
        currency: (cleanCurrency || (cleanPrice ? 'USD' : '')).slice(0, 12),
        description: description.replace(/\s+/g, ' ').trim().slice(0, 500),
      });
    } catch {
      res.json({
        ok: false,
        manualRequired: true,
        url: parsedInitial.toString().slice(0, 1000),
        source: fallbackSource,
        title: '',
        imageUrl: '',
        price: '',
        currency: '',
        description: '',
        reason: 'Automatic extraction timed out or was blocked by the site. Edit card details manually.',
      });
    }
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
