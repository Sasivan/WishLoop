import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  FolderInput,
  Inbox,
  LayoutGrid,
  List,
  Pencil,
  Plus,
} from 'lucide-react';
import type { CollectionItem, LoopNode } from '../types/wishloop';
import { formatPriceDisplay } from '../utils/urlSafety';
import { SmartImage } from './SmartImage';
import { DecisionStatusLabel, NodeTypeLabel } from './StatusIndicator';
import {
  IconButton,
  PageHeaderBar,
  SearchInput,
  SegmentedControl,
} from './ui/WorkspacePrimitives';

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
  const [format, setFormat] = useState<'grid' | 'list'>('grid');
  const [movingId, setMovingId] = useState('');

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
    if (!q) return unsorted;
    return unsorted.filter(
      (n) =>
        n.title.toLowerCase().includes(q) ||
        n.source.toLowerCase().includes(q) ||
        n.notes.toLowerCase().includes(q)
    );
  }, [nodes, collections, query]);

  const handleMove = async (node: LoopNode, nextCollectionId: string) => {
    if (!nextCollectionId) return;
    setMovingId(node.id);
    try {
      await onMoveToFolder(node, nextCollectionId);
    } finally {
      setMovingId('');
    }
  };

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
            <SegmentedControl
              value={format}
              onChange={setFormat}
              ariaLabel="View layout"
              options={[
                { id: 'grid', title: 'Grid view', icon: LayoutGrid },
                { id: 'list', title: 'List view', icon: List },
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
                    <div className="flex items-center gap-1.5 min-w-0 flex-1">
                      <FolderInput className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                      <select
                        aria-label={`Move ${node.title} to folder`}
                        value=""
                        disabled={movingId === node.id}
                        onChange={(e) => void handleMove(node, e.target.value)}
                        className="min-w-0 flex-1 h-7 px-2 rounded-md border border-zinc-200 dark:border-white/12 bg-white dark:bg-[#0E0E12] text-[11px] text-zinc-700 dark:text-zinc-300 focus:outline-none focus:border-[#FF2469] cursor-pointer disabled:opacity-50"
                      >
                        <option value="">Move to folder…</option>
                        {folders.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.title}
                          </option>
                        ))}
                      </select>
                    </div>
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
                    <select
                      aria-label={`Move ${node.title} to folder`}
                      value=""
                      disabled={movingId === node.id}
                      onChange={(e) => void handleMove(node, e.target.value)}
                      className="w-32 h-7 px-2 rounded-md border border-zinc-200 dark:border-white/12 bg-white dark:bg-[#0E0E12] text-[11px] text-zinc-700 dark:text-zinc-300 focus:outline-none focus:border-[#FF2469] cursor-pointer disabled:opacity-50"
                    >
                      <option value="">Move…</option>
                      {folders.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.title}
                        </option>
                      ))}
                    </select>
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
    </div>
  );
}
