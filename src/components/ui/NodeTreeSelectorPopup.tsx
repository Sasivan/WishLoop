import { useEffect, useMemo, useState } from 'react';
import {
  BookmarkCheck,
  Check,
  ChevronDown,
  ChevronRight,
  Folder,
  FolderOpen,
  GitBranch,
  IndianRupee,
  ListTree,
  Search,
  X,
} from 'lucide-react';
import type { CollectionItem, LoopNode } from '../../types/wishloop';
import { parseNumericPrice } from '../../utils/price';
import { formatPriceDisplay } from '../../utils/urlSafety';
import { DecisionStatusLabel, NodeTypeLabel } from '../StatusIndicator';

interface NodeTreeSelectorPopupProps {
  open: boolean;
  onClose: () => void;
  nodes: LoopNode[];
  collections: CollectionItem[];
  selectedIds: string[];
  onChangeSelectedIds: (next: string[]) => void;
  onResetToLoop?: () => void;
  spaceName?: string;
}

interface TreeNodeEntry {
  node: LoopNode;
  children: TreeNodeEntry[];
}

export function NodeTreeSelectorPopup({
  open,
  onClose,
  nodes,
  collections,
  selectedIds,
  onChangeSelectedIds,
  onResetToLoop,
  spaceName = 'Space',
}: NodeTreeSelectorPopupProps) {
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const comparableSet = useMemo(() => {
    const s = new Set<string>();
    for (const n of nodes) {
      if (n.nodeType === 'loop' || n.nodeType === 'alternative' || n.nodeType === 'variant') {
        s.add(n.id);
      }
    }
    return s;
  }, [nodes]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const q = query.trim().toLowerCase();

  // Build hierarchical forest grouped by Folder (preserving folder parent->child nesting) -> Root Loop -> Child Alternatives/Variants
  const { matchingIds, rootsByFolder, uncategorizedRoots, folderChildrenMap, folderRoots } = useMemo(() => {
    const nodeById = new Map<string, LoopNode>(nodes.map((n) => [n.id, n]));
    const childNodesMap = new Map<string, LoopNode[]>();
    const topNodes: LoopNode[] = [];

    for (const n of nodes) {
      if (!comparableSet.has(n.id)) continue;
      if (n.parentId && nodeById.has(n.parentId) && comparableSet.has(n.parentId)) {
        const arr = childNodesMap.get(n.parentId) || [];
        arr.push(n);
        childNodesMap.set(n.parentId, arr);
      } else {
        topNodes.push(n);
      }
    }

    const matchesQuery = (n: LoopNode) => {
      if (!q) return true;
      return (
        n.title.toLowerCase().includes(q) ||
        (n.source || '').toLowerCase().includes(q) ||
        (n.notes || '').toLowerCase().includes(q)
      );
    };

    const matchIds = new Set<string>();
    const buildSubtree = (n: LoopNode): TreeNodeEntry | null => {
      const rawChildren = childNodesMap.get(n.id) || [];
      const builtChildren = rawChildren
        .map(buildSubtree)
        .filter((c): c is TreeNodeEntry => c !== null);
      const selfMatches = matchesQuery(n);
      if (selfMatches) matchIds.add(n.id);
      if (q && !selfMatches && builtChildren.length === 0) return null;
      return { node: n, children: builtChildren };
    };

    const folderMap = new Map(collections.map((c) => [c.id, c]));
    const byFolder = new Map<string, TreeNodeEntry[]>();
    const uncat: TreeNodeEntry[] = [];

    for (const root of topNodes) {
      const entry = buildSubtree(root);
      if (!entry) continue;
      const cid = root.collectionId && folderMap.has(root.collectionId) ? root.collectionId : '';
      if (cid) {
        const arr = byFolder.get(cid) || [];
        arr.push(entry);
        byFolder.set(cid, arr);
      } else {
        uncat.push(entry);
      }
    }

    // Only keep folders that have matching nodes or descendant folders with matching nodes
    const fKids = new Map<string, CollectionItem[]>();
    const fRootsRaw: CollectionItem[] = [];
    for (const col of collections) {
      if (col.parentId && folderMap.has(col.parentId) && col.parentId !== col.id) {
        const arr = fKids.get(col.parentId) || [];
        arr.push(col);
        fKids.set(col.parentId, arr);
      } else {
        fRootsRaw.push(col);
      }
    }

    const folderHasContent = (folderId: string): boolean => {
      if ((byFolder.get(folderId) || []).length > 0) return true;
      for (const kid of fKids.get(folderId) || []) {
        if (folderHasContent(kid.id)) return true;
      }
      return false;
    };

    const visibleFRoots = fRootsRaw.filter((c) => folderHasContent(c.id));

    return {
      matchingIds: matchIds,
      rootsByFolder: byFolder,
      uncategorizedRoots: uncat,
      folderChildrenMap: fKids,
      folderRoots: visibleFRoots,
    };
  }, [nodes, collections, comparableSet, q]);

  const collectDescendantIds = (entry: TreeNodeEntry): string[] => {
    const out = [entry.node.id];
    for (const child of entry.children) {
      out.push(...collectDescendantIds(child));
    }
    return out;
  };

  const collectFolderNodeIds = (folderId: string): string[] => {
    const out: string[] = [];
    for (const entry of rootsByFolder.get(folderId) || []) {
      out.push(...collectDescendantIds(entry));
    }
    for (const kid of folderChildrenMap.get(folderId) || []) {
      out.push(...collectFolderNodeIds(kid.id));
    }
    return out;
  };

  if (!open) return null;

  const comparableNodes = nodes.filter((n) => comparableSet.has(n.id));

  const toggleSingle = (id: string) => {
    onChangeSelectedIds(
      selectedSet.has(id) ? selectedIds.filter((x) => x !== id) : [...selectedIds, id]
    );
  };

  const toggleGroup = (ids: string[]) => {
    if (ids.length === 0) return;
    const allSelected = ids.every((id) => selectedSet.has(id));
    if (allSelected) {
      const drop = new Set(ids);
      onChangeSelectedIds(selectedIds.filter((id) => !drop.has(id)));
    } else {
      const merged = new Set(selectedIds);
      for (const id of ids) merged.add(id);
      onChangeSelectedIds(Array.from(merged));
    }
  };

  const isExpanded = (key: string, defaultOpen = true) =>
    q ? true : expanded[key] !== undefined ? expanded[key] : defaultOpen;

  const toggleExpand = (key: string) => {
    setExpanded((prev) => ({
      ...prev,
      [key]: prev[key] === undefined ? false : !prev[key],
    }));
  };

  const renderTreeEntry = (entry: TreeNodeEntry, depth: number) => {
    const { node, children } = entry;
    const key = `node:${node.id}`;
    const hasKids = children.length > 0;
    const openBranch = isExpanded(key, true);
    const checked = selectedSet.has(node.id);
    const branchIds = collectDescendantIds(entry);
    const allBranchSelected = branchIds.every((id) => selectedSet.has(id));
    const priceStr = formatPriceDisplay(node.price, node.currency);
    const highlightMatch = Boolean(q && matchingIds.has(node.id));

    return (
      <div key={node.id} className="select-none">
        <div
          style={{ paddingLeft: `${depth * 16 + 6}px` }}
          className={`flex items-center justify-between gap-2 pr-2 py-1.5 rounded-lg transition-colors ${
            checked
              ? 'bg-rose-50/85 dark:bg-[#FF2469]/12'
              : highlightMatch
              ? 'bg-zinc-100/70 dark:bg-white/[0.04]'
              : 'hover:bg-zinc-50 dark:hover:bg-white/[0.04]'
          }`}
        >
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            {hasKids ? (
              <button
                type="button"
                onClick={() => toggleExpand(key)}
                aria-label={openBranch ? `Collapse ${node.title}` : `Expand ${node.title}`}
                className="w-5 h-5 rounded flex items-center justify-center text-zinc-400 hover:text-zinc-900 dark:hover:text-white cursor-pointer shrink-0"
              >
                {openBranch ? (
                  <ChevronDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5" />
                )}
              </button>
            ) : (
              <span className="w-5 shrink-0" />
            )}

            <button
              type="button"
              onClick={() => toggleSingle(node.id)}
              className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer"
            >
              <span
                className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                  checked
                    ? 'bg-[#FF2469] border-[#FF2469] text-white'
                    : 'border-zinc-300 dark:border-white/25 bg-white dark:bg-[#0D0D11]'
                }`}
              >
                {checked && <Check className="w-2.5 h-2.5" />}
              </span>
              <NodeTypeLabel nodeType={node.nodeType} iconOnly />
              <span
                className={`text-xs truncate ${
                  checked
                    ? 'font-semibold text-zinc-900 dark:text-white'
                    : 'font-medium text-zinc-700 dark:text-zinc-200'
                }`}
              >
                {node.title}
              </span>
              {node.source && (
                <span className="hidden sm:inline text-[11px] text-zinc-400 truncate max-w-[100px]">
                  · {node.source}
                </span>
              )}
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {priceStr && (
              <span className="font-mono text-[11px] font-medium text-zinc-700 dark:text-zinc-300 tabular-nums">
                {priceStr}
              </span>
            )}
            <DecisionStatusLabel status={node.decisionStatus} iconOnly />
            {hasKids && (
              <button
                type="button"
                onClick={() => toggleGroup(branchIds)}
                title={allBranchSelected ? 'Deselect entire branch' : 'Select entire branch'}
                className={`px-1.5 h-5 rounded text-[10px] font-medium border transition-colors cursor-pointer ${
                  allBranchSelected
                    ? 'border-[#FF2469]/40 bg-[#FF2469]/10 text-[#E11D58] dark:text-[#FF5C8D]'
                    : 'border-zinc-200 dark:border-white/12 text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                }`}
              >
                {allBranchSelected ? 'Branch ✓' : `+${branchIds.length}`}
              </button>
            )}
          </div>
        </div>

        {hasKids && openBranch && (
          <div className="space-y-0.5 mt-0.5">
            {children.map((child) => renderTreeEntry(child, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  const renderFolderSection = (folder: CollectionItem, depth: number) => {
    const fKey = `folder:${folder.id}`;
    const openFolder = isExpanded(fKey, true);
    const directEntries = rootsByFolder.get(folder.id) || [];
    const childFolders = (folderChildrenMap.get(folder.id) || []).filter(
      (k) => collectFolderNodeIds(k.id).length > 0
    );
    const folderIds = collectFolderNodeIds(folder.id);
    const allFolderSelected =
      folderIds.length > 0 && folderIds.every((id) => selectedSet.has(id));

    return (
      <div key={folder.id} className="space-y-0.5">
        <div
          style={{ paddingLeft: `${depth * 14 + 4}px` }}
          className="flex items-center justify-between gap-2 pr-2 py-1.5 rounded-lg bg-zinc-100/70 dark:bg-white/[0.04]"
        >
          <button
            type="button"
            onClick={() => toggleExpand(fKey)}
            className="flex items-center gap-1.5 min-w-0 flex-1 text-left cursor-pointer"
          >
            {openFolder ? (
              <ChevronDown className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
            )}
            {openFolder ? (
              <FolderOpen className="w-3.5 h-3.5 text-[#FF2469] shrink-0" />
            ) : (
              <Folder className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
            )}
            <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-100 truncate">
              {folder.title}
            </span>
            <span className="font-mono text-[10px] text-zinc-400 tabular-nums shrink-0">
              ({folderIds.length})
            </span>
          </button>

          <button
            type="button"
            onClick={() => toggleGroup(folderIds)}
            className={`px-2 h-5 rounded text-[10px] font-medium border transition-colors cursor-pointer shrink-0 ${
              allFolderSelected
                ? 'border-[#FF2469]/40 bg-[#FF2469]/10 text-[#E11D58] dark:text-[#FF5C8D]'
                : 'border-zinc-200 dark:border-white/12 text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
            }`}
          >
            {allFolderSelected ? 'Clear folder' : 'Select folder'}
          </button>
        </div>

        {openFolder && (
          <div className="space-y-0.5 pt-0.5">
            {directEntries.map((entry) => renderTreeEntry(entry, depth + 1))}
            {childFolders.map((sub) => renderFolderSection(sub, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center p-3 sm:p-5 bg-black/60 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Select options to compare"
    >
      <div className="w-full max-w-2xl rounded-2xl border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#09090D] shadow-2xl overflow-hidden flex flex-col max-h-[86vh]">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-zinc-200 dark:border-white/10 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-lg bg-rose-50 dark:bg-[#FF2469]/15 text-[#FF2469] flex items-center justify-center shrink-0">
              <ListTree className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-white truncate">
                Choose Items to Compare
              </h2>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                Browse {spaceName} folders, loops &amp; options ·{' '}
                <span className="font-mono tabular-nums">
                  {selectedIds.length}/{comparableNodes.length} selected
                </span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close selector"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search & Quick Presets Bar */}
        <div className="px-4 py-2.5 border-b border-zinc-100 dark:border-white/8 bg-zinc-50/70 dark:bg-[#0D0D12] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search folders, loops, or options..."
              autoFocus
              className="w-full h-8 pl-8 pr-7 text-xs rounded-lg border border-zinc-200 dark:border-white/12 bg-white dark:bg-[#08080A] text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#FF2469]/25 focus:border-[#FF2469]"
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

          <div className="flex items-center gap-1.5 flex-wrap">
            {onResetToLoop && (
              <button
                type="button"
                onClick={onResetToLoop}
                className="h-7 px-2.5 rounded-lg border border-zinc-200 dark:border-white/12 bg-white dark:bg-[#08080A] text-[11px] font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 inline-flex items-center gap-1 cursor-pointer"
              >
                <GitBranch className="w-3 h-3 text-[#FF2469]" />
                <span>Active Loop</span>
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                onChangeSelectedIds(
                  comparableNodes
                    .filter(
                      (n) =>
                        n.decisionStatus === 'shortlisted' ||
                        n.decisionStatus === 'selected'
                    )
                    .map((n) => n.id)
                )
              }
              title="Select shortlisted and selected items"
              className="h-7 px-2.5 rounded-lg border border-zinc-200 dark:border-white/12 bg-white dark:bg-[#08080A] text-[11px] font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 inline-flex items-center gap-1 cursor-pointer"
            >
              <BookmarkCheck className="w-3 h-3" />
              <span>Shortlisted</span>
            </button>
            <button
              type="button"
              onClick={() =>
                onChangeSelectedIds(
                  comparableNodes
                    .filter((n) => parseNumericPrice(n.price) !== null)
                    .map((n) => n.id)
                )
              }
              title="Select all items with prices"
              className="h-7 px-2.5 rounded-lg border border-zinc-200 dark:border-white/12 bg-white dark:bg-[#08080A] text-[11px] font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 inline-flex items-center gap-1 cursor-pointer"
            >
              <IndianRupee className="w-3 h-3" />
              <span>Priced</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeSelectedIds([])}
              className="h-7 px-2 rounded-lg text-[11px] font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 cursor-pointer"
            >
              Clear
            </button>
          </div>
        </div>

        {/* Scrollable Hierarchical Tree Body */}
        <div className="flex-1 min-h-0 overflow-y-auto saasto-scrollbar p-3 space-y-2">
          {folderRoots.length === 0 && uncategorizedRoots.length === 0 ? (
            <div className="py-12 text-center text-xs text-zinc-400">
              No matching folders, loops, or options found.
            </div>
          ) : (
            <>
              {folderRoots.map((folder) => renderFolderSection(folder, 0))}

              {uncategorizedRoots.length > 0 && (
                <div className="space-y-0.5 pt-1">
                  {folderRoots.length > 0 && (
                    <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                      Uncategorized Loops
                    </div>
                  )}
                  {uncategorizedRoots.map((entry) => renderTreeEntry(entry, 0))}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-zinc-200 dark:border-white/10 bg-zinc-50/70 dark:bg-[#08080B] flex items-center justify-between gap-3 shrink-0">
          <span className="text-xs text-zinc-500 dark:text-zinc-400 font-mono tabular-nums">
            {selectedIds.length} selected for matrix &amp; chart
          </span>
          <button
            type="button"
            onClick={onClose}
            className="h-8 px-4 rounded-lg bg-[#FF2469] text-white text-xs font-semibold hover:bg-[#E11D58] cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
