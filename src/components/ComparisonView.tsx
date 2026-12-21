import { useEffect, useMemo, useState } from 'react';
import {
  BookmarkCheck,
  Check,
  CheckCheck,
  ExternalLink,
  GitBranch,
  IndianRupee,
  ListChecks,
  MessageSquare,
  RotateCcw,
  Search,
  SlidersHorizontal,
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
import { formatPriceDisplay, sanitizeExternalHref } from '../utils/urlSafety';
import { LiveComparisonPriceChart, parseNumericPrice } from './LiveWorkspaceCharts';
import { SmartImage } from './SmartImage';
import { DecisionStatusLabel, NodeTypeLabel } from './StatusIndicator';
import type { ProfileTarget } from './UserProfilePanel';
import { NotionFilterButton } from './ui/AdvancedFilterBar';
import { CustomSelect } from './ui/CustomSelect';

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
  const [pickerQuery, setPickerQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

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

  const groupedPool = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    const groups = new Map<string, LoopNode[]>();
    for (const item of allComparablePool) {
      if (
        q &&
        !item.title.toLowerCase().includes(q) &&
        !item.source.toLowerCase().includes(q)
      ) {
        continue;
      }
      const rootId = item.rootLoopId || item.id;
      const list = groups.get(rootId) || [];
      list.push(item);
      groups.set(rootId, list);
    }
    return Array.from(groups.entries()).map(([rootId, items]) => ({
      rootId,
      rootTitle: nodeMap.get(rootId)?.title || items[0]?.title || 'Loop',
      items,
    }));
  }, [allComparablePool, pickerQuery, nodeMap]);

  const comparedItems = useMemo(() => {
    const idSet = new Set(selectedIds);
    const pool = compareMode === 'loop' ? loopComparableItems : allComparablePool;
    return pool.filter((item) => idSet.has(item.id));
  }, [selectedIds, compareMode, loopComparableItems, allComparablePool]);

  const specKeys = useMemo(
    () => Array.from(new Set(comparedItems.flatMap((n) => Object.keys(n.specs || {})))),
    [comparedItems]
  );

  const toggleItem = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleResetCompare = () => {
    setCompareMode('loop');
    setPickerQuery('');
    setPickerOpen(false);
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
      {/* Compact Icon-First Choice & Filter Control Bar */}
      <div className="bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl px-4 py-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <div className="inline-flex items-center p-0.5 rounded-lg bg-zinc-100 dark:bg-white/5 border border-zinc-200/70 dark:border-white/10">
              <button
                type="button"
                onClick={() => setCompareMode('loop')}
                title="Inside Loop"
                aria-label="Compare inside Loop"
                className={`inline-flex items-center gap-1.5 px-2.5 h-7 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  compareMode === 'loop'
                    ? 'bg-white dark:bg-white/12 text-zinc-900 dark:text-white shadow-xs'
                    : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                }`}
              >
                <GitBranch className="w-3.5 h-3.5" />
                <span>Loop</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setCompareMode('manual');
                  setPickerOpen(true);
                }}
                title="Manual pick across Loops"
                aria-label="Manual pick across Loops"
                className={`inline-flex items-center gap-1.5 px-2.5 h-7 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  compareMode === 'manual'
                    ? 'bg-white dark:bg-white/12 text-zinc-900 dark:text-white shadow-xs'
                    : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                }`}
              >
                <ListChecks className="w-3.5 h-3.5" />
                <span>Pick</span>
              </button>
            </div>

            <span className="text-xs font-mono text-zinc-500 dark:text-zinc-400 tabular-nums">
              {comparedItems.length}/{allComparablePool.length}
            </span>

            {pricedSummary.min !== null && pricedSummary.max !== null && (
              <span className="hidden md:inline-flex items-center gap-1 font-mono text-[11px] text-zinc-500 dark:text-zinc-400 pl-2 border-l border-zinc-200 dark:border-white/10 tabular-nums">
                ₹{pricedSummary.min.toLocaleString('en-IN')} – ₹
                {pricedSummary.max.toLocaleString('en-IN')}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {compareMode === 'loop' && (
              <CustomSelect
                ariaLabel="Select Loop to compare"
                value={selectedRootLoopId}
                align="right"
                compact
                icon={<GitBranch className="w-3.5 h-3.5" />}
                options={rootLoops.map((loop) => ({
                  value: loop.id,
                  label: loop.title,
                  description: loop.source || undefined,
                }))}
                onChange={onSelectRootLoop}
              />
            )}

            <button
              type="button"
              onClick={() => setPickerOpen((o) => !o)}
              title="Choose items to compare"
              aria-label="Choose items to compare"
              aria-expanded={pickerOpen}
              className={`w-7 h-7 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
                pickerOpen
                  ? 'border-[#FF2469] text-[#E11D58] dark:text-[#FF4081] bg-rose-50/70 dark:bg-[#FF2469]/15'
                  : 'border-zinc-200/80 dark:border-white/12 text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/10'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
            </button>

            {filterState && onChangeFilterState && (
              <NotionFilterButton
                value={filterState}
                onChange={onChangeFilterState}
                members={members}
                collections={collections}
                align="right"
              />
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

        {/* Compact Choice Picker */}
        {pickerOpen && (
          <div className="pt-3 border-t border-zinc-200 dark:border-white/10 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              {compareMode === 'manual' ? (
                <div className="relative flex-1 min-w-[180px] max-w-xs">
                  <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={pickerQuery}
                    onChange={(e) => setPickerQuery(e.target.value)}
                    placeholder="Search options..."
                    className="w-full pl-8 pr-7 py-1.5 text-xs rounded-lg border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-[#0D0D11] text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#FF2469]/25 focus:border-[#FF2469]"
                  />
                  {pickerQuery && (
                    <button
                      type="button"
                      onClick={() => setPickerQuery('')}
                      aria-label="Clear search"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 dark:hover:text-white cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              ) : (
                <span className="text-[11px] font-mono text-zinc-400 dark:text-zinc-500">
                  {loopComparableItems.length} branches
                </span>
              )}

              <div className="flex items-center gap-1">
                {compareMode === 'manual' && (
                  <>
                    <button
                      type="button"
                      title="Pick shortlisted & selected"
                      aria-label="Pick shortlisted and selected"
                      onClick={() =>
                        setSelectedIds(
                          allComparablePool
                            .filter(
                              (n) =>
                                n.decisionStatus === 'shortlisted' ||
                                n.decisionStatus === 'selected'
                            )
                            .map((n) => n.id)
                        )
                      }
                      className="w-7 h-7 rounded-md border border-zinc-200 dark:border-white/12 flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10 cursor-pointer"
                    >
                      <BookmarkCheck className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Pick all priced options"
                      aria-label="Pick all priced options"
                      onClick={() =>
                        setSelectedIds(
                          allComparablePool
                            .filter((n) => parseNumericPrice(n.price) !== null)
                            .map((n) => n.id)
                        )
                      }
                      className="w-7 h-7 rounded-md border border-zinc-200 dark:border-white/12 flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10 cursor-pointer"
                    >
                      <IndianRupee className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
                {compareMode === 'loop' && (
                  <button
                    type="button"
                    title="Select all in Loop"
                    aria-label="Select all in Loop"
                    onClick={() => setSelectedIds(loopComparableItems.map((n) => n.id))}
                    className="w-7 h-7 rounded-md border border-zinc-200 dark:border-white/12 flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10 cursor-pointer"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  title="Clear selection"
                  aria-label="Clear selection"
                  onClick={() => setSelectedIds([])}
                  className="w-7 h-7 rounded-md border border-zinc-200 dark:border-white/12 flex items-center justify-center text-zinc-400 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {compareMode === 'loop' ? (
              <div className="flex flex-wrap gap-2">
                {loopComparableItems.map((item) => {
                  const checked = selectedIds.includes(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => toggleItem(item.id)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs transition-colors cursor-pointer ${
                        checked
                          ? 'border-[#FF2469] bg-rose-50/80 dark:bg-[#FF2469]/15 text-zinc-900 dark:text-white font-medium'
                          : 'border-zinc-200 dark:border-white/12 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-white/5'
                      }`}
                    >
                      <span
                        className={`w-3.5 h-3.5 rounded flex items-center justify-center border ${
                          checked
                            ? 'bg-[#FF2469] border-[#FF2469] text-white'
                            : 'border-zinc-300 dark:border-white/25'
                        }`}
                      >
                        {checked && <Check className="w-2.5 h-2.5" />}
                      </span>
                      <span className="truncate max-w-[180px]">{item.title}</span>
                      {formatPriceDisplay(item.price, item.currency) && (
                        <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                          {formatPriceDisplay(item.price, item.currency)}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="max-h-60 overflow-y-auto saasto-scrollbar space-y-3 pr-1">
                {groupedPool.map((group) => (
                  <div key={group.rootId} className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
                      <GitBranch className="w-3 h-3 text-[#FF2469]" />
                      <span>{group.rootTitle}</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {group.items.map((item) => {
                        const checked = selectedIds.includes(item.id);
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => toggleItem(item.id)}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs transition-colors cursor-pointer ${
                              checked
                                ? 'border-[#FF2469] bg-rose-50/80 dark:bg-[#FF2469]/15 text-zinc-900 dark:text-white font-medium'
                                : 'border-zinc-200 dark:border-white/12 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-white/5'
                            }`}
                          >
                            <span
                              className={`w-3.5 h-3.5 rounded flex items-center justify-center border ${
                                checked
                                  ? 'bg-[#FF2469] border-[#FF2469] text-white'
                                  : 'border-zinc-300 dark:border-white/25'
                              }`}
                            >
                              {checked && <Check className="w-2.5 h-2.5" />}
                            </span>
                            <span className="truncate max-w-[170px]">{item.title}</span>
                            {formatPriceDisplay(item.price, item.currency) && (
                              <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                                {formatPriceDisplay(item.price, item.currency)}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Live Recharts Price Spread Visualization */}
      <LiveComparisonPriceChart items={comparedItems} theme={theme} />

      {/* Side-by-Side Comparison Matrix */}
      {comparedItems.length === 0 ? (
        <div className="bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl p-10 text-center text-xs text-zinc-500 dark:text-zinc-400">
          No options selected
        </div>
      ) : (
        <div className="bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl overflow-x-auto saasto-scrollbar">
          <table className="w-full text-left border-collapse min-w-[600px]">
            <thead>
              <tr className="border-b border-zinc-200 dark:border-white/10">
                <th className="w-44 p-4 text-xs font-semibold text-zinc-500 dark:text-zinc-400 align-top">
                  Option
                </th>
                {comparedItems.map((item) => {
                  const href = sanitizeExternalHref(item.url);
                  const rootLoop = nodeMap.get(item.rootLoopId);
                  return (
                    <th
                      key={item.id}
                      className="p-4 align-top min-w-[220px] border-l border-zinc-200 dark:border-white/10"
                    >
                      <div className="space-y-2.5">
                        <div className="h-28 rounded-lg overflow-hidden border border-zinc-200 dark:border-white/10">
                          <SmartImage
                            src={item.imageUrl}
                            alt={item.title}
                            source={item.source}
                            nodeType={item.nodeType}
                            className="w-full h-full"
                          />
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
