import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  GitBranch,
  Menu,
  Moon,
  Plus,
  Search,
  Sun,
} from 'lucide-react';
import {
  auth,
  onAuthStateChanged,
  signInWithGoogle,
  signOutUser,
  type User,
} from './firebase';
import {
  acceptSpaceInvite,
  addFriendByRecord,
  applyVisibilityMutationPlan,
  cancelFriendRequest,
  copyCollectionToParent,
  copyNodeToCollection,
  createCollection,
  createLoopNode,
  createSpace,
  deleteLoopNode,
  fetchMultiSpaceIndex,
  fetchSpaceCollections,
  getUserPublicProfile,
  moveCollectionToParent,
  moveNodeToCollection,
  postBranchMessage,
  removeFriend,
  resolveBranchRequest,
  respondToFriendRequest,
  sendFriendRequest,
  shareSpaceWithFriend,
  subscribeFriendRequests,
  subscribeNodeThread,
  subscribeSpaceBundle,
  subscribeUserFriends,
  subscribeUserMemberships,
  syncMembershipMetadata,
  syncUserProfile,
  updateNodeDecision,
  updateNodeDetails,
  updateNodeMedia,
  updateSpaceDetails,
  updateUserPublicProfile,
  updateUserThemePreference,
} from './services/wishloopService';
import {
  createSpaceChannel,
  deleteChannelMessage,
  deleteDirectMessage,
  editChannelMessage,
  editDirectMessage,
  ensureDefaultChannel,
  getOrCreateDirectChat,
  sendChannelMessage,
  sendDirectMessage,
  subscribeChannelMessages,
  subscribeDirectChats,
  subscribeDirectMessages,
  subscribeSpaceChannels,
  toggleChannelPin,
  toggleChannelReaction,
  toggleDirectPin,
  toggleDirectReaction,
} from './services/chatService';
import {
  subscribeAllFeedbackForAdmin,
  subscribeMyFeedback,
} from './services/feedbackService';
import type {
  AppSection,
  BranchMessage,
  ChatChannel,
  ChatMessage,
  CollectionItem,
  CollectionKind,
  DecisionEvent,
  DirectChat,
  FeedbackItem,
  FriendRecord,
  FriendRequest,
  LoopNode,
  MemberRole,
  NodeType,
  ProfileTarget,
  SiteMediaItem,
  Space,
  SpaceInvite,
  SpaceMember,
  SpaceVisibility,
  UserMembership,
  UsernameRecord,
  UserPublicProfile,
  WorkspaceView,
} from './types/wishloop';
import { isFeedbackAdmin } from './utils/feedbackAdmin';
import {
  EMPTY_FILTER_STATE,
  evaluateFilterState,
  type AdvancedFilterState,
} from './utils/filterEngine';
import {
  buildVisibilityMutationPlan,
  canAccessResolved,
  resolveCollectionVisibility,
  resolveNodeVisibility,
  type VisibilityOptions,
} from './utils/visibility';
import type { AuthModalMode } from './components/AuthModal';
import { getSafeAuthUserMessage, SafeAppError } from './utils/safeErrors.ts';
import { createSafeLogger, safeSerializeError } from './utils/safeLogger.ts';
import { useLazyMounted } from './utils/useLazyMounted';

const appLogger = createSafeLogger('app');
import {
  PrivateShareNotifyProvider,
  type PrivateShareEvent,
  type ShareablePerson,
} from './components/VisibilityControl';
import { NotificationMenu } from './components/ui/NotificationMenu';
import { UserAvatar } from './components/ui/UserAvatar';
import { WishLoopLogo } from './components/ui/WishLoopLogo';

const FeedbackModal = lazy(() =>
  import('./components/FeedbackModal').then((m) => ({ default: m.FeedbackModal }))
);
const AuthModal = lazy(() =>
  import('./components/AuthModal').then((m) => ({ default: m.AuthModal }))
);
const CardGridView = lazy(() =>
  import('./components/CardGridView').then((m) => ({ default: m.CardGridView }))
);
const ComparisonView = lazy(() =>
  import('./components/ComparisonView').then((m) => ({ default: m.ComparisonView }))
);
const DemoWorkspace = lazy(() =>
  import('./components/DemoWorkspace').then((m) => ({ default: m.DemoWorkspace }))
);
const FolderPageView = lazy(() =>
  import('./components/FolderPageView').then((m) => ({ default: m.FolderPageView }))
);
const HomeCanvasView = lazy(() =>
  import('./components/HomeCanvasView').then((m) => ({ default: m.HomeCanvasView }))
);
const InsightsView = lazy(() =>
  import('./components/InsightsView').then((m) => ({ default: m.InsightsView }))
);
const LandingPage = lazy(() =>
  import('./components/LandingPage').then((m) => ({ default: m.LandingPage }))
);
const MessagesPage = lazy(() =>
  import('./components/messages/MessagesPage').then((m) => ({ default: m.MessagesPage }))
);
const PersonalProfilePage = lazy(() =>
  import('./components/PersonalProfilePage').then((m) => ({ default: m.PersonalProfilePage }))
);
const ProfileModal = lazy(() =>
  import('./components/ProfileModal').then((m) => ({ default: m.ProfileModal }))
);
const SearchHistoryView = lazy(() =>
  import('./components/SearchHistoryView').then((m) => ({ default: m.SearchHistoryView }))
);
const SearchQuickModal = lazy(() =>
  import('./components/SearchQuickModal').then((m) => ({ default: m.SearchQuickModal }))
);
const ShareLinkModal = lazy(() =>
  import('./components/ShareLinkModal').then((m) => ({ default: m.ShareLinkModal }))
);
const SharePageView = lazy(() =>
  import('./components/SharePageView').then((m) => ({ default: m.SharePageView }))
);
const CreateCollectionModal = lazy(() =>
  import('./components/SpaceModals').then((m) => ({ default: m.CreateCollectionModal }))
);
const CreateSpaceModal = lazy(() =>
  import('./components/SpaceModals').then((m) => ({ default: m.CreateSpaceModal }))
);
const JoinInviteModal = lazy(() =>
  import('./components/SpaceModals').then((m) => ({ default: m.JoinInviteModal }))
);
const UnsortedView = lazy(() =>
  import('./components/UnsortedView').then((m) => ({ default: m.UnsortedView }))
);
const ConversationWorkspacePane = lazy(() =>
  import('./components/ui/ConversationWorkspacePane').then((m) => ({
    default: m.ConversationWorkspacePane,
  }))
);
const WorkspaceSidebar = lazy(() =>
  import('./components/ui/WorkspaceSidebar').then((m) => ({ default: m.WorkspaceSidebar }))
);

const FULL_PAGE_FALLBACK = (
  <div className="min-h-screen flex items-center justify-center bg-zinc-50 dark:bg-[#010101] text-zinc-500 dark:text-zinc-400 text-sm">
    Loading WishLoop...
  </div>
);

const VIEW_LOADING_FALLBACK = (
  <div className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white/80 dark:bg-[#080808]/80 p-8 flex items-center justify-center min-h-[320px] text-xs text-zinc-500 dark:text-zinc-400">
    Loading view...
  </div>
);

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authModal, setAuthModal] = useState<{ open: boolean; mode: AuthModalMode }>({
    open: false,
    mode: 'signup',
  });

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof document !== 'undefined' && document.documentElement.classList.contains('dark')) {
      return 'dark';
    }
    return 'light';
  });

  const [demoMode, setDemoMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    return params.get('demo') === '1' || window.location.hash === '#demo';
  });

  // Navigation & View State
  const [section, setSection] = useState<AppSection>('workspace');
  const [workspaceView, setWorkspaceView] = useState<WorkspaceView>('home');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return localStorage.getItem('wishloop_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const [sidebarWidth, setSidebarWidth] = useState<number>(() => {
    if (typeof window === 'undefined') return 268;
    try {
      const saved = Number(localStorage.getItem('wishloop_sidebar_width'));
      return Number.isFinite(saved) && saved >= 220 && saved <= 344 ? saved : 268;
    } catch {
      return 268;
    }
  });

  // Memberships & Active Space State
  const [memberships, setMemberships] = useState<UserMembership[]>([]);
  const [membershipsLoaded, setMembershipsLoaded] = useState(false);
  const [activeSpaceId, setActiveSpaceId] = useState('');
  const [activeSpace, setActiveSpace] = useState<Space | null>(null);
  const [members, setMembers] = useState<SpaceMember[]>([]);
  const [rawCollections, setRawCollections] = useState<CollectionItem[]>([]);
  const [rawNodes, setRawNodes] = useState<LoopNode[]>([]);
  const [selectedCollectionId, setSelectedCollectionId] = useState<string>('all');
  const [filterState, setFilterState] = useState<AdvancedFilterState>(EMPTY_FILTER_STATE);
  const [searchPopupOpen, setSearchPopupOpen] = useState(false);
  const [searchInitialQuery, setSearchInitialQuery] = useState('');
  const [selectedNodeId, setSelectedNodeId] = useState<string>('');
  const [conversationEntryMode, setConversationEntryMode] = useState<'tree' | 'thread'>('tree');
  const [visitedConversationSpaces, setVisitedConversationSpaces] = useState<Record<string, boolean>>({});
  const [focusedShareNodeId, setFocusedShareNodeId] = useState<string | null>(null);
  const [friends, setFriends] = useState<FriendRecord[]>([]);
  const [friendRequests, setFriendRequests] = useState<FriendRequest[]>([]);
  const [cachedCollectionsBySpace, setCachedCollectionsBySpace] = useState<
    Record<string, CollectionItem[]>
  >({});
  const [myPublicProfile, setMyPublicProfile] = useState<UserPublicProfile | null>(null);
  const [profileModalTarget, setProfileModalTarget] = useState<ProfileTarget | null>(null);
  const [myFeedback, setMyFeedback] = useState<FeedbackItem[]>([]);
  const [adminFeedback, setAdminFeedback] = useState<FeedbackItem[]>([]);
  const [feedbackModalState, setFeedbackModalState] = useState<{
    open: boolean;
    tab: 'send' | 'mine' | 'admin';
  }>({ open: false, tab: 'send' });

  // Messages / Live Chat State
  const [spaceChannels, setSpaceChannels] = useState<ChatChannel[]>([]);
  const [directChats, setDirectChats] = useState<DirectChat[]>([]);
  const [activeChatTarget, setActiveChatTarget] = useState<{ kind: 'channel' | 'dm'; id: string }>({
    kind: 'channel',
    id: 'general',
  });
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const ensuredGeneralRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    try {
      localStorage.setItem('wishloop_sidebar_collapsed', String(sidebarCollapsed));
    } catch {
      // Ignore storage errors
    }
  }, [sidebarCollapsed]);

  useEffect(() => {
    try {
      localStorage.setItem('wishloop_sidebar_width', String(sidebarWidth));
    } catch {
      // Ignore storage errors
    }
  }, [sidebarWidth]);

  // Isolated Branch Thread
  const [messages, setMessages] = useState<BranchMessage[]>([]);
  const [decisions, setDecisions] = useState<DecisionEvent[]>([]);

  // Cross-Space Index (for Action Inbox & Search)
  const [rawGlobalNodes, setRawGlobalNodes] = useState<LoopNode[]>([]);
  const [globalMessages, setGlobalMessages] = useState<BranchMessage[]>([]);
  const [globalDecisions, setGlobalDecisions] = useState<DecisionEvent[]>([]);
  const [indexLoading, setIndexLoading] = useState(false);

  // Modals
  const [spaceModalOpen, setSpaceModalOpen] = useState(false);
  const [collectionModalOpen, setCollectionModalOpen] = useState(false);
  const [collectionModalDefaults, setCollectionModalDefaults] = useState<{
    parentId: string;
    kind: CollectionKind;
    visibility?: SpaceVisibility;
  }>({ parentId: '', kind: 'folder' });
  const [visibilityNotice, setVisibilityNotice] = useState('');
  const [joinModalOpen, setJoinModalOpen] = useState(false);
  const [pendingInviteCode, setPendingInviteCode] = useState(() => {
    if (typeof window === 'undefined') return '';
    return new URLSearchParams(window.location.search).get('invite') || '';
  });

  const [shareModalState, setShareModalState] = useState<{
    open: boolean;
    mode: 'create' | 'edit';
    nodeType: NodeType;
    parentNode: LoopNode | null;
    editingNode: LoopNode | null;
  }>({
    open: false,
    mode: 'create',
    nodeType: 'loop',
    parentNode: null,
    editingNode: null,
  });

  const [seedingDefault, setSeedingDefault] = useState(false);

  const authModalMounted = useLazyMounted(authModal.open);
  const shareModalMounted = useLazyMounted(shareModalState.open);
  const spaceModalMounted = useLazyMounted(spaceModalOpen);
  const collectionModalMounted = useLazyMounted(collectionModalOpen);
  const joinModalMounted = useLazyMounted(joinModalOpen);
  const searchPopupMounted = useLazyMounted(searchPopupOpen);
  const profileModalMounted = useLazyMounted(Boolean(profileModalTarget));
  const feedbackModalMounted = useLazyMounted(feedbackModalState.open);

  // Theme Toggle
  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      if (next === 'dark') {
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
      }
      try {
        localStorage.setItem('wishloop-theme', next);
      } catch {
        // Ignore storage error
      }
      if (auth.currentUser) {
        void updateUserThemePreference(auth.currentUser.uid, auth.currentUser.email || '', next);
      }
      return next;
    });
  }, []);

  // Auth Listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (firebaseUser) {
        const currentTheme = document.documentElement.classList.contains('dark') ? 'dark' : 'light';
        setSeedingDefault(true);
        void syncUserProfile(firebaseUser, currentTheme).finally(() => {
          setSeedingDefault(false);
        });
      } else {
        setSeedingDefault(false);
        setMemberships([]);
        setMembershipsLoaded(false);
        setActiveSpaceId('');
        setActiveSpace(null);
        setRawCollections([]);
        setRawNodes([]);
        setRawGlobalNodes([]);
        setFriends([]);
        setFriendRequests([]);
        setCachedCollectionsBySpace({});
        setMyPublicProfile(null);
        setProfileModalTarget(null);
        setMyFeedback([]);
        setAdminFeedback([]);
        setFeedbackModalState({ open: false, tab: 'send' });
        setSpaceChannels([]);
        setDirectChats([]);
        setChatMessages([]);
        ensuredGeneralRef.current.clear();
      }
    });
    return unsub;
  }, []);

  // Subscribe User Friends, Requests & Public Profile
  useEffect(() => {
    if (!authReady || !user) return;
    void getUserPublicProfile(user.uid).then(setMyPublicProfile);
    const unsubFriends = subscribeUserFriends(user.uid, setFriends);
    const unsubReqs = subscribeFriendRequests(user.uid, setFriendRequests);
    const unsubDms = subscribeDirectChats(user.uid, setDirectChats);
    const unsubMyFeedback = subscribeMyFeedback(user.uid, setMyFeedback);
    const unsubAdminFeedback = isFeedbackAdmin(user)
      ? subscribeAllFeedbackForAdmin(user, setAdminFeedback)
      : () => setAdminFeedback([]);
    return () => {
      unsubFriends();
      unsubReqs();
      unsubDms();
      unsubMyFeedback();
      unsubAdminFeedback();
    };
  }, [authReady, user]);

  // Open invite modal automatically if URL contained ?invite=
  useEffect(() => {
    if (authReady && user && pendingInviteCode) {
      setJoinModalOpen(true);
    }
  }, [authReady, user, pendingInviteCode]);

  // Subscribe User Memberships
  useEffect(() => {
    if (!authReady || !user) return;
    const unsub = subscribeUserMemberships(user.uid, (list) => {
      setMemberships(list);
      setMembershipsLoaded(true);
      setActiveSpaceId((prev) => {
        if (prev && list.some((m) => m.spaceId === prev)) return prev;
        return list[0]?.spaceId || '';
      });
    });
    return unsub;
  }, [authReady, user]);

  // Subscribe Active Space Bundle
  useEffect(() => {
    if (!authReady || !user || !activeSpaceId) {
      setActiveSpace(null);
      setMembers([]);
      setRawCollections([]);
      setRawNodes([]);
      return;
    }

    const unsub = subscribeSpaceBundle(activeSpaceId, {
      onSpace: (sp) => setActiveSpace(sp),
      onMembers: (mems) => setMembers(mems),
      onCollections: (cols) => {
        setRawCollections(cols);
        setCachedCollectionsBySpace((prev) => ({ ...prev, [activeSpaceId]: cols }));
      },
      onNodes: (nds) => setRawNodes(nds),
    });

    return unsub;
  }, [authReady, user, activeSpaceId]);

  // Keep user membership metadata synced with live space updates
  useEffect(() => {
    if (!user || !activeSpace || members.length === 0) return;
    const myMember = members.find((m) => m.uid === user.uid);
    const myIndex = memberships.find((m) => m.spaceId === activeSpace.id);
    if (
      myMember &&
      myIndex &&
      (myIndex.spaceName !== activeSpace.name ||
        myIndex.visibility !== activeSpace.visibility ||
        myIndex.role !== myMember.role)
    ) {
      void syncMembershipMetadata(user.uid, activeSpace, myMember.role).catch((err) => {
        appLogger.warn('Failed to sync membership metadata', {
          operation: 'firestore.syncMembershipMetadata',
          errorCode: err instanceof SafeAppError ? err.code : 'sync_failed',
          error: safeSerializeError(err),
        });
      });
    }
  }, [user, activeSpace, members, memberships]);

  // Subscribe Isolated Thread for Selected Node
  useEffect(() => {
    if (!authReady || !user || !activeSpaceId || !selectedNodeId) {
      setMessages([]);
      setDecisions([]);
      return;
    }
    const unsub = subscribeNodeThread(activeSpaceId, selectedNodeId, setMessages, setDecisions);
    return unsub;
  }, [authReady, user, activeSpaceId, selectedNodeId]);

  const refreshGlobalIndex = useCallback(async () => {
    if (!user || memberships.length === 0) {
      setRawGlobalNodes([]);
      setGlobalMessages([]);
      setGlobalDecisions([]);
      return;
    }
    setIndexLoading(true);
    try {
      const res = await fetchMultiSpaceIndex(memberships.map((m) => m.spaceId));
      setRawGlobalNodes(res.nodes);
      setGlobalMessages(res.messages);
      setGlobalDecisions(res.decisions);
    } catch (err) {
      appLogger.warn('Failed to refresh multi-space search index', {
        operation: 'firestore.fetchMultiSpaceIndex',
        errorCode: err instanceof SafeAppError ? err.code : 'index_fetch_failed',
        error: safeSerializeError(err),
      });
    } finally {
      setIndexLoading(false);
    }
  }, [user, memberships]);

  useEffect(() => {
    if (authReady && user && memberships.length > 0) {
      void refreshGlobalIndex();
    }
  }, [authReady, user, memberships.length, refreshGlobalIndex]);

  const userRole: MemberRole = useMemo(() => {
    if (!user) return 'viewer';
    const found = members.find((m) => m.uid === user.uid);
    if (found) return found.role;
    const mem = memberships.find((m) => m.spaceId === activeSpaceId);
    return mem?.role || 'viewer';
  }, [user, members, memberships, activeSpaceId]);

  const canEdit = userRole === 'owner' || userRole === 'editor';
  const isOwner = userRole === 'owner';

  const collections = useMemo(() => {
    const spaceVis = activeSpace?.visibility || 'shared';
    const spaceName = activeSpace?.name || 'Space';
    const spaceSharedUids = activeSpace?.sharedWithUids || [];
    return rawCollections.filter((c) => {
      const resolved = resolveCollectionVisibility(
        spaceVis,
        rawCollections,
        c,
        spaceName,
        spaceSharedUids
      );
      return canAccessResolved(resolved, user?.uid || '', isOwner, c.createdBy);
    });
  }, [rawCollections, isOwner, user, activeSpace?.visibility, activeSpace?.name, activeSpace?.sharedWithUids]);

  const nodes = useMemo(() => {
    const spaceVis = activeSpace?.visibility || 'shared';
    const spaceName = activeSpace?.name || 'Space';
    const spaceSharedUids = activeSpace?.sharedWithUids || [];
    return rawNodes.filter((n) => {
      const resolved = resolveNodeVisibility(
        spaceVis,
        rawCollections,
        n,
        spaceName,
        spaceSharedUids
      );
      return canAccessResolved(resolved, user?.uid || '', isOwner, n.sharerId);
    });
  }, [rawNodes, rawCollections, isOwner, user, activeSpace?.visibility, activeSpace?.name, activeSpace?.sharedWithUids]);

  // Ensure selectedNodeId points to a valid node in visible space nodes
  useEffect(() => {
    if (nodes.length === 0) {
      setSelectedNodeId('');
      return;
    }
    setSelectedNodeId((prev) => {
      if (prev && nodes.some((n) => n.id === prev)) return prev;
      const firstRoot = nodes.find((n) => n.nodeType === 'loop');
      return firstRoot?.id || nodes[0].id;
    });
  }, [nodes]);

  const membershipBySpaceId = useMemo(
    () => new Map(memberships.map((m) => [m.spaceId, m])),
    [memberships]
  );

  const globalNodes = useMemo(() => {
    if (!user) return [];
    return rawGlobalNodes.filter((n) => {
      const mem = membershipBySpaceId.get(n.spaceId);
      const isSpaceOwner = mem?.role === 'owner';
      const spaceVis = mem?.visibility || 'shared';
      const spaceCols = cachedCollectionsBySpace[n.spaceId] || [];
      const resolved = resolveNodeVisibility(
        spaceVis,
        spaceCols,
        n,
        mem?.spaceName || 'Space'
      );
      return canAccessResolved(resolved, user.uid, isSpaceOwner, n.sharerId);
    });
  }, [rawGlobalNodes, membershipBySpaceId, cachedCollectionsBySpace, user]);

  const userIsFeedbackAdmin = useMemo(() => isFeedbackAdmin(user), [user]);

  const incomingFriendRequests = useMemo(() => {
    if (!user) return [];
    return friendRequests.filter((r) => r.status === 'pending' && r.toUid === user.uid);
  }, [friendRequests, user]);

  const pendingNotificationNodes = useMemo(() => {
    if (!user) return [];
    return globalNodes.filter(
      (n) =>
        (n.pendingRequestCount || 0) > 0 ||
        n.needsResponseFrom === user.uid ||
        n.needsResponseFrom === 'all'
    );
  }, [globalNodes, user]);

  const openAdminFeedbackCount = useMemo(
    () => (userIsFeedbackAdmin ? adminFeedback.filter((f) => f.status === 'open').length : 0),
    [userIsFeedbackAdmin, adminFeedback]
  );

  const shareablePeople = useMemo<ShareablePerson[]>(() => {
    if (!user) return [];
    const map = new Map<string, ShareablePerson>();
    for (const m of members) {
      if (m.uid === user.uid) continue;
      map.set(m.uid, {
        uid: m.uid,
        displayName: m.displayName,
        username: m.username,
        photoUrl: m.photoUrl,
        role: m.role,
      });
    }
    for (const f of friends) {
      if (f.uid === user.uid) continue;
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
  }, [user, members, friends]);

  const friendUids = useMemo(() => new Set(friends.map((f) => f.uid)), [friends]);
  const nodeMap = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);

  const filteredNodes = useMemo(() => {
    const byCollection =
      selectedCollectionId === 'all'
        ? nodes
        : nodes.filter((n) => n.collectionId === selectedCollectionId);
    return evaluateFilterState(byCollection, filterState, { friendUids });
  }, [nodes, selectedCollectionId, filterState, friendUids]);

  const rootLoops = useMemo(
    () => filteredNodes.filter((n) => n.nodeType === 'loop'),
    [filteredNodes]
  );

  const selectedNode = nodeMap.get(selectedNodeId) || null;
  const activeRootLoopId = selectedNode?.rootLoopId || rootLoops[0]?.id || '';

  const activeLoopBranchNodes = useMemo(() => {
    if (!activeRootLoopId) return [];
    return nodes.filter((n) => n.rootLoopId === activeRootLoopId);
  }, [nodes, activeRootLoopId]);

  const selectedNodeAncestors = useMemo(() => {
    if (!selectedNode) return [];
    const chain: LoopNode[] = [];
    let currId = selectedNode.parentId;
    let safety = 0;
    while (currId && safety < 10) {
      const parent = nodeMap.get(currId);
      if (!parent) break;
      chain.unshift(parent);
      currId = parent.parentId;
      safety += 1;
    }
    return chain;
  }, [selectedNode, nodeMap]);

  const selectedNodeChildren = useMemo(() => {
    if (!selectedNode) return [];
    return nodes.filter((n) => n.parentId === selectedNode.id);
  }, [nodes, selectedNode]);

  const inboxBadgeCount = useMemo(() => {
    if (!user) return 0;
    const reqs = globalMessages.filter(
      (m) =>
        m.messageType === 'request' &&
        !m.resolved &&
        (m.requestedFromId === 'all' || m.requestedFromId === user.uid)
    ).length;
    const reminders = globalNodes.filter((n) => Boolean(n.reminderAt)).length;
    return reqs + reminders;
  }, [globalMessages, globalNodes, user]);

  const unsortedNodesCount = useMemo(() => {
    const colIds = new Set(collections.map((c) => c.id));
    return nodes.filter((n) => !n.collectionId || !colIds.has(n.collectionId)).length;
  }, [nodes, collections]);

  // Subscribe Space Channels & ensure #general exists for editors
  useEffect(() => {
    if (!authReady || !user || !activeSpaceId) {
      setSpaceChannels([]);
      return;
    }
    const unsub = subscribeSpaceChannels(activeSpaceId, (list) => {
      setSpaceChannels(list);
      if (list.length === 0 && canEdit && !ensuredGeneralRef.current.has(activeSpaceId)) {
        ensuredGeneralRef.current.add(activeSpaceId);
        void ensureDefaultChannel(activeSpaceId, user).catch((err) => {
          appLogger.warn('Failed to initialize default #general channel', {
            operation: 'chat.ensureDefaultChannel',
            errorCode: err instanceof SafeAppError ? err.code : 'channel_init_failed',
            error: safeSerializeError(err),
          });
        });
      }
      if (list.length > 0) {
        setActiveChatTarget((prev) => {
          if (prev.kind === 'dm') return prev;
          if (list.some((ch) => ch.id === prev.id)) return prev;
          return { kind: 'channel', id: list[0].id };
        });
      }
    });
    return unsub;
  }, [authReady, user, activeSpaceId, canEdit]);

  // Subscribe active channel or DM thread when Messages page is active
  useEffect(() => {
    if (!authReady || !user || section !== 'workspace' || workspaceView !== 'messages') {
      return;
    }
    if (activeChatTarget.kind === 'channel') {
      if (!activeSpaceId || !activeChatTarget.id) {
        setChatMessages([]);
        return;
      }
      return subscribeChannelMessages(activeSpaceId, activeChatTarget.id, setChatMessages);
    }
    if (!activeChatTarget.id) {
      setChatMessages([]);
      return;
    }
    return subscribeDirectMessages(activeChatTarget.id, setChatMessages);
  }, [authReady, user, section, workspaceView, activeSpaceId, activeChatTarget]);

  const handleSignIn = async () => {
    setAuthError('');
    setAuthBusy(true);
    try {
      await signInWithGoogle();
      setDemoMode(false);
    } catch (err) {
      setAuthError(getSafeAuthUserMessage(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleJumpToNode = (spaceId: string, nodeId: string) => {
    setActiveSpaceId(spaceId);
    setSelectedCollectionId('all');
    setFilterState(EMPTY_FILTER_STATE);
    setSelectedNodeId(nodeId);
    setConversationEntryMode('thread');
    if (spaceId) {
      setVisitedConversationSpaces((prev) => ({ ...prev, [spaceId]: true }));
    }
    setFocusedShareNodeId(null);
    setSection('workspace');
    setWorkspaceView('conversation');
  };

  const handleOpenShareTree = (spaceId: string, nodeId: string) => {
    if (spaceId) setActiveSpaceId(spaceId);
    setFocusedShareNodeId(nodeId || null);
    setSection('share');
  };

  const handleToggleFriend = useCallback(
    async (record: UsernameRecord) => {
      if (!user) return;
      if (friends.some((f) => f.uid === record.uid)) {
        await removeFriend(user.uid, record.uid);
      } else {
        await addFriendByRecord(user.uid, record);
      }
    },
    [user, friends]
  );

  const handleSendFriendRequest = useCallback(
    async (record: UsernameRecord) => {
      if (!user) return;
      await sendFriendRequest(
        {
          uid: user.uid,
          username: myPublicProfile?.username || '',
          displayName: user.displayName || myPublicProfile?.displayName || 'Member',
          photoUrl: user.photoURL || myPublicProfile?.photoUrl || '',
        },
        record
      );
    },
    [user, myPublicProfile?.username, myPublicProfile?.displayName, myPublicProfile?.photoUrl]
  );

  const handleRespondFriendRequest = useCallback(
    async (req: FriendRequest, decision: 'accepted' | 'declined') => {
      await respondToFriendRequest(req, decision);
    },
    []
  );

  const handleCancelFriendRequest = useCallback(async (requestId: string) => {
    await cancelFriendRequest(requestId);
  }, []);

  const handleExpandSpace = useCallback(
    async (spaceId: string) => {
      if (!spaceId || cachedCollectionsBySpace[spaceId]) return;
      try {
        const cols = await fetchSpaceCollections(spaceId);
        setCachedCollectionsBySpace((prev) => ({ ...prev, [spaceId]: cols }));
      } catch (err) {
        appLogger.warn('Failed to load collections for expanded space', {
          operation: 'firestore.fetchSpaceCollections',
          errorCode: err instanceof SafeAppError ? err.code : 'collections_fetch_failed',
          error: safeSerializeError(err),
        });
      }
    },
    [cachedCollectionsBySpace]
  );

  const showVisibilityNotice = useCallback((msg: string) => {
    setVisibilityNotice(msg);
    window.setTimeout(() => {
      setVisibilityNotice((cur) => (cur === msg ? '' : cur));
    }, 4000);
  }, []);

  const handleChangeCollectionVisibility = useCallback(
    async (
      collectionId: string,
      visibility: SpaceVisibility,
      sharedWithUids: string[] = [],
      options?: VisibilityOptions
    ) => {
      if (!activeSpaceId || !activeSpace) return;
      const plan = buildVisibilityMutationPlan({
        spaceId: activeSpaceId,
        spaceVisibility: activeSpace.visibility,
        spaceSharedWithUids: activeSpace.sharedWithUids,
        collections: rawCollections,
        nodes: rawNodes,
        targetKind: 'collection',
        targetId: collectionId,
        nextVisibility: visibility,
        nextSharedWithUids: sharedWithUids,
        options,
        canWidenSpace: isOwner,
      });
      if (plan.blockedBySpace) {
        showVisibilityNotice('Only the Space owner can widen the top-level Space visibility.');
        return;
      }
      await applyVisibilityMutationPlan(activeSpaceId, activeSpace.ownerId, plan);
    },
    [activeSpaceId, activeSpace, rawCollections, rawNodes, isOwner, showVisibilityNotice]
  );

  const handleUpdateNodeMedia = useCallback(
    async (nodeId: string, mediaItems: SiteMediaItem[]) => {
      if (!activeSpaceId) return;
      await updateNodeMedia(activeSpaceId, nodeId, mediaItems);
    },
    [activeSpaceId]
  );

  const handlePrivateShareNotify = useCallback(
    async (event: PrivateShareEvent) => {
      if (!user || event.recipientUids.length === 0) return;
      let sentCount = 0;
      for (const uid of event.recipientUids) {
        if (!uid || uid === user.uid) continue;
        const person = shareablePeople.find((p) => p.uid === uid);
        if (!person) continue;
        try {
          const dm = await getOrCreateDirectChat(user, {
            uid: person.uid,
            displayName: person.displayName,
            photoUrl: person.photoUrl,
          });
          const body = event.note
            ? `${event.note} — ${event.targetTitle}`
            : `Shared ${event.targetKind} privately: ${event.targetTitle}`;
          await sendDirectMessage(dm.id, user, {
            body,
            messageKind: event.targetUrl ? 'item' : 'text',
            attachmentTitle: event.targetTitle,
            attachmentUrl: event.targetUrl,
            attachmentRefKind: event.targetKind === 'site' ? 'node' : 'collection',
          });
          sentCount += 1;
        } catch (err) {
          appLogger.debug('Skipped private share DM notification', {
            operation: 'chat.privateShareNotify',
            errorCode: err instanceof SafeAppError ? err.code : 'dm_notify_failed',
          });
        }
      }
      if (sentCount > 0) {
        showVisibilityNotice(
          `Sent privately to ${sentCount} ${sentCount === 1 ? 'person' : 'people'}.`
        );
      }
    },
    [user, shareablePeople, showVisibilityNotice]
  );

  const handleChangeNodeVisibility = useCallback(
    async (
      nodeId: string,
      visibility: SpaceVisibility,
      sharedWithUids: string[] = [],
      options?: VisibilityOptions
    ) => {
      if (!activeSpaceId || !activeSpace) return;
      const plan = buildVisibilityMutationPlan({
        spaceId: activeSpaceId,
        spaceVisibility: activeSpace.visibility,
        spaceSharedWithUids: activeSpace.sharedWithUids,
        collections: rawCollections,
        nodes: rawNodes,
        targetKind: 'node',
        targetId: nodeId,
        nextVisibility: visibility,
        nextSharedWithUids: sharedWithUids,
        options,
        canWidenSpace: isOwner,
      });
      if (plan.blockedBySpace) {
        showVisibilityNotice('Only the Space owner can widen the top-level Space visibility.');
        return;
      }
      await applyVisibilityMutationPlan(activeSpaceId, activeSpace.ownerId, plan);
    },
    [activeSpaceId, activeSpace, rawCollections, rawNodes, isOwner, showVisibilityNotice]
  );

  const openCreateCollectionModal = useCallback(
    (parentId = '', kind: CollectionKind = 'folder', visibility?: SpaceVisibility) => {
      setCollectionModalDefaults({ parentId, kind, visibility });
      setCollectionModalOpen(true);
    },
    []
  );

  const handleCreateCollection = useCallback(
    async (payload: {
      title: string;
      occasion: string;
      description: string;
      visibility: SpaceVisibility;
      parentId?: string;
      kind?: CollectionKind;
      sharedWithUids?: string[];
      widenParents?: boolean;
    }) => {
      if (!activeSpaceId || !activeSpace || !user) return;
      const colId = await createCollection(activeSpaceId, user, {
        ...payload,
        sharedWithUids: payload.visibility === 'shared' ? payload.sharedWithUids : [],
      });
      if (payload.widenParents && payload.visibility !== 'private') {
        const synthetic: CollectionItem = {
          id: colId,
          spaceId: activeSpaceId,
          title: payload.title,
          occasion: payload.occasion,
          description: payload.description,
          visibility: payload.visibility,
          parentId: payload.parentId || '',
          kind: payload.kind || 'folder',
          sharedWithUids: payload.visibility === 'shared' ? payload.sharedWithUids || [] : [],
          createdBy: user.uid,
          createdAt: null,
          updatedAt: null,
        };
        const plan = buildVisibilityMutationPlan({
          spaceId: activeSpaceId,
          spaceVisibility: activeSpace.visibility,
          collections: [...rawCollections, synthetic],
          nodes: rawNodes,
          targetKind: 'collection',
          targetId: colId,
          nextVisibility: payload.visibility,
          nextSharedWithUids: payload.visibility === 'shared' ? payload.sharedWithUids : [],
          options: { widenParents: true },
          canWidenSpace: isOwner,
        });
        if (plan.blockedBySpace) {
          showVisibilityNotice(
            'Folder created, but only the Space owner can widen the top-level Space to public.'
          );
        } else {
          await applyVisibilityMutationPlan(activeSpaceId, activeSpace.ownerId, plan);
        }
      }
      setSelectedCollectionId(colId);
      setSection('workspace');
      setWorkspaceView('folder');
    },
    [activeSpaceId, activeSpace, user, rawCollections, rawNodes, isOwner, showVisibilityNotice]
  );

  const handleShareActiveSpaceToFriend = useCallback(
    async (target: ProfileTarget, role: 'editor' | 'viewer') => {
      if (!activeSpace) return;
      const existingFriend = friends.find((f) => f.uid === target.uid);
      const friendRecord: FriendRecord = existingFriend || {
        uid: target.uid,
        username: target.username || '',
        displayName: target.displayName,
        photoUrl: target.photoUrl || '',
        addedAt: null,
      };
      await shareSpaceWithFriend(activeSpace, friendRecord, role);
    },
    [activeSpace, friends]
  );

  const handleSaveMyProfile = useCallback(
    async (updates: {
      displayName: string;
      headline: string;
      bio: string;
      location: string;
      website: string;
      photoUrl?: string;
    }) => {
      if (!user) return;
      await updateUserPublicProfile(user, updates);
      const refreshed = await getUserPublicProfile(user.uid);
      setMyPublicProfile(refreshed);
    },
    [user]
  );

  useEffect(() => {
    if (!user || demoMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchPopupOpen((prev) => {
          const next = !prev;
          if (next) void refreshGlobalIndex();
          return next;
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [user, demoMode, refreshGlobalIndex]);

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-zinc-50 dark:bg-[#010101] text-zinc-500 dark:text-zinc-400 text-sm">
        Loading WishLoop...
      </div>
    );
  }

  if (demoMode) {
    return (
      <>
        <Suspense fallback={FULL_PAGE_FALLBACK}>
          <DemoWorkspace
            theme={theme}
            isSignedIn={Boolean(user)}
            authBusy={authBusy}
            onToggleTheme={toggleTheme}
            onExitDemo={() => {
              setDemoMode(false);
              if (typeof window !== 'undefined' && (window.location.search.includes('demo=1') || window.location.hash === '#demo')) {
                window.history.replaceState({}, '', '/');
              }
            }}
            onSignIn={!user ? () => setAuthModal({ open: true, mode: 'signin' }) : undefined}
          />
        </Suspense>
        {authModalMounted && (
          <Suspense fallback={null}>
            <AuthModal
              open={authModal.open}
              initialMode={authModal.mode}
              onClose={() => setAuthModal((prev) => ({ ...prev, open: false }))}
              onSuccess={() => setDemoMode(false)}
            />
          </Suspense>
        )}
      </>
    );
  }

  // Unauthenticated Landing Experience (Saasto-styled Editorial Landing)
  if (!user) {
    return (
      <>
        <Suspense fallback={FULL_PAGE_FALLBACK}>
          <LandingPage
            theme={theme}
            authBusy={authBusy}
            authError={authError}
            onSignIn={handleSignIn}
            onOpenAuth={(mode) => setAuthModal({ open: true, mode })}
            onLaunchDemo={() => setDemoMode(true)}
            onToggleTheme={toggleTheme}
          />
        </Suspense>
        {authModalMounted && (
          <Suspense fallback={null}>
            <AuthModal
              open={authModal.open}
              initialMode={authModal.mode}
              onClose={() => setAuthModal((prev) => ({ ...prev, open: false }))}
            />
          </Suspense>
        )}
      </>
    );
  }

  return (
    <PrivateShareNotifyProvider value={handlePrivateShareNotify}>
    <div className="min-h-screen bg-zinc-50 dark:bg-[#010101] text-zinc-900 dark:text-zinc-100 flex relative">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 saasto-grain opacity-[0.02] dark:opacity-[0.035]"
      />

      <Suspense
        fallback={
          <aside
            aria-hidden="true"
            className={`hidden lg:block shrink-0 border-r border-zinc-200 dark:border-white/10 bg-white dark:bg-[#040404] ${
              sidebarCollapsed ? 'w-16' : ''
            }`}
            style={!sidebarCollapsed ? { width: sidebarWidth } : undefined}
          />
        }
      >
        <WorkspaceSidebar
          collapsed={sidebarCollapsed}
          onCollapse={() => setSidebarCollapsed((prev) => !prev)}
          width={sidebarWidth}
          onResizeWidth={setSidebarWidth}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
          section={section}
          workspaceView={workspaceView}
          onSelectSection={(next) => {
            if (next !== 'share') setFocusedShareNodeId(null);
            setSection(next);
            if (next === 'search') {
              void refreshGlobalIndex();
            }
          }}
          onSelectWorkspaceView={(view) => {
            setFocusedShareNodeId(null);
            if (view === 'conversation') {
              setConversationEntryMode('tree');
            }
            setWorkspaceView(view);
            setSection('workspace');
            if (view === 'insights') {
              void refreshGlobalIndex();
            }
          }}
          onOpenSearchPopup={() => {
            setSearchPopupOpen(true);
            void refreshGlobalIndex();
          }}
          inboxBadgeCount={inboxBadgeCount}
          memberships={memberships}
          activeSpaceId={activeSpaceId}
          activeSpace={activeSpace}
          collections={collections}
          collectionsBySpace={cachedCollectionsBySpace}
          selectedCollectionId={selectedCollectionId}
          totalNodesCount={nodes.length}
          unsortedNodesCount={unsortedNodesCount}
          canEdit={canEdit}
          onSelectSpace={(spaceId) => {
            setActiveSpaceId(spaceId);
            setSelectedCollectionId('all');
            setFocusedShareNodeId(null);
            setSection('workspace');
            setWorkspaceView('folder');
          }}
          onExpandSpace={(spaceId) => void handleExpandSpace(spaceId)}
          onSelectCollection={(collectionId) => {
            setSelectedCollectionId(collectionId);
            setFocusedShareNodeId(null);
            setSection('workspace');
            setWorkspaceView('folder');
          }}
          onCreateSpace={() => setSpaceModalOpen(true)}
          onJoinSpace={() => setJoinModalOpen(true)}
          onCreateCollection={(parentId, kind) => openCreateCollectionModal(parentId || '', kind || 'folder')}
          onOpenFeedback={() =>
            setFeedbackModalState({
              open: true,
              tab: userIsFeedbackAdmin ? 'admin' : 'send',
            })
          }
          feedbackBadgeCount={openAdminFeedbackCount}
          onSignOut={() => {
            void signOutUser();
          }}
        />
      </Suspense>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 relative z-10">
        {/* Clean Minimal Top Navbar */}
        <header className="sticky top-0 z-30 bg-white/90 dark:bg-[#010101]/90 backdrop-blur-md border-b border-zinc-200 dark:border-white/10 px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {/* Mobile drawer button + brand */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="w-9 h-9 rounded-lg border border-zinc-200/80 dark:border-white/10 flex items-center justify-center text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-white/10 lg:hidden cursor-pointer shrink-0"
            >
              <Menu className="w-4 h-4" />
            </button>

            <span className="lg:hidden flex items-center gap-2 text-base font-bold tracking-tight font-display text-zinc-900 dark:text-white uppercase truncate">
              <WishLoopLogo size="xs" alt="WishLoop" />
              <span>WISHLOOP</span>
            </span>
          </div>

          {/* Utility Icon Buttons: Search -> + -> Theme -> Profile Avatar */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setSearchPopupOpen(true);
                void refreshGlobalIndex();
              }}
              aria-label="Quick search"
              title="Search (⌘K)"
              className="w-9 h-9 rounded-lg border border-zinc-200 dark:border-white/12 flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              <Search className="w-4 h-4" />
            </button>

            {activeSpace && canEdit && (
              <button
                type="button"
                onClick={() =>
                  setShareModalState({
                    open: true,
                    mode: 'create',
                    nodeType: 'loop',
                    parentNode: null,
                    editingNode: null,
                  })
                }
                aria-label="Add link"
                title="Add link"
                className="w-9 h-9 rounded-lg bg-[#FF2469] text-white hover:bg-[#E11D58] flex items-center justify-center transition-colors shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
            )}

            <NotificationMenu
              userId={user.uid}
              incomingFriendRequests={incomingFriendRequests}
              pendingNodes={pendingNotificationNodes}
              myFeedback={myFeedback}
              adminFeedback={userIsFeedbackAdmin ? adminFeedback : []}
              isAdmin={userIsFeedbackAdmin}
              onRespondFriendRequest={handleRespondFriendRequest}
              onJumpToNode={handleJumpToNode}
              onOpenFeedback={(tab) => setFeedbackModalState({ open: true, tab })}
              onOpenPeople={() => {
                setFocusedShareNodeId(null);
                setSection('share');
              }}
            />

            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
              className="w-9 h-9 rounded-lg border border-zinc-200 dark:border-white/12 flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => {
                setFocusedShareNodeId(null);
                setSection('profile');
              }}
              aria-label="Open profile"
              title={myPublicProfile?.displayName || user.displayName || 'Profile'}
              className={`rounded-full p-0.5 transition-all cursor-pointer shrink-0 ${
                section === 'profile'
                  ? 'ring-2 ring-[#FF2469] ring-offset-2 ring-offset-white dark:ring-offset-[#010101]'
                  : 'hover:ring-2 hover:ring-zinc-300 dark:hover:ring-white/25'
              }`}
            >
              <UserAvatar
                name={myPublicProfile?.displayName || user.displayName || user.email || 'Member'}
                photoUrl={
                  myPublicProfile?.photoUrl !== undefined
                    ? myPublicProfile.photoUrl
                    : user.photoURL || ''
                }
                size="md"
                shape="circle"
                accent
              />
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full min-w-0 mx-auto overflow-x-hidden">
          {visibilityNotice && (
            <div className="mb-4 px-3.5 py-2 rounded-lg border border-amber-300/70 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-800 dark:text-amber-200 flex items-center justify-between gap-2">
              <span>{visibilityNotice}</span>
              <button
                type="button"
                onClick={() => setVisibilityNotice('')}
                className="text-[11px] font-medium hover:underline cursor-pointer shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}
          {membershipsLoaded && memberships.length === 0 && seedingDefault ? (
            <div className="max-w-md mx-auto mt-16 bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl p-8 text-center">
              <div className="text-sm font-semibold text-zinc-900 dark:text-white">
                Preparing your workspace...
              </div>
            </div>
          ) : membershipsLoaded && memberships.length === 0 ? (
            <div className="max-w-xl mx-auto mt-10 bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl p-8 text-center space-y-5">
              <div className="w-11 h-11 rounded-xl bg-rose-50 dark:bg-[#FF2469]/15 text-[#E11D58] dark:text-[#FF4081] flex items-center justify-center mx-auto">
                <GitBranch className="w-5 h-5" />
              </div>
              <h1 className="text-xl font-semibold text-zinc-900 dark:text-white">
                Create your first Space
              </h1>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setSpaceModalOpen(true)}
                  className="px-4 py-2.5 text-xs font-semibold rounded-lg bg-[#FF2469] text-white hover:bg-[#E11D58] cursor-pointer"
                >
                  Create Blank Space
                </button>
                <button
                  type="button"
                  onClick={() => setJoinModalOpen(true)}
                  className="px-4 py-2.5 text-xs font-medium rounded-lg border border-zinc-200 dark:border-white/15 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-white/5 cursor-pointer"
                >
                  Join via Invite Code
                </button>
              </div>
            </div>
          ) : section === 'profile' ? (
            <Suspense fallback={VIEW_LOADING_FALLBACK}>
              <PersonalProfilePage
              currentUserId={user.uid}
              fallbackDisplayName={user.displayName || user.email?.split('@')[0] || 'Member'}
              fallbackEmail={user.email || ''}
              fallbackPhotoUrl={user.photoURL || ''}
              profileDetails={myPublicProfile}
              memberships={memberships}
              activeSpace={activeSpace}
              activeSpaceMembers={members}
              collections={collections}
              allCollectionsBySpace={cachedCollectionsBySpace}
              friends={friends}
              friendRequests={friendRequests}
              nodes={globalNodes}
              messages={globalMessages}
              decisions={globalDecisions}
              canShareActiveSpace={userRole === 'owner' && activeSpace?.visibility !== 'private'}
              onSaveProfile={handleSaveMyProfile}
              onSignOut={() => void signOutUser()}
              onRespondFriendRequest={handleRespondFriendRequest}
              onCancelFriendRequest={handleCancelFriendRequest}
              onRemoveFriend={(uid) => removeFriend(user.uid, uid)}
              onShareActiveSpace={handleShareActiveSpaceToFriend}
              onOpenSearchPopup={() => {
                setSearchPopupOpen(true);
                void refreshGlobalIndex();
              }}
              onOpenProfile={(target) => setProfileModalTarget(target)}
              onSelectSpace={(spaceId, collectionId) => {
                setActiveSpaceId(spaceId);
                setSelectedCollectionId(collectionId || 'all');
                setFocusedShareNodeId(null);
                setSection('workspace');
                setWorkspaceView('folder');
              }}
              onOpenShareSpace={(spaceId) => handleOpenShareTree(spaceId, '')}
              onOpenNode={handleJumpToNode}
            />
            </Suspense>
          ) : section === 'search' ? (
            <Suspense fallback={VIEW_LOADING_FALLBACK}>
              <SearchHistoryView
              initialQuery={searchInitialQuery}
              currentUserId={user.uid}
              friends={friends}
              friendRequests={friendRequests}
              memberships={memberships}
              members={members}
              collections={collections}
              nodes={globalNodes}
              messages={globalMessages}
              decisions={globalDecisions}
              loading={indexLoading}
              onRefresh={() => void refreshGlobalIndex()}
              onJumpToNode={handleJumpToNode}
              onAddFriend={handleToggleFriend}
              onSendFriendRequest={handleSendFriendRequest}
              onRespondFriendRequest={handleRespondFriendRequest}
              onCancelFriendRequest={handleCancelFriendRequest}
              onRemoveFriend={(uid) => removeFriend(user.uid, uid)}
              onOpenProfile={(target) => setProfileModalTarget(target)}
            />
            </Suspense>
          ) : section === 'share' && activeSpace ? (
            <Suspense fallback={VIEW_LOADING_FALLBACK}>
              <SharePageView
              space={activeSpace}
              members={members}
              collections={collections}
              nodes={nodes}
              nodesCount={nodes.length}
              focusedNodeId={focusedShareNodeId}
              currentUser={user}
              userRole={userRole}
              canEdit={canEdit}
              friendRequests={friendRequests}
              shareablePeople={shareablePeople}
              onSendFriendRequest={handleSendFriendRequest}
              onRespondFriendRequest={handleRespondFriendRequest}
              onCancelFriendRequest={handleCancelFriendRequest}
              onChangeFolderVisibility={handleChangeCollectionVisibility}
              onChangeNodeVisibility={handleChangeNodeVisibility}
              onShareLink={() =>
                setShareModalState({
                  open: true,
                  mode: 'create',
                  nodeType: 'loop',
                  parentNode: null,
                  editingNode: null,
                })
              }
              onCreateFolder={() => openCreateCollectionModal('', 'folder')}
              onCreatePublicFolder={() => openCreateCollectionModal('', 'folder', 'public')}
              onOpenSearchPopup={() => {
                setSearchPopupOpen(true);
                void refreshGlobalIndex();
              }}
              onOpenProfile={(target) => setProfileModalTarget(target)}
              onJumpToWorkspaceNode={handleJumpToNode}
              onAddChildNode={(nodeType, parent) =>
                setShareModalState({
                  open: true,
                  mode: 'create',
                  nodeType,
                  parentNode: parent,
                  editingNode: null,
                })
              }
              onEditNodeDetails={(n) =>
                setShareModalState({
                  open: true,
                  mode: 'edit',
                  nodeType: n.nodeType,
                  parentNode: null,
                  editingNode: n,
                })
              }
              onDecisionChange={async (target, toStatus, reason) => {
                await updateNodeDecision(activeSpaceId, target, user, toStatus, reason);
              }}
              onPostMessage={async (target, payload) => {
                await postBranchMessage(activeSpaceId, target, user, payload);
              }}
              onResolveRequest={async (target, msgId) => {
                await resolveBranchRequest(activeSpaceId, target, msgId);
              }}
            />
            </Suspense>
          ) : (
            <Suspense fallback={VIEW_LOADING_FALLBACK}>
            <div className="space-y-4">
              {workspaceView === 'home' && activeSpace && (
                <HomeCanvasView
                  space={activeSpace}
                  collections={collections}
                  nodes={nodes}
                  members={members}
                  decisions={globalDecisions.length > 0 ? globalDecisions : decisions}
                  globalMessages={globalMessages}
                  channels={spaceChannels}
                  currentUserId={user.uid}
                  theme={theme}
                  canEdit={canEdit}
                  onOpenNode={(nodeId) => {
                    setSelectedNodeId(nodeId);
                    setConversationEntryMode('thread');
                    if (activeSpaceId) {
                      setVisitedConversationSpaces((prev) => ({ ...prev, [activeSpaceId]: true }));
                    }
                    setWorkspaceView('conversation');
                  }}
                  onOpenFolder={(colId) => {
                    setSelectedCollectionId(colId);
                    setWorkspaceView('folder');
                  }}
                  onOpenProfile={(target) => setProfileModalTarget(target)}
                  onPostMessage={async (target, payload) => {
                    await postBranchMessage(activeSpaceId, target, user, payload);
                  }}
                  onSendChannelMessage={async (channelId, body) => {
                    await sendChannelMessage(activeSpaceId, channelId, user, {
                      body,
                      messageKind: 'text',
                    });
                  }}
                  onOpenMessages={(channelId) => {
                    if (channelId) {
                      setActiveChatTarget({ kind: 'channel', id: channelId });
                    }
                    setWorkspaceView('messages');
                  }}
                />
              )}

              {workspaceView === 'messages' && activeSpace && (
                <MessagesPage
                  space={activeSpace}
                  members={members}
                  friends={friends}
                  nodes={nodes}
                  collections={collections}
                  currentUserId={user.uid}
                  currentUserName={user.displayName || user.email?.split('@')[0] || 'Member'}
                  canEditChannels={canEdit}
                  isOwner={isOwner}
                  channels={spaceChannels}
                  directChats={directChats}
                  activeTarget={activeChatTarget}
                  messages={chatMessages}
                  onSelectTarget={setActiveChatTarget}
                  onCreateChannel={async (name, description) => {
                    const created = await createSpaceChannel(activeSpaceId, user, {
                      name,
                      description,
                    });
                    setActiveChatTarget({ kind: 'channel', id: created.id });
                  }}
                  onStartDirectChat={async (peer) => {
                    const chat = await getOrCreateDirectChat(user, peer);
                    setActiveChatTarget({ kind: 'dm', id: chat.id });
                  }}
                  onSendMessage={async (payload) => {
                    if (activeChatTarget.kind === 'channel') {
                      await sendChannelMessage(activeSpaceId, activeChatTarget.id, user, payload);
                    } else {
                      await sendDirectMessage(activeChatTarget.id, user, payload);
                    }
                  }}
                  onEditMessage={async (msg, nextBody) => {
                    if (activeChatTarget.kind === 'channel') {
                      await editChannelMessage(
                        activeSpaceId,
                        activeChatTarget.id,
                        msg.id,
                        nextBody,
                        msg.codeLanguage
                      );
                    } else {
                      await editDirectMessage(activeChatTarget.id, msg.id, nextBody, msg.codeLanguage);
                    }
                  }}
                  onDeleteMessage={async (msg) => {
                    if (activeChatTarget.kind === 'channel') {
                      await deleteChannelMessage(activeSpaceId, activeChatTarget.id, msg.id);
                    } else {
                      await deleteDirectMessage(activeChatTarget.id, msg.id);
                    }
                  }}
                  onToggleReaction={async (msg, emoji) => {
                    if (activeChatTarget.kind === 'channel') {
                      await toggleChannelReaction(
                        activeSpaceId,
                        activeChatTarget.id,
                        msg,
                        emoji,
                        user.uid
                      );
                    } else {
                      await toggleDirectReaction(activeChatTarget.id, msg, emoji, user.uid);
                    }
                  }}
                  onTogglePin={async (msg) => {
                    if (activeChatTarget.kind === 'channel') {
                      await toggleChannelPin(activeSpaceId, activeChatTarget.id, msg);
                    } else {
                      await toggleDirectPin(activeChatTarget.id, msg);
                    }
                  }}
                  onOpenNode={(nodeId) => {
                    setSelectedNodeId(nodeId);
                    setConversationEntryMode('thread');
                    if (activeSpaceId) {
                      setVisitedConversationSpaces((prev) => ({ ...prev, [activeSpaceId]: true }));
                    }
                    setWorkspaceView('conversation');
                  }}
                  onOpenFolder={(colId) => {
                    setSelectedCollectionId(colId);
                    setWorkspaceView('folder');
                  }}
                  onOpenProfile={(target) => setProfileModalTarget(target)}
                />
              )}

              {workspaceView === 'conversation' && (
                <ConversationWorkspacePane
                  nodes={nodes}
                  filteredNodes={filteredNodes}
                  rootLoops={rootLoops}
                  space={activeSpace}
                  collections={collections}
                  shareablePeople={shareablePeople}
                  filterState={filterState}
                  onChangeFilterState={setFilterState}
                  selectedNode={selectedNode}
                  selectedNodeId={selectedNodeId}
                  ancestors={selectedNodeAncestors}
                  childrenNodes={selectedNodeChildren}
                  messages={messages}
                  decisions={decisions}
                  members={members}
                  currentUserId={user.uid}
                  userRole={userRole}
                  canEdit={canEdit}
                  onSelectNode={(id) => setSelectedNodeId(id)}
                  onShareNewLoop={() =>
                    setShareModalState({
                      open: true,
                      mode: 'create',
                      nodeType: 'loop',
                      parentNode: null,
                      editingNode: null,
                    })
                  }
                  onAddChild={(nodeType, parent) =>
                    setShareModalState({
                      open: true,
                      mode: 'create',
                      nodeType,
                      parentNode: parent,
                      editingNode: null,
                    })
                  }
                  onEditNode={(n) =>
                    setShareModalState({
                      open: true,
                      mode: 'edit',
                      nodeType: n.nodeType,
                      parentNode: null,
                      editingNode: n,
                    })
                  }
                  onDecisionChange={async (target, toStatus, reason) => {
                    await updateNodeDecision(activeSpaceId, target, user, toStatus, reason);
                  }}
                  onPostMessage={async (target, payload) => {
                    await postBranchMessage(activeSpaceId, target, user, payload);
                  }}
                  onResolveRequest={async (target, msgId) => {
                    await resolveBranchRequest(activeSpaceId, target, msgId);
                  }}
                  onChangeNodeVisibility={handleChangeNodeVisibility}
                  onUpdateNodeMedia={handleUpdateNodeMedia}
                  onOpenProfile={(target) => setProfileModalTarget(target)}
                  onOpenShareTree={handleOpenShareTree}
                  entryMode={conversationEntryMode}
                  onExitTreeMode={() => {
                    setConversationEntryMode('thread');
                    if (activeSpaceId) {
                      setVisitedConversationSpaces((prev) => ({ ...prev, [activeSpaceId]: true }));
                    }
                  }}
                />
              )}

              {workspaceView === 'unsorted' && activeSpace && (
                <UnsortedView
                  nodes={nodes}
                  collections={collections}
                  canEdit={canEdit}
                  onOpenNode={(id) => {
                    setSelectedNodeId(id);
                    setConversationEntryMode('thread');
                    if (activeSpaceId) {
                      setVisitedConversationSpaces((prev) => ({ ...prev, [activeSpaceId]: true }));
                    }
                    setWorkspaceView('conversation');
                  }}
                  onEditNode={(n) =>
                    setShareModalState({
                      open: true,
                      mode: 'edit',
                      nodeType: n.nodeType,
                      parentNode: null,
                      editingNode: n,
                    })
                  }
                  onAddUnsortedItem={() => {
                    setSelectedCollectionId('all');
                    setShareModalState({
                      open: true,
                      mode: 'create',
                      nodeType: 'loop',
                      parentNode: null,
                      editingNode: null,
                    });
                  }}
                  onMoveToFolder={async (target, colId) => {
                    await moveNodeToCollection(activeSpaceId, target.id, colId);
                  }}
                />
              )}

              {workspaceView === 'cards' && (
                <CardGridView
                  nodes={filteredNodes}
                  allNodes={nodes}
                  collections={collections}
                  members={members}
                  filterState={filterState}
                  onChangeFilterState={setFilterState}
                  selectedNodeId={selectedNodeId}
                  onOpenNode={(id) => {
                    setSelectedNodeId(id);
                    setConversationEntryMode('thread');
                    if (activeSpaceId) {
                      setVisitedConversationSpaces((prev) => ({ ...prev, [activeSpaceId]: true }));
                    }
                    setWorkspaceView('conversation');
                  }}
                  onOpenProfile={(target) => setProfileModalTarget(target)}
                />
              )}

              {workspaceView === 'comparison' && (
                <ComparisonView
                  allNodes={nodes}
                  loopNodes={activeLoopBranchNodes}
                  rootLoops={rootLoops}
                  selectedRootLoopId={activeRootLoopId}
                  userRole={userRole}
                  theme={theme}
                  filterState={filterState}
                  onChangeFilterState={setFilterState}
                  members={members}
                  collections={collections}
                  onSelectRootLoop={(loopId) => setSelectedNodeId(loopId)}
                  onOpenNode={(id) => {
                    setSelectedNodeId(id);
                    setConversationEntryMode('thread');
                    if (activeSpaceId) {
                      setVisitedConversationSpaces((prev) => ({ ...prev, [activeSpaceId]: true }));
                    }
                    setWorkspaceView('conversation');
                  }}
                  onQuickDecision={async (target, toStatus) => {
                    await updateNodeDecision(activeSpaceId, target, user, toStatus, '');
                  }}
                  onOpenProfile={(target) => setProfileModalTarget(target)}
                />
              )}

              {workspaceView === 'folder' && activeSpace && (
                <FolderPageView
                  space={activeSpace}
                  collections={collections}
                  nodes={filteredNodes}
                  allNodes={nodes}
                  selectedCollectionId={selectedCollectionId}
                  currentUserId={user.uid}
                  members={members}
                  shareablePeople={shareablePeople}
                  userRole={userRole}
                  filterState={filterState}
                  onChangeFilterState={setFilterState}
                  onSelectFolder={(cid) => {
                    setSelectedCollectionId(cid);
                    setWorkspaceView('folder');
                  }}
                  onOpenNode={(id) => {
                    setSelectedNodeId(id);
                    setConversationEntryMode('thread');
                    if (activeSpaceId) {
                      setVisitedConversationSpaces((prev) => ({ ...prev, [activeSpaceId]: true }));
                    }
                    setWorkspaceView('conversation');
                  }}
                  onOpenCreateCollection={(parentId, kind, vis) =>
                    openCreateCollectionModal(parentId || '', kind || 'folder', vis)
                  }
                  onAddLoopInFolder={(colId) => {
                    setSelectedCollectionId(colId || 'all');
                    setShareModalState({
                      open: true,
                      mode: 'create',
                      nodeType: 'loop',
                      parentNode: null,
                      editingNode: null,
                    });
                  }}
                  onAddChildNode={(nodeType, parent) =>
                    setShareModalState({
                      open: true,
                      mode: 'create',
                      nodeType,
                      parentNode: parent,
                      editingNode: null,
                    })
                  }
                  onEditNodeDetails={(n) =>
                    setShareModalState({
                      open: true,
                      mode: 'edit',
                      nodeType: n.nodeType,
                      parentNode: null,
                      editingNode: n,
                    })
                  }
                  onDecisionChange={async (target, toStatus, reason) => {
                    await updateNodeDecision(activeSpaceId, target, user, toStatus, reason);
                  }}
                  onPostMessage={async (target, payload) => {
                    await postBranchMessage(activeSpaceId, target, user, payload);
                  }}
                  onResolveRequest={async (target, msgId) => {
                    await resolveBranchRequest(activeSpaceId, target, msgId);
                  }}
                  onChangeCollectionVisibility={handleChangeCollectionVisibility}
                  onChangeNodeVisibility={handleChangeNodeVisibility}
                  onUpdateNodeMedia={handleUpdateNodeMedia}
                  onChangeSpaceVisibility={
                    isOwner && activeSpace
                      ? async (vis, uids = [], options) => {
                          const cleanUids = vis === 'shared' ? uids : [];
                          if (options?.applyToChildren) {
                            await applyVisibilityMutationPlan(activeSpace.id, activeSpace.ownerId, {
                              ops: [
                                {
                                  kind: 'space',
                                  id: activeSpace.id,
                                  visibility: vis,
                                  sharedWithUids: cleanUids,
                                },
                                ...rawCollections.map((c) => ({
                                  kind: 'collection' as const,
                                  id: c.id,
                                  visibility: vis,
                                  sharedWithUids: cleanUids,
                                })),
                                ...rawNodes.map((n) => ({
                                  kind: 'node' as const,
                                  id: n.id,
                                  visibility: vis,
                                  sharedWithUids: cleanUids,
                                })),
                              ],
                              newSpaceVisibility: vis,
                              newSpaceSharedWithUids: cleanUids,
                              widenedAncestorIds: [],
                              pinnedSiblingIds: [],
                              blockedBySpace: false,
                            });
                            return;
                          }
                          await updateSpaceDetails(activeSpace.id, user.uid, {
                            name: activeSpace.name,
                            description: activeSpace.description,
                            visibility: vis,
                            sharedWithUids: cleanUids,
                          });
                        }
                      : undefined
                  }
                  onOpenShareTree={handleOpenShareTree}
                  onOpenProfile={(target) => setProfileModalTarget(target)}
                  onMoveCollection={
                    canEdit && activeSpace
                      ? async (collectionId, nextParentId) => {
                          await moveCollectionToParent(
                            activeSpace.id,
                            collectionId,
                            nextParentId,
                            rawCollections
                          );
                        }
                      : undefined
                  }
                  onCopyCollection={
                    canEdit && activeSpace
                      ? async (collection, nextParentId) => {
                          await copyCollectionToParent(
                            activeSpace.id,
                            user,
                            collection,
                            nextParentId,
                            rawNodes
                          );
                        }
                      : undefined
                  }
                  onMoveNodes={
                    canEdit && activeSpace
                      ? async (nodeIds, nextCollectionId) => {
                          await Promise.all(
                            nodeIds.map((id) =>
                              moveNodeToCollection(activeSpace.id, id, nextCollectionId)
                            )
                          );
                        }
                      : undefined
                  }
                  onCopyNodes={
                    canEdit && activeSpace
                      ? async (targetNodes, nextCollectionId) => {
                          for (const node of targetNodes) {
                            await copyNodeToCollection(
                              activeSpace.id,
                              user,
                              node,
                              nextCollectionId
                            );
                          }
                        }
                      : undefined
                  }
                  onDeleteNodes={
                    canEdit && activeSpace
                      ? async (nodeIds) => {
                          const idSet = new Set(nodeIds);
                          const deletable: string[] = [];
                          let skipped = 0;
                          for (const node of rawNodes) {
                            if (!idSet.has(node.id)) continue;
                            const allowed =
                              isOwner ||
                              (node.sharerId === user.uid && (node.messageCount || 0) === 0);
                            if (allowed) {
                              deletable.push(node.id);
                            } else {
                              skipped += 1;
                            }
                          }
                          await Promise.all(
                            deletable.map((id) => deleteLoopNode(activeSpace.id, id))
                          );
                          if (skipped > 0) {
                            showVisibilityNotice(
                              skipped === nodeIds.length
                                ? 'Only the Space owner (or the author before replies) can delete selected items.'
                                : `Deleted ${deletable.length} item${deletable.length === 1 ? '' : 's'}. ${skipped} required owner permission.`
                            );
                          }
                        }
                      : undefined
                  }
                />
              )}

              {workspaceView === 'insights' && (
                <InsightsView
                  spaceNodes={filteredNodes}
                  collections={collections}
                  members={members}
                  decisions={globalDecisions.length > 0 ? globalDecisions : decisions}
                  memberships={memberships}
                  globalNodes={globalNodes}
                  globalMessages={globalMessages}
                  currentUserId={user.uid}
                  theme={theme}
                  loading={indexLoading}
                  filterState={filterState}
                  onChangeFilterState={setFilterState}
                  onRefresh={() => void refreshGlobalIndex()}
                  onJumpToNode={handleJumpToNode}
                  onOpenProfile={(target) => setProfileModalTarget(target)}
                />
              )}
            </div>
            </Suspense>
          )}
        </main>
      </div>

      {/* Modals */}
      {shareModalMounted && (
        <Suspense fallback={null}>
          <ShareLinkModal
            open={shareModalState.open}
            mode={shareModalState.mode}
            nodeType={shareModalState.nodeType}
            parentNode={shareModalState.parentNode}
            editingNode={shareModalState.editingNode}
            collections={collections}
            members={members}
            defaultCollectionId={
              selectedCollectionId !== 'all' && collections.some((c) => c.id === selectedCollectionId)
                ? selectedCollectionId
                : ''
            }
            onClose={() =>
              setShareModalState((prev) => ({ ...prev, open: false }))
            }
            onSubmit={async (payload) => {
              if (!activeSpaceId || !user) return;
              if (shareModalState.mode === 'edit' && shareModalState.editingNode) {
                await updateNodeDetails(activeSpaceId, shareModalState.editingNode.id, payload);
              } else {
                const targetCol = payload.collectionId
                  ? collections.find((c) => c.id === payload.collectionId)
                  : undefined;
                const inheritedVisibility =
                  shareModalState.parentNode?.visibility ||
                  targetCol?.visibility ||
                  activeSpace?.visibility ||
                  'private';
                const inheritedSharedWith =
                  inheritedVisibility === 'shared'
                    ? shareModalState.parentNode?.sharedWithUids ||
                      targetCol?.sharedWithUids ||
                      activeSpace?.sharedWithUids ||
                      []
                    : [];
                const createdId = await createLoopNode(activeSpaceId, user, {
                  ...payload,
                  nodeType: shareModalState.nodeType,
                  parentNode: shareModalState.parentNode,
                  visibility: inheritedVisibility,
                  sharedWithUids: inheritedSharedWith,
                });
                setSelectedNodeId(createdId);
              }
            }}
          />
        </Suspense>
      )}

      {spaceModalMounted && (
        <Suspense fallback={null}>
          <CreateSpaceModal
            open={spaceModalOpen}
            collections={collections}
            spaceName={activeSpace?.name || 'Space'}
            spaceVisibility={activeSpace?.visibility || 'private'}
            availableUsers={shareablePeople}
            defaultParentId={selectedCollectionId !== 'all' ? selectedCollectionId : ''}
            defaultTab="folder"
            canEditInSpace={Boolean(activeSpace && canEdit)}
            onClose={() => setSpaceModalOpen(false)}
            onCreateCollection={activeSpace && canEdit ? handleCreateCollection : undefined}
            onQuickAddLink={
              activeSpace && canEdit
                ? () =>
                    setShareModalState({
                      open: true,
                      mode: 'create',
                      nodeType: 'loop',
                      parentNode: null,
                      editingNode: null,
                    })
                : undefined
            }
            onCreate={async (payload) => {
              const newId = await createSpace(user, payload);
              setActiveSpaceId(newId);
              setSelectedCollectionId('all');
              setSection('workspace');
              setWorkspaceView('folder');
            }}
          />
        </Suspense>
      )}

      {collectionModalMounted && (
        <Suspense fallback={null}>
          <CreateCollectionModal
            open={collectionModalOpen}
            collections={collections}
            defaultParentId={collectionModalDefaults.parentId}
            defaultKind={collectionModalDefaults.kind}
            defaultVisibility={
              collectionModalDefaults.visibility ||
              (() => {
                if (collectionModalDefaults.parentId && activeSpace) {
                  const parentCol = rawCollections.find((c) => c.id === collectionModalDefaults.parentId);
                  if (parentCol) {
                    return resolveCollectionVisibility(
                      activeSpace.visibility,
                      rawCollections,
                      parentCol,
                      activeSpace.name
                    ).visibility;
                  }
                }
                return activeSpace?.visibility === 'private' ? 'private' : 'shared';
              })()
            }
            spaceVisibility={activeSpace?.visibility || 'shared'}
            spaceName={activeSpace?.name || 'Space'}
            availableUsers={shareablePeople}
            onClose={() => setCollectionModalOpen(false)}
            onCreate={handleCreateCollection}
          />
        </Suspense>
      )}

      {joinModalMounted && (
        <Suspense fallback={null}>
          <JoinInviteModal
            open={joinModalOpen}
            initialCode={pendingInviteCode}
            userEmail={user.email || ''}
            onClose={() => {
              setJoinModalOpen(false);
              setPendingInviteCode('');
              if (window.location.search.includes('invite=')) {
                window.history.replaceState({}, '', '/');
              }
            }}
            onJoin={async (invite: SpaceInvite) => {
              await acceptSpaceInvite(invite, user);
              setActiveSpaceId(invite.spaceId);
              setSection('workspace');
            }}
          />
        </Suspense>
      )}

      {searchPopupMounted && (
        <Suspense fallback={null}>
          <SearchQuickModal
            open={searchPopupOpen}
            initialQuery={searchInitialQuery}
            currentUserId={user.uid}
            friends={friends}
            friendRequests={friendRequests}
            members={members}
            memberships={memberships}
            nodes={globalNodes}
            messages={globalMessages}
            decisions={globalDecisions}
            onClose={() => setSearchPopupOpen(false)}
            onJumpToNode={handleJumpToNode}
            onSubmitToSearchPage={(q) => {
              setSearchInitialQuery(q);
              setSection('search');
            }}
            onAddFriend={handleToggleFriend}
            onSendFriendRequest={handleSendFriendRequest}
            onRespondFriendRequest={handleRespondFriendRequest}
            onCancelFriendRequest={handleCancelFriendRequest}
            onRemoveFriend={(uid) => removeFriend(user.uid, uid)}
            onOpenProfile={(target) => setProfileModalTarget(target)}
          />
        </Suspense>
      )}

      {profileModalMounted && (
        <Suspense fallback={null}>
          <ProfileModal
            target={profileModalTarget}
            currentUserId={user.uid}
            friends={friends}
            friendRequests={friendRequests}
            memberships={memberships}
            members={members}
            activeSpace={activeSpace}
            allCollections={collections}
            canShareActiveSpace={userRole === 'owner' && activeSpace?.visibility !== 'private'}
            nodes={globalNodes}
            messages={globalMessages}
            decisions={globalDecisions}
            onClose={() => setProfileModalTarget(null)}
            onToggleFriend={handleToggleFriend}
            onSendFriendRequest={handleSendFriendRequest}
            onRespondFriendRequest={handleRespondFriendRequest}
            onCancelFriendRequest={handleCancelFriendRequest}
            onRemoveFriend={(uid) => removeFriend(user.uid, uid)}
            onShareActiveSpace={handleShareActiveSpaceToFriend}
            onSwitchProfile={(nextTarget) => setProfileModalTarget(nextTarget)}
            onOpenNode={handleJumpToNode}
            onSelectSpace={(spaceId, collectionId) => {
              setActiveSpaceId(spaceId);
              setSelectedCollectionId(collectionId || 'all');
              setFocusedShareNodeId(null);
              setSection('workspace');
              setWorkspaceView('folder');
            }}
          />
        </Suspense>
      )}

      {feedbackModalMounted && (
        <Suspense fallback={null}>
          <FeedbackModal
            open={feedbackModalState.open}
            onClose={() => setFeedbackModalState((prev) => ({ ...prev, open: false }))}
            user={user}
            source="app"
            authorNameOverride={myPublicProfile?.displayName || user.displayName || undefined}
            authorPhotoOverride={
              myPublicProfile?.photoUrl !== undefined
                ? myPublicProfile.photoUrl
                : user.photoURL || undefined
            }
            initialTab={feedbackModalState.tab}
            myFeedback={myFeedback}
            adminFeedback={userIsFeedbackAdmin ? adminFeedback : []}
          />
        </Suspense>
      )}
    </div>
    </PrivateShareNotifyProvider>
  );
}
