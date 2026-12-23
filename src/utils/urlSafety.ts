import type { Timestamp } from 'firebase/firestore';

export function isSafeHttpUrl(raw: string | undefined | null): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (
    !trimmed.includes('..') &&
    (trimmed.startsWith('/assets/') || trimmed.startsWith('/src/assets/'))
  ) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isSafeMediaUrl(raw: string | undefined | null): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (
    !trimmed.includes('..') &&
    (trimmed.startsWith('/assets/') || trimmed.startsWith('/src/assets/'))
  ) {
    return true;
  }
  if (
    trimmed.startsWith('/api/media/') &&
    /^\/api\/media\/med_[a-zA-Z0-9_-]{8,64}\.(png|jpg|jpeg|webp|gif|avif|mp4|webm|mp3|wav|ogg|m4a|pdf|txt)$/i.test(
      trimmed
    )
  ) {
    return true;
  }
  if (trimmed.startsWith('/api/proxy-image?')) return true;
  return isSafeHttpUrl(trimmed);
}

export function isVideoMediaUrl(raw: string | undefined | null): boolean {
  if (!raw) return false;
  const clean = raw.trim().split(/[?#]/)[0].toLowerCase();
  return clean.endsWith('.mp4') || clean.endsWith('.webm') || clean.endsWith('.mov');
}

export function isAudioMediaUrl(raw: string | undefined | null): boolean {
  if (!raw) return false;
  const clean = raw.trim().split(/[?#]/)[0].toLowerCase();
  return (
    clean.endsWith('.mp3') ||
    clean.endsWith('.wav') ||
    clean.endsWith('.ogg') ||
    clean.endsWith('.m4a')
  );
}

export function isDocumentMediaUrl(raw: string | undefined | null): boolean {
  if (!raw) return false;
  const clean = raw.trim().split(/[?#]/)[0].toLowerCase();
  return clean.endsWith('.pdf') || clean.endsWith('.txt');
}

export function sanitizeExternalHref(raw: string | undefined | null): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    return '';
  }
  return '';
}

export function extractDomain(raw: string | undefined | null): string {
  if (!raw) return '';
  try {
    const parsed = new URL(raw.trim());
    return parsed.hostname.replace(/^www\./i, '');
  } catch {
    return '';
  }
}

export function extractFirstHttpUrl(raw: string | undefined | null): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const urlMatch = trimmed.match(/https?:\/\/[^\s"'<>]+/i);
  if (urlMatch) {
    return urlMatch[0].replace(/[),.;!?]+$/, '');
  }
  const bareMatch = trimmed.match(/^(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/[^\s"'<>]*)?$/i);
  if (bareMatch) {
    return `https://${bareMatch[0]}`;
  }
  return trimmed;
}

export function formatPriceDisplay(price: string, currency: string): string {
  const cleanPrice = price.trim();
  if (!cleanPrice) return '';
  const curr = currency.trim().toUpperCase();
  const symbols: Record<string, string> = {
    USD: '$',
    EUR: '€',
    GBP: '£',
    INR: '₹',
    JPY: '¥',
    CAD: 'CA$',
    AUD: 'A$',
  };
  if (/^[$€£₹¥]/.test(cleanPrice)) return cleanPrice;
  const sym = symbols[curr];
  if (sym) return `${sym}${cleanPrice}`;
  return curr ? `${curr} ${cleanPrice}` : cleanPrice;
}

export function formatTimestamp(ts: Timestamp | string | null | undefined): string {
  if (!ts) return 'Just now';
  let date: Date;
  if (typeof ts === 'string') {
    date = new Date(ts);
  } else if (typeof ts.toDate === 'function') {
    date = ts.toDate();
  } else {
    return 'Just now';
  }
  if (Number.isNaN(date.getTime())) return 'Just now';

  const diffMs = Date.now() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function slugId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : Math.random().toString(36).slice(2, 12);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}
