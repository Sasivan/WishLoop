import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Copy,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Globe,
  Link2,
  Loader2,
  Lock,
  MessageSquare,
  Search,
  Share2,
  Trash2,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { User } from '../firebase';
import {
  applyVisibilityMutationPlan,
  claimUsername,
  getUserPublicUsername,
  postBranchMessage,
  removeFriend,
  removeSpaceMember,
  resolveBranchRequest,
  searchUsersByUsername,
  shareSpaceWithFriend,
  subscribeNodeThread,
  subscribeUserFriends,
  updateCollectionDetails,
  updateMemberRole,
  updateNodeDecision,
  updateNodeVisibility,
  updateSpaceDetails,
} from '../services/wishloopService';
import type {
  BranchMessage,
  CollectionItem,
  DecisionEvent,
  DecisionStatus,
  FriendRecord,
  FriendRequest,
  LoopNode,
  MemberRole,
  MessageType,
  NodeType,
  Space,
  SpaceInvite,
  SpaceMember,
  SpaceVisibility,
  UsernameRecord,
} from '../types/wishloop';
import {
  EMPTY_FILTER_STATE,
  evaluateFilterState,
  type AdvancedFilterState,
} from '../utils/filterEngine';
import {
  buildVisibilityMutationPlan,
  collectDescendantTargets,
  resolveCollectionVisibility,
  resolveNodeVisibility,
  type ResolvedVisibility,
  type VisibilityOptions,
} from '../utils/visibility';
import { formatPriceDisplay } from '../utils/urlSafety';
import { toUserFacingError } from '../utils/safeErrors.ts';
import { DiscussionPane } from './DiscussionPane';
import { DecisionStatusLabel, NodeTypeLabel } from './StatusIndicator';
import type { ProfileTarget } from './UserProfilePanel';
import { VisibilityControl, type ShareablePerson } from './VisibilityControl';
import { NotionFilterButton } from './ui/AdvancedFilterBar';
import { CustomSelect } from './ui/CustomSelect';

export interface MembersDemoAdapter {
  invites: SpaceInvite[];
  friends: FriendRecord[];
  messagesByNode: Record<string, BranchMessage[]>;
  decisionsByNode: Record<string, DecisionEvent[]>;
  onRemoveFriend: (friendUid: string) => void;
  onShareToFriend: (friend: FriendRecord, role: 'editor' | 'viewer') => void;
  onToggleVisibility: (
    visibility: SpaceVisibility,
    sharedWithUids?: string[],
    options?: VisibilityOptions
  ) => void;
  onChangeFolderVisibility?: (
    collectionId: string,
    visibility: SpaceVisibility,
    sharedWithUids?: string[],
    options?: VisibilityOptions
  ) => void;
  onCreateInvite: (role: 'editor' | 'viewer', invitedEmail: string) => SpaceInvite;
  onRevokeInvite: (code: string) => void;
  onUpdateMemberRole: (memberUid: string, role: 'editor' | 'viewer') => void;
  onRemoveMember: (memberUid: string) => void;
}

interface SharePageViewProps {
  space: Space;
  members: SpaceMember[];
  collections: CollectionItem[];
  nodes?: LoopNode[];
  nodesCount: number;
  focusedNodeId?: string | null;
  currentUser:
    | User
    | { uid: string; displayName?: string | null; email?: string | null; username?: string };
  userRole: MemberRole;
  canEdit: boolean;
  demoAdapter?: MembersDemoAdapter;
  demoDirectoryUsers?: UsernameRecord[];
  friendRequests?: FriendRequest[];
  shareablePeople?: ShareablePerson[];
  onSendFriendRequest?: (record: UsernameRecord) => Promise<void> | void;
  onRespondFriendRequest?: (
    req: FriendRequest,
    decision: 'accepted' | 'declined'
  ) => Promise<void> | void;
  onCancelFriendRequest?: (requestId: string) => Promise<void> | void;
  onChangeFolderVisibility?: (
    collectionId: string,
    visibility: SpaceVisibility,
    sharedWithUids?: string[],
    options?: VisibilityOptions
  ) => Promise<void> | void;
  onChangeNodeVisibility?: (
    nodeId: string,
    visibility: SpaceVisibility,
    sharedWithUids?: string[],
    options?: VisibilityOptions
  ) => Promise<void> | void;
  onShareLink: () => void;
  onCreateFolder: () => void;
  onCreatePublicFolder?: () => void;
  onOpenSearchPopup?: () => void;
  onOpenProfile?: (target: ProfileTarget) => void;
  onJumpToWorkspaceNode?: (spaceId: string, nodeId: string) => void;
  onAddChildNode?: (nodeType: NodeType, parent: LoopNode) => void;
  onEditNodeDetails?: (node: LoopNode) => void;
  onDecisionChange?: (node: LoopNode, toStatus: DecisionStatus, reason: string) => Promise<void>;
  onPostMessage?: (
    node: LoopNode,
    payload: {
      body: string;
      messageType: MessageType;
      replyTo?: BranchMessage | null;
      requestedFromId?: string;
      requestedFromName?: string;
    }
  ) => Promise<void>;
  onResolveRequest?: (node: LoopNode, messageId: string) => Promise<void>;
}

interface RightWallPerson {
  uid: string;
  name: string;
  role?: string;
  photoUrl?: string;
}

function FirstLetterAvatar({
  person,
  highlight = false,
  size = 'md',
  onClick,
}: {
  person: RightWallPerson;
  highlight?: boolean;
  size?: 'sm' | 'md';
  onClick?: () => void;
}) {
  const letter = (person.name.trim().charAt(0) || '?').toUpperCase();
  const dims = size === 'sm' ? 'w-6 h-6 text-[11px]' : 'w-7 h-7 text-xs';
  const classes = `${dims} rounded-full inline-flex items-center justify-center font-semibold shrink-0 border transition-transform ${
    highlight
      ? 'bg-[#FF2469] text-white border-[#FF2469]'
      : 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 border-white dark:border-[#080808]'
  } ${onClick ? 'hover:scale-110 hover:z-10 cursor-pointer' : ''}`;

  if (onClick) {
    return (
      <button
        type="button"
        title={`${person.name}${person.role ? ` (${person.role})` : ''}`}
        aria-label={`View ${person.name} profile`}
        onClick={(e) => {
          e.stopPropagation();
          onClick();
        }}
        className={classes}
      >
        {letter}
      </button>
    );
  }

  return (
    <span title={person.name} className={classes}>
      {letter}
    </span>
  );
}

function RightWallAvatarStack({
  people,
  onOpenProfile,
  size = 'md',
}: {
  people: RightWallPerson[];
  onOpenProfile?: (target: ProfileTarget) => void;
  size?: 'sm' | 'md';
}) {
  if (people.length === 0) return null;
  const visible = people.slice(0, 3);
  const extra = Math.max(0, people.length - 3);
  return (
    <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
      <div className="flex items-center -space-x-1.5">
        {visible.map((p, idx) => (
          <FirstLetterAvatar
            key={p.uid}
            person={p}
            size={size}
            highlight={idx === 0 && p.role === 'owner'}
            onClick={
              onOpenProfile
                ? () =>
                    onOpenProfile({
                      uid: p.uid,
                      displayName: p.name,
                      photoUrl: p.photoUrl,
                    })
                : undefined
            }
          />
        ))}
      </div>
      {extra > 0 && (
        <span
          title={people
            .slice(3)
            .map((p) => p.name)
            .join(', ')}
          className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums pl-0.5"
        >
          +{extra}
        </span>
      )}
    </div>
  );
}

export function SharePageView({
  space,
  members,
  collections,
  nodes = [],
  nodesCount,
  focusedNodeId = null,
  currentUser,
  userRole,
  canEdit,
  demoAdapter,
  demoDirectoryUsers,
  friendRequests = [],
  shareablePeople,
  onSendFriendRequest,
  onRespondFriendRequest,
  onCancelFriendRequest,
  onChangeFolderVisibility,
  onChangeNodeVisibility,
  onShareLink,
  onCreateFolder,
  onCreatePublicFolder,
  onOpenSearchPopup,
  onOpenProfile,
  onJumpToWorkspaceNode,
  onAddChildNode,
  onEditNodeDetails,
  onDecisionChange,
  onPostMessage,
  onResolveRequest,
}: SharePageViewProps) {
  const [friends, setFriends] = useState<FriendRecord[]>([]);
  const [friendRoles, setFriendRoles] = useState<Record<string, 'editor' | 'viewer'>>({});
  const [sharingUid, setSharingUid] = useState('');
  const [peopleTab, setPeopleTab] = useState<'friends' | 'requests' | 'discover'>('friends');
  const [discoverQuery, setDiscoverQuery] = useState('');
  const [discoverResults, setDiscoverResults] = useState<UsernameRecord[]>([]);
  const [discoverLoading, setDiscoverLoading] = useState(false);
  const [discoverError, setDiscoverError] = useState('');
  const [peopleBusyKey, setPeopleBusyKey] = useState('');

  const [myUsername, setMyUsername] = useState(
    'username' in currentUser && currentUser.username ? currentUser.username : ''
  );
  const [claimHandle, setClaimHandle] = useState('');
  const [claimingHandle, setClaimingHandle] = useState(false);

  const [linkPopoverOpen, setLinkPopoverOpen] = useState(false);
  const linkPopoverRef = useRef<HTMLDivElement | null>(null);
  const [friendsWidth, setFriendsWidth] = useState(360);
  const isResizingShareRef = useRef(false);

  const [copiedHeaderLink, setCopiedHeaderLink] = useState(false);
  const [error, setError] = useState('');
  const [optimisticSpaceVis, setOptimisticSpaceVis] = useState<SpaceVisibility>(space.visibility);
  const [optimisticSpaceSharedUids, setOptimisticSpaceSharedUids] = useState<string[]>(
    space.sharedWithUids || []
  );
  const [optimisticFolderVis, setOptimisticFolderVis] = useState<
    Record<string, { visibility: SpaceVisibility; sharedWithUids: string[] }>
  >({});
  const [optimisticNodeVis, setOptimisticNodeVis] = useState<
    Record<string, { visibility: SpaceVisibility; sharedWithUids: string[] }>
  >({});

  useEffect(() => {
    setOptimisticSpaceVis(space.visibility);
  }, [space.visibility]);

  useEffect(() => {
    setOptimisticSpaceSharedUids(space.sharedWithUids || []);
  }, [space.sharedWithUids]);

  useEffect(() => {
    setOptimisticFolderVis({});
  }, [collections]);

  useEffect(() => {
    setOptimisticNodeVis({});
  }, [nodes]);

  // Right-wall Shared Structure state
  const [shareFilterState, setShareFilterState] = useState<AdvancedFilterState>(EMPTY_FILTER_STATE);
  const [collapsedFolders, setCollapsedFolders] = useState<Record<string, boolean>>({});
  const [collapsedNodes, setCollapsedNodes] = useState<Record<string, boolean>>({});
  const focusedRowRef = useRef<HTMLDivElement | null>(null);

  // Same-Page Conversation Popup Modal state
  const [popupNodeId, setPopupNodeId] = useState<string | null>(null);
  const [liveMessages, setLiveMessages] = useState<BranchMessage[]>([]);
  const [liveDecisions, setLiveDecisions] = useState<DecisionEvent[]>([]);

  const isOwner = userRole === 'owner';

  // Auto-expand and scroll to focused node when navigating from Conversation Share Popover
  useEffect(() => {
    if (!focusedNodeId) return;
    const targetNode = nodes.find((n) => n.id === focusedNodeId);
    if (!targetNode) return;
    const folderKey = targetNode.collectionId || '__unfiled__';
    setCollapsedFolders((prev) => ({ ...prev, [folderKey]: false }));
    const timer = window.setTimeout(() => {
      focusedRowRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 120);
    return () => window.clearTimeout(timer);
  }, [focusedNodeId, nodes]);

  // Load current user's public username in live mode
  useEffect(() => {
    if (demoAdapter) {
      setMyUsername('username' in currentUser && currentUser.username ? currentUser.username : '');
      return;
    }
    void getUserPublicUsername(currentUser.uid).then(setMyUsername);
  }, [demoAdapter, currentUser]);

  // Load friends
  useEffect(() => {
    if (demoAdapter) {
      setFriends(demoAdapter.friends);
      return;
    }
    return subscribeUserFriends(currentUser.uid, setFriends);
  }, [demoAdapter, currentUser.uid]);

  // Discover people search (reuses searchUsersByUsername in live mode or demo directory in demo mode)
  useEffect(() => {
    if (peopleTab !== 'discover') return;
    let cancelled = false;
    const clean = discoverQuery.trim().replace(/^@+/, '').toLowerCase();

    if (demoDirectoryUsers) {
      const list = demoDirectoryUsers
        .filter((u) => u.uid !== currentUser.uid)
        .filter(
          (u) =>
            !clean ||
            u.usernameLower.includes(clean) ||
            u.displayName.toLowerCase().includes(clean)
        )
        .slice(0, 20);
      setDiscoverResults(list);
      setDiscoverError('');
      setDiscoverLoading(false);
      return;
    }

    if (demoAdapter) {
      setDiscoverResults([]);
      setDiscoverError('');
      setDiscoverLoading(false);
      return;
    }

    if (!clean) {
      setDiscoverResults([]);
      setDiscoverError('');
      setDiscoverLoading(false);
      return;
    }

    setDiscoverLoading(true);
    setDiscoverError('');
    const timer = window.setTimeout(async () => {
      try {
        const res = await searchUsersByUsername(clean);
        if (!cancelled) {
          setDiscoverResults(res.filter((u) => u.uid !== currentUser.uid));
        }
      } catch (err) {
        if (!cancelled) {
          setDiscoverResults([]);
          setDiscoverError(toUserFacingError(err, 'Search failed.'));
        }
      } finally {
        if (!cancelled) setDiscoverLoading(false);
      }
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [peopleTab, discoverQuery, demoDirectoryUsers, demoAdapter, currentUser.uid]);

  const incomingRequests = useMemo(
    () => friendRequests.filter((r) => r.status === 'pending' && r.toUid === currentUser.uid),
    [friendRequests, currentUser.uid]
  );
  const outgoingRequests = useMemo(
    () => friendRequests.filter((r) => r.status === 'pending' && r.fromUid === currentUser.uid),
    [friendRequests, currentUser.uid]
  );
  const totalPendingCount = incomingRequests.length + outgoingRequests.length;

  const runPeopleAction = async (key: string, action?: () => Promise<void> | void) => {
    if (!action) return;
    setPeopleBusyKey(key);
    setError('');
    try {
      await action();
    } catch (err) {
      setError(toUserFacingError(err, 'Action failed.'));
    } finally {
      setPeopleBusyKey('');
    }
  };

  useEffect(() => {
    if (!linkPopoverOpen) return;
    const onDown = (e: MouseEvent) => {
      if (linkPopoverRef.current && !linkPopoverRef.current.contains(e.target as Node)) {
        setLinkPopoverOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [linkPopoverOpen]);

  const handleShareResizeStart = (e: React.MouseEvent) => {
    e.preventDefault();
    isResizingShareRef.current = true;
    const startX = e.clientX;
    const startWidth = friendsWidth;
    const onMove = (me: MouseEvent) => {
      if (!isResizingShareRef.current) return;
      const delta = startX - me.clientX;
      const next = Math.max(280, Math.min(520, startWidth + delta));
      setFriendsWidth(next);
    };
    const onUp = () => {
      isResizingShareRef.current = false;
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  };

  // Subscribe to node thread when same-page conversation popup is open in Live mode
  useEffect(() => {
    if (!popupNodeId) {
      setLiveMessages([]);
      setLiveDecisions([]);
      return;
    }
    if (demoAdapter) return;
    return subscribeNodeThread(space.id, popupNodeId, setLiveMessages, setLiveDecisions);
  }, [demoAdapter, space.id, popupNodeId]);

  const memberMap = useMemo(() => new Map(members.map((m) => [m.uid, m])), [members]);
  const friendUidSet = useMemo(() => new Set(friends.map((f) => f.uid)), [friends]);
  const nonFriendMembers = useMemo(
    () => members.filter((m) => m.uid !== currentUser.uid && !friendUidSet.has(m.uid)),
    [members, currentUser.uid, friendUidSet]
  );

  const memberPeople = useMemo<RightWallPerson[]>(
    () =>
      members.map((m) => ({
        uid: m.uid,
        name: m.displayName,
        role: m.role,
        photoUrl: m.photoUrl,
      })),
    [members]
  );

  // Effective collections & nodes merging optimistic overrides so single-source resolver stays live
  const effectiveCollections = useMemo(
    () =>
      collections.map((c) => {
        const opt = optimisticFolderVis[c.id];
        return opt ? { ...c, visibility: opt.visibility, sharedWithUids: opt.sharedWithUids } : c;
      }),
    [collections, optimisticFolderVis]
  );

  const effectiveNodes = useMemo(
    () =>
      nodes.map((n) => {
        const opt = optimisticNodeVis[n.id];
        return opt ? { ...n, visibility: opt.visibility, sharedWithUids: opt.sharedWithUids } : n;
      }),
    [nodes, optimisticNodeVis]
  );

  const filteredTreeNodes = useMemo(
    () => evaluateFilterState(effectiveNodes, shareFilterState, { friendUids: friendUidSet }),
    [effectiveNodes, shareFilterState, friendUidSet]
  );

  const nodeMap = useMemo(() => new Map(effectiveNodes.map((n) => [n.id, n])), [effectiveNodes]);

  const resolvedShareablePeople = useMemo<ShareablePerson[]>(() => {
    if (shareablePeople && shareablePeople.length > 0) return shareablePeople;
    const map = new Map<string, ShareablePerson>();
    for (const m of members) {
      if (m.uid === currentUser.uid) continue;
      map.set(m.uid, {
        uid: m.uid,
        displayName: m.displayName,
        photoUrl: m.photoUrl,
        role: m.role,
      });
    }
    for (const f of friends) {
      if (f.uid === currentUser.uid) continue;
      if (!map.has(f.uid)) {
        map.set(f.uid, {
          uid: f.uid,
          displayName: f.displayName,
          username: f.username,
          photoUrl: f.photoUrl,
        });
      }
    }
    return Array.from(map.values());
  }, [shareablePeople, members, friends, currentUser.uid]);

  const personDirectoryMap = useMemo(() => {
    const map = new Map<string, RightWallPerson>();
    for (const m of members) {
      map.set(m.uid, { uid: m.uid, name: m.displayName, role: m.role, photoUrl: m.photoUrl });
    }
    for (const p of resolvedShareablePeople) {
      if (!map.has(p.uid)) {
        map.set(p.uid, { uid: p.uid, name: p.displayName, role: p.role, photoUrl: p.photoUrl });
      }
    }
    for (const f of friends) {
      if (!map.has(f.uid)) {
        map.set(f.uid, { uid: f.uid, name: f.displayName, photoUrl: f.photoUrl });
      }
    }
    if (currentUser.uid && !map.has(currentUser.uid)) {
      map.set(currentUser.uid, {
        uid: currentUser.uid,
        name: ('displayName' in currentUser && currentUser.displayName) || 'You',
        role: userRole,
      });
    }
    return map;
  }, [members, resolvedShareablePeople, friends, currentUser, userRole]);

  // Folder groups for Shared Structure Tree (ordered depth-first for nested sub-folders/pages)
  const folderGroups = useMemo(() => {
    const groups: {
      id: string;
      title: string;
      occasion?: string;
      visibility: SpaceVisibility;
      sharedWithUids: string[];
      resolved: ResolvedVisibility | null;
      descendantSummary: { subfolders: number; items: number };
      collection?: CollectionItem;
      depth: number;
      items: LoopNode[];
    }[] = [];
    const collectionIds = new Set(effectiveCollections.map((c) => c.id));
    const childrenMap = new Map<string, CollectionItem[]>();
    const roots: CollectionItem[] = [];

    for (const col of effectiveCollections) {
      if (col.parentId && collectionIds.has(col.parentId) && col.parentId !== col.id) {
        const list = childrenMap.get(col.parentId) || [];
        list.push(col);
        childrenMap.set(col.parentId, list);
      } else {
        roots.push(col);
      }
    }

    const pushGroup = (col: CollectionItem, depth: number) => {
      const colItems = filteredTreeNodes.filter((n) => n.collectionId === col.id);
      const resolved = resolveCollectionVisibility(
        optimisticSpaceVis,
        effectiveCollections,
        col,
        space.name,
        optimisticSpaceSharedUids
      );
      const desc = collectDescendantTargets(col.id, effectiveCollections, effectiveNodes);
      groups.push({
        id: col.id,
        title: col.title,
        occasion: col.occasion,
        visibility: resolved.visibility,
        sharedWithUids: resolved.sharedWithUids,
        resolved,
        descendantSummary: {
          subfolders: desc.collectionIds.length,
          items: desc.nodeIds.length,
        },
        collection: col,
        depth,
        items: colItems,
      });
      const kids = childrenMap.get(col.id) || [];
      for (const child of kids) {
        pushGroup(child, depth + 1);
      }
    };

    for (const root of roots) {
      pushGroup(root, 0);
    }

    const unfiledItems = filteredTreeNodes.filter(
      (n) => !n.collectionId || !collectionIds.has(n.collectionId)
    );
    if (unfiledItems.length > 0 || groups.length === 0) {
      groups.push({
        id: '__unfiled__',
        title: 'General / Unfiled',
        visibility: optimisticSpaceVis,
        sharedWithUids: optimisticSpaceVis === 'shared' ? optimisticSpaceSharedUids : [],
        resolved: null,
        descendantSummary: { subfolders: 0, items: 0 },
        depth: 0,
        items: unfiledItems,
      });
    }

    return groups;
  }, [
    effectiveCollections,
    effectiveNodes,
    filteredTreeNodes,
    optimisticSpaceVis,
    optimisticSpaceSharedUids,
    space.name,
  ]);

  // Build people shown on the right wall strictly matching effective visibility:
  // - private => [] (only self, no people circle)
  // - public  => [] (one-side public showcase, no people circle)
  // - shared with specific UIDs => ONLY those selected people's circles
  // - shared with all Space members (empty UIDs) => Space collaborators
  const getRightWallPeopleForNodes = (
    _subset: LoopNode[],
    effectiveVis: SpaceVisibility = optimisticSpaceVis,
    sharedWithUids: string[] = [],
    _ownerFallbackUid = space.ownerId
  ): RightWallPerson[] => {
    if (effectiveVis === 'private' || effectiveVis === 'public') {
      return [];
    }

    const seen = new Set<string>();
    const list: RightWallPerson[] = [];

    const pushUid = (uid: string, fallbackName = 'Member') => {
      if (!uid || uid === space.ownerId || seen.has(uid)) return;
      seen.add(uid);
      const known = personDirectoryMap.get(uid);
      list.push(known || { uid, name: fallbackName });
    };

    if (sharedWithUids.length > 0) {
      for (const uid of sharedWithUids) {
        pushUid(uid, 'Friend');
      }
      return list;
    }

    for (const p of memberPeople) {
      pushUid(p.uid, p.name);
    }
    return list;
  };

  // Popup node & hierarchy inside Share Conversation Popup
  const popupNode = popupNodeId ? nodeMap.get(popupNodeId) || null : null;
  const popupAncestors = useMemo(() => {
    if (!popupNode) return [];
    const trail: LoopNode[] = [];
    let curParent = popupNode.parentId;
    let guard = 0;
    while (curParent && guard < 8) {
      const parent = nodeMap.get(curParent);
      if (!parent) break;
      trail.unshift(parent);
      curParent = parent.parentId;
      guard++;
    }
    return trail;
  }, [popupNode, nodeMap]);

  const popupChildren = useMemo(() => {
    if (!popupNode) return [];
    return nodes.filter((n) => n.parentId === popupNode.id);
  }, [popupNode, nodes]);

  const popupMessages = demoAdapter
    ? (popupNodeId && demoAdapter.messagesByNode[popupNodeId]) || []
    : liveMessages;
  const popupDecisions = demoAdapter
    ? (popupNodeId && demoAdapter.decisionsByNode[popupNodeId]) || []
    : liveDecisions;

  // Toggle all folders + collapsible item branches
  const allCollapsibleFolderIds = folderGroups.map((g) => g.id);
  const allFoldersCollapsed =
    allCollapsibleFolderIds.length > 0 &&
    allCollapsibleFolderIds.every((id) => Boolean(collapsedFolders[id]));

  const toggleAllStructure = () => {
    if (allFoldersCollapsed) {
      setCollapsedFolders({});
      setCollapsedNodes({});
    } else {
      const nextF: Record<string, boolean> = {};
      for (const id of allCollapsibleFolderIds) nextF[id] = true;
      setCollapsedFolders(nextF);
    }
  };

  const handleChangeVisibility = async (
    nextVis: SpaceVisibility,
    nextSharedUids: string[] = [],
    options?: VisibilityOptions
  ) => {
    if (!isOwner) return;
    const cleanUids = nextVis === 'shared' ? nextSharedUids : [];
    const prevUidsKey = [...optimisticSpaceSharedUids].sort().join(',');
    const nextUidsKey = [...cleanUids].sort().join(',');
    if (!options?.applyToChildren && nextVis === optimisticSpaceVis && prevUidsKey === nextUidsKey) {
      return;
    }
    const prevVis = optimisticSpaceVis;
    const prevUids = optimisticSpaceSharedUids;
    const prevFolderOverrides = optimisticFolderVis;
    const prevNodeOverrides = optimisticNodeVis;
    setError('');
    setOptimisticSpaceVis(nextVis);
    setOptimisticSpaceSharedUids(cleanUids);
    if (options?.applyToChildren) {
      const nextFolderMap = { ...optimisticFolderVis };
      const nextNodeMap = { ...optimisticNodeVis };
      for (const c of effectiveCollections) {
        nextFolderMap[c.id] = { visibility: nextVis, sharedWithUids: cleanUids };
      }
      for (const n of effectiveNodes) {
        nextNodeMap[n.id] = { visibility: nextVis, sharedWithUids: cleanUids };
      }
      setOptimisticFolderVis(nextFolderMap);
      setOptimisticNodeVis(nextNodeMap);
    }
    try {
      if (demoAdapter) {
        demoAdapter.onToggleVisibility(nextVis, cleanUids, options);
      } else if (options?.applyToChildren) {
        await applyVisibilityMutationPlan(space.id, space.ownerId, {
          ops: [
            { kind: 'space', id: space.id, visibility: nextVis, sharedWithUids: cleanUids },
            ...effectiveCollections.map((c) => ({
              kind: 'collection' as const,
              id: c.id,
              visibility: nextVis,
              sharedWithUids: cleanUids,
            })),
            ...effectiveNodes.map((n) => ({
              kind: 'node' as const,
              id: n.id,
              visibility: nextVis,
              sharedWithUids: cleanUids,
            })),
          ],
          newSpaceVisibility: nextVis,
          newSpaceSharedWithUids: cleanUids,
          widenedAncestorIds: [],
          pinnedSiblingIds: [],
          blockedBySpace: false,
        });
      } else {
        await updateSpaceDetails(space.id, currentUser.uid, {
          name: space.name,
          description: space.description,
          visibility: nextVis,
          sharedWithUids: cleanUids,
        });
      }
    } catch (err) {
      setOptimisticSpaceVis(prevVis);
      setOptimisticSpaceSharedUids(prevUids);
      setOptimisticFolderVis(prevFolderOverrides);
      setOptimisticNodeVis(prevNodeOverrides);
      setError(toUserFacingError(err, 'Failed to update visibility.'));
    }
  };

  const handleSetFolderVisibility = async (
    col: CollectionItem,
    nextVis: SpaceVisibility,
    nextSharedUids: string[],
    options?: VisibilityOptions
  ) => {
    if (!canEdit) return;
    setError('');
    const prevSpaceOverride = optimisticSpaceVis;
    const prevFolderOverrides = optimisticFolderVis;
    const prevNodeOverrides = optimisticNodeVis;
    const cleanUids = nextVis === 'shared' ? nextSharedUids : [];
    const prevSpaceUidsOverride = optimisticSpaceSharedUids;
    const plan = buildVisibilityMutationPlan({
      spaceId: space.id,
      spaceVisibility: optimisticSpaceVis,
      spaceSharedWithUids: optimisticSpaceSharedUids,
      collections: effectiveCollections,
      nodes: effectiveNodes,
      targetKind: 'collection',
      targetId: col.id,
      nextVisibility: nextVis,
      nextSharedWithUids: cleanUids,
      options,
      canWidenSpace: isOwner,
    });

    if (!plan.blockedBySpace) {
      if (plan.newSpaceVisibility) {
        setOptimisticSpaceVis(plan.newSpaceVisibility);
        setOptimisticSpaceSharedUids(
          plan.newSpaceVisibility === 'shared'
            ? plan.newSpaceSharedWithUids ?? optimisticSpaceSharedUids
            : []
        );
      }
      const nextFolderMap = { ...optimisticFolderVis };
      const nextNodeMap = { ...optimisticNodeVis };
      for (const op of plan.ops) {
        if (op.kind === 'collection') {
          nextFolderMap[op.id] = { visibility: op.visibility, sharedWithUids: op.sharedWithUids };
        } else if (op.kind === 'node') {
          nextNodeMap[op.id] = { visibility: op.visibility, sharedWithUids: op.sharedWithUids };
        }
      }
      setOptimisticFolderVis(nextFolderMap);
      setOptimisticNodeVis(nextNodeMap);
    }

    try {
      if (onChangeFolderVisibility) {
        await onChangeFolderVisibility(col.id, nextVis, cleanUids, options);
      } else if (demoAdapter) {
        demoAdapter.onChangeFolderVisibility?.(col.id, nextVis, cleanUids, options);
      } else {
        await updateCollectionDetails(space.id, col.id, {
          visibility: nextVis,
          sharedWithUids: cleanUids,
        });
      }
    } catch (err) {
      setOptimisticSpaceVis(prevSpaceOverride);
      setOptimisticSpaceSharedUids(prevSpaceUidsOverride);
      setOptimisticFolderVis(prevFolderOverrides);
      setOptimisticNodeVis(prevNodeOverrides);
      setError(toUserFacingError(err, 'Failed to update folder visibility.'));
    }
  };

  const handleClaimUsername = async (e: FormEvent) => {
    e.preventDefault();
    if (!claimHandle.trim() || demoAdapter) return;
    setError('');
    setClaimingHandle(true);
    try {
      const claimed = await claimUsername(currentUser as User, claimHandle);
      setMyUsername(claimed);
      setClaimHandle('');
    } catch (err) {
      setError(toUserFacingError(err, 'Could not set username.'));
    } finally {
      setClaimingHandle(false);
    }
  };

  const handleRemoveFriend = async (friendUid: string) => {
    setError('');
    try {
      if (demoAdapter) {
        demoAdapter.onRemoveFriend(friendUid);
      } else {
        await removeFriend(currentUser.uid, friendUid);
      }
    } catch (err) {
      setError(toUserFacingError(err, 'Could not remove friend.'));
    }
  };

  const handleShareWithFriend = async (friend: FriendRecord) => {
    if (!isOwner) return;
    setError('');
    const role = friendRoles[friend.uid] || 'editor';
    setSharingUid(friend.uid);
    try {
      if (demoAdapter) {
        demoAdapter.onShareToFriend(friend, role);
      } else {
        await shareSpaceWithFriend(space, friend, role);
      }
    } catch (err) {
      setError(toUserFacingError(err, 'Could not share Space.'));
    } finally {
      setSharingUid('');
    }
  };

  const handleRoleChange = async (memberUid: string, nextRole: 'editor' | 'viewer') => {
    setError('');
    try {
      if (demoAdapter) {
        demoAdapter.onUpdateMemberRole(memberUid, nextRole);
      } else {
        await updateMemberRole(space.id, memberUid, nextRole);
      }
    } catch (err) {
      setError(toUserFacingError(err, 'Failed to update role.'));
    }
  };

  const handleRemoveMember = async (memberUid: string) => {
    setError('');
    try {
      if (demoAdapter) {
        demoAdapter.onRemoveMember(memberUid);
      } else {
        await removeSpaceMember(space.id, memberUid);
      }
    } catch (err) {
      setError(toUserFacingError(err, 'Failed to remove member.'));
    }
  };

  const handleSetNodeVisibility = async (
    nodeId: string,
    nextVis: SpaceVisibility,
    nextSharedUids: string[] = [],
    options?: VisibilityOptions
  ) => {
    if (!canEdit) return;
    setError('');
    const prevSpaceOverride = optimisticSpaceVis;
    const prevFolderOverrides = optimisticFolderVis;
    const prevNodeOverrides = optimisticNodeVis;
    const cleanUids = nextVis === 'shared' ? nextSharedUids : [];
    const prevSpaceUidsOverride = optimisticSpaceSharedUids;
    const plan = buildVisibilityMutationPlan({
      spaceId: space.id,
      spaceVisibility: optimisticSpaceVis,
      spaceSharedWithUids: optimisticSpaceSharedUids,
      collections: effectiveCollections,
      nodes: effectiveNodes,
      targetKind: 'node',
      targetId: nodeId,
      nextVisibility: nextVis,
      nextSharedWithUids: cleanUids,
      options,
      canWidenSpace: isOwner,
    });

    if (!plan.blockedBySpace) {
      if (plan.newSpaceVisibility) {
        setOptimisticSpaceVis(plan.newSpaceVisibility);
        setOptimisticSpaceSharedUids(
          plan.newSpaceVisibility === 'shared'
            ? plan.newSpaceSharedWithUids ?? optimisticSpaceSharedUids
            : []
        );
      }
      const nextFolderMap = { ...optimisticFolderVis };
      const nextNodeMap = { ...optimisticNodeVis };
      for (const op of plan.ops) {
        if (op.kind === 'collection') {
          nextFolderMap[op.id] = { visibility: op.visibility, sharedWithUids: op.sharedWithUids };
        } else if (op.kind === 'node') {
          nextNodeMap[op.id] = { visibility: op.visibility, sharedWithUids: op.sharedWithUids };
        }
      }
      setOptimisticFolderVis(nextFolderMap);
      setOptimisticNodeVis(nextNodeMap);
    }

    try {
      if (onChangeNodeVisibility) {
        await onChangeNodeVisibility(nodeId, nextVis, cleanUids, options);
      } else if (!demoAdapter) {
        await updateNodeVisibility(space.id, nodeId, nextVis, cleanUids);
      }
    } catch (err) {
      setOptimisticSpaceVis(prevSpaceOverride);
      setOptimisticSpaceSharedUids(prevSpaceUidsOverride);
      setOptimisticFolderVis(prevFolderOverrides);
      setOptimisticNodeVis(prevNodeOverrides);
      setError(toUserFacingError(err, 'Failed to update item visibility.'));
    }
  };

  // Fallback Live handlers if parent doesn't supply custom ones
  const handlePopupPostMessage = async (
    targetNode: LoopNode,
    payload: {
      body: string;
      messageType: MessageType;
      replyTo?: BranchMessage | null;
      requestedFromId?: string;
      requestedFromName?: string;
    }
  ) => {
    if (onPostMessage) {
      await onPostMessage(targetNode, payload);
      return;
    }
    if (!demoAdapter) {
      await postBranchMessage(space.id, targetNode, currentUser as User, payload);
    }
  };

  const handlePopupDecisionChange = async (
    targetNode: LoopNode,
    toStatus: DecisionStatus,
    reason: string
  ) => {
    if (onDecisionChange) {
      await onDecisionChange(targetNode, toStatus, reason);
      return;
    }
    if (!demoAdapter) {
      await updateNodeDecision(space.id, targetNode, currentUser as User, toStatus, reason);
    }
  };

  const handlePopupResolveRequest = async (targetNode: LoopNode, messageId: string) => {
    if (onResolveRequest) {
      await onResolveRequest(targetNode, messageId);
      return;
    }
    if (!demoAdapter) {
      await resolveBranchRequest(space.id, targetNode, messageId);
    }
  };

  // Render recursive items inside a folder
  const renderFolderTreeItem = (
    item: LoopNode,
    childrenByParent: Map<string, LoopNode[]>,
    depth: number
  ) => {
    const kids = childrenByParent.get(item.id) || [];
    const hasKids = kids.length > 0;
    const isCollapsed = Boolean(collapsedNodes[item.id]);
    const effItem = effectiveNodes.find((n) => n.id === item.id) || item;
    const itemResolved = resolveNodeVisibility(
      optimisticSpaceVis,
      effectiveCollections,
      effItem,
      space.name,
      optimisticSpaceSharedUids
    );
    const people = getRightWallPeopleForNodes(
      [effItem, ...kids],
      itemResolved.visibility,
      itemResolved.sharedWithUids,
      effItem.sharerId
    );
    const priceStr = formatPriceDisplay(item.price, item.currency);
    const isFocused = focusedNodeId === item.id;

    return (
      <div key={item.id} className="space-y-0.5">
        <div
          ref={isFocused ? focusedRowRef : undefined}
          role="button"
          tabIndex={0}
          onClick={() => setPopupNodeId(item.id)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setPopupNodeId(item.id);
            }
          }}
          style={{ paddingLeft: `${depth * 18 + 8}px` }}
          className={`group py-2 pr-2.5 rounded-lg flex items-center justify-between gap-3 cursor-pointer transition-colors ${
            isFocused
              ? 'border border-[#FF2469] bg-rose-50/70 dark:bg-[#FF2469]/12'
              : 'hover:bg-zinc-50 dark:hover:bg-white/[0.04]'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {hasKids ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setCollapsedNodes((prev) => ({ ...prev, [item.id]: !isCollapsed }));
                }}
                aria-label={isCollapsed ? `Expand ${item.title}` : `Collapse ${item.title}`}
                className="w-5 h-5 rounded flex items-center justify-center text-zinc-400 hover:text-zinc-900 hover:bg-zinc-200/70 dark:hover:text-white dark:hover:bg-white/10 shrink-0 cursor-pointer"
              >
                {isCollapsed ? (
                  <ChevronRight className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            ) : (
              <span className="w-5 shrink-0" />
            )}

            <NodeTypeLabel nodeType={item.nodeType} iconOnly />

            <span className="text-xs font-medium text-zinc-900 dark:text-white truncate group-hover:text-[#E11D58] dark:group-hover:text-[#FF4081]">
              {item.title}
            </span>

            {priceStr && (
              <span className="hidden sm:inline font-mono text-[11px] text-zinc-400 tabular-nums shrink-0">
                {priceStr}
              </span>
            )}

            {item.messageCount > 0 && (
              <span className="hidden sm:inline-flex items-center gap-1 font-mono text-[11px] text-zinc-400 tabular-nums shrink-0">
                <MessageSquare className="w-3 h-3" />
                {item.messageCount}
              </span>
            )}

            <DecisionStatusLabel status={item.decisionStatus} iconOnly />
          </div>

          <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
            <VisibilityControl
              visibility={itemResolved.visibility}
              sharedWithUids={itemResolved.sharedWithUids}
              ownerUid={space.ownerId}
              lockedByParent={itemResolved.lockedByParent}
              lockedByLabel={itemResolved.lockedByLabel}
              constrainedByLabel={itemResolved.constrainedByLabel}
              constrainedByVisibility={itemResolved.constrainedByVisibility}
              ancestorCount={itemResolved.ancestorCollectionIds.length + 1}
              inheritedFromParent={itemResolved.inheritedFromParent}
              people={resolvedShareablePeople}
              canEdit={canEdit}
              size="xs"
              align="right"
              label={item.title}
              onChange={(vis, uids, opts) => void handleSetNodeVisibility(item.id, vis, uids, opts)}
            />
            <RightWallAvatarStack people={people} onOpenProfile={onOpenProfile} size="sm" />
          </div>
        </div>

        {hasKids && !isCollapsed && (
          <div className="space-y-0.5">
            {kids.map((kid) => renderFolderTreeItem(kid, childrenByParent, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Compact Header with Single Universal Access/Share Button */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <h1 className="text-lg font-semibold text-zinc-900 dark:text-white tracking-tight truncate">
            {space.name}
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <VisibilityControl
            visibility={optimisticSpaceVis}
            sharedWithUids={optimisticSpaceSharedUids}
            ownerUid={space.ownerId}
            descendantSummary={{
              subfolders: effectiveCollections.length,
              items: effectiveNodes.length,
            }}
            people={resolvedShareablePeople}
            canEdit={isOwner}
            size="sm"
            align="right"
            label={space.name}
            onChange={(vis, uids, opts) => handleChangeVisibility(vis, uids, opts)}
          />
          {/* Link icon button with small popup containing copy button and input */}
          <div ref={linkPopoverRef} className="relative">
            <button
              type="button"
              onClick={() => setLinkPopoverOpen((v) => !v)}
              title="Get shareable link"
              aria-label="Get shareable link"
              aria-expanded={linkPopoverOpen}
              className={`w-8 h-8 rounded-lg border flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                linkPopoverOpen
                  ? 'border-[#FF2469] bg-rose-50/70 dark:bg-[#FF2469]/15 text-[#E11D58] dark:text-[#FF4081]'
                  : 'border-zinc-200 dark:border-white/12 bg-white dark:bg-[#080808] text-zinc-700 dark:text-zinc-300 hover:border-zinc-300 dark:hover:border-white/20'
              }`}
            >
              <Link2 className="w-4 h-4" />
            </button>

            {linkPopoverOpen && (
              <div
                role="dialog"
                aria-label="Shareable link"
                className="absolute right-0 top-full mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0B0B0E] shadow-xl p-3 space-y-2 z-40"
              >
                <div className="flex items-center justify-between text-xs font-semibold text-zinc-900 dark:text-white">
                  <span>Share link</span>
                  <button
                    type="button"
                    onClick={() => setLinkPopoverOpen(false)}
                    aria-label="Close"
                    className="text-zinc-400 hover:text-zinc-700 dark:hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    readOnly
                    value={`${window.location.origin}/?space=${encodeURIComponent(space.id)}`}
                    className="flex-1 px-2.5 py-1.5 text-xs font-mono rounded-lg border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-[#080808] text-zinc-800 dark:text-zinc-200 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const url = `${window.location.origin}/?space=${encodeURIComponent(space.id)}`;
                      try {
                        await navigator.clipboard.writeText(url);
                        setCopiedHeaderLink(true);
                        setTimeout(() => setCopiedHeaderLink(false), 1800);
                      } catch {
                        onShareLink();
                      }
                    }}
                    className="px-2.5 py-1.5 text-xs font-medium rounded-lg bg-[#FF2469] text-white hover:bg-[#E11D58] flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    {copiedHeaderLink ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {error && (
        <div className="px-3.5 py-2.5 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/40 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* 2-Column Stretchable Layout: Structure on LEFT, Friends on RIGHT */}
      <div className="flex flex-col lg:flex-row items-stretch gap-5 lg:gap-0">
        {/* LEFT COLUMN: Full Collapsible Shared Tree */}
        <section className="flex-1 min-w-0 bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl p-5 space-y-4">
          {/* Header Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-zinc-100 dark:border-white/8">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">
                Shared Structure
              </h2>
              <span className="font-mono text-xs text-zinc-400 tabular-nums">
                {filteredTreeNodes.length}/{nodesCount}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <NotionFilterButton
                value={shareFilterState}
                onChange={setShareFilterState}
                members={members}
                collections={collections}
                align="right"
              />

              <button
                type="button"
                onClick={toggleAllStructure}
                title={allFoldersCollapsed ? 'Expand all folders' : 'Collapse all folders'}
                aria-label={allFoldersCollapsed ? 'Expand all folders' : 'Collapse all folders'}
                className="w-8 h-8 rounded-lg border border-zinc-200/80 dark:border-white/12 flex items-center justify-center text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                {allFoldersCollapsed ? (
                  <ChevronsUpDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronsDownUp className="w-3.5 h-3.5" />
                )}
              </button>

              {canEdit && (
                <button
                  type="button"
                  onClick={onCreateFolder}
                  title="New folder"
                  aria-label="New folder"
                  className="w-8 h-8 rounded-lg border border-zinc-200 dark:border-white/12 flex items-center justify-center text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-white/5 cursor-pointer"
                >
                  <FolderPlus className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Root Space Row */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3 px-3.5 py-3 rounded-xl bg-zinc-50/80 dark:bg-[#0C0C0E] border border-zinc-200/90 dark:border-white/10">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-7 h-7 rounded-lg bg-[#FF2469]/12 text-[#FF2469] flex items-center justify-center shrink-0">
                  <FolderOpen className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-zinc-900 dark:text-white truncate">
                    {space.name}
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 font-mono">
                    {(() => {
                      const spaceRecipientCount = new Set(
                        optimisticSpaceSharedUids.filter((uid) => uid && uid !== space.ownerId)
                      ).size;
                      const collaboratorCount = members.filter(
                        (m) => m.uid !== space.ownerId
                      ).length;
                      if (optimisticSpaceVis === 'private') {
                        return `${folderGroups.length} folders · Private (Only you)`;
                      }
                      if (optimisticSpaceVis === 'public') {
                        return `${folderGroups.length} folders · Public · ${members.length} members`;
                      }
                      if (spaceRecipientCount > 0) {
                        return `${folderGroups.length} folders · Shared with ${spaceRecipientCount}`;
                      }
                      return `${folderGroups.length} folders · ${collaboratorCount} collaborator${
                        collaboratorCount === 1 ? '' : 's'
                      }`;
                    })()}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <RightWallAvatarStack
                  people={getRightWallPeopleForNodes(
                    nodes,
                    optimisticSpaceVis,
                    optimisticSpaceVis === 'shared' ? optimisticSpaceSharedUids : [],
                    space.ownerId
                  )}
                  onOpenProfile={onOpenProfile}
                />
              </div>
            </div>

            {/* Nested Collapsible Folder + Recursive Item Tree */}
            <div className="ml-3.5 pl-4 border-l border-zinc-200 dark:border-white/12 space-y-2.5">
              {folderGroups
                .filter((folder) => {
                  const ancIds = folder.resolved?.ancestorCollectionIds || [];
                  return !ancIds.some((aid) => Boolean(collapsedFolders[aid]));
                })
                .map((folder) => {
                const isFolderCollapsed = Boolean(collapsedFolders[folder.id]);
                const folderSharedUids = folder.sharedWithUids;
                const folderPeople = getRightWallPeopleForNodes(
                  folder.items,
                  folder.visibility,
                  folderSharedUids,
                  folder.collection?.createdBy || space.ownerId
                );
                const folderNodeIds = new Set(folder.items.map((n) => n.id));
                const folderChildrenMap = new Map<string, LoopNode[]>();
                for (const n of folder.items) {
                  if (n.parentId && folderNodeIds.has(n.parentId)) {
                    const arr = folderChildrenMap.get(n.parentId) || [];
                    arr.push(n);
                    folderChildrenMap.set(n.parentId, arr);
                  }
                }
                const folderRoots = folder.items.filter(
                  (n) => !n.parentId || !folderNodeIds.has(n.parentId)
                );

                return (
                  <div
                    key={folder.id}
                    style={{ marginLeft: `${folder.depth * 18}px` }}
                    className="space-y-1"
                  >
                    {/* Folder / Page Header Row (no nested button tags) */}
                    <div className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg border border-zinc-200/80 dark:border-white/10 bg-zinc-50/40 dark:bg-white/[0.02] hover:border-zinc-300 dark:hover:border-white/20 transition-colors">
                      <button
                        type="button"
                        onClick={() =>
                          setCollapsedFolders((prev) => ({
                            ...prev,
                            [folder.id]: !isFolderCollapsed,
                          }))
                        }
                        className="flex-1 flex items-center gap-2 min-w-0 text-left cursor-pointer"
                      >
                        {isFolderCollapsed ? (
                          <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-zinc-400 shrink-0" />
                        )}
                        {folder.collection?.kind === 'page' ? (
                          <FileText className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                        ) : (
                          <Folder className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                        )}
                        <span className="text-xs font-semibold text-zinc-900 dark:text-white truncate">
                          {folder.title}
                        </span>
                        {folder.occasion && (
                          <span className="hidden sm:inline text-[11px] text-zinc-400 truncate">
                            · {folder.occasion}
                          </span>
                        )}
                        <span className="font-mono text-[11px] text-zinc-400 tabular-nums shrink-0">
                          {folder.items.length}
                        </span>
                      </button>

                      <div className="flex items-center gap-2 shrink-0">
                        {folder.collection ? (
                          <VisibilityControl
                            visibility={folder.visibility}
                            sharedWithUids={folderSharedUids}
                            ownerUid={space.ownerId}
                            lockedByParent={folder.resolved?.lockedByParent}
                            lockedByLabel={folder.resolved?.lockedByLabel}
                            constrainedByLabel={folder.resolved?.constrainedByLabel}
                            constrainedByVisibility={folder.resolved?.constrainedByVisibility}
                            ancestorCount={(folder.resolved?.ancestorCollectionIds.length || 0) + 1}
                            inheritedFromParent={folder.resolved?.inheritedFromParent}
                            descendantSummary={folder.descendantSummary}
                            people={resolvedShareablePeople}
                            canEdit={canEdit}
                            size="xs"
                            align="right"
                            label={folder.title}
                            onChange={(nextVis, nextUids, opts) =>
                              handleSetFolderVisibility(folder.collection!, nextVis, nextUids, opts)
                            }
                          />
                        ) : (
                          <VisibilityControl
                            visibility={optimisticSpaceVis}
                            sharedWithUids={
                              optimisticSpaceVis === 'shared' ? optimisticSpaceSharedUids : []
                            }
                            ownerUid={space.ownerId}
                            people={resolvedShareablePeople}
                            canEdit={false}
                            size="xs"
                            align="right"
                            label="General / Unfiled"
                            onChange={() => {}}
                          />
                        )}
                        <RightWallAvatarStack
                          people={folderPeople}
                          onOpenProfile={onOpenProfile}
                          size="sm"
                        />
                      </div>
                    </div>

                    {/* Folder Tree Contents */}
                    {!isFolderCollapsed && (
                      <div className="ml-3 pl-3 border-l border-zinc-200/70 dark:border-white/10 space-y-0.5 py-0.5">
                        {folderRoots.length === 0 ? (
                          <div className="py-2 px-3 text-[11px] text-zinc-400">
                            No matching pages in this folder.
                          </div>
                        ) : (
                          folderRoots.map((root) =>
                            renderFolderTreeItem(root, folderChildrenMap, 0)
                          )
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Stretchable Splitter Handle on hover */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize panels"
          title="Drag to resize · Double-click to reset"
          onMouseDown={handleShareResizeStart}
          onDoubleClick={() => setFriendsWidth(360)}
          className="hidden lg:flex w-3 shrink-0 cursor-col-resize items-center justify-center group select-none"
        >
          <span className="w-[3px] h-12 rounded-full bg-zinc-200/40 dark:bg-white/10 group-hover:bg-[#FF2469] group-hover:scale-y-125 transition-all" />
        </div>

        {/* RIGHT COLUMN: Friends & Space Access */}
        <div
          style={{ ['--friends-w' as string]: `${friendsWidth}px` }}
          className="w-full lg:w-[var(--friends-w)] lg:shrink-0 space-y-4"
        >
          {/* Prompt to claim unique username if live account lacks one */}
          {!myUsername && !demoAdapter && (
            <form
              onSubmit={handleClaimUsername}
              className="bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl p-4 space-y-2.5"
            >
              <div className="text-xs font-semibold text-zinc-900 dark:text-white">
                Set your @username
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  value={claimHandle}
                  onChange={(e) => setClaimHandle(e.target.value)}
                  placeholder="e.g. your_handle"
                  className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-zinc-200 dark:border-white/15 bg-zinc-50 dark:bg-[#0D0D10] text-zinc-900 dark:text-white focus:outline-none focus:border-[#FF2469]"
                />
                <button
                  type="submit"
                  disabled={claimingHandle}
                  className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#FF2469] text-white hover:bg-[#E11D58] disabled:opacity-50 cursor-pointer"
                >
                  {claimingHandle ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Save'}
                </button>
              </div>
            </form>
          )}

          {/* People Discovery & Access Card (Friends / Requests / Discover) */}
          <section className="bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Users className="w-4 h-4 text-[#FF2469] shrink-0" />
                <h2 className="text-xs font-semibold text-zinc-900 dark:text-white truncate">
                  People &amp; Access
                </h2>
              </div>

              {onOpenSearchPopup && (
                <button
                  type="button"
                  onClick={onOpenSearchPopup}
                  title="Open global search (⌘K)"
                  aria-label="Open global search"
                  className="w-7 h-7 rounded-lg border border-zinc-200 dark:border-white/12 flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-white/5 hover:border-zinc-300 cursor-pointer shrink-0"
                >
                  <Search className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Compact Tabs */}
            <div
              role="tablist"
              aria-label="People views"
              className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-zinc-100/80 dark:bg-white/5 border border-zinc-200/70 dark:border-white/8"
            >
              {(
                [
                  { id: 'friends', label: 'Friends', count: friends.length },
                  { id: 'requests', label: 'Requests', count: totalPendingCount },
                  { id: 'discover', label: 'Discover', count: 0 },
                ] as const
              ).map((tabItem) => {
                const active = peopleTab === tabItem.id;
                return (
                  <button
                    key={tabItem.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setPeopleTab(tabItem.id)}
                    className={`h-7 px-2 rounded-md text-[11px] font-medium flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                      active
                        ? 'bg-white dark:bg-[#141418] text-zinc-900 dark:text-white shadow-xs'
                        : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                    }`}
                  >
                    <span className="truncate">{tabItem.label}</span>
                    {tabItem.count > 0 && (
                      <span
                        className={`font-mono text-[10px] tabular-nums ${
                          tabItem.id === 'requests' && incomingRequests.length > 0
                            ? 'text-[#FF2469] font-semibold'
                            : 'text-zinc-400 dark:text-zinc-500'
                        }`}
                      >
                        {tabItem.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {optimisticSpaceVis === 'private' && peopleTab === 'friends' && (
              <div className="flex items-center gap-2 px-2.5 py-2 rounded-lg bg-zinc-50 dark:bg-[#0D0D11] border border-zinc-200/80 dark:border-white/10 text-[11px] text-zinc-500 dark:text-zinc-400">
                <Lock className="w-3 h-3 shrink-0" />
                <span>Private Space — switch to Shared or Public to invite friends.</span>
              </div>
            )}

            {peopleTab === 'friends' && (
              <>
                {friends.length === 0 ? (
                  <div className="py-5 text-center space-y-2 border border-dashed border-zinc-200 dark:border-white/10 rounded-lg">
                    <p className="text-xs text-zinc-400">No friends yet</p>
                    <button
                      type="button"
                      onClick={() => setPeopleTab('discover')}
                      className="inline-flex items-center gap-1.5 px-3 h-7 rounded-lg bg-[#FF2469] text-white text-[11px] font-medium hover:bg-[#E11D58] cursor-pointer"
                    >
                      <UserPlus className="w-3 h-3" />
                      <span>Find people</span>
                    </button>
                  </div>
                ) : (
                  <div className="divide-y divide-zinc-100 dark:divide-white/8">
                    {friends.map((friend) => {
                      const memberRecord = memberMap.get(friend.uid);
                      const selectedRole = friendRoles[friend.uid] || 'editor';
                      return (
                        <div
                          key={friend.uid}
                          className="py-2.5 flex items-center justify-between gap-2"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              onOpenProfile?.({
                                uid: friend.uid,
                                username: friend.username,
                                displayName: friend.displayName,
                                photoUrl: friend.photoUrl,
                              })
                            }
                            className="flex items-center gap-2.5 min-w-0 text-left group cursor-pointer"
                          >
                            <FirstLetterAvatar
                              person={{
                                uid: friend.uid,
                                name: friend.displayName,
                                photoUrl: friend.photoUrl,
                              }}
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-medium text-zinc-900 dark:text-white truncate group-hover:text-[#E11D58] dark:group-hover:text-[#FF4081]">
                                {friend.displayName}
                              </div>
                              <div className="font-mono text-[11px] text-zinc-400 truncate">
                                @{friend.username}
                              </div>
                            </div>
                          </button>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {memberRecord ? (
                              <>
                                {isOwner && memberRecord.role !== 'owner' ? (
                                  <>
                                    <CustomSelect
                                      ariaLabel={`Role for ${friend.displayName}`}
                                      value={memberRecord.role as 'editor' | 'viewer'}
                                      compact
                                      align="right"
                                      options={[
                                        { value: 'editor', label: 'Editor' },
                                        { value: 'viewer', label: 'Viewer' },
                                      ]}
                                      onChange={(role) => void handleRoleChange(friend.uid, role)}
                                    />
                                    <button
                                      type="button"
                                      onClick={() => void handleRemoveMember(friend.uid)}
                                      title="Remove from Space"
                                      aria-label={`Remove ${friend.displayName} from Space`}
                                      className="w-7 h-7 rounded-md flex items-center justify-center text-zinc-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                                    >
                                      <UserMinus className="w-3.5 h-3.5" />
                                    </button>
                                  </>
                                ) : (
                                  <span className="font-mono text-[11px] text-zinc-500 capitalize px-2 py-0.5 rounded bg-zinc-100 dark:bg-white/10">
                                    {memberRecord.role}
                                  </span>
                                )}
                              </>
                            ) : (
                              isOwner &&
                              optimisticSpaceVis !== 'private' && (
                                <>
                                  <CustomSelect
                                    ariaLabel={`Role for ${friend.displayName}`}
                                    value={selectedRole}
                                    compact
                                    align="right"
                                    options={[
                                      { value: 'editor', label: 'Editor' },
                                      { value: 'viewer', label: 'Viewer' },
                                    ]}
                                    onChange={(r) =>
                                      setFriendRoles((prev) => ({ ...prev, [friend.uid]: r }))
                                    }
                                  />
                                  <button
                                    type="button"
                                    disabled={sharingUid === friend.uid}
                                    onClick={() => void handleShareWithFriend(friend)}
                                    title={`Share Space with ${friend.displayName}`}
                                    aria-label={`Share Space with ${friend.displayName}`}
                                    className="w-7 h-7 rounded-md bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 flex items-center justify-center hover:opacity-90 disabled:opacity-50 cursor-pointer"
                                  >
                                    <Share2 className="w-3 h-3" />
                                  </button>
                                </>
                              )
                            )}
                            <button
                              type="button"
                              onClick={() => void handleRemoveFriend(friend.uid)}
                              title="Remove friend"
                              aria-label={`Remove friend ${friend.displayName}`}
                              className="w-7 h-7 rounded-md flex items-center justify-center text-zinc-400 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Additional Space Collaborators not in Friends */}
                {nonFriendMembers.length > 0 && (
                  <div className="pt-3 border-t border-zinc-100 dark:border-white/8 space-y-1.5">
                    <div className="text-[11px] font-medium text-zinc-400">
                      Other Space Collaborators ({nonFriendMembers.length})
                    </div>
                    <div className="divide-y divide-zinc-100 dark:divide-white/8">
                      {nonFriendMembers.map((mem) => (
                        <div key={mem.uid} className="py-2 flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              onOpenProfile?.({
                                uid: mem.uid,
                                displayName: mem.displayName,
                                photoUrl: mem.photoUrl,
                              })
                            }
                            className="flex items-center gap-2 min-w-0 text-left group cursor-pointer"
                          >
                            <FirstLetterAvatar
                              size="sm"
                              person={{ uid: mem.uid, name: mem.displayName, role: mem.role }}
                            />
                            <span className="text-xs font-medium text-zinc-800 dark:text-zinc-200 truncate group-hover:text-[#E11D58]">
                              {mem.displayName}
                            </span>
                          </button>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {isOwner && mem.role !== 'owner' ? (
                              <>
                                <CustomSelect
                                  ariaLabel={`Role for ${mem.displayName}`}
                                  value={mem.role as 'editor' | 'viewer'}
                                  compact
                                  align="right"
                                  options={[
                                    { value: 'editor', label: 'Editor' },
                                    { value: 'viewer', label: 'Viewer' },
                                  ]}
                                  onChange={(role) => void handleRoleChange(mem.uid, role)}
                                />
                                <button
                                  type="button"
                                  onClick={() => void handleRemoveMember(mem.uid)}
                                  title="Remove from Space"
                                  aria-label={`Remove ${mem.displayName}`}
                                  className="w-7 h-7 rounded-md flex items-center justify-center text-zinc-400 hover:text-red-500 cursor-pointer"
                                >
                                  <UserMinus className="w-3.5 h-3.5" />
                                </button>
                              </>
                            ) : (
                              <span className="font-mono text-[11px] text-zinc-400 capitalize">
                                {mem.role}
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}

            {peopleTab === 'requests' && (
              <div className="space-y-3">
                {totalPendingCount === 0 ? (
                  <div className="py-6 text-center space-y-1.5 border border-dashed border-zinc-200 dark:border-white/10 rounded-lg">
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">No pending requests</p>
                    <p className="text-[11px] text-zinc-400">
                      Incoming and sent friend requests appear here.
                    </p>
                  </div>
                ) : (
                  <>
                    {incomingRequests.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                          Incoming ({incomingRequests.length})
                        </div>
                        <div className="divide-y divide-zinc-100 dark:divide-white/8">
                          {incomingRequests.map((req) => (
                            <div key={req.id} className="py-2 flex items-center justify-between gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenProfile?.({
                                    uid: req.fromUid,
                                    username: req.fromUsername,
                                    displayName: req.fromDisplayName,
                                    photoUrl: req.fromPhotoUrl,
                                  })
                                }
                                className="flex items-center gap-2 min-w-0 text-left group cursor-pointer"
                              >
                                <FirstLetterAvatar
                                  size="sm"
                                  person={{
                                    uid: req.fromUid,
                                    name: req.fromDisplayName,
                                    photoUrl: req.fromPhotoUrl,
                                  }}
                                />
                                <div className="min-w-0">
                                  <div className="text-xs font-medium text-zinc-900 dark:text-white truncate group-hover:text-[#FF2469]">
                                    {req.fromDisplayName}
                                  </div>
                                  <div className="font-mono text-[10px] text-zinc-400 truncate">
                                    @{req.fromUsername}
                                  </div>
                                </div>
                              </button>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  disabled={peopleBusyKey === `acc:${req.id}` || !onRespondFriendRequest}
                                  onClick={() =>
                                    void runPeopleAction(`acc:${req.id}`, () =>
                                      onRespondFriendRequest?.(req, 'accepted')
                                    )
                                  }
                                  className="h-7 px-2.5 rounded-md bg-[#FF2469] text-white text-[11px] font-medium hover:bg-[#E11D58] disabled:opacity-50 cursor-pointer"
                                >
                                  Accept
                                </button>
                                <button
                                  type="button"
                                  disabled={peopleBusyKey === `dec:${req.id}` || !onRespondFriendRequest}
                                  onClick={() =>
                                    void runPeopleAction(`dec:${req.id}`, () =>
                                      onRespondFriendRequest?.(req, 'declined')
                                    )
                                  }
                                  aria-label={`Decline ${req.fromDisplayName}`}
                                  title="Decline"
                                  className="w-7 h-7 rounded-md border border-zinc-200 dark:border-white/12 flex items-center justify-center text-zinc-500 hover:text-zinc-900 dark:hover:text-white disabled:opacity-50 cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {outgoingRequests.length > 0 && (
                      <div className="space-y-1.5 pt-2 border-t border-zinc-100 dark:border-white/8 first:border-t-0 first:pt-0">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                          Sent ({outgoingRequests.length})
                        </div>
                        <div className="divide-y divide-zinc-100 dark:divide-white/8">
                          {outgoingRequests.map((req) => (
                            <div key={req.id} className="py-2 flex items-center justify-between gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenProfile?.({
                                    uid: req.toUid,
                                    username: req.toUsername,
                                    displayName: req.toDisplayName,
                                    photoUrl: req.toPhotoUrl,
                                  })
                                }
                                className="flex items-center gap-2 min-w-0 text-left group cursor-pointer"
                              >
                                <FirstLetterAvatar
                                  size="sm"
                                  person={{
                                    uid: req.toUid,
                                    name: req.toDisplayName,
                                    photoUrl: req.toPhotoUrl,
                                  }}
                                />
                                <div className="min-w-0">
                                  <div className="text-xs font-medium text-zinc-900 dark:text-white truncate group-hover:text-[#FF2469]">
                                    {req.toDisplayName}
                                  </div>
                                  <div className="font-mono text-[10px] text-zinc-400 truncate">
                                    @{req.toUsername}
                                  </div>
                                </div>
                              </button>
                              <button
                                type="button"
                                disabled={peopleBusyKey === `can:${req.id}` || !onCancelFriendRequest}
                                onClick={() =>
                                  void runPeopleAction(`can:${req.id}`, () =>
                                    onCancelFriendRequest?.(req.id)
                                  )
                                }
                                className="h-7 px-2.5 rounded-md border border-zinc-200 dark:border-white/12 text-[11px] font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-white/5 disabled:opacity-50 cursor-pointer shrink-0"
                              >
                                Cancel
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {peopleTab === 'discover' && (
              <div className="space-y-3">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={discoverQuery}
                    onChange={(e) => setDiscoverQuery(e.target.value)}
                    placeholder="Search by @username..."
                    aria-label="Search people by username"
                    className="w-full h-8 pl-8 pr-8 rounded-lg border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-[#0D0D10] text-xs text-zinc-900 dark:text-white placeholder:text-zinc-400 focus:outline-none focus:border-[#FF2469]"
                  />
                  {discoverQuery && (
                    <button
                      type="button"
                      onClick={() => setDiscoverQuery('')}
                      aria-label="Clear search"
                      className="w-6 h-6 rounded flex items-center justify-center text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 absolute right-1.5 top-1/2 -translate-y-1/2 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>

                {discoverError && (
                  <p className="text-[11px] text-red-500 px-1">{discoverError}</p>
                )}

                {discoverLoading ? (
                  <div className="py-6 flex items-center justify-center gap-2 text-xs text-zinc-400">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Searching...</span>
                  </div>
                ) : !discoverQuery.trim() && !demoDirectoryUsers ? (
                  <div className="py-5 text-center border border-dashed border-zinc-200 dark:border-white/10 rounded-lg px-3">
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      Type a @username to find people on WishLoop.
                    </p>
                  </div>
                ) : discoverResults.length === 0 ? (
                  <div className="py-5 text-center border border-dashed border-zinc-200 dark:border-white/10 rounded-lg px-3">
                    <p className="text-xs text-zinc-400">No matching users found.</p>
                  </div>
                ) : (
                  <div className="divide-y divide-zinc-100 dark:divide-white/8">
                    {discoverResults.map((person) => {
                      const alreadyFriend = friendUidSet.has(person.uid);
                      const outgoing = outgoingRequests.find((r) => r.toUid === person.uid);
                      const incoming = incomingRequests.find((r) => r.fromUid === person.uid);
                      const busy = peopleBusyKey === `add:${person.uid}`;
                      return (
                        <div
                          key={person.uid}
                          className="py-2 flex items-center justify-between gap-2"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              onOpenProfile?.({
                                uid: person.uid,
                                username: person.username,
                                displayName: person.displayName,
                                photoUrl: person.photoUrl,
                              })
                            }
                            className="flex items-center gap-2 min-w-0 text-left group cursor-pointer"
                          >
                            <FirstLetterAvatar
                              size="sm"
                              person={{
                                uid: person.uid,
                                name: person.displayName,
                                photoUrl: person.photoUrl,
                              }}
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-medium text-zinc-900 dark:text-white truncate group-hover:text-[#FF2469]">
                                {person.displayName}
                              </div>
                              <div className="font-mono text-[10px] text-zinc-400 truncate">
                                @{person.username}
                              </div>
                            </div>
                          </button>

                          <div className="shrink-0">
                            {alreadyFriend ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                                <UserCheck className="w-3.5 h-3.5" />
                                <span>Friends</span>
                              </span>
                            ) : outgoing ? (
                              <button
                                type="button"
                                disabled={peopleBusyKey === `can:${outgoing.id}` || !onCancelFriendRequest}
                                onClick={() =>
                                  void runPeopleAction(`can:${outgoing.id}`, () =>
                                    onCancelFriendRequest?.(outgoing.id)
                                  )
                                }
                                className="h-7 px-2.5 rounded-md border border-zinc-200 dark:border-white/12 text-[11px] text-zinc-500 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                              >
                                Sent
                              </button>
                            ) : incoming ? (
                              <button
                                type="button"
                                disabled={peopleBusyKey === `acc:${incoming.id}` || !onRespondFriendRequest}
                                onClick={() =>
                                  void runPeopleAction(`acc:${incoming.id}`, () =>
                                    onRespondFriendRequest?.(incoming, 'accepted')
                                  )
                                }
                                className="h-7 px-2.5 rounded-md bg-[#FF2469] text-white text-[11px] font-medium hover:bg-[#E11D58] cursor-pointer"
                              >
                                Accept
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={busy || !onSendFriendRequest}
                                onClick={() =>
                                  void runPeopleAction(`add:${person.uid}`, () =>
                                    onSendFriendRequest?.(person)
                                  )
                                }
                                className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-[11px] font-medium hover:opacity-90 disabled:opacity-50 cursor-pointer"
                              >
                                {busy ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <UserPlus className="w-3 h-3" />
                                )}
                                <span>Add</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      </div>


      {/* SAME-PAGE CONVERSATION POPUP MODAL */}
      <AnimatePresence>
        {popupNode && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            onClick={() => setPopupNodeId(null)}
            className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label={`Shared thread · ${popupNode.title}`}
              initial={{ opacity: 0, scale: 0.97, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 8 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-4xl h-[86vh] flex flex-col bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/15 rounded-2xl shadow-2xl overflow-hidden"
            >
              {/* Dynamic Access Bar above Conversation */}
              {(() => {
                const effPopupNode =
                  effectiveNodes.find((n) => n.id === popupNode.id) || popupNode;
                const resolvedPopup = resolveNodeVisibility(
                  optimisticSpaceVis,
                  effectiveCollections,
                  effPopupNode,
                  space.name,
                  optimisticSpaceSharedUids
                );
                const visiblePeople = getRightWallPeopleForNodes(
                  [effPopupNode],
                  resolvedPopup.visibility,
                  resolvedPopup.sharedWithUids,
                  effPopupNode.sharerId || space.ownerId
                );
                return (
                  <div className="px-4 sm:px-5 py-3 border-b border-zinc-200 dark:border-white/10 bg-zinc-50/80 dark:bg-[#050507] flex items-center justify-between gap-3 shrink-0">
                    <div className="flex items-center gap-2 min-w-0 flex-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                      {resolvedPopup.visibility === 'private' ? (
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-zinc-500 dark:text-zinc-400 shrink-0">
                          <Lock className="w-3.5 h-3.5" />
                          <span>Private (Only you)</span>
                        </span>
                      ) : resolvedPopup.visibility === 'public' ? (
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#E11D58] dark:text-[#FF4081] shrink-0">
                          <Globe className="w-3.5 h-3.5" />
                          <span>Public showcase</span>
                        </span>
                      ) : (
                        <>
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-zinc-500 dark:text-zinc-400 shrink-0">
                            <Users className="w-3.5 h-3.5 text-[#FF2469]" />
                            <span>Shared:</span>
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {visiblePeople.map((person) => (
                              <button
                                key={person.uid}
                                type="button"
                                onClick={() =>
                                  onOpenProfile?.({
                                    uid: person.uid,
                                    displayName: person.name,
                                    photoUrl: person.photoUrl,
                                  })
                                }
                                className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border border-zinc-200 dark:border-white/12 bg-white dark:bg-[#0D0D10] hover:border-[#FF2469]/50 text-[11px] cursor-pointer transition-colors"
                              >
                                <FirstLetterAvatar
                                  size="sm"
                                  highlight={person.role === 'owner'}
                                  person={person}
                                />
                                <span className="font-medium text-zinc-800 dark:text-zinc-200">
                                  {person.name}
                                </span>
                                {person.role && (
                                  <span className="font-mono text-[10px] text-zinc-400 capitalize">
                                    {person.role}
                                  </span>
                                )}
                              </button>
                            ))}
                          </div>
                        </>
                      )}
                    </div>

                <div className="flex items-center gap-2 shrink-0">
                  {onJumpToWorkspaceNode && (
                    <button
                      type="button"
                      onClick={() => {
                        const targetId = popupNode.id;
                        setPopupNodeId(null);
                        onJumpToWorkspaceNode(space.id, targetId);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 h-8 rounded-lg border border-zinc-200 dark:border-white/12 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10 cursor-pointer"
                    >
                      <span>Open in Workspace</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setPopupNodeId(null)}
                    aria-label="Close thread popup"
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-500 hover:text-zinc-900 hover:bg-zinc-200/70 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/10 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
                );
              })()}

              {/* Embedded Full DiscussionPane */}
              <div className="flex-1 min-h-0 p-3 sm:p-4 bg-zinc-50/40 dark:bg-[#050507]">
                <DiscussionPane
                  node={effectiveNodes.find((n) => n.id === popupNode.id) || popupNode}
                  ancestors={popupAncestors}
                  childrenNodes={popupChildren}
                  messages={popupMessages}
                  decisions={popupDecisions}
                  members={members}
                  shareablePeople={resolvedShareablePeople}
                  space={{
                    ...space,
                    visibility: optimisticSpaceVis,
                    sharedWithUids: optimisticSpaceSharedUids,
                  }}
                  collections={effectiveCollections}
                  currentUserId={currentUser.uid}
                  userRole={userRole}
                  onSelectNode={(nextId) => setPopupNodeId(nextId)}
                  onAddChild={(nodeType, parent) => onAddChildNode?.(nodeType, parent)}
                  onEditNode={(n) => onEditNodeDetails?.(n)}
                  onDecisionChange={handlePopupDecisionChange}
                  onPostMessage={handlePopupPostMessage}
                  onResolveRequest={handlePopupResolveRequest}
                  onChangeNodeVisibility={(nid, vis, uids, opts) =>
                    handleSetNodeVisibility(nid, vis, uids, opts)
                  }
                  onOpenProfile={onOpenProfile}
                />
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
