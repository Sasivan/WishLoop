import { useCallback, useRef, useState, type ReactNode } from 'react';
import {
  BarChart3,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Folder,
  FolderOpen,
  FolderPlus,
  Globe,
  LayoutGrid,
  ListTree,
  Lock,
  MessageSquare,
  Plus,
  Search,
  Share2,
  Table2,
  UserPlus,
  X,
} from 'lucide-react';
import type {
  AppSection,
  CollectionItem,
  Space,
  UserMembership,
  WorkspaceView,
} from '../../types/wishloop';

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
  selectedCollectionId: string;
  totalNodesCount: number;
  canEdit: boolean;
  onSelectSpace: (spaceId: string) => void;
  onSelectCollection: (collectionId: string) => void;
  onCreateSpace: () => void;
  onJoinSpace?: () => void;
  onCreateCollection: () => void;
  footerSlot: ReactNode;
}

const WORKSPACE_PAGES: {
  id: WorkspaceView;
  label: string;
  icon: typeof MessageSquare;
}[] = [
  { id: 'conversation', label: 'Conversation', icon: MessageSquare },
  { id: 'tree', label: 'Tree', icon: ListTree },
  { id: 'cards', label: 'Cards', icon: LayoutGrid },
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
  selectedCollectionId,
  totalNodesCount,
  canEdit,
  onSelectSpace,
  onSelectCollection,
  onCreateSpace,
  onJoinSpace,
  onCreateCollection,
  footerSlot,
}: WorkspaceSidebarProps) {
  const resizingRef = useRef(false);
  const [expandedSpaces, setExpandedSpaces] = useState<Record<string, boolean>>({});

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

  const navContent = (
    <div className="group/sidebar h-full flex flex-col">
      {/* Brand Header + Hover Collapse (<) */}
      <div className="px-4 h-14 border-b border-zinc-200 dark:border-white/10 flex items-center justify-between gap-2 shrink-0">
        <button
          type="button"
          onClick={onCollapse}
          aria-label="Hide left panel"
          title="Hide sidebar (<)"
          className="group/brand hidden lg:flex items-center gap-2.5 min-w-0 text-left cursor-pointer focus:outline-none"
        >
          <span className="w-7 h-7 rounded-lg bg-gradient-to-br from-[#FF2469] to-[#B8184D] flex items-center justify-center text-white text-xs font-bold shadow-xs shrink-0 relative overflow-hidden">
            <span className="transition-all duration-150 group-hover/brand:opacity-0 group-hover/brand:-translate-x-2">
              W
            </span>
            <ChevronLeft className="w-4 h-4 absolute opacity-0 translate-x-2 transition-all duration-150 group-hover/brand:opacity-100 group-hover/brand:translate-x-0" />
          </span>
          <span className="text-base font-bold tracking-tight font-display dark:text-white truncate">
            WishLoop
          </span>
        </button>

        {/* Mobile Brand Label */}
        <div className="flex lg:hidden items-center gap-2.5 min-w-0">
          <span className="w-7 h-7 rounded-lg bg-gradient-to-br from-[#FF2469] to-[#B8184D] flex items-center justify-center text-white text-xs font-bold shadow-xs shrink-0">
            W
          </span>
          <span className="text-base font-bold tracking-tight font-display dark:text-white truncate">
            WishLoop
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onCollapse}
            aria-label="Hide sidebar"
            title="Hide sidebar (<)"
            className="hidden lg:flex w-7 h-7 rounded-lg items-center justify-center text-zinc-400 opacity-0 group-hover/sidebar:opacity-100 focus:opacity-100 hover:text-zinc-900 hover:bg-zinc-100 dark:hover:text-white dark:hover:bg-white/10 transition-all cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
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
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => {
                onSelectSection('share');
                onCloseMobile();
              }}
              className={`w-full flex items-center gap-2.5 px-2.5 py-2 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                section === 'share'
                  ? 'bg-zinc-900 text-white dark:bg-white/12 dark:text-white'
                  : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100/80 dark:hover:bg-white/5 hover:text-zinc-900 dark:hover:text-white'
              }`}
            >
              <Share2
                className={`w-4 h-4 shrink-0 ${
                  section === 'share' ? 'text-[#FF4081]' : 'text-zinc-400 dark:text-zinc-500'
                }`}
              />
              <span>Share</span>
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
                title="New Space folder"
                aria-label="New Space folder"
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
              const open = isCurrentSpace && isSpaceExpanded(m.spaceId);

              return (
                <div key={m.spaceId} className="space-y-0.5">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        if (isCurrentSpace) {
                          setExpandedSpaces((prev) => ({
                            ...prev,
                            [m.spaceId]: !open,
                          }));
                        } else {
                          onSelectSpace(m.spaceId);
                          setExpandedSpaces((prev) => ({
                            ...prev,
                            [m.spaceId]: true,
                          }));
                          onCloseMobile();
                        }
                      }}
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
                        onCloseMobile();
                      }}
                      title={`${m.spaceName} (${m.visibility} space)`}
                      className={`flex-1 min-w-0 flex items-center justify-between gap-2 px-2 py-1.5 text-xs rounded-lg transition-colors cursor-pointer ${
                        isCurrentSpace && selectedCollectionId === 'all' && section === 'workspace'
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
                        <span className="truncate">{m.spaceName}</span>
                      </span>
                      {m.visibility === 'shared' ? (
                        <Globe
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

                  {/* Nested Sub-folders inside Active Space */}
                  {isCurrentSpace && open && activeSpace && (
                    <div className="ml-5 pl-2.5 border-l border-zinc-200 dark:border-white/10 space-y-0.5 py-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          onSelectCollection('all');
                          onCloseMobile();
                        }}
                        className={`w-full flex items-center justify-between px-2 py-1 text-xs rounded-md transition-colors cursor-pointer ${
                          selectedCollectionId === 'all' && section === 'workspace'
                            ? 'bg-zinc-100 dark:bg-white/10 font-medium text-zinc-900 dark:text-white'
                            : 'text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100/70 dark:hover:bg-white/5 hover:text-zinc-900 dark:hover:text-white'
                        }`}
                      >
                        <span>All items</span>
                        <span className="font-mono text-[11px] text-zinc-400 tabular-nums">
                          {totalNodesCount}
                        </span>
                      </button>

                      {collections.map((col) => (
                        <button
                          key={col.id}
                          type="button"
                          onClick={() => {
                            onSelectCollection(col.id);
                            onCloseMobile();
                          }}
                          title={col.occasion ? `${col.title} · ${col.occasion}` : col.title}
                          className={`w-full flex items-center gap-2 px-2 py-1 text-xs rounded-md transition-colors cursor-pointer ${
                            selectedCollectionId === col.id && section === 'workspace'
                              ? 'bg-zinc-100 dark:bg-white/10 font-medium text-zinc-900 dark:text-white'
                              : 'text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100/70 dark:hover:bg-white/5 hover:text-zinc-900 dark:hover:text-white'
                          }`}
                        >
                          <Folder className="w-3 h-3 text-zinc-400 shrink-0" />
                          <span className="truncate">{col.title}</span>
                        </button>
                      ))}

                      {canEdit && (
                        <button
                          type="button"
                          onClick={onCreateCollection}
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

      {/* Footer Slot */}
      <div className="p-3 border-t border-zinc-200 dark:border-white/10 shrink-0">{footerSlot}</div>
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
        style={{ width: collapsed ? 0 : width }}
        aria-hidden={collapsed}
        className={`hidden lg:flex relative shrink-0 sticky top-0 h-screen bg-white dark:bg-[#080808] flex-col overflow-hidden transition-[width,border-color] duration-200 ease-out ${
          collapsed
            ? 'border-r-0 pointer-events-none'
            : 'border-r border-zinc-200 dark:border-white/10'
        }`}
      >
        <div style={{ width }} className="h-full flex flex-col shrink-0">
          {navContent}
        </div>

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
