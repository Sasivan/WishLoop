import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent as ReactDragEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  AlignCenterHorizontal,
  AlignLeft,
  AlignRight,
  AlignStartVertical,
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  ArrowUpToLine,
  Check,
  Copy,
  FileCode2,
  GripHorizontal,
  Layers,
  Lock,
  Magnet,
  Pencil,
  Plus,
  Redo2,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  Undo2,
  Unlock,
  X,
} from 'lucide-react';
import type {
  BranchMessage,
  ChatChannel,
  ChatMessage,
  CollectionItem,
  DecisionEvent,
  LoopNode,
  MessageType,
  Space,
  SpaceMember,
} from '../types/wishloop';
import { isSafeHttpUrl } from '../utils/urlSafety';
import { WIDGET_CATALOG } from './insights/widgetCatalogMeta';
import type { ProfileTarget } from './UserProfilePanel';
import {
  BLOCK_TYPE_ICONS,
  IconButton,
  PageHeaderBar,
  SearchInput,
} from './ui/WorkspacePrimitives';
import { HomeBlockRenderer, getBlockOuterVisualStyle } from './home/HomeBlockRenderer';

const BlockStudioModal = lazy(() =>
  import('./home/BlockStudioModal').then((m) => ({ default: m.BlockStudioModal }))
);
import {
  ACCEPTED_IMPORT_ATTR,
  BLOCK_TYPE_META,
  CANVAS_MAX_WIDTH,
  EMOJI_CATEGORIES,
  EXT_TO_LANG,
  GRID_STEP,
  MAX_LOCAL_MEDIA_BYTES,
  MIN_H,
  MIN_W,
  STICKER_PRESETS,
  createDefaultStyle,
  makeBlockId,
  moveBlockLayer,
  snap,
  type BlockTone,
  type CanvasBackdropOption,
  type HomeBlock,
  type HomeBlockType,
  type LayerMoveDirection,
} from './home/homeCanvasTypes';
import { DEMO_IMAGES } from '../data/demoImages';

interface HomeCanvasViewProps {
  space: Space;
  collections: CollectionItem[];
  nodes: LoopNode[];
  members: SpaceMember[];
  decisions?: DecisionEvent[];
  globalMessages?: BranchMessage[];
  messagesByNode?: Record<string, BranchMessage[]>;
  channels?: ChatChannel[];
  channelMessagesByKey?: Record<string, ChatMessage[]>;
  currentUserId?: string;
  theme?: 'light' | 'dark';
  isDemo?: boolean;
  canEdit: boolean;
  onOpenNode: (nodeId: string) => void;
  onOpenFolder: (collectionId: string) => void;
  onOpenProfile?: (target: ProfileTarget) => void;
  onPostMessage?: (
    node: LoopNode,
    payload: {
      body: string;
      messageType: MessageType;
      replyTo?: BranchMessage | null;
      requestedFromId?: string;
      requestedFromName?: string;
    }
  ) => Promise<void>;
  onSendChannelMessage?: (channelId: string, body: string) => Promise<void>;
  onOpenMessages?: (channelId?: string) => void;
}

const POPUP_ICONS = BLOCK_TYPE_ICONS;

const CANVAS_BACKDROPS: { id: CanvasBackdropOption; label: string }[] = [
  { id: 'dots', label: 'Dots' },
  { id: 'grid', label: 'Grid' },
  { id: 'clean', label: 'Clean' },
  { id: 'warm', label: 'Paper' },
  { id: 'dark', label: 'Dark' },
];

function storageKeyForSpace(spaceId: string): string {
  return `wishloop_home_canvas_v2_${spaceId}`;
}

function backdropKeyForSpace(spaceId: string): string {
  return `wishloop_home_canvas_bg_${spaceId}`;
}

function createEmptyStarterCards(space: Space): HomeBlock[] {
  return [
    {
      id: 'slot_brief',
      type: 'text',
      x: 0,
      y: 0,
      w: 492,
      h: 228,
      z: 1,
      tone: 'plain',
      emptySlot: true,
      title: space.name,
      content: '',
      style: createDefaultStyle('text'),
    },
    {
      id: 'slot_visual',
      type: 'visual',
      x: 516,
      y: 0,
      w: 516,
      h: 228,
      z: 2,
      tone: 'plain',
      emptySlot: true,
      title: 'Visual or media',
      imageUrl: '',
      mediaKind: 'image',
      imageFit: 'cover',
      style: createDefaultStyle('visual'),
    },
    {
      id: 'slot_item',
      type: 'item',
      x: 0,
      y: 252,
      w: 324,
      h: 252,
      z: 3,
      tone: 'plain',
      emptySlot: true,
      title: 'Pinned item',
      refKind: 'node',
      refId: '',
      style: createDefaultStyle('item'),
    },
    {
      id: 'slot_insight',
      type: 'insight',
      x: 348,
      y: 252,
      w: 336,
      h: 252,
      z: 4,
      tone: 'plain',
      emptySlot: false,
      title: 'Decision Funnel',
      widgetId: 'pipeline',
      style: createDefaultStyle('insight'),
    },
    {
      id: 'slot_code',
      type: 'code',
      x: 708,
      y: 252,
      w: 324,
      h: 252,
      z: 5,
      tone: 'plain',
      emptySlot: true,
      title: 'Notes.md',
      language: 'md',
      content: '',
      style: createDefaultStyle('code'),
    },
    {
      id: 'slot_live_chat',
      type: 'live_chat',
      x: 0,
      y: 528,
      w: 1032,
      h: 216,
      z: 6,
      tone: 'plain',
      emptySlot: true,
      title: 'Live chat',
      channelId: '',
      style: createDefaultStyle('live_chat'),
    },
  ];
}

function createStarterBlocks(
  space: Space,
  collections: CollectionItem[],
  nodes: LoopNode[],
  members: SpaceMember[],
  isDemo = true
): HomeBlock[] {
  const firstNode = nodes[0];
  const folderCount = collections.filter((c) => c.kind !== 'page').length;
  const pageCount = collections.filter((c) => c.kind === 'page').length;
  const heroImage =
    nodes.find((n) => isSafeHttpUrl(n.imageUrl))?.imageUrl || (isDemo ? DEMO_IMAGES.heroWorkspace : '');
  const detailImage =
    nodes.find((n) => isSafeHttpUrl(n.imageUrl) && n.imageUrl !== heroImage)?.imageUrl ||
    (isDemo ? DEMO_IMAGES.detailFlatlay : '');

  const starterMarkdown = [
    `## ${space.name}`,
    '',
    `- **Folders:** ${folderCount} · **Items:** ${nodes.length}`,
    `- [ ] Review shortlisted options`,
    `- [x] Keep threads grouped per link`,
    firstNode ? `\n> Featured: **${firstNode.title}**` : '',
  ]
    .filter(Boolean)
    .join('\n');

  return [
    {
      id: 'home_brief',
      type: 'text',
      x: 0,
      y: 0,
      w: 468,
      h: 228,
      z: 1,
      tone: 'plain',
      title: space.name,
      content:
        space.description ||
        (isDemo
          ? 'Organize descriptions, Markdown notes, multi-format visuals, stickers, emojis, live Insights charts, embedded Space items, and compact conversations anywhere on this board.'
          : ''),
      caption: `${folderCount} folders · ${nodes.length} items · ${members.length} members`,
      style: createDefaultStyle('text'),
    },
    {
      id: 'home_hero_visual',
      type: 'visual',
      x: 492,
      y: 0,
      w: 540,
      h: 324,
      z: 2,
      tone: 'plain',
      emptySlot: !heroImage,
      title: 'Workspace Visual',
      imageUrl: heroImage,
      mediaKind: 'image',
      caption: isDemo ? 'Drop PNG, JPG, WebP, GIF, SVG, AVIF, BMP, or MP4/WebM files anytime.' : '',
      imageFit: 'cover',
      style: createDefaultStyle('visual'),
    },
    {
      id: 'home_featured_item',
      type: 'item',
      x: 0,
      y: 252,
      w: 468,
      h: 192,
      z: 3,
      tone: 'subtle',
      title: 'Pinned Item',
      refKind: firstNode ? 'node' : 'collection',
      refId: firstNode?.id || collections[0]?.id || '',
      style: createDefaultStyle('item'),
    },
    {
      id: 'home_insight_pipeline',
      type: 'insight',
      x: 0,
      y: 468,
      w: 468,
      h: 300,
      z: 4,
      tone: 'plain',
      title: 'Decision Funnel',
      widgetId: 'pipeline',
      style: createDefaultStyle('insight'),
    },
    {
      id: 'home_detail_visual',
      type: 'visual',
      x: 492,
      y: 348,
      w: 252,
      h: 228,
      z: 5,
      tone: 'plain',
      emptySlot: !detailImage,
      title: 'Reference Detail',
      imageUrl: detailImage,
      mediaKind: 'image',
      caption: isDemo ? 'Dimensions & finish references' : '',
      imageFit: 'cover',
      style: createDefaultStyle('visual'),
    },
    {
      id: 'home_conversation',
      type: 'conversation',
      x: 768,
      y: 348,
      w: 264,
      h: 420,
      z: 6,
      tone: 'plain',
      title: 'Live Conversation',
      refId: firstNode?.id || '',
      style: createDefaultStyle('conversation'),
    },
    {
      id: 'home_code_notes',
      type: 'code',
      x: 492,
      y: 600,
      w: 252,
      h: 168,
      z: 7,
      tone: 'plain',
      emptySlot: !isDemo,
      title: 'Space Notes.md',
      language: 'md',
      content: isDemo ? starterMarkdown : '',
      style: createDefaultStyle('code'),
    },
  ];
}

function loadBlocksFromStorage(spaceId: string): HomeBlock[] | null {
  try {
    const raw =
      window.localStorage.getItem(storageKeyForSpace(spaceId)) ||
      window.localStorage.getItem(`wishloop_home_canvas_v1_${spaceId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return null;
    return parsed as HomeBlock[];
  } catch {
    return null;
  }
}

function saveBlocksToStorage(spaceId: string, blocks: HomeBlock[]): void {
  try {
    window.localStorage.setItem(storageKeyForSpace(spaceId), JSON.stringify(blocks));
  } catch {
    // Ignore storage quota failures cleanly without interrupting editing
  }
}

function loadBackdropFromStorage(spaceId: string): CanvasBackdropOption {
  try {
    const saved = window.localStorage.getItem(backdropKeyForSpace(spaceId));
    if (
      saved === 'dots' ||
      saved === 'grid' ||
      saved === 'clean' ||
      saved === 'warm' ||
      saved === 'dark'
    ) {
      return saved;
    }
  } catch {
    // ignore
  }
  return 'dots';
}

function buildQuickStarterBlock(
  type: HomeBlockType,
  space: Space,
  nodes: LoopNode[],
  collections: CollectionItem[],
  x: number,
  y: number,
  z: number,
  channels: ChatChannel[] = []
): HomeBlock {
  const meta = BLOCK_TYPE_META[type];
  const block: HomeBlock = {
    id: makeBlockId(type),
    type,
    x,
    y,
    w: meta.defaultW,
    h: meta.defaultH,
    z,
    tone: 'plain',
    style: createDefaultStyle(type),
  };

  if (type === 'text') {
    block.title = 'Untitled note';
    block.content = 'Write your description, overview, or design brief here.';
  } else if (type === 'code') {
    block.title = 'Notes.md';
    block.language = 'md';
    block.content = `## ${space.name}\n\n- [ ] Add ideas & links\n- [ ] Track final decisions\n\n> Write **Markdown** like Notion or Obsidian.`;
  } else if (type === 'emoji') {
    block.title = 'Mood';
    block.emoji = '🎯';
    block.emojiSize = 'xl';
    block.caption = 'Label';
  } else if (type === 'sticker') {
    const preset = STICKER_PRESETS[0];
    block.title = preset.title;
    block.content = preset.content;
    block.emoji = preset.emoji;
    block.style = {
      ...block.style,
      stickerVariant: preset.variant,
      stickerAccent: preset.accent,
      stickerMeta: preset.meta,
      rotation: preset.rotation,
    };
  } else if (type === 'visual') {
    block.title = 'Visual';
    block.imageUrl = '';
    block.mediaKind = 'image';
    block.imageFit = 'cover';
  } else if (type === 'insight') {
    const w = WIDGET_CATALOG[0];
    block.widgetId = w.id;
    block.title = w.title;
  } else if (type === 'item') {
    block.title = 'Space item';
    block.refKind = nodes[0] ? 'node' : 'collection';
    block.refId = nodes[0]?.id || collections[0]?.id || '';
  } else if (type === 'conversation') {
    block.title = 'Conversation';
    block.refId = nodes[0]?.id || '';
  } else if (type === 'live_chat') {
    block.title = 'Live chat';
    block.channelId = channels[0]?.id || 'general';
  }
  return block;
}

function EmojiPickerPanel({
  onPick,
  onClose,
}: {
  onPick: (emoji: string) => void;
  onClose?: () => void;
}) {
  const [tab, setTab] = useState(0);
  const current = EMOJI_CATEGORIES[tab] || EMOJI_CATEGORIES[0];

  return (
    <div
      className="w-64 max-w-[calc(100vw-2rem)] rounded-xl border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0B0B0E] shadow-xl p-2.5 space-y-2 z-50"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between gap-1">
        <div className="flex items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {EMOJI_CATEGORIES.map((cat, idx) => (
            <button
              key={cat.label}
              type="button"
              onClick={() => setTab(idx)}
              className={`px-2 py-1 rounded-md text-[10px] font-medium whitespace-nowrap cursor-pointer ${
                tab === idx
                  ? 'bg-zinc-900 text-white dark:bg-white/15 dark:text-white'
                  : 'text-zinc-500 hover:bg-zinc-100 dark:hover:bg-white/8'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close emoji picker"
            className="w-5 h-5 rounded flex items-center justify-center text-zinc-400 hover:text-zinc-900 dark:hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-3 h-3" />
          </button>
        )}
      </div>

      <div className="grid grid-cols-6 gap-1 max-h-40 overflow-y-auto saasto-scrollbar">
        {current.items.map((item) => (
          <button
            key={item.char}
            type="button"
            title={item.name}
            onClick={() => onPick(item.char)}
            className="h-8 rounded-lg flex items-center justify-center text-lg hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            {item.char}
          </button>
        ))}
      </div>
    </div>
  );
}

export function HomeCanvasView({
  space,
  collections,
  nodes,
  members,
  decisions = [],
  globalMessages = [],
  messagesByNode,
  channels = [],
  channelMessagesByKey,
  currentUserId,
  theme = 'light',
  isDemo = false,
  canEdit,
  onOpenNode,
  onOpenFolder,
  onOpenProfile,
  onPostMessage,
  onSendChannelMessage,
  onOpenMessages,
}: HomeCanvasViewProps) {
  const isBlankWorkspace = !isDemo && nodes.length === 0;
  const resolveInitialBlocks = useCallback(
    (s: Space, cols: CollectionItem[], ns: LoopNode[], mems: SpaceMember[], demoFlag: boolean) => {
      const saved = loadBlocksFromStorage(s.id);
      if (saved) {
        if (!demoFlag) {
          return saved.map((b) =>
            b.id === 'slot_insight' && b.type === 'insight' && b.emptySlot
              ? { ...b, emptySlot: false, title: 'Decision Funnel', widgetId: b.widgetId || 'pipeline' }
              : b
          );
        }
        return saved;
      }
      if (!demoFlag && ns.length === 0) {
        return createEmptyStarterCards(s);
      }
      return createStarterBlocks(s, cols, ns, mems, demoFlag);
    },
    []
  );

  const [blocks, setBlocks] = useState<HomeBlock[]>(() =>
    resolveInitialBlocks(space, collections, nodes, members, isDemo)
  );
  const [historyPast, setHistoryPast] = useState<HomeBlock[][]>([]);
  const [historyFuture, setHistoryFuture] = useState<HomeBlock[][]>([]);
  const [canvasBg, setCanvasBg] = useState<CanvasBackdropOption>(() =>
    loadBackdropFromStorage(space.id)
  );
  const [editMode, setEditMode] = useState(true);
  const [snapToGrid, setSnapToGrid] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState('');

  // Compact Add Trigger popup state (supports flipping above/below + multi-select bundle)
  const [addPopupOpen, setAddPopupOpen] = useState(false);
  const [popupAbove, setPopupAbove] = useState(false);
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [multiSelectedTypes, setMultiSelectedTypes] = useState<HomeBlockType[]>([]);

  // Big Two-Panel Block Studio Modal state
  const [studioState, setStudioState] = useState<{
    open: boolean;
    mode: 'create' | 'edit';
    initialType: HomeBlockType;
    initialBlock: HomeBlock | null;
  }>({ open: false, mode: 'create', initialType: 'text', initialBlock: null });

  const [pickerBlockId, setPickerBlockId] = useState<string | null>(null);
  const [pickerQuery, setPickerQuery] = useState('');
  const [emojiMenuBlockId, setEmojiMenuBlockId] = useState<string | null>(null);
  const [activeInteraction, setActiveInteraction] = useState<{
    id: string;
    mode: 'drag' | 'resize';
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    originW: number;
    originH: number;
  } | null>(null);

  const loadedSpaceRef = useRef(space.id);
  const canvasWrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const addTriggerRef = useRef<HTMLDivElement | null>(null);
  const uploadTargetBlockRef = useRef<string | null>(null);
  const [canvasWrapWidth, setCanvasWrapWidth] = useState(0);

  useEffect(() => {
    const el = canvasWrapRef.current;
    if (!el) return;
    const measure = () => setCanvasWrapWidth(el.clientWidth);
    measure();
    const ro = new ResizeObserver(() => measure());
    ro.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  const designCanvasWidth = useMemo(
    () => Math.max(1032, ...blocks.map((b) => b.x + b.w)),
    [blocks]
  );

  const canvasScale = useMemo(() => {
    if (canvasWrapWidth <= 0) return 1;
    if (canvasWrapWidth >= designCanvasWidth) return 1;
    return Math.max(0.45, canvasWrapWidth / designCanvasWidth);
  }, [canvasWrapWidth, designCanvasWidth]);

  const innerCanvasWidth = useMemo(() => {
    if (canvasWrapWidth > designCanvasWidth) {
      return Math.min(canvasWrapWidth, CANVAS_MAX_WIDTH);
    }
    return designCanvasWidth;
  }, [canvasWrapWidth, designCanvasWidth]);

  useEffect(() => {
    if (loadedSpaceRef.current === space.id) return;
    loadedSpaceRef.current = space.id;
    setBlocks(resolveInitialBlocks(space, collections, nodes, members, isDemo));
    setHistoryPast([]);
    setHistoryFuture([]);
    setCanvasBg(loadBackdropFromStorage(space.id));
    setSelectedId(null);
    setUploadError('');
    setAddPopupOpen(false);
    setMultiSelectMode(false);
    setMultiSelectedTypes([]);
    setEmojiMenuBlockId(null);
  }, [space, collections, nodes, members, isDemo, resolveInitialBlocks]);

  useEffect(() => {
    if (loadedSpaceRef.current !== space.id) return;
    saveBlocksToStorage(space.id, blocks);
  }, [space.id, blocks]);

  useEffect(() => {
    try {
      window.localStorage.setItem(backdropKeyForSpace(space.id), canvasBg);
    } catch {
      // ignore
    }
  }, [space.id, canvasBg]);

  useEffect(() => {
    if (!addPopupOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (addTriggerRef.current && !addTriggerRef.current.contains(e.target as Node)) {
        setAddPopupOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAddPopupOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onEsc);
    };
  }, [addPopupOpen]);

  const maxZ = useMemo(() => blocks.reduce((acc, b) => Math.max(acc, b.z), 1), [blocks]);

  const sortedByLayer = useMemo(
    () => [...blocks].sort((a, b) => a.z - b.z),
    [blocks]
  );

  const selectedBlock = useMemo(
    () => blocks.find((b) => b.id === selectedId) || null,
    [blocks, selectedId]
  );

  const selectedLayerIndex = useMemo(() => {
    if (!selectedId) return -1;
    const idx = sortedByLayer.findIndex((b) => b.id === selectedId);
    return idx >= 0 ? idx + 1 : -1;
  }, [sortedByLayer, selectedId]);

  const commitBlocks = useCallback((updater: (prev: HomeBlock[]) => HomeBlock[]) => {
    setBlocks((prev) => {
      const next = updater(prev);
      if (next === prev) return prev;
      setHistoryPast((past) => [...past.slice(-29), prev]);
      setHistoryFuture([]);
      return next;
    });
  }, []);

  const handleUndo = useCallback(() => {
    setHistoryPast((past) => {
      if (past.length === 0) return past;
      const previous = past[past.length - 1];
      setBlocks((current) => {
        setHistoryFuture((future) => [current, ...future.slice(0, 29)]);
        return previous;
      });
      return past.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setHistoryFuture((future) => {
      if (future.length === 0) return future;
      const next = future[0];
      setBlocks((current) => {
        setHistoryPast((past) => [...past.slice(-29), current]);
        return next;
      });
      return future.slice(1);
    });
  }, []);

  const updateBlock = useCallback((id: string, patch: Partial<HomeBlock>) => {
    setBlocks((prev) => prev.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  }, []);

  const updateBlockWithHistory = useCallback(
    (id: string, patch: Partial<HomeBlock>) => {
      commitBlocks((prev) => prev.map((b) => (b.id === id ? { ...b, ...patch } : b)));
    },
    [commitBlocks]
  );

  const moveLayer = useCallback(
    (id: string, direction: LayerMoveDirection) => {
      setSelectedId(id);
      commitBlocks((prev) => moveBlockLayer(prev, id, direction));
    },
    [commitBlocks]
  );

  const alignSelectedBlock = useCallback(
    (mode: 'left' | 'centerH' | 'right' | 'top') => {
      if (!selectedId) return;
      const canvasW = canvasRef.current?.clientWidth || 1032;
      commitBlocks((prev) =>
        prev.map((b) => {
          if (b.id !== selectedId || b.locked) return b;
          if (mode === 'left') return { ...b, x: 0 };
          if (mode === 'centerH') return { ...b, x: Math.max(0, snap((canvasW - b.w) / 2, snapToGrid)) };
          if (mode === 'right') return { ...b, x: Math.max(0, snap(canvasW - b.w, snapToGrid)) };
          return { ...b, y: 0 };
        })
      );
    },
    [selectedId, snapToGrid, commitBlocks]
  );

  // Snapshot before drag/resize starts so dragging is undoable
  const dragSnapshotRef = useRef<HomeBlock[] | null>(null);

  useEffect(() => {
    if (!activeInteraction) return;
    const handleMove = (e: PointerEvent) => {
      const dx = (e.clientX - activeInteraction.startX) / (canvasScale || 1);
      const dy = (e.clientY - activeInteraction.startY) / (canvasScale || 1);
      const boundW = innerCanvasWidth;
      setBlocks((prev) =>
        prev.map((b) => {
          if (b.id !== activeInteraction.id) return b;
          if (activeInteraction.mode === 'drag') {
            const maxX = Math.max(0, boundW - b.w);
            const nextX = Math.max(
              0,
              Math.min(maxX, snap(activeInteraction.originX + dx, snapToGrid))
            );
            const nextY = Math.max(0, snap(activeInteraction.originY + dy, snapToGrid));
            return { ...b, x: nextX, y: nextY };
          }
          const maxW = Math.max(MIN_W, boundW - b.x);
          const nextW = Math.max(
            MIN_W,
            Math.min(maxW, snap(activeInteraction.originW + dx, snapToGrid))
          );
          let nextH = Math.max(MIN_H, snap(activeInteraction.originH + dy, snapToGrid));
          if (b.style?.aspectLock && activeInteraction.originW > 0) {
            const ratio = activeInteraction.originH / activeInteraction.originW;
            nextH = Math.max(MIN_H, Math.round(nextW * ratio));
          }
          return { ...b, w: nextW, h: nextH };
        })
      );
    };
    const handleUp = () => {
      if (dragSnapshotRef.current) {
        const snapshot = dragSnapshotRef.current;
        dragSnapshotRef.current = null;
        setBlocks((current) => {
          const changed =
            JSON.stringify(current.map((x) => [x.id, x.x, x.y, x.w, x.h])) !==
            JSON.stringify(snapshot.map((x) => [x.id, x.x, x.y, x.w, x.h]));
          if (changed) {
            setHistoryPast((past) => [...past.slice(-29), snapshot]);
            setHistoryFuture([]);
          }
          return current;
        });
      }
      setActiveInteraction(null);
    };
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    document.body.style.userSelect = 'none';
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
      document.body.style.userSelect = '';
    };
  }, [activeInteraction, snapToGrid, canvasScale, innerCanvasWidth]);

  // Keyboard shortcuts: undo/redo, arrow nudge, delete, escape
  useEffect(() => {
    if (!editMode || !canEdit || studioState.open || pickerBlockId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (e.key === 'Escape') {
        setSelectedId(null);
        setEmojiMenuBlockId(null);
        setAddPopupOpen(false);
        return;
      }
      if (!selectedId) return;
      const active = blocks.find((b) => b.id === selectedId);
      if (!active || active.locked) return;

      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        commitBlocks((prev) => prev.filter((b) => b.id !== selectedId));
        setSelectedId(null);
        return;
      }

      const step = e.shiftKey ? GRID_STEP * 2 : snapToGrid ? GRID_STEP : 2;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        updateBlockWithHistory(selectedId, { x: Math.max(0, active.x - step) });
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        const maxX = Math.max(0, (canvasRef.current?.clientWidth || CANVAS_MAX_WIDTH) - active.w);
        updateBlockWithHistory(selectedId, { x: Math.min(maxX, active.x + step) });
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        updateBlockWithHistory(selectedId, { y: Math.max(0, active.y - step) });
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        updateBlockWithHistory(selectedId, { y: active.y + step });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    editMode,
    canEdit,
    studioState.open,
    pickerBlockId,
    selectedId,
    blocks,
    snapToGrid,
    handleUndo,
    handleRedo,
    commitBlocks,
    updateBlockWithHistory,
  ]);

  const startDrag = (e: ReactPointerEvent<HTMLElement>, block: HomeBlock) => {
    if (!editMode || !canEdit || block.locked) return;
    e.preventDefault();
    e.stopPropagation();
    setSelectedId(block.id);
    dragSnapshotRef.current = blocks;
    setActiveInteraction({
      id: block.id,
      mode: 'drag',
      startX: e.clientX,
      startY: e.clientY,
      originX: block.x,
      originY: block.y,
      originW: block.w,
      originH: block.h,
    });
  };

  const startResize = (e: ReactPointerEvent<HTMLElement>, block: HomeBlock) => {
    if (!editMode || !canEdit || block.locked) return;
    e.preventDefault();
    e.stopPropagation();
    setSelectedId(block.id);
    dragSnapshotRef.current = blocks;
    setActiveInteraction({
      id: block.id,
      mode: 'resize',
      startX: e.clientX,
      startY: e.clientY,
      originX: block.x,
      originY: block.y,
      originW: block.w,
      originH: block.h,
    });
  };

  const toggleAddPopup = () => {
    setAddPopupOpen((prev) => {
      const next = !prev;
      if (next && addTriggerRef.current) {
        const rect = addTriggerRef.current.getBoundingClientRect();
        const spaceBelow = window.innerHeight - rect.bottom;
        setPopupAbove(spaceBelow < 360 && rect.top > 360);
      }
      return next;
    });
  };

  const openStudioCreate = (type: HomeBlockType) => {
    setAddPopupOpen(false);
    setMultiSelectMode(false);
    setMultiSelectedTypes([]);
    setStudioState({
      open: true,
      mode: 'create',
      initialType: type,
      initialBlock: null,
    });
  };

  const openStudioEdit = (block: HomeBlock) => {
    setEmojiMenuBlockId(null);
    setStudioState({
      open: true,
      mode: 'edit',
      initialType: block.type,
      initialBlock: block,
    });
  };

  const handleToggleMultiType = (type: HomeBlockType) => {
    setMultiSelectedTypes((prev) =>
      prev.includes(type) ? prev.filter((t) => t !== type) : [...prev, type]
    );
  };

  const handleDropMultiSelected = () => {
    if (multiSelectedTypes.length === 0) return;
    const bottomY = blocks.reduce((acc, b) => Math.max(acc, b.y + b.h), 0);
    const startY = bottomY > 0 ? bottomY + 24 : 0;
    const created: HomeBlock[] = [];
    let cursorX = 0;
    let cursorY = startY;
    let rowMaxH = 0;

    multiSelectedTypes.forEach((type, idx) => {
      const meta = BLOCK_TYPE_META[type];
      if (cursorX > 0 && cursorX + meta.defaultW > 1032) {
        cursorX = 0;
        cursorY += rowMaxH + 24;
        rowMaxH = 0;
      }
      created.push(
        buildQuickStarterBlock(
          type,
          space,
          nodes,
          collections,
          snap(cursorX, snapToGrid),
          snap(cursorY, snapToGrid),
          maxZ + idx + 1,
          channels
        )
      );
      cursorX += meta.defaultW + 24;
      rowMaxH = Math.max(rowMaxH, meta.defaultH);
    });

    commitBlocks((prev) => [...prev, ...created]);
    setSelectedId(created[created.length - 1]?.id || null);
    setMultiSelectMode(false);
    setMultiSelectedTypes([]);
    setAddPopupOpen(false);
    setEditMode(true);
  };

  const handleStudioApply = (appliedBlocks: HomeBlock[], mode: 'create' | 'edit') => {
    if (mode === 'edit' && appliedBlocks[0]) {
      const updated = { ...appliedBlocks[0], emptySlot: false };
      commitBlocks((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
      setSelectedId(updated.id);
    } else {
      const bottomY = blocks.reduce((acc, b) => Math.max(acc, b.y + b.h), 0);
      const baseY = bottomY > 0 ? bottomY + 24 : 0;
      const positioned = appliedBlocks.map((b, idx) => ({
        ...b,
        emptySlot: false,
        x: snap((idx % 2) * 444, snapToGrid),
        y: snap(baseY + Math.floor(idx / 2) * (b.h + 24), snapToGrid),
        z: maxZ + idx + 1,
      }));
      commitBlocks((prev) => [...prev, ...positioned]);
      setSelectedId(positioned[positioned.length - 1]?.id || null);
    }
    setStudioState((prev) => ({ ...prev, open: false }));
    setEditMode(true);
  };

  const duplicateBlock = (block: HomeBlock) => {
    const id = makeBlockId(block.type);
    commitBlocks((prev) => [
      ...prev,
      { ...block, id, locked: false, x: block.x + 24, y: block.y + 24, z: maxZ + 1 },
    ]);
    setSelectedId(id);
  };

  const deleteBlock = (id: string) => {
    commitBlocks((prev) => prev.filter((b) => b.id !== id));
    if (selectedId === id) setSelectedId(null);
    if (emojiMenuBlockId === id) setEmojiMenuBlockId(null);
  };

  const cycleTone = (block: HomeBlock) => {
    const order: BlockTone[] = ['plain', 'subtle', 'accent'];
    updateBlockWithHistory(block.id, {
      tone: order[(order.indexOf(block.tone) + 1) % order.length],
      style: { ...(block.style || {}), bgMode: 'default' },
    });
  };

  const handleResetEmptyCards = () => {
    commitBlocks(() => createEmptyStarterCards(space));
    setSelectedId(null);
    setUploadError('');
    setAddPopupOpen(false);
    setEmojiMenuBlockId(null);
  };

  const handleResetLayout = () => {
    commitBlocks(() =>
      isBlankWorkspace
        ? createEmptyStarterCards(space)
        : createStarterBlocks(space, collections, nodes, members, isDemo)
    );
    setSelectedId(null);
    setUploadError('');
    setAddPopupOpen(false);
    setEmojiMenuBlockId(null);
  };

  const handleCopyCode = async (block: HomeBlock) => {
    try {
      await navigator.clipboard.writeText(block.content || '');
      setCopiedId(block.id);
      window.setTimeout(() => setCopiedId((prev) => (prev === block.id ? null : prev)), 1500);
    } catch {
      // Clipboard may be restricted
    }
  };

  const importFiles = (fileList: FileList | File[], targetBlockId?: string | null) => {
    setUploadError('');
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const bottomBase = blocks.reduce((acc, b) => Math.max(acc, b.y + b.h), 0);
    let spawnIndex = 0;

    for (const file of files) {
      const ext = file.name.split('.').pop()?.toLowerCase() || '';
      const isImage =
        file.type.startsWith('image/') ||
        ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'avif', 'bmp', 'tif', 'tiff', 'ico'].includes(
          ext
        );
      const isVideo =
        file.type.startsWith('video/') || ['mp4', 'webm', 'ogg', 'mov'].includes(ext);
      const isTextOrCode =
        file.type.startsWith('text/') || ['md', 'markdown', 'txt'].includes(ext);

      if (!isImage && !isVideo && !isTextOrCode) {
        setUploadError(
          `Unsupported file format: ${file.name}. Use images (PNG/JPG/WebP/GIF/SVG/AVIF/BMP/ICO), videos (MP4/WebM), or Markdown (.md/.txt) files.`
        );
        continue;
      }

      if ((isImage || isVideo) && file.size > MAX_LOCAL_MEDIA_BYTES) {
        setUploadError(`${file.name} exceeds 2.4 MB. Resize it or paste a direct media URL.`);
        continue;
      }

      const currentIdx = spawnIndex++;
      const cleanName = file.name.replace(/\.[^.]+$/, '');
      const reader = new FileReader();

      if (isTextOrCode && !isImage && !isVideo && !targetBlockId) {
        reader.onload = () => {
          const text = typeof reader.result === 'string' ? reader.result : '';
          const id = makeBlockId('code');
          setBlocks((prev) => [
            ...prev,
            {
              id,
              type: 'code',
              x: snap((currentIdx % 2) * 444, snapToGrid),
              y: snap(
                (bottomBase > 0 ? bottomBase + 24 : 0) + Math.floor(currentIdx / 2) * 264,
                snapToGrid
              ),
              w: 420,
              h: 240,
              z: maxZ + currentIdx + 1,
              tone: 'plain',
              title: file.name,
              language: 'md',
              content: text.slice(0, 40_000),
              style: createDefaultStyle('code'),
            },
          ]);
          setSelectedId(id);
        };
        reader.readAsText(file);
        continue;
      }

      reader.onload = () => {
        const dataUrl = typeof reader.result === 'string' ? reader.result : '';
        if (!dataUrl) return;
        const kind: 'image' | 'video' = isVideo ? 'video' : 'image';
        if (targetBlockId && currentIdx === 0) {
          updateBlockWithHistory(targetBlockId, {
            imageUrl: dataUrl,
            mediaKind: kind,
            caption: file.name,
            emptySlot: false,
          });
          return;
        }
        const id = makeBlockId('visual');
        setBlocks((prev) => [
          ...prev,
          {
            id,
            type: 'visual',
            x: snap((currentIdx % 2) * 432, snapToGrid),
            y: snap(
              (bottomBase > 0 ? bottomBase + 24 : 0) + Math.floor(currentIdx / 2) * 288,
              snapToGrid
            ),
            w: 408,
            h: 264,
            z: maxZ + currentIdx + 1,
            tone: 'plain',
            title: cleanName,
            imageUrl: dataUrl,
            mediaKind: kind,
            caption: cleanName,
            imageFit: 'cover',
            style: createDefaultStyle('visual'),
          },
        ]);
        setSelectedId(id);
      };
      reader.readAsDataURL(file);
    }
    setAddPopupOpen(false);
    setEditMode(true);
  };

  const handleCanvasDrop = (e: ReactDragEvent<HTMLDivElement>, blockId?: string) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      importFiles(e.dataTransfer.files, blockId);
    }
  };

  const triggerUploadForBlock = (blockId: string | null) => {
    uploadTargetBlockRef.current = blockId;
    fileInputRef.current?.click();
  };

  const canvasHeight = useMemo(
    () => Math.max(760, blocks.reduce((acc, b) => Math.max(acc, b.y + b.h + 96), 0)),
    [blocks]
  );

  const orderedBlocksForMobile = useMemo(
    () => [...blocks].sort((a, b) => (a.y === b.y ? a.x - b.x : a.y - b.y)),
    [blocks]
  );

  const filteredPickerItems = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    const nodeEntries = nodes
      .filter(
        (n) => !q || n.title.toLowerCase().includes(q) || (n.source || '').toLowerCase().includes(q)
      )
      .map((n) => ({
        kind: 'node' as const,
        id: n.id,
        title: n.title,
        sub: n.source || n.nodeType,
      }));
    const colEntries = collections
      .filter((c) => !q || c.title.toLowerCase().includes(q))
      .map((c) => ({
        kind: 'collection' as const,
        id: c.id,
        title: c.title,
        sub: c.kind === 'page' ? 'Page' : 'Folder',
      }));
    return { nodeEntries, colEntries };
  }, [nodes, collections, pickerQuery]);

  const canvasBackdropStyle = useMemo<React.CSSProperties>(() => {
    if (canvasBg === 'clean') return {};
    if (canvasBg === 'warm') {
      return { backgroundColor: theme === 'dark' ? '#141210' : '#F6F3EC' };
    }
    if (canvasBg === 'dark') {
      return { backgroundColor: '#050507' };
    }
    if (canvasBg === 'grid') {
      const line = theme === 'dark' ? 'rgba(255,255,255,0.06)' : 'rgba(24,24,27,0.06)';
      return {
        backgroundImage: `linear-gradient(to right, ${line} 1px, transparent 1px), linear-gradient(to bottom, ${line} 1px, transparent 1px)`,
        backgroundSize: '24px 24px',
      };
    }
    return {
      backgroundImage: 'radial-gradient(circle, rgba(161,161,170,0.28) 1px, transparent 1px)',
      backgroundSize: '24px 24px',
    };
  }, [canvasBg, theme]);

  const renderPopupOption = (type: HomeBlockType) => {
    const Icon = POPUP_ICONS[type];
    const meta = BLOCK_TYPE_META[type];
    const checked = multiSelectedTypes.includes(type);
    return (
      <button
        key={type}
        type="button"
        onClick={() => (multiSelectMode ? handleToggleMultiType(type) : openStudioCreate(type))}
        className={`w-full px-2.5 py-2 rounded-lg text-left flex items-center gap-2.5 cursor-pointer transition-colors ${
          multiSelectMode && checked
            ? 'bg-rose-50/80 dark:bg-[#FF2469]/15'
            : 'hover:bg-zinc-100 dark:hover:bg-white/8'
        }`}
      >
        {multiSelectMode && (
          <span
            className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
              checked
                ? 'bg-[#FF2469] border-[#FF2469] text-white'
                : 'border-zinc-300 dark:border-white/25'
            }`}
          >
            {checked && <Check className="w-3 h-3" />}
          </span>
        )}
        <Icon
          className={`w-4 h-4 shrink-0 ${
            type === 'insight' || type === 'sticker' || type === 'live_chat'
              ? 'text-[#FF2469]'
              : 'text-zinc-500'
          }`}
        />
        <div className="min-w-0 flex-1">
          <div className="text-xs font-medium text-zinc-900 dark:text-white truncate">
            {meta.label}
          </div>
          <div className="text-[10px] text-zinc-400 truncate">{meta.description}</div>
        </div>
      </button>
    );
  };

  const renderBlockShell = (block: HomeBlock, freeform: boolean) => {
    const isSelected = editMode && selectedId === block.id;
    const isActing = activeInteraction?.id === block.id;
    const outer = getBlockOuterVisualStyle(block, isSelected);
    const keepOverflowVisible = emojiMenuBlockId === block.id;

    return (
      <div
        key={block.id}
        onPointerDown={() => {
          if (editMode) setSelectedId(block.id);
        }}
        onDragOver={block.type === 'visual' ? (e) => e.preventDefault() : undefined}
        onDrop={block.type === 'visual' ? (e) => handleCanvasDrop(e, block.id) : undefined}
        style={
          freeform
            ? {
                left: block.x,
                top: block.y,
                width: block.w,
                height: block.h,
                zIndex: isActing ? maxZ + 10 : block.z,
                ...outer.inlineStyle,
              }
            : { minHeight: Math.min(block.h, 320), ...outer.inlineStyle }
        }
        className={`group/block ${
          freeform ? 'absolute' : 'relative w-full'
        } transition-[border-color,box-shadow] duration-150 ${
          keepOverflowVisible ? 'overflow-visible' : 'overflow-hidden'
        } flex flex-col ${outer.className}`}
      >
        {editMode && canEdit && (
          <div
            onPointerDown={(e) => startDrag(e, block)}
            title={block.locked ? 'Position locked' : 'Drag to move'}
            className={`h-7 px-2 border-b border-zinc-100 dark:border-white/8 bg-zinc-50/90 dark:bg-[#0D0D11]/95 flex items-center justify-between gap-2 shrink-0 select-none ${
              block.locked ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'
            }`}
          >
            <div className="flex items-center gap-1.5 text-[10px] font-medium text-zinc-400 min-w-0">
              {block.locked ? (
                <Lock className="w-3 h-3 text-amber-500 shrink-0" />
              ) : (
                <GripHorizontal className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="truncate">{BLOCK_TYPE_META[block.type].shortLabel}</span>
              {isActing && (
                <span className="font-mono tabular-nums text-[#E11D58] dark:text-[#FF4081]">
                  {Math.round(block.w)}×{Math.round(block.h)}
                </span>
              )}
            </div>

            <div
              className="flex items-center gap-0.5 shrink-0"
              onPointerDown={(e) => e.stopPropagation()}
            >
              <IconButton
                label="Customize block"
                title="Customize style & preview"
                size="xs"
                tone="ghost"
                onClick={() => openStudioEdit(block)}
              >
                <SlidersHorizontal className="w-3 h-3" />
              </IconButton>
              <IconButton
                label="Cycle block surface"
                title="Cycle quick surface"
                size="xs"
                tone="ghost"
                onClick={() => cycleTone(block)}
              >
                <Layers className="w-3 h-3" />
              </IconButton>
              <IconButton
                label="Bring forward"
                title="Bring forward one layer"
                size="xs"
                tone="ghost"
                onClick={() => moveLayer(block.id, 'forward')}
              >
                <ArrowUp className="w-3 h-3" />
              </IconButton>
              <IconButton
                label="Send backward"
                title="Send backward one layer"
                size="xs"
                tone="ghost"
                onClick={() => moveLayer(block.id, 'backward')}
              >
                <ArrowDown className="w-3 h-3" />
              </IconButton>
              <IconButton
                label={block.locked ? 'Unlock block' : 'Lock block'}
                title={block.locked ? 'Unlock position & size' : 'Lock position & size'}
                size="xs"
                tone={block.locked ? 'active' : 'ghost'}
                onClick={() => updateBlockWithHistory(block.id, { locked: !block.locked })}
              >
                {block.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
              </IconButton>
              <IconButton
                label="Duplicate block"
                size="xs"
                tone="ghost"
                onClick={() => duplicateBlock(block)}
              >
                <Copy className="w-3 h-3" />
              </IconButton>
              <IconButton
                label="Remove block"
                size="xs"
                tone="danger"
                onClick={() => deleteBlock(block.id)}
              >
                <Trash2 className="w-3 h-3" />
              </IconButton>
            </div>
          </div>
        )}

        <div className={`flex-1 min-h-0 ${keepOverflowVisible ? 'overflow-visible' : 'overflow-hidden'}`}>
          <HomeBlockRenderer
            block={block}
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
            theme={theme}
            isDemo={isDemo}
            canEdit={canEdit}
            editMode={editMode}
            copiedId={copiedId}
            onUpdateBlock={updateBlock}
            onEditBlock={openStudioEdit}
            onOpenNode={onOpenNode}
            onOpenFolder={onOpenFolder}
            onOpenProfile={onOpenProfile}
            onCopyCode={(b) => void handleCopyCode(b)}
            onTriggerUpload={(blockId) => triggerUploadForBlock(blockId)}
            onOpenItemPicker={(blockId) => {
              setPickerQuery('');
              setPickerBlockId(blockId);
            }}
            onToggleEmojiMenu={(blockId) =>
              setEmojiMenuBlockId((prev) => (prev === blockId ? null : blockId))
            }
            onPostMessage={onPostMessage}
            onSendChannelMessage={onSendChannelMessage}
            onOpenMessages={onOpenMessages}
            emojiMenuNode={
              emojiMenuBlockId === block.id ? (
                <div
                  className={
                    block.type === 'emoji'
                      ? 'absolute left-1/2 -translate-x-1/2 top-full mt-1 z-50'
                      : 'absolute right-0 top-full mt-1 z-50'
                  }
                >
                  <EmojiPickerPanel
                    onPick={(emoji) => {
                      if (block.type === 'emoji') {
                        updateBlockWithHistory(block.id, { emoji, emptySlot: false });
                      } else {
                        updateBlockWithHistory(block.id, {
                          content: `${block.content || ''}${emoji}`,
                          emptySlot: false,
                        });
                      }
                      setEmojiMenuBlockId(null);
                    }}
                    onClose={() => setEmojiMenuBlockId(null)}
                  />
                </div>
              ) : null
            }
          />
        </div>

        {freeform && editMode && canEdit && !block.locked && (
          <div
            role="presentation"
            title={block.style?.aspectLock ? 'Resize (aspect locked)' : 'Drag corner to resize'}
            onPointerDown={(e) => startResize(e, block)}
            className="absolute right-0 bottom-0 w-4 h-4 cursor-nwse-resize flex items-end justify-end p-0.5 text-zinc-300 hover:text-[#FF2469] dark:text-zinc-600 dark:hover:text-[#FF4081] transition-colors"
          >
            <svg viewBox="0 0 10 10" className="w-2.5 h-2.5" aria-hidden="true">
              <path
                d="M9 1L1 9M9 5L5 9"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
              />
            </svg>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4 w-full max-w-full min-w-0 overflow-x-hidden">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept={ACCEPTED_IMPORT_ATTR}
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            importFiles(e.target.files, uploadTargetBlockRef.current);
          }
          uploadTargetBlockRef.current = null;
          e.target.value = '';
        }}
      />

      {/* Home Editor Toolbar */}
      <PageHeaderBar
        title={space.name}
        subtitle={`Home canvas · ${blocks.length} cards · ${isBlankWorkspace ? 'Starter slots ready to customize' : 'Saved per Space'}`}
        right={
          canEdit ? (
            <>
              <button
                type="button"
                onClick={() => {
                  const nextEdit = !editMode;
                  setEditMode(nextEdit);
                  if (!nextEdit) {
                    setSelectedId(null);
                    setAddPopupOpen(false);
                    setEmojiMenuBlockId(null);
                  }
                }}
                title={editMode ? 'Done editing canvas' : 'Edit canvas'}
                aria-label={editMode ? 'Done editing canvas' : 'Edit canvas'}
                aria-pressed={editMode}
                className={`w-8 h-8 rounded-lg border flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                  editMode
                    ? 'border-[#FF2469] bg-[#FF2469] text-white'
                    : 'border-zinc-200 dark:border-white/12 bg-white dark:bg-[#080808] text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-white/5'
                }`}
              >
                {editMode ? <Check className="w-3.5 h-3.5" /> : <Pencil className="w-3.5 h-3.5" />}
              </button>

              {editMode && (
                <>
                  <IconButton
                    label="Undo"
                    title="Undo (Ctrl+Z)"
                    size="md"
                    disabled={historyPast.length === 0}
                    onClick={handleUndo}
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                  </IconButton>
                  <IconButton
                    label="Redo"
                    title="Redo (Ctrl+Shift+Z)"
                    size="md"
                    disabled={historyFuture.length === 0}
                    onClick={handleRedo}
                  >
                    <Redo2 className="w-3.5 h-3.5" />
                  </IconButton>

                  {/* Compact Icon Trigger Opening Smart Small Popup (Above or Below) */}
                  <div ref={addTriggerRef} className="relative">
                    <button
                      type="button"
                      onClick={toggleAddPopup}
                      aria-label="Add card to canvas"
                      title="Add card"
                      aria-expanded={addPopupOpen}
                      aria-haspopup="menu"
                      className="w-8 h-8 rounded-lg bg-[#FF2469] text-white hover:bg-[#E11D58] inline-flex items-center justify-center cursor-pointer transition-colors"
                    >
                      <Plus className="w-4 h-4" />
                    </button>

                    {addPopupOpen && (
                      <div
                        role="menu"
                        aria-label="Choose blocks to add"
                        className={`absolute right-0 w-72 rounded-xl border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0B0B0E] shadow-2xl p-2 z-50 space-y-1.5 ${
                          popupAbove ? 'bottom-full mb-2' : 'top-full mt-2'
                        }`}
                      >
                        <div className="px-2 pt-0.5 pb-1 flex items-center justify-between gap-2 border-b border-zinc-100 dark:border-white/8">
                          <span className="text-[11px] font-semibold text-zinc-700 dark:text-zinc-200">
                            {multiSelectMode ? 'Pick multiple' : 'Add to canvas'}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setMultiSelectMode((v) => !v);
                              setMultiSelectedTypes([]);
                            }}
                            className={`px-2 py-0.5 rounded-md text-[10px] font-medium cursor-pointer transition-colors ${
                              multiSelectMode
                                ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900'
                                : 'text-zinc-500 hover:bg-zinc-100 dark:hover:bg-white/10'
                            }`}
                          >
                            {multiSelectMode ? 'Single mode' : 'Select multiple'}
                          </button>
                        </div>

                        <div className="max-h-[340px] overflow-y-auto saasto-scrollbar space-y-0.5 pr-0.5">
                          <div className="px-2 pt-1 text-[10px] font-medium text-zinc-400">
                            Content &amp; Stickers
                          </div>
                          {renderPopupOption('text')}
                          {renderPopupOption('code')}
                          {renderPopupOption('emoji')}
                          {renderPopupOption('sticker')}

                          <div className="my-1 border-t border-zinc-100 dark:border-white/8" />
                          <div className="px-2 pt-0.5 text-[10px] font-medium text-zinc-400">
                            Media &amp; Files
                          </div>
                          {renderPopupOption('visual')}
                          <button
                            type="button"
                            onClick={() => {
                              setAddPopupOpen(false);
                              triggerUploadForBlock(null);
                            }}
                            className="w-full px-2.5 py-2 rounded-lg text-left hover:bg-zinc-100 dark:hover:bg-white/8 flex items-center gap-2.5 cursor-pointer"
                          >
                            <FileCode2 className="w-4 h-4 text-zinc-500 shrink-0" />
                            <div className="min-w-0">
                              <div className="text-xs font-medium text-zinc-900 dark:text-white">
                                Import files…
                              </div>
                              <div className="text-[10px] text-zinc-400">
                                Multiple images, videos, or code
                              </div>
                            </div>
                          </button>

                          <div className="my-1 border-t border-zinc-100 dark:border-white/8" />
                          <div className="px-2 pt-0.5 text-[10px] font-medium text-zinc-400">
                            From Workspace
                          </div>
                          {renderPopupOption('insight')}
                          {renderPopupOption('item')}
                          {renderPopupOption('conversation')}
                          {renderPopupOption('live_chat')}
                        </div>

                        {multiSelectMode && (
                          <div className="pt-1.5 border-t border-zinc-100 dark:border-white/8 flex items-center justify-between gap-2">
                            <span className="text-[10px] font-mono tabular-nums text-zinc-400 pl-1">
                              {multiSelectedTypes.length} selected
                            </span>
                            <button
                              type="button"
                              disabled={multiSelectedTypes.length === 0}
                              onClick={handleDropMultiSelected}
                              className="h-7 px-3 rounded-lg bg-[#FF2469] text-white text-[11px] font-semibold disabled:opacity-40 hover:bg-[#E11D58] cursor-pointer"
                            >
                              Drop selected
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Canvas Live Background Selector */}
                  <select
                    value={canvasBg}
                    onChange={(e) => setCanvasBg(e.target.value as CanvasBackdropOption)}
                    aria-label="Canvas background"
                    className="h-8 px-2 rounded-lg border border-zinc-200 dark:border-white/12 bg-white dark:bg-[#0D0D10] text-xs font-medium text-zinc-600 dark:text-zinc-300 focus:outline-none focus:border-[#FF2469] cursor-pointer"
                  >
                    {CANVAS_BACKDROPS.map((bg) => (
                      <option key={bg.id} value={bg.id}>
                        {bg.label}
                      </option>
                    ))}
                  </select>

                  <IconButton
                    label={snapToGrid ? 'Snap to grid (on)' : 'Snap to grid (off)'}
                    title={snapToGrid ? 'Snap to grid (on)' : 'Snap to grid (off)'}
                    size="md"
                    tone={snapToGrid ? 'active' : 'default'}
                    aria-pressed={snapToGrid}
                    onClick={() => setSnapToGrid((v) => !v)}
                  >
                    <Magnet className="w-3.5 h-3.5" />
                  </IconButton>
                  <IconButton
                    label={isBlankWorkspace ? 'Reset starter cards' : 'Restore sample layout'}
                    title={isBlankWorkspace ? 'Reset starter cards' : 'Restore sample layout'}
                    size="md"
                    onClick={handleResetLayout}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </IconButton>
                </>
              )}
            </>
          ) : null
        }
      />

      {/* Selected Card Quick-Bar: 4-Direction Layering, Align, Constraints & Coordinates */}
      {editMode && canEdit && selectedBlock && (
        <div className="px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-white/12 bg-white dark:bg-[#0B0B0F] flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            {(() => {
              const Icon = BLOCK_TYPE_ICONS[selectedBlock.type];
              return <Icon className="w-3.5 h-3.5 text-[#FF2469] shrink-0" />;
            })()}
            <span className="text-xs font-semibold text-zinc-900 dark:text-white truncate max-w-[140px]">
              {selectedBlock.title || BLOCK_TYPE_META[selectedBlock.type].shortLabel}
            </span>
            <span className="text-[10px] font-mono tabular-nums text-zinc-400">
              Layer {selectedLayerIndex}/{blocks.length}
            </span>

            <div className="h-4 w-px bg-zinc-200 dark:bg-white/12 mx-0.5 hidden sm:block" />

            {/* All 4 Layer Directions */}
            <div className="inline-flex items-center gap-0.5">
              <IconButton
                label="Bring to front"
                title="Bring to front"
                size="sm"
                tone="ghost"
                onClick={() => moveLayer(selectedBlock.id, 'front')}
              >
                <ArrowUpToLine className="w-3.5 h-3.5" />
              </IconButton>
              <IconButton
                label="Bring forward"
                title="Bring forward"
                size="sm"
                tone="ghost"
                onClick={() => moveLayer(selectedBlock.id, 'forward')}
              >
                <ArrowUp className="w-3.5 h-3.5" />
              </IconButton>
              <IconButton
                label="Send backward"
                title="Send backward"
                size="sm"
                tone="ghost"
                onClick={() => moveLayer(selectedBlock.id, 'backward')}
              >
                <ArrowDown className="w-3.5 h-3.5" />
              </IconButton>
              <IconButton
                label="Send to back"
                title="Send to back"
                size="sm"
                tone="ghost"
                onClick={() => moveLayer(selectedBlock.id, 'back')}
              >
                <ArrowDownToLine className="w-3.5 h-3.5" />
              </IconButton>
            </div>

            <div className="h-4 w-px bg-zinc-200 dark:bg-white/12 mx-0.5 hidden sm:block" />

            {/* Align to canvas */}
            <div className="inline-flex items-center gap-0.5">
              <IconButton
                label="Align left"
                size="sm"
                tone="ghost"
                disabled={Boolean(selectedBlock.locked)}
                onClick={() => alignSelectedBlock('left')}
              >
                <AlignLeft className="w-3.5 h-3.5" />
              </IconButton>
              <IconButton
                label="Align center horizontally"
                size="sm"
                tone="ghost"
                disabled={Boolean(selectedBlock.locked)}
                onClick={() => alignSelectedBlock('centerH')}
              >
                <AlignCenterHorizontal className="w-3.5 h-3.5" />
              </IconButton>
              <IconButton
                label="Align right"
                size="sm"
                tone="ghost"
                disabled={Boolean(selectedBlock.locked)}
                onClick={() => alignSelectedBlock('right')}
              >
                <AlignRight className="w-3.5 h-3.5" />
              </IconButton>
              <IconButton
                label="Align top"
                size="sm"
                tone="ghost"
                disabled={Boolean(selectedBlock.locked)}
                onClick={() => alignSelectedBlock('top')}
              >
                <AlignStartVertical className="w-3.5 h-3.5" />
              </IconButton>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="inline-flex items-center gap-1.5 text-[10px] font-mono tabular-nums text-zinc-400">
              {(['x', 'y', 'w', 'h'] as const).map((field) => (
                <label key={field} className="inline-flex items-center gap-1 uppercase">
                  <span>{field}</span>
                  <input
                    type="number"
                    disabled={Boolean(selectedBlock.locked)}
                    min={field === 'w' ? MIN_W : field === 'h' ? MIN_H : 0}
                    value={Math.round(selectedBlock[field])}
                    onChange={(e) => {
                      const raw = Number(e.target.value) || 0;
                      const val =
                        field === 'w'
                          ? Math.max(MIN_W, Math.round(raw))
                          : field === 'h'
                          ? Math.max(MIN_H, Math.round(raw))
                          : Math.max(0, Math.round(raw));
                      if (
                        field === 'w' &&
                        selectedBlock.style?.aspectLock &&
                        selectedBlock.w > 0
                      ) {
                        const ratio = selectedBlock.h / selectedBlock.w;
                        updateBlockWithHistory(selectedBlock.id, {
                          w: val,
                          h: Math.max(MIN_H, Math.round(val * ratio)),
                        });
                      } else if (
                        field === 'h' &&
                        selectedBlock.style?.aspectLock &&
                        selectedBlock.h > 0
                      ) {
                        const ratio = selectedBlock.w / selectedBlock.h;
                        updateBlockWithHistory(selectedBlock.id, {
                          h: val,
                          w: Math.max(MIN_W, Math.round(val * ratio)),
                        });
                      } else {
                        updateBlockWithHistory(selectedBlock.id, { [field]: val });
                      }
                    }}
                    className="w-12 h-6 px-1.5 rounded-md border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-[#111116] text-[11px] text-zinc-900 dark:text-white disabled:opacity-50 focus:outline-none focus:border-[#FF2469]"
                  />
                </label>
              ))}
            </div>

            <IconButton
              label={selectedBlock.locked ? 'Unlock position' : 'Lock position'}
              size="sm"
              tone={selectedBlock.locked ? 'active' : 'default'}
              onClick={() =>
                updateBlockWithHistory(selectedBlock.id, { locked: !selectedBlock.locked })
              }
            >
              {selectedBlock.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
            </IconButton>
            <IconButton
              label="Customize card"
              title="Customize card"
              size="sm"
              tone="primary"
              onClick={() => openStudioEdit(selectedBlock)}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
            </IconButton>
          </div>
        </div>
      )}

      {uploadError && (
        <div className="px-3.5 py-2 rounded-lg border border-rose-200 dark:border-rose-500/30 bg-rose-50/70 dark:bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-2">
          <span>{uploadError}</span>
          <button
            type="button"
            onClick={() => setUploadError('')}
            aria-label="Dismiss error"
            className="cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Desktop Freeform Drag & Resize Canvas (Auto-scaled to fit viewport with zero horizontal scroll) */}
      <div
        ref={canvasWrapRef}
        className="hidden md:block w-full max-w-full overflow-hidden pb-4"
        style={{ minHeight: Math.ceil(canvasHeight * canvasScale) + 16 }}
      >
        <div
          ref={canvasRef}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => handleCanvasDrop(e)}
          onPointerDown={(e) => {
            if (e.target === e.currentTarget) {
              setSelectedId(null);
              setEmojiMenuBlockId(null);
            }
          }}
          style={{
            width: innerCanvasWidth,
            minHeight: canvasHeight,
            transform: canvasScale < 1 ? `scale(${canvasScale})` : undefined,
            transformOrigin: 'top left',
            ...canvasBackdropStyle,
          }}
          className={`relative rounded-xl transition-colors ${
            editMode ? 'border border-dashed border-zinc-200 dark:border-white/10 p-2' : ''
          }`}
        >
          {blocks.map((block) => renderBlockShell(block, true))}
          {blocks.length === 0 && (
            <div className="h-[460px] flex flex-col items-center justify-center gap-3 text-center">
              <p className="text-sm text-zinc-500 dark:text-zinc-400">
                Your Home canvas is empty. Use Add above or restore the starter layout.
              </p>
              <button
                type="button"
                onClick={handleResetLayout}
                className="px-4 py-2 rounded-lg bg-[#FF2469] text-white text-xs font-semibold hover:bg-[#E11D58] cursor-pointer"
              >
                Restore starter layout
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Mobile Responsive Single-Column Stack */}
      <div className="md:hidden space-y-3">
        {orderedBlocksForMobile.map((block) => renderBlockShell(block, false))}
      </div>

      {/* Big Two-Panel Block Studio Modal (Left Config + Right Live Preview) */}
      {studioState.open && (
        <Suspense fallback={null}>
          <BlockStudioModal
            open={studioState.open}
            mode={studioState.mode}
            initialType={studioState.initialType}
            initialBlock={studioState.initialBlock}
            layerIndex={
              studioState.mode === 'edit' && studioState.initialBlock
                ? Math.max(
                    1,
                    sortedByLayer.findIndex((b) => b.id === studioState.initialBlock?.id) + 1
                  )
                : undefined
            }
            totalLayers={blocks.length}
            onMoveLayer={moveLayer}
            space={space}
            collections={collections}
            nodes={nodes}
            members={members}
            decisions={decisions}
            globalMessages={globalMessages}
            messagesByNode={messagesByNode}
            channels={channels}
            channelMessagesByKey={channelMessagesByKey}
            currentUserId={currentUserId}
            theme={canvasBg === 'dark' ? 'dark' : theme}
            isDemo={isDemo}
            onOpenProfile={onOpenProfile}
            onClose={() => setStudioState((prev) => ({ ...prev, open: false }))}
            onApply={handleStudioApply}
          />
        </Suspense>
      )}

      {/* Quick Space Item / Folder Picker Modal (for inline "Change" on embedded item blocks) */}
      {pickerBlockId && (
        <div
          onClick={() => setPickerBlockId(null)}
          className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Embed Space item or folder"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0B0B0E] shadow-2xl overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-zinc-200 dark:border-white/10 flex items-center justify-between">
              <span className="text-xs font-semibold text-zinc-900 dark:text-white">
                Embed from {space.name}
              </span>
              <IconButton
                label="Close picker"
                size="sm"
                tone="ghost"
                onClick={() => setPickerBlockId(null)}
              >
                <X className="w-4 h-4" />
              </IconButton>
            </div>

            <div className="p-3 border-b border-zinc-100 dark:border-white/8">
              <SearchInput
                value={pickerQuery}
                onChange={setPickerQuery}
                placeholder="Search items, folders, or pages..."
                ariaLabel="Search items, folders, or pages"
                autoFocus
              />
            </div>

            <div className="max-h-80 overflow-y-auto saasto-scrollbar p-2 space-y-3">
              {filteredPickerItems.nodeEntries.length > 0 && (
                <div className="space-y-1">
                  <div className="px-2 text-[10px] font-medium text-zinc-400">Items</div>
                  {filteredPickerItems.nodeEntries.map((entry) => (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => {
                        updateBlockWithHistory(pickerBlockId, {
                          refKind: 'node',
                          refId: entry.id,
                          title: entry.title,
                          emptySlot: false,
                        });
                        setPickerBlockId(null);
                      }}
                      className="w-full px-2.5 py-2 rounded-lg text-left hover:bg-zinc-100 dark:hover:bg-white/8 flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <span className="text-xs font-medium text-zinc-900 dark:text-white truncate">
                        {entry.title}
                      </span>
                      <span className="text-[11px] font-mono text-zinc-400 shrink-0 truncate max-w-[100px]">
                        {entry.sub}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {filteredPickerItems.colEntries.length > 0 && (
                <div className="space-y-1">
                  <div className="px-2 text-[10px] font-medium text-zinc-400">
                    Folders &amp; Pages
                  </div>
                  {filteredPickerItems.colEntries.map((entry) => (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => {
                        updateBlockWithHistory(pickerBlockId, {
                          refKind: 'collection',
                          refId: entry.id,
                          title: entry.title,
                          emptySlot: false,
                        });
                        setPickerBlockId(null);
                      }}
                      className="w-full px-2.5 py-2 rounded-lg text-left hover:bg-zinc-100 dark:hover:bg-white/8 flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <span className="text-xs font-medium text-zinc-900 dark:text-white truncate">
                        {entry.title}
                      </span>
                      <span className="text-[11px] text-zinc-400 shrink-0">{entry.sub}</span>
                    </button>
                  ))}
                </div>
              )}

              {filteredPickerItems.nodeEntries.length === 0 &&
                filteredPickerItems.colEntries.length === 0 && (
                  <div className="py-8 text-center text-xs text-zinc-400">
                    No matching items found.
                  </div>
                )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
