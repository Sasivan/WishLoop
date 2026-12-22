import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Folder,
  Globe,
  History,
  Link2,
  MapPin,
  MessageSquare,
  RefreshCw,
  Search,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { DemoDirectoryProfile } from '../data/demoSeed';
import { searchUsersByUsername } from '../services/wishloopService';
import type {
  BranchMessage,
  CollectionItem,
  DecisionEvent,
  FriendRecord,
  FriendRequest,
  LoopNode,
  SpaceMember,
  UserMembership,
  UsernameRecord,
} from '../types/wishloop';
import {
  countActiveRules,
  EMPTY_FILTER_STATE,
  evaluateFilterState,
  type AdvancedFilterState,
} from '../utils/filterEngine';
import {
  sortItemsWithState,
  type SortFieldOption,
  type SortState,
} from '../utils/sortEngine';
import { formatPriceDisplay, formatTimestamp } from '../utils/urlSafety';
import { SmartImage } from './SmartImage';
import { DecisionStatusLabel, NodeTypeLabel } from './StatusIndicator';
import type { ProfileTarget } from './UserProfilePanel';
import { NotionFilterButton } from './ui/AdvancedFilterBar';
import { CustomSelect } from './ui/CustomSelect';
import { SortControlButton } from './ui/SortControlButton';

const SEARCH_SORT_FIELDS: readonly SortFieldOption<'title' | 'price' | 'date'>[] = [
  { id: 'title', label: 'Name / Title', type: 'text' },
  { id: 'price', label: 'Price', type: 'number' },
  { id: 'date', label: 'Date', type: 'date' },
];

interface SearchHistoryViewProps {
  initialQuery?: string;
  currentUserId: string;
  friends?: FriendRecord[];
  friendRequests?: FriendRequest[];
  demoUsers?: UsernameRecord[];
  demoProfiles?: Record<string, DemoDirectoryProfile>;
  memberships: UserMembership[];
  members: SpaceMember[];
  collections: CollectionItem[];
  nodes: LoopNode[];
  messages: BranchMessage[];
  decisions: DecisionEvent[];
  loading: boolean;
  onRefresh: () => void;
  onJumpToNode: (spaceId: string, nodeId: string) => void;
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

type SearchKind = 'all' | 'items' | 'conversations' | 'decisions' | 'people';

export function SearchHistoryView({
  initialQuery = '',
  currentUserId,
  friends = [],
  friendRequests = [],
  demoUsers,
  demoProfiles,
  memberships,
  members,
  collections,
  nodes,
  messages,
  decisions,
  loading,
  onRefresh,
  onJumpToNode,
  onAddFriend,
  onSendFriendRequest,
  onRespondFriendRequest,
  onCancelFriendRequest,
  onRemoveFriend,
  onOpenProfile,
}: SearchHistoryViewProps) {
  const [queryText, setQueryText] = useState(initialQuery);
  const [spaceFilter, setSpaceFilter] = useState('all');
  const [kindFilter, setKindFilter] = useState<SearchKind>('all');
  const [filterState, setFilterState] = useState<AdvancedFilterState>(EMPTY_FILTER_STATE);
  const [peopleResults, setPeopleResults] = useState<UsernameRecord[]>([]);
  const [peopleLoading, setPeopleLoading] = useState(false);
  const [friendBusyUid, setFriendBusyUid] = useState('');
  const [sortState, setSortState] = useState<SortState<'title' | 'price' | 'date'>>({
    field: 'title',
    direction: 'default',
  });

  useEffect(() => {
    setQueryText(initialQuery);
  }, [initialQuery]);

  const spaceNameMap = useMemo(
    () => new Map(memberships.map((m) => [m.spaceId, m.spaceName])),
    [memberships]
  );
  const collectionNameMap = useMemo(
    () => new Map(collections.map((c) => [c.id, c.title])),
    [collections]
  );
  const nodeMap = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const memberMap = useMemo(() => new Map(members.map((m) => [m.uid, m])), [members]);
  const friendUidSet = useMemo(() => new Set(friends.map((f) => f.uid)), [friends]);

  const term = queryText.trim().toLowerCase();
  const cleanUserQuery = queryText.trim().replace(/^@+/, '').toLowerCase();

  // Search database usernames & demo directory
  useEffect(() => {
    if (kindFilter !== 'all' && kindFilter !== 'people') {
      setPeopleResults([]);
      return;
    }

    let cancelled = false;

    if (demoUsers) {
      const matched = demoUsers
        .filter((u) => u.uid !== currentUserId)
        .filter((u) => {
          if (!cleanUserQuery) return true;
          const profile = demoProfiles?.[u.uid];
          return (
            u.usernameLower.includes(cleanUserQuery) ||
            u.displayName.toLowerCase().includes(cleanUserQuery) ||
            (profile?.headline || '').toLowerCase().includes(cleanUserQuery) ||
            (profile?.location || '').toLowerCase().includes(cleanUserQuery)
          );
        });
      setPeopleResults(matched);
      setPeopleLoading(false);
      return;
    }

    setPeopleLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await searchUsersByUsername(cleanUserQuery);
        if (!cancelled) {
          setPeopleResults(res.filter((u) => u.uid !== currentUserId));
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
  }, [kindFilter, demoUsers, demoProfiles, currentUserId, cleanUserQuery]);

  // Precompute per-user contribution counts across accessible spaces
  const contributionCountByUid = useMemo(() => {
    const map = new Map<string, { items: number; messages: number }>();
    for (const n of nodes) {
      const prev = map.get(n.sharerId) || { items: 0, messages: 0 };
      prev.items += 1;
      map.set(n.sharerId, prev);
    }
    for (const m of messages) {
      if (m.messageType === 'decision_event') continue;
      const prev = map.get(m.authorId) || { items: 0, messages: 0 };
      prev.messages += 1;
      map.set(m.authorId, prev);
    }
    return map;
  }, [nodes, messages]);

  const advancedFilteredNodes = useMemo(
    () => evaluateFilterState(nodes, filterState, { friendUids: friendUidSet }),
    [nodes, filterState, friendUidSet]
  );
  const advancedFilteredNodeIds = useMemo(
    () => new Set(advancedFilteredNodes.map((n) => n.id)),
    [advancedFilteredNodes]
  );

  const matchedNodes = useMemo(() => {
    if (kindFilter !== 'all' && kindFilter !== 'items') return [];
    const contentTerm = term.startsWith('@') ? term.slice(1) : term;
    const filtered = advancedFilteredNodes.filter((n) => {
      if (spaceFilter !== 'all' && n.spaceId !== spaceFilter) return false;
      if (!contentTerm) return true;
      return (
        n.title.toLowerCase().includes(contentTerm) ||
        n.source.toLowerCase().includes(contentTerm) ||
        n.notes.toLowerCase().includes(contentTerm) ||
        n.sharerName.toLowerCase().includes(contentTerm) ||
        n.url.toLowerCase().includes(contentTerm) ||
        Object.values(n.specs || {}).some((v) => v.toLowerCase().includes(contentTerm))
      );
    });
    return sortItemsWithState(filtered, sortState, {
      title: { type: 'text', get: (n) => n.title },
      price: { type: 'number', get: (n) => n.price },
      date: { type: 'date', get: (n) => n.updatedAt || n.createdAt },
    });
  }, [advancedFilteredNodes, kindFilter, spaceFilter, term, sortState]);

  const activeRulesCount = useMemo(() => countActiveRules(filterState), [filterState]);

  const matchedMessages = useMemo(() => {
    if (kindFilter !== 'all' && kindFilter !== 'conversations') return [];
    const contentTerm = term.startsWith('@') ? term.slice(1) : term;
    const filtered = messages.filter((m) => {
      if (spaceFilter !== 'all' && m.spaceId !== spaceFilter) return false;
      if (activeRulesCount > 0 && !advancedFilteredNodeIds.has(m.nodeId)) {
        return false;
      }
      if (!contentTerm) return true;
      return (
        m.body.toLowerCase().includes(contentTerm) ||
        m.authorName.toLowerCase().includes(contentTerm)
      );
    });
    if (sortState.direction === 'default') return filtered;
    return sortItemsWithState(filtered, sortState, {
      title: { type: 'text', get: (m) => m.body || m.authorName },
      price: { type: 'number', get: (m) => nodeMap.get(m.nodeId)?.price },
      date: { type: 'date', get: (m) => m.createdAt },
    });
  }, [messages, kindFilter, spaceFilter, activeRulesCount, advancedFilteredNodeIds, term, sortState, nodeMap]);

  const matchedDecisions = useMemo(() => {
    if (kindFilter !== 'all' && kindFilter !== 'decisions') return [];
    const contentTerm = term.startsWith('@') ? term.slice(1) : term;
    const filtered = decisions.filter((d) => {
      if (spaceFilter !== 'all' && d.spaceId !== spaceFilter) return false;
      if (activeRulesCount > 0 && !advancedFilteredNodeIds.has(d.nodeId)) {
        return false;
      }
      if (!contentTerm) return true;
      const nodeTitle = nodeMap.get(d.nodeId)?.title || '';
      return (
        d.reason.toLowerCase().includes(contentTerm) ||
        d.actorName.toLowerCase().includes(contentTerm) ||
        d.toStatus.toLowerCase().includes(contentTerm) ||
        nodeTitle.toLowerCase().includes(contentTerm)
      );
    });
    if (sortState.direction === 'default') return filtered;
    return sortItemsWithState(filtered, sortState, {
      title: { type: 'text', get: (d) => nodeMap.get(d.nodeId)?.title || d.actorName },
      price: { type: 'number', get: (d) => nodeMap.get(d.nodeId)?.price },
      date: { type: 'date', get: (d) => d.createdAt },
    });
  }, [
    decisions,
    kindFilter,
    spaceFilter,
    activeRulesCount,
    advancedFilteredNodeIds,
    term,
    nodeMap,
    sortState,
  ]);

  const sortedPeopleResults = useMemo(() => {
    if (sortState.direction === 'default' || sortState.field === 'price') return peopleResults;
    return sortItemsWithState(peopleResults, sortState, {
      title: { type: 'text', get: (u) => u.displayName || u.username },
      price: { type: 'number', get: () => null },
      date: { type: 'date', get: (u) => u.createdAt },
    });
  }, [peopleResults, sortState]);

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

  const handleFriendAction = async (u: UsernameRecord) => {
    const isFriend = friendUidSet.has(u.uid);
    const outgoing = outgoingReqByUid.get(u.uid);
    setFriendBusyUid(u.uid);
    try {
      if (isFriend) {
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

  const totalResults =
    peopleResults.length + matchedNodes.length + matchedMessages.length + matchedDecisions.length;

  return (
    <div className="space-y-5">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-2.5">
          <h1 className="text-lg font-semibold text-zinc-900 dark:text-white tracking-tight">
            Search &amp; Directory
          </h1>
          <span className="font-mono text-xs text-zinc-400 tabular-nums">
            {totalResults} results
          </span>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          title="Sync index"
          aria-label="Sync index"
          className="w-8 h-8 rounded-lg border border-zinc-200 dark:border-white/12 bg-white dark:bg-[#080808] text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-white/5 disabled:opacity-50 flex items-center justify-center cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Unified Search + Single-Icon Notion Filter Toolbar */}
      <div className="bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl p-3">
        <div className="flex flex-wrap gap-2 items-center">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder="Search titles, @usernames, URLs, specs, comments..."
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
            {(['all', 'people', 'items', 'conversations', 'decisions'] as const).map((k) => (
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

          <SortControlButton
            state={sortState}
            fields={SEARCH_SORT_FIELDS}
            onChange={setSortState}
          />

          <NotionFilterButton
            value={filterState}
            onChange={setFilterState}
            members={members}
            collections={collections}
          />
        </div>
      </div>

      {/* Results */}
      <div className="space-y-6">
        {/* People Results */}
        {(kindFilter === 'all' || kindFilter === 'people') &&
          (sortedPeopleResults.length > 0 || peopleLoading) && (
            <section className="space-y-2.5">
              <h2 className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5" />
                  <span>People &amp; @Usernames ({sortedPeopleResults.length})</span>
                </span>
                {peopleLoading && <span className="text-[11px] font-normal">Searching directory...</span>}
              </h2>
              <div className="bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl divide-y divide-zinc-200 dark:divide-white/10">
                {sortedPeopleResults.map((u) => {
                  const isFriend = friendUidSet.has(u.uid);
                  const incoming = incomingReqByUid.get(u.uid);
                  const outgoing = outgoingReqByUid.get(u.uid);
                  const isMember = memberMap.has(u.uid);
                  const profile = demoProfiles?.[u.uid];
                  const stats = contributionCountByUid.get(u.uid);
                  const initial = (u.displayName || u.username || '?').charAt(0).toUpperCase();

                  return (
                    <div
                      key={u.uid}
                      role="button"
                      tabIndex={0}
                      onClick={() =>
                        onOpenProfile?.({
                          uid: u.uid,
                          username: u.username,
                          displayName: u.displayName || `@${u.username}`,
                          photoUrl: u.photoUrl,
                        })
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onOpenProfile?.({
                            uid: u.uid,
                            username: u.username,
                            displayName: u.displayName || `@${u.username}`,
                            photoUrl: u.photoUrl,
                          });
                        }
                      }}
                      className="px-4 py-3 hover:bg-zinc-50 dark:hover:bg-white/5 flex flex-wrap items-center justify-between gap-3 cursor-pointer"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <span className="w-9 h-9 rounded-full bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 flex items-center justify-center text-xs font-semibold shrink-0 mt-0.5">
                          {initial}
                        </span>
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-medium text-zinc-900 dark:text-white truncate">
                              {u.displayName || `@${u.username}`}
                            </span>
                            <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
                              @{u.username}
                            </span>
                            {isMember && (
                              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-white/10 text-zinc-600 dark:text-zinc-300">
                                In Space
                              </span>
                            )}
                          </div>
                          {profile?.headline && (
                            <p className="text-xs text-zinc-600 dark:text-zinc-300 truncate">
                              {profile.headline}
                            </p>
                          )}
                          <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-400">
                            {profile?.location && (
                              <span className="inline-flex items-center gap-1">
                                <MapPin className="w-3 h-3" />
                                <span>{profile.location}</span>
                              </span>
                            )}
                            {stats ? (
                              <span className="font-mono tabular-nums">
                                {stats.items} shared · {stats.messages} comments
                              </span>
                            ) : (
                              <span>WishLoop member</span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() =>
                            onOpenProfile?.({
                              uid: u.uid,
                              username: u.username,
                              displayName: u.displayName || `@${u.username}`,
                              photoUrl: u.photoUrl,
                            })
                          }
                          className="px-2.5 h-8 rounded-lg border border-zinc-200 dark:border-white/12 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10 cursor-pointer"
                        >
                          Profile
                        </button>

                        {incoming && onRespondFriendRequest ? (
                          <div className="inline-flex items-center gap-1">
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
                              className="inline-flex items-center gap-1 px-3 h-8 rounded-lg bg-[#FF2469] text-white text-xs font-medium hover:bg-[#E11D58] cursor-pointer disabled:opacity-50"
                            >
                              <Check className="w-3.5 h-3.5" />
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
                              className="px-2.5 h-8 rounded-lg border border-zinc-200 dark:border-white/15 text-xs text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10 cursor-pointer disabled:opacity-50"
                            >
                              Decline
                            </button>
                          </div>
                        ) : (
                          (onSendFriendRequest || onAddFriend || onRemoveFriend) && (
                            <button
                              type="button"
                              disabled={friendBusyUid === u.uid}
                              onClick={() => void handleFriendAction(u)}
                              className={`inline-flex items-center gap-1.5 px-3 h-8 rounded-lg text-xs font-medium cursor-pointer transition-colors disabled:opacity-50 ${
                                isFriend
                                  ? 'border border-zinc-200 dark:border-white/15 bg-zinc-50 dark:bg-white/8 text-zinc-700 dark:text-zinc-200 hover:border-red-300'
                                  : outgoing
                                  ? 'border border-amber-300/70 dark:border-amber-500/30 bg-amber-50/70 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300'
                                  : 'bg-[#FF2469] text-white hover:bg-[#E11D58]'
                              }`}
                            >
                              {isFriend ? (
                                <>
                                  <UserCheck className="w-3.5 h-3.5 text-[#FF2469]" />
                                  <span>Friend</span>
                                </>
                              ) : outgoing ? (
                                <>
                                  <Clock className="w-3.5 h-3.5" />
                                  <span>Pending</span>
                                </>
                              ) : (
                                <>
                                  <UserPlus className="w-3.5 h-3.5" />
                                  <span>Request</span>
                                </>
                              )}
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

        {/* Detailed Items & Branches */}
        {matchedNodes.length > 0 && (
          <section className="space-y-2.5">
            <h2 className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
              <Link2 className="w-3.5 h-3.5" />
              <span>Items &amp; Branches ({matchedNodes.length})</span>
            </h2>
            <div className="bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl divide-y divide-zinc-200 dark:divide-white/10">
              {matchedNodes.map((n) => {
                const folderName = n.collectionId ? collectionNameMap.get(n.collectionId) : '';
                const specPairs = Object.entries(n.specs || {}).slice(0, 3);
                return (
                  <div
                    key={n.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => onJumpToNode(n.spaceId, n.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onJumpToNode(n.spaceId, n.id);
                      }
                    }}
                    className="w-full text-left px-4 py-3 hover:bg-zinc-50 dark:hover:bg-white/5 flex items-start justify-between gap-3 cursor-pointer"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="w-12 h-12 rounded-lg overflow-hidden border border-zinc-200 dark:border-white/10 shrink-0 hidden sm:block">
                        <SmartImage
                          src={n.imageUrl}
                          alt={n.title}
                          source={n.source}
                          nodeType={n.nodeType}
                          className="w-full h-full"
                        />
                      </div>
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <NodeTypeLabel nodeType={n.nodeType} iconOnly />
                          <span className="text-zinc-500 dark:text-zinc-400">
                            {spaceNameMap.get(n.spaceId) || 'Space'}
                          </span>
                          {folderName && (
                            <span className="inline-flex items-center gap-1 text-zinc-400">
                              <Folder className="w-3 h-3" />
                              <span>{folderName}</span>
                            </span>
                          )}
                          {n.source && <span className="text-zinc-400">· {n.source}</span>}
                          {n.sharerName && (
                            <>
                              <span className="text-zinc-400">·</span>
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
                                }}
                                className="text-zinc-600 dark:text-zinc-300 hover:text-[#E11D58] dark:hover:text-[#FF4081] hover:underline cursor-pointer"
                              >
                                by {n.sharerName}
                              </button>
                            </>
                          )}
                        </div>

                        <div className="text-sm font-medium text-zinc-900 dark:text-white truncate">
                          {n.title}
                        </div>

                        {n.notes && (
                          <p className="text-xs text-zinc-500 dark:text-zinc-400 line-clamp-1">
                            {n.notes}
                          </p>
                        )}

                        {specPairs.length > 0 && (
                          <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                            {specPairs.map(([k, v]) => (
                              <span key={k}>
                                {k}: <span className="text-zinc-700 dark:text-zinc-300">{v}</span>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0 pt-0.5">
                      {n.price && (
                        <span className="font-mono text-xs text-zinc-700 dark:text-zinc-300 tabular-nums">
                          {formatPriceDisplay(n.price, n.currency)}
                        </span>
                      )}
                      <span className="hidden sm:inline-flex items-center gap-1 font-mono text-[11px] text-zinc-400 tabular-nums">
                        <MessageSquare className="w-3 h-3" />
                        {n.messageCount}
                      </span>
                      <DecisionStatusLabel status={n.decisionStatus} />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Discussions */}
        {matchedMessages.length > 0 && (
          <section className="space-y-2.5">
            <h2 className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
              <MessageSquare className="w-3.5 h-3.5" />
              <span>Discussions ({matchedMessages.length})</span>
            </h2>
            <div className="bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl divide-y divide-zinc-200 dark:divide-white/10">
              {matchedMessages.map((m) => (
                <div
                  key={m.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => onJumpToNode(m.spaceId, m.nodeId)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onJumpToNode(m.spaceId, m.nodeId);
                    }
                  }}
                  className="w-full text-left px-4 py-3 hover:bg-zinc-50 dark:hover:bg-white/5 space-y-1 cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                    <span>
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
                        }}
                        className="font-semibold text-zinc-800 dark:text-zinc-200 hover:text-[#E11D58] dark:hover:text-[#FF4081] hover:underline cursor-pointer"
                      >
                        {m.authorName}
                      </button>{' '}
                      in{' '}
                      <span className="font-medium text-zinc-700 dark:text-zinc-300">
                        {nodeMap.get(m.nodeId)?.title || 'Branch'}
                      </span>{' '}
                      · {spaceNameMap.get(m.spaceId) || 'Space'}
                    </span>
                    <span className="font-mono text-[11px]">{formatTimestamp(m.createdAt)}</span>
                  </div>
                  <p className="text-sm text-zinc-700 dark:text-zinc-300 line-clamp-2">{m.body}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Decisions */}
        {matchedDecisions.length > 0 && (
          <section className="space-y-2.5">
            <h2 className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
              <History className="w-3.5 h-3.5" />
              <span>Decisions ({matchedDecisions.length})</span>
            </h2>
            <div className="bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl divide-y divide-zinc-200 dark:divide-white/10">
              {matchedDecisions.map((d) => (
                <div
                  key={d.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => onJumpToNode(d.spaceId, d.nodeId)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onJumpToNode(d.spaceId, d.nodeId);
                    }
                  }}
                  className="w-full text-left px-4 py-3 hover:bg-zinc-50 dark:hover:bg-white/5 flex flex-wrap items-center justify-between gap-2 cursor-pointer"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="text-xs text-zinc-500 dark:text-zinc-400">
                      {spaceNameMap.get(d.spaceId) || 'Space'} ·{' '}
                      {nodeMap.get(d.nodeId)?.title || 'Item'}
                    </div>
                    <div className="text-sm text-zinc-900 dark:text-white">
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
                        }}
                        className="font-medium hover:text-[#E11D58] dark:hover:text-[#FF4081] hover:underline cursor-pointer"
                      >
                        {d.actorName}
                      </button>{' '}
                      moved to <span className="font-semibold capitalize">{d.toStatus}</span>
                      {d.reason ? ` — "${d.reason}"` : ''}
                    </div>
                  </div>
                  <span className="font-mono text-xs text-zinc-400 shrink-0">
                    {formatTimestamp(d.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

        {totalResults === 0 && !peopleLoading && (
          <div className="bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl p-10 text-center text-sm text-zinc-500 dark:text-zinc-400">
            No people, items, discussions, or decisions match your current search &amp; filter rules.
          </div>
        )}
      </div>
    </div>
  );
}
