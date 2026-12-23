import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Check,
  CheckCheck,
  GitBranch,
  MessageSquarePlus,
  ShieldCheck,
  UserPlus,
  X,
} from 'lucide-react';
import type { FeedbackItem, FriendRequest, LoopNode } from '../../types/wishloop';
import { formatTimestamp } from '../../utils/urlSafety';
import { UserAvatar } from './UserAvatar';

type NotifFilter = 'all' | 'invites' | 'updates';

interface NotificationMenuProps {
  userId?: string;
  incomingFriendRequests?: FriendRequest[];
  pendingNodes?: LoopNode[];
  myFeedback?: FeedbackItem[];
  adminFeedback?: FeedbackItem[];
  isAdmin?: boolean;
  onRespondFriendRequest?: (req: FriendRequest, decision: 'accepted' | 'declined') => Promise<void>;
  onJumpToNode?: (spaceId: string, nodeId: string) => void;
  onOpenFeedback?: (tab: 'send' | 'mine' | 'admin') => void;
  onOpenPeople?: () => void;
}

interface ReadState {
  ids: Record<string, true>;
}

function readStorageKey(uid: string): string {
  return `wishloop_notif_read_v1_${uid}`;
}

function loadReadIds(uid: string): Record<string, true> {
  if (!uid) return {};
  try {
    const raw = localStorage.getItem(readStorageKey(uid));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as ReadState;
    return parsed?.ids && typeof parsed.ids === 'object' ? parsed.ids : {};
  } catch {
    return {};
  }
}

function saveReadIds(uid: string, ids: Record<string, true>): void {
  if (!uid) return;
  try {
    localStorage.setItem(readStorageKey(uid), JSON.stringify({ ids }));
  } catch {
    // ignore storage errors
  }
}

interface NotificationEntry {
  id: string;
  group: 'invites' | 'updates';
  title: string;
  description: string;
  timeLabel: string;
  kind: 'friend_request' | 'pending_node' | 'admin_feedback' | 'feedback_reply';
  friendRequest?: FriendRequest;
  node?: LoopNode;
  feedback?: FeedbackItem;
}

export function NotificationMenu({
  userId = '',
  incomingFriendRequests = [],
  pendingNodes = [],
  myFeedback = [],
  adminFeedback = [],
  isAdmin = false,
  onRespondFriendRequest,
  onJumpToNode,
  onOpenFeedback,
  onOpenPeople,
}: NotificationMenuProps) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<NotifFilter>('all');
  const [readIds, setReadIds] = useState<Record<string, true>>(() => loadReadIds(userId));
  const [busyReqId, setBusyReqId] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setReadIds(loadReadIds(userId));
  }, [userId]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const entries = useMemo<NotificationEntry[]>(() => {
    const list: NotificationEntry[] = [];

    for (const req of incomingFriendRequests) {
      if (req.status !== 'pending') continue;
      list.push({
        id: `fr:${req.id}`,
        group: 'invites',
        kind: 'friend_request',
        title: `${req.fromDisplayName} sent a friend invite`,
        description: `@${req.fromUsername} wants to connect with you.`,
        timeLabel: formatTimestamp(req.createdAt),
        friendRequest: req,
      });
    }

    if (isAdmin) {
      for (const fb of adminFeedback) {
        if (fb.status !== 'open') continue;
        list.push({
          id: `admfb:${fb.id}`,
          group: 'updates',
          kind: 'admin_feedback',
          title: `New feedback: ${fb.subject}`,
          description: `${fb.authorName} · ${fb.category}`,
          timeLabel: formatTimestamp(fb.createdAt),
          feedback: fb,
        });
      }
    }

    for (const fb of myFeedback) {
      if (fb.status === 'open' && !fb.adminNote) continue;
      const version = fb.updatedAt ? String(fb.updatedAt.seconds || 0) : fb.status;
      list.push({
        id: `myfb:${fb.id}:${version}`,
        group: 'updates',
        kind: 'feedback_reply',
        title: `Feedback ${fb.status}: ${fb.subject}`,
        description: fb.adminNote || `Status updated to ${fb.status}.`,
        timeLabel: formatTimestamp(fb.updatedAt || fb.createdAt),
        feedback: fb,
      });
    }

    for (const node of pendingNodes.slice(0, 12)) {
      list.push({
        id: `node:${node.id}:${node.pendingRequestCount || 0}`,
        group: 'updates',
        kind: 'pending_node',
        title: node.title,
        description:
          node.pendingRequestCount > 0
            ? `${node.pendingRequestCount} pending request${node.pendingRequestCount === 1 ? '' : 's'}`
            : 'Response requested in thread',
        timeLabel: formatTimestamp(node.updatedAt),
        node,
      });
    }

    return list;
  }, [incomingFriendRequests, isAdmin, adminFeedback, myFeedback, pendingNodes]);

  const unreadCount = useMemo(
    () => entries.filter((e) => e.kind === 'friend_request' || !readIds[e.id]).length,
    [entries, readIds]
  );

  const visibleEntries = useMemo(() => {
    if (filter === 'all') return entries;
    return entries.filter((e) => e.group === filter);
  }, [entries, filter]);

  const markRead = (id: string) => {
    if (readIds[id]) return;
    const next = { ...readIds, [id]: true as const };
    setReadIds(next);
    saveReadIds(userId, next);
  };

  const markAllRead = () => {
    const next: Record<string, true> = { ...readIds };
    for (const e of entries) {
      if (e.kind !== 'friend_request') next[e.id] = true;
    }
    setReadIds(next);
    saveReadIds(userId, next);
  };

  const handleFriendDecision = async (req: FriendRequest, decision: 'accepted' | 'declined') => {
    if (!onRespondFriendRequest) return;
    setBusyReqId(req.id);
    try {
      await onRespondFriendRequest(req, decision);
    } finally {
      setBusyReqId(null);
    }
  };

  const inviteCount = entries.filter((e) => e.group === 'invites').length;
  const updateCount = entries.filter((e) => e.group === 'updates').length;

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'}
        title="Notifications"
        aria-expanded={open}
        className={`relative w-9 h-9 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
          open
            ? 'border-[#FF2469] bg-rose-50/70 text-[#E11D58] dark:bg-[#FF2469]/15 dark:text-[#FF4081]'
            : 'border-zinc-200 dark:border-white/12 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10'
        }`}
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#FF2469] text-white text-[9px] font-bold font-mono flex items-center justify-center leading-none shadow-sm">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Notifications"
          className="absolute right-0 mt-2 w-80 sm:w-96 rounded-xl border border-zinc-200 dark:border-white/12 bg-white dark:bg-[#0B0B0E] shadow-2xl overflow-hidden z-50"
        >
          {/* Header */}
          <div className="px-4 py-3 border-b border-zinc-200 dark:border-white/10 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-zinc-900 dark:text-white">
              Notifications
            </span>
            {entries.some((e) => e.kind !== 'friend_request' && !readIds[e.id]) && (
              <button
                type="button"
                onClick={markAllRead}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#E11D58] dark:text-[#FF4081] hover:underline cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>Mark all read</span>
              </button>
            )}
          </div>

          {/* Filter Tabs */}
          <div className="px-3 py-2 border-b border-zinc-100 dark:border-white/8 flex items-center gap-1">
            {(
              [
                { id: 'all', label: 'All', count: entries.length },
                { id: 'invites', label: 'Invites', count: inviteCount },
                { id: 'updates', label: 'Updates', count: updateCount },
              ] as const
            ).map((t) => {
              const active = filter === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setFilter(t.id)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-zinc-900 text-white dark:bg-white/15 dark:text-white'
                      : 'text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/10'
                  }`}
                >
                  {t.label}
                  {t.count > 0 && <span className="ml-1 font-mono opacity-70">{t.count}</span>}
                </button>
              );
            })}
          </div>

          {/* List */}
          <div className="max-h-80 overflow-y-auto divide-y divide-zinc-100 dark:divide-white/8 saasto-scrollbar">
            {visibleEntries.length === 0 ? (
              <div className="py-10 px-4 text-center space-y-1.5">
                <Bell className="w-6 h-6 text-zinc-300 dark:text-zinc-600 mx-auto" />
                <p className="text-xs font-medium text-zinc-600 dark:text-zinc-300">
                  You&apos;re all caught up
                </p>
                <p className="text-[11px] text-zinc-400">
                  Friend invites, feedback responses, and system updates appear here.
                </p>
              </div>
            ) : (
              visibleEntries.map((entry) => {
                const isUnread = entry.kind === 'friend_request' || !readIds[entry.id];

                if (entry.kind === 'friend_request' && entry.friendRequest) {
                  const req = entry.friendRequest;
                  const busy = busyReqId === req.id;
                  return (
                    <div
                      key={entry.id}
                      className="p-3.5 bg-rose-50/40 dark:bg-[#FF2469]/[0.06] space-y-2.5"
                    >
                      <div className="flex items-start gap-2.5">
                        <UserAvatar
                          name={req.fromDisplayName}
                          photoUrl={req.fromPhotoUrl}
                          size="sm"
                          shape="circle"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-zinc-900 dark:text-white leading-snug">
                            {entry.title}
                          </div>
                          <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                            {entry.description}
                          </div>
                        </div>
                        <UserPlus className="w-3.5 h-3.5 text-[#FF2469] shrink-0 mt-0.5" />
                      </div>
                      <div className="flex items-center justify-between gap-2 pl-9">
                        <span className="text-[10px] font-mono text-zinc-400">
                          {entry.timeLabel}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleFriendDecision(req, 'declined')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-zinc-200 dark:border-white/15 text-[11px] font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10 disabled:opacity-60 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                            Decline
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleFriendDecision(req, 'accepted')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#FF2469] hover:bg-[#E11D58] text-white text-[11px] font-semibold disabled:opacity-60 cursor-pointer"
                          >
                            <Check className="w-3 h-3" />
                            Accept
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                }

                const Icon =
                  entry.kind === 'admin_feedback'
                    ? ShieldCheck
                    : entry.kind === 'feedback_reply'
                    ? MessageSquarePlus
                    : GitBranch;

                return (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => {
                      markRead(entry.id);
                      setOpen(false);
                      if (entry.kind === 'admin_feedback') {
                        onOpenFeedback?.('admin');
                      } else if (entry.kind === 'feedback_reply') {
                        onOpenFeedback?.('mine');
                      } else if (entry.node) {
                        onJumpToNode?.(entry.node.spaceId, entry.node.id);
                      }
                    }}
                    className={`w-full text-left p-3.5 flex items-start gap-2.5 hover:bg-zinc-50 dark:hover:bg-white/[0.04] transition-colors cursor-pointer ${
                      isUnread ? 'bg-rose-50/30 dark:bg-[#FF2469]/[0.04]' : ''
                    }`}
                  >
                    <div className="w-7 h-7 rounded-lg bg-zinc-100 dark:bg-white/10 text-[#E11D58] dark:text-[#FF4081] flex items-center justify-center shrink-0 mt-0.5">
                      <Icon className="w-3.5 h-3.5" />
                    </div>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-medium text-zinc-900 dark:text-white line-clamp-1">
                          {entry.title}
                        </span>
                        {isUnread && (
                          <span className="w-1.5 h-1.5 rounded-full bg-[#FF2469] shrink-0 mt-1.5" />
                        )}
                      </div>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 line-clamp-2">
                        {entry.description}
                      </p>
                      <span className="block text-[10px] font-mono text-zinc-400">
                        {entry.timeLabel}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Footer shortcut */}
          {(onOpenPeople || onOpenFeedback) && (
            <div className="px-3 py-2 border-t border-zinc-200 dark:border-white/10 flex items-center justify-between text-[11px]">
              {onOpenPeople ? (
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onOpenPeople();
                  }}
                  className="text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white cursor-pointer"
                >
                  People &amp; invites
                </button>
              ) : (
                <span />
              )}
              {onOpenFeedback && (
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onOpenFeedback(isAdmin ? 'admin' : 'send');
                  }}
                  className="text-[#E11D58] dark:text-[#FF4081] hover:underline font-medium cursor-pointer"
                >
                  {isAdmin ? 'Admin feedback' : 'Send feedback'}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
