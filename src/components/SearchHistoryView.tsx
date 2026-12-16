import { useEffect, useMemo, useState } from 'react';
import { Globe, History, Link2, MessageSquare, RefreshCw, Search, X } from 'lucide-react';
import type {
  BranchMessage,
  CollectionItem,
  DecisionEvent,
  LoopNode,
  SpaceMember,
  UserMembership,
} from '../types/wishloop';
import { EMPTY_FILTER_STATE, evaluateFilterState, type AdvancedFilterState } from '../utils/filterEngine';
import { formatPriceDisplay, formatTimestamp } from '../utils/urlSafety';
import { SmartImage } from './SmartImage';
import { DecisionStatusLabel, NodeTypeLabel } from './StatusIndicator';
import { AdvancedFilterBar } from './ui/AdvancedFilterBar';
import { CustomSelect } from './ui/CustomSelect';

interface SearchHistoryViewProps {
  initialQuery?: string;
  memberships: UserMembership[];
  members: SpaceMember[];
  collections: CollectionItem[];
  nodes: LoopNode[];
  messages: BranchMessage[];
  decisions: DecisionEvent[];
  loading: boolean;
  onRefresh: () => void;
  onJumpToNode: (spaceId: string, nodeId: string) => void;
}

export function SearchHistoryView({
  initialQuery = '',
  memberships,
  members,
  collections,
  nodes,
  messages,
  decisions,
  loading,
  onRefresh,
  onJumpToNode,
}: SearchHistoryViewProps) {
  const [queryText, setQueryText] = useState(initialQuery);
  const [spaceFilter, setSpaceFilter] = useState('all');
  const [kindFilter, setKindFilter] = useState<'all' | 'items' | 'conversations' | 'decisions'>(
    'all'
  );
  const [filterState, setFilterState] = useState<AdvancedFilterState>(EMPTY_FILTER_STATE);

  useEffect(() => {
    setQueryText(initialQuery);
  }, [initialQuery]);

  const spaceNameMap = useMemo(
    () => new Map(memberships.map((m) => [m.spaceId, m.spaceName])),
    [memberships]
  );
  const nodeMap = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);

  const term = queryText.trim().toLowerCase();

  const advancedFilteredNodes = useMemo(
    () => evaluateFilterState(nodes, filterState),
    [nodes, filterState]
  );
  const advancedFilteredNodeIds = useMemo(
    () => new Set(advancedFilteredNodes.map((n) => n.id)),
    [advancedFilteredNodes]
  );

  const matchedNodes = useMemo(() => {
    if (kindFilter !== 'all' && kindFilter !== 'items') return [];
    return advancedFilteredNodes.filter((n) => {
      if (spaceFilter !== 'all' && n.spaceId !== spaceFilter) return false;
      if (!term) return true;
      return (
        n.title.toLowerCase().includes(term) ||
        n.source.toLowerCase().includes(term) ||
        n.notes.toLowerCase().includes(term) ||
        n.url.toLowerCase().includes(term) ||
        Object.values(n.specs || {}).some((v) => v.toLowerCase().includes(term))
      );
    });
  }, [advancedFilteredNodes, kindFilter, spaceFilter, term]);

  const matchedMessages = useMemo(() => {
    if (kindFilter !== 'all' && kindFilter !== 'conversations') return [];
    return messages.filter((m) => {
      if (spaceFilter !== 'all' && m.spaceId !== spaceFilter) return false;
      if (filterState.rules.length > 0 && !advancedFilteredNodeIds.has(m.nodeId)) {
        return false;
      }
      if (!term) return true;
      return (
        m.body.toLowerCase().includes(term) || m.authorName.toLowerCase().includes(term)
      );
    });
  }, [messages, kindFilter, spaceFilter, filterState.rules.length, advancedFilteredNodeIds, term]);

  const matchedDecisions = useMemo(() => {
    if (kindFilter !== 'all' && kindFilter !== 'decisions') return [];
    return decisions.filter((d) => {
      if (spaceFilter !== 'all' && d.spaceId !== spaceFilter) return false;
      if (filterState.rules.length > 0 && !advancedFilteredNodeIds.has(d.nodeId)) {
        return false;
      }
      if (!term) return true;
      const nodeTitle = nodeMap.get(d.nodeId)?.title || '';
      return (
        d.reason.toLowerCase().includes(term) ||
        d.actorName.toLowerCase().includes(term) ||
        d.toStatus.toLowerCase().includes(term) ||
        nodeTitle.toLowerCase().includes(term)
      );
    });
  }, [
    decisions,
    kindFilter,
    spaceFilter,
    filterState.rules.length,
    advancedFilteredNodeIds,
    term,
    nodeMap,
  ]);

  const totalResults = matchedNodes.length + matchedMessages.length + matchedDecisions.length;

  return (
    <div className="space-y-5">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-2.5">
          <h1 className="text-lg font-semibold text-zinc-900 dark:text-white tracking-tight">
            Search &amp; History
          </h1>
          <span className="font-mono text-xs text-zinc-400 tabular-nums">
            {totalResults} results
          </span>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          aria-label="Sync index"
          className="inline-flex items-center gap-1.5 px-3 h-8 text-xs font-medium rounded-lg border border-zinc-200 dark:border-white/12 bg-white dark:bg-[#080808] text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-white/5 disabled:opacity-50 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Sync</span>
        </button>
      </div>

      {/* Unified Search + Complex Notion AND/OR Filter Card */}
      <div className="bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap gap-2.5 items-center">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder="Search titles, URLs, specs, comments, or decisions..."
              className="w-full pl-9 pr-8 py-2 text-xs sm:text-sm rounded-lg border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-[#0D0D10] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#FF2469]/25 focus:border-[#FF2469]"
            />
            {queryText && (
              <button
                type="button"
                onClick={() => setQueryText('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <CustomSelect
            ariaLabel="Filter by Space"
            value={spaceFilter}
            icon={<Globe className="w-3.5 h-3.5" />}
            options={[
              { value: 'all', label: 'All Spaces' },
              ...memberships.map((m) => ({
                value: m.spaceId,
                label: m.spaceName,
                description: m.visibility,
              })),
            ]}
            onChange={setSpaceFilter}
          />

          <div className="flex items-center gap-1 p-0.5 rounded-lg bg-zinc-100 dark:bg-white/5 overflow-x-auto saasto-scrollbar">
            {(['all', 'items', 'conversations', 'decisions'] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setKindFilter(k)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md capitalize whitespace-nowrap shrink-0 cursor-pointer ${
                  kindFilter === k
                    ? 'bg-white dark:bg-white/15 text-zinc-900 dark:text-white shadow-2xs'
                    : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                }`}
              >
                {k}
              </button>
            ))}
          </div>
        </div>

        {/* Complex Notion-style AND/OR Rule Builder */}
        <div className="pt-2 border-t border-zinc-100 dark:border-white/8">
          <AdvancedFilterBar
            value={filterState}
            onChange={setFilterState}
            members={members}
            collections={collections}
          />
        </div>
      </div>

      {/* Results */}
      <div className="space-y-6">
        {matchedNodes.length > 0 && (
          <section className="space-y-2.5">
            <h2 className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
              <Link2 className="w-3.5 h-3.5" />
              <span>Items &amp; Branches ({matchedNodes.length})</span>
            </h2>
            <div className="bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl divide-y divide-zinc-200 dark:divide-white/10">
              {matchedNodes.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => onJumpToNode(n.spaceId, n.id)}
                  className="w-full text-left px-4 py-3 hover:bg-zinc-50 dark:hover:bg-white/5 flex items-center justify-between gap-3 cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-lg overflow-hidden border border-zinc-200 dark:border-white/10 shrink-0 hidden sm:block">
                      <SmartImage
                        src={n.imageUrl}
                        alt={n.title}
                        source={n.source}
                        nodeType={n.nodeType}
                        className="w-full h-full"
                      />
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2 text-xs">
                        <NodeTypeLabel nodeType={n.nodeType} iconOnly />
                        <span className="text-zinc-500 dark:text-zinc-400 truncate">
                          {spaceNameMap.get(n.spaceId) || 'Space'}
                          {n.source ? ` · ${n.source}` : ''}
                        </span>
                      </div>
                      <div className="text-sm font-medium text-zinc-900 dark:text-white truncate">
                        {n.title}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    {n.price && (
                      <span className="font-mono text-xs text-zinc-700 dark:text-zinc-300 tabular-nums">
                        {formatPriceDisplay(n.price, n.currency)}
                      </span>
                    )}
                    <DecisionStatusLabel status={n.decisionStatus} />
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        {matchedMessages.length > 0 && (
          <section className="space-y-2.5">
            <h2 className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
              <MessageSquare className="w-3.5 h-3.5" />
              <span>Discussions ({matchedMessages.length})</span>
            </h2>
            <div className="bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl divide-y divide-zinc-200 dark:divide-white/10">
              {matchedMessages.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onJumpToNode(m.spaceId, m.nodeId)}
                  className="w-full text-left px-4 py-3 hover:bg-zinc-50 dark:hover:bg-white/5 space-y-1 cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                    <span>
                      <strong className="text-zinc-800 dark:text-zinc-200">{m.authorName}</strong>{' '}
                      in {nodeMap.get(m.nodeId)?.title || 'Branch'} ·{' '}
                      {spaceNameMap.get(m.spaceId) || 'Space'}
                    </span>
                    <span className="font-mono text-[11px]">{formatTimestamp(m.createdAt)}</span>
                  </div>
                  <p className="text-sm text-zinc-700 dark:text-zinc-300 line-clamp-2">{m.body}</p>
                </button>
              ))}
            </div>
          </section>
        )}

        {matchedDecisions.length > 0 && (
          <section className="space-y-2.5">
            <h2 className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
              <History className="w-3.5 h-3.5" />
              <span>Decisions ({matchedDecisions.length})</span>
            </h2>
            <div className="bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl divide-y divide-zinc-200 dark:divide-white/10">
              {matchedDecisions.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => onJumpToNode(d.spaceId, d.nodeId)}
                  className="w-full text-left px-4 py-3 hover:bg-zinc-50 dark:hover:bg-white/5 flex flex-wrap items-center justify-between gap-2 cursor-pointer"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="text-xs text-zinc-500 dark:text-zinc-400">
                      {spaceNameMap.get(d.spaceId) || 'Space'} ·{' '}
                      {nodeMap.get(d.nodeId)?.title || 'Item'}
                    </div>
                    <div className="text-sm text-zinc-900 dark:text-white">
                      {d.actorName} moved to{' '}
                      <span className="font-semibold capitalize">{d.toStatus}</span>
                      {d.reason ? ` — "${d.reason}"` : ''}
                    </div>
                  </div>
                  <span className="font-mono text-xs text-zinc-400 shrink-0">
                    {formatTimestamp(d.createdAt)}
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}

        {totalResults === 0 && (
          <div className="bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl p-10 text-center text-sm text-zinc-500 dark:text-zinc-400">
            No items, discussions, or decisions match your current search &amp; filter rules.
          </div>
        )}
      </div>
    </div>
  );
}
