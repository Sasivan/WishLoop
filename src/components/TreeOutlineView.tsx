import { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  GitBranch,
  Layers,
  MessageSquare,
} from 'lucide-react';
import type {
  CollectionItem,
  LoopNode,
  MemberRole,
  NodeType,
  SpaceMember,
} from '../types/wishloop';
import type { AdvancedFilterState } from '../utils/filterEngine';
import { formatPriceDisplay } from '../utils/urlSafety';
import { DecisionStatusLabel, NodeTypeLabel } from './StatusIndicator';
import { NotionFilterButton } from './ui/AdvancedFilterBar';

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
}: TreeOutlineViewProps) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const canEdit = userRole === 'owner' || userRole === 'editor';

  const childrenMap = new Map<string, LoopNode[]>();
  for (const n of nodes) {
    const key = n.parentId || '__root__';
    const arr = childrenMap.get(key) || [];
    arr.push(n);
    childrenMap.set(key, arr);
  }

  const roots = childrenMap.get('__root__') || [];

  const toggleCollapse = (id: string) => {
    setCollapsed((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const renderBranch = (node: LoopNode, level: number) => {
    const kids = childrenMap.get(node.id) || [];
    const isCollapsed = Boolean(collapsed[node.id]);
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

  const collapsibleIds = nodes
    .filter((n) => (childrenMap.get(n.id) || []).length > 0)
    .map((n) => n.id);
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
    <div className="bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl p-4 space-y-2">
      <div className="flex items-center justify-between px-3 pb-2 border-b border-zinc-100 dark:border-white/10 text-xs text-zinc-500 dark:text-zinc-400">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-zinc-800 dark:text-zinc-200">Decision Tree</span>
          <span className="font-mono tabular-nums">{nodes.length}</span>
        </div>
        <div className="flex items-center gap-1.5">
          {filterState && onChangeFilterState && (
            <NotionFilterButton
              value={filterState}
              onChange={onChangeFilterState}
              members={members}
              collections={collections}
              align="right"
            />
          )}
          {collapsibleIds.length > 0 && (
            <button
              type="button"
              onClick={toggleAll}
              title={allCollapsed ? 'Expand all' : 'Collapse all'}
              aria-label={allCollapsed ? 'Expand all branches' : 'Collapse all branches'}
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
      {roots.length === 0 ? (
        <div className="py-10 text-center text-xs text-zinc-500 dark:text-zinc-400">
          No matching branches.
        </div>
      ) : (
        <div className="space-y-2 pt-1">{roots.map((r) => renderBranch(r, 0))}</div>
      )}
    </div>
  );
}
