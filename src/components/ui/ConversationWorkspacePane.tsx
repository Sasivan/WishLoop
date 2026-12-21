import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Bell,
  ChevronDown,
  ChevronUp,
  ChevronsDownUp,
  ChevronsUpDown,
  GitBranch,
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
import { DiscussionPane } from '../DiscussionPane';
import { DecisionStatusLabel, NodeTypeLabel } from '../StatusIndicator';
import type { ProfileTarget } from '../UserProfilePanel';
import type { ShareablePerson } from '../VisibilityControl';
import type { VisibilityOptions } from '../../utils/visibility';
import { NotionFilterButton } from './AdvancedFilterBar';

const BRANCH_WIDTH_STORAGE_KEY = 'wishloop_branch_panel_width';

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
}: ConversationWorkspacePaneProps) {
  const [branchQuery, setBranchQuery] = useState('');
  const [mobilePane, setMobilePane] = useState<'thread' | 'branches'>('thread');
  const [collapsedMap, setCollapsedMap] = useState<Record<string, boolean>>({});
  // Default: branches on RIGHT panel (branchesLeft = false). Swap icon toggles sides.
  const [branchesLeft, setBranchesLeft] = useState(false);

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
    return rootLoops.filter(nodeVisible);
  }, [rootLoops, queryTerm, hasFilterRules, filteredIdSet, childrenMap]);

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
      className={`flex-1 min-w-0 lg:h-full min-h-[540px] ${
        mobilePane === 'thread' ? 'block' : 'hidden lg:block'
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
      className={`w-full lg:w-[var(--branch-w)] shrink-0 bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl overflow-hidden flex flex-col lg:h-full ${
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
          <NotionFilterButton
            value={filterState}
            onChange={onChangeFilterState}
            members={members}
            collections={collections}
            align="right"
          />

          <button
            type="button"
            onClick={() => setBranchesLeft((b) => !b)}
            aria-label="Swap left and right panels"
            title="Swap panel sides"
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

      <div className="flex-1 overflow-y-auto saasto-scrollbar">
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
