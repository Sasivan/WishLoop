import { createAvatar } from '@dicebear/core';
import {
  avataaars,
  bigSmile,
  bottts,
  funEmoji,
  lorelei,
  notionists,
  shapes,
  thumbs,
} from '@dicebear/collection';
import { isSafeHttpUrl } from './urlSafety';

export const DICEBEAR_STYLES = [
  { id: 'lorelei', label: 'Lorelei' },
  { id: 'notionists', label: 'Notionists' },
  { id: 'avataaars', label: 'Avataaars' },
  { id: 'thumbs', label: 'Thumbs' },
  { id: 'funEmoji', label: 'Emoji' },
  { id: 'bottts', label: 'Bottts' },
  { id: 'bigSmile', label: 'Smile' },
  { id: 'shapes', label: 'Shapes' },
] as const;

export type DiceBearStyleId = (typeof DICEBEAR_STYLES)[number]['id'];

export const DEFAULT_AVATAR_SEEDS: string[] = [
  'nova',
  'atlas',
  'luna',
  'orion',
  'maya',
  'kai',
  'iris',
  'zen',
  'milo',
  'aria',
  'theo',
  'cleo',
];

const STYLE_MAP = {
  lorelei,
  notionists,
  avataaars,
  thumbs,
  funEmoji,
  bottts,
  bigSmile,
  shapes,
} as const;

const AVATAR_REF_PREFIX = 'avatar:dicebear:';
const AVATAR_REF_REGEX = /^avatar:dicebear:([a-zA-Z]+):([a-zA-Z0-9_-]{1,64})$/;

const avatarUriCache = new Map<string, string>();

export function encodeDiceBearAvatar(style: DiceBearStyleId, seed: string): string {
  const cleanSeed = seed
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 48);
  return `${AVATAR_REF_PREFIX}${style}:${cleanSeed || 'nova'}`;
}

export function parseDiceBearAvatar(
  raw: string | undefined | null
): { style: DiceBearStyleId; seed: string } | null {
  if (!raw) return null;
  const match = raw.trim().match(AVATAR_REF_REGEX);
  if (!match) return null;
  const style = match[1] as DiceBearStyleId;
  if (!(style in STYLE_MAP)) return null;
  return { style, seed: match[2] };
}

export function isSafeAvatarRef(raw: string | undefined | null): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (parseDiceBearAvatar(trimmed)) return true;
  return isSafeHttpUrl(trimmed);
}

export function generateDiceBearDataUri(style: DiceBearStyleId, seed: string): string {
  const safeSeed = (seed || 'nova').trim().slice(0, 64) || 'nova';
  const cacheKey = `${style}:${safeSeed}`;
  const cached = avatarUriCache.get(cacheKey);
  if (cached) return cached;

  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const styleModule = STYLE_MAP[style] as any;
    const uri = createAvatar(styleModule, {
      seed: safeSeed,
      size: 128,
      radius: 16,
    }).toDataUri();
    avatarUriCache.set(cacheKey, uri);
    return uri;
  } catch {
    return '';
  }
}

export function resolveAvatarSrc(raw: string | undefined | null): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const parsed = parseDiceBearAvatar(trimmed);
  if (parsed) {
    return generateDiceBearDataUri(parsed.style, parsed.seed);
  }
  if (isSafeHttpUrl(trimmed)) {
    return trimmed;
  }
  return '';
}

export function generateRandomAvatarSeeds(count = 12): string[] {
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    const rand = Math.random().toString(36).slice(2, 8);
    out.push(`w${rand}${i}`);
  }
  return out;
}
