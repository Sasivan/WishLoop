import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Check,
  Clock,
  History,
  MessageSquare,
  Search,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { searchUsersByUsername } from '../services/wishloopService';
import type {
  BranchMessage,
  DecisionEvent,
  FriendRecord,
  FriendRequest,
  LoopNode,
  SpaceMember,
  UserMembership,
  UsernameRecord,
} from '../types/wishloop';
import { formatPriceDisplay } from '../utils/urlSafety';
import { DecisionStatusLabel, NodeTypeLabel } from './StatusIndicator';
import type { ProfileTarget } from './UserProfilePanel';

interface SearchQuickModalProps {
  open: boolean;
  initialQuery?: string;
  currentUserId: string;
  friends?: FriendRecord[];
  friendRequests?: FriendRequest[];
  demoUsers?: UsernameRecord[];
  members?: SpaceMember[];
  memberships: UserMembership[];
  nodes: LoopNode[];
  messages: BranchMessage[];
  decisions: DecisionEvent[];
  onClose: () => void;
  onJumpToNode: (spaceId: string, nodeId: string) => void;
  onSubmitToSearchPage: (query: string) => void;
  onAddFriend?: (record: UsernameRecord) => Promise<void> | void;
  onSendFriendRequest?: (record: UsernameRecord) => Promise<void> | void;
  onRespondFriendRequest?: (
    req: FriendRequest,
    decision: 'accepted' | 'declined'
  ) => Promise<void> | void;
  onCancelFriendRequest?: (requestId: string) => Promise<void> | void;
  onRemoveFriend?: (friendUid: string) => Promise<void> | void;
  onOpenProfile?: (target: ProfileTarget) => void;
}

export function SearchQuickModal({
  open,
  initialQuery = '',
  currentUserId,
  friends = [],
  friendRequests = [],
  demoUsers,
  members = [],
  memberships,
  nodes,
  messages,
  decisions,
  onClose,
  onJumpToNode,
  onSubmitToSearchPage,
  onAddFriend,
  onSendFriendRequest,
  onRespondFriendRequest,
  onCancelFriendRequest,
  onRemoveFriend,
  onOpenProfile,
}: SearchQuickModalProps) {
  const [query, setQuery] = useState(initialQuery);
  const [peopleResults, setPeopleResults] = useState<UsernameRecord[]>([]);
  const [peopleLoading, setPeopleLoading] = useState(false);
  const [friendBusyUid, setFriendBusyUid] = useState('');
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

  const cleanUserQuery = query.trim().replace(/^@+/, '').toLowerCase();

  // Live or demo user lookup
  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    if (demoUsers) {
      const filtered = demoUsers
        .filter((u) => u.uid !== currentUserId)
        .filter(
          (u) =>
            !cleanUserQuery ||
            u.usernameLower.includes(cleanUserQuery) ||
            u.displayName.toLowerCase().includes(cleanUserQuery)
        )
        .slice(0, 4);
      setPeopleResults(filtered);
      setPeopleLoading(false);
      return;
    }

    setPeopleLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await searchUsersByUsername(cleanUserQuery);
        if (!cancelled) {
          setPeopleResults(res.filter((u) => u.uid !== currentUserId).slice(0, 4));
        }
      } catch {
        if (!cancelled) setPeopleResults([]);
      } finally {
        if (!cancelled) setPeopleLoading(false);
      }
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, demoUsers, currentUserId, cleanUserQuery]);

  const spaceNameMap = useMemo(
    () => new Map(memberships.map((m) => [m.spaceId, m.spaceName])),
    [memberships]
  );
  const nodeMap = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const memberMap = useMemo(() => new Map(members.map((m) => [m.uid, m])), [members]);
  const friendUidSet = useMemo(() => new Set(friends.map((f) => f.uid)), [friends]);

  const term = query.trim().toLowerCase();
  const contentTerm = term.startsWith('@') ? term.slice(1) : term;

  const itemSuggestions = useMemo(() => {
    if (!contentTerm) return nodes.slice(0, 4);
    return nodes
      .filter(
        (n) =>
          n.title.toLowerCase().includes(contentTerm) ||
          n.source.toLowerCase().includes(contentTerm) ||
          n.notes.toLowerCase().includes(contentTerm) ||
          n.sharerName.toLowerCase().includes(contentTerm) ||
          Object.values(n.specs || {}).some((v) => v.toLowerCase().includes(contentTerm))
      )
      .slice(0, 5);
  }, [nodes, contentTerm]);

  const messageSuggestions = useMemo(() => {
    if (!contentTerm) return [];
    return messages
      .filter(
        (m) =>
          m.body.toLowerCase().includes(contentTerm) ||
          m.authorName.toLowerCase().includes(contentTerm)
      )
      .slice(0, 3);
  }, [messages, contentTerm]);

  const decisionSuggestions = useMemo(() => {
    if (!contentTerm) return [];
    return decisions
      .filter(
        (d) =>
          d.reason.toLowerCase().includes(contentTerm) ||
          d.actorName.toLowerCase().includes(contentTerm) ||
          d.toStatus.toLowerCase().includes(contentTerm) ||
          (nodeMap.get(d.nodeId)?.title || '').toLowerCase().includes(contentTerm)
      )
      .slice(0, 3);
  }, [decisions, contentTerm, nodeMap]);

  const incomingReqByUid = useMemo(() => {
    const map = new Map<string, FriendRequest>();
    for (const r of friendRequests) {
      if (r.status === 'pending' && r.toUid === currentUserId) {
        map.set(r.fromUid, r);
      }
    }
    return map;
  }, [friendRequests, currentUserId]);

  const outgoingReqByUid = useMemo(() => {
    const map = new Map<string, FriendRequest>();
    for (const r of friendRequests) {
      if (r.status === 'pending' && r.fromUid === currentUserId) {
        map.set(r.toUid, r);
      }
    }
    return map;
  }, [friendRequests, currentUserId]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSubmitToSearchPage(query.trim());
    onClose();
  };

  const handleFriendAction = async (u: UsernameRecord) => {
    const isAlreadyFriend = friendUidSet.has(u.uid);
    const outgoing = outgoingReqByUid.get(u.uid);
    setFriendBusyUid(u.uid);
    try {
      if (isAlreadyFriend) {
        await onRemoveFriend?.(u.uid);
      } else if (outgoing) {
        await onCancelFriendRequest?.(outgoing.id);
      } else if (onSendFriendRequest) {
        await onSendFriendRequest(u);
      } else if (onAddFriend) {
        await onAddFriend(u);
      }
    } finally {
      setFriendBusyUid('');
    }
  };

  const hasAnyMatches =
    peopleResults.length > 0 ||
    itemSuggestions.length > 0 ||
    messageSuggestions.length > 0 ||
    decisionSuggestions.length > 0;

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
                placeholder="Search items, @usernames, threads, decisions..."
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
              {!hasAnyMatches && !peopleLoading ? (
                <div className="py-10 text-center text-xs text-zinc-500 dark:text-zinc-400">
                  No instant matches. Press <kbd className="font-mono">Enter</kbd> to open full
                  search &amp; AND/OR filters.
                </div>
              ) : (
                <>
                  {/* People / @usernames */}
                  {(peopleResults.length > 0 || peopleLoading) && (
                    <div className="space-y-1">
                      <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400 flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5">
                          <Users className="w-3 h-3" />
                          <span>{cleanUserQuery ? 'People (@username)' : 'Suggested People'}</span>
                        </span>
                        {peopleLoading && <span className="font-normal">Looking up...</span>}
                      </div>

                      {peopleResults.map((u) => {
                        const isFriend = friendUidSet.has(u.uid);
                        const incoming = incomingReqByUid.get(u.uid);
                        const outgoing = outgoingReqByUid.get(u.uid);
                        const initial = (u.displayName || u.username || '?').charAt(0).toUpperCase();
                        return (
                          <div
                            key={u.uid}
                            role="button"
                            tabIndex={0}
                            onClick={() => {
                              onOpenProfile?.({
                                uid: u.uid,
                                username: u.username,
                                displayName: u.displayName || `@${u.username}`,
                                photoUrl: u.photoUrl,
                              });
                              onClose();
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                onOpenProfile?.({
                                  uid: u.uid,
                                  username: u.username,
                                  displayName: u.displayName || `@${u.username}`,
                                  photoUrl: u.photoUrl,
                                });
                                onClose();
                              }
                            }}
                            className="w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-lg hover:bg-zinc-100 dark:hover:bg-white/8 text-left transition-colors cursor-pointer"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="w-7 h-7 rounded-full bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 flex items-center justify-center text-xs font-semibold shrink-0">
                                {initial}
                              </span>
                              <div className="min-w-0">
                                <div className="text-xs font-medium text-zinc-900 dark:text-white truncate">
                                  {u.displayName || `@${u.username}`}
                                </div>
                                <div className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                                  @{u.username}
                                </div>
                              </div>
                            </div>

                            {incoming && onRespondFriendRequest ? (
                              <div
                                className="flex items-center gap-1 shrink-0"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  disabled={friendBusyUid === u.uid}
                                  onClick={async () => {
                                    setFriendBusyUid(u.uid);
                                    try {
                                      await onRespondFriendRequest(incoming, 'accepted');
                                    } finally {
                                      setFriendBusyUid('');
                                    }
                                  }}
                                  className="inline-flex items-center gap-1 px-2 h-7 rounded-md bg-[#FF2469] text-white text-[11px] font-medium hover:bg-[#E11D58] cursor-pointer disabled:opacity-50"
                                >
                                  <Check className="w-3 h-3" />
                                  <span>Accept</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={friendBusyUid === u.uid}
                                  onClick={async () => {
                                    setFriendBusyUid(u.uid);
                                    try {
                                      await onRespondFriendRequest(incoming, 'declined');
                                    } finally {
                                      setFriendBusyUid('');
                                    }
                                  }}
                                  title="Decline request"
                                  aria-label="Decline request"
                                  className="w-7 h-7 rounded-md border border-zinc-200 dark:border-white/15 flex items-center justify-center text-zinc-400 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                            ) : (
                              (onSendFriendRequest || onAddFriend || onRemoveFriend) && (
                                <button
                                  type="button"
                                  disabled={friendBusyUid === u.uid}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void handleFriendAction(u);
                                  }}
                                  title={
                                    isFriend
                                      ? 'Connected friend (click to remove)'
                                      : outgoing
                                      ? 'Pending approval (click to cancel)'
                                      : 'Send friend request'
                                  }
                                  className={`inline-flex items-center gap-1 px-2.5 h-7 rounded-md text-[11px] font-medium shrink-0 cursor-pointer transition-colors disabled:opacity-50 ${
                                    isFriend
                                      ? 'border border-zinc-200 dark:border-white/12 text-zinc-600 dark:text-zinc-300 bg-white dark:bg-white/5 hover:border-red-300'
                                      : outgoing
                                      ? 'border border-amber-300/70 dark:border-amber-500/30 bg-amber-50/70 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300'
                                      : 'bg-[#FF2469] text-white hover:bg-[#E11D58]'
                                  }`}
                                >
                                  {isFriend ? (
                                    <>
                                      <UserCheck className="w-3 h-3 text-[#FF2469]" />
                                      <span>Friend</span>
                                    </>
                                  ) : outgoing ? (
                                    <>
                                      <Clock className="w-3 h-3" />
                                      <span>Pending</span>
                                    </>
                                  ) : (
                                    <>
                                      <UserPlus className="w-3 h-3" />
                                      <span>Request</span>
                                    </>
                                  )}
                                </button>
                              )
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {itemSuggestions.length > 0 && (
                    <div className="space-y-1">
                      <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                        {contentTerm ? 'Matching Items' : 'Recent Items'}
                      </div>
                      {itemSuggestions.map((n) => (
                        <div
                          key={n.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => {
                            onJumpToNode(n.spaceId, n.id);
                            onClose();
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              onJumpToNode(n.spaceId, n.id);
                              onClose();
                            }
                          }}
                          className="w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-lg hover:bg-zinc-100 dark:hover:bg-white/8 text-left transition-colors cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <NodeTypeLabel nodeType={n.nodeType} iconOnly />
                            <div className="min-w-0">
                              <div className="text-xs font-medium text-zinc-900 dark:text-white truncate">
                                {n.title}
                              </div>
                              <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate flex items-center gap-1">
                                <span>{spaceNameMap.get(n.spaceId) || 'Space'}</span>
                                {n.source && <span>· {n.source}</span>}
                                {n.sharerName && (
                                  <>
                                    <span>·</span>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        const mem = memberMap.get(n.sharerId);
                                        onOpenProfile?.({
                                          uid: n.sharerId,
                                          displayName: n.sharerName,
                                          photoUrl: mem?.photoUrl,
                                        });
                                        onClose();
                                      }}
                                      className="hover:text-[#E11D58] dark:hover:text-[#FF4081] hover:underline cursor-pointer"
                                    >
                                      {n.sharerName}
                                    </button>
                                  </>
                                )}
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
                        </div>
                      ))}
                    </div>
                  )}

                  {messageSuggestions.length > 0 && (
                    <div className="space-y-1">
                      <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                        Discussions
                      </div>
                      {messageSuggestions.map((m) => (
                        <div
                          key={m.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => {
                            onJumpToNode(m.spaceId, m.nodeId);
                            onClose();
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              onJumpToNode(m.spaceId, m.nodeId);
                              onClose();
                            }
                          }}
                          className="w-full flex items-start gap-2.5 px-2.5 py-2 rounded-lg hover:bg-zinc-100 dark:hover:bg-white/8 text-left transition-colors cursor-pointer"
                        >
                          <MessageSquare className="w-3.5 h-3.5 text-zinc-400 mt-0.5 shrink-0" />
                          <div className="min-w-0">
                            <div className="text-xs text-zinc-900 dark:text-white truncate">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const mem = memberMap.get(m.authorId);
                                  onOpenProfile?.({
                                    uid: m.authorId,
                                    displayName: m.authorName,
                                    photoUrl: mem?.photoUrl,
                                  });
                                  onClose();
                                }}
                                className="font-medium hover:text-[#E11D58] dark:hover:text-[#FF4081] hover:underline cursor-pointer"
                              >
                                {m.authorName}
                              </button>{' '}
                              in {nodeMap.get(m.nodeId)?.title || 'Branch'}
                            </div>
                            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                              {m.body}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {decisionSuggestions.length > 0 && (
                    <div className="space-y-1">
                      <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                        Decisions
                      </div>
                      {decisionSuggestions.map((d) => (
                        <div
                          key={d.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => {
                            onJumpToNode(d.spaceId, d.nodeId);
                            onClose();
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              onJumpToNode(d.spaceId, d.nodeId);
                              onClose();
                            }
                          }}
                          className="w-full flex items-start gap-2.5 px-2.5 py-2 rounded-lg hover:bg-zinc-100 dark:hover:bg-white/8 text-left transition-colors cursor-pointer"
                        >
                          <History className="w-3.5 h-3.5 text-zinc-400 mt-0.5 shrink-0" />
                          <div className="min-w-0">
                            <div className="text-xs text-zinc-900 dark:text-white truncate">
                              {nodeMap.get(d.nodeId)?.title || 'Item'} ·{' '}
                              <span className="capitalize">{d.toStatus}</span> ·{' '}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const mem = memberMap.get(d.actorId);
                                  onOpenProfile?.({
                                    uid: d.actorId,
                                    displayName: d.actorName,
                                    photoUrl: mem?.photoUrl,
                                  });
                                  onClose();
                                }}
                                className="text-zinc-600 dark:text-zinc-300 hover:text-[#E11D58] hover:underline cursor-pointer"
                              >
                                {d.actorName}
                              </button>
                            </div>
                            {d.reason && (
                              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                                &ldquo;{d.reason}&rdquo;
                              </p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Footer Hint */}
            <div className="px-4 py-2.5 border-t border-zinc-200 dark:border-white/10 bg-zinc-50/70 dark:bg-[#060608] flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400 shrink-0">
              <span>Press Enter for detailed Search, People &amp; AND/OR filters</span>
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
