import { useEffect, useMemo, useState } from 'react';
import { Timestamp } from 'firebase/firestore';
import {
  ArrowLeft,
  ChevronRight,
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
  DEMO_PERSONAS,
  type DemoState,
} from '../data/demoSeed';
import {
  DECISION_LABELS,
  type AppSection,
  type BranchMessage,
  type CollectionItem,
  type DecisionEvent,
  type DecisionStatus,
  type LoopNode,
  type MemberRole,
  type MessageType,
  type NodeType,
  type Space,
  type SpaceInvite,
  type WorkspaceView,
} from '../types/wishloop';
import {
  EMPTY_FILTER_STATE,
  evaluateFilterState,
  type AdvancedFilterState,
} from '../utils/filterEngine';
import { extractDomain, slugId } from '../utils/urlSafety';
import { CardGridView } from './CardGridView';
import { ComparisonView } from './ComparisonView';
import { InsightsView } from './InsightsView';
import { SearchHistoryView } from './SearchHistoryView';
import { SearchQuickModal } from './SearchQuickModal';
import { ShareLinkModal } from './ShareLinkModal';
import { SharePageView, type MembersDemoAdapter } from './SharePageView';
import { CreateCollectionModal, CreateSpaceModal } from './SpaceModals';
import { TreeOutlineView } from './TreeOutlineView';
import { AdvancedFilterBar } from './ui/AdvancedFilterBar';
import { ConversationWorkspacePane } from './ui/ConversationWorkspacePane';
import { CustomSelect } from './ui/CustomSelect';
import { WorkspaceSidebar } from './ui/WorkspaceSidebar';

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
  const [personaId, setPersonaId] = useState<string>(DEMO_PERSONAS[0].uid);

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

  const [activeSpaceId, setActiveSpaceId] = useState<string>('demo_space_studio');
  const [selectedCollectionId, setSelectedCollectionId] = useState<string>('all');
  const [filterState, setFilterState] = useState<AdvancedFilterState>(EMPTY_FILTER_STATE);
  const [searchPopupOpen, setSearchPopupOpen] = useState(false);
  const [searchInitialQuery, setSearchInitialQuery] = useState('');
  const [selectedNodeId, setSelectedNodeId] = useState<string>('demo_node_aeron');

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

  const activePersona = useMemo(
    () => DEMO_PERSONAS.find((p) => p.uid === personaId) || DEMO_PERSONAS[0],
    [personaId]
  );

  const activeSpace = demoState.spaces[activeSpaceId] || null;
  const members = useMemo(
    () => demoState.membersBySpace[activeSpaceId] || [],
    [demoState.membersBySpace, activeSpaceId]
  );
  const collections = useMemo(
    () => demoState.collectionsBySpace[activeSpaceId] || [],
    [demoState.collectionsBySpace, activeSpaceId]
  );
  const nodes = useMemo(
    () => demoState.nodesBySpace[activeSpaceId] || [],
    [demoState.nodesBySpace, activeSpaceId]
  );

  const userRole: MemberRole = useMemo(() => {
    const memberEntry = members.find((m) => m.uid === activePersona.uid);
    return memberEntry?.role || activePersona.role;
  }, [members, activePersona]);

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

  // Cross-space aggregates for Action Inbox & Search
  const globalNodes = useMemo(
    () => Object.values(demoState.nodesBySpace).flat(),
    [demoState.nodesBySpace]
  );
  const globalMessages = useMemo(
    () => Object.values(demoState.messagesByNode).flat(),
    [demoState.messagesByNode]
  );
  const globalDecisions = useMemo(
    () => Object.values(demoState.decisionsByNode).flat(),
    [demoState.decisionsByNode]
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

  const handleResetDemo = () => {
    setDemoState(createInitialDemoState());
    setPersonaId(DEMO_PERSONAS[0].uid);
    setActiveSpaceId('demo_space_studio');
    setSelectedCollectionId('all');
    setFilterState(EMPTY_FILTER_STATE);
    setSelectedNodeId('demo_node_aeron');
    setSection('workspace');
    setWorkspaceView('conversation');
  };

  const handleJumpToNode = (spaceId: string, nodeId: string) => {
    setActiveSpaceId(spaceId);
    setSelectedCollectionId('all');
    setFilterState(EMPTY_FILTER_STATE);
    setSelectedNodeId(nodeId);
    setSection('workspace');
    setWorkspaceView('conversation');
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
      currency: payload.currency || (payload.price ? 'USD' : ''),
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
    [demoState.invitesBySpace, activeSpaceId, activeSpace?.name, activePersona]
  );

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
        onSelectSection={setSection}
        onSelectWorkspaceView={(view) => {
          setWorkspaceView(view);
          setSection('workspace');
        }}
        onOpenSearchPopup={() => setSearchPopupOpen(true)}
        inboxBadgeCount={inboxBadgeCount}
        memberships={demoState.memberships}
        activeSpaceId={activeSpaceId}
        activeSpace={activeSpace}
        collections={collections}
        selectedCollectionId={selectedCollectionId}
        totalNodesCount={nodes.length}
        canEdit={canEdit}
        onSelectSpace={(spaceId) => {
          setActiveSpaceId(spaceId);
          setSelectedCollectionId('all');
          setSelectedNodeId(demoState.nodesBySpace[spaceId]?.[0]?.id || '');
          setSection('workspace');
        }}
        onSelectCollection={(collectionId) => {
          setSelectedCollectionId(collectionId);
          setSection('workspace');
        }}
        onCreateSpace={() => setSpaceModalOpen(true)}
        onCreateCollection={() => setCollectionModalOpen(true)}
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
        {/* Clean Separated Top Navbar */}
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
                  ? `Share · ${activeSpace?.name || 'Demo'}`
                  : activeSpace?.name || 'Demo'}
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
        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {section === 'search' ? (
            <SearchHistoryView
              initialQuery={searchInitialQuery}
              memberships={demoState.memberships}
              members={members}
              collections={collections}
              nodes={globalNodes}
              messages={globalMessages}
              decisions={globalDecisions}
              loading={false}
              onRefresh={handleResetDemo}
              onJumpToNode={handleJumpToNode}
            />
          ) : section === 'share' && activeSpace ? (
            <SharePageView
              space={activeSpace}
              members={members}
              collections={collections}
              nodesCount={nodes.length}
              currentUser={activePersona}
              userRole={userRole}
              canEdit={canEdit}
              demoAdapter={membersDemoAdapter}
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
                />
              )}

              {workspaceView === 'tree' && (
                <TreeOutlineView
                  nodes={filteredNodes}
                  selectedNodeId={activeSelectedId}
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
                  selectedNodeId={activeSelectedId}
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
                    await handleDecisionChange(target, toStatus, '');
                  }}
                />
              )}

              {workspaceView === 'insights' && (
                <InsightsView
                  spaceNodes={filteredNodes}
                  memberships={demoState.memberships}
                  globalNodes={globalNodes}
                  globalMessages={globalMessages}
                  currentUserId={activePersona.uid}
                  theme={theme}
                  onRefresh={handleResetDemo}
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
        onClose={() => setShareModalState((prev) => ({ ...prev, open: false }))}
        onSubmit={async (payload) => {
          if (shareModalState.mode === 'edit' && shareModalState.editingNode) {
            await handleEditNode(shareModalState.editingNode, payload);
          } else {
            await handleCreateNode(payload);
          }
        }}
      />

      <CreateSpaceModal
        open={spaceModalOpen}
        onClose={() => setSpaceModalOpen(false)}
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
            collectionsBySpace: { ...prev.collectionsBySpace, [newId]: [] },
            nodesBySpace: { ...prev.nodesBySpace, [newId]: [] },
          }));
          setActiveSpaceId(newId);
          setSelectedCollectionId('all');
          setSelectedNodeId('');
          setSection('workspace');
        }}
      />

      <CreateCollectionModal
        open={collectionModalOpen}
        onClose={() => setCollectionModalOpen(false)}
        onCreate={async (payload) => {
          if (!activeSpaceId) return;
          const colId = slugId('demo_col');
          const nowTs = Timestamp.now();
          const newCol: CollectionItem = {
            id: colId,
            spaceId: activeSpaceId,
            title: payload.title,
            occasion: payload.occasion,
            description: payload.description,
            createdBy: activePersona.uid,
            createdAt: nowTs,
            updatedAt: nowTs,
          };
          setDemoState((prev) => ({
            ...prev,
            collectionsBySpace: {
              ...prev.collectionsBySpace,
              [activeSpaceId]: [...(prev.collectionsBySpace[activeSpaceId] || []), newCol],
            },
          }));
          setSelectedCollectionId(colId);
        }}
      />

      <SearchQuickModal
        open={searchPopupOpen}
        initialQuery={searchInitialQuery}
        memberships={demoState.memberships}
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
