import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignLeft,
  ArrowLeft,
  ArrowUpRight,
  Check,
  CheckSquare,
  ChevronRight,
  Copy,
  ExternalLink,
  FilePlus,
  FileText,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  FolderTree,
  GitBranch,
  Globe,
  LayoutGrid,
  List,
  Lock,
  MessageSquare,
  MoreHorizontal,
  Plus,
  Rows3,
  Search,
  Square,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { subscribeNodeThread } from '../services/wishloopService';
import type {
  BranchMessage,
  CollectionItem,
  CollectionKind,
  DecisionEvent,
  DecisionStatus,
  LoopNode,
  MemberRole,
  MessageType,
  NodeType,
  SiteMediaItem,
  Space,
  SpaceMember,
  SpaceVisibility,
} from '../types/wishloop';
import type { AdvancedFilterState } from '../utils/filterEngine';
import { parseNumericPrice } from '../utils/price';
import {
  sortItemsWithState,
  toSortableTimestampMs,
  type SortFieldOption,
  type SortState,
} from '../utils/sortEngine';
import {
  collectDescendantTargets,
  resolveCollectionVisibility,
  resolveNodeVisibility,
  type VisibilityOptions,
} from '../utils/visibility';
import { formatPriceDisplay, sanitizeExternalHref } from '../utils/urlSafety';
import { DiscussionPane } from './DiscussionPane';
import { SmartImage } from './SmartImage';
import { DecisionStatusLabel, NodeTypeLabel } from './StatusIndicator';
import type { ProfileTarget } from './UserProfilePanel';
import { VisibilityControl, type ShareablePerson } from './VisibilityControl';
import { NotionFilterButton } from './ui/AdvancedFilterBar';
import {
  FolderTreePickerDialog,
  getDescendantCollectionIds,
} from './ui/FolderTreePicker';
import { SortControlButton } from './ui/SortControlButton';
import { ViewSelectorDropdown } from './ui/ViewSelectorDropdown';
import { IconButton } from './ui/WorkspacePrimitives';

type FolderViewFormat = 'grid' | 'no-image' | 'list' | 'compact';
type CardOrientation = 'top' | 'right' | 'bottom' | 'left';

const FOLDER_VIEW_STORAGE_KEY = 'wishloop_folder_view_format';
const FOLDER_ORIENTATION_STORAGE_KEY = 'wishloop_folder_card_orientations_v1';

const CARD_ORIENTATION_ORDER: CardOrientation[] = ['left', 'top', 'right', 'bottom'];
const CARD_ORIENTATION_LABEL: Record<CardOrientation, string> = {
  left: 'Left',
  top: 'Top',
  right: 'Right',
  bottom: 'Bottom',
};

const FOLDER_SORT_FIELDS: SortFieldOption[] = [
  { id: 'title', label: 'Title', type: 'text' },
  { id: 'price', label: 'Price', type: 'number' },
  { id: 'date', label: 'Date', type: 'date' },
  { id: 'replies', label: 'Replies', type: 'number' },
];

type PickerState =
  | { kind: 'move-folder'; folder: CollectionItem }
  | { kind: 'copy-folder'; folder: CollectionItem }
  | { kind: 'move-node'; node: LoopNode }
  | { kind: 'copy-node'; node: LoopNode }
  | { kind: 'bulk-move'; nodes: LoopNode[] }
  | { kind: 'bulk-copy'; nodes: LoopNode[] }
  | null;

interface FolderPageViewProps {
  space: Space;
  collections: CollectionItem[];
  nodes: LoopNode[];
  allNodes?: LoopNode[];
  selectedCollectionId: string;
  currentUserId?: string;
  isDemo?: boolean;
  messagesByNode?: Record<string, BranchMessage[]>;
  decisionsByNode?: Record<string, DecisionEvent[]>;
  members: SpaceMember[];
  shareablePeople: ShareablePerson[];
  userRole: MemberRole;
  filterState: AdvancedFilterState;
  onChangeFilterState: (next: AdvancedFilterState) => void;
  onSelectFolder: (collectionId: string) => void;
  onOpenNode: (nodeId: string) => void;
  onOpenCreateCollection: (
    parentId?: string,
    kind?: CollectionKind,
    defaultVisibility?: SpaceVisibility
  ) => void;
  onAddLoopInFolder: (collectionId: string) => void;
  onAddChildNode?: (nodeType: NodeType, parent: LoopNode) => void;
  onEditNodeDetails?: (node: LoopNode) => void;
  onDecisionChange?: (node: LoopNode, toStatus: DecisionStatus, reason: string) => Promise<void>;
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
  onResolveRequest?: (node: LoopNode, messageId: string) => Promise<void>;
  onChangeCollectionVisibility: (
    collectionId: string,
    visibility: SpaceVisibility,
    sharedWithUids: string[],
    options?: VisibilityOptions
  ) => Promise<void>;
  onChangeNodeVisibility: (
    nodeId: string,
    visibility: SpaceVisibility,
    sharedWithUids: string[],
    options?: VisibilityOptions
  ) => Promise<void>;
  onChangeSpaceVisibility?: (
    visibility: SpaceVisibility,
    sharedWithUids?: string[],
    options?: VisibilityOptions
  ) => Promise<void> | void;
  onMoveCollection?: (collectionId: string, nextParentId: string) => Promise<void> | void;
  onCopyCollection?: (collection: CollectionItem, nextParentId: string) => Promise<void> | void;
  onMoveNodes?: (nodeIds: string[], nextCollectionId: string) => Promise<void> | void;
  onCopyNodes?: (targetNodes: LoopNode[], nextCollectionId: string) => Promise<void> | void;
  onDeleteNodes?: (nodeIds: string[]) => Promise<void> | void;
  onOpenShareTree?: (spaceId: string, nodeId: string) => void;
  onUpdateNodeMedia?: (nodeId: string, mediaItems: SiteMediaItem[]) => Promise<void> | void;
  onOpenProfile?: (target: ProfileTarget) => void;
}

function SubtleVisibilityGlyph({
  visibility,
  label,
}: {
  visibility: SpaceVisibility;
  label?: string;
}) {
  const Icon =
    visibility === 'public' ? Globe : visibility === 'shared' ? Users : Lock;
  const title =
    label ||
    (visibility === 'public'
      ? 'Public'
      : visibility === 'shared'
      ? 'Shared'
      : 'Private');
  return (
    <span
      title={title}
      aria-label={title}
      className={`inline-flex items-center justify-center shrink-0 ${
        visibility === 'public' ? 'text-[#FF2469]' : 'text-zinc-400 dark:text-zinc-500'
      }`}
    >
      <Icon className="w-3 h-3" />
    </span>
  );
}

export function FolderPageView({
  space,
  collections,
  nodes,
  allNodes,
  selectedCollectionId,
  currentUserId = '',
  isDemo = false,
  messagesByNode,
  decisionsByNode,
  members,
  shareablePeople,
  userRole,
  filterState,
  onChangeFilterState,
  onSelectFolder,
  onOpenNode,
  onOpenCreateCollection,
  onAddLoopInFolder,
  onAddChildNode,
  onEditNodeDetails,
  onDecisionChange,
  onPostMessage,
  onResolveRequest,
  onChangeCollectionVisibility,
  onChangeNodeVisibility,
  onChangeSpaceVisibility,
  onMoveCollection,
  onCopyCollection,
  onMoveNodes,
  onCopyNodes,
  onDeleteNodes,
  onOpenShareTree,
  onUpdateNodeMedia,
  onOpenProfile,
}: FolderPageViewProps) {
  const [format, setFormat] = useState<FolderViewFormat>(() => {
    try {
      const saved = window.localStorage.getItem(FOLDER_VIEW_STORAGE_KEY);
      if (saved === 'list' || saved === 'compact' || saved === 'grid' || saved === 'no-image') {
        return saved;
      }
      return 'grid';
    } catch {
      return 'grid';
    }
  });
  const [sortState, setSortState] = useState<SortState>({ field: 'title', direction: 'default' });
  const [cardOrientations, setCardOrientations] = useState<Record<string, CardOrientation>>(() => {
    try {
      const raw = window.localStorage.getItem(FOLDER_ORIENTATION_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, CardOrientation>;
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch {
      // Ignore storage failures
    }
    return {};
  });
  const [contentOrientation, setContentOrientation] = useState<CardOrientation>('left');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [includeSubfolders, setIncludeSubfolders] = useState(true);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const [openItemMenuId, setOpenItemMenuId] = useState<string | null>(null);
  const [openFolderMenuId, setOpenFolderMenuId] = useState<string | null>(null);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedNodeIds, setSelectedNodeIds] = useState<Set<string>>(new Set());
  const [pickerState, setPickerState] = useState<PickerState>(null);
  const [popupNodeId, setPopupNodeId] = useState<string | null>(null);
  const [mediaPreviewNodeId, setMediaPreviewNodeId] = useState<string | null>(null);
  const [liveMessages, setLiveMessages] = useState<BranchMessage[]>([]);
  const [liveDecisions, setLiveDecisions] = useState<DecisionEvent[]>([]);

  const headerMenuRef = useRef<HTMLDivElement | null>(null);
  const canEdit = userRole === 'owner' || userRole === 'editor';
  const lookupNodes = allNodes || nodes;

  useEffect(() => {
    try {
      window.localStorage.setItem(FOLDER_VIEW_STORAGE_KEY, format);
    } catch {
      // Ignore storage failures
    }
  }, [format]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        FOLDER_ORIENTATION_STORAGE_KEY,
        JSON.stringify(cardOrientations)
      );
    } catch {
      // Ignore storage failures
    }
  }, [cardOrientations]);

  const cycleCardOrientation = (nodeId: string, base: CardOrientation = 'left') => {
    setCardOrientations((prev) => {
      const cur = prev[nodeId] || base;
      const idx = CARD_ORIENTATION_ORDER.indexOf(cur);
      const next = CARD_ORIENTATION_ORDER[(idx + 1) % CARD_ORIENTATION_ORDER.length];
      return { ...prev, [nodeId]: next };
    });
  };

  const rotateContentLayout = () => {
    setContentOrientation((prev) => {
      const idx = CARD_ORIENTATION_ORDER.indexOf(prev);
      return CARD_ORIENTATION_ORDER[(idx + 1) % CARD_ORIENTATION_ORDER.length];
    });
    // Reset individual overrides so clicking Content rotates all Content boxes together
    setCardOrientations({});
  };

  useEffect(() => {
    setSelectionMode(false);
    setSelectedNodeIds(new Set());
    setConfirmDelete(false);
    setOpenItemMenuId(null);
    setOpenFolderMenuId(null);
    setHeaderMenuOpen(false);
  }, [selectedCollectionId, space.id]);

  useEffect(() => {
    const anyMenu = headerMenuOpen || Boolean(openItemMenuId) || Boolean(openFolderMenuId);
    if (!anyMenu) return;
    const onPointerDown = (e: MouseEvent) => {
      const el = e.target as HTMLElement | null;
      if (headerMenuOpen && headerMenuRef.current && !headerMenuRef.current.contains(e.target as Node)) {
        setHeaderMenuOpen(false);
      }
      if ((openItemMenuId || openFolderMenuId) && !el?.closest('[data-context-menu="true"]')) {
        setOpenItemMenuId(null);
        setOpenFolderMenuId(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setHeaderMenuOpen(false);
        setOpenItemMenuId(null);
        setOpenFolderMenuId(null);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [headerMenuOpen, openItemMenuId, openFolderMenuId]);

  useEffect(() => {
    if (!popupNodeId || isDemo) {
      setLiveMessages([]);
      setLiveDecisions([]);
      return;
    }
    const unsub = subscribeNodeThread(space.id, popupNodeId, setLiveMessages, setLiveDecisions);
    return unsub;
  }, [space.id, popupNodeId, isDemo]);

  useEffect(() => {
    if (!popupNodeId && !mediaPreviewNodeId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (mediaPreviewNodeId) setMediaPreviewNodeId(null);
        else if (popupNodeId) setPopupNodeId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [popupNodeId, mediaPreviewNodeId]);

  const popupNode = useMemo(
    () => (popupNodeId ? lookupNodes.find((n) => n.id === popupNodeId) || null : null),
    [popupNodeId, lookupNodes]
  );

  const popupAncestors = useMemo(() => {
    if (!popupNode) return [];
    const byId = new Map(lookupNodes.map((n) => [n.id, n]));
    const chain: LoopNode[] = [];
    let curId = popupNode.parentId;
    let guard = 0;
    while (curId && guard < 10) {
      const parent = byId.get(curId);
      if (!parent) break;
      chain.unshift(parent);
      curId = parent.parentId;
      guard++;
    }
    return chain;
  }, [popupNode, lookupNodes]);

  const popupChildren = useMemo(() => {
    if (!popupNode) return [];
    return lookupNodes.filter((n) => n.parentId === popupNode.id);
  }, [popupNode, lookupNodes]);

  const popupMessages = isDemo
    ? (popupNodeId && messagesByNode?.[popupNodeId]) || []
    : liveMessages;
  const popupDecisions = isDemo
    ? (popupNodeId && decisionsByNode?.[popupNodeId]) || []
    : liveDecisions;

  const colMap = useMemo(() => new Map(collections.map((c) => [c.id, c])), [collections]);
  const activeFolder =
    selectedCollectionId !== 'all' ? colMap.get(selectedCollectionId) || null : null;

  const breadcrumbs = useMemo(() => {
    const chain: CollectionItem[] = [];
    let cur = activeFolder;
    let guard = 0;
    while (cur && guard < 8) {
      chain.unshift(cur);
      cur = cur.parentId ? colMap.get(cur.parentId) || null : null;
      guard++;
    }
    return chain;
  }, [activeFolder, colMap]);

  const childEntriesRaw = useMemo(() => {
    if (!activeFolder) {
      return collections.filter((c) => !c.parentId || !colMap.has(c.parentId));
    }
    return collections.filter((c) => c.parentId === activeFolder.id);
  }, [collections, activeFolder, colMap]);

  const countItemsRecursive = useMemo(() => {
    const childrenLookup = new Map<string, string[]>();
    for (const c of collections) {
      const p = c.parentId || '';
      const arr = childrenLookup.get(p) || [];
      arr.push(c.id);
      childrenLookup.set(p, arr);
    }
    const cache = new Map<string, number>();
    const countFor = (cid: string): number => {
      if (cache.has(cid)) return cache.get(cid)!;
      let total = nodes.filter((n) => n.collectionId === cid).length;
      for (const subId of childrenLookup.get(cid) || []) {
        total += countFor(subId);
      }
      cache.set(cid, total);
      return total;
    };
    return countFor;
  }, [collections, nodes]);

  const childEntries = useMemo(
    () =>
      sortItemsWithState(childEntriesRaw, sortState, {
        title: { type: 'text', get: (c) => c.title },
        price: { type: 'number', get: (c) => countItemsRecursive(c.id) },
        date: { type: 'date', get: (c) => toSortableTimestampMs(c.createdAt) },
        replies: { type: 'number', get: (c) => countItemsRecursive(c.id) },
      }),
    [childEntriesRaw, sortState, countItemsRecursive]
  );

  const activeDescendants = useMemo(() => {
    if (!activeFolder) return { collectionIds: [] as string[], nodeIds: [] as string[] };
    return collectDescendantTargets(activeFolder.id, collections, nodes);
  }, [activeFolder, collections, nodes]);

  const activeFolderResolved = useMemo(() => {
    if (!activeFolder) return null;
    return resolveCollectionVisibility(
      space.visibility,
      collections,
      activeFolder,
      space.name,
      space.sharedWithUids
    );
  }, [space.visibility, space.name, space.sharedWithUids, collections, activeFolder]);

  const folderItems = useMemo(() => {
    let base: LoopNode[];
    if (!activeFolder) {
      base = includeSubfolders
        ? nodes
        : nodes.filter((n) => !n.collectionId || !colMap.has(n.collectionId));
    } else if (!includeSubfolders) {
      base = nodes.filter((n) => n.collectionId === activeFolder.id);
    } else {
      const allowedIds = new Set<string>([activeFolder.id, ...activeDescendants.collectionIds]);
      base = nodes.filter((n) => n.collectionId && allowedIds.has(n.collectionId));
    }
    const q = searchQuery.trim().toLowerCase();
    const searched = q
      ? base.filter(
          (n) =>
            n.title.toLowerCase().includes(q) ||
            (n.source || '').toLowerCase().includes(q) ||
            (n.notes || '').toLowerCase().includes(q)
        )
      : base;
    return sortItemsWithState(searched, sortState, {
      title: { type: 'text', get: (n) => n.title },
      price: { type: 'number', get: (n) => parseNumericPrice(n.price) },
      date: { type: 'date', get: (n) => toSortableTimestampMs(n.updatedAt || n.createdAt) },
      replies: { type: 'number', get: (n) => n.messageCount || 0 },
    });
  }, [nodes, activeFolder, includeSubfolders, activeDescendants.collectionIds, colMap, sortState, searchQuery]);

  const mediaPreviewNode = useMemo(
    () =>
      mediaPreviewNodeId
        ? lookupNodes.find((n) => n.id === mediaPreviewNodeId) || null
        : null,
    [mediaPreviewNodeId, lookupNodes]
  );

  const memberMap = useMemo(() => new Map(members.map((m) => [m.uid, m])), [members]);
  const selectedNodes = useMemo(
    () => folderItems.filter((n) => selectedNodeIds.has(n.id)),
    [folderItems, selectedNodeIds]
  );

  const toggleSelectNode = (id: string) => {
    setSelectedNodeIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const canMoveCopy = Boolean(canEdit && (onMoveNodes || onCopyNodes || onMoveCollection || onCopyCollection));
  const currentVis: SpaceVisibility = activeFolderResolved
    ? activeFolderResolved.visibility
    : space.visibility;

  const pickerMeta = useMemo(() => {
    if (!pickerState) return null;
    if (pickerState.kind === 'move-folder') {
      return {
        title: `Move "${pickerState.folder.title}"`,
        description: 'Select a new parent folder. Subfolders of this folder are disabled.',
        confirmLabel: 'Move here',
        initialValue: pickerState.folder.parentId || '',
        disabledIds: Array.from(getDescendantCollectionIds(pickerState.folder.id, collections)),
        allowRoot: true,
      };
    }
    if (pickerState.kind === 'copy-folder') {
      return {
        title: `Copy "${pickerState.folder.title}"`,
        description: 'Creates a copy of this folder and its direct items at the destination.',
        confirmLabel: 'Copy here',
        initialValue: pickerState.folder.parentId || '',
        disabledIds: [] as string[],
        allowRoot: true,
      };
    }
    if (pickerState.kind === 'move-node') {
      return {
        title: `Move "${pickerState.node.title}"`,
        description: 'Select a destination folder.',
        confirmLabel: 'Move here',
        initialValue: pickerState.node.collectionId || '',
        disabledIds: [] as string[],
        allowRoot: true,
        rootLabel: `${space.name} (Unsorted)`,
      };
    }
    if (pickerState.kind === 'copy-node') {
      return {
        title: `Copy "${pickerState.node.title}"`,
        description: 'Creates a copy of this item in the selected folder.',
        confirmLabel: 'Copy here',
        initialValue: pickerState.node.collectionId || '',
        disabledIds: [] as string[],
        allowRoot: true,
        rootLabel: `${space.name} (Unsorted)`,
      };
    }
    if (pickerState.kind === 'bulk-move') {
      return {
        title: `Move ${pickerState.nodes.length} selected ${pickerState.nodes.length === 1 ? 'item' : 'items'}`,
        description: 'Choose the destination folder for all selected items.',
        confirmLabel: `Move ${pickerState.nodes.length} here`,
        initialValue: activeFolder?.id || '',
        disabledIds: [] as string[],
        allowRoot: true,
        rootLabel: `${space.name} (Unsorted)`,
      };
    }
    return {
      title: `Copy ${pickerState.nodes.length} selected ${pickerState.nodes.length === 1 ? 'item' : 'items'}`,
      description: 'Creates copies of all selected items in the destination folder.',
      confirmLabel: `Copy ${pickerState.nodes.length} here`,
      initialValue: activeFolder?.id || '',
      disabledIds: [] as string[],
      allowRoot: true,
      rootLabel: `${space.name} (Unsorted)`,
    };
  }, [pickerState, collections, space.name, activeFolder?.id]);

  const handlePickerConfirm = async (destinationId: string) => {
    if (!pickerState) return;
    if (pickerState.kind === 'move-folder') {
      await onMoveCollection?.(pickerState.folder.id, destinationId);
    } else if (pickerState.kind === 'copy-folder') {
      await onCopyCollection?.(pickerState.folder, destinationId);
    } else if (pickerState.kind === 'move-node') {
      await onMoveNodes?.([pickerState.node.id], destinationId);
    } else if (pickerState.kind === 'copy-node') {
      await onCopyNodes?.([pickerState.node], destinationId);
    } else if (pickerState.kind === 'bulk-move') {
      await onMoveNodes?.(pickerState.nodes.map((n) => n.id), destinationId);
      setSelectionMode(false);
      setSelectedNodeIds(new Set());
    } else if (pickerState.kind === 'bulk-copy') {
      await onCopyNodes?.(pickerState.nodes, destinationId);
      setSelectionMode(false);
      setSelectedNodeIds(new Set());
    }
  };

  return (
    <div className="space-y-5">
      {/* Clean Header & Breadcrumbs */}
      <div className="bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl p-4 sm:p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-3 flex-nowrap">
          <nav
            className="flex items-center gap-1.5 text-xs flex-1 min-w-0 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden whitespace-nowrap"
            aria-label="Folder path"
          >
            {activeFolder && (
              <button
                type="button"
                onClick={() => onSelectFolder(activeFolder.parentId || 'all')}
                title="Go up one folder"
                aria-label="Go up one folder"
                className="w-7 h-7 rounded-lg border border-zinc-200 dark:border-white/12 flex items-center justify-center text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/10 cursor-pointer mr-1 shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={() => onSelectFolder('all')}
              className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md transition-colors cursor-pointer shrink-0 ${
                !activeFolder
                  ? 'font-semibold text-zinc-900 dark:text-white bg-zinc-100 dark:bg-white/10'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
              }`}
            >
              <FolderOpen className="w-3.5 h-3.5 text-[#FF2469] shrink-0" />
              <span className="truncate max-w-[150px]">{space.name}</span>
            </button>

            {breadcrumbs.map((crumb, idx) => {
              const isLast = idx === breadcrumbs.length - 1;
              return (
                <div key={crumb.id} className="inline-flex items-center gap-1.5 shrink-0">
                  <ChevronRight className="w-3.5 h-3.5 text-zinc-300 dark:text-zinc-600 shrink-0" />
                  <button
                    type="button"
                    onClick={() => onSelectFolder(crumb.id)}
                    className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md truncate max-w-[160px] transition-colors cursor-pointer ${
                      isLast
                        ? 'font-semibold text-zinc-900 dark:text-white bg-zinc-100 dark:bg-white/10'
                        : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                    }`}
                  >
                    {crumb.kind === 'page' ? (
                      <FileText className="w-3.5 h-3.5 shrink-0 text-zinc-400" />
                    ) : (
                      <Folder className="w-3.5 h-3.5 shrink-0 text-zinc-400" />
                    )}
                    <span className="truncate">{crumb.title}</span>
                  </button>
                </div>
              );
            })}
          </nav>

          {/* Compact Header Controls: Copy/Move, Sort, Filter, Search, View Dropdown, Visibility, Add, Contextual Menu */}
          <div className="flex items-center gap-1.5 shrink-0">
            {canMoveCopy && folderItems.length > 0 && (
              <>
                <IconButton
                  label="Select items to copy"
                  title="Copy items (opens bottom selection bar)"
                  size="sm"
                  tone={selectionMode ? 'active' : 'default'}
                  onClick={() => {
                    setConfirmDelete(false);
                    setSelectionMode(true);
                  }}
                >
                  <Copy className="w-3.5 h-3.5" />
                </IconButton>
                <IconButton
                  label="Select items to move"
                  title="Move items (opens bottom selection bar)"
                  size="sm"
                  tone={selectionMode ? 'active' : 'default'}
                  onClick={() => {
                    setConfirmDelete(false);
                    setSelectionMode(true);
                  }}
                >
                  <FolderInput className="w-3.5 h-3.5" />
                </IconButton>
              </>
            )}

            <SortControlButton
              fields={FOLDER_SORT_FIELDS}
              state={sortState}
              onChange={setSortState}
              align="right"
              compact
            />

            <NotionFilterButton
              value={filterState}
              onChange={onChangeFilterState}
              members={members}
              collections={collections}
              align="right"
            />

            {searchOpen || searchQuery ? (
              <div className="relative flex items-center">
                <Search className="w-3 h-3 text-zinc-400 absolute left-2 pointer-events-none" />
                <input
                  type="text"
                  autoFocus
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setSearchQuery('');
                      setSearchOpen(false);
                    }
                  }}
                  placeholder="Search..."
                  aria-label="Search folder items"
                  className="h-7 w-28 sm:w-36 pl-6 pr-6 text-xs rounded-lg border border-zinc-200 dark:border-white/15 bg-zinc-50 dark:bg-[#0D0D12] text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-[#FF2469]"
                />
                <button
                  type="button"
                  aria-label="Close search"
                  onClick={() => {
                    setSearchQuery('');
                    setSearchOpen(false);
                  }}
                  className="absolute right-1.5 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ) : (
              <IconButton
                label="Search folder items"
                title="Search"
                size="sm"
                tone="default"
                onClick={() => setSearchOpen(true)}
              >
                <Search className="w-3.5 h-3.5" />
              </IconButton>
            )}

            <ViewSelectorDropdown
              value={format}
              onChange={(next) => setFormat(next)}
              onReselect={(id) => {
                if (id === 'no-image') {
                  rotateContentLayout();
                  return true;
                }
              }}
              ariaLabel="Folder view layout"
              options={[
                { id: 'grid', label: 'Grid', icon: LayoutGrid },
                {
                  id: 'no-image',
                  label: 'Content',
                  description: `Image: ${CARD_ORIENTATION_LABEL[contentOrientation]} (click again to rotate)`,
                  icon: AlignLeft,
                },
                { id: 'list', label: 'List', icon: List },
                { id: 'compact', label: 'Compact', icon: Rows3 },
              ]}
            />

            {activeFolder && activeFolderResolved ? (
              <VisibilityControl
                visibility={activeFolderResolved.visibility}
                sharedWithUids={activeFolderResolved.sharedWithUids}
                ownerUid={space.ownerId}
                lockedByParent={activeFolderResolved.lockedByParent}
                lockedByLabel={activeFolderResolved.lockedByLabel}
                constrainedByLabel={activeFolderResolved.constrainedByLabel}
                constrainedByVisibility={activeFolderResolved.constrainedByVisibility}
                ancestorCount={activeFolderResolved.ancestorCollectionIds.length + 1}
                inheritedFromParent={activeFolderResolved.inheritedFromParent}
                descendantSummary={{
                  subfolders: activeDescendants.collectionIds.length,
                  items: activeDescendants.nodeIds.length,
                }}
                people={shareablePeople}
                canEdit={canEdit}
                showShareButton={false}
                size="sm"
                align="right"
                label={activeFolder.title}
                onChange={(vis, uids, opts) =>
                  onChangeCollectionVisibility(activeFolder.id, vis, uids, opts)
                }
              />
            ) : (
              <VisibilityControl
                visibility={space.visibility}
                sharedWithUids={space.sharedWithUids || []}
                ownerUid={space.ownerId}
                descendantSummary={{
                  subfolders: collections.length,
                  items: nodes.length,
                }}
                people={shareablePeople}
                canEdit={userRole === 'owner' && Boolean(onChangeSpaceVisibility)}
                showShareButton={false}
                size="sm"
                align="right"
                label={space.name}
                onChange={(vis, uids, opts) => {
                  if (onChangeSpaceVisibility) {
                    return onChangeSpaceVisibility(vis, uids, opts);
                  }
                }}
              />
            )}

            {canEdit && (
              <IconButton
                label="Add Loop to folder"
                title="Add link or Loop"
                size="sm"
                tone="primary"
                onClick={() => onAddLoopInFolder(activeFolder?.id || '')}
              >
                <Plus className="w-3.5 h-3.5" />
              </IconButton>
            )}

            <div ref={headerMenuRef} className="relative">
              <IconButton
                label="Folder options"
                title="More actions"
                size="sm"
                tone={headerMenuOpen ? 'active' : 'default'}
                aria-haspopup="menu"
                aria-expanded={headerMenuOpen}
                onClick={() => setHeaderMenuOpen((v) => !v)}
              >
                <MoreHorizontal className="w-3.5 h-3.5" />
              </IconButton>

              {headerMenuOpen && (
                <div
                  role="menu"
                  aria-label="Folder actions"
                  className="absolute right-0 top-full mt-1.5 z-50 w-52 rounded-xl border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0E0E13] shadow-xl p-1 space-y-0.5"
                >
                  {canEdit && (
                    <>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setHeaderMenuOpen(false);
                          onOpenCreateCollection(activeFolder?.id || '', 'folder');
                        }}
                        className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/8 cursor-pointer"
                      >
                        <FolderPlus className="w-3.5 h-3.5 text-zinc-400" />
                        <span>{activeFolder ? 'New sub-folder' : 'New folder'}</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setHeaderMenuOpen(false);
                          onOpenCreateCollection(activeFolder?.id || '', 'page');
                        }}
                        className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/8 cursor-pointer"
                      >
                        <FilePlus className="w-3.5 h-3.5 text-zinc-400" />
                        <span>New page</span>
                      </button>
                      <div className="my-1 border-t border-zinc-100 dark:border-white/8" />
                    </>
                  )}

                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={includeSubfolders}
                    onClick={() => {
                      setIncludeSubfolders((prev) => !prev);
                      setHeaderMenuOpen(false);
                    }}
                    className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/8 cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <FolderTree className="w-3.5 h-3.5 text-zinc-400" />
                      <span>Include sub-folders</span>
                    </span>
                    {includeSubfolders && <Check className="w-3 h-3 text-[#FF2469]" />}
                  </button>

                  {canEdit && activeFolder && (onMoveCollection || onCopyCollection) && (
                    <>
                      <div className="my-1 border-t border-zinc-100 dark:border-white/8" />
                      {onMoveCollection && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setHeaderMenuOpen(false);
                            setPickerState({ kind: 'move-folder', folder: activeFolder });
                          }}
                          className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/8 cursor-pointer"
                        >
                          <FolderInput className="w-3.5 h-3.5 text-zinc-400" />
                          <span>Move folder…</span>
                        </button>
                      )}
                      {onCopyCollection && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setHeaderMenuOpen(false);
                            setPickerState({ kind: 'copy-folder', folder: activeFolder });
                          }}
                          className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/8 cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5 text-zinc-400" />
                          <span>Copy folder…</span>
                        </button>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Folder Identity Row (Single subtle visibility indicator) */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-100 dark:border-white/8">
          <div className="min-w-0">
            <h1 className="text-lg font-semibold text-zinc-900 dark:text-white tracking-tight flex items-center gap-2">
              {activeFolder?.kind === 'page' ? (
                <FileText className="w-4 h-4 text-[#FF2469] shrink-0" />
              ) : (
                <FolderOpen className="w-4 h-4 text-[#FF2469] shrink-0" />
              )}
              <span className="truncate">{activeFolder ? activeFolder.title : space.name}</span>
              <SubtleVisibilityGlyph visibility={currentVis} />
              {activeFolder?.occasion && (
                <span className="text-xs font-normal text-zinc-400">· {activeFolder.occasion}</span>
              )}
            </h1>
            {(activeFolder?.description || (!activeFolder && space.description)) && (
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 max-w-2xl">
                {activeFolder ? activeFolder.description : space.description}
              </p>
            )}
          </div>

          <div className="flex items-center gap-3 font-mono text-[11px] text-zinc-400 tabular-nums shrink-0">
            <span>{childEntries.length} sub-folders</span>
            <span>·</span>
            <span>{folderItems.length} items</span>
          </div>
        </div>
      </div>

      {/* Sub-folders & Child Pages Section (Simplified — no repeated VisibilityControl clusters) */}
      {childEntries.length > 0 && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
              {activeFolder ? 'Sub-folders & Pages' : 'Folders & Pages'} ({childEntries.length})
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {childEntries.map((child) => {
              const childCount = countItemsRecursive(child.id);
              const isPage = child.kind === 'page';
              const childResolved = resolveCollectionVisibility(
                space.visibility,
                collections,
                child,
                space.name,
                space.sharedWithUids
              );
              const menuOpen = openFolderMenuId === child.id;
              return (
                <div
                  key={child.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelectFolder(child.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectFolder(child.id);
                    }
                  }}
                  className="group relative p-3.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#080808] hover:border-[#FF2469]/60 transition-colors cursor-pointer flex flex-col justify-between gap-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-8 h-8 rounded-lg bg-zinc-100 dark:bg-white/8 text-zinc-700 dark:text-zinc-200 group-hover:text-[#FF2469] flex items-center justify-center shrink-0 transition-colors">
                        {isPage ? (
                          <FileText className="w-4 h-4" />
                        ) : (
                          <Folder className="w-4 h-4" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-xs font-semibold text-zinc-900 dark:text-white truncate group-hover:text-[#E11D58] dark:group-hover:text-[#FF4081]">
                            {child.title}
                          </span>
                          <SubtleVisibilityGlyph visibility={childResolved.visibility} />
                        </div>
                        <div className="text-[11px] text-zinc-400 truncate">
                          {isPage ? 'Page' : 'Folder'}
                          {child.occasion ? ` · ${child.occasion}` : ''}
                        </div>
                      </div>
                    </div>

                    {canEdit && (onMoveCollection || onCopyCollection) && (
                      <div
                        data-context-menu="true"
                        className="relative shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => setOpenFolderMenuId(menuOpen ? null : child.id)}
                          aria-label={`Actions for ${child.title}`}
                          aria-haspopup="menu"
                          aria-expanded={menuOpen}
                          className="w-6 h-6 rounded-md flex items-center justify-center text-zinc-400 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-opacity cursor-pointer"
                        >
                          <MoreHorizontal className="w-3.5 h-3.5" />
                        </button>
                        {menuOpen && (
                          <div
                            role="menu"
                            className="absolute right-0 top-full mt-1 z-40 w-40 rounded-xl border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0E0E13] shadow-xl p-1"
                          >
                            {onMoveCollection && (
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setOpenFolderMenuId(null);
                                  setPickerState({ kind: 'move-folder', folder: child });
                                }}
                                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/8 cursor-pointer"
                              >
                                <FolderInput className="w-3.5 h-3.5 text-zinc-400" />
                                <span>Move to…</span>
                              </button>
                            )}
                            {onCopyCollection && (
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setOpenFolderMenuId(null);
                                  setPickerState({ kind: 'copy-folder', folder: child });
                                }}
                                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/8 cursor-pointer"
                              >
                                <Copy className="w-3.5 h-3.5 text-zinc-400" />
                                <span>Copy to…</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {child.description && (
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400 line-clamp-2">
                      {child.description}
                    </p>
                  )}

                  <div className="flex items-center justify-between pt-2 border-t border-zinc-100 dark:border-white/8 text-[11px] font-mono text-zinc-400 tabular-nums">
                    <span>{childCount} items</span>
                    <ArrowUpRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 text-[#FF2469] transition-opacity" />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Loops & Items Inside Folder */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
            Loops &amp; Links ({folderItems.length})
          </h2>
        </div>

        {folderItems.length === 0 ? (
          <div className="bg-white dark:bg-[#080808] border border-dashed border-zinc-200 dark:border-white/12 rounded-xl p-10 text-center space-y-3">
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              No links or branches match this folder yet.
            </p>
            {canEdit && (
              <button
                type="button"
                onClick={() => onAddLoopInFolder(activeFolder?.id || '')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#FF2469] text-white hover:bg-[#E11D58] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Loop here
              </button>
            )}
          </div>
        ) : format === 'grid' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {folderItems.map((item) => {
              const priceStr = formatPriceDisplay(item.price, item.currency);
              const sharerMember = memberMap.get(item.sharerId);
              const itemResolved = resolveNodeVisibility(
                space.visibility,
                collections,
                item,
                space.name,
                space.sharedWithUids
              );
              const itemFolder =
                item.collectionId && item.collectionId !== activeFolder?.id
                  ? colMap.get(item.collectionId)
                  : undefined;
              const isSelected = selectedNodeIds.has(item.id);
              const menuOpen = openItemMenuId === item.id;
              const orientation: CardOrientation = cardOrientations[item.id] || 'left';
              const isHorizontal = orientation === 'left' || orientation === 'right';
              const cardFlexClass =
                orientation === 'bottom'
                  ? 'flex-col-reverse'
                  : orientation === 'left'
                  ? 'flex-row'
                  : orientation === 'right'
                  ? 'flex-row-reverse'
                  : 'flex-col';

              return (
                <div
                  key={item.id}
                  role="button"
                  tabIndex={0}
                  data-orientation={orientation}
                  onClick={() =>
                    selectionMode ? toggleSelectNode(item.id) : setPopupNodeId(item.id)
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      if (selectionMode) toggleSelectNode(item.id);
                      else setPopupNodeId(item.id);
                    }
                  }}
                  className={`group relative rounded-xl border bg-white dark:bg-[#080808] overflow-hidden transition-all cursor-pointer flex ${cardFlexClass} ${
                    isSelected
                      ? 'border-[#FF2469] ring-1 ring-[#FF2469]/30'
                      : 'border-zinc-200 dark:border-white/10 hover:border-[#FF2469]/60'
                  }`}
                >
                  {/* Image space appearing on left in box, rotating on click with no extra button */}
                  {item.imageUrl ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (selectionMode) {
                          toggleSelectNode(item.id);
                        } else {
                          cycleCardOrientation(item.id);
                        }
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        setMediaPreviewNodeId(item.id);
                      }}
                      title={`Click to rotate image (${CARD_ORIENTATION_LABEL[orientation]}), double-click to preview`}
                      aria-label={`Rotate layout for ${item.title} or preview`}
                      className={`${
                        isHorizontal
                          ? 'w-28 sm:w-36 shrink-0 self-stretch min-h-[120px]'
                          : 'h-32 w-full shrink-0'
                      } bg-zinc-100 dark:bg-[#0E0E12] overflow-hidden block relative cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF2469]`}
                    >
                      <SmartImage
                        src={item.imageUrl}
                        alt={item.title}
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                      />
                    </button>
                  ) : (
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (selectionMode) toggleSelectNode(item.id);
                        else cycleCardOrientation(item.id);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          e.stopPropagation();
                          if (selectionMode) toggleSelectNode(item.id);
                          else cycleCardOrientation(item.id);
                        }
                      }}
                      title="Click to rotate card layout"
                      aria-label="Click to rotate card layout"
                      className={`${
                        isHorizontal
                          ? 'w-20 sm:w-24 shrink-0 self-stretch min-h-[100px]'
                          : 'h-24 w-full shrink-0'
                      } bg-zinc-50 dark:bg-white/[0.03] border-r border-zinc-100 dark:border-white/5 flex flex-col items-center justify-center text-zinc-300 dark:text-zinc-600 cursor-pointer`}
                    >
                      <NodeTypeLabel nodeType={item.nodeType} iconOnly />
                    </div>
                  )}

                  <div className="p-3.5 flex-1 min-w-0 flex flex-col justify-between gap-3">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {selectionMode && (
                            isSelected ? (
                              <CheckSquare className="w-3.5 h-3.5 text-[#FF2469] shrink-0" />
                            ) : (
                              <Square className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                            )
                          )}
                          <NodeTypeLabel nodeType={item.nodeType} iconOnly />
                          <span className="text-[11px] font-mono text-zinc-400 truncate">
                            {item.source || 'Direct note'}
                            {itemFolder ? ` · ${itemFolder.title}` : ''}
                          </span>
                        </div>

                        <div
                          data-context-menu="true"
                          className="relative flex items-center gap-1 shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <SubtleVisibilityGlyph visibility={itemResolved.visibility} />
                          {!selectionMode && (
                            <button
                              type="button"
                              onClick={() => setOpenItemMenuId(menuOpen ? null : item.id)}
                              aria-label={`Actions for ${item.title}`}
                              aria-haspopup="menu"
                              aria-expanded={menuOpen}
                              className="w-6 h-6 rounded-md flex items-center justify-center text-zinc-400 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-opacity cursor-pointer"
                            >
                              <MoreHorizontal className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {menuOpen && (
                            <div
                              role="menu"
                              className="absolute right-0 top-full mt-1 z-40 w-40 rounded-xl border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0E0E13] shadow-xl p-1"
                            >
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setOpenItemMenuId(null);
                                  onOpenNode(item.id);
                                }}
                                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/8 cursor-pointer"
                              >
                                <ArrowUpRight className="w-3.5 h-3.5 text-zinc-400" />
                                <span>Open thread</span>
                              </button>
                              {canEdit && onMoveNodes && (
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    setOpenItemMenuId(null);
                                    setPickerState({ kind: 'move-node', node: item });
                                  }}
                                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/8 cursor-pointer"
                                >
                                  <FolderInput className="w-3.5 h-3.5 text-zinc-400" />
                                  <span>Move to…</span>
                                </button>
                              )}
                              {canEdit && onCopyNodes && (
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    setOpenItemMenuId(null);
                                    setPickerState({ kind: 'copy-node', node: item });
                                  }}
                                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/8 cursor-pointer"
                                >
                                  <Copy className="w-3.5 h-3.5 text-zinc-400" />
                                  <span>Copy to…</span>
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="text-sm font-semibold text-zinc-900 dark:text-white line-clamp-2 group-hover:text-[#E11D58] dark:group-hover:text-[#FF4081]">
                        {item.title}
                      </div>

                      {item.notes && (
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 line-clamp-2">
                          {item.notes}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-zinc-100 dark:border-white/8 text-[11px]">
                      <div className="flex items-center gap-2">
                        <DecisionStatusLabel status={item.decisionStatus} />
                        {priceStr && (
                          <span className="font-mono font-semibold text-zinc-900 dark:text-white tabular-nums">
                            {priceStr}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 text-zinc-400">
                        {item.messageCount > 0 && (
                          <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                            <MessageSquare className="w-3 h-3" />
                            {item.messageCount}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenProfile?.({
                              uid: item.sharerId,
                              displayName: sharerMember?.displayName || item.sharerName,
                              photoUrl: sharerMember?.photoUrl,
                            });
                          }}
                          title={`Added by ${item.sharerName}`}
                          aria-label={`View ${item.sharerName}'s profile`}
                          className="w-5 h-5 rounded-full bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-[10px] font-semibold flex items-center justify-center hover:scale-110 transition-transform cursor-pointer"
                        >
                          {(item.sharerName || '?').charAt(0).toUpperCase()}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : format === 'no-image' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {folderItems.map((item) => {
              const priceStr = formatPriceDisplay(item.price, item.currency);
              const sharerMember = memberMap.get(item.sharerId);
              const itemResolved = resolveNodeVisibility(
                space.visibility,
                collections,
                item,
                space.name,
                space.sharedWithUids
              );
              const itemFolder =
                item.collectionId && item.collectionId !== activeFolder?.id
                  ? colMap.get(item.collectionId)
                  : undefined;
              const isSelected = selectedNodeIds.has(item.id);
              const menuOpen = openItemMenuId === item.id;
              const specEntries = Object.entries(item.specs || {}).slice(0, 3);
              const orientation: CardOrientation = cardOrientations[item.id] || contentOrientation;
              const isHorizontal = orientation === 'left' || orientation === 'right';
              const cardFlexClass =
                orientation === 'bottom'
                  ? 'flex-col-reverse'
                  : orientation === 'left'
                  ? 'flex-row'
                  : orientation === 'right'
                  ? 'flex-row-reverse'
                  : 'flex-col';

              return (
                <div
                  key={item.id}
                  role="button"
                  tabIndex={0}
                  data-orientation={orientation}
                  onClick={() =>
                    selectionMode ? toggleSelectNode(item.id) : setPopupNodeId(item.id)
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      if (selectionMode) toggleSelectNode(item.id);
                      else setPopupNodeId(item.id);
                    }
                  }}
                  className={`group rounded-xl border bg-white dark:bg-[#080808] overflow-hidden transition-colors cursor-pointer flex ${cardFlexClass} ${
                    isSelected
                      ? 'border-[#FF2469] ring-1 ring-[#FF2469]/30'
                      : 'border-zinc-200 dark:border-white/10 hover:border-[#FF2469]/60'
                  }`}
                >
                  {/* Image Box (defaults Left, rotates 4 ways when clicking Content again or clicking image box) */}
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (selectionMode) toggleSelectNode(item.id);
                      else cycleCardOrientation(item.id, contentOrientation);
                    }}
                    onDoubleClick={(e) => {
                      if (!item.imageUrl) return;
                      e.stopPropagation();
                      setMediaPreviewNodeId(item.id);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        e.stopPropagation();
                        if (selectionMode) toggleSelectNode(item.id);
                        else cycleCardOrientation(item.id, contentOrientation);
                      }
                    }}
                    title={`Image position: ${CARD_ORIENTATION_LABEL[orientation]} (Click to rotate${item.imageUrl ? ', double-click to preview' : ''})`}
                    aria-label={`Rotate image box for ${item.title}`}
                    className={`${
                      isHorizontal
                        ? 'w-28 sm:w-36 shrink-0 self-stretch min-h-[124px]'
                        : 'h-36 w-full shrink-0'
                    } ${
                      orientation === 'left'
                        ? 'border-r'
                        : orientation === 'right'
                        ? 'border-l'
                        : orientation === 'top'
                        ? 'border-b'
                        : 'border-t'
                    } border-zinc-100 dark:border-white/8 bg-zinc-50 dark:bg-[#0E0E12] overflow-hidden relative flex items-center justify-center cursor-pointer`}
                  >
                    {item.imageUrl ? (
                      <SmartImage
                        src={item.imageUrl}
                        alt={item.title}
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                      />
                    ) : (
                      <div className="flex flex-col items-center justify-center gap-1 text-zinc-300 dark:text-zinc-600 p-2">
                        <NodeTypeLabel nodeType={item.nodeType} iconOnly />
                        <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-400">
                          {item.source ? item.source.slice(0, 10) : 'Image'}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Merged Content & Context Side */}
                  <div className="p-4 flex-1 min-w-0 flex flex-col justify-between gap-2.5">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {selectionMode &&
                            (isSelected ? (
                              <CheckSquare className="w-3.5 h-3.5 text-[#FF2469] shrink-0" />
                            ) : (
                              <Square className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                            ))}
                          <NodeTypeLabel nodeType={item.nodeType} iconOnly />
                          <span className="text-[11px] font-mono text-zinc-400 truncate">
                            {item.source || 'Direct note'}
                            {itemFolder ? ` · ${itemFolder.title}` : ''}
                          </span>
                        </div>

                        <div
                          data-context-menu="true"
                          className="relative flex items-center gap-1 shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <SubtleVisibilityGlyph visibility={itemResolved.visibility} />
                          {!selectionMode && (
                            <button
                              type="button"
                              onClick={() => setOpenItemMenuId(menuOpen ? null : item.id)}
                              aria-label={`Actions for ${item.title}`}
                              className="w-6 h-6 rounded-md flex items-center justify-center text-zinc-400 opacity-75 group-hover:opacity-100 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 cursor-pointer"
                            >
                              <MoreHorizontal className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {menuOpen && (
                            <div
                              role="menu"
                              className="absolute right-0 top-full mt-1 z-40 w-40 rounded-xl border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0E0E13] shadow-xl p-1"
                            >
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setOpenItemMenuId(null);
                                  onOpenNode(item.id);
                                }}
                                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/8 cursor-pointer"
                              >
                                <ArrowUpRight className="w-3.5 h-3.5 text-zinc-400" />
                                <span>Open thread</span>
                              </button>
                              {canEdit && onMoveNodes && (
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    setOpenItemMenuId(null);
                                    setPickerState({ kind: 'move-node', node: item });
                                  }}
                                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/8 cursor-pointer"
                                >
                                  <FolderInput className="w-3.5 h-3.5 text-zinc-400" />
                                  <span>Move to…</span>
                                </button>
                              )}
                              {canEdit && onCopyNodes && (
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    setOpenItemMenuId(null);
                                    setPickerState({ kind: 'copy-node', node: item });
                                  }}
                                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/8 cursor-pointer"
                                >
                                  <Copy className="w-3.5 h-3.5 text-zinc-400" />
                                  <span>Copy to…</span>
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="text-sm font-semibold text-zinc-900 dark:text-white line-clamp-2 group-hover:text-[#E11D58] dark:group-hover:text-[#FF4081]">
                        {item.title}
                      </div>

                      {item.notes && (
                        <p className="text-xs text-zinc-600 dark:text-zinc-400 line-clamp-2 leading-relaxed">
                          {item.notes}
                        </p>
                      )}

                      {specEntries.length > 0 && (
                        <div className="pt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                          {specEntries.map(([k, v]) => (
                            <span key={k} className="truncate max-w-full">
                              <span className="text-zinc-400">{k}:</span>{' '}
                              <span className="text-zinc-700 dark:text-zinc-200 font-medium">{v}</span>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-100 dark:border-white/8 text-[11px]">
                      <div className="flex items-center gap-2">
                        <DecisionStatusLabel status={item.decisionStatus} />
                        {priceStr && (
                          <span className="font-mono font-semibold text-zinc-900 dark:text-white tabular-nums">
                            {priceStr}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 text-zinc-400">
                        {item.messageCount > 0 && (
                          <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                            <MessageSquare className="w-3 h-3" />
                            {item.messageCount}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenProfile?.({
                              uid: item.sharerId,
                              displayName: sharerMember?.displayName || item.sharerName,
                              photoUrl: sharerMember?.photoUrl,
                            });
                          }}
                          title={`Added by ${item.sharerName}`}
                          aria-label={`View ${item.sharerName}'s profile`}
                          className="w-5 h-5 rounded-full bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-[10px] font-semibold flex items-center justify-center hover:scale-110 transition-transform cursor-pointer"
                        >
                          {(item.sharerName || '?').charAt(0).toUpperCase()}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl divide-y divide-zinc-100 dark:divide-white/8">
            {folderItems.map((item) => {
              const priceStr = formatPriceDisplay(item.price, item.currency);
              const itemResolved = resolveNodeVisibility(
                space.visibility,
                collections,
                item,
                space.name,
                space.sharedWithUids
              );
              const itemFolder =
                item.collectionId && item.collectionId !== activeFolder?.id
                  ? colMap.get(item.collectionId)
                  : undefined;
              const isSelected = selectedNodeIds.has(item.id);
              const menuOpen = openItemMenuId === item.id;
              return (
                <div
                  key={item.id}
                  role="button"
                  tabIndex={0}
                  onClick={() =>
                    selectionMode ? toggleSelectNode(item.id) : setPopupNodeId(item.id)
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      if (selectionMode) toggleSelectNode(item.id);
                      else setPopupNodeId(item.id);
                    }
                  }}
                  className={`group px-4 ${
                    format === 'compact' ? 'py-2' : 'py-3'
                  } flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-rose-50/70 dark:bg-[#FF2469]/10'
                      : 'hover:bg-zinc-50 dark:hover:bg-white/[0.03]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {selectionMode && (
                      isSelected ? (
                        <CheckSquare className="w-3.5 h-3.5 text-[#FF2469] shrink-0" />
                      ) : (
                        <Square className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                      )
                    )}
                    <NodeTypeLabel nodeType={item.nodeType} iconOnly />
                    {item.depth > 0 && (
                      <GitBranch className="w-3 h-3 text-zinc-400 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-zinc-900 dark:text-white truncate group-hover:text-[#E11D58] dark:group-hover:text-[#FF4081]">
                        {item.title}
                      </div>
                      {format === 'list' && (item.notes || itemFolder) && (
                        <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate max-w-xl">
                          {itemFolder ? `[${itemFolder.title}] ` : ''}
                          {item.notes}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    {format === 'compact' && itemFolder && (
                      <span className="hidden sm:inline font-mono text-[10px] text-zinc-400 truncate max-w-[120px]">
                        {itemFolder.title}
                      </span>
                    )}
                    {priceStr && (
                      <span className="font-mono text-xs text-zinc-700 dark:text-zinc-200 tabular-nums">
                        {priceStr}
                      </span>
                    )}
                    <DecisionStatusLabel status={item.decisionStatus} />
                    <SubtleVisibilityGlyph visibility={itemResolved.visibility} />
                    {!selectionMode && (
                      <div
                        data-context-menu="true"
                        className="relative"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => setOpenItemMenuId(menuOpen ? null : item.id)}
                          aria-label={`Actions for ${item.title}`}
                          aria-haspopup="menu"
                          aria-expanded={menuOpen}
                          className="w-6 h-6 rounded-md flex items-center justify-center text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 cursor-pointer"
                        >
                          <MoreHorizontal className="w-3.5 h-3.5" />
                        </button>
                        {menuOpen && (
                          <div
                            role="menu"
                            className="absolute right-0 top-full mt-1 z-40 w-40 rounded-xl border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0E0E13] shadow-xl p-1"
                          >
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setOpenItemMenuId(null);
                                onOpenNode(item.id);
                              }}
                              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/8 cursor-pointer"
                            >
                              <ArrowUpRight className="w-3.5 h-3.5 text-zinc-400" />
                              <span>Open thread</span>
                            </button>
                            {canEdit && onMoveNodes && (
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setOpenItemMenuId(null);
                                  setPickerState({ kind: 'move-node', node: item });
                                }}
                                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/8 cursor-pointer"
                              >
                                <FolderInput className="w-3.5 h-3.5 text-zinc-400" />
                                <span>Move to…</span>
                              </button>
                            )}
                            {canEdit && onCopyNodes && (
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setOpenItemMenuId(null);
                                  setPickerState({ kind: 'copy-node', node: item });
                                }}
                                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/8 cursor-pointer"
                              >
                                <Copy className="w-3.5 h-3.5 text-zinc-400" />
                                <span>Copy to…</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Unified Hierarchical Move / Copy Dialog */}
      {pickerMeta && (
        <FolderTreePickerDialog
          open={Boolean(pickerState)}
          title={pickerMeta.title}
          description={pickerMeta.description}
          confirmLabel={pickerMeta.confirmLabel}
          collections={collections}
          spaceName={space.name}
          spaceVisibility={space.visibility}
          spaceSharedWithUids={space.sharedWithUids}
          initialValue={pickerMeta.initialValue}
          disabledIds={pickerMeta.disabledIds}
          allowRoot={pickerMeta.allowRoot}
          rootLabel={pickerMeta.rootLabel}
          onClose={() => setPickerState(null)}
          onConfirm={handlePickerConfirm}
        />
      )}

      {/* Content & Media Details Preview Lightbox (triggered when clicking card thumbnail) */}
      <AnimatePresence>
        {mediaPreviewNode && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            onClick={() => setMediaPreviewNodeId(null)}
            className="fixed inset-0 z-[75] bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label={`Content preview · ${mediaPreviewNode.title}`}
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-3xl max-h-[88vh] flex flex-col md:flex-row bg-white dark:bg-[#09090D] border border-zinc-200 dark:border-white/15 rounded-2xl shadow-2xl overflow-hidden"
            >
              <div className="md:w-[54%] bg-zinc-100 dark:bg-[#050507] flex items-center justify-center min-h-[220px] max-h-[45vh] md:max-h-none overflow-hidden">
                <SmartImage
                  src={mediaPreviewNode.imageUrl}
                  alt={mediaPreviewNode.title}
                  source={mediaPreviewNode.source}
                  nodeType={mediaPreviewNode.nodeType}
                  className="w-full h-full object-contain"
                />
              </div>

              <div className="md:w-[46%] flex flex-col min-h-0">
                <div className="px-4 py-3 border-b border-zinc-200 dark:border-white/10 flex items-center justify-between gap-2 shrink-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <NodeTypeLabel nodeType={mediaPreviewNode.nodeType} />
                    <DecisionStatusLabel status={mediaPreviewNode.decisionStatus} />
                  </div>
                  <button
                    type="button"
                    onClick={() => setMediaPreviewNodeId(null)}
                    aria-label="Close media preview"
                    className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto saasto-scrollbar p-4 space-y-3">
                  <div>
                    <h3 className="text-base font-semibold text-zinc-900 dark:text-white leading-snug">
                      {mediaPreviewNode.title}
                    </h3>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                      <span>{mediaPreviewNode.source || 'Direct note'}</span>
                      {formatPriceDisplay(mediaPreviewNode.price, mediaPreviewNode.currency) && (
                        <>
                          <span>·</span>
                          <span className="font-mono font-semibold text-zinc-900 dark:text-white tabular-nums">
                            {formatPriceDisplay(mediaPreviewNode.price, mediaPreviewNode.currency)}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {mediaPreviewNode.notes && (
                    <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed whitespace-pre-wrap">
                      {mediaPreviewNode.notes}
                    </p>
                  )}

                  {mediaPreviewNode.specs && Object.keys(mediaPreviewNode.specs).length > 0 && (
                    <div className="border-t border-zinc-100 dark:border-white/8 pt-2.5 space-y-1.5">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                        Details
                      </div>
                      <dl className="divide-y divide-zinc-100 dark:divide-white/8 text-xs">
                        {Object.entries(mediaPreviewNode.specs).map(([k, v]) => (
                          <div key={k} className="py-1.5 flex items-center justify-between gap-3">
                            <dt className="text-zinc-500 dark:text-zinc-400">{k}</dt>
                            <dd className="font-medium text-zinc-900 dark:text-white text-right">
                              {v}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  )}
                </div>

                <div className="px-4 py-3 border-t border-zinc-200 dark:border-white/10 bg-zinc-50/70 dark:bg-[#08080B] flex items-center justify-between gap-2 shrink-0">
                  {sanitizeExternalHref(mediaPreviewNode.url) ? (
                    <a
                      href={sanitizeExternalHref(mediaPreviewNode.url)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white"
                    >
                      <span>Visit link</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  ) : (
                    <span className="text-[11px] text-zinc-400 font-mono">
                      {mediaPreviewNode.sharerName}
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      const id = mediaPreviewNode.id;
                      setMediaPreviewNodeId(null);
                      setPopupNodeId(id);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 h-8 rounded-lg bg-[#FF2469] text-white text-xs font-semibold hover:bg-[#E11D58] cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>Open discussion</span>
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Same-page Conversation Popup Modal */}
      <AnimatePresence>
        {popupNode && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            onClick={() => setPopupNodeId(null)}
            className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label={`Conversation · ${popupNode.title}`}
              initial={{ opacity: 0, scale: 0.97, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 8 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-4xl h-[86vh] flex flex-col bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/15 rounded-2xl shadow-2xl overflow-hidden"
            >
              <div className="px-4 sm:px-5 py-2.5 border-b border-zinc-200 dark:border-white/10 bg-zinc-50/80 dark:bg-[#050507] flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <MessageSquare className="w-3.5 h-3.5 text-[#FF2469] shrink-0" />
                  <span className="text-xs font-semibold text-zinc-900 dark:text-white truncate">
                    {popupNode.title}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      const targetId = popupNode.id;
                      setPopupNodeId(null);
                      onOpenNode(targetId);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 h-8 rounded-lg border border-zinc-200 dark:border-white/12 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10 cursor-pointer"
                  >
                    <span>Open Conversation</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPopupNodeId(null)}
                    aria-label="Close conversation popup"
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-500 hover:text-zinc-900 hover:bg-zinc-200/70 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/10 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="flex-1 min-h-0 p-3 sm:p-4 bg-zinc-50/40 dark:bg-[#050507]">
                <DiscussionPane
                  node={popupNode}
                  ancestors={popupAncestors}
                  childrenNodes={popupChildren}
                  messages={popupMessages}
                  decisions={popupDecisions}
                  members={members}
                  shareablePeople={shareablePeople}
                  space={space}
                  collections={collections}
                  currentUserId={currentUserId}
                  userRole={userRole}
                  onSelectNode={(nextId) => setPopupNodeId(nextId)}
                  onAddChild={(nodeType, parent) => onAddChildNode?.(nodeType, parent)}
                  onEditNode={(n) => onEditNodeDetails?.(n)}
                  onDecisionChange={async (target, toStatus, reason) => {
                    await onDecisionChange?.(target, toStatus, reason);
                  }}
                  onPostMessage={async (target, payload) => {
                    await onPostMessage?.(target, payload);
                  }}
                  onResolveRequest={async (target, msgId) => {
                    await onResolveRequest?.(target, msgId);
                  }}
                  onChangeNodeVisibility={(nid, vis, uids, opts) =>
                    onChangeNodeVisibility(nid, vis, uids, opts)
                  }
                  onUpdateNodeMedia={onUpdateNodeMedia}
                  onOpenProfile={onOpenProfile}
                  onOpenShareTree={onOpenShareTree}
                />
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating Bottom Selection Dock (overlays page without pushing layout) */}
      <AnimatePresence>
        {selectionMode && (
          <motion.div
            initial={{ opacity: 0, y: 18, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 18, scale: 0.97 }}
            transition={{ duration: 0.16 }}
            role="toolbar"
            aria-label="Selection actions"
            className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 max-w-[calc(100vw-2rem)] bg-white/95 dark:bg-[#0D0D12]/95 backdrop-blur-md border border-zinc-200 dark:border-white/15 shadow-2xl rounded-2xl px-3 py-2 flex flex-wrap items-center justify-center gap-2"
          >
            <button
              type="button"
              onClick={() => {
                setConfirmDelete(false);
                if (selectedNodeIds.size === folderItems.length && folderItems.length > 0) {
                  setSelectedNodeIds(new Set());
                } else {
                  setSelectedNodeIds(new Set(folderItems.map((n) => n.id)));
                }
              }}
              className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10 cursor-pointer whitespace-nowrap"
            >
              {selectedNodeIds.size === folderItems.length && folderItems.length > 0 ? (
                <CheckSquare className="w-3.5 h-3.5 text-[#FF2469]" />
              ) : (
                <Square className="w-3.5 h-3.5 text-zinc-400" />
              )}
              <span className="tabular-nums">{selectedNodeIds.size} selected</span>
            </button>

            <div className="h-5 w-px bg-zinc-200 dark:bg-white/12 hidden sm:block" />

            {onCopyNodes && (
              <button
                type="button"
                disabled={selectedNodes.length === 0 || deleting}
                onClick={() => {
                  setConfirmDelete(false);
                  setPickerState({ kind: 'bulk-copy', nodes: selectedNodes });
                }}
                className="h-8 px-3 rounded-lg border border-zinc-200 dark:border-white/15 text-xs font-medium text-zinc-800 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/10 disabled:opacity-40 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Copy</span>
              </button>
            )}

            {onMoveNodes && (
              <button
                type="button"
                disabled={selectedNodes.length === 0 || deleting}
                onClick={() => {
                  setConfirmDelete(false);
                  setPickerState({ kind: 'bulk-move', nodes: selectedNodes });
                }}
                className="h-8 px-3 rounded-lg bg-[#FF2469] text-white text-xs font-semibold hover:bg-[#E11D58] disabled:opacity-40 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <FolderInput className="w-3.5 h-3.5" />
                <span>Move</span>
              </button>
            )}

            {onDeleteNodes && (
              <button
                type="button"
                disabled={selectedNodes.length === 0 || deleting}
                onClick={async () => {
                  if (!confirmDelete) {
                    setConfirmDelete(true);
                    return;
                  }
                  setDeleting(true);
                  try {
                    await onDeleteNodes(selectedNodes.map((n) => n.id));
                    setSelectedNodeIds(new Set());
                    setConfirmDelete(false);
                    setSelectionMode(false);
                  } finally {
                    setDeleting(false);
                  }
                }}
                className={`h-8 px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-40 transition-colors ${
                  confirmDelete
                    ? 'bg-rose-600 text-white hover:bg-rose-700'
                    : 'border border-rose-200 dark:border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10'
                }`}
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{deleting ? 'Deleting…' : confirmDelete ? 'Confirm' : 'Delete'}</span>
              </button>
            )}

            <button
              type="button"
              aria-label="Close selection bar"
              title="Close"
              onClick={() => {
                setSelectionMode(false);
                setSelectedNodeIds(new Set());
                setConfirmDelete(false);
              }}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
