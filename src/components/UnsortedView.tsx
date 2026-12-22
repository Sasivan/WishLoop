import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Filter,
  FolderInput,
  Inbox,
  LayoutGrid,
  List,
  Pencil,
  Plus,
} from 'lucide-react';
import type { CollectionItem, DecisionStatus, LoopNode } from '../types/wishloop';
import {
  sortItemsWithState,
  type SortFieldOption,
  type SortState,
} from '../utils/sortEngine';
import { formatPriceDisplay } from '../utils/urlSafety';
import { SmartImage } from './SmartImage';
import { DecisionStatusLabel, NodeTypeLabel } from './StatusIndicator';
import { FolderTreePickerDialog } from './ui/FolderTreePicker';
import { SortControlButton } from './ui/SortControlButton';
import { ViewSelectorDropdown } from './ui/ViewSelectorDropdown';
import {
  IconButton,
  PageHeaderBar,
  SearchInput,
} from './ui/WorkspacePrimitives';

const UNSORTED_VIEW_STORAGE_KEY = 'wishloop_unsorted_view_format';

const UNSORTED_SORT_FIELDS: readonly SortFieldOption<'title' | 'price' | 'date'>[] = [
  { id: 'title', label: 'Title', type: 'text' },
  { id: 'price', label: 'Price', type: 'number' },
  { id: 'date', label: 'Date', type: 'date' },
];

interface UnsortedViewProps {
  nodes: LoopNode[];
  collections: CollectionItem[];
  canEdit: boolean;
  onOpenNode: (nodeId: string) => void;
  onEditNode?: (node: LoopNode) => void;
  onAddUnsortedItem: () => void;
  onMoveToFolder: (node: LoopNode, collectionId: string) => Promise<void> | void;
}

export function UnsortedView({
  nodes,
  collections,
  canEdit,
  onOpenNode,
  onEditNode,
  onAddUnsortedItem,
  onMoveToFolder,
}: UnsortedViewProps) {
  const [query, setQuery] = useState('');
  const [format, setFormat] = useState<'grid' | 'list'>(() => {
    try {
      const saved = window.localStorage.getItem(UNSORTED_VIEW_STORAGE_KEY);
      return saved === 'list' ? 'list' : 'grid';
    } catch {
      return 'grid';
    }
  });
  const [movingNode, setMovingNode] = useState<LoopNode | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | DecisionStatus>('all');
  const filterRef = useRef<HTMLDivElement | null>(null);
  const [sortState, setSortState] = useState<SortState<'title' | 'price' | 'date'>>({
    field: 'title',
    direction: 'default',
  });

  useEffect(() => {
    if (!filterOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (filterRef.current && !filterRef.current.contains(e.target as Node)) {
        setFilterOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFilterOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [filterOpen]);

  useEffect(() => {
    try {
      window.localStorage.setItem(UNSORTED_VIEW_STORAGE_KEY, format);
    } catch {
      // Ignore storage failures
    }
  }, [format]);

  const folders = useMemo(
    () => collections.filter((c) => c.kind !== 'page'),
    [collections]
  );

  const visibleNodes = useMemo(() => {
    const colIds = new Set(collections.map((c) => c.id));
    const unsorted = nodes.filter(
      (n) => !n.collectionId || !colIds.has(n.collectionId)
    );
    const q = query.trim().toLowerCase();
    const filtered = unsorted.filter((n) => {
      if (statusFilter !== 'all' && n.decisionStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        n.title.toLowerCase().includes(q) ||
        n.source.toLowerCase().includes(q) ||
        n.notes.toLowerCase().includes(q)
      );
    });
    return sortItemsWithState(filtered, sortState, {
      title: { type: 'text', get: (n) => n.title },
      price: { type: 'number', get: (n) => n.price },
      date: { type: 'date', get: (n) => n.updatedAt || n.createdAt },
    });
  }, [nodes, collections, query, statusFilter, sortState]);

  return (
    <div className="space-y-4">
      <PageHeaderBar
        title="Unsorted"
        subtitle={`${visibleNodes.length} ${visibleNodes.length === 1 ? 'item' : 'items'} not in a folder`}
        right={
          <>
            <SearchInput
              value={query}
              onChange={setQuery}
              placeholder="Search unsorted..."
              className="w-40 sm:w-52"
            />
            <SortControlButton
              state={sortState}
              fields={UNSORTED_SORT_FIELDS}
              onChange={setSortState}
            />
            <div ref={filterRef} className="relative">
              <button
                type="button"
                onClick={() => setFilterOpen((v) => !v)}
                title="Filter unsorted items"
                aria-label="Filter unsorted items"
                aria-expanded={filterOpen}
                className={`relative w-8 h-8 rounded-lg border flex items-center justify-center cursor-pointer transition-colors ${
                  filterOpen || statusFilter !== 'all'
                    ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-900'
                    : 'border-zinc-200 dark:border-white/12 bg-white dark:bg-[#0B0B0E] text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-white/8'
                }`}
              >
                <Filter className="w-3.5 h-3.5" />
                {statusFilter !== 'all' && (
                  <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-[#FF2469]" />
                )}
              </button>
              {filterOpen && (
                <div className="absolute right-0 top-full mt-1.5 w-40 rounded-xl border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0D0D12] shadow-2xl p-1.5 z-40 space-y-0.5">
                  {(
                    [
                      ['all', 'All statuses'],
                      ['exploring', 'Exploring'],
                      ['shortlisted', 'Shortlisted'],
                      ['selected', 'Selected'],
                      ['finalized', 'Finalized'],
                      ['postponed', 'Postponed'],
                      ['rejected', 'Rejected'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => {
                        setStatusFilter(val);
                        setFilterOpen(false);
                      }}
                      className={`w-full px-2.5 h-7 rounded-lg text-left text-xs font-medium cursor-pointer transition-colors ${
                        statusFilter === val
                          ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900'
                          : 'text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/8'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <ViewSelectorDropdown
              value={format}
              onChange={setFormat}
              ariaLabel="Unsorted view layout"
              size="md"
              options={[
                { id: 'grid', label: 'Grid', icon: LayoutGrid },
                { id: 'list', label: 'List', icon: List },
              ]}
            />
            {canEdit && (
              <IconButton
                label="Add unsorted link"
                title="Add link"
                size="md"
                tone="primary"
                onClick={onAddUnsortedItem}
              >
                <Plus className="w-4 h-4" />
              </IconButton>
            )}
          </>
        }
      />

      {visibleNodes.length === 0 ? (
        <div className="bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl p-12 text-center space-y-3">
          <div className="w-10 h-10 rounded-xl bg-zinc-100 dark:bg-white/8 text-zinc-400 flex items-center justify-center mx-auto">
            <Inbox className="w-5 h-5" />
          </div>
          <p className="text-sm font-medium text-zinc-900 dark:text-white">
            {query.trim() ? 'No matching unsorted items' : 'Everything is organized'}
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-sm mx-auto">
            {query.trim()
              ? 'Try clearing your search filter.'
              : 'Links saved without a folder will appear here so you can file them later.'}
          </p>
          {canEdit && !query.trim() && (
            <button
              type="button"
              onClick={onAddUnsortedItem}
              className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-lg bg-[#FF2469] text-white text-xs font-semibold hover:bg-[#E11D58] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add link</span>
            </button>
          )}
        </div>
      ) : format === 'grid' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {visibleNodes.map((node) => {
            const priceText = formatPriceDisplay(node.price, node.currency);
            return (
              <div
                key={node.id}
                className="group bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl overflow-hidden flex flex-col hover:border-zinc-300 dark:hover:border-white/20 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => onOpenNode(node.id)}
                  className="text-left flex-1 flex flex-col cursor-pointer"
                >
                  <div className="aspect-[16/9] w-full bg-zinc-100 dark:bg-[#111115] overflow-hidden relative">
                    <SmartImage
                      src={node.imageUrl}
                      alt={node.title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="p-3.5 space-y-2 flex-1">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <NodeTypeLabel nodeType={node.nodeType} />
                      <DecisionStatusLabel status={node.decisionStatus} />
                    </div>
                    <h3 className="text-xs font-semibold text-zinc-900 dark:text-white line-clamp-2 leading-snug">
                      {node.title}
                    </h3>
                    <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                      <span className="truncate">{node.source || 'Saved link'}</span>
                      {priceText && (
                        <span className="font-mono font-medium text-zinc-900 dark:text-zinc-200 shrink-0">
                          {priceText}
                        </span>
                      )}
                    </div>
                  </div>
                </button>

                <div className="px-3.5 py-2.5 border-t border-zinc-100 dark:border-white/8 flex items-center justify-between gap-2 bg-zinc-50/50 dark:bg-[#050507]">
                  {canEdit && folders.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => setMovingNode(node)}
                      aria-label={`Move ${node.title} to folder`}
                      className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md border border-zinc-200 dark:border-white/12 bg-white dark:bg-[#0E0E12] text-[11px] font-medium text-zinc-700 dark:text-zinc-200 hover:border-[#FF2469]/50 hover:text-zinc-900 dark:hover:text-white transition-colors cursor-pointer"
                    >
                      <FolderInput className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                      <span>Move to…</span>
                    </button>
                  ) : (
                    <span className="text-[11px] text-zinc-400">Unfiled</span>
                  )}

                  <div className="flex items-center gap-1 shrink-0">
                    {canEdit && onEditNode && (
                      <IconButton
                        label="Edit item"
                        title="Edit"
                        size="xs"
                        tone="ghost"
                        onClick={() => onEditNode(node)}
                      >
                        <Pencil className="w-3 h-3" />
                      </IconButton>
                    )}
                    <IconButton
                      label="Open item"
                      title="Open"
                      size="xs"
                      tone="ghost"
                      onClick={() => onOpenNode(node.id)}
                    >
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </IconButton>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl divide-y divide-zinc-100 dark:divide-white/8 overflow-hidden">
          {visibleNodes.map((node) => {
            const priceText = formatPriceDisplay(node.price, node.currency);
            return (
              <div
                key={node.id}
                className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-zinc-50/80 dark:hover:bg-white/[0.03]"
              >
                <button
                  type="button"
                  onClick={() => onOpenNode(node.id)}
                  className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                >
                  <div className="w-10 h-10 rounded-lg bg-zinc-100 dark:bg-[#111115] overflow-hidden shrink-0">
                    <SmartImage
                      src={node.imageUrl}
                      alt={node.title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-zinc-900 dark:text-white truncate">
                      {node.title}
                    </div>
                    <div className="flex items-center gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                      <span className="truncate">{node.source || 'Saved link'}</span>
                      {priceText && (
                        <span className="font-mono text-zinc-700 dark:text-zinc-300">
                          {priceText}
                        </span>
                      )}
                    </div>
                  </div>
                </button>

                <div className="flex items-center gap-2 shrink-0">
                  <div className="hidden sm:block">
                    <DecisionStatusLabel status={node.decisionStatus} />
                  </div>
                  {canEdit && folders.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setMovingNode(node)}
                      aria-label={`Move ${node.title} to folder`}
                      className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md border border-zinc-200 dark:border-white/12 bg-white dark:bg-[#0E0E12] text-[11px] font-medium text-zinc-700 dark:text-zinc-200 hover:border-[#FF2469]/50 cursor-pointer"
                    >
                      <FolderInput className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                      <span>Move…</span>
                    </button>
                  )}
                  {canEdit && onEditNode && (
                    <IconButton
                      label="Edit item"
                      title="Edit"
                      size="xs"
                      tone="ghost"
                      onClick={() => onEditNode(node)}
                    >
                      <Pencil className="w-3 h-3" />
                    </IconButton>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <FolderTreePickerDialog
        open={Boolean(movingNode)}
        title="Move to folder"
        description={movingNode ? `Choose a folder for "${movingNode.title}"` : undefined}
        confirmLabel="Move here"
        collections={collections}
        allowRoot={false}
        onClose={() => setMovingNode(null)}
        onConfirm={async (destinationFolderId) => {
          if (!movingNode || !destinationFolderId) return;
          await onMoveToFolder(movingNode, destinationFolderId);
        }}
      />
    </div>
  );
}
