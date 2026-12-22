import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import {
  ExternalLink,
  GitBranch,
  ListTree,
  MessageSquare,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import type {
  CollectionItem,
  DecisionStatus,
  LoopNode,
  MemberRole,
  SpaceMember,
} from '../types/wishloop';
import {
  EMPTY_FILTER_STATE,
  type AdvancedFilterState,
} from '../utils/filterEngine';
import { parseNumericPrice } from '../utils/price';
import {
  sortItemsWithState,
  toSortableTimestampMs,
  type SortFieldOption,
  type SortState,
} from '../utils/sortEngine';
import { formatPriceDisplay, sanitizeExternalHref } from '../utils/urlSafety';
import { SmartImage } from './SmartImage';
import { DecisionStatusLabel, NodeTypeLabel } from './StatusIndicator';
import type { ProfileTarget } from './UserProfilePanel';
import { NotionFilterButton } from './ui/AdvancedFilterBar';
import { CustomSelect } from './ui/CustomSelect';
import { NodeTreeSelectorPopup } from './ui/NodeTreeSelectorPopup';
import { SortControlButton } from './ui/SortControlButton';

const LiveComparisonPriceChart = lazy(() =>
  import('./LiveWorkspaceCharts').then((m) => ({ default: m.LiveComparisonPriceChart }))
);

interface ComparisonViewProps {
  allNodes: LoopNode[];
  loopNodes: LoopNode[];
  rootLoops: LoopNode[];
  selectedRootLoopId: string;
  userRole: MemberRole;
  theme: 'light' | 'dark';
  members?: SpaceMember[];
  collections?: CollectionItem[];
  filterState?: AdvancedFilterState;
  onChangeFilterState?: (next: AdvancedFilterState) => void;
  onSelectRootLoop: (loopId: string) => void;
  onOpenNode: (nodeId: string) => void;
  onQuickDecision: (node: LoopNode, toStatus: DecisionStatus) => Promise<void>;
  onOpenProfile?: (target: ProfileTarget) => void;
}

const COMPARE_SORT_FIELDS: SortFieldOption[] = [
  { id: 'price', label: 'Price', type: 'number' },
  { id: 'title', label: 'Name', type: 'text' },
  { id: 'replies', label: 'Replies', type: 'number' },
  { id: 'date', label: 'Updated', type: 'date' },
];

export function ComparisonView({
  allNodes,
  loopNodes,
  rootLoops,
  selectedRootLoopId,
  userRole,
  theme,
  members = [],
  collections = [],
  filterState,
  onChangeFilterState,
  onSelectRootLoop,
  onOpenNode,
  onQuickDecision,
  onOpenProfile,
}: ComparisonViewProps) {
  const canEdit = userRole === 'owner' || userRole === 'editor';
  const [compareMode, setCompareMode] = useState<'loop' | 'manual'>('loop');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [sortState, setSortState] = useState<SortState>({ field: 'price', direction: 'default' });
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [labelColWidth, setLabelColWidth] = useState(176);

  const nodeMap = useMemo(() => new Map(allNodes.map((n) => [n.id, n])), [allNodes]);

  const loopComparableItems = useMemo(
    () =>
      loopNodes.filter(
        (n) => n.nodeType === 'loop' || n.nodeType === 'alternative' || n.nodeType === 'variant'
      ),
    [loopNodes]
  );

  // Keep selectedIds synced to the selected Loop when in 'loop' mode
  useEffect(() => {
    if (compareMode === 'loop') {
      setSelectedIds(loopComparableItems.map((n) => n.id));
    }
  }, [compareMode, selectedRootLoopId, loopComparableItems]);

  const allComparablePool = useMemo(() => {
    return allNodes.filter(
      (n) => n.nodeType === 'loop' || n.nodeType === 'alternative' || n.nodeType === 'variant'
    );
  }, [allNodes]);

  const comparedItems = useMemo(() => {
    const idSet = new Set(selectedIds);
    const pool = compareMode === 'loop' ? loopComparableItems : allComparablePool;
    const q = searchQuery.trim().toLowerCase();
    const filtered = pool.filter(
      (item) =>
        idSet.has(item.id) &&
        (!q ||
          item.title.toLowerCase().includes(q) ||
          (item.source || '').toLowerCase().includes(q) ||
          (item.notes || '').toLowerCase().includes(q))
    );
    return sortItemsWithState(filtered, sortState, {
      price: { type: 'number', get: (n) => parseNumericPrice(n.price) },
      title: { type: 'text', get: (n) => n.title },
      replies: { type: 'number', get: (n) => n.messageCount || 0 },
      date: { type: 'date', get: (n) => toSortableTimestampMs(n.updatedAt || n.createdAt) },
    });
  }, [selectedIds, compareMode, loopComparableItems, allComparablePool, sortState, searchQuery]);

  const specKeys = useMemo(
    () => Array.from(new Set(comparedItems.flatMap((n) => Object.keys(n.specs || {})))),
    [comparedItems]
  );

  const handleManualSelectionChange = (nextIds: string[]) => {
    setCompareMode('manual');
    setSelectedIds(nextIds);
  };

  const removeSelectedItem = (id: string) => {
    setCompareMode('manual');
    setSelectedIds((prev) => prev.filter((item) => item !== id));
  };

  const handleResetCompare = () => {
    setCompareMode('loop');
    setPickerOpen(false);
    setSortState({ field: 'price', direction: 'default' });
    setSelectedIds(loopComparableItems.map((n) => n.id));
    if (onChangeFilterState) {
      onChangeFilterState(EMPTY_FILTER_STATE);
    }
    if (rootLoops[0] && selectedRootLoopId !== rootLoops[0].id) {
      onSelectRootLoop(rootLoops[0].id);
    }
  };

  const pricedSummary = useMemo(() => {
    const priced = comparedItems
      .map((item) => ({ id: item.id, val: parseNumericPrice(item.price) }))
      .filter((x): x is { id: string; val: number } => x.val !== null);
    if (priced.length < 2) return { lowestId: '', min: null as number | null, max: null as number | null };
    let min = priced[0].val;
    let max = priced[0].val;
    let lowestId = priced[0].id;
    for (const p of priced) {
      if (p.val < min) {
        min = p.val;
        lowestId = p.id;
      }
      if (p.val > max) max = p.val;
    }
    return { lowestId, min, max };
  }, [comparedItems]);

  if (rootLoops.length === 0 && allComparablePool.length === 0) {
    return (
      <div className="bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl p-10 text-center text-sm text-zinc-500 dark:text-zinc-400">
        No Loops or options to compare yet.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Compact Toolbar: Left Tree Selection Toggle Button + Selected Summary + Right Loop/Sort/Filter Controls */}
      <div className="bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl px-4 py-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* LEFT: Compact Tree-Selection Toggle Button & Live Summary */}
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setPickerOpen(true)}
              aria-label="Open hierarchical item selector"
              aria-expanded={pickerOpen}
              className={`inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                pickerOpen
                  ? 'border-[#FF2469] bg-rose-50/80 dark:bg-[#FF2469]/15 text-[#E11D58] dark:text-[#FF5C8D]'
                  : 'border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-[#0D0D11] text-zinc-800 dark:text-zinc-100 hover:border-[#FF2469]/50 hover:bg-rose-50/40 dark:hover:bg-white/8'
              }`}
            >
              <ListTree className="w-3.5 h-3.5 text-[#FF2469] shrink-0" />
              <span>Select items</span>
              <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                {comparedItems.length}/{allComparablePool.length}
              </span>
            </button>

            {pricedSummary.min !== null && pricedSummary.max !== null && (
              <span className="hidden md:inline-flex items-center gap-1 font-mono text-[11px] text-zinc-500 dark:text-zinc-400 pl-2 border-l border-zinc-200 dark:border-white/10 tabular-nums">
                ₹{pricedSummary.min.toLocaleString('en-IN')} – ₹
                {pricedSummary.max.toLocaleString('en-IN')}
              </span>
            )}
          </div>

          {/* RIGHT: Loop Scope Switcher, Sort, Filter, Reset */}
          <div className="flex items-center gap-1.5 shrink-0">
            {rootLoops.length > 0 && (
              <CustomSelect
                ariaLabel="Select Loop scope"
                value={selectedRootLoopId}
                align="right"
                compact
                icon={<GitBranch className="w-3.5 h-3.5" />}
                options={rootLoops.map((loop) => ({
                  value: loop.id,
                  label: loop.title,
                  description: loop.source || undefined,
                }))}
                onChange={(loopId) => {
                  setCompareMode('loop');
                  onSelectRootLoop(loopId);
                }}
              />
            )}

            <SortControlButton
              fields={COMPARE_SORT_FIELDS}
              state={sortState}
              onChange={setSortState}
              align="right"
              compact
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
                  aria-label="Search comparison items"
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
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                title="Search compared items"
                aria-label="Search compared items"
                className="w-7 h-7 rounded-lg border border-zinc-200/80 dark:border-white/12 flex items-center justify-center text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                <Search className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={handleResetCompare}
              title="Reset comparison"
              aria-label="Reset comparison"
              className="w-7 h-7 rounded-lg border border-zinc-200/80 dark:border-white/12 flex items-center justify-center text-zinc-500 hover:text-[#E11D58] hover:border-[#FF2469]/40 hover:bg-rose-50/60 dark:text-zinc-400 dark:hover:text-[#FF4081] dark:hover:bg-[#FF2469]/15 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Interactive Selected Items Bar with Individual Removal Controls */}
        {comparedItems.length > 0 && (
          <div className="pt-2 border-t border-zinc-100 dark:border-white/8 flex items-center gap-1.5 flex-wrap">
            {comparedItems.map((item) => {
              const priceLabel = formatPriceDisplay(item.price, item.currency);
              return (
                <div
                  key={item.id}
                  className="inline-flex items-center gap-1 pl-2 pr-1 py-0.5 rounded-md border border-zinc-200 dark:border-white/12 bg-zinc-50/80 dark:bg-[#0D0D11] text-[11px] text-zinc-800 dark:text-zinc-200 max-w-[220px]"
                >
                  <button
                    type="button"
                    onClick={() => onOpenNode(item.id)}
                    className="truncate hover:text-[#E11D58] dark:hover:text-[#FF4081] cursor-pointer text-left"
                    title={`Open ${item.title}`}
                  >
                    {item.title}
                  </button>
                  {priceLabel && (
                    <span className="font-mono text-[10px] text-zinc-400 shrink-0 tabular-nums">
                      {priceLabel}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => removeSelectedItem(item.id)}
                    aria-label={`Remove ${item.title} from comparison`}
                    title="Remove from comparison"
                    className="w-4 h-4 rounded flex items-center justify-center text-zinc-400 hover:text-[#E11D58] hover:bg-rose-50 dark:hover:bg-[#FF2469]/15 transition-colors cursor-pointer shrink-0"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </div>
              );
            })}
            {comparedItems.length > 1 && (
              <button
                type="button"
                onClick={() => handleManualSelectionChange([])}
                className="px-1.5 py-0.5 text-[11px] text-zinc-400 hover:text-[#E11D58] dark:hover:text-[#FF4081] cursor-pointer"
              >
                Clear all
              </button>
            )}
          </div>
        )}
      </div>

      {/* Hierarchical Tree Popup */}
      <NodeTreeSelectorPopup
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        nodes={allNodes}
        collections={collections}
        selectedIds={selectedIds}
        onChangeSelectedIds={handleManualSelectionChange}
        onResetToLoop={() => {
          setCompareMode('loop');
          setSelectedIds(loopComparableItems.map((n) => n.id));
        }}
      />

      {/* Live Recharts Price Spread Visualization */}
      <Suspense fallback={<div className="h-56 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50/70 dark:bg-[#0B0B0D] animate-pulse" />}>
        <LiveComparisonPriceChart items={comparedItems} theme={theme} />
      </Suspense>

      {/* Side-by-Side Comparison Matrix */}
      {comparedItems.length === 0 ? (
        <div className="bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl p-10 text-center space-y-2.5">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            No options selected for comparison.
          </p>
          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 h-8 rounded-lg bg-[#FF2469] text-white text-xs font-medium hover:bg-[#E11D58] cursor-pointer"
          >
            <ListTree className="w-3.5 h-3.5" />
            <span>Select items to compare</span>
          </button>
        </div>
      ) : (
        <div className="bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl overflow-auto max-h-[65vh] saasto-scrollbar">
          <table className="w-full text-left border-collapse min-w-[600px]">
            <thead className="sticky top-0 z-20 bg-white dark:bg-[#080808]">
              <tr className="border-b border-zinc-200 dark:border-white/10">
                <th
                  style={{ width: labelColWidth, minWidth: 120, maxWidth: 320 }}
                  className="sticky left-0 z-30 bg-white dark:bg-[#080808] p-4 text-xs font-semibold text-zinc-500 dark:text-zinc-400 align-top relative border-r border-zinc-200/60 dark:border-white/10"
                >
                  <span>Option</span>
                  <div
                    role="separator"
                    aria-orientation="vertical"
                    aria-label="Resize option column"
                    title="Drag to resize · Double-click to reset"
                    onDoubleClick={() => setLabelColWidth(176)}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      const startX = e.clientX;
                      const startW = labelColWidth;
                      const onMove = (ev: MouseEvent) => {
                        setLabelColWidth(Math.max(120, Math.min(320, startW + (ev.clientX - startX))));
                      };
                      const onUp = () => {
                        document.removeEventListener('mousemove', onMove);
                        document.removeEventListener('mouseup', onUp);
                        document.body.style.cursor = '';
                      };
                      document.body.style.cursor = 'col-resize';
                      document.addEventListener('mousemove', onMove);
                      document.addEventListener('mouseup', onUp);
                    }}
                    className="absolute right-0 top-0 bottom-0 w-1.5 cursor-col-resize hover:bg-[#FF2469]/50 transition-colors"
                  />
                </th>
                {comparedItems.map((item) => {
                  const href = sanitizeExternalHref(item.url);
                  const rootLoop = nodeMap.get(item.rootLoopId);
                  return (
                    <th
                      key={item.id}
                      className="p-4 align-top min-w-[220px] border-l border-zinc-200 dark:border-white/10 relative group"
                    >
                      <div className="space-y-2.5">
                        <div className="relative h-28 rounded-lg overflow-hidden border border-zinc-200 dark:border-white/10">
                          <SmartImage
                            src={item.imageUrl}
                            alt={item.title}
                            source={item.source}
                            nodeType={item.nodeType}
                            className="w-full h-full"
                          />
                          <button
                            type="button"
                            onClick={() => removeSelectedItem(item.id)}
                            aria-label={`Remove ${item.title}`}
                            title="Remove from comparison"
                            className="absolute top-1.5 right-1.5 w-6 h-6 rounded-md bg-black/65 text-white hover:bg-[#FF2469] flex items-center justify-center opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <NodeTypeLabel nodeType={item.nodeType} />
                          <div className="flex items-center gap-1.5 min-w-0">
                            {pricedSummary.lowestId === item.id && (
                              <span className="font-mono text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                                Best price
                              </span>
                            )}
                            {compareMode === 'manual' && rootLoop && rootLoop.id !== item.id && (
                              <span className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate max-w-[110px]">
                                {rootLoop.title}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="text-sm font-semibold text-zinc-900 dark:text-white line-clamp-2">
                          {item.title}
                        </div>
                        <div className="flex items-center gap-3 text-xs">
                          <button
                            type="button"
                            onClick={() => onOpenNode(item.id)}
                            className="font-medium text-[#E11D58] dark:text-[#FF4081] hover:underline cursor-pointer"
                          >
                            Open Thread
                          </button>
                          {href && (
                            <a
                              href={href}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white"
                            >
                              <span>Link</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 dark:divide-white/10 text-xs">
              <tr>
                <td className="p-4 font-medium text-zinc-500 dark:text-zinc-400">Loop</td>
                {comparedItems.map((item) => {
                  const root = nodeMap.get(item.rootLoopId);
                  return (
                    <td
                      key={item.id}
                      className="p-4 border-l border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-300"
                    >
                      {root?.title || item.title}
                    </td>
                  );
                })}
              </tr>
              <tr>
                <td className="p-4 font-medium text-zinc-500 dark:text-zinc-400">Price</td>
                {comparedItems.map((item) => (
                  <td
                    key={item.id}
                    className="p-4 border-l border-zinc-200 dark:border-white/10 font-mono font-semibold text-zinc-900 dark:text-white tabular-nums"
                  >
                    {formatPriceDisplay(item.price, item.currency) || '—'}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-4 font-medium text-zinc-500 dark:text-zinc-400">Source</td>
                {comparedItems.map((item) => (
                  <td
                    key={item.id}
                    className="p-4 border-l border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-300"
                  >
                    {item.source || '—'}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-4 font-medium text-zinc-500 dark:text-zinc-400">Shared by</td>
                {comparedItems.map((item) => (
                  <td
                    key={item.id}
                    className="p-4 border-l border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-300"
                  >
                    {onOpenProfile ? (
                      <button
                        type="button"
                        onClick={() => {
                          const mem = members.find((m) => m.uid === item.sharerId);
                          onOpenProfile({
                            uid: item.sharerId,
                            displayName: item.sharerName,
                            photoUrl: mem?.photoUrl,
                          });
                        }}
                        className="hover:text-[#E11D58] dark:hover:text-[#FF4081] hover:underline font-medium cursor-pointer"
                      >
                        {item.sharerName || 'Member'}
                      </button>
                    ) : (
                      <span>{item.sharerName || '—'}</span>
                    )}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-4 font-medium text-zinc-500 dark:text-zinc-400">Decision</td>
                {comparedItems.map((item) => (
                  <td
                    key={item.id}
                    className="p-4 border-l border-zinc-200 dark:border-white/10 space-y-2"
                  >
                    <DecisionStatusLabel status={item.decisionStatus} />
                    {canEdit && (item.decisionStatus !== 'finalized' || userRole === 'owner') && (
                      <div className="flex items-center gap-1 pt-1">
                        {(['shortlisted', 'selected', 'rejected', 'finalized'] as DecisionStatus[])
                          .filter((s) => s !== item.decisionStatus)
                          .map((s) => (
                            <button
                              key={s}
                              type="button"
                              onClick={() => void onQuickDecision(item, s)}
                              title={s}
                              aria-label={`Mark as ${s}`}
                              className="w-7 h-7 rounded-md border border-zinc-200 dark:border-white/15 flex items-center justify-center hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
                            >
                              <DecisionStatusLabel status={s} iconOnly />
                            </button>
                          ))}
                      </div>
                    )}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-4 font-medium text-zinc-500 dark:text-zinc-400">Discussion</td>
                {comparedItems.map((item) => (
                  <td
                    key={item.id}
                    className="p-4 border-l border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-300"
                  >
                    <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                      <MessageSquare className="w-3.5 h-3.5 text-zinc-400" />
                      {item.messageCount} {item.messageCount === 1 ? 'message' : 'messages'}
                    </span>
                  </td>
                ))}
              </tr>
              {specKeys.map((specKey) => (
                <tr key={specKey}>
                  <td className="p-4 font-medium text-zinc-500 dark:text-zinc-400">{specKey}</td>
                  {comparedItems.map((item) => (
                    <td
                      key={item.id}
                      className="p-4 border-l border-zinc-200 dark:border-white/10 text-zinc-800 dark:text-zinc-200"
                    >
                      {item.specs?.[specKey] || '—'}
                    </td>
                  ))}
                </tr>
              ))}
              <tr>
                <td className="p-4 font-medium text-zinc-500 dark:text-zinc-400">Notes</td>
                {comparedItems.map((item) => (
                  <td
                    key={item.id}
                    className="p-4 border-l border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-400 leading-relaxed"
                  >
                    {item.notes || '—'}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
