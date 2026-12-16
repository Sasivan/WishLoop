import { useMemo } from 'react';
import {
  ArrowRight,
  Bell,
  CheckCircle2,
  Clock,
  HelpCircle,
  MessageSquare,
  RefreshCw,
} from 'lucide-react';
import type { BranchMessage, LoopNode, UserMembership } from '../types/wishloop';
import { formatTimestamp } from '../utils/urlSafety';
import { LiveWorkspaceCharts } from './LiveWorkspaceCharts';
import { DecisionStatusLabel } from './StatusIndicator';

interface InsightsViewProps {
  spaceNodes: LoopNode[];
  memberships: UserMembership[];
  globalNodes: LoopNode[];
  globalMessages: BranchMessage[];
  currentUserId: string;
  theme: 'light' | 'dark';
  loading?: boolean;
  onRefresh?: () => void;
  onJumpToNode: (spaceId: string, nodeId: string) => void;
}

export function InsightsView({
  spaceNodes,
  memberships,
  globalNodes,
  globalMessages,
  currentUserId,
  theme,
  loading = false,
  onRefresh,
  onJumpToNode,
}: InsightsViewProps) {
  const spaceNameMap = useMemo(
    () => new Map(memberships.map((m) => [m.spaceId, m.spaceName])),
    [memberships]
  );
  const nodeMap = useMemo(
    () => new Map(globalNodes.map((n) => [n.id, n])),
    [globalNodes]
  );

  // Metrics for current Space
  const stats = useMemo(() => {
    const total = spaceNodes.length;
    const finalized = spaceNodes.filter((n) => n.decisionStatus === 'finalized').length;
    const shortlisted = spaceNodes.filter(
      (n) => n.decisionStatus === 'shortlisted' || n.decisionStatus === 'selected'
    ).length;
    const messagesTotal = spaceNodes.reduce((acc, n) => acc + (n.messageCount || 0), 0);
    return { total, finalized, shortlisted, messagesTotal };
  }, [spaceNodes]);

  // Action Kanban Lanes across User Spaces
  const openRequests = useMemo(
    () =>
      globalMessages.filter(
        (m) =>
          m.messageType === 'request' &&
          !m.resolved &&
          (m.requestedFromId === 'all' ||
            m.requestedFromId === currentUserId ||
            m.authorId === currentUserId)
      ),
    [globalMessages, currentUserId]
  );

  const nodeRequests = useMemo(
    () =>
      globalNodes.filter(
        (n) =>
          n.needsResponseFrom &&
          (n.needsResponseFrom === 'all' || n.needsResponseFrom === currentUserId) &&
          !openRequests.some((r) => r.nodeId === n.id)
      ),
    [globalNodes, currentUserId, openRequests]
  );

  const pendingDecisions = useMemo(
    () =>
      globalNodes.filter(
        (n) =>
          n.nodeType === 'loop' &&
          (n.decisionStatus === 'exploring' || n.decisionStatus === 'shortlisted')
      ),
    [globalNodes]
  );

  const reminders = useMemo(
    () =>
      globalNodes
        .filter((n) => Boolean(n.reminderAt))
        .sort((a, b) => a.reminderAt.localeCompare(b.reminderAt)),
    [globalNodes]
  );

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-zinc-900 dark:text-white tracking-tight">
            Insights &amp; Action Kanban
          </h1>
        </div>
        {onRefresh && (
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 h-8 text-xs font-medium rounded-lg border border-zinc-200 dark:border-white/12 bg-white dark:bg-[#080808] text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-white/5 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Sync</span>
          </button>
        )}
      </div>

      {/* Monochrome Metric Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-zinc-200 dark:divide-white/10">
        <div className="p-4 space-y-1">
          <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
            Branches in Space
          </div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-zinc-900 dark:text-white">
            {stats.total}
          </div>
        </div>
        <div className="p-4 space-y-1">
          <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
            Shortlisted &amp; Selected
          </div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-zinc-900 dark:text-white">
            {stats.shortlisted}
          </div>
        </div>
        <div className="p-4 space-y-1">
          <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
            Finalized
          </div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-[#E11D58] dark:text-[#FF4081]">
            {stats.finalized}
          </div>
        </div>
        <div className="p-4 space-y-1">
          <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
            Discussion Messages
          </div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-zinc-900 dark:text-white">
            {stats.messagesTotal}
          </div>
        </div>
      </div>

      {/* Minimal Dual-Tone Charts */}
      <LiveWorkspaceCharts nodes={spaceNodes} theme={theme} />

      {/* Action Inbox Kanban Board */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            Action Board
          </h2>
          <span className="font-mono text-[11px] text-zinc-400 tabular-nums">
            {openRequests.length + nodeRequests.length + pendingDecisions.length + reminders.length}{' '}
            items
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
          {/* Column 1: Needs Response */}
          <section className="bg-zinc-100/60 dark:bg-[#050507] border border-zinc-200 dark:border-white/10 rounded-xl p-3.5 space-y-3">
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2 text-xs font-semibold text-zinc-900 dark:text-white">
                <HelpCircle className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400" />
                <span>Needs Response</span>
              </div>
              <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
                {openRequests.length + nodeRequests.length}
              </span>
            </div>

            {openRequests.length === 0 && nodeRequests.length === 0 ? (
              <div className="py-8 text-center text-xs text-zinc-400 dark:text-zinc-500">
                All caught up
              </div>
            ) : (
              <div className="space-y-2">
                {openRequests.map((req) => {
                  const targetNode = nodeMap.get(req.nodeId);
                  return (
                    <button
                      key={req.id}
                      type="button"
                      onClick={() => onJumpToNode(req.spaceId, req.nodeId)}
                      className="w-full text-left p-3 rounded-lg bg-white dark:bg-[#0B0B0E] border border-zinc-200/90 dark:border-white/10 hover:border-zinc-300 dark:hover:border-white/25 transition-colors space-y-1.5 cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-400 dark:text-zinc-500">
                        <span className="truncate">{spaceNameMap.get(req.spaceId) || 'Space'}</span>
                        <span className="font-mono shrink-0">{formatTimestamp(req.createdAt)}</span>
                      </div>
                      <div className="text-xs font-semibold text-zinc-900 dark:text-white truncate">
                        {targetNode?.title || 'Branch thread'}
                      </div>
                      <p className="text-xs text-zinc-600 dark:text-zinc-400 line-clamp-2">
                        {req.authorName}: {req.body}
                      </p>
                    </button>
                  );
                })}
                {nodeRequests.map((nr) => (
                  <button
                    key={nr.id}
                    type="button"
                    onClick={() => onJumpToNode(nr.spaceId, nr.id)}
                    className="w-full text-left p-3 rounded-lg bg-white dark:bg-[#0B0B0E] border border-zinc-200/90 dark:border-white/10 hover:border-zinc-300 dark:hover:border-white/25 transition-colors space-y-1 cursor-pointer"
                  >
                    <div className="text-[11px] text-zinc-400 truncate">
                      {spaceNameMap.get(nr.spaceId) || 'Space'}
                    </div>
                    <div className="text-xs font-semibold text-zinc-900 dark:text-white truncate">
                      {nr.title}
                    </div>
                    <div className="text-[11px] text-[#E11D58] dark:text-[#FF4081]">
                      Awaiting your review
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Column 2: Pending Loop Decisions */}
          <section className="bg-zinc-100/60 dark:bg-[#050507] border border-zinc-200 dark:border-white/10 rounded-xl p-3.5 space-y-3">
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2 text-xs font-semibold text-zinc-900 dark:text-white">
                <CheckCircle2 className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400" />
                <span>Pending Decisions</span>
              </div>
              <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
                {pendingDecisions.length}
              </span>
            </div>

            {pendingDecisions.length === 0 ? (
              <div className="py-8 text-center text-xs text-zinc-400 dark:text-zinc-500">
                No pending Loops
              </div>
            ) : (
              <div className="space-y-2">
                {pendingDecisions.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onJumpToNode(item.spaceId, item.id)}
                    className="w-full text-left p-3 rounded-lg bg-white dark:bg-[#0B0B0E] border border-zinc-200/90 dark:border-white/10 hover:border-zinc-300 dark:hover:border-white/25 transition-colors space-y-1.5 cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-400 dark:text-zinc-500">
                      <span className="truncate">{spaceNameMap.get(item.spaceId) || 'Space'}</span>
                      <DecisionStatusLabel status={item.decisionStatus} iconOnly />
                    </div>
                    <div className="text-xs font-semibold text-zinc-900 dark:text-white truncate">
                      {item.title}
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                        <MessageSquare className="w-3 h-3" />
                        {item.messageCount}
                      </span>
                      <span className="inline-flex items-center gap-1 text-zinc-700 dark:text-zinc-300 font-medium">
                        Open <ArrowRight className="w-3 h-3" />
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Column 3: Reminders */}
          <section className="bg-zinc-100/60 dark:bg-[#050507] border border-zinc-200 dark:border-white/10 rounded-xl p-3.5 space-y-3">
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2 text-xs font-semibold text-zinc-900 dark:text-white">
                <Bell className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400" />
                <span>Reminders</span>
              </div>
              <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
                {reminders.length}
              </span>
            </div>

            {reminders.length === 0 ? (
              <div className="py-8 text-center text-xs text-zinc-400 dark:text-zinc-500">
                No reminders set
              </div>
            ) : (
              <div className="space-y-2">
                {reminders.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onJumpToNode(item.spaceId, item.id)}
                    className="w-full text-left p-3 rounded-lg bg-white dark:bg-[#0B0B0E] border border-zinc-200/90 dark:border-white/10 hover:border-zinc-300 dark:hover:border-white/25 transition-colors space-y-1.5 cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-zinc-400 dark:text-zinc-500 truncate">
                        {spaceNameMap.get(item.spaceId) || 'Space'}
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono text-zinc-600 dark:text-zinc-300 shrink-0">
                        <Clock className="w-3 h-3" />
                        {item.reminderAt}
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-zinc-900 dark:text-white truncate">
                      {item.title}
                    </div>
                    <DecisionStatusLabel status={item.decisionStatus} />
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
