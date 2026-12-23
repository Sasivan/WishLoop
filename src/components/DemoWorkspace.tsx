import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { Timestamp } from 'firebase/firestore';
import {
  ArrowLeft,
  Menu,
  Moon,
  Plus,
  RotateCcw,
  Search,
  Sun,
  UserCheck,
} from 'lucide-react';
import {
  createInitialDemoState,
  DEMO_DIRECTORY_USERS,
  DEMO_PERSONAS,
  DEMO_USER_PROFILES,
  type DemoDirectoryProfile,
  type DemoState,
} from '../data/demoSeed';
import {
  channelMsgKey,
  createInitialDemoChatState,
  type DemoChatState,
} from '../data/demoChatSeed';
import { deterministicChatId, normalizeChannelSlug } from '../services/chatService';
import type {
  AppSection,
  BranchMessage,
  ChatChannel,
  ChatMessage,
  ChatMessageKind,
  CollectionItem,
  CollectionKind,
  DecisionEvent,
  DecisionStatus,
  DirectChat,
  FriendRequest,
  LoopNode,
  MemberRole,
  MessageType,
  NodeType,
  ProfileTarget,
  SiteMediaItem,
  Space,
  SpaceInvite,
  SpaceVisibility,
  UsernameRecord,
  WorkspaceView,
} from '../types/wishloop';
import { DECISION_LABELS } from '../types/wishloop';
import {
  EMPTY_FILTER_STATE,
  evaluateFilterState,
  type AdvancedFilterState,
} from '../utils/filterEngine';
import {
  buildVisibilityMutationPlan,
  canAccessResolved,
  resolveCollectionVisibility,
  resolveNodeVisibility,
  type VisibilityOptions,
} from '../utils/visibility';
import { extractDomain, slugId } from '../utils/urlSafety';
import { useLazyMounted } from '../utils/useLazyMounted';
import type { MembersDemoAdapter } from './SharePageView';
import {
  PrivateShareNotifyProvider,
  type PrivateShareEvent,
  type ShareablePerson,
} from './VisibilityControl';
import { auth, signOutUser } from '../firebase';
import { NotificationMenu } from './ui/NotificationMenu';
import { UserAvatar } from './ui/UserAvatar';
import { CustomSelect } from './ui/CustomSelect';
import { getDescendantCollectionIds } from './ui/FolderTreePicker';
import { WorkspaceSidebar } from './ui/WorkspaceSidebar';

const CardGridView = lazy(() =>
  import('./CardGridView').then((m) => ({ default: m.CardGridView }))
);
const ComparisonView = lazy(() =>
  import('./ComparisonView').then((m) => ({ default: m.ComparisonView }))
);
const FolderPageView = lazy(() =>
  import('./FolderPageView').then((m) => ({ default: m.FolderPageView }))
);
const HomeCanvasView = lazy(() =>
  import('./HomeCanvasView').then((m) => ({ default: m.HomeCanvasView }))
);
const InsightsView = lazy(() =>
  import('./InsightsView').then((m) => ({ default: m.InsightsView }))
);
const MessagesPage = lazy(() =>
  import('./messages/MessagesPage').then((m) => ({ default: m.MessagesPage }))
);
const PersonalProfilePage = lazy(() =>
  import('./PersonalProfilePage').then((m) => ({ default: m.PersonalProfilePage }))
);
const ProfileModal = lazy(() =>
  import('./ProfileModal').then((m) => ({ default: m.ProfileModal }))
);
const SearchHistoryView = lazy(() =>
  import('./SearchHistoryView').then((m) => ({ default: m.SearchHistoryView }))
);
const SearchQuickModal = lazy(() =>
  import('./SearchQuickModal').then((m) => ({ default: m.SearchQuickModal }))
);
const ShareLinkModal = lazy(() =>
  import('./ShareLinkModal').then((m) => ({ default: m.ShareLinkModal }))
);
const SharePageView = lazy(() =>
  import('./SharePageView').then((m) => ({ default: m.SharePageView }))
);
const CreateCollectionModal = lazy(() =>
  import('./SpaceModals').then((m) => ({ default: m.CreateCollectionModal }))
);
const CreateSpaceModal = lazy(() =>
  import('./SpaceModals').then((m) => ({ default: m.CreateSpaceModal }))
);
const UnsortedView = lazy(() =>
  import('./UnsortedView').then((m) => ({ default: m.UnsortedView }))
);
const ConversationWorkspacePane = lazy(() =>
  import('./ui/ConversationWorkspacePane').then((m) => ({
    default: m.ConversationWorkspacePane,
  }))
);
const FeedbackModal = lazy(() =>
  import('./FeedbackModal').then((m) => ({ default: m.FeedbackModal }))
);
import { WishLoopLogo } from './ui/WishLoopLogo';

const DEMO_VIEW_FALLBACK = (
  <div className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white/80 dark:bg-[#080808]/80 p-8 flex items-center justify-center min-h-[320px] text-xs text-zinc-500 dark:text-zinc-400">
    Loading view...
  </div>
);

interface DemoWorkspaceProps {
  theme: 'light' | 'dark';
  isSignedIn: boolean;
  authBusy?: boolean;
  onToggleTheme: () => void;
  onExitDemo: () => void;
  onSignIn?: () => void;
}

export function DemoWorkspace({
  theme,
  isSignedIn,
  authBusy = false,
  onToggleTheme,
  onExitDemo,
  onSignIn,
}: DemoWorkspaceProps) {
  const [demoState, setDemoState] = useState<DemoState>(() => createInitialDemoState());
  const [demoChat, setDemoChat] = useState<DemoChatState>(() => {
    const initial = createInitialDemoState();
    return createInitialDemoChatState(initial.spaces, initial.nodesBySpace);
  });
  const [activeChatTarget, setActiveChatTarget] = useState<{ kind: 'channel' | 'dm'; id: string }>({
    kind: 'channel',
    id: 'general',
  });
  const [personaId, setPersonaId] = useState<string>(DEMO_PERSONAS[0].uid);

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

  const [activeSpaceId, setActiveSpaceId] = useState<string>('demo_space_studio');
  const [selectedCollectionId, setSelectedCollectionId] = useState<string>('all');
  const [filterState, setFilterState] = useState<AdvancedFilterState>(EMPTY_FILTER_STATE);
  const [searchPopupOpen, setSearchPopupOpen] = useState(false);
  const [searchInitialQuery, setSearchInitialQuery] = useState('');
  const [selectedNodeId, setSelectedNodeId] = useState<string>('demo_node_aeron');
  const [conversationEntryMode, setConversationEntryMode] = useState<'tree' | 'thread'>('tree');
  const [visitedConversationSpaces, setVisitedConversationSpaces] = useState<Record<string, boolean>>({});
  const [focusedShareNodeId, setFocusedShareNodeId] = useState<string | null>(null);
  const [demoProfilesMap, setDemoProfilesMap] =
    useState<Record<string, DemoDirectoryProfile>>(DEMO_USER_PROFILES);
  const [profileModalTarget, setProfileModalTarget] = useState<ProfileTarget | null>(null);
  const [feedbackOpen, setFeedbackOpen] = useState(false);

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

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchPopupOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const [spaceModalOpen, setSpaceModalOpen] = useState(false);
  const [collectionModalOpen, setCollectionModalOpen] = useState(false);
  const [collectionModalDefaults, setCollectionModalDefaults] = useState<{
    parentId: string;
    kind: CollectionKind;
    visibility?: SpaceVisibility;
  }>({ parentId: '', kind: 'folder' });
  const [visibilityNotice, setVisibilityNotice] = useState('');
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

  const shareModalMounted = useLazyMounted(shareModalState.open);
  const spaceModalMounted = useLazyMounted(spaceModalOpen);
  const collectionModalMounted = useLazyMounted(collectionModalOpen);
  const searchPopupMounted = useLazyMounted(searchPopupOpen);
  const profileModalMounted = useLazyMounted(Boolean(profileModalTarget));
  const feedbackModalMounted = useLazyMounted(feedbackOpen);

  const activePersona = useMemo(
    () => DEMO_PERSONAS.find((p) => p.uid === personaId) || DEMO_PERSONAS[0],
    [personaId]
  );

  // Strict privacy isolation: only show spaces activePersona can access (private spaces only for owner)
  const visibleMemberships = useMemo(
    () =>
      demoState.memberships.filter((m) => {
        const sp = demoState.spaces[m.spaceId];
        const isMember = (demoState.membersBySpace[m.spaceId] || []).some(
          (mem) => mem.uid === activePersona.uid
        );
        if (!isMember) return false;
        if (sp?.visibility === 'private' && sp.ownerId !== activePersona.uid) {
          return false;
        }
        return true;
      }),
    [demoState.memberships, demoState.spaces, demoState.membersBySpace, activePersona.uid]
  );

  useEffect(() => {
    if (visibleMemberships.length === 0) return;
    if (!visibleMemberships.some((m) => m.spaceId === activeSpaceId)) {
      const nextId = visibleMemberships[0].spaceId;
      setActiveSpaceId(nextId);
      setSelectedCollectionId('all');
      setSelectedNodeId(demoState.nodesBySpace[nextId]?.[0]?.id || '');
      setFocusedShareNodeId(null);
    }
  }, [visibleMemberships, activeSpaceId, demoState.nodesBySpace]);

  const activeSpace = demoState.spaces[activeSpaceId] || null;
  const members = useMemo(
    () => demoState.membersBySpace[activeSpaceId] || [],
    [demoState.membersBySpace, activeSpaceId]
  );
  const rawCollections = useMemo(
    () => demoState.collectionsBySpace[activeSpaceId] || [],
    [demoState.collectionsBySpace, activeSpaceId]
  );
  const rawNodes = useMemo(
    () => demoState.nodesBySpace[activeSpaceId] || [],
    [demoState.nodesBySpace, activeSpaceId]
  );

  const userRole: MemberRole = useMemo(() => {
    const memberEntry = members.find((m) => m.uid === activePersona.uid);
    return memberEntry?.role || activePersona.role;
  }, [members, activePersona]);

  const canEdit = userRole === 'owner' || userRole === 'editor';
  const isOwner = userRole === 'owner';

  const collections = useMemo(() => {
    const spaceVis = activeSpace.visibility || 'shared';
    const spaceSharedUids = activeSpace.sharedWithUids || [];
    return rawCollections.filter((c) => {
      const resolved = resolveCollectionVisibility(
        spaceVis,
        rawCollections,
        c,
        activeSpace.name,
        spaceSharedUids
      );
      return canAccessResolved(resolved, activePersona.uid, isOwner, c.createdBy);
    });
  }, [rawCollections, isOwner, activePersona.uid, activeSpace.visibility, activeSpace.name, activeSpace.sharedWithUids]);

  const nodes = useMemo(() => {
    const spaceVis = activeSpace.visibility || 'shared';
    const spaceSharedUids = activeSpace.sharedWithUids || [];
    return rawNodes.filter((n) => {
      const resolved = resolveNodeVisibility(
        spaceVis,
        rawCollections,
        n,
        activeSpace.name,
        spaceSharedUids
      );
      return canAccessResolved(resolved, activePersona.uid, isOwner, n.sharerId);
    });
  }, [rawNodes, rawCollections, isOwner, activePersona.uid, activeSpace.visibility, activeSpace.name, activeSpace.sharedWithUids]);

  const friendUids = useMemo(
    () => new Set(demoState.friends.map((f) => f.uid)),
    [demoState.friends]
  );

  const shareablePeople = useMemo<ShareablePerson[]>(() => {
    const map = new Map<string, ShareablePerson>();
    for (const m of members) {
      if (m.uid === activePersona.uid) continue;
      map.set(m.uid, {
        uid: m.uid,
        displayName: m.displayName,
        username: m.username,
        photoUrl: m.photoUrl,
        role: m.role,
      });
    }
    for (const f of demoState.friends) {
      if (f.uid === activePersona.uid) continue;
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
  }, [members, demoState.friends, activePersona.uid]);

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

  const resolvedSelectedNode = useMemo(() => {
    if (selectedNodeId && nodeMap.has(selectedNodeId)) {
      return nodeMap.get(selectedNodeId) || null;
    }
    return rootLoops[0] || nodes[0] || null;
  }, [selectedNodeId, nodeMap, rootLoops, nodes]);

  const activeSelectedId = resolvedSelectedNode?.id || '';
  const activeRootLoopId = resolvedSelectedNode?.rootLoopId || rootLoops[0]?.id || '';

  const activeLoopBranchNodes = useMemo(() => {
    if (!activeRootLoopId) return [];
    return nodes.filter((n) => n.rootLoopId === activeRootLoopId);
  }, [nodes, activeRootLoopId]);

  const selectedNodeAncestors = useMemo(() => {
    if (!resolvedSelectedNode) return [];
    const chain: LoopNode[] = [];
    let currId = resolvedSelectedNode.parentId;
    let safety = 0;
    while (currId && safety < 10) {
      const parent = nodeMap.get(currId);
      if (!parent) break;
      chain.unshift(parent);
      currId = parent.parentId;
      safety += 1;
    }
    return chain;
  }, [resolvedSelectedNode, nodeMap]);

  const selectedNodeChildren = useMemo(() => {
    if (!resolvedSelectedNode) return [];
    return nodes.filter((n) => n.parentId === resolvedSelectedNode.id);
  }, [nodes, resolvedSelectedNode]);

  const activeMessages = useMemo(
    () => (activeSelectedId ? demoState.messagesByNode[activeSelectedId] || [] : []),
    [demoState.messagesByNode, activeSelectedId]
  );
  const activeDecisions = useMemo(
    () => (activeSelectedId ? demoState.decisionsByNode[activeSelectedId] || [] : []),
    [demoState.decisionsByNode, activeSelectedId]
  );

  // Cross-space aggregates scoped strictly to Spaces, folders, and nodes visible to activePersona
  const visibleSpaceIdSet = useMemo(
    () => new Set(visibleMemberships.map((m) => m.spaceId)),
    [visibleMemberships]
  );
  const globalNodes = useMemo(() => {
    return Object.entries(demoState.nodesBySpace)
      .filter(([spaceId]) => visibleSpaceIdSet.has(spaceId))
      .flatMap(([spaceId, list]) => {
        const sp = demoState.spaces[spaceId];
        const mems = demoState.membersBySpace[spaceId] || [];
        const isSpaceOwner = mems.some((m) => m.uid === activePersona.uid && m.role === 'owner');
        const cols = demoState.collectionsBySpace[spaceId] || [];
        const spaceVis = sp?.visibility || 'shared';
        const spaceName = sp?.name || 'Space';

        return list.filter((n) => {
          const resolved = resolveNodeVisibility(spaceVis, cols, n, spaceName);
          return canAccessResolved(resolved, activePersona.uid, isSpaceOwner, n.sharerId);
        });
      });
  }, [
    demoState.nodesBySpace,
    demoState.spaces,
    demoState.membersBySpace,
    demoState.collectionsBySpace,
    visibleSpaceIdSet,
    activePersona.uid,
  ]);
  const visibleNodeIdSet = useMemo(() => new Set(globalNodes.map((n) => n.id)), [globalNodes]);
  const globalMessages = useMemo(
    () =>
      Object.entries(demoState.messagesByNode)
        .filter(([nodeId]) => visibleNodeIdSet.has(nodeId))
        .flatMap(([, list]) => list),
    [demoState.messagesByNode, visibleNodeIdSet]
  );
  const globalDecisions = useMemo(
    () =>
      Object.entries(demoState.decisionsByNode)
        .filter(([nodeId]) => visibleNodeIdSet.has(nodeId))
        .flatMap(([, list]) => list),
    [demoState.decisionsByNode, visibleNodeIdSet]
  );

  const inboxBadgeCount = useMemo(() => {
    const reqs = globalMessages.filter(
      (m) =>
        m.messageType === 'request' &&
        !m.resolved &&
        (m.requestedFromId === 'all' || m.requestedFromId === activePersona.uid)
    ).length;
    const reminders = globalNodes.filter((n) => Boolean(n.reminderAt)).length;
    return reqs + reminders;
  }, [globalMessages, globalNodes, activePersona.uid]);

  const unsortedNodesCount = useMemo(() => {
    const colIds = new Set(collections.map((c) => c.id));
    return nodes.filter((n) => !n.collectionId || !colIds.has(n.collectionId)).length;
  }, [nodes, collections]);

  const handleResetDemo = () => {
    setDemoState(createInitialDemoState());
    setDemoProfilesMap(DEMO_USER_PROFILES);
    setPersonaId(DEMO_PERSONAS[0].uid);
    setActiveSpaceId('demo_space_studio');
    setSelectedCollectionId('all');
    setFilterState(EMPTY_FILTER_STATE);
    setSelectedNodeId('demo_node_aeron');
    setFocusedShareNodeId(null);
    setProfileModalTarget(null);
    setSection('workspace');
    setWorkspaceView('conversation');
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

  const handleDemoToggleFriend = (record: UsernameRecord) => {
    setDemoState((prev) => {
      const exists = prev.friends.some((f) => f.uid === record.uid);
      return {
        ...prev,
        friends: exists
          ? prev.friends.filter((f) => f.uid !== record.uid)
          : [
              {
                uid: record.uid,
                username: record.username,
                displayName: record.displayName,
                photoUrl: record.photoUrl,
                addedAt: Timestamp.now(),
              },
              ...prev.friends,
            ],
      };
    });
  };

  const handleDemoSendFriendRequest = async (record: UsernameRecord) => {
    const nowTs = Timestamp.now();
    setDemoState((prev) => {
      if (prev.friends.some((f) => f.uid === record.uid)) return prev;
      if (
        prev.friendRequests.some(
          (r) =>
            r.status === 'pending' &&
            ((r.fromUid === activePersona.uid && r.toUid === record.uid) ||
              (r.fromUid === record.uid && r.toUid === activePersona.uid))
        )
      ) {
        return prev;
      }
      const nextReq: FriendRequest = {
        id: `${activePersona.uid}_${record.uid}`,
        fromUid: activePersona.uid,
        fromUsername: activePersona.username,
        fromDisplayName: activePersona.displayName,
        fromPhotoUrl: '',
        toUid: record.uid,
        toUsername: record.username,
        toDisplayName: record.displayName,
        toPhotoUrl: record.photoUrl,
        status: 'pending',
        createdAt: nowTs,
        updatedAt: nowTs,
      };
      return { ...prev, friendRequests: [nextReq, ...prev.friendRequests] };
    });
  };

  const handleDemoRespondFriendRequest = async (
    req: FriendRequest,
    decision: 'accepted' | 'declined'
  ) => {
    const nowTs = Timestamp.now();
    setDemoState((prev) => {
      const nextRequests = prev.friendRequests.map((r) =>
        r.id === req.id ? { ...r, status: decision, updatedAt: nowTs } : r
      );
      if (decision !== 'accepted') {
        return { ...prev, friendRequests: nextRequests };
      }
      const peerUid = req.fromUid === activePersona.uid ? req.toUid : req.fromUid;
      const peerName = req.fromUid === activePersona.uid ? req.toDisplayName : req.fromDisplayName;
      const peerUser = req.fromUid === activePersona.uid ? req.toUsername : req.fromUsername;
      const peerPhoto = req.fromUid === activePersona.uid ? req.toPhotoUrl : req.fromPhotoUrl;
      const already = prev.friends.some((f) => f.uid === peerUid);
      return {
        ...prev,
        friendRequests: nextRequests,
        friends: already
          ? prev.friends
          : [
              {
                uid: peerUid,
                username: peerUser,
                displayName: peerName,
                photoUrl: peerPhoto,
                addedAt: nowTs,
              },
              ...prev.friends,
            ],
      };
    });
  };

  const handleDemoCancelFriendRequest = async (requestId: string) => {
    setDemoState((prev) => ({
      ...prev,
      friendRequests: prev.friendRequests.filter((r) => r.id !== requestId),
    }));
  };

  const showVisibilityNotice = (msg: string) => {
    setVisibilityNotice(msg);
    window.setTimeout(() => {
      setVisibilityNotice((cur) => (cur === msg ? '' : cur));
    }, 4000);
  };

  const applyDemoMutationPlan = (
    targetKind: 'collection' | 'node',
    targetId: string,
    visibility: SpaceVisibility,
    sharedWithUids: string[] = [],
    options?: VisibilityOptions
  ) => {
    const nowTs = Timestamp.now();
    let wasBlocked = false;
    setDemoState((prev) => {
      const space = prev.spaces[activeSpaceId];
      if (!space) return prev;
      const spaceCols = prev.collectionsBySpace[activeSpaceId] || [];
      const spaceNodes = prev.nodesBySpace[activeSpaceId] || [];
      const plan = buildVisibilityMutationPlan({
        spaceId: activeSpaceId,
        spaceVisibility: space.visibility,
        spaceSharedWithUids: space.sharedWithUids,
        collections: spaceCols,
        nodes: spaceNodes,
        targetKind,
        targetId,
        nextVisibility: visibility,
        nextSharedWithUids: sharedWithUids,
        options,
        canWidenSpace: isOwner,
      });
      if (plan.blockedBySpace) {
        wasBlocked = true;
        return prev;
      }

      const colPatch = new Map(
        plan.ops
          .filter((op) => op.kind === 'collection')
          .map((op) => [op.id, op])
      );
      const nodePatch = new Map(
        plan.ops
          .filter((op) => op.kind === 'node')
          .map((op) => [op.id, op])
      );

      return {
        ...prev,
        spaces: plan.newSpaceVisibility
          ? {
              ...prev.spaces,
              [activeSpaceId]: {
                ...space,
                visibility: plan.newSpaceVisibility,
                sharedWithUids:
                  plan.newSpaceVisibility === 'shared'
                    ? plan.newSpaceSharedWithUids ?? space.sharedWithUids ?? []
                    : [],
                updatedAt: nowTs,
              },
            }
          : prev.spaces,
        memberships: plan.newSpaceVisibility
          ? prev.memberships.map((m) =>
              m.spaceId === activeSpaceId
                ? { ...m, visibility: plan.newSpaceVisibility! }
                : m
            )
          : prev.memberships,
        collectionsBySpace:
          colPatch.size > 0
            ? {
                ...prev.collectionsBySpace,
                [activeSpaceId]: spaceCols.map((c) => {
                  const p = colPatch.get(c.id);
                  return p
                    ? {
                        ...c,
                        visibility: p.visibility,
                        sharedWithUids: p.sharedWithUids,
                        updatedAt: nowTs,
                      }
                    : c;
                }),
              }
            : prev.collectionsBySpace,
        nodesBySpace:
          nodePatch.size > 0
            ? {
                ...prev.nodesBySpace,
                [activeSpaceId]: spaceNodes.map((n) => {
                  const p = nodePatch.get(n.id);
                  return p
                    ? {
                        ...n,
                        visibility: p.visibility,
                        sharedWithUids: p.sharedWithUids,
                        updatedAt: nowTs,
                      }
                    : n;
                }),
              }
            : prev.nodesBySpace,
      };
    });
    if (wasBlocked) {
      showVisibilityNotice('Only the Space owner can widen the top-level Space visibility.');
    }
  };

  const handleDemoChangeCollectionVisibility = async (
    collectionId: string,
    visibility: SpaceVisibility,
    sharedWithUids: string[] = [],
    options?: VisibilityOptions
  ) => {
    applyDemoMutationPlan('collection', collectionId, visibility, sharedWithUids, options);
  };

  const handleDemoChangeNodeVisibility = async (
    nodeId: string,
    visibility: SpaceVisibility,
    sharedWithUids: string[] = [],
    options?: VisibilityOptions
  ) => {
    applyDemoMutationPlan('node', nodeId, visibility, sharedWithUids, options);
  };

  const handleDemoUpdateNodeMedia = async (nodeId: string, mediaItems: SiteMediaItem[]) => {
    setDemoState((prev) => ({
      ...prev,
      nodesBySpace: {
        ...prev.nodesBySpace,
        [activeSpaceId]: (prev.nodesBySpace[activeSpaceId] || []).map((n) =>
          n.id === nodeId ? { ...n, mediaItems } : n
        ),
      },
    }));
  };

  const handleDemoPrivateShareNotify = async (event: PrivateShareEvent) => {
    if (event.recipientUids.length === 0) return;
    setVisibilityNotice(
      `Sent "${event.targetTitle}" privately to ${event.recipientUids.length} ${event.recipientUids.length === 1 ? 'person' : 'people'}.`
    );
    window.setTimeout(() => setVisibilityNotice(''), 3200);
  };

  const openCreateCollectionModal = (
    parentId = '',
    kind: CollectionKind = 'folder',
    visibility?: SpaceVisibility
  ) => {
    setCollectionModalDefaults({ parentId, kind, visibility });
    setCollectionModalOpen(true);
  };

  const handleCreateDemoCollection = async (payload: {
    title: string;
    occasion: string;
    description: string;
    visibility: SpaceVisibility;
    parentId?: string;
    kind?: CollectionKind;
    sharedWithUids?: string[];
    widenParents?: boolean;
  }) => {
    if (!activeSpaceId) return;
    const colId = slugId('demo_col');
    const nowTs = Timestamp.now();
    const cleanUids = payload.visibility === 'shared' ? payload.sharedWithUids || [] : [];
    const newCol: CollectionItem = {
      id: colId,
      spaceId: activeSpaceId,
      title: payload.title,
      occasion: payload.occasion,
      description: payload.description,
      visibility: payload.visibility,
      parentId: payload.parentId || '',
      kind: payload.kind || 'folder',
      sharedWithUids: cleanUids,
      createdBy: activePersona.uid,
      createdAt: nowTs,
      updatedAt: nowTs,
    };
    let wasBlocked = false;
    setDemoState((prev) => {
      const space = prev.spaces[activeSpaceId];
      const prevCols = prev.collectionsBySpace[activeSpaceId] || [];
      const prevNodes = prev.nodesBySpace[activeSpaceId] || [];
      const nextCols = [...prevCols, newCol];
      if (!space || !payload.widenParents || payload.visibility === 'private') {
        return {
          ...prev,
          collectionsBySpace: {
            ...prev.collectionsBySpace,
            [activeSpaceId]: nextCols,
          },
        };
      }
      const plan = buildVisibilityMutationPlan({
        spaceId: activeSpaceId,
        spaceVisibility: space.visibility,
        collections: nextCols,
        nodes: prevNodes,
        targetKind: 'collection',
        targetId: colId,
        nextVisibility: payload.visibility,
        nextSharedWithUids: cleanUids,
        options: { widenParents: true },
        canWidenSpace: isOwner,
      });
      if (plan.blockedBySpace) {
        wasBlocked = true;
        return {
          ...prev,
          collectionsBySpace: {
            ...prev.collectionsBySpace,
            [activeSpaceId]: nextCols,
          },
        };
      }
      const colPatch = new Map(
        plan.ops.filter((op) => op.kind === 'collection').map((op) => [op.id, op])
      );
      const nodePatch = new Map(
        plan.ops.filter((op) => op.kind === 'node').map((op) => [op.id, op])
      );
      return {
        ...prev,
        spaces: plan.newSpaceVisibility
          ? {
              ...prev.spaces,
              [activeSpaceId]: { ...space, visibility: plan.newSpaceVisibility, updatedAt: nowTs },
            }
          : prev.spaces,
        memberships: plan.newSpaceVisibility
          ? prev.memberships.map((m) =>
              m.spaceId === activeSpaceId ? { ...m, visibility: plan.newSpaceVisibility! } : m
            )
          : prev.memberships,
        collectionsBySpace: {
          ...prev.collectionsBySpace,
          [activeSpaceId]: nextCols.map((c) => {
            const p = colPatch.get(c.id);
            return p
              ? { ...c, visibility: p.visibility, sharedWithUids: p.sharedWithUids, updatedAt: nowTs }
              : c;
          }),
        },
        nodesBySpace:
          nodePatch.size > 0
            ? {
                ...prev.nodesBySpace,
                [activeSpaceId]: prevNodes.map((n) => {
                  const p = nodePatch.get(n.id);
                  return p
                    ? { ...n, visibility: p.visibility, sharedWithUids: p.sharedWithUids, updatedAt: nowTs }
                    : n;
                }),
              }
            : prev.nodesBySpace,
      };
    });
    if (wasBlocked) {
      showVisibilityNotice(
        'Folder created, but only the Space owner can widen the top-level Space to public.'
      );
    }
    setSelectedCollectionId(colId);
    setSection('workspace');
    setWorkspaceView('folder');
  };

  const handleDemoSaveProfile = async (updates: {
    displayName: string;
    headline: string;
    bio: string;
    location: string;
    website: string;
    photoUrl?: string;
  }) => {
    setDemoProfilesMap((prev) => ({
      ...prev,
      [activePersona.uid]: {
        ...(prev[activePersona.uid] || {
          uid: activePersona.uid,
          username: activePersona.username,
          displayName: activePersona.displayName,
          photoUrl: '',
          headline: '',
          bio: '',
          location: '',
          website: '',
        }),
        ...updates,
      },
    }));
  };

  const handleCreateNode = async (payload: {
    title: string;
    url: string;
    source: string;
    imageUrl: string;
    price: string;
    currency: string;
    notes: string;
    collectionId: string;
    specs: Record<string, string>;
    needsResponseFrom: string;
    reminderAt: string;
  }) => {
    if (!activeSpaceId) return;
    const nowTs = Timestamp.now();
    const id = slugId('demo_node');
    const parentNode = shareModalState.parentNode;
    const nodeType = shareModalState.nodeType;
    const depth = parentNode ? Math.min(parentNode.depth + 1, 6) : 0;
    const rootLoopId = parentNode ? parentNode.rootLoopId : id;
    const collectionId = parentNode ? parentNode.collectionId : payload.collectionId;
    const resolvedSource = payload.source || extractDomain(payload.url) || 'Shared item';

    const newNode: LoopNode = {
      id,
      spaceId: activeSpaceId,
      collectionId,
      rootLoopId,
      parentId: parentNode ? parentNode.id : '',
      depth,
      nodeType,
      title: payload.title,
      url: payload.url,
      source: resolvedSource,
      imageUrl: payload.imageUrl,
      price: payload.price,
      currency: payload.currency || (payload.price ? 'INR' : ''),
      notes: payload.notes,
      specs: payload.specs,
      decisionStatus: 'exploring',
      decisionReason: '',
      decidedBy: '',
      decidedByName: '',
      decidedAt: '',
      sharerId: activePersona.uid,
      sharerName: activePersona.displayName,
      messageCount: 0,
      pendingRequestCount: 0,
      needsResponseFrom: payload.needsResponseFrom,
      reminderAt: payload.reminderAt,
      createdAt: nowTs,
      updatedAt: nowTs,
    };

    setDemoState((prev) => ({
      ...prev,
      nodesBySpace: {
        ...prev.nodesBySpace,
        [activeSpaceId]: [...(prev.nodesBySpace[activeSpaceId] || []), newNode],
      },
      messagesByNode: {
        ...prev.messagesByNode,
        [id]: [],
      },
      decisionsByNode: {
        ...prev.decisionsByNode,
        [id]: [],
      },
    }));
    setSelectedNodeId(id);
  };

  const handleEditNode = async (
    targetNode: LoopNode,
    payload: {
      title: string;
      url: string;
      source: string;
      imageUrl: string;
      price: string;
      currency: string;
      notes: string;
      collectionId: string;
      specs: Record<string, string>;
      needsResponseFrom: string;
      reminderAt: string;
    }
  ) => {
    const nowTs = Timestamp.now();
    const resolvedSource = payload.source || extractDomain(payload.url) || targetNode.source;
    setDemoState((prev) => ({
      ...prev,
      nodesBySpace: {
        ...prev.nodesBySpace,
        [targetNode.spaceId]: (prev.nodesBySpace[targetNode.spaceId] || []).map((n) =>
          n.id === targetNode.id
            ? {
                ...n,
                title: payload.title,
                url: payload.url,
                source: resolvedSource,
                imageUrl: payload.imageUrl,
                price: payload.price,
                currency: payload.currency,
                notes: payload.notes,
                collectionId: payload.collectionId,
                specs: payload.specs,
                needsResponseFrom: payload.needsResponseFrom,
                reminderAt: payload.reminderAt,
                updatedAt: nowTs,
              }
            : n
        ),
      },
    }));
  };

  const handlePostMessage = async (
    targetNode: LoopNode,
    payload: {
      body: string;
      messageType: MessageType;
      replyTo?: BranchMessage | null;
      requestedFromId?: string;
      requestedFromName?: string;
    }
  ) => {
    const nowTs = Timestamp.now();
    const msgId = slugId('demo_msg');
    const newMsg: BranchMessage = {
      id: msgId,
      spaceId: targetNode.spaceId,
      nodeId: targetNode.id,
      rootLoopId: targetNode.rootLoopId,
      authorId: activePersona.uid,
      authorName: activePersona.displayName,
      authorPhoto: '',
      body: payload.body,
      messageType: payload.messageType,
      replyToId: payload.replyTo?.id || '',
      replyToAuthor: payload.replyTo?.authorName || '',
      replyToExcerpt: payload.replyTo?.body.slice(0, 140) || '',
      requestedFromId: payload.requestedFromId || '',
      requestedFromName: payload.requestedFromName || '',
      resolved: payload.messageType !== 'request',
      decisionSnapshot: '',
      createdAt: nowTs,
      updatedAt: nowTs,
    };

    setDemoState((prev) => ({
      ...prev,
      messagesByNode: {
        ...prev.messagesByNode,
        [targetNode.id]: [...(prev.messagesByNode[targetNode.id] || []), newMsg],
      },
      nodesBySpace: {
        ...prev.nodesBySpace,
        [targetNode.spaceId]: (prev.nodesBySpace[targetNode.spaceId] || []).map((n) =>
          n.id === targetNode.id
            ? {
                ...n,
                messageCount: n.messageCount + 1,
                pendingRequestCount:
                  n.pendingRequestCount + (payload.messageType === 'request' ? 1 : 0),
                needsResponseFrom:
                  payload.messageType === 'request'
                    ? payload.requestedFromId || 'all'
                    : n.needsResponseFrom,
                updatedAt: nowTs,
              }
            : n
        ),
      },
    }));
  };

  const handleResolveRequest = async (targetNode: LoopNode, msgId: string) => {
    const nowTs = Timestamp.now();
    setDemoState((prev) => {
      const updatedMsgs = (prev.messagesByNode[targetNode.id] || []).map((m) =>
        m.id === msgId ? { ...m, resolved: true, updatedAt: nowTs } : m
      );
      const remainingRequests = updatedMsgs.filter(
        (m) => m.messageType === 'request' && !m.resolved
      ).length;
      return {
        ...prev,
        messagesByNode: {
          ...prev.messagesByNode,
          [targetNode.id]: updatedMsgs,
        },
        nodesBySpace: {
          ...prev.nodesBySpace,
          [targetNode.spaceId]: (prev.nodesBySpace[targetNode.spaceId] || []).map((n) =>
            n.id === targetNode.id
              ? {
                  ...n,
                  pendingRequestCount: remainingRequests,
                  needsResponseFrom: remainingRequests > 0 ? n.needsResponseFrom : '',
                  updatedAt: nowTs,
                }
              : n
          ),
        },
      };
    });
  };

  const handleDecisionChange = async (
    targetNode: LoopNode,
    toStatus: DecisionStatus,
    reason: string
  ) => {
    const nowTs = Timestamp.now();
    const decId = slugId('demo_dec');
    const msgId = slugId('demo_msg');
    const label = DECISION_LABELS[toStatus];
    const eventText = reason.trim()
      ? `Updated decision status to ${label} — ${reason.trim()}`
      : `Updated decision status to ${label}`;

    const newDecision: DecisionEvent = {
      id: decId,
      spaceId: targetNode.spaceId,
      nodeId: targetNode.id,
      rootLoopId: targetNode.rootLoopId,
      fromStatus: targetNode.decisionStatus,
      toStatus,
      reason: reason.trim(),
      actorId: activePersona.uid,
      actorName: activePersona.displayName,
      createdAt: nowTs,
    };

    const eventMessage: BranchMessage = {
      id: msgId,
      spaceId: targetNode.spaceId,
      nodeId: targetNode.id,
      rootLoopId: targetNode.rootLoopId,
      authorId: activePersona.uid,
      authorName: activePersona.displayName,
      authorPhoto: '',
      body: eventText,
      messageType: 'decision_event',
      replyToId: '',
      replyToAuthor: '',
      replyToExcerpt: '',
      requestedFromId: '',
      requestedFromName: '',
      resolved: true,
      decisionSnapshot: toStatus,
      createdAt: nowTs,
      updatedAt: nowTs,
    };

    setDemoState((prev) => ({
      ...prev,
      decisionsByNode: {
        ...prev.decisionsByNode,
        [targetNode.id]: [newDecision, ...(prev.decisionsByNode[targetNode.id] || [])],
      },
      messagesByNode: {
        ...prev.messagesByNode,
        [targetNode.id]: [...(prev.messagesByNode[targetNode.id] || []), eventMessage],
      },
      nodesBySpace: {
        ...prev.nodesBySpace,
        [targetNode.spaceId]: (prev.nodesBySpace[targetNode.spaceId] || []).map((n) =>
          n.id === targetNode.id
            ? {
                ...n,
                decisionStatus: toStatus,
                decisionReason: reason.trim(),
                decidedBy: activePersona.uid,
                decidedByName: activePersona.displayName,
                decidedAt: new Date().toISOString(),
                messageCount: n.messageCount + 1,
                updatedAt: nowTs,
              }
            : n
        ),
      },
    }));
  };

  const membersDemoAdapter: MembersDemoAdapter = useMemo(
    () => ({
      invites: demoState.invitesBySpace[activeSpaceId] || [],
      friends: demoState.friends || [],
      messagesByNode: demoState.messagesByNode,
      decisionsByNode: demoState.decisionsByNode,
      onRemoveFriend: (friendUid) => {
        setDemoState((prev) => ({
          ...prev,
          friends: prev.friends.filter((f) => f.uid !== friendUid),
        }));
      },
      onShareToFriend: (friend, role) => {
        setDemoState((prev) => {
          const current = prev.membersBySpace[activeSpaceId] || [];
          if (current.some((m) => m.uid === friend.uid)) return prev;
          return {
            ...prev,
            membersBySpace: {
              ...prev.membersBySpace,
              [activeSpaceId]: [
                ...current,
                {
                  uid: friend.uid,
                  username: friend.username,
                  displayName: friend.displayName,
                  photoUrl: friend.photoUrl,
                  role,
                  inviteCode: 'friend_share',
                  joinedAt: Timestamp.now(),
                },
              ],
            },
          };
        });
      },
      onToggleVisibility: (visibility, sharedWithUids = [], options) => {
        const cleanUids = visibility === 'shared' ? sharedWithUids : [];
        const nowTs = Timestamp.now();
        setDemoState((prev) => {
          const space = prev.spaces[activeSpaceId];
          if (!space) return prev;
          return {
            ...prev,
            spaces: {
              ...prev.spaces,
              [activeSpaceId]: {
                ...space,
                visibility,
                sharedWithUids: cleanUids,
                updatedAt: nowTs,
              },
            },
            memberships: prev.memberships.map((m) =>
              m.spaceId === activeSpaceId ? { ...m, visibility } : m
            ),
            collectionsBySpace: options?.applyToChildren
              ? {
                  ...prev.collectionsBySpace,
                  [activeSpaceId]: (prev.collectionsBySpace[activeSpaceId] || []).map((c) => ({
                    ...c,
                    visibility,
                    sharedWithUids: cleanUids,
                    updatedAt: nowTs,
                  })),
                }
              : prev.collectionsBySpace,
            nodesBySpace: options?.applyToChildren
              ? {
                  ...prev.nodesBySpace,
                  [activeSpaceId]: (prev.nodesBySpace[activeSpaceId] || []).map((n) => ({
                    ...n,
                    visibility,
                    sharedWithUids: cleanUids,
                    updatedAt: nowTs,
                  })),
                }
              : prev.nodesBySpace,
          };
        });
      },
      onChangeFolderVisibility: (collectionId, visibility, sharedWithUids = [], options) => {
        void handleDemoChangeCollectionVisibility(collectionId, visibility, sharedWithUids, options);
      },
      onCreateInvite: (role, invitedEmail) => {
        const code = `WL-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
        const invite: SpaceInvite = {
          code,
          spaceId: activeSpaceId,
          spaceName: activeSpace?.name || 'Demo Space',
          role,
          invitedEmail,
          createdBy: activePersona.uid,
          createdByName: activePersona.displayName,
          active: true,
          createdAt: Timestamp.now(),
        };
        setDemoState((prev) => ({
          ...prev,
          invitesBySpace: {
            ...prev.invitesBySpace,
            [activeSpaceId]: [invite, ...(prev.invitesBySpace[activeSpaceId] || [])],
          },
        }));
        return invite;
      },
      onRevokeInvite: (code) => {
        setDemoState((prev) => ({
          ...prev,
          invitesBySpace: {
            ...prev.invitesBySpace,
            [activeSpaceId]: (prev.invitesBySpace[activeSpaceId] || []).map((i) =>
              i.code === code ? { ...i, active: false } : i
            ),
          },
        }));
      },
      onUpdateMemberRole: (memberUid, role) => {
        setDemoState((prev) => ({
          ...prev,
          membersBySpace: {
            ...prev.membersBySpace,
            [activeSpaceId]: (prev.membersBySpace[activeSpaceId] || []).map((m) =>
              m.uid === memberUid ? { ...m, role } : m
            ),
          },
        }));
      },
      onRemoveMember: (memberUid) => {
        setDemoState((prev) => ({
          ...prev,
          membersBySpace: {
            ...prev.membersBySpace,
            [activeSpaceId]: (prev.membersBySpace[activeSpaceId] || []).filter(
              (m) => m.uid !== memberUid
            ),
          },
        }));
      },
    }),
    [
      demoState.invitesBySpace,
      demoState.friends,
      demoState.messagesByNode,
      demoState.decisionsByNode,
      activeSpaceId,
      activeSpace?.name,
      activePersona,
    ]
  );

  return (
    <PrivateShareNotifyProvider value={handleDemoPrivateShareNotify}>
    <div className="min-h-screen bg-zinc-50 dark:bg-[#010101] text-zinc-900 dark:text-zinc-100 flex relative">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 saasto-grain opacity-[0.02] dark:opacity-[0.035]"
      />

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
        }}
        onSelectWorkspaceView={(view) => {
          setFocusedShareNodeId(null);
          if (view === 'conversation') {
            setConversationEntryMode('tree');
          }
          setWorkspaceView(view);
          setSection('workspace');
        }}
        onOpenSearchPopup={() => setSearchPopupOpen(true)}
        inboxBadgeCount={inboxBadgeCount}
        memberships={visibleMemberships}
        activeSpaceId={activeSpaceId}
        activeSpace={activeSpace}
        collections={collections}
        collectionsBySpace={demoState.collectionsBySpace}
        selectedCollectionId={selectedCollectionId}
        totalNodesCount={nodes.length}
        unsortedNodesCount={unsortedNodesCount}
        canEdit={canEdit}
        onSelectSpace={(spaceId) => {
          setActiveSpaceId(spaceId);
          setSelectedCollectionId('all');
          setSelectedNodeId(demoState.nodesBySpace[spaceId]?.[0]?.id || '');
          setFocusedShareNodeId(null);
          setSection('workspace');
          setWorkspaceView('folder');
        }}
        onSelectCollection={(collectionId) => {
          setSelectedCollectionId(collectionId);
          setFocusedShareNodeId(null);
          setSection('workspace');
          setWorkspaceView('folder');
        }}
        onCreateSpace={() => setSpaceModalOpen(true)}
        onCreateCollection={(parentId, kind) => openCreateCollectionModal(parentId || '', kind || 'folder')}
        onOpenFeedback={() => setFeedbackOpen(true)}
        onSignOut={
          isSignedIn
            ? () => {
                void signOutUser().then(() => onExitDemo());
              }
            : undefined
        }
        footerSlot={
          <div className="space-y-2.5">
            <div className="space-y-1">
              <span className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                Role preview
              </span>
              <CustomSelect
                ariaLabel="Preview as member role"
                value={personaId}
                fullWidth
                icon={<UserCheck className="w-3.5 h-3.5" />}
                options={DEMO_PERSONAS.map((p) => ({
                  value: p.uid,
                  label: p.displayName,
                  description: p.role,
                }))}
                onChange={setPersonaId}
              />
            </div>

            <button
              type="button"
              onClick={onExitDemo}
              className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs rounded-lg border border-zinc-200 dark:border-white/15 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{isSignedIn ? 'My Spaces' : 'Overview'}</span>
            </button>
          </div>
        }
      />

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 relative z-10">
        {/* Clean Minimal Top Navbar */}
        <header className="sticky top-0 z-30 bg-white/90 dark:bg-[#010101]/90 backdrop-blur-md border-b border-zinc-200 dark:border-white/10 px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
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

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSearchPopupOpen(true)}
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
              userId={`demo_${activePersona.uid}`}
              incomingFriendRequests={demoState.friendRequests.filter(
                (r) => r.status === 'pending' && r.toUid === activePersona.uid
              )}
              pendingNodes={Object.values(demoState.nodesBySpace)
                .flat()
                .filter(
                  (n) =>
                    (n.pendingRequestCount || 0) > 0 ||
                    n.needsResponseFrom === activePersona.uid ||
                    n.needsResponseFrom === 'all'
                )}
              onRespondFriendRequest={handleDemoRespondFriendRequest}
              onJumpToNode={handleJumpToNode}
              onOpenFeedback={() => setFeedbackOpen(true)}
              onOpenPeople={() => {
                setFocusedShareNodeId(null);
                setSection('share');
              }}
            />

            <button
              type="button"
              onClick={handleResetDemo}
              aria-label="Reset demo data"
              title="Reset demo data"
              className="w-9 h-9 rounded-lg border border-zinc-200 dark:border-white/12 flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:text-[#E11D58] hover:border-[#FF2469]/40 hover:bg-rose-50/60 dark:hover:text-[#FF4081] dark:hover:bg-[#FF2469]/15 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onToggleTheme}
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
              title={demoProfilesMap[activePersona.uid]?.displayName || activePersona.displayName}
              className={`rounded-full p-0.5 transition-all cursor-pointer shrink-0 ${
                section === 'profile'
                  ? 'ring-2 ring-[#FF2469] ring-offset-2 ring-offset-white dark:ring-offset-[#010101]'
                  : 'hover:ring-2 hover:ring-zinc-300 dark:hover:ring-white/25'
              }`}
            >
              <UserAvatar
                name={demoProfilesMap[activePersona.uid]?.displayName || activePersona.displayName}
                photoUrl={demoProfilesMap[activePersona.uid]?.photoUrl || ''}
                size="md"
                shape="circle"
                accent
              />
            </button>

            {!isSignedIn && onSignIn && (
              <button
                type="button"
                onClick={onSignIn}
                disabled={authBusy}
                className="hidden md:inline-flex items-center px-3.5 h-9 text-xs font-semibold rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#080808] text-zinc-900 dark:text-white hover:bg-zinc-100 dark:hover:bg-white/10 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {authBusy ? 'Signing in...' : 'Sign in'}
              </button>
            )}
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
          {section === 'profile' ? (
            <Suspense fallback={DEMO_VIEW_FALLBACK}>
              <PersonalProfilePage
              currentUserId={activePersona.uid}
              fallbackDisplayName={
                demoProfilesMap[activePersona.uid]?.displayName || activePersona.displayName
              }
              fallbackEmail={activePersona.email}
              profileDetails={demoProfilesMap[activePersona.uid] || null}
              memberships={visibleMemberships}
              activeSpace={activeSpace}
              activeSpaceMembers={members}
              collections={collections}
              allSpaces={demoState.spaces}
              allCollectionsBySpace={demoState.collectionsBySpace}
              friends={demoState.friends}
              friendRequests={demoState.friendRequests}
              nodes={globalNodes}
              messages={globalMessages}
              decisions={globalDecisions}
              canShareActiveSpace={userRole === 'owner' && activeSpace?.visibility !== 'private'}
              onSaveProfile={handleDemoSaveProfile}
              onRespondFriendRequest={handleDemoRespondFriendRequest}
              onCancelFriendRequest={handleDemoCancelFriendRequest}
              onRemoveFriend={(uid) =>
                setDemoState((prev) => ({
                  ...prev,
                  friends: prev.friends.filter((f) => f.uid !== uid),
                }))
              }
              onShareActiveSpace={(target, role) => {
                const existing = demoState.friends.find((f) => f.uid === target.uid);
                membersDemoAdapter.onShareToFriend(
                  existing || {
                    uid: target.uid,
                    username: target.username || '',
                    displayName: target.displayName,
                    photoUrl: target.photoUrl || '',
                    addedAt: Timestamp.now(),
                  },
                  role
                );
              }}
              onOpenSearchPopup={() => setSearchPopupOpen(true)}
              onOpenProfile={(target) => setProfileModalTarget(target)}
              onSelectSpace={(spaceId, collectionId) => {
                setActiveSpaceId(spaceId);
                setSelectedCollectionId(collectionId || 'all');
                setSelectedNodeId(demoState.nodesBySpace[spaceId]?.[0]?.id || '');
                setFocusedShareNodeId(null);
                setSection('workspace');
                setWorkspaceView('folder');
              }}
              onOpenShareSpace={(spaceId) => handleOpenShareTree(spaceId, '')}
              onOpenNode={handleJumpToNode}
            />
            </Suspense>
          ) : section === 'search' ? (
            <Suspense fallback={DEMO_VIEW_FALLBACK}>
              <SearchHistoryView
              initialQuery={searchInitialQuery}
              currentUserId={activePersona.uid}
              friends={demoState.friends}
              friendRequests={demoState.friendRequests}
              demoUsers={DEMO_DIRECTORY_USERS}
              demoProfiles={demoProfilesMap}
              memberships={visibleMemberships}
              members={members}
              collections={collections}
              nodes={globalNodes}
              messages={globalMessages}
              decisions={globalDecisions}
              loading={false}
              onRefresh={handleResetDemo}
              onJumpToNode={handleJumpToNode}
              onAddFriend={handleDemoToggleFriend}
              onSendFriendRequest={handleDemoSendFriendRequest}
              onRespondFriendRequest={handleDemoRespondFriendRequest}
              onCancelFriendRequest={handleDemoCancelFriendRequest}
              onRemoveFriend={(uid) =>
                setDemoState((prev) => ({
                  ...prev,
                  friends: prev.friends.filter((f) => f.uid !== uid),
                }))
              }
              onOpenProfile={(target) => setProfileModalTarget(target)}
            />
            </Suspense>
          ) : section === 'share' && activeSpace ? (
            <Suspense fallback={DEMO_VIEW_FALLBACK}>
              <SharePageView
              space={activeSpace}
              members={members}
              collections={collections}
              nodes={nodes}
              nodesCount={nodes.length}
              focusedNodeId={focusedShareNodeId}
              currentUser={activePersona}
              userRole={userRole}
              canEdit={canEdit}
              demoAdapter={membersDemoAdapter}
              demoDirectoryUsers={DEMO_DIRECTORY_USERS}
              friendRequests={demoState.friendRequests}
              shareablePeople={shareablePeople}
              onSendFriendRequest={handleDemoSendFriendRequest}
              onRespondFriendRequest={handleDemoRespondFriendRequest}
              onCancelFriendRequest={handleDemoCancelFriendRequest}
              onChangeFolderVisibility={handleDemoChangeCollectionVisibility}
              onChangeNodeVisibility={handleDemoChangeNodeVisibility}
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
              onOpenSearchPopup={() => setSearchPopupOpen(true)}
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
              onDecisionChange={handleDecisionChange}
              onPostMessage={handlePostMessage}
              onResolveRequest={handleResolveRequest}
            />
            </Suspense>
          ) : (
            <Suspense fallback={DEMO_VIEW_FALLBACK}>
            <div className="space-y-4">
              {workspaceView === 'home' && activeSpace && (
                <HomeCanvasView
                  space={activeSpace}
                  collections={collections}
                  nodes={nodes}
                  members={members}
                  decisions={globalDecisions}
                  globalMessages={globalMessages}
                  messagesByNode={demoState.messagesByNode}
                  channels={demoChat.channelsBySpace[activeSpaceId] || []}
                  channelMessagesByKey={demoChat.channelMessages}
                  currentUserId={activePersona.uid}
                  theme={theme}
                  isDemo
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
                  onPostMessage={handlePostMessage}
                  onSendChannelMessage={async (channelId, body) => {
                    const key = channelMsgKey(activeSpaceId, channelId);
                    const now = Timestamp.now();
                    const nextMsg: ChatMessage = {
                      id: slugId('cmsg'),
                      spaceId: activeSpaceId,
                      channelId,
                      authorId: activePersona.uid,
                      authorName: activePersona.displayName,
                      authorPhoto: '',
                      body: body.trim(),
                      messageKind: 'text',
                      codeLanguage: '',
                      attachmentTitle: '',
                      attachmentUrl: '',
                      attachmentRefId: '',
                      attachmentRefKind: '',
                      replyToId: '',
                      replyToAuthor: '',
                      replyToExcerpt: '',
                      reactions: {},
                      pinned: false,
                      edited: false,
                      createdAt: now,
                      updatedAt: now,
                    };
                    setDemoChat((prev) => ({
                      ...prev,
                      channelMessages: {
                        ...prev.channelMessages,
                        [key]: [...(prev.channelMessages[key] || []), nextMsg],
                      },
                      channelsBySpace: {
                        ...prev.channelsBySpace,
                        [activeSpaceId]: (prev.channelsBySpace[activeSpaceId] || []).map((c) =>
                          c.id === channelId
                            ? {
                                ...c,
                                lastMessageText: nextMsg.body.slice(0, 140),
                                lastMessageAuthor: activePersona.displayName,
                                lastMessageAt: now,
                                updatedAt: now,
                              }
                            : c
                        ),
                      },
                    }));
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
                  isDemo
                  members={members}
                  friends={demoState.friends}
                  nodes={nodes}
                  collections={collections}
                  currentUserId={activePersona.uid}
                  currentUserName={activePersona.displayName}
                  canEditChannels={canEdit}
                  isOwner={isOwner}
                  channels={demoChat.channelsBySpace[activeSpaceId] || []}
                  directChats={demoChat.directChats}
                  activeTarget={activeChatTarget}
                  messages={
                    activeChatTarget.kind === 'channel'
                      ? demoChat.channelMessages[
                          channelMsgKey(activeSpaceId, activeChatTarget.id)
                        ] || []
                      : demoChat.directMessages[activeChatTarget.id] || []
                  }
                  onSelectTarget={setActiveChatTarget}
                  onCreateChannel={async (name, description) => {
                    const cleanName = normalizeChannelSlug(name) || 'topic';
                    const id = slugId('ch');
                    const now = Timestamp.now();
                    const created: ChatChannel = {
                      id,
                      spaceId: activeSpaceId,
                      name: cleanName,
                      description: description.trim(),
                      isDefault: false,
                      createdBy: activePersona.uid,
                      lastMessageText: '',
                      lastMessageAuthor: '',
                      lastMessageAt: null,
                      createdAt: now,
                      updatedAt: now,
                    };
                    setDemoChat((prev) => ({
                      ...prev,
                      channelsBySpace: {
                        ...prev.channelsBySpace,
                        [activeSpaceId]: [...(prev.channelsBySpace[activeSpaceId] || []), created],
                      },
                    }));
                    setActiveChatTarget({ kind: 'channel', id });
                  }}
                  onStartDirectChat={async (peer) => {
                    const chatId = deterministicChatId(activePersona.uid, peer.uid);
                    const existing = demoChat.directChats.find((d) => d.id === chatId);
                    if (!existing) {
                      const meFirst = activePersona.uid < peer.uid;
                      const now = Timestamp.now();
                      const created: DirectChat = {
                        id: chatId,
                        uidA: meFirst ? activePersona.uid : peer.uid,
                        uidB: meFirst ? peer.uid : activePersona.uid,
                        nameA: meFirst ? activePersona.displayName : peer.displayName,
                        nameB: meFirst ? peer.displayName : activePersona.displayName,
                        photoA: '',
                        photoB: meFirst ? peer.photoUrl || '' : '',
                        lastMessageText: '',
                        lastMessageAuthor: '',
                        lastMessageAt: null,
                        createdAt: now,
                        updatedAt: now,
                      };
                      setDemoChat((prev) => ({
                        ...prev,
                        directChats: [created, ...prev.directChats],
                      }));
                    }
                    setActiveChatTarget({ kind: 'dm', id: chatId });
                  }}
                  onSendMessage={async (payload: {
                    body: string;
                    messageKind: ChatMessageKind;
                    codeLanguage?: string;
                    attachmentTitle?: string;
                    attachmentUrl?: string;
                    attachmentRefId?: string;
                    attachmentRefKind?: '' | 'node' | 'collection';
                    replyTo?: ChatMessage | null;
                  }) => {
                    const now = Timestamp.now();
                    const kind = payload.messageKind || 'text';
                    const preview =
                      kind === 'code'
                        ? `Code (${payload.codeLanguage || 'txt'}): ${payload.body.split('\n')[0]}`
                        : kind === 'item'
                        ? payload.attachmentTitle || payload.body
                        : kind === 'image'
                        ? payload.attachmentTitle || 'Shared an image'
                        : payload.body;
                    const msg: ChatMessage = {
                      id: slugId(activeChatTarget.kind === 'channel' ? 'cmsg' : 'dmsg'),
                      spaceId: activeChatTarget.kind === 'channel' ? activeSpaceId : undefined,
                      channelId: activeChatTarget.kind === 'channel' ? activeChatTarget.id : undefined,
                      chatId: activeChatTarget.kind === 'dm' ? activeChatTarget.id : undefined,
                      authorId: activePersona.uid,
                      authorName: activePersona.displayName,
                      authorPhoto: '',
                      body: payload.body,
                      messageKind: kind,
                      codeLanguage: payload.codeLanguage || '',
                      attachmentTitle: payload.attachmentTitle || '',
                      attachmentUrl: payload.attachmentUrl || '',
                      attachmentRefId: payload.attachmentRefId || '',
                      attachmentRefKind: payload.attachmentRefKind || '',
                      replyToId: payload.replyTo?.id || '',
                      replyToAuthor: payload.replyTo?.authorName || '',
                      replyToExcerpt: payload.replyTo?.body.slice(0, 140) || '',
                      reactions: {},
                      pinned: false,
                      edited: false,
                      createdAt: now,
                      updatedAt: now,
                    };
                    if (activeChatTarget.kind === 'channel') {
                      const key = channelMsgKey(activeSpaceId, activeChatTarget.id);
                      setDemoChat((prev) => ({
                        ...prev,
                        channelMessages: {
                          ...prev.channelMessages,
                          [key]: [...(prev.channelMessages[key] || []), msg],
                        },
                        channelsBySpace: {
                          ...prev.channelsBySpace,
                          [activeSpaceId]: (prev.channelsBySpace[activeSpaceId] || []).map((c) =>
                            c.id === activeChatTarget.id
                              ? {
                                  ...c,
                                  lastMessageText: preview.slice(0, 140),
                                  lastMessageAuthor: activePersona.displayName,
                                  lastMessageAt: now,
                                  updatedAt: now,
                                }
                              : c
                          ),
                        },
                      }));
                    } else {
                      setDemoChat((prev) => ({
                        ...prev,
                        directMessages: {
                          ...prev.directMessages,
                          [activeChatTarget.id]: [
                            ...(prev.directMessages[activeChatTarget.id] || []),
                            msg,
                          ],
                        },
                        directChats: prev.directChats.map((d) =>
                          d.id === activeChatTarget.id
                            ? {
                                ...d,
                                lastMessageText: preview.slice(0, 140),
                                lastMessageAuthor: activePersona.displayName,
                                lastMessageAt: now,
                                updatedAt: now,
                              }
                            : d
                        ),
                      }));
                    }
                  }}
                  onEditMessage={async (msg, nextBody) => {
                    const now = Timestamp.now();
                    if (activeChatTarget.kind === 'channel') {
                      const key = channelMsgKey(activeSpaceId, activeChatTarget.id);
                      setDemoChat((prev) => ({
                        ...prev,
                        channelMessages: {
                          ...prev.channelMessages,
                          [key]: (prev.channelMessages[key] || []).map((m) =>
                            m.id === msg.id ? { ...m, body: nextBody, edited: true, updatedAt: now } : m
                          ),
                        },
                      }));
                    } else {
                      setDemoChat((prev) => ({
                        ...prev,
                        directMessages: {
                          ...prev.directMessages,
                          [activeChatTarget.id]: (
                            prev.directMessages[activeChatTarget.id] || []
                          ).map((m) =>
                            m.id === msg.id ? { ...m, body: nextBody, edited: true, updatedAt: now } : m
                          ),
                        },
                      }));
                    }
                  }}
                  onDeleteMessage={async (msg) => {
                    if (activeChatTarget.kind === 'channel') {
                      const key = channelMsgKey(activeSpaceId, activeChatTarget.id);
                      setDemoChat((prev) => ({
                        ...prev,
                        channelMessages: {
                          ...prev.channelMessages,
                          [key]: (prev.channelMessages[key] || []).filter((m) => m.id !== msg.id),
                        },
                      }));
                    } else {
                      setDemoChat((prev) => ({
                        ...prev,
                        directMessages: {
                          ...prev.directMessages,
                          [activeChatTarget.id]: (
                            prev.directMessages[activeChatTarget.id] || []
                          ).filter((m) => m.id !== msg.id),
                        },
                      }));
                    }
                  }}
                  onToggleReaction={async (msg, emoji) => {
                    const toggle = (list: ChatMessage[]) =>
                      list.map((m) => {
                        if (m.id !== msg.id) return m;
                        const curr = m.reactions?.[emoji] || [];
                        const next = curr.includes(activePersona.uid)
                          ? curr.filter((u) => u !== activePersona.uid)
                          : [...curr, activePersona.uid];
                        const nextMap = { ...(m.reactions || {}) };
                        if (next.length > 0) nextMap[emoji] = next;
                        else delete nextMap[emoji];
                        return { ...m, reactions: nextMap };
                      });
                    if (activeChatTarget.kind === 'channel') {
                      const key = channelMsgKey(activeSpaceId, activeChatTarget.id);
                      setDemoChat((prev) => ({
                        ...prev,
                        channelMessages: {
                          ...prev.channelMessages,
                          [key]: toggle(prev.channelMessages[key] || []),
                        },
                      }));
                    } else {
                      setDemoChat((prev) => ({
                        ...prev,
                        directMessages: {
                          ...prev.directMessages,
                          [activeChatTarget.id]: toggle(
                            prev.directMessages[activeChatTarget.id] || []
                          ),
                        },
                      }));
                    }
                  }}
                  onTogglePin={async (msg) => {
                    const flip = (list: ChatMessage[]) =>
                      list.map((m) => (m.id === msg.id ? { ...m, pinned: !m.pinned } : m));
                    if (activeChatTarget.kind === 'channel') {
                      const key = channelMsgKey(activeSpaceId, activeChatTarget.id);
                      setDemoChat((prev) => ({
                        ...prev,
                        channelMessages: {
                          ...prev.channelMessages,
                          [key]: flip(prev.channelMessages[key] || []),
                        },
                      }));
                    } else {
                      setDemoChat((prev) => ({
                        ...prev,
                        directMessages: {
                          ...prev.directMessages,
                          [activeChatTarget.id]: flip(
                            prev.directMessages[activeChatTarget.id] || []
                          ),
                        },
                      }));
                    }
                  }}
                  onOpenNode={(nodeId) => {
                    setSelectedNodeId(nodeId);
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
                  selectedNode={resolvedSelectedNode}
                  selectedNodeId={activeSelectedId}
                  ancestors={selectedNodeAncestors}
                  childrenNodes={selectedNodeChildren}
                  messages={activeMessages}
                  decisions={activeDecisions}
                  members={members}
                  currentUserId={activePersona.uid}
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
                  onDecisionChange={handleDecisionChange}
                  onPostMessage={handlePostMessage}
                  onResolveRequest={handleResolveRequest}
                  onChangeNodeVisibility={handleDemoChangeNodeVisibility}
                  onUpdateNodeMedia={handleDemoUpdateNodeMedia}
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
                  onMoveToFolder={(target, colId) => {
                    const nowTs = Timestamp.now();
                    setDemoState((prev) => ({
                      ...prev,
                      nodesBySpace: {
                        ...prev.nodesBySpace,
                        [activeSpaceId]: (prev.nodesBySpace[activeSpaceId] || []).map((n) =>
                          n.id === target.id
                            ? { ...n, collectionId: colId, updatedAt: nowTs }
                            : n
                        ),
                      },
                    }));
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
                  selectedNodeId={activeSelectedId}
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
                    await handleDecisionChange(target, toStatus, '');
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
                  currentUserId={activePersona.uid}
                  isDemo
                  messagesByNode={demoState.messagesByNode}
                  decisionsByNode={demoState.decisionsByNode}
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
                  onDecisionChange={handleDecisionChange}
                  onPostMessage={handlePostMessage}
                  onResolveRequest={handleResolveRequest}
                  onChangeCollectionVisibility={handleDemoChangeCollectionVisibility}
                  onChangeNodeVisibility={handleDemoChangeNodeVisibility}
                  onUpdateNodeMedia={handleDemoUpdateNodeMedia}
                  onChangeSpaceVisibility={
                    isOwner
                      ? (vis, uids = [], options) => {
                          const cleanUids = vis === 'shared' ? uids : [];
                          const nowTs = Timestamp.now();
                          setDemoState((prev) => {
                            const s = prev.spaces[activeSpaceId];
                            if (!s) return prev;
                            return {
                              ...prev,
                              spaces: {
                                ...prev.spaces,
                                [activeSpaceId]: {
                                  ...s,
                                  visibility: vis,
                                  sharedWithUids: cleanUids,
                                  updatedAt: nowTs,
                                },
                              },
                              memberships: prev.memberships.map((m) =>
                                m.spaceId === activeSpaceId ? { ...m, visibility: vis } : m
                              ),
                              collectionsBySpace: options?.applyToChildren
                                ? {
                                    ...prev.collectionsBySpace,
                                    [activeSpaceId]: (prev.collectionsBySpace[activeSpaceId] || []).map(
                                      (c) => ({
                                        ...c,
                                        visibility: vis,
                                        sharedWithUids: cleanUids,
                                        updatedAt: nowTs,
                                      })
                                    ),
                                  }
                                : prev.collectionsBySpace,
                              nodesBySpace: options?.applyToChildren
                                ? {
                                    ...prev.nodesBySpace,
                                    [activeSpaceId]: (prev.nodesBySpace[activeSpaceId] || []).map(
                                      (n) => ({
                                        ...n,
                                        visibility: vis,
                                        sharedWithUids: cleanUids,
                                        updatedAt: nowTs,
                                      })
                                    ),
                                  }
                                : prev.nodesBySpace,
                            };
                          });
                        }
                      : undefined
                  }
                  onOpenShareTree={handleOpenShareTree}
                  onOpenProfile={(target) => setProfileModalTarget(target)}
                  onMoveCollection={
                    canEdit && activeSpace
                      ? async (collectionId, nextParentId) => {
                          if (nextParentId === collectionId) {
                            throw new Error('A folder cannot be moved into itself.');
                          }
                          const descendants = getDescendantCollectionIds(collectionId, collections);
                          if (nextParentId && descendants.has(nextParentId)) {
                            throw new Error('A folder cannot be moved inside its own subfolder.');
                          }
                          const nowTs = Timestamp.now();
                          setDemoState((prev) => ({
                            ...prev,
                            collectionsBySpace: {
                              ...prev.collectionsBySpace,
                              [activeSpaceId]: (prev.collectionsBySpace[activeSpaceId] || []).map(
                                (c) =>
                                  c.id === collectionId
                                    ? { ...c, parentId: nextParentId, updatedAt: nowTs }
                                    : c
                              ),
                            },
                          }));
                        }
                      : undefined
                  }
                  onCopyCollection={
                    canEdit && activeSpace
                      ? async (source, nextParentId) => {
                          const nowTs = Timestamp.now();
                          const newColId = slugId('col');
                          const copiedCol: CollectionItem = {
                            ...source,
                            id: newColId,
                            title: `${source.title} (copy)`,
                            parentId: nextParentId,
                            createdBy: activePersona.uid,
                            createdAt: nowTs,
                            updatedAt: nowTs,
                          };
                          setDemoState((prev) => {
                            const existingCols = prev.collectionsBySpace[activeSpaceId] || [];
                            const existingNodes = prev.nodesBySpace[activeSpaceId] || [];
                            const directCopies: LoopNode[] = existingNodes
                              .filter((n) => n.collectionId === source.id)
                              .map((n) => {
                                const newNodeId = slugId('node');
                                return {
                                  ...n,
                                  id: newNodeId,
                                  collectionId: newColId,
                                  parentId: '',
                                  rootLoopId: newNodeId,
                                  depth: 0,
                                  nodeType: 'loop' as const,
                                  title: `${n.title} (copy)`,
                                  authorId: activePersona.uid,
                                  authorName: activePersona.displayName,
                                  createdAt: nowTs,
                                  updatedAt: nowTs,
                                };
                              });
                            return {
                              ...prev,
                              collectionsBySpace: {
                                ...prev.collectionsBySpace,
                                [activeSpaceId]: [...existingCols, copiedCol],
                              },
                              nodesBySpace: {
                                ...prev.nodesBySpace,
                                [activeSpaceId]: [...existingNodes, ...directCopies],
                              },
                            };
                          });
                        }
                      : undefined
                  }
                  onMoveNodes={
                    canEdit && activeSpace
                      ? async (nodeIds, nextCollectionId) => {
                          const idSet = new Set(nodeIds);
                          const nowTs = Timestamp.now();
                          setDemoState((prev) => ({
                            ...prev,
                            nodesBySpace: {
                              ...prev.nodesBySpace,
                              [activeSpaceId]: (prev.nodesBySpace[activeSpaceId] || []).map((n) =>
                                idSet.has(n.id)
                                  ? { ...n, collectionId: nextCollectionId, updatedAt: nowTs }
                                  : n
                              ),
                            },
                          }));
                        }
                      : undefined
                  }
                  onCopyNodes={
                    canEdit && activeSpace
                      ? async (targetNodes, nextCollectionId) => {
                          const nowTs = Timestamp.now();
                          const copies: LoopNode[] = targetNodes.map((n) => {
                            const newNodeId = slugId('node');
                            return {
                              ...n,
                              id: newNodeId,
                              collectionId: nextCollectionId,
                              parentId: '',
                              rootLoopId: newNodeId,
                              depth: 0,
                              nodeType: 'loop' as const,
                              title: `${n.title} (copy)`,
                              authorId: activePersona.uid,
                              authorName: activePersona.displayName,
                              createdAt: nowTs,
                              updatedAt: nowTs,
                            };
                          });
                          setDemoState((prev) => ({
                            ...prev,
                            nodesBySpace: {
                              ...prev.nodesBySpace,
                              [activeSpaceId]: [
                                ...(prev.nodesBySpace[activeSpaceId] || []),
                                ...copies,
                              ],
                            },
                          }));
                        }
                      : undefined
                  }
                  onDeleteNodes={
                    canEdit && activeSpace
                      ? async (nodeIds) => {
                          const idSet = new Set(nodeIds);
                          setDemoState((prev) => ({
                            ...prev,
                            nodesBySpace: {
                              ...prev.nodesBySpace,
                              [activeSpaceId]: (prev.nodesBySpace[activeSpaceId] || []).filter(
                                (n) => !idSet.has(n.id)
                              ),
                            },
                          }));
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
                  decisions={globalDecisions}
                  memberships={visibleMemberships}
                  globalNodes={globalNodes}
                  globalMessages={globalMessages}
                  currentUserId={activePersona.uid}
                  theme={theme}
                  filterState={filterState}
                  onChangeFilterState={setFilterState}
                  onRefresh={handleResetDemo}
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
            defaultCollectionId={selectedCollectionId === 'all' ? '' : selectedCollectionId}
            onClose={() => setShareModalState((prev) => ({ ...prev, open: false }))}
            onSubmit={async (payload) => {
              if (shareModalState.mode === 'edit' && shareModalState.editingNode) {
                await handleEditNode(shareModalState.editingNode, payload);
              } else {
                await handleCreateNode(payload);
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
            onCreateCollection={activeSpace && canEdit ? handleCreateDemoCollection : undefined}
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
              const newId = slugId('demo_space');
              const nowTs = Timestamp.now();
              const newSpace: Space = {
                id: newId,
                name: payload.name,
                description: payload.description,
                visibility: payload.visibility,
                ownerId: activePersona.uid,
                ownerName: activePersona.displayName,
                createdAt: nowTs,
                updatedAt: nowTs,
              };
              const createdCollections: CollectionItem[] = [];
              if (payload.starterFolders && payload.starterFolders.length > 0) {
                const idMap = new Map<string, string>();
                for (const sf of payload.starterFolders) {
                  if (!sf.title.trim()) continue;
                  const colId = slugId('demo_col');
                  idMap.set(sf.tempId, colId);
                  createdCollections.push({
                    id: colId,
                    spaceId: newId,
                    title: sf.title.trim(),
                    occasion: '',
                    description: '',
                    visibility: payload.visibility,
                    parentId: sf.parentId ? idMap.get(sf.parentId) || '' : '',
                    kind: sf.kind || 'folder',
                    createdBy: activePersona.uid,
                    createdAt: nowTs,
                    updatedAt: nowTs,
                  });
                }
              }
              setDemoState((prev) => ({
                ...prev,
                memberships: [
                  {
                    spaceId: newId,
                    spaceName: payload.name,
                    visibility: payload.visibility,
                    role: 'owner',
                    joinedAt: nowTs,
                  },
                  ...prev.memberships,
                ],
                spaces: { ...prev.spaces, [newId]: newSpace },
                membersBySpace: {
                  ...prev.membersBySpace,
                  [newId]: [
                    {
                      uid: activePersona.uid,
                      displayName: activePersona.displayName,
                      photoUrl: '',
                      role: 'owner',
                      inviteCode: '',
                      joinedAt: nowTs,
                    },
                  ],
                },
                collectionsBySpace: { ...prev.collectionsBySpace, [newId]: createdCollections },
                nodesBySpace: { ...prev.nodesBySpace, [newId]: [] },
              }));
              setActiveSpaceId(newId);
              setSelectedCollectionId('all');
              setSelectedNodeId('');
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
            onCreate={handleCreateDemoCollection}
          />
        </Suspense>
      )}

      {searchPopupMounted && (
        <Suspense fallback={null}>
          <SearchQuickModal
            open={searchPopupOpen}
            initialQuery={searchInitialQuery}
            currentUserId={activePersona.uid}
            friends={demoState.friends}
            friendRequests={demoState.friendRequests}
            demoUsers={DEMO_DIRECTORY_USERS}
            members={members}
            memberships={visibleMemberships}
            nodes={globalNodes}
            messages={globalMessages}
            decisions={globalDecisions}
            onClose={() => setSearchPopupOpen(false)}
            onJumpToNode={handleJumpToNode}
            onSubmitToSearchPage={(q) => {
              setSearchInitialQuery(q);
              setSection('search');
            }}
            onAddFriend={handleDemoToggleFriend}
            onSendFriendRequest={handleDemoSendFriendRequest}
            onRespondFriendRequest={handleDemoRespondFriendRequest}
            onCancelFriendRequest={handleDemoCancelFriendRequest}
            onRemoveFriend={(uid) =>
              setDemoState((prev) => ({
                ...prev,
                friends: prev.friends.filter((f) => f.uid !== uid),
              }))
            }
            onOpenProfile={(target) => setProfileModalTarget(target)}
          />
        </Suspense>
      )}

      {profileModalMounted && (
        <Suspense fallback={null}>
          <ProfileModal
            target={profileModalTarget}
            currentUserId={activePersona.uid}
            isDemo
            demoProfilesMap={demoProfilesMap}
            demoSpaces={demoState.spaces}
            demoCollectionsBySpace={demoState.collectionsBySpace}
            demoMembersBySpace={demoState.membersBySpace}
            friends={demoState.friends}
            friendRequests={demoState.friendRequests}
            memberships={visibleMemberships}
            members={members}
            activeSpace={activeSpace}
            allCollections={collections}
            canShareActiveSpace={userRole === 'owner' && activeSpace?.visibility !== 'private'}
            nodes={Object.values(demoState.nodesBySpace).flat()}
            messages={Object.values(demoState.messagesByNode).flat()}
            decisions={Object.values(demoState.decisionsByNode).flat()}
            onClose={() => setProfileModalTarget(null)}
            onToggleFriend={handleDemoToggleFriend}
            onSendFriendRequest={handleDemoSendFriendRequest}
            onRespondFriendRequest={handleDemoRespondFriendRequest}
            onCancelFriendRequest={handleDemoCancelFriendRequest}
            onRemoveFriend={(uid) =>
              setDemoState((prev) => ({
                ...prev,
                friends: prev.friends.filter((f) => f.uid !== uid),
              }))
            }
            onShareActiveSpace={(target, role) => {
              const existing = demoState.friends.find((f) => f.uid === target.uid);
              membersDemoAdapter.onShareToFriend(
                existing || {
                  uid: target.uid,
                  username: target.username || '',
                  displayName: target.displayName,
                  photoUrl: target.photoUrl || '',
                  addedAt: Timestamp.now(),
                },
                role
              );
            }}
            onSwitchProfile={(nextTarget) => setProfileModalTarget(nextTarget)}
            onOpenNode={handleJumpToNode}
            onSelectSpace={(spaceId, collectionId) => {
              setActiveSpaceId(spaceId);
              setSelectedCollectionId(collectionId || 'all');
              setSelectedNodeId(demoState.nodesBySpace[spaceId]?.[0]?.id || '');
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
            open={feedbackOpen}
            onClose={() => setFeedbackOpen(false)}
            user={auth.currentUser}
            source="app"
            onRequestSignIn={onSignIn}
          />
        </Suspense>
      )}
    </div>
    </PrivateShareNotifyProvider>
  );
}
