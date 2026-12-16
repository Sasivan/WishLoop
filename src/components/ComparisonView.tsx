import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ExternalLink,
  GitBranch,
  ListChecks,
  MessageSquare,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type { DecisionStatus, LoopNode, MemberRole } from '../types/wishloop';
import { formatPriceDisplay, sanitizeExternalHref } from '../utils/urlSafety';
import { LiveComparisonPriceChart, parseNumericPrice } from './LiveWorkspaceCharts';
import { SmartImage } from './SmartImage';
import { DecisionStatusLabel, NodeTypeLabel } from './StatusIndicator';
import { CustomSelect } from './ui/CustomSelect';

interface ComparisonViewProps {
  allNodes: LoopNode[];
  loopNodes: LoopNode[];
  rootLoops: LoopNode[];
  selectedRootLoopId: string;
  userRole: MemberRole;
  theme: 'light' | 'dark';
  onSelectRootLoop: (loopId: string) => void;
  onOpenNode: (nodeId: string) => void;
  onQuickDecision: (node: LoopNode, toStatus: DecisionStatus) => Promise<void>;
}

export function ComparisonView({
  allNodes,
  loopNodes,
  rootLoops,
  selectedRootLoopId,
  userRole,
  theme,
  onSelectRootLoop,
  onOpenNode,
  onQuickDecision,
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

  if (rootLoops.length === 0 && allComparablePool.length === 0) {
    return (
      <div className="bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl p-10 text-center text-sm text-zinc-500 dark:text-zinc-400">
        No Loops or options to compare yet.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Top Controls: Scope Switcher (Inside Loop vs Manual Any-Loop) + Loop Selector */}
      <div className="bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center p-0.5 rounded-lg bg-zinc-100 dark:bg-white/5 border border-zinc-200/70 dark:border-white/10">
              <button
                type="button"
                onClick={() => setCompareMode('loop')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  compareMode === 'loop'
                    ? 'bg-white dark:bg-white/12 text-zinc-900 dark:text-white shadow-xs'
                    : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                }`}
              >
                <GitBranch className="w-3.5 h-3.5" />
                <span>Inside Loop</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setCompareMode('manual');
                  setPickerOpen(true);
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  compareMode === 'manual'
                    ? 'bg-white dark:bg-white/12 text-zinc-900 dark:text-white shadow-xs'
                    : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                }`}
              >
                <ListChecks className="w-3.5 h-3.5" />
                <span>Manual Pick</span>
              </button>
            </div>

            <span className="text-xs font-mono text-zinc-500 dark:text-zinc-400 tabular-nums">
              <strong className="text-zinc-900 dark:text-white font-semibold">
                {comparedItems.length}
              </strong>{' '}
              {comparedItems.length === 1 ? 'option' : 'options'} selected
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {compareMode === 'loop' && (
              <CustomSelect
                ariaLabel="Select Loop to compare"
                value={selectedRootLoopId}
                align="right"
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
              className={`inline-flex items-center gap-1.5 px-3 h-9 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                pickerOpen
                  ? 'border-[#FF2469] text-[#E11D58] dark:text-[#FF4081] bg-rose-50/70 dark:bg-[#FF2469]/15'
                  : 'border-zinc-200 dark:border-white/15 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>{pickerOpen ? 'Hide Picker' : 'Choose Items'}</span>
            </button>
          </div>
        </div>

        {/* Interactive Manual Selection Drawer */}
        {pickerOpen && (
          <div className="pt-3 border-t border-zinc-200 dark:border-white/10 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              {compareMode === 'manual' ? (
                <div className="relative flex-1 min-w-[200px] max-w-sm">
                  <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={pickerQuery}
                    onChange={(e) => setPickerQuery(e.target.value)}
                    placeholder="Filter options across any Loop..."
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
                <span className="text-xs text-zinc-500 dark:text-zinc-400">
                  Toggle individual branches inside this Loop:
                </span>
              )}

              <div className="flex flex-wrap items-center gap-1.5">
                {compareMode === 'manual' && (
                  <>
                    <button
                      type="button"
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
                      className="px-2.5 py-1 text-[11px] font-medium rounded-md border border-zinc-200 dark:border-white/12 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10 cursor-pointer"
                    >
                      Shortlisted
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedIds(
                          allComparablePool
                            .filter((n) => parseNumericPrice(n.price) !== null)
                            .map((n) => n.id)
                        )
                      }
                      className="px-2.5 py-1 text-[11px] font-medium rounded-md border border-zinc-200 dark:border-white/12 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10 cursor-pointer"
                    >
                      All Priced
                    </button>
                  </>
                )}
                {compareMode === 'loop' && (
                  <button
                    type="button"
                    onClick={() => setSelectedIds(loopComparableItems.map((n) => n.id))}
                    className="px-2.5 py-1 text-[11px] font-medium rounded-md border border-zinc-200 dark:border-white/12 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10 cursor-pointer"
                  >
                    Select All in Loop
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="px-2.5 py-1 text-[11px] font-medium rounded-md border border-zinc-200 dark:border-white/12 text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                >
                  Clear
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
        <div className="bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl p-10 text-center space-y-2">
          <div className="text-sm font-medium text-zinc-900 dark:text-white">
            Select items above to compare side by side
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Pick any combination of options inside one Loop or across different Loops.
          </p>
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
                          {compareMode === 'manual' && rootLoop && rootLoop.id !== item.id && (
                            <span className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate max-w-[110px]">
                              {rootLoop.title}
                            </span>
                          )}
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
                <td className="p-4 font-medium text-zinc-500 dark:text-zinc-400">Decision</td>
                {comparedItems.map((item) => (
                  <td
                    key={item.id}
                    className="p-4 border-l border-zinc-200 dark:border-white/10 space-y-2"
                  >
                    <DecisionStatusLabel status={item.decisionStatus} />
                    {canEdit && (item.decisionStatus !== 'finalized' || userRole === 'owner') && (
                      <div className="flex flex-wrap gap-1 pt-1">
                        {(['shortlisted', 'selected', 'rejected', 'finalized'] as DecisionStatus[])
                          .filter((s) => s !== item.decisionStatus)
                          .map((s) => (
                            <button
                              key={s}
                              type="button"
                              onClick={() => void onQuickDecision(item, s)}
                              className="px-2 py-1 text-[11px] font-medium rounded border border-zinc-200 dark:border-white/15 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10 capitalize cursor-pointer"
                            >
                              {s === 'finalized' ? 'Finalize' : s.replace('ed', '')}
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
