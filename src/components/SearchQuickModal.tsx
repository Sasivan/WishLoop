import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ArrowRight, History, MessageSquare, Search, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type {
  BranchMessage,
  DecisionEvent,
  LoopNode,
  UserMembership,
} from '../types/wishloop';
import { formatPriceDisplay } from '../utils/urlSafety';
import { DecisionStatusLabel, NodeTypeLabel } from './StatusIndicator';

interface SearchQuickModalProps {
  open: boolean;
  initialQuery?: string;
  memberships: UserMembership[];
  nodes: LoopNode[];
  messages: BranchMessage[];
  decisions: DecisionEvent[];
  onClose: () => void;
  onJumpToNode: (spaceId: string, nodeId: string) => void;
  onSubmitToSearchPage: (query: string) => void;
}

export function SearchQuickModal({
  open,
  initialQuery = '',
  memberships,
  nodes,
  messages,
  decisions,
  onClose,
  onJumpToNode,
  onSubmitToSearchPage,
}: SearchQuickModalProps) {
  const [query, setQuery] = useState(initialQuery);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery(initialQuery);
    const t = setTimeout(() => inputRef.current?.focus(), 30);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      clearTimeout(t);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, initialQuery, onClose]);

  const spaceNameMap = useMemo(
    () => new Map(memberships.map((m) => [m.spaceId, m.spaceName])),
    [memberships]
  );
  const nodeMap = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);

  const term = query.trim().toLowerCase();

  const itemSuggestions = useMemo(() => {
    if (!term) return nodes.slice(0, 5);
    return nodes
      .filter(
        (n) =>
          n.title.toLowerCase().includes(term) ||
          n.source.toLowerCase().includes(term) ||
          n.notes.toLowerCase().includes(term) ||
          Object.values(n.specs || {}).some((v) => v.toLowerCase().includes(term))
      )
      .slice(0, 5);
  }, [nodes, term]);

  const messageSuggestions = useMemo(() => {
    if (!term) return [];
    return messages
      .filter(
        (m) =>
          m.body.toLowerCase().includes(term) || m.authorName.toLowerCase().includes(term)
      )
      .slice(0, 3);
  }, [messages, term]);

  const decisionSuggestions = useMemo(() => {
    if (!term) return [];
    return decisions
      .filter(
        (d) =>
          d.reason.toLowerCase().includes(term) ||
          d.actorName.toLowerCase().includes(term) ||
          d.toStatus.toLowerCase().includes(term) ||
          (nodeMap.get(d.nodeId)?.title || '').toLowerCase().includes(term)
      )
      .slice(0, 3);
  }, [decisions, term, nodeMap]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSubmitToSearchPage(query.trim());
    onClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          onClick={onClose}
          className="fixed inset-0 z-[80] bg-black/55 backdrop-blur-xs flex items-start justify-center pt-14 sm:pt-24 p-4"
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Quick search"
            initial={{ opacity: 0, scale: 0.97, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: -6 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl bg-white dark:bg-[#0B0B0E] border border-zinc-200 dark:border-white/15 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[76vh]"
          >
            {/* Input Row */}
            <form
              onSubmit={handleSubmit}
              className="flex items-center gap-2.5 px-4 py-3 border-b border-zinc-200 dark:border-white/10 shrink-0"
            >
              <Search className="w-4 h-4 text-zinc-400 shrink-0" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search items, threads, decisions..."
                className="flex-1 bg-transparent text-sm text-zinc-900 dark:text-white placeholder:text-zinc-400 focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear query"
                  className="p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="submit"
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md bg-zinc-900 text-white dark:bg-white/12 dark:text-white hover:bg-zinc-800 cursor-pointer shrink-0"
              >
                <span>Search</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            </form>

            {/* Live Preview Suggestions */}
            <div className="flex-1 overflow-y-auto saasto-scrollbar p-2 space-y-3">
              {itemSuggestions.length === 0 &&
              messageSuggestions.length === 0 &&
              decisionSuggestions.length === 0 ? (
                <div className="py-10 text-center text-xs text-zinc-500 dark:text-zinc-400">
                  No instant matches. Press <kbd className="font-mono">Enter</kbd> to open advanced
                  filters.
                </div>
              ) : (
                <>
                  {itemSuggestions.length > 0 && (
                    <div className="space-y-1">
                      <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                        {term ? 'Matching Items' : 'Recent Items'}
                      </div>
                      {itemSuggestions.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            onJumpToNode(n.spaceId, n.id);
                            onClose();
                          }}
                          className="w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-lg hover:bg-zinc-100 dark:hover:bg-white/8 text-left transition-colors cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <NodeTypeLabel nodeType={n.nodeType} iconOnly />
                            <div className="min-w-0">
                              <div className="text-xs font-medium text-zinc-900 dark:text-white truncate">
                                {n.title}
                              </div>
                              <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                                {spaceNameMap.get(n.spaceId) || 'Space'}
                                {n.source ? ` · ${n.source}` : ''}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-2.5 shrink-0">
                            {n.price && (
                              <span className="font-mono text-[11px] text-zinc-600 dark:text-zinc-300 tabular-nums">
                                {formatPriceDisplay(n.price, n.currency)}
                              </span>
                            )}
                            <DecisionStatusLabel status={n.decisionStatus} iconOnly />
                          </div>
                        </button>
                      ))}
                    </div>
                  )}

                  {messageSuggestions.length > 0 && (
                    <div className="space-y-1">
                      <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                        Discussions
                      </div>
                      {messageSuggestions.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            onJumpToNode(m.spaceId, m.nodeId);
                            onClose();
                          }}
                          className="w-full flex items-start gap-2.5 px-2.5 py-2 rounded-lg hover:bg-zinc-100 dark:hover:bg-white/8 text-left transition-colors cursor-pointer"
                        >
                          <MessageSquare className="w-3.5 h-3.5 text-zinc-400 mt-0.5 shrink-0" />
                          <div className="min-w-0">
                            <div className="text-xs text-zinc-900 dark:text-white truncate">
                              <span className="font-medium">{m.authorName}</span> in{' '}
                              {nodeMap.get(m.nodeId)?.title || 'Branch'}
                            </div>
                            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                              {m.body}
                            </p>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}

                  {decisionSuggestions.length > 0 && (
                    <div className="space-y-1">
                      <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                        Decisions
                      </div>
                      {decisionSuggestions.map((d) => (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => {
                            onJumpToNode(d.spaceId, d.nodeId);
                            onClose();
                          }}
                          className="w-full flex items-start gap-2.5 px-2.5 py-2 rounded-lg hover:bg-zinc-100 dark:hover:bg-white/8 text-left transition-colors cursor-pointer"
                        >
                          <History className="w-3.5 h-3.5 text-zinc-400 mt-0.5 shrink-0" />
                          <div className="min-w-0">
                            <div className="text-xs text-zinc-900 dark:text-white truncate">
                              {nodeMap.get(d.nodeId)?.title || 'Item'} ·{' '}
                              <span className="capitalize">{d.toStatus}</span>
                            </div>
                            {d.reason && (
                              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                                &ldquo;{d.reason}&rdquo;
                              </p>
                            )}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Footer Hint */}
            <div className="px-4 py-2.5 border-t border-zinc-200 dark:border-white/10 bg-zinc-50/70 dark:bg-[#060608] flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400 shrink-0">
              <span>Press Enter for full Search &amp; AND/OR filters</span>
              <button
                type="button"
                onClick={() => {
                  onSubmitToSearchPage(query.trim());
                  onClose();
                }}
                className="font-medium text-[#E11D58] dark:text-[#FF4081] hover:underline cursor-pointer"
              >
                Open Search Page →
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
