import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Bell,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ChevronsDownUp,
  ChevronsUpDown,
  Folder,
  FolderOpen,
  FolderTree,
  GitBranch,
  ListTree,
  MessageSquare,
  Plus,
  Search,
  X,
} from 'lucide-react';
import type {
  BranchMessage,
  CollectionItem,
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
} from '../../types/wishloop';
import type { AdvancedFilterState } from '../../utils/filterEngine';
import { countActiveRules } from '../../utils/filterEngine';
import { formatPriceDisplay } from '../../utils/urlSafety';
import { parseNumericPrice } from '../../utils/price';
import {
  sortItemsWithState,
  toSortableTimestampMs,
  type SortFieldOption,
  type SortState,
} from '../../utils/sortEngine';
import { DiscussionPane } from '../DiscussionPane';
import { DecisionStatusLabel, NodeTypeLabel } from '../StatusIndicator';
import { TreeOutlineView } from '../TreeOutlineView';
import type { ProfileTarget } from '../UserProfilePanel';
import type { ShareablePerson } from '../VisibilityControl';
import type { VisibilityOptions } from '../../utils/visibility';
import { NotionFilterButton } from './AdvancedFilterBar';
import { SortControlButton } from './SortControlButton';

const BRANCH_SORT_FIELDS: readonly SortFieldOption<'title' | 'price' | 'date' | 'replies'>[] = [
  { id: 'title', label: 'Title', type: 'text' },
  { id: 'price', label: 'Price', type: 'number' },
  { id: 'date', label: 'Date', type: 'date' },
  { id: 'replies', label: 'Replies', type: 'number' },
];

const BRANCH_WIDTH_STORAGE_KEY = 'wishloop_branch_panel_width';
const BRANCH_SIDE_STORAGE_KEY = 'wishloop_branch_panel_side';

interface ConversationWorkspacePaneProps {
  nodes: LoopNode[];
  filteredNodes: LoopNode[];
  rootLoops: LoopNode[];
  space?: Space | null;
  collections: CollectionItem[];
  shareablePeople?: ShareablePerson[];
  filterState: AdvancedFilterState;
  onChangeFilterState: (next: AdvancedFilterState) => void;
  selectedNode: LoopNode | null;
  selectedNodeId: string;
  ancestors: LoopNode[];
  childrenNodes: LoopNode[];
  messages: BranchMessage[];
  decisions: DecisionEvent[];
  members: SpaceMember[];
  currentUserId: string;
  userRole: MemberRole;
  canEdit: boolean;
  onSelectNode: (nodeId: string) => void;
  onShareNewLoop?: () => void;
  onAddChild: (nodeType: NodeType, parent: LoopNode) => void;
  onEditNode: (node: LoopNode) => void;
  onDecisionChange: (node: LoopNode, toStatus: DecisionStatus, reason: string) => Promise<void>;
  onPostMessage: (
    node: LoopNode,
    payload: {
      body: string;
      messageType: MessageType;
      replyTo?: BranchMessage | null;
      requestedFromId?: string;
      requestedFromName?: string;
    }
  ) => Promise<void>;
  onResolveRequest: (node: LoopNode, messageId: string) => Promise<void>;
  onChangeNodeVisibility?: (
    nodeId: string,
    visibility: SpaceVisibility,
    sharedWithUids: string[],
    options?: VisibilityOptions
  ) => Promise<void> | void;
  onUpdateNodeMedia?: (nodeId: string, mediaItems: SiteMediaItem[]) => Promise<void> | void;
  onOpenProfile?: (target: ProfileTarget) => void;
  onOpenShareTree?: (spaceId: string, nodeId: string) => void;
  entryMode?: 'tree' | 'thread';
  onExitTreeMode?: () => void;
}

export function ConversationWorkspacePane({
  nodes,
  filteredNodes,
  rootLoops,
  space,
  collections,
  shareablePeople,
  filterState,
  onChangeFilterState,
  selectedNode,
  selectedNodeId,
  ancestors,
  childrenNodes,
  messages,
  decisions,
  members,
  currentUserId,
  userRole,
  canEdit,
  onSelectNode,
  onShareNewLoop,
  onAddChild,
  onEditNode,
  onDecisionChange,
  onPostMessage,
  onResolveRequest,
  onChangeNodeVisibility,
  onUpdateNodeMedia,
  onOpenProfile,
  onOpenShareTree,
  entryMode = 'tree',
  onExitTreeMode,
}: ConversationWorkspacePaneProps) {
  const [showFullTree, setShowFullTree] = useState<boolean>(() => entryMode === 'tree');
  const [branchQuery, setBranchQuery] = useState('');
  const [mobilePane, setMobilePane] = useState<'thread' | 'branches'>('thread');
  const [collapsedMap, setCollapsedMap] = useState<Record<string, boolean>>({});
  const [showFolders, setShowFolders] = useState<boolean>(false);
  const [collapsedFolders, setCollapsedFolders] = useState<Record<string, boolean>>({});
  const [sortState, setSortState] = useState<SortState<'title' | 'price' | 'date' | 'replies'>>({
    field: 'title',
    direction: 'default',
  });
  // Default: branches on RIGHT panel (branchesLeft = false). Swap icon toggles left <-> right and persists.
  const [branchesLeft, setBranchesLeft] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem(BRANCH_SIDE_STORAGE_KEY) === 'left';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (entryMode === 'thread') {
      setShowFullTree(false);
    } else if (entryMode === 'tree') {
      setShowFullTree(true);
    }
  }, [entryMode, space?.id]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(BRANCH_SIDE_STORAGE_KEY, branchesLeft ? 'left' : 'right');
      } catch {
        // Ignore storage errors
      }
    }
  }, [branchesLeft]);

  const [branchWidth, setBranchWidth] = useState<number>(() => {
    if (typeof window === 'undefined') return 350;
    const saved = Number(window.localStorage.getItem(BRANCH_WIDTH_STORAGE_KEY));
    return Number.isFinite(saved) && saved >= 260 && saved <= 540 ? saved : 350;
  });

  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(BRANCH_WIDTH_STORAGE_KEY, String(branchWidth));
    }
  }, [branchWidth]);

  const resizingRef = useRef(false);

  const handleSplitDragStart = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      e.preventDefault();
      resizingRef.current = true;
      const startX = e.clientX;
      const startWidth = branchWidth;

      const onMove = (moveEvent: MouseEvent) => {
        if (!resizingRef.current) return;
        const delta = moveEvent.clientX - startX;
        // When branches are on RIGHT, dragging left (negative delta) widens branches.
        const rawNext = branchesLeft ? startWidth + delta : startWidth - delta;
        const clamped = Math.max(260, Math.min(540, rawNext));
        setBranchWidth(clamped);
      };

      const onUp = () => {
        resizingRef.current = false;
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
      };

      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';
      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    },
    [branchWidth, branchesLeft]
  );

  const filteredIdSet = useMemo(
    () => new Set(filteredNodes.map((n) => n.id)),
    [filteredNodes]
  );

  const childrenMap = useMemo(() => {
    const map = new Map<string, LoopNode[]>();
    for (const n of nodes) {
      if (n.parentId) {
        const list = map.get(n.parentId) || [];
        list.push(n);
        map.set(n.parentId, list);
      }
    }
    return map;
  }, [nodes]);

  const collapsibleIds = useMemo(() => {
    const ids: string[] = [];
    for (const n of nodes) {
      if ((childrenMap.get(n.id) || []).length > 0) {
        ids.push(n.id);
      }
    }
    return ids;
  }, [nodes, childrenMap]);

  const allCollapsed =
    collapsibleIds.length > 0 && collapsibleIds.every((id) => Boolean(collapsedMap[id]));

  const toggleAllBranches = () => {
    if (allCollapsed) {
      setCollapsedMap({});
    } else {
      const next: Record<string, boolean> = {};
      for (const id of collapsibleIds) {
        next[id] = true;
      }
      setCollapsedMap(next);
    }
  };

  const toggleBranch = (id: string) => {
    setCollapsedMap((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  const queryTerm = branchQuery.trim().toLowerCase();
  const hasFilterRules = countActiveRules(filterState) > 0;

  const matchingRootLoops = useMemo(() => {
    const nodeVisible = (n: LoopNode): boolean => {
      const textOk =
        !queryTerm ||
        n.title.toLowerCase().includes(queryTerm) ||
        n.source.toLowerCase().includes(queryTerm);
      const filterOk = !hasFilterRules || filteredIdSet.has(n.id);
      if (textOk && filterOk) return true;
      const kids = childrenMap.get(n.id) || [];
      return kids.some(nodeVisible);
    };
    return sortItemsWithState(rootLoops.filter(nodeVisible), sortState, {
      title: { type: 'text', get: (n) => n.title },
      price: { type: 'number', get: (n) => parseNumericPrice(n.price) },
      date: { type: 'date', get: (n) => toSortableTimestampMs(n.updatedAt || n.createdAt) },
      replies: { type: 'number', get: (n) => n.messageCount || 0 },
    });
  }, [rootLoops, queryTerm, hasFilterRules, filteredIdSet, childrenMap, sortState]);

  const { rootFolders, childFoldersByParent, loopsByFolder, uncategorizedLoops } = useMemo(() => {
    const colIdSet = new Set(collections.map((c) => c.id));
    const childMap = new Map<string, CollectionItem[]>();
    const roots: CollectionItem[] = [];
    for (const c of collections) {
      if (c.parentId && colIdSet.has(c.parentId) && c.parentId !== c.id) {
        const list = childMap.get(c.parentId) || [];
        list.push(c);
        childMap.set(c.parentId, list);
      } else {
        roots.push(c);
      }
    }
    const loopMap = new Map<string, LoopNode[]>();
    const unsorted: LoopNode[] = [];
    for (const loop of matchingRootLoops) {
      if (loop.collectionId && colIdSet.has(loop.collectionId)) {
        const list = loopMap.get(loop.collectionId) || [];
        list.push(loop);
        loopMap.set(loop.collectionId, list);
      } else {
        unsorted.push(loop);
      }
    }
    return {
      rootFolders: roots,
      childFoldersByParent: childMap,
      loopsByFolder: loopMap,
      uncategorizedLoops: unsorted,
    };
  }, [collections, matchingRootLoops]);

  const countFolderVisibleLoops = (folderId: string): number => {
    const direct = (loopsByFolder.get(folderId) || []).length;
    const sub = childFoldersByParent.get(folderId) || [];
    return direct + sub.reduce((sum, s) => sum + countFolderVisibleLoops(s.id), 0);
  };

  const renderFolderTree = (folder: CollectionItem, depth: number) => {
    const totalVisible = countFolderVisibleLoops(folder.id);
    if ((queryTerm || hasFilterRules) && totalVisible === 0) return null;
    const subFolders = childFoldersByParent.get(folder.id) || [];
    const directLoops = loopsByFolder.get(folder.id) || [];
    const isCollapsed = !queryTerm && !hasFilterRules && Boolean(collapsedFolders[folder.id]);

    return (
      <div
        key={folder.id}
        className={depth > 0 ? 'ml-3 pl-2 border-l border-zinc-200/80 dark:border-white/10' : ''}
      >
        <button
          type="button"
          onClick={() =>
            setCollapsedFolders((prev) => ({
              ...prev,
              [folder.id]: !prev[folder.id],
            }))
          }
          className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-left hover:bg-zinc-100/80 dark:hover:bg-white/6 transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-1.5 min-w-0">
            {isCollapsed ? (
              <ChevronRight className="w-3 h-3 text-zinc-400 shrink-0" />
            ) : (
              <ChevronDown className="w-3 h-3 text-zinc-400 shrink-0" />
            )}
            {isCollapsed ? (
              <Folder className="w-3.5 h-3.5 text-[#FF2469] shrink-0" />
            ) : (
              <FolderOpen className="w-3.5 h-3.5 text-[#FF2469] shrink-0" />
            )}
            <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200 truncate">
              {folder.title}
            </span>
          </span>
          <span className="font-mono text-[10px] text-zinc-400 tabular-nums shrink-0">
            {totalVisible}
          </span>
        </button>

        {!isCollapsed && (
          <div className="mt-0.5 space-y-1 pl-2">
            {subFolders.map((sf) => renderFolderTree(sf, depth + 1))}
            {directLoops.map((loop) => (
              <div key={loop.id} className="space-y-0.5">
                {renderMiniBranch(loop, 1)}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  const renderMiniBranch = (n: LoopNode, depth: number) => {
    const kids = childrenMap.get(n.id) || [];
    const hasKids = kids.length > 0;
    const isCollapsed = !queryTerm && !hasFilterRules && Boolean(collapsedMap[n.id]);
    const active = n.id === selectedNodeId;
    const priceStr = formatPriceDisplay(n.price, n.currency);
    const matchesDirectFilter = !hasFilterRules || filteredIdSet.has(n.id);

    return (
      <div
        key={n.id}
        className={depth > 0 ? 'ml-3 pl-2 border-l border-zinc-200/80 dark:border-white/10' : ''}
      >
        <div
          className={`group flex items-center gap-1 rounded-lg border transition-colors ${
            active
              ? 'bg-rose-50/90 dark:bg-[#FF2469]/15 text-zinc-900 dark:text-white border-rose-200/80 dark:border-[#FF2469]/35'
              : matchesDirectFilter
              ? 'hover:bg-zinc-100/80 dark:hover:bg-white/5 text-zinc-700 dark:text-zinc-300 border-transparent'
              : 'opacity-45 hover:opacity-80 border-transparent text-zinc-500 dark:text-zinc-500'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              onSelectNode(n.id);
              setMobilePane('thread');
            }}
            className="flex-1 min-w-0 text-left px-2.5 py-2 cursor-pointer focus:outline-none"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <NodeTypeLabel nodeType={n.nodeType} iconOnly />
                <span className="text-xs font-medium truncate">{n.title}</span>
              </div>
              <DecisionStatusLabel status={n.decisionStatus} iconOnly />
            </div>

            {(priceStr || n.source || n.messageCount > 0) && (
              <div className="flex items-center justify-between text-[11px] text-zinc-400 dark:text-zinc-500 mt-0.5 pl-5.5">
                <span className="truncate">{priceStr || n.source || ''}</span>
                {n.messageCount > 0 && (
                  <span className="inline-flex items-center gap-1 font-mono tabular-nums shrink-0">
                    <MessageSquare className="w-2.5 h-2.5" />
                    {n.messageCount}
                  </span>
                )}
              </div>
            )}
          </button>

          {hasKids && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                toggleBranch(n.id);
              }}
              aria-label={isCollapsed ? `Expand ${n.title}` : `Collapse ${n.title}`}
              aria-expanded={!isCollapsed}
              title={isCollapsed ? 'Expand' : 'Collapse'}
              className="mr-1.5 w-6 h-6 rounded-md flex items-center justify-center text-zinc-400 hover:text-zinc-900 hover:bg-zinc-200/70 dark:hover:text-white dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
            >
              {isCollapsed ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronUp className="w-3.5 h-3.5" />
              )}
            </button>
          )}
        </div>

        {hasKids && !isCollapsed && (
          <div className="mt-0.5 space-y-0.5">
            {kids.map((k) => renderMiniBranch(k, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  const discussionBox = (
    <div
      className={`flex-1 min-w-0 min-h-[540px] lg:min-h-0 lg:h-full ${
        mobilePane === 'thread' ? 'flex flex-col' : 'hidden lg:flex lg:flex-col'
      }`}
    >
      {selectedNode ? (
        <DiscussionPane
          node={selectedNode}
          ancestors={ancestors}
          childrenNodes={childrenNodes}
          messages={messages}
          decisions={decisions}
          members={members}
          shareablePeople={shareablePeople}
          space={space}
          collections={collections}
          currentUserId={currentUserId}
          userRole={userRole}
          onSelectNode={(id) => onSelectNode(id)}
          onAddChild={onAddChild}
          onEditNode={onEditNode}
          onDecisionChange={onDecisionChange}
          onPostMessage={onPostMessage}
          onResolveRequest={onResolveRequest}
          onChangeNodeVisibility={onChangeNodeVisibility}
          onUpdateNodeMedia={onUpdateNodeMedia}
          onOpenProfile={onOpenProfile}
          onOpenShareTree={onOpenShareTree}
        />
      ) : (
        <div className="h-full bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl p-12 flex flex-col items-center justify-center text-center space-y-4">
          <Bell className="w-6 h-6 text-zinc-400" />
          <div className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
            No Loop selected
          </div>
          {canEdit && onShareNewLoop && (
            <button
              type="button"
              onClick={onShareNewLoop}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#FF2469] text-white hover:bg-[#E11D58] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Share Link
            </button>
          )}
        </div>
      )}
    </div>
  );

  const branchesBox = (
    <div
      style={{ ['--branch-w' as string]: `${branchWidth}px` }}
      className={`w-full lg:w-[var(--branch-w)] shrink-0 bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl overflow-hidden flex flex-col lg:min-h-0 lg:h-full ${
        mobilePane === 'branches' ? 'flex max-h-[78vh] lg:max-h-none' : 'hidden lg:flex'
      }`}
    >
      <div className="px-3.5 py-2.5 border-b border-zinc-200 dark:border-white/10 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
            Branches
          </span>
          <span className="font-mono text-[11px] text-zinc-400 tabular-nums">
            {filteredNodes.length}
          </span>
        </div>

        <div className="flex items-center gap-1">
          <SortControlButton
            fields={BRANCH_SORT_FIELDS}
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

          <button
            type="button"
            onClick={() => setShowFolders((v) => !v)}
            aria-label={showFolders ? 'Hide folder tree' : 'Show folders in tree'}
            aria-pressed={showFolders}
            title={showFolders ? 'Hide folders' : 'Show folders in tree'}
            className={`w-7 h-7 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
              showFolders
                ? 'border-[#FF2469]/50 text-[#E11D58] dark:text-[#FF4081] bg-rose-50/70 dark:bg-[#FF2469]/15'
                : 'border-zinc-200/80 dark:border-white/12 text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/10'
            }`}
          >
            <FolderTree className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setShowFullTree(true)}
            aria-label="Open full branch tree view"
            title="Full-page branch tree"
            className="w-7 h-7 rounded-lg border border-zinc-200/80 dark:border-white/12 flex items-center justify-center text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            <ListTree className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setBranchesLeft((b) => !b)}
            aria-label={branchesLeft ? 'Move branch panel to right' : 'Move branch panel to left'}
            title={branchesLeft ? 'Move branch panel to right' : 'Move branch panel to left'}
            className={`hidden lg:flex w-7 h-7 rounded-lg border items-center justify-center transition-colors cursor-pointer ${
              branchesLeft
                ? 'border-[#FF2469]/50 text-[#E11D58] dark:text-[#FF4081] bg-rose-50/70 dark:bg-[#FF2469]/15'
                : 'border-zinc-200/80 dark:border-white/12 text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/10'
            }`}
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
          </button>

          {collapsibleIds.length > 0 && (
            <button
              type="button"
              onClick={toggleAllBranches}
              aria-label={allCollapsed ? 'Expand all branches' : 'Collapse all branches'}
              title={allCollapsed ? 'Expand all' : 'Collapse all'}
              className="w-7 h-7 rounded-lg border border-zinc-200/80 dark:border-white/12 flex items-center justify-center text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              {allCollapsed ? (
                <ChevronsUpDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronsDownUp className="w-3.5 h-3.5" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* Inline Branch Search */}
      <div className="px-3 py-2 border-b border-zinc-100 dark:border-white/8 shrink-0">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={branchQuery}
            onChange={(e) => setBranchQuery(e.target.value)}
            placeholder="Search branches..."
            aria-label="Search branches"
            className="w-full pl-8 pr-7 py-1.5 text-xs rounded-lg border border-zinc-200/80 dark:border-white/10 bg-zinc-50 dark:bg-[#0E0E12] text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-[#FF2469]/25 focus:border-[#FF2469]"
          />
          {branchQuery && (
            <button
              type="button"
              onClick={() => setBranchQuery('')}
              aria-label="Clear branch filter"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto saasto-scrollbar">
        {matchingRootLoops.length === 0 ? (
          <div className="p-6 text-xs text-zinc-500 dark:text-zinc-400 text-center space-y-2.5">
            <p>{queryTerm || hasFilterRules ? 'No matching branches.' : 'No Loops yet.'}</p>
            {!queryTerm && !hasFilterRules && canEdit && onShareNewLoop && (
              <button
                type="button"
                onClick={onShareNewLoop}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FF2469] hover:bg-[#E11D58] text-white font-medium cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Start a Loop
              </button>
            )}
          </div>
        ) : showFolders && collections.length > 0 ? (
          <div className="p-2 space-y-2">
            {rootFolders.map((folder) => renderFolderTree(folder, 0))}
            {uncategorizedLoops.length > 0 && (
              <div className="pt-2 border-t border-zinc-100 dark:border-white/10 space-y-1">
                <div className="px-2 py-1 text-[11px] font-medium text-zinc-400">
                  Unsorted
                </div>
                {uncategorizedLoops.map((loop) => (
                  <div key={loop.id} className="space-y-0.5">
                    {renderMiniBranch(loop, 0)}
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="p-2 space-y-2.5">
            {matchingRootLoops.map((loop) => (
              <div
                key={loop.id}
                className="space-y-0.5 pb-2 border-b border-zinc-100 dark:border-white/10 last:border-0"
              >
                {renderMiniBranch(loop, 0)}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );

  if (showFullTree) {
    return (
      <TreeOutlineView
        nodes={filteredNodes}
        selectedNodeId={selectedNodeId}
        userRole={userRole}
        filterState={filterState}
        onChangeFilterState={onChangeFilterState}
        members={members}
        collections={collections}
        onShareNewLoop={onShareNewLoop}
        onSelectNode={(id) => {
          onSelectNode(id);
          setShowFullTree(false);
          setMobilePane('thread');
          onExitTreeMode?.();
        }}
        onAddChild={(nodeType, parent) => onAddChild(nodeType, parent)}
      />
    );
  }

  return (
    <div className="space-y-3">
      {/* Mobile-only Switcher */}
      <div className="flex lg:hidden items-center justify-between gap-1.5 p-1 rounded-xl bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10">
        <button
          type="button"
          onClick={() => setMobilePane('thread')}
          className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
            mobilePane === 'thread'
              ? 'bg-[#FF2469] text-white'
              : 'text-zinc-600 dark:text-zinc-400'
          }`}
        >
          <MessageSquare className="w-3.5 h-3.5" />
          <span className="truncate max-w-[140px]">
            {selectedNode ? selectedNode.title : 'Thread'}
          </span>
        </button>
        <button
          type="button"
          onClick={() => setMobilePane('branches')}
          className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
            mobilePane === 'branches'
              ? 'bg-[#FF2469] text-white'
              : 'text-zinc-600 dark:text-zinc-400'
          }`}
        >
          <GitBranch className="w-3.5 h-3.5" />
          <span>Branches ({filteredNodes.length})</span>
        </button>
      </div>

      {/* Stretchable Full-Height Split Container (Default: Discussion Left | Branches Right) */}
      <div className="flex flex-col lg:flex-row items-stretch gap-3 lg:gap-0 lg:h-[calc(100vh-5.5rem)]">
        {branchesLeft ? (
          <>
            {branchesBox}
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize conversation panels"
              title="Drag to resize · Double-click to reset"
              onMouseDown={handleSplitDragStart}
              onDoubleClick={() => setBranchWidth(350)}
              className="hidden lg:flex w-3 shrink-0 cursor-col-resize items-center justify-center group select-none"
            >
              <span className="w-[3px] h-12 rounded-full bg-zinc-200 dark:bg-white/10 group-hover:bg-[#FF2469] group-hover:scale-y-125 transition-all" />
            </div>
            {discussionBox}
          </>
        ) : (
          <>
            {discussionBox}
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize conversation panels"
              title="Drag to resize · Double-click to reset"
              onMouseDown={handleSplitDragStart}
              onDoubleClick={() => setBranchWidth(350)}
              className="hidden lg:flex w-3 shrink-0 cursor-col-resize items-center justify-center group select-none"
            >
              <span className="w-[3px] h-12 rounded-full bg-zinc-200 dark:bg-white/10 group-hover:bg-[#FF2469] group-hover:scale-y-125 transition-all" />
            </div>
            {branchesBox}
          </>
        )}
      </div>
    </div>
  );
}
