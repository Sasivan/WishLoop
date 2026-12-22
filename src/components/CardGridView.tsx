import { useEffect, useMemo, useState } from 'react';
import {
  ChevronRight,
  Clock,
  CornerDownRight,
  ExternalLink,
  GitBranch,
  Layers,
  LayoutGrid,
  MessageSquare,
  Search,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type {
  CollectionItem,
  DecisionStatus,
  LoopNode,
  SpaceMember,
} from '../types/wishloop';
import type { AdvancedFilterState } from '../utils/filterEngine';
import {
  sortItemsWithState,
  type SortFieldOption,
  type SortState,
} from '../utils/sortEngine';
import { formatPriceDisplay, sanitizeExternalHref } from '../utils/urlSafety';
import { SmartImage } from './SmartImage';
import { DecisionStatusLabel, NodeTypeLabel } from './StatusIndicator';
import type { ProfileTarget } from './UserProfilePanel';
import { NotionFilterButton } from './ui/AdvancedFilterBar';
import { SortControlButton } from './ui/SortControlButton';
import { ViewSelectorDropdown } from './ui/ViewSelectorDropdown';

const CARDS_SORT_FIELDS: readonly SortFieldOption<'title' | 'price' | 'date' | 'replies'>[] = [
  { id: 'title', label: 'Title', type: 'text' },
  { id: 'price', label: 'Price', type: 'number' },
  { id: 'date', label: 'Date', type: 'date' },
  { id: 'replies', label: 'Replies', type: 'number' },
];

const CARDS_LAYOUT_STORAGE_KEY = 'wishloop_cards_layout_mode';

interface CardGridViewProps {
  nodes: LoopNode[];
  allNodes?: LoopNode[];
  collections: CollectionItem[];
  members?: SpaceMember[];
  filterState?: AdvancedFilterState;
  onChangeFilterState?: (next: AdvancedFilterState) => void;
  selectedNodeId: string;
  onOpenNode: (nodeId: string) => void;
  onOpenProfile?: (target: ProfileTarget) => void;
}

const STATUS_BAR_SEGMENTS: { status: DecisionStatus; colorClass: string; label: string }[] = [
  { status: 'finalized', colorClass: 'bg-[#FF2469]', label: 'Finalized' },
  { status: 'selected', colorClass: 'bg-emerald-500', label: 'Selected' },
  { status: 'shortlisted', colorClass: 'bg-amber-500', label: 'Shortlisted' },
  { status: 'exploring', colorClass: 'bg-sky-500', label: 'Exploring' },
  { status: 'postponed', colorClass: 'bg-zinc-400', label: 'Postponed' },
  { status: 'rejected', colorClass: 'bg-rose-400', label: 'Rejected' },
];

export function CardGridView({
  nodes,
  allNodes,
  collections,
  members = [],
  filterState,
  onChangeFilterState,
  selectedNodeId,
  onOpenNode,
  onOpenProfile,
}: CardGridViewProps) {
  const [layoutMode, setLayoutMode] = useState<'grouped' | 'flat'>(() => {
    try {
      const saved = window.localStorage.getItem(CARDS_LAYOUT_STORAGE_KEY);
      return saved === 'flat' ? 'flat' : 'grouped';
    } catch {
      return 'grouped';
    }
  });
  const [popupNodeId, setPopupNodeId] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortState, setSortState] = useState<SortState<'title' | 'price' | 'date' | 'replies'>>({
    field: 'title',
    direction: 'default',
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(CARDS_LAYOUT_STORAGE_KEY, layoutMode);
    } catch {
      // Ignore storage failures
    }
  }, [layoutMode]);

  const fullNodeList = allNodes && allNodes.length > 0 ? allNodes : nodes;

  const nodeMap = useMemo(
    () => new Map(fullNodeList.map((n) => [n.id, n])),
    [fullNodeList]
  );

  const childrenByParent = useMemo(() => {
    const map = new Map<string, LoopNode[]>();
    for (const n of fullNodeList) {
      if (n.parentId) {
        const list = map.get(n.parentId) || [];
        list.push(n);
        map.set(n.parentId, list);
      }
    }
    return map;
  }, [fullNodeList]);

  const collectionMap = useMemo(
    () => new Map(collections.map((c) => [c.id, c])),
    [collections]
  );

  const searchedNodes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return nodes;
    return nodes.filter(
      (n) =>
        n.title.toLowerCase().includes(q) ||
        (n.source || '').toLowerCase().includes(q) ||
        (n.notes || '').toLowerCase().includes(q)
    );
  }, [nodes, searchQuery]);

  const sortedFlatNodes = useMemo(
    () =>
      sortItemsWithState(searchedNodes, sortState, {
        title: { type: 'text', get: (n) => n.title },
        price: { type: 'number', get: (n) => n.price },
        date: { type: 'date', get: (n) => n.updatedAt || n.createdAt },
        replies: { type: 'number', get: (n) => n.messageCount },
      }),
    [searchedNodes, sortState]
  );

  const loopGroups = useMemo(() => {
    const groupsMap = new Map<string, LoopNode[]>();
    for (const n of searchedNodes) {
      const rootId = n.rootLoopId || n.id;
      const list = groupsMap.get(rootId) || [];
      list.push(n);
      groupsMap.set(rootId, list);
    }

    const baseGroups = Array.from(groupsMap.entries()).map(([rootId, groupItems]) => {
      const root = nodeMap.get(rootId) || groupItems[0];
      const baseSorted = [...groupItems].sort((a, b) => {
        if (a.id === rootId) return -1;
        if (b.id === rootId) return 1;
        return a.depth - b.depth;
      });
      const sorted =
        sortState.direction === 'default'
          ? baseSorted
          : sortItemsWithState(baseSorted, sortState, {
              title: { type: 'text', get: (n) => n.title },
              price: { type: 'number', get: (n) => n.price },
              date: { type: 'date', get: (n) => n.updatedAt || n.createdAt },
              replies: { type: 'number', get: (n) => n.messageCount },
            });
      const statusCounts = new Map<DecisionStatus, number>();
      for (const item of sorted) {
        statusCounts.set(
          item.decisionStatus,
          (statusCounts.get(item.decisionStatus) || 0) + 1
        );
      }
      return {
        rootId,
        root,
        items: sorted,
        statusCounts,
      };
    });

    if (sortState.direction === 'default') return baseGroups;
    return sortItemsWithState(baseGroups, sortState, {
      title: { type: 'text', get: (g) => g.root?.title || '' },
      price: { type: 'number', get: (g) => g.root?.price },
      date: { type: 'date', get: (g) => g.root?.updatedAt || g.root?.createdAt },
      replies: {
        type: 'number',
        get: (g) => g.items.reduce((sum, item) => sum + item.messageCount, 0),
      },
    });
  }, [searchedNodes, nodeMap, sortState]);

  const popupNode = popupNodeId ? nodeMap.get(popupNodeId) || null : null;

  const popupAncestors = useMemo(() => {
    if (!popupNode) return [];
    const chain: LoopNode[] = [];
    let cur = popupNode.parentId ? nodeMap.get(popupNode.parentId) : undefined;
    let guard = 0;
    while (cur && guard < 12) {
      chain.unshift(cur);
      cur = cur.parentId ? nodeMap.get(cur.parentId) : undefined;
      guard++;
    }
    return chain;
  }, [popupNode, nodeMap]);

  const popupChildren = useMemo(
    () => (popupNode ? childrenByParent.get(popupNode.id) || [] : []),
    [popupNode, childrenByParent]
  );

  useEffect(() => {
    if (!popupNodeId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPopupNodeId(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [popupNodeId]);

  const getHierarchyLabel = (node: LoopNode): string | null => {
    if (!node.parentId) return null;
    const parts: string[] = [];
    let cur = nodeMap.get(node.parentId);
    let guard = 0;
    while (cur && guard < 4) {
      parts.unshift(cur.title);
      cur = cur.parentId ? nodeMap.get(cur.parentId) : undefined;
      guard++;
    }
    return parts.join(' › ');
  };

  const renderCard = (node: LoopNode, compactPath = true) => {
    const priceStr = formatPriceDisplay(node.price, node.currency);
    const col = node.collectionId ? collectionMap.get(node.collectionId) : undefined;
    const safeHref = sanitizeExternalHref(node.url);
    const directChildrenCount = (childrenByParent.get(node.id) || []).length;
    const isSelected = node.id === selectedNodeId;
    const parentTrail = compactPath ? getHierarchyLabel(node) : null;

    return (
      <article
        key={node.id}
        onClick={() => setPopupNodeId(node.id)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setPopupNodeId(node.id);
          }
        }}
        className={`group flex flex-col bg-white dark:bg-[#080808] border rounded-xl overflow-hidden transition-all text-left cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#FF2469]/30 ${
          isSelected
            ? 'border-[#FF2469] shadow-sm'
            : 'border-zinc-200 dark:border-white/10 hover:border-zinc-300 dark:hover:border-white/25'
        }`}
      >
        <div className="relative overflow-hidden">
          <SmartImage
            src={node.imageUrl}
            alt={node.title}
            source={node.source}
            nodeType={node.nodeType}
            className="w-full h-40 group-hover:scale-[1.02] transition-transform duration-300"
          />
        </div>

        <div className="p-4 flex-1 flex flex-col justify-between gap-3">
          <div className="space-y-2">
            {parentTrail && (
              <div className="flex items-center gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                <CornerDownRight className="w-3 h-3 shrink-0 text-[#FF2469]" />
                <span className="truncate">{parentTrail}</span>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 text-xs">
              <NodeTypeLabel nodeType={node.nodeType} />
              <DecisionStatusLabel status={node.decisionStatus} />
            </div>

            <h3 className="text-sm font-semibold text-zinc-900 dark:text-white group-hover:text-[#E11D58] dark:group-hover:text-[#FF4081] transition-colors line-clamp-2">
              {node.title}
            </h3>

            <div className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
              <span className="truncate max-w-[140px]">{node.source || 'Note'}</span>
              {priceStr && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono font-semibold text-zinc-900 dark:text-white tabular-nums">
                    {priceStr}
                  </span>
                </>
              )}
              {col && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="truncate max-w-[110px]">{col.title}</span>
                </>
              )}
            </div>

            {node.notes && (
              <p className="text-xs text-zinc-600 dark:text-zinc-400 line-clamp-2 leading-relaxed">
                {node.notes}
              </p>
            )}
          </div>

          <div className="pt-3 border-t border-zinc-100 dark:border-white/10 flex items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
            <div className="flex items-center gap-3 min-w-0">
              {onOpenProfile ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    const mem = members.find((m) => m.uid === node.sharerId);
                    onOpenProfile({
                      uid: node.sharerId,
                      displayName: node.sharerName,
                      photoUrl: mem?.photoUrl,
                    });
                  }}
                  className="truncate hover:text-[#E11D58] dark:hover:text-[#FF4081] hover:underline cursor-pointer"
                >
                  {node.sharerName}
                </button>
              ) : (
                <span className="truncate">{node.sharerName}</span>
              )}
              <span className="inline-flex items-center gap-1 font-mono tabular-nums shrink-0">
                <MessageSquare className="w-3.5 h-3.5" />
                {node.messageCount}
              </span>
              {directChildrenCount > 0 && (
                <span className="inline-flex items-center gap-1 font-mono tabular-nums shrink-0">
                  <GitBranch className="w-3.5 h-3.5" />
                  {directChildrenCount}
                </span>
              )}
            </div>

            <div
              className="flex items-center gap-2 shrink-0"
              onClick={(e) => e.stopPropagation()}
            >
              {safeHref && (
                <a
                  href={safeHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Open external link"
                  title="Open source URL"
                  className="p-1 text-zinc-400 hover:text-zinc-900 dark:hover:text-white"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
              <button
                type="button"
                onClick={() => onOpenNode(node.id)}
                className="text-xs font-medium text-[#E11D58] dark:text-[#FF4081] hover:underline cursor-pointer"
              >
                Open Thread
              </button>
            </div>
          </div>
        </div>
      </article>
    );
  };

  return (
    <div className="space-y-4">
      {/* Compact Icon Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl px-4 py-2.5">
        <div className="flex items-center gap-2 text-xs font-mono text-zinc-500 dark:text-zinc-400 tabular-nums">
          <strong className="text-zinc-900 dark:text-white font-semibold">
            {loopGroups.length}
          </strong>
          <span>/</span>
          <span>{searchedNodes.length}</span>
        </div>

        <div className="flex items-center gap-2">
          <SortControlButton
            state={sortState}
            fields={CARDS_SORT_FIELDS}
            onChange={setSortState}
          />

          {filterState && onChangeFilterState && (
            <NotionFilterButton
              value={filterState}
              onChange={onChangeFilterState}
              members={members}
              collections={collections}
              align="right"
            />
          )}

          {searchOpen ? (
            <div className="flex items-center gap-1 h-7 px-2 rounded-lg border border-zinc-200 dark:border-white/15 bg-zinc-50 dark:bg-[#111115]">
              <Search className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search cards..."
                aria-label="Search cards"
                className="w-28 sm:w-36 bg-transparent text-xs text-zinc-900 dark:text-white placeholder:text-zinc-400 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSearchOpen(false);
                }}
                aria-label="Close card search"
                className="text-zinc-400 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              title="Search cards"
              aria-label="Search cards"
              className="w-7 h-7 rounded-lg border border-zinc-200 dark:border-white/12 bg-white dark:bg-[#0B0B0E] flex items-center justify-center text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-50 dark:hover:bg-white/8 cursor-pointer transition-colors"
            >
              <Search className="w-3.5 h-3.5" />
            </button>
          )}

          <ViewSelectorDropdown
            value={layoutMode}
            onChange={setLayoutMode}
            ariaLabel="Cards view layout"
            options={[
              { id: 'grouped', label: 'Grouped by Loop', icon: Layers },
              { id: 'flat', label: 'All Cards', icon: LayoutGrid },
            ]}
          />
        </div>
      </div>

      {searchedNodes.length === 0 ? (
        <div className="bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl p-10 text-center text-xs text-zinc-500 dark:text-zinc-400">
          No matching cards.
        </div>
      ) : layoutMode === 'flat' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {sortedFlatNodes.map((node) => renderCard(node, true))}
        </div>
      ) : (
        <div className="space-y-5">
          {loopGroups.map((group) => {
            const col = group.root?.collectionId
              ? collectionMap.get(group.root.collectionId)
              : undefined;
            const totalInGroup = group.items.length;

            return (
              <section
                key={group.rootId}
                className="bg-zinc-50/70 dark:bg-[#050507] border border-zinc-200 dark:border-white/10 rounded-2xl p-4 sm:p-5 space-y-4"
              >
                {/* Loop Group Header + Visual Status Micro-Bar */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-zinc-900 dark:text-white">
                        <GitBranch className="w-3.5 h-3.5 text-[#FF2469]" />
                        {group.root?.title || 'Loop'}
                      </span>
                      {col && (
                        <>
                          <span className="text-zinc-300 dark:text-white/20">·</span>
                          <span className="text-zinc-500 dark:text-zinc-400">{col.title}</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <div
                      className="w-28 h-1.5 rounded-full bg-zinc-200 dark:bg-white/10 overflow-hidden flex"
                      title={STATUS_BAR_SEGMENTS.map(
                        (seg) => `${seg.label}: ${group.statusCounts.get(seg.status) || 0}`
                      ).join(' · ')}
                    >
                      {STATUS_BAR_SEGMENTS.map((seg) => {
                        const count = group.statusCounts.get(seg.status) || 0;
                        if (count === 0) return null;
                        return (
                          <div
                            key={seg.status}
                            className={seg.colorClass}
                            style={{ width: `${(count / totalInGroup) * 100}%` }}
                          />
                        );
                      })}
                    </div>
                    <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                      {totalInGroup} {totalInGroup === 1 ? 'card' : 'cards'}
                    </span>
                  </div>
                </div>

                {/* Cards inside this Loop */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {group.items.map((node) => renderCard(node, true))}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Card Detail Info Popup Modal */}
      <AnimatePresence>
        {popupNode && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setPopupNodeId(null)}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="card-detail-modal-title"
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl max-h-[88vh] flex flex-col bg-white dark:bg-[#0B0B0E] border border-zinc-200 dark:border-white/12 rounded-2xl overflow-hidden shadow-2xl"
            >
              {/* Modal Top Bar + Clickable Ancestor Breadcrumb */}
              <div className="px-5 py-3.5 border-b border-zinc-200 dark:border-white/10 flex items-center justify-between gap-3 shrink-0 bg-zinc-50/70 dark:bg-[#060608]">
                <nav
                  aria-label="Card hierarchy"
                  className="flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400 flex-wrap min-w-0"
                >
                  {popupAncestors.map((anc) => (
                    <div key={anc.id} className="flex items-center gap-1.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => setPopupNodeId(anc.id)}
                        className="hover:text-zinc-900 dark:hover:text-white hover:underline truncate max-w-[140px] cursor-pointer"
                      >
                        {anc.title}
                      </button>
                      <ChevronRight className="w-3.5 h-3.5 shrink-0 text-zinc-400" />
                    </div>
                  ))}
                  <span className="font-medium text-zinc-900 dark:text-white truncate max-w-[200px]">
                    {popupNode.title}
                  </span>
                </nav>

                <button
                  type="button"
                  onClick={() => setPopupNodeId(null)}
                  aria-label="Close card preview"
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-500 hover:text-zinc-900 hover:bg-zinc-200/70 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/10 cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Scrollable Details Body */}
              <div className="flex-1 overflow-y-auto saasto-scrollbar p-5 space-y-5">
                <div className="h-48 sm:h-56 rounded-xl overflow-hidden border border-zinc-200 dark:border-white/10">
                  <SmartImage
                    src={popupNode.imageUrl}
                    alt={popupNode.title}
                    source={popupNode.source}
                    nodeType={popupNode.nodeType}
                    className="w-full h-full"
                  />
                </div>

                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <NodeTypeLabel nodeType={popupNode.nodeType} />
                    <span className="text-zinc-300 dark:text-zinc-700">·</span>
                    <DecisionStatusLabel status={popupNode.decisionStatus} />
                    {formatPriceDisplay(popupNode.price, popupNode.currency) && (
                      <>
                        <span className="text-zinc-300 dark:text-zinc-700">·</span>
                        <span className="font-mono font-semibold text-zinc-900 dark:text-white tabular-nums">
                          {formatPriceDisplay(popupNode.price, popupNode.currency)}
                        </span>
                      </>
                    )}
                  </div>

                  <h2
                    id="card-detail-modal-title"
                    className="text-xl font-semibold text-zinc-900 dark:text-white"
                  >
                    {popupNode.title}
                  </h2>

                  <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                    <span>{popupNode.source || 'Direct entry'}</span>
                    <span>·</span>
                    <span>
                      Shared by{' '}
                      {onOpenProfile ? (
                        <button
                          type="button"
                          onClick={() => {
                            const mem = members.find((m) => m.uid === popupNode.sharerId);
                            onOpenProfile({
                              uid: popupNode.sharerId,
                              displayName: popupNode.sharerName,
                              photoUrl: mem?.photoUrl,
                            });
                          }}
                          className="font-medium text-zinc-700 dark:text-zinc-200 hover:text-[#E11D58] dark:hover:text-[#FF4081] hover:underline cursor-pointer"
                        >
                          {popupNode.sharerName}
                        </button>
                      ) : (
                        popupNode.sharerName
                      )}
                    </span>
                    {popupNode.collectionId && collectionMap.get(popupNode.collectionId) && (
                      <>
                        <span>·</span>
                        <span>{collectionMap.get(popupNode.collectionId)?.title}</span>
                      </>
                    )}
                    {popupNode.reminderAt && (
                      <>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 font-mono">
                          <Clock className="w-3 h-3" />
                          Reminder {popupNode.reminderAt}
                        </span>
                      </>
                    )}
                  </div>

                  {popupNode.notes && (
                    <p className="text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed pt-1">
                      {popupNode.notes}
                    </p>
                  )}

                  {popupNode.decisionReason && (
                    <div className="p-3 rounded-lg bg-zinc-50 dark:bg-[#121216] border border-zinc-200 dark:border-white/10 text-xs text-zinc-600 dark:text-zinc-300">
                      <span className="font-semibold text-zinc-900 dark:text-white">
                        Decision note (
                        {onOpenProfile && popupNode.decidedBy ? (
                          <button
                            type="button"
                            onClick={() => {
                              const mem = members.find((m) => m.uid === popupNode.decidedBy);
                              onOpenProfile({
                                uid: popupNode.decidedBy,
                                displayName: popupNode.decidedByName,
                                photoUrl: mem?.photoUrl,
                              });
                            }}
                            className="hover:text-[#E11D58] hover:underline cursor-pointer"
                          >
                            {popupNode.decidedByName}
                          </button>
                        ) : (
                          popupNode.decidedByName
                        )}
                        ):
                      </span>{' '}
                      {popupNode.decisionReason}
                    </div>
                  )}
                </div>

                {/* Specs Grid */}
                {Object.keys(popupNode.specs || {}).length > 0 && (
                  <div className="space-y-2 pt-3 border-t border-zinc-200 dark:border-white/10">
                    <div className="text-xs font-semibold text-zinc-900 dark:text-white">
                      Specifications
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      {Object.entries(popupNode.specs || {}).map(([k, v]) => (
                        <div
                          key={k}
                          className="p-2.5 rounded-lg bg-zinc-50 dark:bg-[#121216] border border-zinc-200/70 dark:border-white/10"
                        >
                          <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                            {k}
                          </div>
                          <div className="text-xs font-medium text-zinc-900 dark:text-white truncate">
                            {v}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Direct Sub-branches inside popup */}
                {popupChildren.length > 0 && (
                  <div className="space-y-2 pt-3 border-t border-zinc-200 dark:border-white/10">
                    <div className="text-xs font-semibold text-zinc-900 dark:text-white">
                      Inside this branch ({popupChildren.length})
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {popupChildren.map((child) => (
                        <button
                          key={child.id}
                          type="button"
                          onClick={() => setPopupNodeId(child.id)}
                          className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-zinc-200 dark:border-white/10 hover:bg-zinc-50 dark:hover:bg-white/5 text-left transition-colors cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-zinc-900 dark:text-white truncate">
                              {child.title}
                            </div>
                            <div className="text-[11px] text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5 mt-0.5">
                              <NodeTypeLabel nodeType={child.nodeType} />
                              <span>·</span>
                              <span>{child.messageCount} msgs</span>
                            </div>
                          </div>
                          <DecisionStatusLabel status={child.decisionStatus} />
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Modal Footer */}
              <div className="px-5 py-3.5 border-t border-zinc-200 dark:border-white/10 bg-zinc-50/70 dark:bg-[#060608] flex flex-wrap items-center justify-between gap-3 shrink-0">
                <div>
                  {sanitizeExternalHref(popupNode.url) && (
                    <a
                      href={sanitizeExternalHref(popupNode.url)!}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-zinc-200 dark:border-white/15 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Visit Source</span>
                    </a>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    const targetId = popupNode.id;
                    setPopupNodeId(null);
                    onOpenNode(targetId);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#FF2469] text-white hover:bg-[#E11D58] transition-colors cursor-pointer"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Open Discussion Thread ({popupNode.messageCount})</span>
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
