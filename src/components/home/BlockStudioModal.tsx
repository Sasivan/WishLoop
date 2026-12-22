import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  AlignCenter,
  AlignLeft,
  AlignRight,
  AlignVerticalJustifyCenter,
  AlignVerticalJustifyEnd,
  AlignVerticalJustifyStart,
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  ArrowUpToLine,
  Bold,
  FlipHorizontal2,
  FlipVertical2,
  Italic,
  Lock,
  Minus,
  Plus,
  RotateCcw,
  Sparkles,
  Underline,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import type {
  BranchMessage,
  ChatChannel,
  ChatMessage,
  CollectionItem,
  DecisionEvent,
  LoopNode,
  Space,
  SpaceMember,
} from '../../types/wishloop';
import { WIDGET_CATALOG, type InsightsWidgetId } from '../insights/widgetCatalogMeta';
import type { ProfileTarget } from '../UserProfilePanel';
import {
  BLOCK_TYPE_ICONS,
  IconButton,
  SearchInput,
  contrastInkForHex,
  contrastRatio,
} from '../ui/WorkspacePrimitives';
import {
  HomeBlockRenderer,
  getBlockOuterVisualStyle,
  isVideoUrl,
} from './HomeBlockRenderer';
import {
  ACCEPTED_IMPORT_ATTR,
  BLOCK_TYPE_META,
  BLOCK_TYPE_ORDER,
  CODE_LANGUAGES,
  CODE_THEMES,
  COLOR_SWATCHES,
  EMOJI_CATEGORIES,
  EXT_TO_LANG,
  FONT_FAMILIES,
  IMAGE_FILTER_PRESETS,
  MAX_LOCAL_MEDIA_BYTES,
  MIN_H,
  MIN_W,
  STICKER_PRESETS,
  SURFACE_SWATCHES,
  createDefaultStyle,
  makeBlockId,
  type BorderStyleOption,
  type CodeThemeOption,
  type EmojiBackdropOption,
  type FontFamilyOption,
  type FrameStyleOption,
  type HomeBlock,
  type HomeBlockStyle,
  type HomeBlockType,
  type ImageFilterOption,
  type LayerMoveDirection,
  type ShadowOption,
  type StickerVariantOption,
  type VerticalAlignOption,
} from './homeCanvasTypes';

type PreviewBgOption = 'match' | 'dots' | 'grid' | 'light' | 'dark' | 'warm' | 'rose';

interface BlockStudioModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  initialType: HomeBlockType;
  initialBlock?: HomeBlock | null;
  layerIndex?: number;
  totalLayers?: number;
  onMoveLayer?: (id: string, direction: LayerMoveDirection) => void;
  space: Space;
  collections: CollectionItem[];
  nodes: LoopNode[];
  members: SpaceMember[];
  decisions: DecisionEvent[];
  globalMessages: BranchMessage[];
  messagesByNode?: Record<string, BranchMessage[]>;
  channels?: ChatChannel[];
  channelMessagesByKey?: Record<string, ChatMessage[]>;
  currentUserId?: string;
  theme: 'light' | 'dark';
  isDemo: boolean;
  onOpenProfile?: (target: ProfileTarget) => void;
  onClose: () => void;
  onApply: (blocks: HomeBlock[], mode: 'create' | 'edit') => void;
}

const PREVIEW_BG_OPTIONS: { id: PreviewBgOption; label: string }[] = [
  { id: 'match', label: 'Canvas' },
  { id: 'dots', label: 'Dots' },
  { id: 'grid', label: 'Grid' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
  { id: 'warm', label: 'Paper' },
  { id: 'rose', label: 'Tint' },
];

function createDraftBlock(
  type: HomeBlockType,
  space: Space,
  nodes: LoopNode[],
  collections: CollectionItem[],
  channels: ChatChannel[] = []
): HomeBlock {
  const meta = BLOCK_TYPE_META[type];
  const base: HomeBlock = {
    id: makeBlockId(type),
    type,
    x: 0,
    y: 0,
    w: meta.defaultW,
    h: meta.defaultH,
    z: 1,
    tone: 'plain',
    style: createDefaultStyle(type),
  };

  if (type === 'text') {
    base.title = 'Design Brief';
    base.content =
      'Capture decisions, descriptions, key links, or context right on your Home canvas. Customize font, color, spacing, and surface to match your space.';
    base.caption = `${space.name} · Overview`;
  } else if (type === 'code') {
    base.title = 'spaceConfig.ts';
    base.language = 'ts';
    base.content = `// Space configuration snippet\nexport const workspace = {\n  name: "${space.name}",\n  visibility: "${space.visibility}",\n  items: ${nodes.length},\n  folders: ${collections.filter((c) => c.kind !== 'page').length},\n};`;
  } else if (type === 'emoji') {
    base.title = 'Mood';
    base.emoji = '🎯';
    base.emojiSize = 'xl';
    base.caption = 'Focus goal';
  } else if (type === 'sticker') {
    const preset = STICKER_PRESETS[0];
    base.title = preset.title;
    base.content = preset.content;
    base.emoji = preset.emoji;
    base.caption = `${space.name} pass`;
    base.style = {
      ...base.style,
      stickerVariant: preset.variant,
      stickerAccent: preset.accent,
      stickerMeta: preset.meta,
      rotation: preset.rotation,
    };
  } else if (type === 'visual') {
    base.title = 'Visual';
    base.imageUrl = '';
    base.mediaKind = 'image';
    base.caption = '';
    base.imageFit = 'cover';
  } else if (type === 'insight') {
    const w = WIDGET_CATALOG[0];
    base.widgetId = w.id;
    base.title = w.title;
  } else if (type === 'item') {
    base.title = 'Space item';
    base.refKind = nodes[0] ? 'node' : 'collection';
    base.refId = nodes[0]?.id || collections[0]?.id || '';
  } else if (type === 'conversation') {
    base.title = 'Conversation';
    base.refId = nodes[0]?.id || '';
  } else if (type === 'live_chat') {
    base.title = 'Live chat';
    base.channelId = channels[0]?.id || 'general';
  }

  return base;
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <div className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 mb-2">
      {children}
    </div>
  );
}

function FieldLabel({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2 mb-1">
      <span className="text-[11px] font-medium text-zinc-600 dark:text-zinc-300">{children}</span>
      {right && <span className="text-[10px] font-mono tabular-nums text-zinc-400">{right}</span>}
    </div>
  );
}

function ToggleChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`px-2.5 h-7 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1 ${
        active
          ? 'border-[#FF2469] bg-rose-50/80 dark:bg-[#FF2469]/15 text-[#E11D58] dark:text-[#FF5C8D]'
          : 'border-zinc-200 dark:border-white/12 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-white/6'
      }`}
    >
      {children}
    </button>
  );
}

function ColorSwatchRow({
  value,
  swatches,
  onChange,
}: {
  value?: string;
  swatches: string[];
  onChange: (next: string) => void;
}) {
  return (
    <div className="flex items-center flex-wrap gap-1.5">
      {swatches.map((hex) => {
        const active = (value || '').toLowerCase() === hex.toLowerCase();
        return (
          <button
            key={hex}
            type="button"
            title={hex}
            onClick={() => onChange(hex)}
            style={{ backgroundColor: hex }}
            className={`w-6 h-6 rounded-md border transition-transform cursor-pointer ${
              active
                ? 'border-[#FF2469] ring-2 ring-[#FF2469]/35 scale-105'
                : 'border-zinc-300/80 dark:border-white/20 hover:scale-105'
            }`}
          />
        );
      })}
      <label
        title="Custom color"
        className="w-6 h-6 rounded-md border border-dashed border-zinc-300 dark:border-white/25 flex items-center justify-center cursor-pointer overflow-hidden relative text-[10px] text-zinc-400"
      >
        +
        <input
          type="color"
          value={value && /^#[0-9a-f]{6}$/i.test(value) ? value : '#FF2469'}
          onChange={(e) => onChange(e.target.value)}
          className="absolute inset-0 opacity-0 cursor-pointer"
        />
      </label>
    </div>
  );
}

export function BlockStudioModal({
  open,
  mode,
  initialType,
  initialBlock,
  layerIndex,
  totalLayers,
  onMoveLayer,
  space,
  collections,
  nodes,
  members,
  decisions,
  globalMessages,
  messagesByNode,
  channels = [],
  channelMessagesByKey,
  currentUserId,
  theme,
  isDemo,
  onOpenProfile,
  onClose,
  onApply,
}: BlockStudioModalProps) {
  const [draft, setDraft] = useState<HomeBlock>(() =>
    mode === 'edit' && initialBlock
      ? {
          ...initialBlock,
          style: { ...createDefaultStyle(initialBlock.type), ...(initialBlock.style || {}) },
        }
      : createDraftBlock(initialType, space, nodes, collections, channels)
  );
  const [previewBg, setPreviewBg] = useState<PreviewBgOption>('match');
  const [previewZoom, setPreviewZoom] = useState<0.75 | 1 | 1.15>(1);
  const [emojiTab, setEmojiTab] = useState(0);
  const [emojiQuery, setEmojiQuery] = useState('');
  const [emojiAppendMode, setEmojiAppendMode] = useState(false);
  const [itemQuery, setItemQuery] = useState('');
  const [queuedMedia, setQueuedMedia] = useState<
    { url: string; kind: 'image' | 'video'; name: string }[]
  >([]);
  const [uploadError, setUploadError] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    if (mode === 'edit' && initialBlock) {
      setDraft({
        ...initialBlock,
        style: { ...createDefaultStyle(initialBlock.type), ...(initialBlock.style || {}) },
      });
    } else {
      setDraft(createDraftBlock(initialType, space, nodes, collections, channels));
    }
    setQueuedMedia([]);
    setUploadError('');
    setEmojiQuery('');
    setItemQuery('');
    setPreviewZoom(1);
    setPreviewBg('match');
  }, [open, mode, initialType, initialBlock, space, nodes, collections, channels]);

  useEffect(() => {
    if (!open) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [open, onClose]);

  const s = draft.style || {};

  const patchDraft = (patch: Partial<HomeBlock>) => {
    setDraft((prev) => ({ ...prev, ...patch }));
  };

  const patchStyle = (patch: Partial<HomeBlockStyle>) => {
    setDraft((prev) => ({
      ...prev,
      style: { ...(prev.style || {}), ...patch },
    }));
  };

  const switchType = (nextType: HomeBlockType) => {
    if (nextType === draft.type) return;
    const fresh = createDraftBlock(nextType, space, nodes, collections, channels);
    setDraft({
      ...fresh,
      id: draft.id,
      x: draft.x,
      y: draft.y,
      z: draft.z,
    });
    setQueuedMedia([]);
    setUploadError('');
  };

  const filteredEmojis = useMemo(() => {
    const q = emojiQuery.trim().toLowerCase();
    if (q) {
      return EMOJI_CATEGORIES.flatMap((cat) =>
        cat.items.filter((item) => item.name.toLowerCase().includes(q) || item.char === q)
      );
    }
    return (EMOJI_CATEGORIES[emojiTab] || EMOJI_CATEGORIES[0]).items;
  }, [emojiQuery, emojiTab]);

  const filteredSpaceItems = useMemo(() => {
    const q = itemQuery.trim().toLowerCase();
    return {
      nodes: nodes.filter(
        (n) => !q || n.title.toLowerCase().includes(q) || (n.source || '').toLowerCase().includes(q)
      ),
      collections: collections.filter((c) => !q || c.title.toLowerCase().includes(q)),
    };
  }, [nodes, collections, itemQuery]);

  const handleModalFiles = (files: FileList | File[]) => {
    setUploadError('');
    const list = Array.from(files);
    if (list.length === 0) return;

    const acceptedMedia: { url: string; kind: 'image' | 'video'; name: string }[] = [];
    let pending = 0;

    for (const file of list) {
      const ext = file.name.split('.').pop()?.toLowerCase() || '';
      const isImage =
        file.type.startsWith('image/') ||
        ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'avif', 'bmp', 'tif', 'tiff', 'ico'].includes(
          ext
        );
      const isVideo =
        file.type.startsWith('video/') || ['mp4', 'webm', 'ogg', 'mov'].includes(ext);
      const isCode =
        file.type.startsWith('text/') ||
        file.type === 'application/json' ||
        Boolean(EXT_TO_LANG[ext]);

      if (!isImage && !isVideo && !isCode) {
        setUploadError(`Unsupported format: ${file.name}`);
        continue;
      }

      if (isCode && !isImage && !isVideo) {
        const reader = new FileReader();
        reader.onload = () => {
          const text = typeof reader.result === 'string' ? reader.result : '';
          setDraft((prev) => ({
            ...prev,
            type: 'code',
            title: file.name,
            language: EXT_TO_LANG[ext] || 'md',
            content: text.slice(0, 40_000),
            style: { ...createDefaultStyle('code'), ...(prev.type === 'code' ? prev.style : {}) },
          }));
        };
        reader.readAsText(file);
        continue;
      }

      if (file.size > MAX_LOCAL_MEDIA_BYTES) {
        setUploadError(`${file.name} is over 2.4 MB. Resize it or paste a direct URL.`);
        continue;
      }

      pending++;
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = typeof reader.result === 'string' ? reader.result : '';
        if (dataUrl) {
          acceptedMedia.push({
            url: dataUrl,
            kind: isVideo ? 'video' : 'image',
            name: file.name.replace(/\.[^.]+$/, ''),
          });
        }
        pending--;
        if (pending === 0 && acceptedMedia.length > 0) {
          const first = acceptedMedia[0];
          setDraft((prev) => ({
            ...prev,
            type: 'visual',
            imageUrl: first.url,
            mediaKind: first.kind,
            title: first.name,
            caption: prev.caption || first.name,
          }));
          if (acceptedMedia.length > 1) {
            setQueuedMedia(acceptedMedia);
          } else {
            setQueuedMedia([]);
          }
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const handleApply = () => {
    const cleanedDraft: HomeBlock = { ...draft, emptySlot: false };
    if (mode === 'create' && draft.type === 'visual' && queuedMedia.length > 1) {
      const blocksToDrop: HomeBlock[] = queuedMedia.map((media, idx) => ({
        ...cleanedDraft,
        id: idx === 0 ? cleanedDraft.id : makeBlockId('visual'),
        imageUrl: media.url,
        mediaKind: media.kind,
        title: media.name,
        caption: media.name,
        emptySlot: false,
      }));
      onApply(blocksToDrop, mode);
      return;
    }
    onApply([cleanedDraft], mode);
  };

  const effectiveTheme = previewBg === 'dark' ? 'dark' : previewBg === 'light' ? 'light' : theme;
  const effectiveBgHex = useMemo(() => {
    const bgMode = s.bgMode || 'default';
    if (bgMode === 'custom' && s.bgColor) return s.bgColor;
    if (bgMode === 'dark') return '#0B0B0F';
    if (bgMode === 'accent') return effectiveTheme === 'dark' ? '#2A0E19' : '#FFF1F4';
    if (bgMode === 'subtle') return effectiveTheme === 'dark' ? '#121216' : '#F4F4F5';
    if (bgMode === 'gradient') return effectiveTheme === 'dark' ? '#1A1320' : '#FCEEF3';
    if (bgMode === 'transparent') {
      if (previewBg === 'dark') return '#050507';
      if (previewBg === 'warm') return '#F5F2EB';
      if (previewBg === 'light') return '#FFFFFF';
      return effectiveTheme === 'dark' ? '#050507' : '#FFFFFF';
    }
    return effectiveTheme === 'dark' ? '#08080A' : '#FFFFFF';
  }, [s.bgMode, s.bgColor, effectiveTheme, previewBg]);

  const effectiveTextHex =
    s.textColor || (effectiveTheme === 'dark' ? '#F4F4F5' : '#18181B');
  const textContrast = useMemo(
    () => contrastRatio(effectiveTextHex, effectiveBgHex),
    [effectiveTextHex, effectiveBgHex]
  );
  const hasContrastWarning = draft.type === 'text' && textContrast !== null && textContrast < 3.5;

  const previewStageStyle = useMemo<React.CSSProperties>(() => {
    if (previewBg === 'dots') {
      return {
        backgroundColor: theme === 'dark' ? '#050507' : '#FAFAFA',
        backgroundImage:
          theme === 'dark'
            ? 'radial-gradient(circle, rgba(255,255,255,0.16) 1px, transparent 1px)'
            : 'radial-gradient(circle, rgba(161,161,170,0.4) 1px, transparent 1px)',
        backgroundSize: '20px 20px',
      };
    }
    if (previewBg === 'grid') {
      const line = theme === 'dark' ? 'rgba(255,255,255,0.07)' : 'rgba(24,24,27,0.07)';
      return {
        backgroundColor: theme === 'dark' ? '#050507' : '#FAFAFA',
        backgroundImage: `linear-gradient(to right, ${line} 1px, transparent 1px), linear-gradient(to bottom, ${line} 1px, transparent 1px)`,
        backgroundSize: '24px 24px',
      };
    }
    if (previewBg === 'light') return { backgroundColor: '#FFFFFF' };
    if (previewBg === 'dark') return { backgroundColor: '#050507' };
    if (previewBg === 'warm') return { backgroundColor: '#F5F2EB' };
    if (previewBg === 'rose') {
      return {
        backgroundImage:
          'linear-gradient(135deg, rgba(255,36,105,0.10) 0%, rgba(244,244,245,0.9) 55%, rgba(99,102,241,0.08) 100%)',
      };
    }
    return {
      backgroundColor: theme === 'dark' ? '#020203' : '#F4F4F5',
      backgroundImage:
        theme === 'dark'
          ? 'radial-gradient(circle, rgba(255,255,255,0.10) 1px, transparent 1px)'
          : 'radial-gradient(circle, rgba(161,161,170,0.28) 1px, transparent 1px)',
      backgroundSize: '24px 24px',
    };
  }, [previewBg, theme]);

  if (!open) return null;

  const outerStyle = getBlockOuterVisualStyle(draft, false);

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[80] bg-black/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={mode === 'edit' ? `Customize ${draft.type} block` : 'Add and configure block'}
        onClick={(e) => e.stopPropagation()}
        className="w-[min(96vw,1220px)] h-[min(90vh,800px)] rounded-2xl border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#09090C] shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Top Studio Bar: Block Type Switcher */}
        <div className="px-4 py-2.5 border-b border-zinc-200 dark:border-white/10 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden min-w-0">
            {mode === 'edit' ? (
              <div className="flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-white whitespace-nowrap">
                {(() => {
                  const Icon = BLOCK_TYPE_ICONS[draft.type];
                  return <Icon className="w-4 h-4 text-[#FF2469]" />;
                })()}
                <span>Customize {BLOCK_TYPE_META[draft.type].shortLabel}</span>
              </div>
            ) : (
              BLOCK_TYPE_ORDER.map((typeKey) => {
                const Icon = BLOCK_TYPE_ICONS[typeKey];
                const active = draft.type === typeKey;
                return (
                  <button
                    key={typeKey}
                    type="button"
                    onClick={() => switchType(typeKey)}
                    className={`h-8 px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      active
                        ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900'
                        : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/8'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{BLOCK_TYPE_META[typeKey].shortLabel}</span>
                  </button>
                );
              })
            )}
          </div>

          <IconButton
            label="Close block studio"
            size="md"
            tone="ghost"
            onClick={onClose}
          >
            <X className="w-4 h-4" />
          </IconButton>
        </div>

        {/* Two-Panel Body */}
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
          {/* LEFT PANEL: Configuration Inspector */}
          <div className="w-full lg:w-[410px] xl:w-[430px] shrink-0 max-h-[48%] lg:max-h-none min-h-0 border-b lg:border-b-0 lg:border-r border-zinc-200 dark:border-white/10 overflow-y-auto saasto-scrollbar p-4 space-y-5 bg-white dark:bg-[#09090C]">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept={ACCEPTED_IMPORT_ATTR}
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  handleModalFiles(e.target.files);
                }
                e.target.value = '';
              }}
            />

            {/* TEXT CONFIG */}
            {draft.type === 'text' && (
              <>
                <div className="space-y-3">
                  <SectionTitle>Content</SectionTitle>
                  <div>
                    <FieldLabel>Heading</FieldLabel>
                    <input
                      type="text"
                      value={draft.title || ''}
                      onChange={(e) => patchDraft({ title: e.target.value })}
                      placeholder="Add a heading..."
                      className="w-full h-9 px-3 rounded-lg border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-[#111116] text-xs text-zinc-900 dark:text-white focus:outline-none focus:border-[#FF2469]"
                    />
                  </div>
                  <div>
                    <FieldLabel>Body text</FieldLabel>
                    <textarea
                      value={draft.content || ''}
                      onChange={(e) => patchDraft({ content: e.target.value })}
                      rows={4}
                      placeholder="Write notes, overview, or description..."
                      className="w-full p-2.5 rounded-lg border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-[#111116] text-xs text-zinc-900 dark:text-white focus:outline-none focus:border-[#FF2469] resize-y"
                    />
                  </div>
                  <div>
                    <FieldLabel>Footer label</FieldLabel>
                    <input
                      type="text"
                      value={draft.caption || ''}
                      onChange={(e) => patchDraft({ caption: e.target.value })}
                      placeholder="Optional caption or source"
                      className="w-full h-8 px-3 rounded-lg border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-[#111116] text-xs text-zinc-900 dark:text-white focus:outline-none focus:border-[#FF2469]"
                    />
                  </div>
                </div>

                <div className="pt-4 border-t border-zinc-100 dark:border-white/8 space-y-3">
                  <SectionTitle>Typography</SectionTitle>
                  <div>
                    <FieldLabel>Font family</FieldLabel>
                    <div className="grid grid-cols-2 gap-1.5">
                      {FONT_FAMILIES.map((font) => (
                        <button
                          key={font.id}
                          type="button"
                          onClick={() => patchStyle({ fontFamily: font.id as FontFamilyOption })}
                          style={{ fontFamily: font.css }}
                          className={`h-8 px-2.5 rounded-lg border text-xs truncate cursor-pointer transition-colors ${
                            (s.fontFamily || 'manrope') === font.id
                              ? 'border-[#FF2469] bg-rose-50/70 dark:bg-[#FF2469]/15 text-[#E11D58] dark:text-[#FF5C8D]'
                              : 'border-zinc-200 dark:border-white/12 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-white/6'
                          }`}
                        >
                          {font.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <FieldLabel right={`${s.headingSize ?? 20}px`}>Heading size</FieldLabel>
                      <input
                        type="range"
                        min={14}
                        max={48}
                        value={s.headingSize ?? 20}
                        onChange={(e) => patchStyle({ headingSize: Number(e.target.value) })}
                        className="w-full accent-[#FF2469]"
                      />
                    </div>
                    <div>
                      <FieldLabel right={`${s.fontSize ?? 14}px`}>Body size</FieldLabel>
                      <input
                        type="range"
                        min={11}
                        max={32}
                        value={s.fontSize ?? 14}
                        onChange={(e) => patchStyle({ fontSize: Number(e.target.value) })}
                        className="w-full accent-[#FF2469]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <FieldLabel right={`${(s.lineHeight ?? 1.55).toFixed(2)}`}>
                        Line height
                      </FieldLabel>
                      <input
                        type="range"
                        min={1.1}
                        max={2.1}
                        step={0.05}
                        value={s.lineHeight ?? 1.55}
                        onChange={(e) => patchStyle({ lineHeight: Number(e.target.value) })}
                        className="w-full accent-[#FF2469]"
                      />
                    </div>
                    <div>
                      <FieldLabel right={`${((s.letterSpacing ?? 0) * 100).toFixed(0)}`}>
                        Letter spacing
                      </FieldLabel>
                      <input
                        type="range"
                        min={-0.04}
                        max={0.14}
                        step={0.01}
                        value={s.letterSpacing ?? 0}
                        onChange={(e) => patchStyle({ letterSpacing: Number(e.target.value) })}
                        className="w-full accent-[#FF2469]"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <ToggleChip
                      active={(s.fontWeight ?? 400) >= 600}
                      onClick={() => patchStyle({ fontWeight: (s.fontWeight ?? 400) >= 600 ? 400 : 600 })}
                    >
                      <Bold className="w-3 h-3" />
                      Bold
                    </ToggleChip>
                    <ToggleChip
                      active={Boolean(s.italic)}
                      onClick={() => patchStyle({ italic: !s.italic })}
                    >
                      <Italic className="w-3 h-3" />
                      Italic
                    </ToggleChip>
                    <ToggleChip
                      active={Boolean(s.underline)}
                      onClick={() => patchStyle({ underline: !s.underline })}
                    >
                      <Underline className="w-3 h-3" />
                      Underline
                    </ToggleChip>
                    <ToggleChip
                      active={Boolean(s.uppercase)}
                      onClick={() => patchStyle({ uppercase: !s.uppercase })}
                    >
                      AA
                    </ToggleChip>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {(['left', 'center', 'right'] as const).map((align) => {
                      const Icon =
                        align === 'center' ? AlignCenter : align === 'right' ? AlignRight : AlignLeft;
                      return (
                        <ToggleChip
                          key={align}
                          active={(s.textAlign || 'left') === align}
                          onClick={() => patchStyle({ textAlign: align })}
                        >
                          <Icon className="w-3 h-3" />
                          <span className="capitalize">{align}</span>
                        </ToggleChip>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {(['top', 'center', 'bottom'] as VerticalAlignOption[]).map((va) => {
                      const Icon =
                        va === 'center'
                          ? AlignVerticalJustifyCenter
                          : va === 'bottom'
                          ? AlignVerticalJustifyEnd
                          : AlignVerticalJustifyStart;
                      return (
                        <ToggleChip
                          key={va}
                          active={(s.verticalAlign || 'top') === va}
                          onClick={() => patchStyle({ verticalAlign: va })}
                        >
                          <Icon className="w-3 h-3" />
                          <span className="capitalize">{va}</span>
                        </ToggleChip>
                      );
                    })}
                  </div>

                  <div>
                    <FieldLabel
                      right={
                        textContrast !== null
                          ? `${textContrast.toFixed(1)}:1`
                          : undefined
                      }
                    >
                      Text color
                    </FieldLabel>
                    <ColorSwatchRow
                      value={s.textColor}
                      swatches={COLOR_SWATCHES}
                      onChange={(hex) => patchStyle({ textColor: hex })}
                    />
                    {hasContrastWarning && (
                      <div className="mt-2 px-2.5 py-2 rounded-lg border border-amber-300/70 dark:border-amber-500/35 bg-amber-50/80 dark:bg-amber-950/30 flex items-center justify-between gap-2">
                        <span className="text-[10px] font-medium text-amber-800 dark:text-amber-200 inline-flex items-center gap-1.5">
                          <AlertTriangle className="w-3 h-3 shrink-0" />
                          Low readability ({textContrast?.toFixed(1)}:1)
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            patchStyle({ textColor: contrastInkForHex(effectiveBgHex) })
                          }
                          className="text-[10px] font-semibold text-amber-900 dark:text-amber-100 underline hover:opacity-80 cursor-pointer shrink-0 inline-flex items-center gap-1"
                        >
                          <Sparkles className="w-2.5 h-2.5" />
                          Auto-fix
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}

            {/* CODE CONFIG */}
            {draft.type === 'code' && (
              <>
                <div className="space-y-3">
                  <SectionTitle>Snippet</SectionTitle>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <FieldLabel>Title / filename</FieldLabel>
                      <input
                        type="text"
                        value={draft.title || ''}
                        onChange={(e) => patchDraft({ title: e.target.value })}
                        placeholder="snippet.ts"
                        className="w-full h-8 px-2.5 rounded-lg border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-[#111116] text-xs text-zinc-900 dark:text-white focus:outline-none focus:border-[#FF2469]"
                      />
                    </div>
                    <div>
                      <FieldLabel>Language</FieldLabel>
                      <select
                        value={draft.language || 'ts'}
                        onChange={(e) => patchDraft({ language: e.target.value })}
                        className="w-full h-8 px-2 rounded-lg border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-[#111116] text-xs font-mono text-zinc-900 dark:text-white focus:outline-none focus:border-[#FF2469]"
                      >
                        {CODE_LANGUAGES.map((lang) => (
                          <option key={lang} value={lang}>
                            {lang}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
                        Code
                      </span>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="text-[11px] font-medium text-[#E11D58] dark:text-[#FF5C8D] hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Upload className="w-3 h-3" />
                        Load file
                      </button>
                    </div>
                    <textarea
                      value={draft.content || ''}
                      onChange={(e) => patchDraft({ content: e.target.value })}
                      rows={6}
                      spellCheck={false}
                      className="w-full p-2.5 rounded-lg border border-zinc-200 dark:border-white/12 bg-zinc-950 text-zinc-100 font-mono text-xs focus:outline-none focus:border-[#FF2469] resize-y"
                    />
                  </div>
                </div>

                <div className="pt-4 border-t border-zinc-100 dark:border-white/8 space-y-3">
                  <SectionTitle>Theme &amp; Editor</SectionTitle>
                  <div className="flex flex-wrap gap-1.5">
                    {(Object.keys(CODE_THEMES) as CodeThemeOption[]).map((themeKey) => (
                      <ToggleChip
                        key={themeKey}
                        active={(s.codeTheme || 'obsidian') === themeKey}
                        onClick={() => patchStyle({ codeTheme: themeKey })}
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full border border-white/25 shrink-0"
                          style={{ backgroundColor: CODE_THEMES[themeKey].bg }}
                        />
                        {CODE_THEMES[themeKey].label}
                      </ToggleChip>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <FieldLabel right={`${s.fontSize ?? 12}px`}>Font size</FieldLabel>
                      <input
                        type="range"
                        min={10}
                        max={20}
                        value={s.fontSize ?? 12}
                        onChange={(e) => patchStyle({ fontSize: Number(e.target.value) })}
                        className="w-full accent-[#FF2469]"
                      />
                    </div>
                    <div>
                      <FieldLabel right={`${(s.lineHeight ?? 1.55).toFixed(2)}`}>
                        Line height
                      </FieldLabel>
                      <input
                        type="range"
                        min={1.2}
                        max={2.1}
                        step={0.05}
                        value={s.lineHeight ?? 1.55}
                        onChange={(e) => patchStyle({ lineHeight: Number(e.target.value) })}
                        className="w-full accent-[#FF2469]"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    <ToggleChip
                      active={s.showLineNumbers !== false}
                      onClick={() => patchStyle({ showLineNumbers: s.showLineNumbers === false })}
                    >
                      Line numbers
                    </ToggleChip>
                    <ToggleChip
                      active={s.showHeader !== false}
                      onClick={() => patchStyle({ showHeader: s.showHeader === false })}
                    >
                      Header
                    </ToggleChip>
                    <ToggleChip
                      active={s.showLanguage !== false}
                      onClick={() => patchStyle({ showLanguage: s.showLanguage === false })}
                    >
                      Language tag
                    </ToggleChip>
                    <ToggleChip
                      active={s.showCopyButton !== false}
                      onClick={() => patchStyle({ showCopyButton: s.showCopyButton === false })}
                    >
                      Copy button
                    </ToggleChip>
                    <ToggleChip
                      active={Boolean(s.wordWrap)}
                      onClick={() => patchStyle({ wordWrap: !s.wordWrap })}
                    >
                      Word wrap
                    </ToggleChip>
                  </div>
                </div>
              </>
            )}

            {/* EMOJI CONFIG */}
            {draft.type === 'emoji' && (
              <>
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <SectionTitle>Emoji Picker</SectionTitle>
                    <div className="flex items-center gap-1.5 mb-2">
                      <ToggleChip
                        active={emojiAppendMode}
                        onClick={() => setEmojiAppendMode((v) => !v)}
                      >
                        {emojiAppendMode ? 'Multi-emoji strip' : 'Single replace'}
                      </ToggleChip>
                      {draft.emoji && (
                        <button
                          type="button"
                          onClick={() => patchDraft({ emoji: '' })}
                          className="text-[10px] text-zinc-400 hover:text-rose-500 cursor-pointer"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>

                  <SearchInput
                    value={emojiQuery}
                    onChange={setEmojiQuery}
                    placeholder="Search emojis (rocket, fire, desk, check...)"
                    ariaLabel="Search emojis"
                  />

                  {!emojiQuery && (
                    <div className="flex items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                      {EMOJI_CATEGORIES.map((cat, idx) => (
                        <button
                          key={cat.label}
                          type="button"
                          onClick={() => setEmojiTab(idx)}
                          className={`px-2 py-1 rounded-md text-[10px] font-medium whitespace-nowrap cursor-pointer ${
                            emojiTab === idx
                              ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900'
                              : 'text-zinc-500 hover:bg-zinc-100 dark:hover:bg-white/8'
                          }`}
                        >
                          {cat.label}
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="grid grid-cols-6 gap-1 max-h-44 overflow-y-auto saasto-scrollbar p-1.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50/70 dark:bg-[#101015]">
                    {filteredEmojis.map((item) => (
                      <button
                        key={`${item.char}-${item.name}`}
                        type="button"
                        title={item.name}
                        onClick={() =>
                          patchDraft({
                            emoji: emojiAppendMode ? `${draft.emoji || ''}${item.char}` : item.char,
                          })
                        }
                        className="h-9 rounded-lg flex items-center justify-center text-xl hover:bg-white dark:hover:bg-white/12 transition-colors cursor-pointer"
                      >
                        {item.char}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pt-4 border-t border-zinc-100 dark:border-white/8 space-y-3">
                  <SectionTitle>Presentation</SectionTitle>
                  <div>
                    <FieldLabel>Caption / label</FieldLabel>
                    <input
                      type="text"
                      value={draft.caption || ''}
                      onChange={(e) => patchDraft({ caption: e.target.value })}
                      placeholder="Short label beneath emoji"
                      className="w-full h-8 px-3 rounded-lg border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-[#111116] text-xs text-zinc-900 dark:text-white focus:outline-none focus:border-[#FF2469]"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <FieldLabel right={`${s.emojiPixelSize ?? 64}px`}>Size</FieldLabel>
                      <input
                        type="range"
                        min={28}
                        max={120}
                        value={s.emojiPixelSize ?? 64}
                        onChange={(e) => patchStyle({ emojiPixelSize: Number(e.target.value) })}
                        className="w-full accent-[#FF2469]"
                      />
                    </div>
                    <div>
                      <FieldLabel right={`${s.rotation ?? 0}°`}>Tilt</FieldLabel>
                      <input
                        type="range"
                        min={-24}
                        max={24}
                        value={s.rotation ?? 0}
                        onChange={(e) => patchStyle({ rotation: Number(e.target.value) })}
                        className="w-full accent-[#FF2469]"
                      />
                    </div>
                  </div>
                  <div>
                    <FieldLabel>Backdrop shape</FieldLabel>
                    <div className="flex flex-wrap gap-1.5">
                      {(['none', 'circle', 'rounded', 'square', 'glow'] as EmojiBackdropOption[]).map(
                        (shape) => (
                          <ToggleChip
                            key={shape}
                            active={(s.emojiBackdrop || 'none') === shape}
                            onClick={() => patchStyle({ emojiBackdrop: shape })}
                          >
                            <span className="capitalize">{shape}</span>
                          </ToggleChip>
                        )
                      )}
                    </div>
                  </div>
                  {(s.emojiBackdrop || 'none') !== 'none' && (
                    <div>
                      <FieldLabel>Backdrop color</FieldLabel>
                      <ColorSwatchRow
                        value={s.emojiBackdropColor}
                        swatches={SURFACE_SWATCHES}
                        onChange={(hex) => patchStyle({ emojiBackdropColor: hex })}
                      />
                    </div>
                  )}
                  <div className="flex flex-wrap gap-1.5">
                    <ToggleChip
                      active={Boolean(s.flipX)}
                      onClick={() => patchStyle({ flipX: !s.flipX })}
                    >
                      <FlipHorizontal2 className="w-3 h-3" />
                      Flip H
                    </ToggleChip>
                    <ToggleChip
                      active={Boolean(s.flipY)}
                      onClick={() => patchStyle({ flipY: !s.flipY })}
                    >
                      <FlipVertical2 className="w-3 h-3" />
                      Flip V
                    </ToggleChip>
                  </div>
                </div>
              </>
            )}

            {/* STICKER / TICKET CONFIG */}
            {draft.type === 'sticker' && (
              <>
                <div className="space-y-3">
                  <SectionTitle>Quick Presets</SectionTitle>
                  <div className="grid grid-cols-2 gap-1.5">
                    {STICKER_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            title: preset.title,
                            content: preset.content,
                            emoji: preset.emoji,
                            style: {
                              ...prev.style,
                              stickerVariant: preset.variant,
                              stickerAccent: preset.accent,
                              stickerMeta: preset.meta,
                              rotation: preset.rotation,
                            },
                          }))
                        }
                        className="px-2.5 py-2 rounded-lg border border-zinc-200 dark:border-white/12 hover:border-[#FF2469]/60 text-left flex items-center gap-2 cursor-pointer transition-colors"
                      >
                        <span className="text-base leading-none">{preset.emoji}</span>
                        <span className="text-[11px] font-medium text-zinc-800 dark:text-zinc-200 truncate">
                          {preset.label}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pt-4 border-t border-zinc-100 dark:border-white/8 space-y-3">
                  <SectionTitle>Style &amp; Content</SectionTitle>
                  <div className="flex flex-wrap gap-1.5">
                    {(['ticket', 'badge', 'note', 'quote'] as StickerVariantOption[]).map((v) => (
                      <ToggleChip
                        key={v}
                        active={(s.stickerVariant || 'ticket') === v}
                        onClick={() => patchStyle({ stickerVariant: v })}
                      >
                        <span className="capitalize">{v}</span>
                      </ToggleChip>
                    ))}
                  </div>

                  <div className="grid grid-cols-[64px_1fr] gap-2">
                    <div>
                      <FieldLabel>Icon</FieldLabel>
                      <input
                        type="text"
                        value={draft.emoji || ''}
                        onChange={(e) => patchDraft({ emoji: e.target.value })}
                        className="w-full h-8 text-center text-base rounded-lg border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-[#111116] focus:outline-none focus:border-[#FF2469]"
                      />
                    </div>
                    <div>
                      <FieldLabel>Title</FieldLabel>
                      <input
                        type="text"
                        value={draft.title || ''}
                        onChange={(e) => patchDraft({ title: e.target.value })}
                        className="w-full h-8 px-2.5 rounded-lg border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-[#111116] text-xs text-zinc-900 dark:text-white focus:outline-none focus:border-[#FF2469]"
                      />
                    </div>
                  </div>

                  <div>
                    <FieldLabel>Description</FieldLabel>
                    <textarea
                      value={draft.content || ''}
                      onChange={(e) => patchDraft({ content: e.target.value })}
                      rows={3}
                      className="w-full p-2.5 rounded-lg border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-[#111116] text-xs text-zinc-900 dark:text-white focus:outline-none focus:border-[#FF2469] resize-y"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <FieldLabel>Tag / kicker</FieldLabel>
                      <input
                        type="text"
                        value={s.stickerMeta || ''}
                        onChange={(e) => patchStyle({ stickerMeta: e.target.value })}
                        placeholder="Priority · Q1"
                        className="w-full h-8 px-2.5 rounded-lg border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-[#111116] text-xs text-zinc-900 dark:text-white focus:outline-none focus:border-[#FF2469]"
                      />
                    </div>
                    <div>
                      <FieldLabel right={`${s.rotation ?? 0}°`}>Tilt</FieldLabel>
                      <input
                        type="range"
                        min={-8}
                        max={8}
                        step={0.5}
                        value={s.rotation ?? 0}
                        onChange={(e) => patchStyle({ rotation: Number(e.target.value) })}
                        className="w-full accent-[#FF2469] mt-2"
                      />
                    </div>
                  </div>

                  <div>
                    <FieldLabel>Accent color</FieldLabel>
                    <ColorSwatchRow
                      value={s.stickerAccent}
                      swatches={COLOR_SWATCHES}
                      onChange={(hex) => patchStyle({ stickerAccent: hex })}
                    />
                  </div>
                </div>
              </>
            )}

            {/* VISUAL / MEDIA CONFIG */}
            {draft.type === 'visual' && (
              <>
                <div className="space-y-3">
                  <SectionTitle>Source</SectionTitle>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (e.dataTransfer.files.length > 0) handleModalFiles(e.dataTransfer.files);
                    }}
                    className="w-full py-5 px-4 rounded-xl border border-dashed border-zinc-300 dark:border-white/20 hover:border-[#FF2469] bg-zinc-50/70 dark:bg-[#101015] flex flex-col items-center gap-1.5 text-center cursor-pointer transition-colors"
                  >
                    <Upload className="w-5 h-5 text-[#FF2469]" />
                    <span className="text-xs font-medium text-zinc-800 dark:text-zinc-200">
                      Upload or drop images &amp; videos
                    </span>
                    <span className="text-[10px] text-zinc-400">
                      PNG, JPG, WebP, GIF, SVG, AVIF, BMP, ICO, MP4, WebM
                    </span>
                  </button>

                  {queuedMedia.length > 1 && (
                    <div className="text-[11px] font-medium text-[#E11D58] dark:text-[#FF5C8D]">
                      {queuedMedia.length} files selected — clicking Apply will drop all of them.
                    </div>
                  )}

                  <div>
                    <FieldLabel>Direct image or video URL</FieldLabel>
                    <input
                      type="url"
                      value={draft.imageUrl?.startsWith('data:') ? '' : draft.imageUrl || ''}
                      onChange={(e) =>
                        patchDraft({
                          imageUrl: e.target.value,
                          mediaKind: isVideoUrl(e.target.value) ? 'video' : 'image',
                        })
                      }
                      placeholder={
                        draft.imageUrl?.startsWith('data:')
                          ? 'Imported local file (paste URL to replace)'
                          : 'https://...'
                      }
                      className="w-full h-8 px-2.5 rounded-lg border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-[#111116] text-xs text-zinc-900 dark:text-white focus:outline-none focus:border-[#FF2469]"
                    />
                  </div>

                  <div>
                    <FieldLabel>Caption</FieldLabel>
                    <input
                      type="text"
                      value={draft.caption || ''}
                      onChange={(e) => patchDraft({ caption: e.target.value })}
                      placeholder="Optional caption"
                      className="w-full h-8 px-2.5 rounded-lg border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-[#111116] text-xs text-zinc-900 dark:text-white focus:outline-none focus:border-[#FF2469]"
                    />
                  </div>
                </div>

                <div className="pt-4 border-t border-zinc-100 dark:border-white/8 space-y-3">
                  <SectionTitle>Frame &amp; Fit</SectionTitle>
                  <div className="flex flex-wrap gap-1.5">
                    {(['cover', 'contain', 'fill'] as const).map((fit) => (
                      <ToggleChip
                        key={fit}
                        active={(s.imageFit || draft.imageFit || 'cover') === fit}
                        onClick={() => {
                          patchDraft({ imageFit: fit === 'fill' ? 'cover' : fit });
                          patchStyle({ imageFit: fit });
                        }}
                      >
                        <span className="capitalize">{fit}</span>
                      </ToggleChip>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(['clean', 'editorial', 'polaroid', 'minimal'] as FrameStyleOption[]).map(
                      (frame) => (
                        <ToggleChip
                          key={frame}
                          active={(s.frameStyle || 'clean') === frame}
                          onClick={() => patchStyle({ frameStyle: frame })}
                        >
                          <span className="capitalize">{frame}</span>
                        </ToggleChip>
                      )
                    )}
                  </div>
                </div>

                <div className="pt-4 border-t border-zinc-100 dark:border-white/8 space-y-3">
                  <SectionTitle>Filters &amp; Adjustments</SectionTitle>
                  <div className="flex flex-wrap gap-1.5">
                    {IMAGE_FILTER_PRESETS.map((preset) => (
                      <ToggleChip
                        key={preset.id}
                        active={(s.filterPreset || 'none') === preset.id}
                        onClick={() =>
                          patchStyle({
                            filterPreset: preset.id as ImageFilterOption,
                            brightness: preset.brightness,
                            contrast: preset.contrast,
                            saturation: preset.saturation,
                            blur: preset.blur,
                          })
                        }
                      >
                        {preset.label}
                      </ToggleChip>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <FieldLabel right={`${Math.round((s.opacity ?? 1) * 100)}%`}>
                        Opacity
                      </FieldLabel>
                      <input
                        type="range"
                        min={0.2}
                        max={1}
                        step={0.05}
                        value={s.opacity ?? 1}
                        onChange={(e) => patchStyle({ opacity: Number(e.target.value) })}
                        className="w-full accent-[#FF2469]"
                      />
                    </div>
                    <div>
                      <FieldLabel right={`${Math.round((s.brightness ?? 1) * 100)}%`}>
                        Brightness
                      </FieldLabel>
                      <input
                        type="range"
                        min={0.5}
                        max={1.5}
                        step={0.05}
                        value={s.brightness ?? 1}
                        onChange={(e) => patchStyle({ brightness: Number(e.target.value) })}
                        className="w-full accent-[#FF2469]"
                      />
                    </div>
                    <div>
                      <FieldLabel right={`${Math.round((s.contrast ?? 1) * 100)}%`}>
                        Contrast
                      </FieldLabel>
                      <input
                        type="range"
                        min={0.5}
                        max={1.5}
                        step={0.05}
                        value={s.contrast ?? 1}
                        onChange={(e) => patchStyle({ contrast: Number(e.target.value) })}
                        className="w-full accent-[#FF2469]"
                      />
                    </div>
                    <div>
                      <FieldLabel right={`${s.blur ?? 0}px`}>Blur</FieldLabel>
                      <input
                        type="range"
                        min={0}
                        max={8}
                        step={0.5}
                        value={s.blur ?? 0}
                        onChange={(e) => patchStyle({ blur: Number(e.target.value) })}
                        className="w-full accent-[#FF2469]"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    <ToggleChip
                      active={Boolean(s.flipX)}
                      onClick={() => patchStyle({ flipX: !s.flipX })}
                    >
                      <FlipHorizontal2 className="w-3 h-3" />
                      Flip H
                    </ToggleChip>
                    <ToggleChip
                      active={Boolean(s.flipY)}
                      onClick={() => patchStyle({ flipY: !s.flipY })}
                    >
                      <FlipVertical2 className="w-3 h-3" />
                      Flip V
                    </ToggleChip>
                  </div>

                  {(draft.mediaKind === 'video' || isVideoUrl(draft.imageUrl)) && (
                    <div className="pt-3 border-t border-zinc-100 dark:border-white/8 space-y-2">
                      <SectionTitle>Video Playback</SectionTitle>
                      <div className="flex flex-wrap gap-1.5">
                        <ToggleChip
                          active={s.videoControls !== false}
                          onClick={() => patchStyle({ videoControls: s.videoControls === false })}
                        >
                          Controls
                        </ToggleChip>
                        <ToggleChip
                          active={Boolean(s.videoAutoplay)}
                          onClick={() => patchStyle({ videoAutoplay: !s.videoAutoplay })}
                        >
                          Autoplay
                        </ToggleChip>
                        <ToggleChip
                          active={Boolean(s.videoLoop)}
                          onClick={() => patchStyle({ videoLoop: !s.videoLoop })}
                        >
                          Loop
                        </ToggleChip>
                        <ToggleChip
                          active={s.videoMuted !== false}
                          onClick={() => patchStyle({ videoMuted: s.videoMuted === false })}
                        >
                          Muted
                        </ToggleChip>
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}

            {/* INSIGHT VISUAL CONFIG */}
            {draft.type === 'insight' && (
              <div className="space-y-4">
                <div>
                  <SectionTitle>Choose Insight Preset ({WIDGET_CATALOG.length})</SectionTitle>
                  <div className="space-y-1.5 max-h-72 overflow-y-auto saasto-scrollbar pr-1">
                    {WIDGET_CATALOG.map((w) => {
                      const Icon = w.icon;
                      const active = (draft.widgetId || 'pipeline') === w.id;
                      return (
                        <button
                          key={w.id}
                          type="button"
                          onClick={() =>
                            patchDraft({
                              widgetId: w.id as InsightsWidgetId,
                              title: w.title,
                            })
                          }
                          className={`w-full p-2.5 rounded-xl border text-left flex items-start gap-2.5 cursor-pointer transition-colors ${
                            active
                              ? 'border-[#FF2469] bg-rose-50/60 dark:bg-[#FF2469]/12'
                              : 'border-zinc-200 dark:border-white/10 hover:bg-zinc-50 dark:hover:bg-white/5'
                          }`}
                        >
                          <Icon className="w-4 h-4 text-[#FF2469] shrink-0 mt-0.5" />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-zinc-900 dark:text-white truncate">
                                {w.title}
                              </span>
                              <span className="text-[10px] font-mono text-zinc-400 shrink-0">
                                {w.kind}
                              </span>
                            </div>
                            <div className="text-[11px] text-zinc-500 dark:text-zinc-400 line-clamp-1 mt-0.5">
                              {w.subtitle}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-4 border-t border-zinc-100 dark:border-white/8 space-y-3">
                  <SectionTitle>Display Options</SectionTitle>
                  <div>
                    <FieldLabel>Custom title</FieldLabel>
                    <input
                      type="text"
                      value={draft.title || ''}
                      onChange={(e) => patchDraft({ title: e.target.value })}
                      className="w-full h-8 px-2.5 rounded-lg border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-[#111116] text-xs text-zinc-900 dark:text-white focus:outline-none focus:border-[#FF2469]"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <ToggleChip
                      active={s.showInsightHeader !== false}
                      onClick={() => patchStyle({ showInsightHeader: s.showInsightHeader === false })}
                    >
                      Show header
                    </ToggleChip>
                    <ToggleChip
                      active={s.showInsightKind !== false}
                      onClick={() => patchStyle({ showInsightKind: s.showInsightKind === false })}
                    >
                      Show chart type
                    </ToggleChip>
                  </div>
                </div>
              </div>
            )}

            {/* SPACE ITEM PICKER CONFIG */}
            {draft.type === 'item' && (
              <div className="space-y-3">
                <SectionTitle>Select from {space.name}</SectionTitle>
                <SearchInput
                  value={itemQuery}
                  onChange={setItemQuery}
                  placeholder="Search items, folders, or pages..."
                  ariaLabel="Search space items"
                />
                <div className="space-y-1 max-h-72 overflow-y-auto saasto-scrollbar">
                  {filteredSpaceItems.nodes.map((n) => {
                    const active = draft.refKind === 'node' && draft.refId === n.id;
                    return (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => patchDraft({ refKind: 'node', refId: n.id, title: n.title })}
                        className={`w-full px-2.5 py-2 rounded-lg text-left flex items-center justify-between gap-2 border cursor-pointer ${
                          active
                            ? 'border-[#FF2469] bg-rose-50/60 dark:bg-[#FF2469]/12'
                            : 'border-transparent hover:bg-zinc-100 dark:hover:bg-white/6'
                        }`}
                      >
                        <span className="text-xs font-medium text-zinc-900 dark:text-white truncate">
                          {n.title}
                        </span>
                        <span className="text-[10px] font-mono text-zinc-400 shrink-0">Item</span>
                      </button>
                    );
                  })}
                  {filteredSpaceItems.collections.map((c) => {
                    const active = draft.refKind === 'collection' && draft.refId === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() =>
                          patchDraft({ refKind: 'collection', refId: c.id, title: c.title })
                        }
                        className={`w-full px-2.5 py-2 rounded-lg text-left flex items-center justify-between gap-2 border cursor-pointer ${
                          active
                            ? 'border-[#FF2469] bg-rose-50/60 dark:bg-[#FF2469]/12'
                            : 'border-transparent hover:bg-zinc-100 dark:hover:bg-white/6'
                        }`}
                      >
                        <span className="text-xs font-medium text-zinc-900 dark:text-white truncate">
                          {c.title}
                        </span>
                        <span className="text-[10px] font-mono text-zinc-400 shrink-0">
                          {c.kind === 'page' ? 'Page' : 'Folder'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* CONVERSATION CONFIG */}
            {draft.type === 'conversation' && (
              <div className="space-y-3">
                <SectionTitle>Attached Thread</SectionTitle>
                <select
                  value={draft.refId || nodes[0]?.id || ''}
                  onChange={(e) => patchDraft({ refId: e.target.value })}
                  className="w-full h-9 px-3 rounded-lg border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-[#111116] text-xs text-zinc-900 dark:text-white focus:outline-none focus:border-[#FF2469]"
                >
                  {nodes.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.title}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-zinc-400">
                  Shows the latest live messages for the selected item directly on your Home board.
                </p>
              </div>
            )}

            {/* LIVE CHAT CHANNEL CONFIG */}
            {draft.type === 'live_chat' && (
              <div className="space-y-4">
                <div className="space-y-2.5">
                  <SectionTitle>Messages Channel</SectionTitle>
                  {channels.length > 0 ? (
                    <select
                      value={draft.channelId || channels[0]?.id || ''}
                      onChange={(e) => patchDraft({ channelId: e.target.value })}
                      className="w-full h-9 px-3 rounded-lg border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-[#111116] text-xs text-zinc-900 dark:text-white focus:outline-none focus:border-[#FF2469]"
                    >
                      {channels.map((ch) => (
                        <option key={ch.id} value={ch.id}>
                          #{ch.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div className="px-3 py-2.5 rounded-lg border border-dashed border-zinc-200 dark:border-white/15 text-[11px] text-zinc-400">
                      Open the Messages page once to create your Space channels.
                    </div>
                  )}
                  <p className="text-[11px] text-zinc-400">
                    Embeds a live channel feed from Messages with instant sending right on Home.
                  </p>
                </div>

                <div className="pt-4 border-t border-zinc-100 dark:border-white/8 space-y-2">
                  <SectionTitle>Display Options</SectionTitle>
                  <div className="flex flex-wrap gap-1.5">
                    <ToggleChip
                      active={s.showChatHeader !== false}
                      onClick={() => patchStyle({ showChatHeader: s.showChatHeader === false })}
                    >
                      Channel header
                    </ToggleChip>
                    <ToggleChip
                      active={s.showChatComposer !== false}
                      onClick={() => patchStyle({ showChatComposer: s.showChatComposer === false })}
                    >
                      Message box
                    </ToggleChip>
                    <ToggleChip
                      active={s.showChatReactions !== false}
                      onClick={() =>
                        patchStyle({ showChatReactions: s.showChatReactions === false })
                      }
                    >
                      Reactions
                    </ToggleChip>
                  </div>
                </div>
              </div>
            )}

            {/* SHARED SURFACE, BORDER, PERSPECTIVE & CONSTRAINTS */}
            <div className="pt-4 border-t border-zinc-100 dark:border-white/8 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <SectionTitle>Surface &amp; Box</SectionTitle>
                <button
                  type="button"
                  onClick={() => patchStyle(createDefaultStyle(draft.type))}
                  className="text-[10px] font-medium text-zinc-400 hover:text-[#FF2469] inline-flex items-center gap-1 cursor-pointer mb-2"
                >
                  <RotateCcw className="w-2.5 h-2.5" />
                  Reset style
                </button>
              </div>

              {draft.type !== 'code' && draft.type !== 'sticker' && (
                <>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        ['default', 'Default'],
                        ['subtle', 'Subtle'],
                        ['accent', 'Rose tint'],
                        ['dark', 'Dark'],
                        ['gradient', 'Gradient'],
                        ['transparent', 'None'],
                      ] as const
                    ).map(([modeKey, label]) => (
                      <ToggleChip
                        key={modeKey}
                        active={(s.bgMode || 'default') === modeKey}
                        onClick={() => patchStyle({ bgMode: modeKey })}
                      >
                        {label}
                      </ToggleChip>
                    ))}
                  </div>
                  <div>
                    <FieldLabel>Custom background</FieldLabel>
                    <ColorSwatchRow
                      value={s.bgColor}
                      swatches={SURFACE_SWATCHES}
                      onChange={(hex) => patchStyle({ bgMode: 'custom', bgColor: hex })}
                    />
                  </div>
                </>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <FieldLabel right={`${s.borderRadius ?? 12}px`}>Corner radius</FieldLabel>
                  <input
                    type="range"
                    min={0}
                    max={36}
                    value={s.borderRadius ?? 12}
                    onChange={(e) => patchStyle({ borderRadius: Number(e.target.value) })}
                    className="w-full accent-[#FF2469]"
                  />
                </div>
                <div>
                  <FieldLabel right={`${s.padding ?? 16}px`}>Padding</FieldLabel>
                  <input
                    type="range"
                    min={0}
                    max={36}
                    value={s.padding ?? 16}
                    onChange={(e) => patchStyle({ padding: Number(e.target.value) })}
                    className="w-full accent-[#FF2469]"
                  />
                </div>
                <div>
                  <FieldLabel right={`${Math.round((s.blockOpacity ?? 1) * 100)}%`}>
                    Card opacity
                  </FieldLabel>
                  <input
                    type="range"
                    min={0.25}
                    max={1}
                    step={0.05}
                    value={s.blockOpacity ?? 1}
                    onChange={(e) => patchStyle({ blockOpacity: Number(e.target.value) })}
                    className="w-full accent-[#FF2469]"
                  />
                </div>
                <div>
                  <FieldLabel right={`${s.borderWidth ?? 1}px`}>Border width</FieldLabel>
                  <input
                    type="range"
                    min={0}
                    max={6}
                    step={1}
                    value={s.borderWidth ?? 1}
                    onChange={(e) => patchStyle({ borderWidth: Number(e.target.value) })}
                    className="w-full accent-[#FF2469]"
                  />
                </div>
              </div>

              <div>
                <FieldLabel>Border style</FieldLabel>
                <div className="flex flex-wrap gap-1.5">
                  {(['solid', 'dashed', 'dotted', 'none'] as BorderStyleOption[]).map((bs) => (
                    <ToggleChip
                      key={bs}
                      active={(s.borderStyle || 'solid') === bs}
                      onClick={() => patchStyle({ borderStyle: bs })}
                    >
                      <span className="capitalize">{bs}</span>
                    </ToggleChip>
                  ))}
                </div>
              </div>

              {(s.borderStyle || 'solid') !== 'none' && (s.borderWidth ?? 1) > 0 && (
                <div>
                  <FieldLabel>Border color</FieldLabel>
                  <ColorSwatchRow
                    value={s.borderColor}
                    swatches={COLOR_SWATCHES}
                    onChange={(hex) => patchStyle({ borderColor: hex })}
                  />
                </div>
              )}

              <div>
                <FieldLabel>Shadow</FieldLabel>
                <div className="flex flex-wrap gap-1.5">
                  {(['none', 'soft', 'medium', 'elevated'] as ShadowOption[]).map((sh) => (
                    <ToggleChip
                      key={sh}
                      active={(s.shadow || 'none') === sh}
                      onClick={() => patchStyle({ shadow: sh })}
                    >
                      <span className="capitalize">{sh}</span>
                    </ToggleChip>
                  ))}
                </div>
              </div>

              {/* 3D Perspective & Rotation */}
              <div className="pt-3 border-t border-zinc-100 dark:border-white/8 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <SectionTitle>Perspective &amp; Tilt</SectionTitle>
                  <button
                    type="button"
                    onClick={() =>
                      patchStyle({
                        rotation: 0,
                        perspective: 0,
                        rotateX: 0,
                        rotateY: 0,
                        flipX: false,
                        flipY: false,
                      })
                    }
                    className="text-[10px] font-medium text-zinc-400 hover:text-[#FF2469] cursor-pointer mb-2"
                  >
                    Reset 3D
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <FieldLabel right={`${s.rotation ?? 0}°`}>2D Rotation</FieldLabel>
                    <input
                      type="range"
                      min={-180}
                      max={180}
                      step={1}
                      value={s.rotation ?? 0}
                      onChange={(e) => patchStyle({ rotation: Number(e.target.value) })}
                      className="w-full accent-[#FF2469]"
                    />
                  </div>
                  <div>
                    <FieldLabel right={`${s.perspective ?? 0}px`}>Perspective</FieldLabel>
                    <input
                      type="range"
                      min={0}
                      max={1600}
                      step={100}
                      value={s.perspective ?? 0}
                      onChange={(e) => patchStyle({ perspective: Number(e.target.value) })}
                      className="w-full accent-[#FF2469]"
                    />
                  </div>
                  <div>
                    <FieldLabel right={`${s.rotateX ?? 0}°`}>Tilt X</FieldLabel>
                    <input
                      type="range"
                      min={-25}
                      max={25}
                      step={1}
                      value={s.rotateX ?? 0}
                      onChange={(e) => patchStyle({ rotateX: Number(e.target.value) })}
                      className="w-full accent-[#FF2469]"
                    />
                  </div>
                  <div>
                    <FieldLabel right={`${s.rotateY ?? 0}°`}>Tilt Y</FieldLabel>
                    <input
                      type="range"
                      min={-25}
                      max={25}
                      step={1}
                      value={s.rotateY ?? 0}
                      onChange={(e) => patchStyle({ rotateY: Number(e.target.value) })}
                      className="w-full accent-[#FF2469]"
                    />
                  </div>
                </div>
              </div>

              {/* Position, Size, Constraints & 4-Direction Layer Order */}
              <div className="pt-3 border-t border-zinc-100 dark:border-white/8 space-y-2.5">
                <SectionTitle>Position, Size &amp; Constraints</SectionTitle>
                <div className="grid grid-cols-4 gap-2">
                  <div>
                    <FieldLabel>X</FieldLabel>
                    <input
                      type="number"
                      min={0}
                      value={Math.round(draft.x)}
                      onChange={(e) =>
                        patchDraft({ x: Math.max(0, Math.round(Number(e.target.value) || 0)) })
                      }
                      className="w-full h-8 px-2 rounded-lg border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-[#111116] font-mono text-[11px] tabular-nums text-zinc-900 dark:text-white focus:outline-none focus:border-[#FF2469]"
                    />
                  </div>
                  <div>
                    <FieldLabel>Y</FieldLabel>
                    <input
                      type="number"
                      min={0}
                      value={Math.round(draft.y)}
                      onChange={(e) =>
                        patchDraft({ y: Math.max(0, Math.round(Number(e.target.value) || 0)) })
                      }
                      className="w-full h-8 px-2 rounded-lg border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-[#111116] font-mono text-[11px] tabular-nums text-zinc-900 dark:text-white focus:outline-none focus:border-[#FF2469]"
                    />
                  </div>
                  <div>
                    <FieldLabel>W</FieldLabel>
                    <input
                      type="number"
                      min={MIN_W}
                      max={1240}
                      value={Math.round(draft.w)}
                      onChange={(e) => {
                        const nextW = Math.max(MIN_W, Math.round(Number(e.target.value) || MIN_W));
                        if (s.aspectLock && draft.w > 0) {
                          const ratio = draft.h / draft.w;
                          patchDraft({ w: nextW, h: Math.max(MIN_H, Math.round(nextW * ratio)) });
                        } else {
                          patchDraft({ w: nextW });
                        }
                      }}
                      className="w-full h-8 px-2 rounded-lg border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-[#111116] font-mono text-[11px] tabular-nums text-zinc-900 dark:text-white focus:outline-none focus:border-[#FF2469]"
                    />
                  </div>
                  <div>
                    <FieldLabel>H</FieldLabel>
                    <input
                      type="number"
                      min={MIN_H}
                      max={960}
                      value={Math.round(draft.h)}
                      onChange={(e) => {
                        const nextH = Math.max(MIN_H, Math.round(Number(e.target.value) || MIN_H));
                        if (s.aspectLock && draft.h > 0) {
                          const ratio = draft.w / draft.h;
                          patchDraft({ h: nextH, w: Math.max(MIN_W, Math.round(nextH * ratio)) });
                        } else {
                          patchDraft({ h: nextH });
                        }
                      }}
                      className="w-full h-8 px-2 rounded-lg border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-[#111116] font-mono text-[11px] tabular-nums text-zinc-900 dark:text-white focus:outline-none focus:border-[#FF2469]"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  <ToggleChip
                    active={Boolean(draft.locked)}
                    onClick={() => patchDraft({ locked: !draft.locked })}
                  >
                    {draft.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                    {draft.locked ? 'Locked' : 'Lock position'}
                  </ToggleChip>
                  <ToggleChip
                    active={Boolean(s.aspectLock)}
                    onClick={() => patchStyle({ aspectLock: !s.aspectLock })}
                  >
                    Aspect lock
                  </ToggleChip>
                </div>

                {mode === 'edit' && onMoveLayer && (
                  <div className="space-y-1.5 pt-1">
                    <FieldLabel
                      right={
                        typeof layerIndex === 'number' && typeof totalLayers === 'number'
                          ? `Layer ${layerIndex}/${totalLayers}`
                          : undefined
                      }
                    >
                      Layer order
                    </FieldLabel>
                    <div className="grid grid-cols-4 gap-1.5">
                      {(
                        [
                          ['front', 'Front', ArrowUpToLine],
                          ['forward', 'Forward', ArrowUp],
                          ['backward', 'Backward', ArrowDown],
                          ['back', 'Back', ArrowDownToLine],
                        ] as const
                      ).map(([dir, label, Icon]) => (
                        <button
                          key={dir}
                          type="button"
                          onClick={() => onMoveLayer(draft.id, dir)}
                          className="h-7 px-1.5 rounded-lg border border-zinc-200 dark:border-white/12 text-[10px] font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-white/8 hover:text-zinc-900 dark:hover:text-white inline-flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <Icon className="w-3 h-3" />
                          <span>{label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {uploadError && (
              <div className="px-3 py-2 rounded-lg bg-rose-50 dark:bg-rose-500/12 border border-rose-200 dark:border-rose-500/30 text-[11px] text-rose-600 dark:text-rose-300">
                {uploadError}
              </div>
            )}
          </div>

          {/* RIGHT PANEL: Live Preview Stage */}
          <div className="flex-1 min-w-0 flex flex-col min-h-[260px]">
            {/* Preview Toolbar */}
            <div className="px-4 py-2.5 border-b border-zinc-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 bg-zinc-50/70 dark:bg-[#0D0D11] shrink-0">
              <div className="flex items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                <span className="text-[11px] text-zinc-400 mr-1 whitespace-nowrap">Background</span>
                {PREVIEW_BG_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPreviewBg(opt.id)}
                    className={`px-2 h-6 rounded-md text-[11px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                      previewBg === opt.id
                        ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900'
                        : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/60 dark:hover:bg-white/10'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[11px] font-mono tabular-nums text-zinc-400 mr-1">
                  {draft.w}×{draft.h}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setPreviewZoom((z) => (z === 1.15 ? 1 : z === 1 ? 0.75 : 0.75))
                  }
                  aria-label="Zoom out preview"
                  className="w-6 h-6 rounded-md border border-zinc-200 dark:border-white/12 flex items-center justify-center text-zinc-500 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                >
                  <Minus className="w-3 h-3" />
                </button>
                <span className="text-[11px] font-mono tabular-nums w-9 text-center text-zinc-600 dark:text-zinc-300">
                  {Math.round(previewZoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setPreviewZoom((z) => (z === 0.75 ? 1 : z === 1 ? 1.15 : 1.15))
                  }
                  aria-label="Zoom in preview"
                  className="w-6 h-6 rounded-md border border-zinc-200 dark:border-white/12 flex items-center justify-center text-zinc-500 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>
            </div>

            {/* Live Stage */}
            <div
              className="flex-1 min-h-0 overflow-auto p-6 flex items-center justify-center"
              style={previewStageStyle}
            >
              <div
                style={{
                  transform: `scale(${previewZoom})`,
                  transformOrigin: 'center center',
                  transition: 'transform 160ms cubic-bezier(0.16, 1, 0.3, 1)',
                }}
              >
                <div
                  className={`overflow-hidden flex flex-col ${outerStyle.className}`}
                  style={{
                    width: draft.w,
                    height: draft.h,
                    ...outerStyle.inlineStyle,
                  }}
                >
                  <HomeBlockRenderer
                    block={draft}
                    spaceId={space.id}
                    nodes={nodes}
                    collections={collections}
                    members={members}
                    decisions={decisions}
                    globalMessages={globalMessages}
                    messagesByNode={messagesByNode}
                    channels={channels}
                    channelMessagesByKey={channelMessagesByKey}
                    currentUserId={currentUserId}
                    theme={previewBg === 'dark' ? 'dark' : previewBg === 'light' ? 'light' : theme}
                    isDemo={isDemo}
                    canEdit={false}
                    editMode={false}
                    isPreview
                    onOpenProfile={onOpenProfile}
                  />
                </div>
              </div>
            </div>

            {/* Bottom Apply Footer */}
            <div className="px-4 py-3 border-t border-zinc-200 dark:border-white/10 bg-white dark:bg-[#09090C] flex items-center justify-between gap-3 shrink-0">
              <span className="text-[11px] text-zinc-400 truncate">
                {mode === 'edit'
                  ? 'Changes update this block immediately on Apply.'
                  : 'Drag and resize freely anywhere on the canvas after dropping.'}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onClose}
                  className="h-9 px-4 rounded-lg border border-zinc-200 dark:border-white/12 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-white/6 cursor-pointer whitespace-nowrap"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleApply}
                  className="h-9 px-5 rounded-lg bg-[#FF2469] text-white hover:bg-[#E11D58] text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors"
                >
                  {mode === 'edit'
                    ? 'Apply Changes'
                    : queuedMedia.length > 1
                    ? `Drop ${queuedMedia.length} Blocks`
                    : 'Apply & Drop'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
