import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  BarChart3,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsDownUp,
  Folder,
  FolderOpen,
  FolderPlus,
  Globe,
  Home,
  Inbox,
  Lock,
  LogOut,
  MessageSquare,
  MessageSquarePlus,
  MessagesSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Table2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  AppSection,
  CollectionItem,
  CollectionKind,
  Space,
  UserMembership,
  WorkspaceView,
} from '../../types/wishloop';
import { resolveCollectionVisibility } from '../../utils/visibility';
import { WishLoopLogo } from './WishLoopLogo';

interface WorkspaceSidebarProps {
  collapsed: boolean;
  onCollapse: () => void;
  width: number;
  onResizeWidth: (nextWidth: number) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  section: AppSection;
  workspaceView: WorkspaceView;
  onSelectSection: (section: AppSection) => void;
  onSelectWorkspaceView: (view: WorkspaceView) => void;
  onOpenSearchPopup: () => void;
  inboxBadgeCount: number;
  memberships: UserMembership[];
  activeSpaceId: string;
  activeSpace: Space | null;
  collections: CollectionItem[];
  collectionsBySpace?: Record<string, CollectionItem[]>;
  selectedCollectionId: string;
  totalNodesCount: number;
  unsortedNodesCount?: number;
  canEdit: boolean;
  onSelectSpace: (spaceId: string) => void;
  onExpandSpace?: (spaceId: string) => void;
  onSelectCollection: (collectionId: string) => void;
  onCreateSpace: () => void;
  onJoinSpace?: () => void;
  onCreateCollection: (parentId?: string, defaultKind?: CollectionKind) => void;
  onOpenFeedback?: () => void;
  feedbackBadgeCount?: number;
  onSignOut?: () => void;
  signOutLabel?: string;
  footerSlot?: ReactNode;
}

const WORKSPACE_PAGES: {
  id: WorkspaceView;
  label: string;
  icon: typeof MessageSquare;
}[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'messages', label: 'Messages', icon: MessagesSquare },
  { id: 'folder', label: 'Folders', icon: FolderOpen },
  { id: 'conversation', label: 'Conversation', icon: MessageSquare },
  { id: 'unsorted', label: 'Unsorted', icon: Inbox },
  { id: 'comparison', label: 'Compare', icon: Table2 },
  { id: 'insights', label: 'Insights', icon: BarChart3 },
];

export function WorkspaceSidebar({
  collapsed,
  onCollapse,
  width,
  onResizeWidth,
  mobileOpen,
  onCloseMobile,
  section,
  workspaceView,
  onSelectSection,
  onSelectWorkspaceView,
  onOpenSearchPopup,
  inboxBadgeCount,
  memberships,
  activeSpaceId,
  activeSpace,
  collections,
  collectionsBySpace,
  selectedCollectionId,
  totalNodesCount: _totalNodesCount,
  unsortedNodesCount = 0,
  canEdit,
  onSelectSpace,
  onExpandSpace,
  onSelectCollection,
  onCreateSpace,
  onJoinSpace,
  onCreateCollection,
  onOpenFeedback,
  feedbackBadgeCount = 0,
  onSignOut,
  signOutLabel = 'Sign out',
  footerSlot,
}: WorkspaceSidebarProps) {
  const resizingRef = useRef(false);
  const [expandedSpaces, setExpandedSpaces] = useState<Record<string, boolean>>({});
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({});

  const handleResizeStart = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (collapsed) return;
      e.preventDefault();
      resizingRef.current = true;
      const startX = e.clientX;
      const startWidth = width;

      const handleMove = (moveEvent: MouseEvent) => {
        if (!resizingRef.current) return;
        const delta = moveEvent.clientX - startX;
        const clamped = Math.max(220, Math.min(344, startWidth + delta));
        onResizeWidth(clamped);
      };

      const handleUp = () => {
        resizingRef.current = false;
        document.removeEventListener('mousemove', handleMove);
        document.removeEventListener('mouseup', handleUp);
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
      };

      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';
      document.addEventListener('mousemove', handleMove);
      document.addEventListener('mouseup', handleUp);
    },
    [collapsed, width, onResizeWidth]
  );

  const isSpaceExpanded = (spaceId: string) =>
    expandedSpaces[spaceId] !== undefined ? expandedSpaces[spaceId] : spaceId === activeSpaceId;

  const isFolderExpanded = (folderId: string) =>
    expandedFolders[folderId] !== undefined ? expandedFolders[folderId] : true;

  const handleCollapseAllFolders = () => {
    const collapsedAllSpaces: Record<string, boolean> = {};
    for (const m of memberships) collapsedAllSpaces[m.spaceId] = false;
    setExpandedSpaces(collapsedAllSpaces);

    const collapsedAllCols: Record<string, boolean> = {};
    const activeCols = collectionsBySpace?.[activeSpaceId] ?? collections;
    for (const c of activeCols) collapsedAllCols[c.id] = false;
    for (const list of Object.values(collectionsBySpace || {})) {
      for (const c of list) collapsedAllCols[c.id] = false;
    }
    setExpandedFolders(collapsedAllCols);
  };

  const toggleSpaceExpanded = (spaceId: string, currentlyOpen: boolean) => {
    const nextOpen = !currentlyOpen;
    setExpandedSpaces((prev) => ({ ...prev, [spaceId]: nextOpen }));
    if (nextOpen) {
      onExpandSpace?.(spaceId);
    }
  };

  const anySpaceOrFolderOpen = useMemo(() => {
    const anySpace = memberships.some((m) =>
      expandedSpaces[m.spaceId] !== undefined ? expandedSpaces[m.spaceId] : m.spaceId === activeSpaceId
    );
    return anySpace || Object.values(expandedFolders).some(Boolean);
  }, [memberships, expandedSpaces, activeSpaceId, expandedFolders]);

  const navContent = (
    <div className="group/sidebar h-full flex flex-col">
      {/* Brand Header (static logo) + separate Panel Toggle button */}
      <div className="px-4 h-14 border-b border-zinc-200 dark:border-white/10 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <WishLoopLogo size="sm" alt="WishLoop" />
          <span className="text-base font-bold tracking-tight font-display text-zinc-900 dark:text-white uppercase truncate">
            WISHLOOP
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onCollapse}
            aria-label="Collapse panel to icon rail"
            title="Collapse panel"
            className="hidden lg:flex w-7 h-7 rounded-lg items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 dark:hover:text-white dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            <PanelLeftClose className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation"
            className="w-8 h-8 rounded-lg border border-zinc-200/80 dark:border-white/10 flex items-center justify-center text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-white/10 lg:hidden cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Quick Search Button (Opens Quick Popup) */}
      <div className="px-3 pt-3 pb-1 shrink-0">
        <button
          type="button"
          onClick={() => {
            onOpenSearchPopup();
            onCloseMobile();
          }}
          className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 text-xs rounded-lg border transition-colors cursor-pointer ${
            section === 'search'
              ? 'border-[#FF2469]/50 bg-rose-50/70 dark:bg-[#FF2469]/12 text-zinc-900 dark:text-white'
              : 'border-zinc-200 dark:border-white/10 bg-zinc-50/70 dark:bg-[#0E0E12] text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:border-zinc-300 dark:hover:border-white/20'
          }`}
        >
          <span className="inline-flex items-center gap-2 min-w-0">
            <Search className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Search...</span>
          </span>
          <kbd className="hidden sm:inline-block font-mono text-[10px] text-zinc-400 dark:text-zinc-500">
            ⌘K
          </kbd>
        </button>
      </div>

      {/* Scrollable Main Panel (Minimal Neutral Monochrome Icons) */}
      <div className="flex-1 overflow-y-auto saasto-scrollbar px-3 py-2.5 space-y-5">
        {/* Primary Workspace Pages */}
        <div className="space-y-0.5">
          <div className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
            Workspace
          </div>
          <nav className="space-y-0.5" aria-label="Workspace pages">
            {WORKSPACE_PAGES.map((page) => {
              const Icon = page.icon;
              const isActive = section === 'workspace' && workspaceView === page.id;
              return (
                <button
                  key={page.id}
                  type="button"
                  onClick={() => {
                    onSelectWorkspaceView(page.id);
                    onCloseMobile();
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-zinc-900 text-white dark:bg-white/12 dark:text-white'
                      : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100/80 dark:hover:bg-white/5 hover:text-zinc-900 dark:hover:text-white'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5 min-w-0">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? 'text-[#FF4081]' : 'text-zinc-400 dark:text-zinc-500'
                      }`}
                    />
                    <span className="truncate">{page.label}</span>
                  </span>
                  {page.id === 'insights' && inboxBadgeCount > 0 && (
                    <span
                      className={`font-mono text-[11px] font-semibold tabular-nums ${
                        isActive ? 'text-[#FF4081]' : 'text-[#E11D58] dark:text-[#FF4081]'
                      }`}
                    >
                      {inboxBadgeCount}
                    </span>
                  )}
                  {page.id === 'unsorted' && unsortedNodesCount > 0 && (
                    <span
                      className={`font-mono text-[11px] tabular-nums ${
                        isActive ? 'text-white/80' : 'text-zinc-400 dark:text-zinc-500'
                      }`}
                    >
                      {unsortedNodesCount}
                    </span>
                  )}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                onSelectSection('share');
                onCloseMobile();
              }}
              aria-current={section === 'share' ? 'page' : undefined}
              className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                section === 'share'
                  ? 'bg-zinc-900 text-white dark:bg-white/12 dark:text-white'
                  : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100/80 dark:hover:bg-white/5 hover:text-zinc-900 dark:hover:text-white'
              }`}
            >
              <span className="inline-flex items-center gap-2.5 min-w-0">
                <Users
                  className={`w-4 h-4 shrink-0 ${
                    section === 'share' ? 'text-[#FF4081]' : 'text-zinc-400 dark:text-zinc-500'
                  }`}
                />
                <span className="truncate">People &amp; Share</span>
              </span>
            </button>
          </nav>
        </div>

        {/* Folder-style Spaces & Nested Sub-folders (Collections) */}
        <div className="space-y-1.5 pt-3 border-t border-zinc-200/70 dark:border-white/10">
          <div className="px-2.5 flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
              Folders
            </span>
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                title="Collapse all folders"
                aria-label="Collapse all folders"
                disabled={!anySpaceOrFolderOpen}
                onClick={handleCollapseAllFolders}
                className="w-6 h-6 rounded flex items-center justify-center text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 dark:hover:text-white dark:hover:bg-white/10 disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
              >
                <ChevronsDownUp className="w-3.5 h-3.5" />
              </button>
              {onJoinSpace && (
                <button
                  type="button"
                  title="Join shared folder via invite"
                  aria-label="Join shared folder"
                  onClick={onJoinSpace}
                  className="w-6 h-6 rounded flex items-center justify-center text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 dark:hover:text-white dark:hover:bg-white/10 cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                title="Create (Folder, Page, Space, or Link)"
                aria-label="Create folder, page, space, or link"
                onClick={onCreateSpace}
                className="w-6 h-6 rounded flex items-center justify-center text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 dark:hover:text-white dark:hover:bg-white/10 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="space-y-1">
            {memberships.map((m) => {
              const isCurrentSpace = m.spaceId === activeSpaceId;
              const open = isSpaceExpanded(m.spaceId);
              const effectiveSpaceVis =
                isCurrentSpace && activeSpace ? activeSpace.visibility : m.visibility;
              const effectiveSpaceName =
                isCurrentSpace && activeSpace ? activeSpace.name : m.spaceName;
              const rawSpaceCols = isCurrentSpace
                ? collections
                : collectionsBySpace?.[m.spaceId] || [];
              // Left Folders tree shows ONLY folders (never pages). Clicking any folder opens it on the right.
              const spaceCols = rawSpaceCols.filter((c) => c.kind !== 'page');

              const spaceColIds = new Set(spaceCols.map((c) => c.id));
              const childrenByParent = new Map<string, CollectionItem[]>();
              const rootCols: CollectionItem[] = [];
              for (const c of spaceCols) {
                if (c.parentId && spaceColIds.has(c.parentId) && c.parentId !== c.id) {
                  const arr = childrenByParent.get(c.parentId) || [];
                  arr.push(c);
                  childrenByParent.set(c.parentId, arr);
                } else {
                  rootCols.push(c);
                }
              }

              const renderFolderNode = (col: CollectionItem, depth: number) => {
                const subItems = childrenByParent.get(col.id) || [];
                const hasSubItems = subItems.length > 0;
                const folderOpen = isFolderExpanded(col.id);
                const isSelected =
                  isCurrentSpace &&
                  selectedCollectionId === col.id &&
                  section === 'workspace' &&
                  workspaceView === 'folder';
                const resolved = resolveCollectionVisibility(
                  effectiveSpaceVis,
                  rawSpaceCols,
                  col,
                  effectiveSpaceName,
                  isCurrentSpace ? activeSpace?.sharedWithUids : []
                );
                const visTitle = resolved.lockedByParent
                  ? `Private via ${resolved.lockedByLabel || 'parent'}`
                  : resolved.visibility === 'public'
                  ? 'Public'
                  : resolved.visibility === 'private'
                  ? 'Private'
                  : resolved.sharedWithUids.length > 0
                  ? `Shared (${resolved.sharedWithUids.length})`
                  : 'Shared';

                return (
                  <div key={col.id} className="space-y-0.5">
                    <div
                      style={{ paddingLeft: `${depth * 12}px` }}
                      className="group/colrow flex items-center gap-0.5"
                    >
                      {hasSubItems ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setExpandedFolders((prev) => ({ ...prev, [col.id]: !folderOpen }));
                          }}
                          aria-label={folderOpen ? `Collapse ${col.title}` : `Expand ${col.title}`}
                          className="w-4 h-6 flex items-center justify-center text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer shrink-0"
                        >
                          {folderOpen ? (
                            <ChevronDown className="w-3 h-3" />
                          ) : (
                            <ChevronRight className="w-3 h-3" />
                          )}
                        </button>
                      ) : (
                        <span className="w-4 shrink-0" />
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          if (!isCurrentSpace) {
                            onSelectSpace(m.spaceId);
                          }
                          setExpandedSpaces((prev) => ({ ...prev, [m.spaceId]: true }));
                          if (hasSubItems) {
                            setExpandedFolders((prev) => ({ ...prev, [col.id]: true }));
                          }
                          onSelectCollection(col.id);
                          onCloseMobile();
                        }}
                        title={`${col.title} (Folder · ${visTitle})`}
                        className={`flex-1 min-w-0 flex items-center justify-between gap-1.5 px-2 py-1 text-xs rounded-md transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-zinc-900 text-white dark:bg-white/12 dark:text-white font-medium'
                            : 'text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100/70 dark:hover:bg-white/5 hover:text-zinc-900 dark:hover:text-white'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1.5 min-w-0">
                          {hasSubItems && folderOpen ? (
                            <FolderOpen
                              className={`w-3 h-3 shrink-0 ${
                                isSelected ? 'text-[#FF4081]' : 'text-zinc-400'
                              }`}
                            />
                          ) : (
                            <Folder
                              className={`w-3 h-3 shrink-0 ${
                                isSelected ? 'text-[#FF4081]' : 'text-zinc-400'
                              }`}
                            />
                          )}
                          <span className="truncate">{col.title}</span>
                        </span>

                        {resolved.visibility === 'public' ? (
                          <Globe
                            aria-label="Public"
                            className={`w-2.5 h-2.5 shrink-0 ${
                              isSelected ? 'text-[#FF4081]' : 'text-[#FF2469]'
                            }`}
                          />
                        ) : resolved.visibility === 'private' ? (
                          <Lock
                            aria-label={visTitle}
                            className="w-2.5 h-2.5 text-zinc-400 shrink-0"
                          />
                        ) : (
                          <Users
                            aria-label={visTitle}
                            className="w-2.5 h-2.5 text-zinc-400 shrink-0"
                          />
                        )}
                      </button>

                      {canEdit && isCurrentSpace && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setExpandedFolders((prev) => ({ ...prev, [col.id]: true }));
                            onCreateCollection(col.id, 'folder');
                          }}
                          title={`New sub-folder inside ${col.title}`}
                          aria-label={`New sub-folder inside ${col.title}`}
                          className="w-5 h-6 rounded flex items-center justify-center text-zinc-400 opacity-0 group-hover/colrow:opacity-100 focus:opacity-100 hover:text-zinc-900 dark:hover:text-white cursor-pointer shrink-0 transition-opacity"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      )}
                    </div>

                    {hasSubItems && folderOpen && (
                      <div className="space-y-0.5">
                        {subItems.map((child) => renderFolderNode(child, depth + 1))}
                      </div>
                    )}
                  </div>
                );
              };

              return (
                <div key={m.spaceId} className="space-y-0.5">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => toggleSpaceExpanded(m.spaceId, open)}
                      aria-label={open ? `Collapse ${m.spaceName}` : `Expand ${m.spaceName}`}
                      className="w-5 h-6 flex items-center justify-center text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer shrink-0"
                    >
                      {open ? (
                        <ChevronDown className="w-3 h-3" />
                      ) : (
                        <ChevronRight className="w-3 h-3" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        onSelectSpace(m.spaceId);
                        setExpandedSpaces((prev) => ({ ...prev, [m.spaceId]: true }));
                        onExpandSpace?.(m.spaceId);
                        onCloseMobile();
                      }}
                      title={`${effectiveSpaceName} (${effectiveSpaceVis} space)`}
                      className={`flex-1 min-w-0 flex items-center justify-between gap-2 px-2 py-1.5 text-xs rounded-lg transition-colors cursor-pointer ${
                        isCurrentSpace &&
                        selectedCollectionId === 'all' &&
                        section === 'workspace' &&
                        workspaceView === 'folder'
                          ? 'bg-zinc-100 dark:bg-white/10 text-zinc-900 dark:text-white font-medium'
                          : isCurrentSpace
                          ? 'text-zinc-900 dark:text-white font-medium hover:bg-zinc-100/70 dark:hover:bg-white/5'
                          : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100/70 dark:hover:bg-white/5 hover:text-zinc-900 dark:hover:text-white'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2 min-w-0">
                        {open ? (
                          <FolderOpen className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400 shrink-0" />
                        ) : (
                          <Folder className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500 shrink-0" />
                        )}
                        <span className="truncate">{effectiveSpaceName}</span>
                      </span>
                      {effectiveSpaceVis === 'public' ? (
                        <Globe
                          aria-label="Public space"
                          className="w-3 h-3 text-[#FF2469] shrink-0"
                        />
                      ) : effectiveSpaceVis === 'shared' ? (
                        <Users
                          aria-label="Shared space"
                          className="w-3 h-3 text-zinc-400 shrink-0"
                        />
                      ) : (
                        <Lock
                          aria-label="Private space"
                          className="w-3 h-3 text-zinc-400 shrink-0"
                        />
                      )}
                    </button>
                  </div>

                  {/* Nested Sub-folders (Folders only) */}
                  {open && (
                    <div className="ml-5 pl-2 border-l border-zinc-200 dark:border-white/10 space-y-0.5 py-0.5">
                      {rootCols.map((col) => renderFolderNode(col, 0))}

                      {!isCurrentSpace && rootCols.length === 0 && (
                        <div className="px-2 py-1 text-[11px] text-zinc-400">No sub-folders</div>
                      )}

                      {canEdit && isCurrentSpace && (
                        <button
                          type="button"
                          onClick={() => onCreateCollection(undefined, 'folder')}
                          title="New folder"
                          aria-label="New folder"
                          className="w-full flex items-center gap-2 px-2 py-1 text-[11px] text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 transition-colors cursor-pointer"
                        >
                          <FolderPlus className="w-3 h-3 shrink-0" />
                          <span>New folder</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Footer Slot + Bottom Account Actions (Feedback & Sign out) */}
      {(footerSlot || onOpenFeedback || onSignOut) ? (
        <div className="p-3 border-t border-zinc-200 dark:border-white/10 shrink-0 space-y-2">
          {footerSlot}
          {(onOpenFeedback || onSignOut) && (
            <div className="space-y-0.5">
              {onOpenFeedback && (
                <button
                  type="button"
                  onClick={() => {
                    onOpenFeedback();
                    onCloseMobile();
                  }}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-2 text-xs font-medium rounded-lg text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100/80 dark:hover:bg-white/5 hover:text-zinc-900 dark:hover:text-white transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2.5 min-w-0">
                    <MessageSquarePlus className="w-4 h-4 shrink-0 text-zinc-400 dark:text-zinc-500" />
                    <span className="truncate">Feedback</span>
                  </span>
                  {feedbackBadgeCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-[#FF2469] text-white text-[10px] font-mono leading-none tabular-nums">
                      {feedbackBadgeCount > 99 ? '99+' : feedbackBadgeCount}
                    </span>
                  )}
                </button>
              )}
              {onSignOut && (
                <button
                  type="button"
                  onClick={() => {
                    onSignOut();
                    onCloseMobile();
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 text-xs font-medium rounded-lg text-zinc-600 dark:text-zinc-400 hover:bg-rose-50 hover:text-[#E11D58] dark:hover:bg-[#FF2469]/12 dark:hover:text-[#FF4081] transition-colors cursor-pointer"
                >
                  <LogOut className="w-4 h-4 shrink-0" />
                  <span className="truncate">{signOutLabel}</span>
                </button>
              )}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-[2px] lg:hidden"
          onClick={onCloseMobile}
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-50 w-68 bg-white dark:bg-[#080808] border-r border-zinc-200 dark:border-white/10 flex flex-col transition-transform duration-200 lg:hidden ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {navContent}
      </aside>

      <aside
        style={{ width: collapsed ? 64 : width }}
        className="hidden lg:flex relative shrink-0 sticky top-0 h-screen bg-white dark:bg-[#080808] border-r border-zinc-200 dark:border-white/10 flex-col overflow-hidden transition-[width] duration-200 ease-out"
      >
        {collapsed ? (
          <div className="w-16 h-full flex flex-col items-center py-3 gap-2 shrink-0">
            {/* Logo toggles into expand-panel icon on hover/focus */}
            <button
              type="button"
              onClick={onCollapse}
              title="Open panel"
              aria-label="Open panel"
              className="group/logo relative w-9 h-9 rounded-lg flex items-center justify-center transition-colors hover:bg-zinc-100 dark:hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF2469]/50 shrink-0 cursor-pointer"
            >
              <span className="w-8 h-8 rounded-lg flex items-center justify-center transition-opacity duration-150 group-hover/logo:opacity-0 group-focus-visible/logo:opacity-0">
                <WishLoopLogo size="sm" square alt="WishLoop" />
              </span>
              <PanelLeftOpen className="w-4 h-4 text-zinc-700 dark:text-zinc-200 absolute opacity-0 transition-opacity duration-150 group-hover/logo:opacity-100 group-focus-visible/logo:opacity-100" />
            </button>

            <button
              type="button"
              onClick={onOpenSearchPopup}
              title="Search (⌘K)"
              aria-label="Search"
              className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                section === 'search'
                  ? 'bg-zinc-900 text-white dark:bg-white/15 dark:text-white'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 dark:hover:text-white dark:hover:bg-white/10'
              }`}
            >
              <Search className="w-4 h-4" />
            </button>

            <div className="w-8 border-t border-zinc-200/80 dark:border-white/10 my-0.5" />

            <nav
              className="flex-1 w-full flex flex-col items-center gap-1 overflow-y-auto saasto-scrollbar px-2"
              aria-label="Workspace pages"
            >
              {WORKSPACE_PAGES.map((page) => {
                const Icon = page.icon;
                const isActive = section === 'workspace' && workspaceView === page.id;
                const badgeCount =
                  page.id === 'insights'
                    ? inboxBadgeCount
                    : page.id === 'unsorted'
                    ? unsortedNodesCount
                    : 0;
                return (
                  <button
                    key={page.id}
                    type="button"
                    onClick={() => onSelectWorkspaceView(page.id)}
                    title={page.label}
                    aria-label={page.label}
                    className={`relative w-10 h-10 rounded-lg flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
                      isActive
                        ? 'bg-zinc-900 text-white dark:bg-white/15 dark:text-white'
                        : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 dark:hover:text-white dark:hover:bg-white/10'
                    }`}
                  >
                    <Icon className={`w-4 h-4 ${isActive ? 'text-[#FF4081]' : ''}`} />
                    {badgeCount > 0 && (
                      <span
                        className={`absolute top-1.5 right-1.5 w-2 h-2 rounded-full ${
                          page.id === 'insights' ? 'bg-[#FF2469]' : 'bg-zinc-400'
                        }`}
                      />
                    )}
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => onSelectSection('share')}
                title="People & Share"
                aria-label="People & Share"
                aria-current={section === 'share' ? 'page' : undefined}
                className={`relative w-10 h-10 rounded-lg flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
                  section === 'share'
                    ? 'bg-zinc-900 text-white dark:bg-white/15 dark:text-white'
                    : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 dark:hover:text-white dark:hover:bg-white/10'
                }`}
              >
                <Users className={`w-4 h-4 ${section === 'share' ? 'text-[#FF4081]' : ''}`} />
              </button>

              <div className="w-8 border-t border-zinc-200/80 dark:border-white/10 my-1.5 shrink-0" />

              {activeSpace && (
                <button
                  type="button"
                  onClick={() => {
                    onSelectSpace(activeSpace.id);
                    onSelectWorkspaceView('folder');
                  }}
                  title={activeSpace.name}
                  aria-label={`Open ${activeSpace.name}`}
                  className="w-10 h-10 rounded-lg flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 dark:hover:text-white dark:hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
                >
                  <Folder className="w-4 h-4" />
                </button>
              )}

              <button
                type="button"
                onClick={onCreateSpace}
                title="Create (Folder, Page, Space, or Link)"
                aria-label="Create folder, page, space, or link"
                className="w-10 h-10 rounded-lg flex items-center justify-center text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 dark:hover:text-white dark:hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
            </nav>

            {(onOpenFeedback || onSignOut) && (
              <div className="w-full flex flex-col items-center gap-1 pt-2 border-t border-zinc-200/80 dark:border-white/10 shrink-0">
                {onOpenFeedback && (
                  <button
                    type="button"
                    onClick={onOpenFeedback}
                    title={feedbackBadgeCount > 0 ? `Feedback (${feedbackBadgeCount})` : 'Feedback'}
                    aria-label="Feedback"
                    className="relative w-10 h-10 rounded-lg flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 dark:hover:text-white dark:hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    <MessageSquarePlus className="w-4 h-4" />
                    {feedbackBadgeCount > 0 && (
                      <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#FF2469]" />
                    )}
                  </button>
                )}
                {onSignOut && (
                  <button
                    type="button"
                    onClick={onSignOut}
                    title={signOutLabel}
                    aria-label={signOutLabel}
                    className="w-10 h-10 rounded-lg flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-[#E11D58] hover:bg-rose-50 dark:hover:text-[#FF4081] dark:hover:bg-[#FF2469]/12 transition-colors cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                  </button>
                )}
              </div>
            )}
          </div>
        ) : (
          <div style={{ width }} className="h-full flex flex-col shrink-0">
            {navContent}
          </div>
        )}

        {!collapsed && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize sidebar"
            title="Drag to resize · Double-click to reset"
            onMouseDown={handleResizeStart}
            onDoubleClick={() => onResizeWidth(256)}
            className="absolute inset-y-0 right-0 w-1.5 cursor-col-resize hover:bg-[#FF2469]/40 active:bg-[#FF2469]/70 transition-colors"
          />
        )}
      </aside>
    </>
  );
}
