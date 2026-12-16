import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronRight,
  GitBranch,
  LogOut,
  Menu,
  Moon,
  Plus,
  Search,
  Sparkles,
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
  createCollection,
  createLoopNode,
  createSampleCollaborativeSpace,
  createSpace,
  fetchMultiSpaceIndex,
  postBranchMessage,
  resolveBranchRequest,
  subscribeNodeThread,
  subscribeSpaceBundle,
  subscribeUserMemberships,
  syncMembershipMetadata,
  syncUserProfile,
  updateNodeDecision,
  updateNodeDetails,
  updateUserThemePreference,
} from './services/wishloopService';
import type {
  AppSection,
  BranchMessage,
  CollectionItem,
  DecisionEvent,
  LoopNode,
  MemberRole,
  NodeType,
  Space,
  SpaceInvite,
  SpaceMember,
  UserMembership,
  WorkspaceView,
} from './types/wishloop';
import {
  EMPTY_FILTER_STATE,
  evaluateFilterState,
  type AdvancedFilterState,
} from './utils/filterEngine';
import { CardGridView } from './components/CardGridView';
import { ComparisonView } from './components/ComparisonView';
import { DemoWorkspace } from './components/DemoWorkspace';
import { InsightsView } from './components/InsightsView';
import { LandingPage } from './components/LandingPage';
import { SearchHistoryView } from './components/SearchHistoryView';
import { SearchQuickModal } from './components/SearchQuickModal';
import { ShareLinkModal } from './components/ShareLinkModal';
import { SharePageView } from './components/SharePageView';
import { CreateCollectionModal, CreateSpaceModal, JoinInviteModal } from './components/SpaceModals';
import { TreeOutlineView } from './components/TreeOutlineView';
import { AdvancedFilterBar } from './components/ui/AdvancedFilterBar';
import { ConversationWorkspacePane } from './components/ui/ConversationWorkspacePane';
import { WorkspaceSidebar } from './components/ui/WorkspaceSidebar';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');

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
  const [workspaceView, setWorkspaceView] = useState<WorkspaceView>('conversation');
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
  const [collections, setCollections] = useState<CollectionItem[]>([]);
  const [nodes, setNodes] = useState<LoopNode[]>([]);
  const [selectedCollectionId, setSelectedCollectionId] = useState<string>('all');
  const [filterState, setFilterState] = useState<AdvancedFilterState>(EMPTY_FILTER_STATE);
  const [searchPopupOpen, setSearchPopupOpen] = useState(false);
  const [searchInitialQuery, setSearchInitialQuery] = useState('');
  const [selectedNodeId, setSelectedNodeId] = useState<string>('');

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
  const [globalNodes, setGlobalNodes] = useState<LoopNode[]>([]);
  const [globalMessages, setGlobalMessages] = useState<BranchMessage[]>([]);
  const [globalDecisions, setGlobalDecisions] = useState<DecisionEvent[]>([]);
  const [indexLoading, setIndexLoading] = useState(false);

  // Modals
  const [spaceModalOpen, setSpaceModalOpen] = useState(false);
  const [collectionModalOpen, setCollectionModalOpen] = useState(false);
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

  const [creatingSample, setCreatingSample] = useState(false);
  const [seedingDefault, setSeedingDefault] = useState(false);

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
        setNodes([]);
      }
    });
    return unsub;
  }, []);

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
      setCollections([]);
      setNodes([]);
      return;
    }

    const unsub = subscribeSpaceBundle(activeSpaceId, {
      onSpace: (sp) => setActiveSpace(sp),
      onMembers: (mems) => setMembers(mems),
      onCollections: (cols) => setCollections(cols),
      onNodes: (nds) => setNodes(nds),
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
      void syncMembershipMetadata(user.uid, activeSpace, myMember.role);
    }
  }, [user, activeSpace, members, memberships]);

  // Ensure selectedNodeId points to a valid node in active space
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
      setGlobalNodes([]);
      setGlobalMessages([]);
      setGlobalDecisions([]);
      return;
    }
    setIndexLoading(true);
    try {
      const res = await fetchMultiSpaceIndex(memberships.map((m) => m.spaceId));
      setGlobalNodes(res.nodes);
      setGlobalMessages(res.messages);
      setGlobalDecisions(res.decisions);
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

  const nodeMap = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);

  const filteredNodes = useMemo(() => {
    const byCollection =
      selectedCollectionId === 'all'
        ? nodes
        : nodes.filter((n) => n.collectionId === selectedCollectionId);
    return evaluateFilterState(byCollection, filterState);
  }, [nodes, selectedCollectionId, filterState]);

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

  const handleSignIn = async () => {
    setAuthError('');
    setAuthBusy(true);
    try {
      await signInWithGoogle();
      setDemoMode(false);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in cancelled or failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleJumpToNode = (spaceId: string, nodeId: string) => {
    setActiveSpaceId(spaceId);
    setSelectedCollectionId('all');
    setFilterState(EMPTY_FILTER_STATE);
    setSelectedNodeId(nodeId);
    setSection('workspace');
    setWorkspaceView('conversation');
  };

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

  const handleCreateSample = async () => {
    if (!user) return;
    setCreatingSample(true);
    try {
      const id = await createSampleCollaborativeSpace(user);
      setActiveSpaceId(id);
      setSection('workspace');
    } finally {
      setCreatingSample(false);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-zinc-50 dark:bg-[#010101] text-zinc-500 dark:text-zinc-400 text-sm">
        Loading WishLoop...
      </div>
    );
  }

  if (demoMode) {
    return (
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
        onSignIn={!user ? handleSignIn : undefined}
      />
    );
  }

  // Unauthenticated Landing Experience (Saasto-styled Editorial Landing)
  if (!user) {
    return (
      <LandingPage
        theme={theme}
        authBusy={authBusy}
        authError={authError}
        onSignIn={handleSignIn}
        onLaunchDemo={() => setDemoMode(true)}
        onToggleTheme={toggleTheme}
      />
    );
  }

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-[#010101] text-zinc-900 dark:text-zinc-100 flex relative">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 saasto-grain opacity-[0.02] dark:opacity-[0.035]"
      />

      <WorkspaceSidebar
        collapsed={sidebarCollapsed}
        onCollapse={() => setSidebarCollapsed(true)}
        width={sidebarWidth}
        onResizeWidth={setSidebarWidth}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        section={section}
        workspaceView={workspaceView}
        onSelectSection={(next) => {
          setSection(next);
          if (next === 'search') {
            void refreshGlobalIndex();
          }
        }}
        onSelectWorkspaceView={(view) => {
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
        selectedCollectionId={selectedCollectionId}
        totalNodesCount={nodes.length}
        canEdit={canEdit}
        onSelectSpace={(spaceId) => {
          setActiveSpaceId(spaceId);
          setSelectedCollectionId('all');
          setSection('workspace');
        }}
        onSelectCollection={(collectionId) => {
          setSelectedCollectionId(collectionId);
          setSection('workspace');
        }}
        onCreateSpace={() => setSpaceModalOpen(true)}
        onJoinSpace={() => setJoinModalOpen(true)}
        onCreateCollection={() => setCollectionModalOpen(true)}
        footerSlot={
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => {
                setDemoMode(true);
                setMobileMenuOpen(false);
              }}
              className="w-full flex items-center justify-between px-3 py-1.5 text-xs font-medium rounded-lg border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#E11D58] dark:text-[#FF4081]" />
                Interactive Demo
              </span>
            </button>
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-medium text-zinc-900 dark:text-white truncate">
                  {user.displayName || user.email}
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                  {user.email}
                </div>
              </div>
              <button
                type="button"
                onClick={() => void signOutUser()}
                title="Sign out"
                aria-label="Sign out"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/10 cursor-pointer shrink-0"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        }
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 relative z-10">
        {/* Clean Separated Top Navbar */}
        <header className="sticky top-0 z-30 bg-white/90 dark:bg-[#010101]/90 backdrop-blur-md border-b border-zinc-200 dark:border-white/10 px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {/* Mobile drawer button */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="w-9 h-9 rounded-lg border border-zinc-200/80 dark:border-white/10 flex items-center justify-center text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-white/10 lg:hidden cursor-pointer shrink-0"
            >
              <Menu className="w-4 h-4" />
            </button>

            {/* Desktop reopen site icon (W morphs into > on hover) when left panel hidden */}
            {sidebarCollapsed && (
              <button
                type="button"
                onClick={() => setSidebarCollapsed(false)}
                aria-label="Open sidebar"
                title="Open sidebar (>)"
                className="group/reopen hidden lg:flex w-8 h-8 rounded-lg bg-gradient-to-br from-[#FF2469] to-[#B8184D] items-center justify-center text-white text-xs font-bold shadow-xs relative overflow-hidden cursor-pointer shrink-0"
              >
                <span className="transition-all duration-150 group-hover/reopen:opacity-0 group-hover/reopen:translate-x-2">
                  W
                </span>
                <ChevronRight className="w-4 h-4 absolute opacity-0 -translate-x-2 transition-all duration-150 group-hover/reopen:opacity-100 group-hover/reopen:translate-x-0" />
              </button>
            )}

            <div className="flex items-center gap-1.5 text-xs sm:text-sm min-w-0">
              <span className="font-semibold text-zinc-900 dark:text-white truncate">
                {section === 'search'
                  ? 'Search'
                  : section === 'share'
                  ? `Share · ${activeSpace?.name || 'Space'}`
                  : activeSpace?.name || 'WishLoop'}
              </span>
              {section === 'workspace' && selectedCollectionId !== 'all' && (
                <>
                  <ChevronRight className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                  <span className="text-zinc-500 dark:text-zinc-400 truncate">
                    {collections.find((c) => c.id === selectedCollectionId)?.title}
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Separated Utility Icon Buttons + Primary CTA */}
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

            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
              className="w-9 h-9 rounded-lg border border-zinc-200 dark:border-white/12 flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {section === 'workspace' && activeSpace && canEdit && (
              <>
                <span className="h-5 w-px bg-zinc-200 dark:bg-white/12 mx-0.5 hidden sm:inline-block" aria-hidden="true" />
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
                  aria-label="Share Link"
                  className="inline-flex items-center justify-center gap-1.5 w-9 sm:w-auto sm:px-3.5 h-9 text-xs font-semibold rounded-lg bg-[#FF2469] text-white hover:bg-[#E11D58] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Share Link</span>
                </button>
              </>
            )}
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {membershipsLoaded && memberships.length === 0 && seedingDefault ? (
            <div className="max-w-md mx-auto mt-16 bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl p-8 text-center">
              <div className="text-sm font-semibold text-zinc-900 dark:text-white">
                Preparing your default Space...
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
                  onClick={handleCreateSample}
                  disabled={creatingSample}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium rounded-lg border border-zinc-200 dark:border-white/15 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-white/5 disabled:opacity-50 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {creatingSample ? 'Creating sample...' : 'Load Sample Space'}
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
          ) : section === 'search' ? (
            <SearchHistoryView
              initialQuery={searchInitialQuery}
              memberships={memberships}
              members={members}
              collections={collections}
              nodes={globalNodes}
              messages={globalMessages}
              decisions={globalDecisions}
              loading={indexLoading}
              onRefresh={() => void refreshGlobalIndex()}
              onJumpToNode={handleJumpToNode}
            />
          ) : section === 'share' && activeSpace ? (
            <SharePageView
              space={activeSpace}
              members={members}
              collections={collections}
              nodesCount={nodes.length}
              currentUser={user}
              userRole={userRole}
              canEdit={canEdit}
              onShareLink={() =>
                setShareModalState({
                  open: true,
                  mode: 'create',
                  nodeType: 'loop',
                  parentNode: null,
                  editingNode: null,
                })
              }
              onCreateFolder={() => setCollectionModalOpen(true)}
            />
          ) : (
            <div className="space-y-4">
              {workspaceView !== 'conversation' && workspaceView !== 'insights' && (
                <div className="bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl p-2.5 flex flex-wrap items-center justify-between gap-2">
                  <AdvancedFilterBar
                    compact
                    value={filterState}
                    members={members}
                    collections={collections}
                    onChange={setFilterState}
                  />
                  <span className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 tabular-nums px-1">
                    {filteredNodes.length}/{nodes.length} items
                  </span>
                </div>
              )}

              {workspaceView === 'conversation' && (
                <ConversationWorkspacePane
                  nodes={nodes}
                  filteredNodes={filteredNodes}
                  rootLoops={rootLoops}
                  collections={collections}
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
                />
              )}

              {workspaceView === 'tree' && (
                <TreeOutlineView
                  nodes={filteredNodes}
                  selectedNodeId={selectedNodeId}
                  userRole={userRole}
                  onSelectNode={(id) => {
                    setSelectedNodeId(id);
                    setWorkspaceView('conversation');
                  }}
                  onAddChild={(nodeType, parent) =>
                    setShareModalState({
                      open: true,
                      mode: 'create',
                      nodeType,
                      parentNode: parent,
                      editingNode: null,
                    })
                  }
                />
              )}

              {workspaceView === 'cards' && (
                <CardGridView
                  nodes={filteredNodes}
                  allNodes={nodes}
                  collections={collections}
                  selectedNodeId={selectedNodeId}
                  onOpenNode={(id) => {
                    setSelectedNodeId(id);
                    setWorkspaceView('conversation');
                  }}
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
                  onSelectRootLoop={(loopId) => setSelectedNodeId(loopId)}
                  onOpenNode={(id) => {
                    setSelectedNodeId(id);
                    setWorkspaceView('conversation');
                  }}
                  onQuickDecision={async (target, toStatus) => {
                    await updateNodeDecision(activeSpaceId, target, user, toStatus, '');
                  }}
                />
              )}

              {workspaceView === 'insights' && (
                <InsightsView
                  spaceNodes={filteredNodes}
                  memberships={memberships}
                  globalNodes={globalNodes}
                  globalMessages={globalMessages}
                  currentUserId={user.uid}
                  theme={theme}
                  loading={indexLoading}
                  onRefresh={() => void refreshGlobalIndex()}
                  onJumpToNode={handleJumpToNode}
                />
              )}
            </div>
          )}
        </main>
      </div>

      {/* Modals */}
      <ShareLinkModal
        open={shareModalState.open}
        mode={shareModalState.mode}
        nodeType={shareModalState.nodeType}
        parentNode={shareModalState.parentNode}
        editingNode={shareModalState.editingNode}
        collections={collections}
        members={members}
        defaultCollectionId={selectedCollectionId === 'all' ? '' : selectedCollectionId}
        onClose={() =>
          setShareModalState((prev) => ({ ...prev, open: false }))
        }
        onSubmit={async (payload) => {
          if (!activeSpaceId || !user) return;
          if (shareModalState.mode === 'edit' && shareModalState.editingNode) {
            await updateNodeDetails(activeSpaceId, shareModalState.editingNode.id, payload);
          } else {
            const createdId = await createLoopNode(activeSpaceId, user, {
              ...payload,
              nodeType: shareModalState.nodeType,
              parentNode: shareModalState.parentNode,
            });
            setSelectedNodeId(createdId);
          }
        }}
      />

      <CreateSpaceModal
        open={spaceModalOpen}
        onClose={() => setSpaceModalOpen(false)}
        onCreate={async (payload) => {
          const newId = await createSpace(user, payload);
          setActiveSpaceId(newId);
          setSelectedCollectionId('all');
          setSection('workspace');
        }}
      />

      <CreateCollectionModal
        open={collectionModalOpen}
        onClose={() => setCollectionModalOpen(false)}
        onCreate={async (payload) => {
          if (!activeSpaceId) return;
          const colId = await createCollection(activeSpaceId, user, payload);
          setSelectedCollectionId(colId);
        }}
      />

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

      <SearchQuickModal
        open={searchPopupOpen}
        initialQuery={searchInitialQuery}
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
      />
    </div>
  );
}
