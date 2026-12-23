import type { InsightsWidgetId } from '../insights/widgetCatalogMeta';

export type HomeBlockType =
  | 'text'
  | 'code'
  | 'emoji'
  | 'sticker'
  | 'visual'
  | 'item'
  | 'conversation'
  | 'live_chat'
  | 'insight';

export type BlockTone = 'plain' | 'subtle' | 'accent';
export type EmojiSize = 'md' | 'lg' | 'xl';
export type FontFamilyOption = 'manrope' | 'jakarta' | 'dm' | 'serif' | 'mono';
export type TextAlignOption = 'left' | 'center' | 'right';
export type ShadowOption = 'none' | 'soft' | 'medium' | 'elevated';
export type CodeThemeOption = 'obsidian' | 'midnight' | 'slate' | 'paper' | 'terminal';
export type ImageFilterOption = 'none' | 'warm' | 'cool' | 'mono' | 'vivid' | 'soft';
export type FrameStyleOption = 'clean' | 'editorial' | 'polaroid' | 'minimal';
export type EmojiBackdropOption = 'none' | 'circle' | 'rounded' | 'square' | 'glow';
export type StickerVariantOption = 'badge' | 'ticket' | 'note' | 'quote';
export type CanvasBackdropOption = 'dots' | 'grid' | 'clean' | 'warm' | 'dark';

export type BorderStyleOption = 'solid' | 'dashed' | 'dotted' | 'none';
export type VerticalAlignOption = 'top' | 'center' | 'bottom';

export interface HomeBlockStyle {
  // Typography
  fontFamily?: FontFamilyOption;
  fontSize?: number; // body text px
  headingSize?: number; // heading px
  fontWeight?: 400 | 500 | 600 | 700;
  italic?: boolean;
  underline?: boolean;
  uppercase?: boolean;
  textAlign?: TextAlignOption;
  verticalAlign?: VerticalAlignOption;
  lineHeight?: number;
  letterSpacing?: number; // em
  textColor?: string;
  headingColor?: string;

  // Surface / Box
  bgMode?: 'default' | 'transparent' | 'subtle' | 'accent' | 'dark' | 'gradient' | 'custom';
  bgColor?: string;
  blockOpacity?: number; // 0.25 - 1 applied to whole card
  borderWidth?: number;
  borderStyle?: BorderStyleOption;
  borderColor?: string;
  borderRadius?: number;
  padding?: number;
  shadow?: ShadowOption;

  // Orientation, Flip & 3D Perspective
  rotation?: number; // degrees (-180..180)
  perspective?: number; // px (0 = off, 400..1600)
  rotateX?: number; // degrees (-25..25)
  rotateY?: number; // degrees (-25..25)
  flipX?: boolean;
  flipY?: boolean;

  // Constraints
  aspectLock?: boolean;

  // Code options
  codeTheme?: CodeThemeOption;
  showLineNumbers?: boolean;
  showHeader?: boolean;
  showCopyButton?: boolean;
  showLanguage?: boolean;
  wordWrap?: boolean;

  // Emoji options
  emojiPixelSize?: number;
  emojiBackdrop?: EmojiBackdropOption;
  emojiBackdropColor?: string;

  // Sticker options
  stickerVariant?: StickerVariantOption;
  stickerAccent?: string;
  stickerMeta?: string;

  // Visual / Media options
  filterPreset?: ImageFilterOption;
  frameStyle?: FrameStyleOption;
  opacity?: number; // 0.2 - 1 (media element opacity)
  brightness?: number; // 0.5 - 1.5
  contrast?: number; // 0.5 - 1.5
  saturation?: number; // 0 - 2
  blur?: number; // 0 - 10 px
  imageFit?: 'cover' | 'contain' | 'fill';
  videoControls?: boolean;
  videoAutoplay?: boolean;
  videoLoop?: boolean;
  videoMuted?: boolean;

  // Insight options
  showInsightHeader?: boolean;
  showInsightKind?: boolean;

  // Live chat options
  showChatHeader?: boolean;
  showChatComposer?: boolean;
  showChatReactions?: boolean;
}

export interface HomeBlock {
  id: string;
  type: HomeBlockType;
  x: number;
  y: number;
  w: number;
  h: number;
  z: number;
  tone: BlockTone;
  locked?: boolean;
  emptySlot?: boolean;
  title?: string;
  content?: string;
  language?: string;
  imageUrl?: string;
  mediaKind?: 'image' | 'video';
  caption?: string;
  altText?: string;
  imageFit?: 'cover' | 'contain';
  refKind?: 'node' | 'collection';
  refId?: string;
  channelId?: string;
  widgetId?: InsightsWidgetId;
  emoji?: string;
  emojiSize?: EmojiSize;
  style?: HomeBlockStyle;
}

export const GRID_STEP = 12;
export const MIN_W = 168;
export const MIN_H = 108;
export const CANVAS_MAX_WIDTH = 1280;
export const MAX_LOCAL_MEDIA_BYTES = 2_400_000;

export const BLOCK_TYPE_ORDER: HomeBlockType[] = [
  'text',
  'code',
  'emoji',
  'sticker',
  'visual',
  'insight',
  'item',
  'conversation',
  'live_chat',
];

export const BLOCK_TYPE_META: Record<
  HomeBlockType,
  {
    label: string;
    shortLabel: string;
    description: string;
    group: 'content' | 'media' | 'workspace';
    defaultW: number;
    defaultH: number;
  }
> = {
  text: {
    label: 'Text note',
    shortLabel: 'Text',
    description: 'Headings, prose, fonts, colors & cards',
    group: 'content',
    defaultW: 420,
    defaultH: 204,
  },
  code: {
    label: 'Markdown note',
    shortLabel: 'Markdown',
    description: 'Headings, checklists, tables & notes like Notion/Obsidian',
    group: 'content',
    defaultW: 444,
    defaultH: 264,
  },
  emoji: {
    label: 'Emoji & symbol',
    shortLabel: 'Emoji',
    description: 'Single or strip, size, tilt & backdrop',
    group: 'content',
    defaultW: 216,
    defaultH: 204,
  },
  sticker: {
    label: 'Sticker / ticket',
    shortLabel: 'Sticker',
    description: 'Tags, ticket stubs, notes & pull quotes',
    group: 'content',
    defaultW: 288,
    defaultH: 144,
  },
  visual: {
    label: 'Image or video',
    shortLabel: 'Media',
    description: 'Filters, frames, opacity & multi-format',
    group: 'media',
    defaultW: 420,
    defaultH: 276,
  },
  insight: {
    label: 'Insight visual',
    shortLabel: 'Insight',
    description: 'Live charts & tables from this Space',
    group: 'workspace',
    defaultW: 492,
    defaultH: 300,
  },
  item: {
    label: 'Space item / folder',
    shortLabel: 'Item',
    description: 'Pin any Loop, page, or folder',
    group: 'workspace',
    defaultW: 408,
    defaultH: 180,
  },
  conversation: {
    label: 'Conversation thread',
    shortLabel: 'Chat',
    description: 'Embedded mini discussion panel',
    group: 'workspace',
    defaultW: 300,
    defaultH: 360,
  },
  live_chat: {
    label: 'Live chat channel',
    shortLabel: 'Live chat',
    description: 'Real-time Messages channel widget',
    group: 'workspace',
    defaultW: 360,
    defaultH: 408,
  },
};

export const CODE_LANGUAGES = [
  'ts',
  'tsx',
  'js',
  'jsx',
  'json',
  'html',
  'css',
  'md',
  'sql',
  'py',
  'bash',
  'csv',
] as const;

export const CODE_THEMES: Record<
  CodeThemeOption,
  {
    label: string;
    bg: string;
    headerBg: string;
    text: string;
    muted: string;
    lineNum: string;
    border: string;
    keyword: string;
    string: string;
    number: string;
    comment: string;
  }
> = {
  obsidian: {
    label: 'Obsidian',
    bg: '#0B0B0F',
    headerBg: '#121218',
    text: '#E4E4E7',
    muted: '#71717A',
    lineNum: '#52525B',
    border: 'rgba(255,255,255,0.10)',
    keyword: '#FF5C8D',
    string: '#7DD3FC',
    number: '#FBBF24',
    comment: '#6B7280',
  },
  midnight: {
    label: 'Midnight',
    bg: '#0F172A',
    headerBg: '#162036',
    text: '#E2E8F0',
    muted: '#94A3B8',
    lineNum: '#475569',
    border: 'rgba(148,163,184,0.18)',
    keyword: '#A78BFA',
    string: '#6EE7B7',
    number: '#FDBA74',
    comment: '#64748B',
  },
  slate: {
    label: 'Warm Slate',
    bg: '#1C1917',
    headerBg: '#262220',
    text: '#F5F5F4',
    muted: '#A8A29E',
    lineNum: '#57534E',
    border: 'rgba(245,245,244,0.12)',
    keyword: '#FB7185',
    string: '#FCD34D',
    number: '#93C5FD',
    comment: '#78716C',
  },
  paper: {
    label: 'Light Paper',
    bg: '#FAFAF9',
    headerBg: '#F4F4F5',
    text: '#18181B',
    muted: '#71717A',
    lineNum: '#A1A1AA',
    border: '#E4E4E7',
    keyword: '#BE123C',
    string: '#0369A1',
    number: '#B45309',
    comment: '#71717A',
  },
  terminal: {
    label: 'Terminal',
    bg: '#07110D',
    headerBg: '#0C1B14',
    text: '#D1FAE5',
    muted: '#6EE7B7',
    lineNum: '#34D399',
    border: 'rgba(52,211,153,0.2)',
    keyword: '#34D399',
    string: '#A7F3D0',
    number: '#FDE68A',
    comment: '#4B7B65',
  },
};

export const FONT_FAMILIES: { id: FontFamilyOption; label: string; css: string }[] = [
  { id: 'manrope', label: 'Manrope', css: '"Manrope", "Plus Jakarta Sans", system-ui, sans-serif' },
  { id: 'jakarta', label: 'Plus Jakarta', css: '"Plus Jakarta Sans", "Manrope", system-ui, sans-serif' },
  { id: 'dm', label: 'DM Sans', css: '"DM Sans", system-ui, sans-serif' },
  { id: 'serif', label: 'Editorial Serif', css: 'Georgia, "Times New Roman", serif' },
  { id: 'mono', label: 'JetBrains Mono', css: '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace' },
];

export const IMAGE_FILTER_PRESETS: {
  id: ImageFilterOption;
  label: string;
  brightness: number;
  contrast: number;
  saturation: number;
  blur: number;
  extra?: string;
}[] = [
  { id: 'none', label: 'Original', brightness: 1, contrast: 1, saturation: 1, blur: 0 },
  { id: 'warm', label: 'Warm', brightness: 1.04, contrast: 1.04, saturation: 1.15, blur: 0, extra: 'sepia(0.18)' },
  { id: 'cool', label: 'Cool', brightness: 1.02, contrast: 1.05, saturation: 0.92, blur: 0, extra: 'hue-rotate(12deg)' },
  { id: 'mono', label: 'Mono', brightness: 1.02, contrast: 1.15, saturation: 0, blur: 0 },
  { id: 'vivid', label: 'Vivid', brightness: 1.05, contrast: 1.12, saturation: 1.45, blur: 0 },
  { id: 'soft', label: 'Soft', brightness: 1.08, contrast: 0.9, saturation: 0.85, blur: 0 },
];

export const COLOR_SWATCHES = [
  '#18181B',
  '#52525B',
  '#FFFFFF',
  '#FF2469',
  '#2563EB',
  '#059669',
  '#D97706',
  '#7C3AED',
  '#0E7490',
  '#BE123C',
];

export const SURFACE_SWATCHES = [
  '#FFFFFF',
  '#F4F4F5',
  '#FFF1F2',
  '#EFF6FF',
  '#ECFDF5',
  '#FFFBEB',
  '#F5F3FF',
  '#18181B',
  '#0F172A',
  '#1C1917',
];

export const ACCEPTED_IMPORT_ATTR =
  'image/png,image/jpeg,image/webp,image/gif,image/svg+xml,image/avif,image/bmp,image/tiff,image/x-icon,video/mp4,video/webm,video/ogg,.png,.jpg,.jpeg,.webp,.gif,.svg,.avif,.bmp,.tif,.tiff,.ico,.mp4,.webm,.ogg,.mov,.ts,.tsx,.js,.jsx,.json,.css,.html,.md,.txt,.sql,.py,.csv,.sh,.yml,.yaml';

export const SAFE_IMAGE_DATA_URL =
  /^data:image\/(png|jpeg|jpg|webp|gif|avif|bmp|tiff|x-icon|vnd\.microsoft\.icon|svg\+xml);(charset=utf-8;)?base64,/i;
export const SAFE_VIDEO_DATA_URL = /^data:video\/(mp4|webm|ogg|quicktime);base64,/i;

export const EXT_TO_LANG: Record<string, string> = {
  ts: 'ts',
  tsx: 'tsx',
  js: 'js',
  jsx: 'jsx',
  json: 'json',
  html: 'html',
  htm: 'html',
  css: 'css',
  md: 'md',
  markdown: 'md',
  sql: 'sql',
  py: 'py',
  sh: 'bash',
  bash: 'bash',
  csv: 'csv',
  yml: 'md',
  yaml: 'md',
  txt: 'md',
};

export interface EmojiCategory {
  label: string;
  items: { char: string; name: string }[];
}

export const EMOJI_CATEGORIES: EmojiCategory[] = [
  {
    label: 'Smileys',
    items: [
      { char: '😀', name: 'grin happy smile' },
      { char: '😄', name: 'laugh joy smile' },
      { char: '😎', name: 'cool sunglasses' },
      { char: '🤩', name: 'star eyes excited' },
      { char: '🤔', name: 'think hmm' },
      { char: '🥳', name: 'party celebrate' },
      { char: '😌', name: 'calm relieved' },
      { char: '🙌', name: 'hands celebrate' },
      { char: '👏', name: 'clap bravo' },
      { char: '🤝', name: 'handshake deal' },
      { char: '🫶', name: 'heart hands love' },
      { char: '🔥', name: 'fire hot lit' },
      { char: '✨', name: 'sparkle magic shine' },
      { char: '👀', name: 'eyes look watch' },
      { char: '👍', name: 'thumbs up approve yes' },
      { char: '🧠', name: 'brain idea smart' },
      { char: '🫡', name: 'salute ready' },
      { char: '😇', name: 'angel clean' },
    ],
  },
  {
    label: 'Workspace',
    items: [
      { char: '📌', name: 'pin bookmark' },
      { char: '📋', name: 'clipboard spec' },
      { char: '🗂️', name: 'folders organize' },
      { char: '📁', name: 'folder directory' },
      { char: '📝', name: 'memo note write' },
      { char: '💡', name: 'lightbulb idea' },
      { char: '🎯', name: 'target goal focus' },
      { char: '🚀', name: 'rocket launch ship' },
      { char: '✅', name: 'check done approved' },
      { char: '⏳', name: 'hourglass wait pending' },
      { char: '⭐', name: 'star favorite' },
      { char: '🏆', name: 'trophy winner best' },
      { char: '🔖', name: 'tag bookmark label' },
      { char: '📊', name: 'chart graph data' },
      { char: '📈', name: 'trend up growth' },
      { char: '🗓️', name: 'calendar schedule date' },
      { char: '⚡', name: 'bolt fast energy' },
      { char: '🧩', name: 'puzzle piece module' },
    ],
  },
  {
    label: 'Design & Tech',
    items: [
      { char: '🎨', name: 'palette art design' },
      { char: '🖥️', name: 'desktop monitor screen' },
      { char: '💻', name: 'laptop code dev' },
      { char: '⌨️', name: 'keyboard typing' },
      { char: '🖱️', name: 'mouse click' },
      { char: '🎧', name: 'headphones audio' },
      { char: '📷', name: 'camera photo' },
      { char: '📐', name: 'ruler triangle layout' },
      { char: '⚙️', name: 'gear settings config' },
      { char: '📱', name: 'phone mobile app' },
      { char: '🧪', name: 'lab experiment test' },
      { char: '🎬', name: 'video film clip' },
      { char: '🖼️', name: 'frame picture image' },
      { char: '🔗', name: 'link url chain' },
      { char: '🛠️', name: 'tools build fix' },
      { char: '🧱', name: 'brick block layer' },
      { char: '📦', name: 'package box ship' },
      { char: '🤖', name: 'bot auto' },
    ],
  },
  {
    label: 'Objects',
    items: [
      { char: '🪑', name: 'chair furniture desk' },
      { char: '☕', name: 'coffee cup break' },
      { char: '🪴', name: 'plant pot green' },
      { char: '🕯️', name: 'candle warm mood' },
      { char: '🛍️', name: 'shopping bag wish' },
      { char: '🏠', name: 'home house' },
      { char: '✈️', name: 'airplane travel trip' },
      { char: '🎒', name: 'backpack carry gear' },
      { char: '🎵', name: 'music note sound' },
      { char: '📚', name: 'books read docs' },
      { char: '💳', name: 'card budget price' },
      { char: '🎟️', name: 'ticket pass stub' },
      { char: '🏷️', name: 'price tag label' },
      { char: '🗝️', name: 'key unlock access' },
      { char: '🧭', name: 'compass direction' },
      { char: '🕰️', name: 'clock time' },
      { char: '🪔', name: 'lamp light glow' },
      { char: '🎁', name: 'gift present box' },
    ],
  },
  {
    label: 'Symbols',
    items: [
      { char: '❤️', name: 'red heart love' },
      { char: '🩷', name: 'pink heart' },
      { char: '💜', name: 'purple heart' },
      { char: '💙', name: 'blue heart' },
      { char: '💚', name: 'green heart' },
      { char: '🧡', name: 'orange heart' },
      { char: '🖤', name: 'black heart' },
      { char: '🤍', name: 'white heart' },
      { char: '💎', name: 'diamond gem premium' },
      { char: '🔒', name: 'lock private secure' },
      { char: '🌐', name: 'globe public web' },
      { char: '🎉', name: 'confetti party' },
      { char: '➡️', name: 'arrow right next' },
      { char: '↗️', name: 'arrow up right open' },
      { char: '⭕', name: 'circle ring' },
      { char: '🔺', name: 'triangle red up' },
      { char: '◼️', name: 'square black' },
      { char: '✦', name: 'four point star' },
    ],
  },
];

export const STICKER_PRESETS: {
  id: string;
  label: string;
  variant: StickerVariantOption;
  title: string;
  content: string;
  emoji: string;
  accent: string;
  meta: string;
  rotation: number;
}[] = [
  {
    id: 'ticket_pick',
    label: 'Decision Ticket',
    variant: 'ticket',
    title: 'Shortlist Pass',
    content: 'Final review scheduled before ordering.',
    emoji: '🎟️',
    accent: '#FF2469',
    meta: 'Priority · Q1',
    rotation: -1.5,
  },
  {
    id: 'status_badge',
    label: 'Milestone Tag',
    variant: 'badge',
    title: 'Ready for review',
    content: 'All specs and links verified.',
    emoji: '✅',
    accent: '#059669',
    meta: 'Approved',
    rotation: 0,
  },
  {
    id: 'sticky_note',
    label: 'Pinned Note',
    variant: 'note',
    title: 'Double-check sizing',
    content: 'Confirm desk clearance and cable tray width before locking.',
    emoji: '📌',
    accent: '#D97706',
    meta: 'Reminder',
    rotation: 1.5,
  },
  {
    id: 'pull_quote',
    label: 'Quote Card',
    variant: 'quote',
    title: 'Design direction',
    content: 'Calm neutrals, crisp type, and one unmistakable focal point.',
    emoji: '“',
    accent: '#2563EB',
    meta: 'North Star',
    rotation: 0,
  },
];

export function snap(value: number, enabled: boolean): number {
  if (!enabled) return Math.round(value);
  return Math.round(value / GRID_STEP) * GRID_STEP;
}

export function makeBlockId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

export function buildBlockTransformCss(style?: HomeBlockStyle): string | undefined {
  if (!style) return undefined;
  const parts: string[] = [];
  const perspective = style.perspective ?? 0;
  const rotateX = style.rotateX ?? 0;
  const rotateY = style.rotateY ?? 0;
  const rotation = style.rotation ?? 0;
  if (perspective > 0 && (rotateX !== 0 || rotateY !== 0)) {
    parts.push(`perspective(${perspective}px)`);
  }
  if (rotateX !== 0) parts.push(`rotateX(${rotateX}deg)`);
  if (rotateY !== 0) parts.push(`rotateY(${rotateY}deg)`);
  if (rotation !== 0) parts.push(`rotate(${rotation}deg)`);
  if (style.flipX) parts.push('scaleX(-1)');
  if (style.flipY) parts.push('scaleY(-1)');
  return parts.length > 0 ? parts.join(' ') : undefined;
}

export type LayerMoveDirection = 'front' | 'forward' | 'backward' | 'back';

export function moveBlockLayer(
  blocks: HomeBlock[],
  id: string,
  direction: LayerMoveDirection
): HomeBlock[] {
  const ordered = [...blocks].sort((a, b) => a.z - b.z);
  const idx = ordered.findIndex((b) => b.id === id);
  if (idx === -1) return blocks;

  const [item] = ordered.splice(idx, 1);
  if (direction === 'front') {
    ordered.push(item);
  } else if (direction === 'back') {
    ordered.unshift(item);
  } else if (direction === 'forward') {
    ordered.splice(Math.min(ordered.length, idx + 1), 0, item);
  } else {
    ordered.splice(Math.max(0, idx - 1), 0, item);
  }

  const nextZ = new Map<string, number>();
  ordered.forEach((b, i) => nextZ.set(b.id, i + 1));
  return blocks.map((b) => {
    const z = nextZ.get(b.id);
    return z !== undefined && z !== b.z ? { ...b, z } : b;
  });
}

export function resolveFontCss(family?: FontFamilyOption): string {
  return FONT_FAMILIES.find((f) => f.id === family)?.css || FONT_FAMILIES[0].css;
}

export function resolveShadowCss(shadow?: ShadowOption): string | undefined {
  switch (shadow) {
    case 'none':
      return 'none';
    case 'soft':
      return '0 4px 16px rgba(0,0,0,0.06)';
    case 'medium':
      return '0 10px 28px rgba(0,0,0,0.12)';
    case 'elevated':
      return '0 18px 42px rgba(0,0,0,0.20)';
    default:
      return undefined;
  }
}

export function resolveMediaFilterCss(style?: HomeBlockStyle): string {
  if (!style) return 'none';
  const preset = IMAGE_FILTER_PRESETS.find((p) => p.id === style.filterPreset);
  const b = style.brightness ?? preset?.brightness ?? 1;
  const c = style.contrast ?? preset?.contrast ?? 1;
  const s = style.saturation ?? preset?.saturation ?? 1;
  const blur = style.blur ?? preset?.blur ?? 0;
  const parts = [`brightness(${b})`, `contrast(${c})`, `saturate(${s})`];
  if (blur > 0) parts.push(`blur(${blur}px)`);
  if (preset?.extra) parts.push(preset.extra);
  return parts.join(' ');
}

export function createDefaultStyle(type: HomeBlockType): HomeBlockStyle {
  if (type === 'text') {
    return {
      fontFamily: 'manrope',
      headingSize: 20,
      fontSize: 14,
      fontWeight: 400,
      textAlign: 'left',
      lineHeight: 1.55,
      letterSpacing: 0,
      bgMode: 'default',
      borderRadius: 12,
      padding: 16,
      shadow: 'none',
    };
  }
  if (type === 'code') {
    return {
      codeTheme: 'obsidian',
      fontSize: 12,
      lineHeight: 1.55,
      showLineNumbers: true,
      showHeader: true,
      showCopyButton: true,
      showLanguage: true,
      wordWrap: false,
      borderRadius: 12,
      shadow: 'none',
    };
  }
  if (type === 'emoji') {
    return {
      emojiPixelSize: 64,
      emojiBackdrop: 'none',
      emojiBackdropColor: '#FFF1F2',
      rotation: 0,
      bgMode: 'default',
      borderRadius: 12,
      shadow: 'none',
    };
  }
  if (type === 'sticker') {
    return {
      stickerVariant: 'ticket',
      stickerAccent: '#FF2469',
      stickerMeta: 'Priority',
      rotation: -1,
      borderRadius: 14,
      shadow: 'soft',
    };
  }
  if (type === 'visual') {
    return {
      imageFit: 'cover',
      filterPreset: 'none',
      frameStyle: 'clean',
      opacity: 1,
      brightness: 1,
      contrast: 1,
      saturation: 1,
      blur: 0,
      borderRadius: 12,
      shadow: 'none',
      videoControls: true,
      videoAutoplay: false,
      videoLoop: false,
      videoMuted: true,
    };
  }
  if (type === 'insight') {
    return {
      showInsightHeader: true,
      showInsightKind: true,
      bgMode: 'default',
      borderRadius: 12,
      padding: 12,
      shadow: 'none',
    };
  }
  if (type === 'live_chat') {
    return {
      showChatHeader: true,
      showChatComposer: true,
      showChatReactions: true,
      bgMode: 'default',
      borderRadius: 12,
      shadow: 'none',
    };
  }
  return {
    bgMode: 'default',
    borderRadius: 12,
    shadow: 'none',
  };
}
