import { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Folder,
  FolderOpen,
  FolderTree,
  GitBranch,
  Layers,
  MessageSquare,
  Plus,
  Search,
  X,
} from 'lucide-react';
import type {
  CollectionItem,
  LoopNode,
  MemberRole,
  NodeType,
  SpaceMember,
} from '../types/wishloop';
import type { AdvancedFilterState } from '../utils/filterEngine';
import { parseNumericPrice } from '../utils/price';
import {
  sortItemsWithState,
  toSortableTimestampMs,
  type SortFieldOption,
  type SortState,
} from '../utils/sortEngine';
import { formatPriceDisplay } from '../utils/urlSafety';
import { DecisionStatusLabel, NodeTypeLabel } from './StatusIndicator';
import { NotionFilterButton } from './ui/AdvancedFilterBar';
import { SortControlButton } from './ui/SortControlButton';

const TREE_SORT_FIELDS: readonly SortFieldOption<'title' | 'price' | 'date' | 'replies'>[] = [
  { id: 'title', label: 'Title', type: 'text' },
  { id: 'price', label: 'Price', type: 'number' },
  { id: 'date', label: 'Date', type: 'date' },
  { id: 'replies', label: 'Replies', type: 'number' },
];

interface TreeOutlineViewProps {
  nodes: LoopNode[];
  selectedNodeId: string;
  userRole: MemberRole;
  filterState?: AdvancedFilterState;
  onChangeFilterState?: (next: AdvancedFilterState) => void;
  members?: SpaceMember[];
  collections?: CollectionItem[];
  onSelectNode: (nodeId: string) => void;
  onAddChild: (nodeType: NodeType, parent: LoopNode) => void;
  onShareNewLoop?: () => void;
}

export function TreeOutlineView({
  nodes,
  selectedNodeId,
  userRole,
  filterState,
  onChangeFilterState,
  members = [],
  collections = [],
  onSelectNode,
  onAddChild,
  onShareNewLoop,
}: TreeOutlineViewProps) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [query, setQuery] = useState('');
  const [showFolders, setShowFolders] = useState(false);
  const [collapsedFolders, setCollapsedFolders] = useState<Record<string, boolean>>({});
  const [sortState, setSortState] = useState<SortState<'title' | 'price' | 'date' | 'replies'>>({
    field: 'title',
    direction: 'default',
  });
  const canEdit = userRole === 'owner' || userRole === 'editor';

  const trimmedQuery = query.trim().toLowerCase();

  const { childrenMap, roots, collapsibleIds } = useMemo(() => {
    const rawChildren = new Map<string, LoopNode[]>();
    for (const n of nodes) {
      const key = n.parentId || '__root__';
      const arr = rawChildren.get(key) || [];
      arr.push(n);
      rawChildren.set(key, arr);
    }

    const matchesOrHasMatch = (node: LoopNode): boolean => {
      if (!trimmedQuery) return true;
      const selfMatches =
        node.title.toLowerCase().includes(trimmedQuery) ||
        node.source.toLowerCase().includes(trimmedQuery) ||
        node.notes.toLowerCase().includes(trimmedQuery);
      if (selfMatches) return true;
      return (rawChildren.get(node.id) || []).some(matchesOrHasMatch);
    };

    const visibleChildren = new Map<string, LoopNode[]>();
    for (const [parentKey, list] of rawChildren.entries()) {
      visibleChildren.set(parentKey, list.filter(matchesOrHasMatch));
    }

    const colIds = nodes
      .filter((n) => (visibleChildren.get(n.id) || []).length > 0)
      .map((n) => n.id);

    const sortedRoots = sortItemsWithState(visibleChildren.get('__root__') || [], sortState, {
      title: { type: 'text', get: (n) => n.title },
      price: { type: 'number', get: (n) => parseNumericPrice(n.price) },
      date: { type: 'date', get: (n) => toSortableTimestampMs(n.updatedAt || n.createdAt) },
      replies: { type: 'number', get: (n) => n.messageCount || 0 },
    });

    return {
      childrenMap: visibleChildren,
      roots: sortedRoots,
      collapsibleIds: colIds,
    };
  }, [nodes, trimmedQuery, sortState]);

  const { rootFolders, childFoldersByParent, loopsByFolder, uncategorizedRoots } = useMemo(() => {
    const colIdSet = new Set(collections.map((c) => c.id));
    const childMap = new Map<string, CollectionItem[]>();
    const fRoots: CollectionItem[] = [];
    for (const c of collections) {
      if (c.parentId && colIdSet.has(c.parentId) && c.parentId !== c.id) {
        const list = childMap.get(c.parentId) || [];
        list.push(c);
        childMap.set(c.parentId, list);
      } else {
        fRoots.push(c);
      }
    }
    const loopMap = new Map<string, LoopNode[]>();
    const unsorted: LoopNode[] = [];
    for (const r of roots) {
      if (r.collectionId && colIdSet.has(r.collectionId)) {
        const list = loopMap.get(r.collectionId) || [];
        list.push(r);
        loopMap.set(r.collectionId, list);
      } else {
        unsorted.push(r);
      }
    }
    return {
      rootFolders: fRoots,
      childFoldersByParent: childMap,
      loopsByFolder: loopMap,
      uncategorizedRoots: unsorted,
    };
  }, [collections, roots]);

  const countFolderLoops = (folderId: string): number => {
    const direct = (loopsByFolder.get(folderId) || []).length;
    const subs = childFoldersByParent.get(folderId) || [];
    return direct + subs.reduce((acc, s) => acc + countFolderLoops(s.id), 0);
  };

  const renderFolderGroup = (folder: CollectionItem, depth: number) => {
    const total = countFolderLoops(folder.id);
    if (trimmedQuery && total === 0) return null;
    const subs = childFoldersByParent.get(folder.id) || [];
    const direct = loopsByFolder.get(folder.id) || [];
    const isCollapsed = !trimmedQuery && Boolean(collapsedFolders[folder.id]);
    return (
      <div
        key={folder.id}
        className={depth > 0 ? 'ml-4 pl-3 border-l border-zinc-200 dark:border-white/10' : ''}
      >
        <button
          type="button"
          onClick={() =>
            setCollapsedFolders((prev) => ({ ...prev, [folder.id]: !prev[folder.id] }))
          }
          className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-left hover:bg-zinc-100 dark:hover:bg-white/6 transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-2 min-w-0">
            {isCollapsed ? (
              <ChevronRight className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
            )}
            {isCollapsed ? (
              <Folder className="w-4 h-4 text-[#FF2469] shrink-0" />
            ) : (
              <FolderOpen className="w-4 h-4 text-[#FF2469] shrink-0" />
            )}
            <span className="text-xs font-semibold text-zinc-900 dark:text-white truncate">
              {folder.title}
            </span>
          </span>
          <span className="font-mono text-[11px] text-zinc-400 tabular-nums shrink-0">
            {total}
          </span>
        </button>
        {!isCollapsed && (
          <div className="mt-1 space-y-1.5 pl-2">
            {subs.map((sf) => renderFolderGroup(sf, depth + 1))}
            {direct.map((r) => renderBranch(r, 1))}
          </div>
        )}
      </div>
    );
  };

  const toggleCollapse = (id: string) => {
    setCollapsed((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const renderBranch = (node: LoopNode, level: number) => {
    const kids = childrenMap.get(node.id) || [];
    const isCollapsed = !trimmedQuery && Boolean(collapsed[node.id]);
    const isSelected = node.id === selectedNodeId;
    const priceStr = formatPriceDisplay(node.price, node.currency);

    return (
      <div
        key={node.id}
        className={
          level > 0 ? 'ml-4 sm:ml-6 pl-3 border-l border-zinc-200 dark:border-white/10' : ''
        }
      >
        <div
          className={`group flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg border transition-colors ${
            isSelected
              ? 'border-[#FF2469]/50 bg-rose-50/70 dark:bg-[#FF2469]/15'
              : 'border-transparent hover:bg-zinc-100/70 dark:hover:bg-white/5'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0 flex-1">
            {kids.length > 0 ? (
              <button
                type="button"
                onClick={() => toggleCollapse(node.id)}
                aria-label={isCollapsed ? 'Expand branch' : 'Collapse branch'}
                className="p-1 rounded text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 cursor-pointer shrink-0"
              >
                {isCollapsed ? (
                  <ChevronRight className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            ) : (
              <span className="w-5.5 shrink-0" />
            )}

            <button
              type="button"
              onClick={() => onSelectNode(node.id)}
              className="flex flex-wrap items-center gap-2 text-left min-w-0 flex-1 cursor-pointer"
            >
              <NodeTypeLabel nodeType={node.nodeType} iconOnly />
              <span className="text-sm font-medium text-zinc-900 dark:text-white truncate">
                {node.title}
              </span>
              {priceStr && (
                <span className="text-xs font-mono text-zinc-500 dark:text-zinc-400 tabular-nums">
                  {priceStr}
                </span>
              )}
            </button>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="inline-flex items-center gap-1 text-xs text-zinc-400 dark:text-zinc-500 font-mono tabular-nums">
              <MessageSquare className="w-3 h-3" />
              {node.messageCount}
            </span>
            {node.pendingRequestCount > 0 && (
              <span className="text-xs font-medium text-amber-600 dark:text-amber-400 font-mono tabular-nums">
                {node.pendingRequestCount}?
              </span>
            )}
            <DecisionStatusLabel status={node.decisionStatus} iconOnly />

            {canEdit && node.depth < 6 && (
              <div className="flex items-center gap-1 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                <button
                  type="button"
                  title="Add Alternative"
                  aria-label={`Add alternative under ${node.title}`}
                  onClick={() => onAddChild('alternative', node)}
                  className="w-7 h-7 rounded-md flex items-center justify-center border border-zinc-200 dark:border-white/15 text-sky-600 dark:text-sky-400 hover:bg-white dark:hover:bg-white/10 cursor-pointer"
                >
                  <GitBranch className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title="Add Variant"
                  aria-label={`Add variant under ${node.title}`}
                  onClick={() => onAddChild('variant', node)}
                  className="w-7 h-7 rounded-md flex items-center justify-center border border-zinc-200 dark:border-white/15 text-violet-600 dark:text-violet-400 hover:bg-white dark:hover:bg-white/10 cursor-pointer"
                >
                  <Layers className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title="Add Subtopic"
                  aria-label={`Add subtopic under ${node.title}`}
                  onClick={() => onAddChild('subtopic', node)}
                  className="w-7 h-7 rounded-md flex items-center justify-center border border-zinc-200 dark:border-white/15 text-teal-600 dark:text-teal-400 hover:bg-white dark:hover:bg-white/10 cursor-pointer"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>

        {!isCollapsed && kids.length > 0 && (
          <div className="mt-1 space-y-1">{kids.map((kid) => renderBranch(kid, level + 1))}</div>
        )}
      </div>
    );
  };

  const allCollapsed =
    collapsibleIds.length > 0 && collapsibleIds.every((id) => Boolean(collapsed[id]));

  const toggleAll = () => {
    if (allCollapsed) {
      setCollapsed({});
    } else {
      const next: Record<string, boolean> = {};
      for (const id of collapsibleIds) next[id] = true;
      setCollapsed(next);
    }
  };

  return (
    <div className="bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl flex flex-col lg:h-[calc(100vh-5.5rem)] overflow-hidden">
      <div className="px-4 py-3 border-b border-zinc-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-2.5 text-xs text-zinc-500 dark:text-zinc-400 shrink-0 bg-white dark:bg-[#080808]">
        <div className="flex items-center gap-2.5 min-w-0">
          <GitBranch className="w-4 h-4 text-[#FF2469] shrink-0" />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-semibold text-zinc-900 dark:text-white truncate">
                Conversation Branches
              </h1>
              <span className="font-mono text-[11px] tabular-nums text-zinc-400">
                {nodes.length}
              </span>
            </div>
            <p className="text-[11px] text-zinc-400 truncate">
              Select any branch to open its discussion thread
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <div className="relative w-44 sm:w-56">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search branches..."
              aria-label="Search conversation branches"
              className="w-full h-8 pl-8 pr-7 text-xs rounded-lg border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-[#0E0E12] text-zinc-900 dark:text-white placeholder:text-zinc-400 focus:outline-none focus:border-[#FF2469]"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          <SortControlButton
            fields={TREE_SORT_FIELDS}
            state={sortState}
            onChange={setSortState}
            align="right"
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

          {collections.length > 0 && (
            <button
              type="button"
              onClick={() => setShowFolders((v) => !v)}
              aria-label={showFolders ? 'Hide folder tree' : 'Show folders in tree'}
              aria-pressed={showFolders}
              title={showFolders ? 'Hide folders' : 'Show folders in tree'}
              className={`w-8 h-8 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
                showFolders
                  ? 'border-[#FF2469]/50 text-[#E11D58] dark:text-[#FF4081] bg-rose-50/70 dark:bg-[#FF2469]/15'
                  : 'border-zinc-200 dark:border-white/12 text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/10'
              }`}
            >
              <FolderTree className="w-3.5 h-3.5" />
            </button>
          )}

          {collapsibleIds.length > 0 && (
            <button
              type="button"
              onClick={toggleAll}
              title={allCollapsed ? 'Expand all' : 'Collapse all'}
              aria-label={allCollapsed ? 'Expand all branches' : 'Collapse all branches'}
              className="w-8 h-8 rounded-lg border border-zinc-200 dark:border-white/12 flex items-center justify-center text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              {allCollapsed ? (
                <ChevronsUpDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronsDownUp className="w-3.5 h-3.5" />
              )}
            </button>
          )}

          {canEdit && onShareNewLoop && (
            <button
              type="button"
              onClick={onShareNewLoop}
              className="h-8 px-3 rounded-lg bg-[#FF2469] text-white hover:bg-[#E11D58] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Loop</span>
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto saasto-scrollbar p-4">
        {roots.length === 0 ? (
          <div className="py-12 text-center space-y-3">
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {trimmedQuery ? 'No matching branches.' : 'No conversation branches yet.'}
            </p>
            {canEdit && onShareNewLoop && !trimmedQuery && (
              <button
                type="button"
                onClick={onShareNewLoop}
                className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-lg bg-[#FF2469] text-white hover:bg-[#E11D58] text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Start a Loop</span>
              </button>
            )}
          </div>
        ) : showFolders && collections.length > 0 ? (
          <div className="space-y-2">
            {rootFolders.map((folder) => renderFolderGroup(folder, 0))}
            {uncategorizedRoots.length > 0 && (
              <div className="pt-2 border-t border-zinc-100 dark:border-white/10 space-y-1.5">
                <div className="px-2.5 py-1 text-[11px] font-medium text-zinc-400">
                  Unsorted
                </div>
                {uncategorizedRoots.map((r) => renderBranch(r, 0))}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-1.5">{roots.map((r) => renderBranch(r, 0))}</div>
        )}
      </div>
    </div>
  );
}
