import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  ChevronRight,
  FilePlus,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  FolderTree,
  GitBranch,
  LayoutGrid,
  List,
  MessageSquare,
  Plus,
  Rows3,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { subscribeNodeThread } from '../services/wishloopService';
import type {
  BranchMessage,
  CollectionItem,
  CollectionKind,
  DecisionEvent,
  DecisionStatus,
  LoopNode,
  MemberRole,
  MessageType,
  NodeType,
  SiteMediaItem,
  Space,
  SpaceMember,
  SpaceVisibility,
} from '../types/wishloop';
import type { AdvancedFilterState } from '../utils/filterEngine';
import {
  collectDescendantTargets,
  resolveCollectionVisibility,
  resolveNodeVisibility,
  type VisibilityOptions,
} from '../utils/visibility';
import { formatPriceDisplay } from '../utils/urlSafety';
import { DiscussionPane } from './DiscussionPane';
import { SmartImage } from './SmartImage';
import { DecisionStatusLabel, NodeTypeLabel } from './StatusIndicator';
import type { ProfileTarget } from './UserProfilePanel';
import { VisibilityControl, type ShareablePerson } from './VisibilityControl';
import { NotionFilterButton } from './ui/AdvancedFilterBar';
import { IconButton } from './ui/WorkspacePrimitives';

type FolderViewFormat = 'grid' | 'list' | 'compact';

interface FolderPageViewProps {
  space: Space;
  collections: CollectionItem[];
  nodes: LoopNode[];
  allNodes?: LoopNode[];
  selectedCollectionId: string;
  currentUserId?: string;
  isDemo?: boolean;
  messagesByNode?: Record<string, BranchMessage[]>;
  decisionsByNode?: Record<string, DecisionEvent[]>;
  members: SpaceMember[];
  shareablePeople: ShareablePerson[];
  userRole: MemberRole;
  filterState: AdvancedFilterState;
  onChangeFilterState: (next: AdvancedFilterState) => void;
  onSelectFolder: (collectionId: string) => void;
  onOpenNode: (nodeId: string) => void;
  onOpenCreateCollection: (
    parentId?: string,
    kind?: CollectionKind,
    defaultVisibility?: SpaceVisibility
  ) => void;
  onAddLoopInFolder: (collectionId: string) => void;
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
  onChangeCollectionVisibility: (
    collectionId: string,
    visibility: SpaceVisibility,
    sharedWithUids: string[],
    options?: VisibilityOptions
  ) => Promise<void>;
  onChangeNodeVisibility: (
    nodeId: string,
    visibility: SpaceVisibility,
    sharedWithUids: string[],
    options?: VisibilityOptions
  ) => Promise<void>;
  onChangeSpaceVisibility?: (
    visibility: SpaceVisibility,
    sharedWithUids?: string[],
    options?: VisibilityOptions
  ) => Promise<void> | void;
  onOpenShareTree?: (spaceId: string, nodeId: string) => void;
  onUpdateNodeMedia?: (nodeId: string, mediaItems: SiteMediaItem[]) => Promise<void> | void;
  onOpenProfile?: (target: ProfileTarget) => void;
}

export function FolderPageView({
  space,
  collections,
  nodes,
  allNodes,
  selectedCollectionId,
  currentUserId = '',
  isDemo = false,
  messagesByNode,
  decisionsByNode,
  members,
  shareablePeople,
  userRole,
  filterState,
  onChangeFilterState,
  onSelectFolder,
  onOpenNode,
  onOpenCreateCollection,
  onAddLoopInFolder,
  onAddChildNode,
  onEditNodeDetails,
  onDecisionChange,
  onPostMessage,
  onResolveRequest,
  onChangeCollectionVisibility,
  onChangeNodeVisibility,
  onChangeSpaceVisibility,
  onOpenShareTree,
  onUpdateNodeMedia,
  onOpenProfile,
}: FolderPageViewProps) {
  const [format, setFormat] = useState<FolderViewFormat>('grid');
  const [includeSubfolders, setIncludeSubfolders] = useState(true);
  const [popupNodeId, setPopupNodeId] = useState<string | null>(null);
  const [liveMessages, setLiveMessages] = useState<BranchMessage[]>([]);
  const [liveDecisions, setLiveDecisions] = useState<DecisionEvent[]>([]);
  const canEdit = userRole === 'owner' || userRole === 'editor';
  const lookupNodes = allNodes || nodes;

  useEffect(() => {
    if (!popupNodeId || isDemo) {
      setLiveMessages([]);
      setLiveDecisions([]);
      return;
    }
    const unsub = subscribeNodeThread(space.id, popupNodeId, setLiveMessages, setLiveDecisions);
    return unsub;
  }, [space.id, popupNodeId, isDemo]);

  useEffect(() => {
    if (!popupNodeId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPopupNodeId(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [popupNodeId]);

  const popupNode = useMemo(
    () => (popupNodeId ? lookupNodes.find((n) => n.id === popupNodeId) || null : null),
    [popupNodeId, lookupNodes]
  );

  const popupAncestors = useMemo(() => {
    if (!popupNode) return [];
    const byId = new Map(lookupNodes.map((n) => [n.id, n]));
    const chain: LoopNode[] = [];
    let curId = popupNode.parentId;
    let guard = 0;
    while (curId && guard < 10) {
      const parent = byId.get(curId);
      if (!parent) break;
      chain.unshift(parent);
      curId = parent.parentId;
      guard++;
    }
    return chain;
  }, [popupNode, lookupNodes]);

  const popupChildren = useMemo(() => {
    if (!popupNode) return [];
    return lookupNodes.filter((n) => n.parentId === popupNode.id);
  }, [popupNode, lookupNodes]);

  const popupMessages = isDemo
    ? (popupNodeId && messagesByNode?.[popupNodeId]) || []
    : liveMessages;
  const popupDecisions = isDemo
    ? (popupNodeId && decisionsByNode?.[popupNodeId]) || []
    : liveDecisions;

  const colMap = useMemo(() => new Map(collections.map((c) => [c.id, c])), [collections]);
  const activeFolder =
    selectedCollectionId !== 'all' ? colMap.get(selectedCollectionId) || null : null;

  // Build ancestor breadcrumb chain
  const breadcrumbs = useMemo(() => {
    const chain: CollectionItem[] = [];
    let cur = activeFolder;
    let guard = 0;
    while (cur && guard < 8) {
      chain.unshift(cur);
      cur = cur.parentId ? colMap.get(cur.parentId) || null : null;
      guard++;
    }
    return chain;
  }, [activeFolder, colMap]);

  // Direct child folders & pages inside current folder (or root folders when 'all')
  const childEntries = useMemo(() => {
    if (!activeFolder) {
      return collections.filter((c) => !c.parentId || !colMap.has(c.parentId));
    }
    return collections.filter((c) => c.parentId === activeFolder.id);
  }, [collections, activeFolder, colMap]);

  // Count items recursively inside any folder
  const countItemsRecursive = useMemo(() => {
    const childrenLookup = new Map<string, string[]>();
    for (const c of collections) {
      const p = c.parentId || '';
      const arr = childrenLookup.get(p) || [];
      arr.push(c.id);
      childrenLookup.set(p, arr);
    }
    const cache = new Map<string, number>();
    const countFor = (cid: string): number => {
      if (cache.has(cid)) return cache.get(cid)!;
      let total = nodes.filter((n) => n.collectionId === cid).length;
      for (const subId of childrenLookup.get(cid) || []) {
        total += countFor(subId);
      }
      cache.set(cid, total);
      return total;
    };
    return countFor;
  }, [collections, nodes]);

  const activeDescendants = useMemo(() => {
    if (!activeFolder) return { collectionIds: [] as string[], nodeIds: [] as string[] };
    return collectDescendantTargets(activeFolder.id, collections, nodes);
  }, [activeFolder, collections, nodes]);

  const activeFolderResolved = useMemo(() => {
    if (!activeFolder) return null;
    return resolveCollectionVisibility(
      space.visibility,
      collections,
      activeFolder,
      space.name,
      space.sharedWithUids
    );
  }, [space.visibility, space.name, space.sharedWithUids, collections, activeFolder]);

  // Items inside active folder (plus sub-folders when includeSubfolders is active)
  const folderItems = useMemo(() => {
    if (!activeFolder) {
      if (includeSubfolders) return nodes;
      return nodes.filter((n) => !n.collectionId || !colMap.has(n.collectionId));
    }
    if (!includeSubfolders) {
      return nodes.filter((n) => n.collectionId === activeFolder.id);
    }
    const allowedIds = new Set<string>([activeFolder.id, ...activeDescendants.collectionIds]);
    return nodes.filter((n) => n.collectionId && allowedIds.has(n.collectionId));
  }, [nodes, activeFolder, includeSubfolders, activeDescendants.collectionIds, colMap]);

  const memberMap = useMemo(() => new Map(members.map((m) => [m.uid, m])), [members]);

  return (
    <div className="space-y-5">
      {/* Breadcrumb + Folder Header */}
      <div className="bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between gap-3 flex-nowrap">
          {/* Interactive Breadcrumbs (single row, scrollable when deep) */}
          <nav
            className="flex items-center gap-1.5 text-xs flex-1 min-w-0 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden whitespace-nowrap"
            aria-label="Folder path"
          >
            {activeFolder && (
              <button
                type="button"
                onClick={() => onSelectFolder(activeFolder.parentId || 'all')}
                title="Go up one folder"
                aria-label="Go up one folder"
                className="w-7 h-7 rounded-lg border border-zinc-200 dark:border-white/12 flex items-center justify-center text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/10 cursor-pointer mr-1 shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={() => onSelectFolder('all')}
              className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md transition-colors cursor-pointer shrink-0 ${
                !activeFolder
                  ? 'font-semibold text-zinc-900 dark:text-white bg-zinc-100 dark:bg-white/10'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
              }`}
            >
              <FolderOpen className="w-3.5 h-3.5 text-[#FF2469] shrink-0" />
              <span className="truncate max-w-[150px]">{space.name}</span>
            </button>

            {breadcrumbs.map((crumb, idx) => {
              const isLast = idx === breadcrumbs.length - 1;
              return (
                <div key={crumb.id} className="inline-flex items-center gap-1.5 shrink-0">
                  <ChevronRight className="w-3.5 h-3.5 text-zinc-300 dark:text-zinc-600 shrink-0" />
                  <button
                    type="button"
                    onClick={() => onSelectFolder(crumb.id)}
                    className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md truncate max-w-[160px] transition-colors cursor-pointer ${
                      isLast
                        ? 'font-semibold text-zinc-900 dark:text-white bg-zinc-100 dark:bg-white/10'
                        : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                    }`}
                  >
                    {crumb.kind === 'page' ? (
                      <FileText className="w-3.5 h-3.5 shrink-0 text-zinc-400" />
                    ) : (
                      <Folder className="w-3.5 h-3.5 shrink-0 text-zinc-400" />
                    )}
                    <span className="truncate">{crumb.title}</span>
                  </button>
                </div>
              );
            })}
          </nav>

          {/* Uniform Icon-Only Folder Controls (always stay on right) */}
          <div className="flex items-center gap-1.5 shrink-0">
            {activeFolder && activeFolderResolved ? (
              <VisibilityControl
                visibility={activeFolderResolved.visibility}
                sharedWithUids={activeFolderResolved.sharedWithUids}
                ownerUid={space.ownerId}
                lockedByParent={activeFolderResolved.lockedByParent}
                lockedByLabel={activeFolderResolved.lockedByLabel}
                constrainedByLabel={activeFolderResolved.constrainedByLabel}
                constrainedByVisibility={activeFolderResolved.constrainedByVisibility}
                ancestorCount={activeFolderResolved.ancestorCollectionIds.length + 1}
                inheritedFromParent={activeFolderResolved.inheritedFromParent}
                descendantSummary={{
                  subfolders: activeDescendants.collectionIds.length,
                  items: activeDescendants.nodeIds.length,
                }}
                people={shareablePeople}
                canEdit={canEdit}
                size="sm"
                align="right"
                label={activeFolder.title}
                onChange={(vis, uids, opts) =>
                  onChangeCollectionVisibility(activeFolder.id, vis, uids, opts)
                }
              />
            ) : (
              <VisibilityControl
                visibility={space.visibility}
                sharedWithUids={space.sharedWithUids || []}
                ownerUid={space.ownerId}
                descendantSummary={{
                  subfolders: collections.length,
                  items: nodes.length,
                }}
                people={shareablePeople}
                canEdit={userRole === 'owner' && Boolean(onChangeSpaceVisibility)}
                size="sm"
                align="right"
                label={space.name}
                onChange={(vis, uids, opts) => {
                  if (onChangeSpaceVisibility) {
                    return onChangeSpaceVisibility(vis, uids, opts);
                  }
                }}
              />
            )}

            <NotionFilterButton
              value={filterState}
              onChange={onChangeFilterState}
              members={members}
              collections={collections}
              align="right"
            />

            <button
              type="button"
              onClick={() => setIncludeSubfolders((prev) => !prev)}
              aria-pressed={includeSubfolders}
              aria-label={
                includeSubfolders
                  ? 'Include sub-folder items (on)'
                  : 'Include sub-folder items (off)'
              }
              title={
                includeSubfolders
                  ? 'Showing items from sub-folders too — click for this folder only'
                  : 'Showing direct items only — click to include sub-folder items'
              }
              className={`w-7 h-7 rounded-lg border flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                includeSubfolders
                  ? 'border-[#FF2469]/45 bg-rose-50/70 dark:bg-[#FF2469]/15 text-[#E11D58] dark:text-[#FF4081]'
                  : 'border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-[#0D0D10] text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
              }`}
            >
              <FolderTree className="w-3.5 h-3.5" />
            </button>

            {/* Format Switcher */}
            <div className="inline-flex items-center p-0.5 rounded-lg border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-[#0D0D10]">
              {(
                [
                  { id: 'grid' as const, icon: LayoutGrid, label: 'Grid view' },
                  { id: 'list' as const, icon: List, label: 'List view' },
                  { id: 'compact' as const, icon: Rows3, label: 'Compact rows' },
                ] as const
              ).map((fmt) => {
                const Icon = fmt.icon;
                const active = format === fmt.id;
                return (
                  <button
                    key={fmt.id}
                    type="button"
                    onClick={() => setFormat(fmt.id)}
                    title={fmt.label}
                    aria-label={fmt.label}
                    aria-pressed={active}
                    className={`w-7 h-6 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
                      active
                        ? 'bg-white dark:bg-white/15 text-zinc-900 dark:text-white shadow-xs'
                        : 'text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </button>
                );
              })}
            </div>

            {canEdit && (
              <>
                <IconButton
                  label={activeFolder ? 'New sub-folder' : 'New folder'}
                  size="sm"
                  onClick={() => onOpenCreateCollection(activeFolder?.id || '', 'folder')}
                >
                  <FolderPlus className="w-3.5 h-3.5" />
                </IconButton>
                <IconButton
                  label="New page"
                  size="sm"
                  onClick={() => onOpenCreateCollection(activeFolder?.id || '', 'page')}
                >
                  <FilePlus className="w-3.5 h-3.5" />
                </IconButton>
                <IconButton
                  label="Add Loop to folder"
                  title="Add link or Loop to this folder"
                  size="sm"
                  tone="primary"
                  onClick={() => onAddLoopInFolder(activeFolder?.id || '')}
                >
                  <Plus className="w-3.5 h-3.5" />
                </IconButton>
              </>
            )}
          </div>
        </div>

        {/* Folder Identity Title & Meta */}
        <div className="flex flex-wrap items-baseline justify-between gap-2 pt-2 border-t border-zinc-100 dark:border-white/8">
          <div className="min-w-0">
            <h1 className="text-lg font-semibold text-zinc-900 dark:text-white tracking-tight flex items-center gap-2">
              {activeFolder?.kind === 'page' ? (
                <FileText className="w-4 h-4 text-[#FF2469] shrink-0" />
              ) : (
                <FolderOpen className="w-4 h-4 text-[#FF2469] shrink-0" />
              )}
              <span className="truncate">{activeFolder ? activeFolder.title : space.name}</span>
              {activeFolder?.occasion && (
                <span className="text-xs font-normal text-zinc-400">· {activeFolder.occasion}</span>
              )}
            </h1>
            {(activeFolder?.description || (!activeFolder && space.description)) && (
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 max-w-2xl">
                {activeFolder ? activeFolder.description : space.description}
              </p>
            )}
          </div>

          <div className="flex items-center gap-3 font-mono text-[11px] text-zinc-400 tabular-nums shrink-0">
            <span>{childEntries.length} sub-folders/pages</span>
            <span>·</span>
            <span>{folderItems.length} loops</span>
          </div>
        </div>
      </div>

      {/* Sub-folders & Child Pages Section */}
      {childEntries.length > 0 && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
              {activeFolder ? 'Sub-folders & Pages' : 'Folders & Pages'} ({childEntries.length})
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {childEntries.map((child) => {
              const childCount = countItemsRecursive(child.id);
              const isPage = child.kind === 'page';
              const childResolved = resolveCollectionVisibility(
                space.visibility,
                collections,
                child,
                space.name,
                space.sharedWithUids
              );
              const childDesc = collectDescendantTargets(child.id, collections, nodes);
              return (
                <div
                  key={child.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelectFolder(child.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectFolder(child.id);
                    }
                  }}
                  className="group p-3.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#080808] hover:border-[#FF2469]/60 transition-colors cursor-pointer flex flex-col justify-between gap-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-8 h-8 rounded-lg bg-zinc-100 dark:bg-white/8 text-zinc-700 dark:text-zinc-200 group-hover:text-[#FF2469] flex items-center justify-center shrink-0 transition-colors">
                        {isPage ? (
                          <FileText className="w-4 h-4" />
                        ) : (
                          <Folder className="w-4 h-4" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-zinc-900 dark:text-white truncate group-hover:text-[#E11D58] dark:group-hover:text-[#FF4081]">
                          {child.title}
                        </div>
                        <div className="text-[11px] text-zinc-400 truncate">
                          {isPage ? 'Page' : 'Folder'}
                          {child.occasion ? ` · ${child.occasion}` : ''}
                        </div>
                      </div>
                    </div>

                    <VisibilityControl
                      visibility={childResolved.visibility}
                      sharedWithUids={childResolved.sharedWithUids}
                      ownerUid={space.ownerId}
                      lockedByParent={childResolved.lockedByParent}
                      lockedByLabel={childResolved.lockedByLabel}
                      constrainedByLabel={childResolved.constrainedByLabel}
                      constrainedByVisibility={childResolved.constrainedByVisibility}
                      ancestorCount={childResolved.ancestorCollectionIds.length + 1}
                      inheritedFromParent={childResolved.inheritedFromParent}
                      descendantSummary={{
                        subfolders: childDesc.collectionIds.length,
                        items: childDesc.nodeIds.length,
                      }}
                      people={shareablePeople}
                      canEdit={canEdit}
                      size="xs"
                      label={child.title}
                      onChange={(vis, uids, opts) =>
                        onChangeCollectionVisibility(child.id, vis, uids, opts)
                      }
                    />
                  </div>

                  {child.description && (
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400 line-clamp-2">
                      {child.description}
                    </p>
                  )}

                  <div className="flex items-center justify-between pt-2 border-t border-zinc-100 dark:border-white/8 text-[11px] font-mono text-zinc-400 tabular-nums">
                    <span>{childCount} items</span>
                    <ArrowUpRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 text-[#FF2469] transition-opacity" />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Loops & Items Inside Folder */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
            Loops &amp; Links ({folderItems.length})
          </h2>
        </div>

        {folderItems.length === 0 ? (
          <div className="bg-white dark:bg-[#080808] border border-dashed border-zinc-200 dark:border-white/12 rounded-xl p-10 text-center space-y-3">
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              No links or branches match this folder yet.
            </p>
            {canEdit && (
              <button
                type="button"
                onClick={() => onAddLoopInFolder(activeFolder?.id || '')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#FF2469] text-white hover:bg-[#E11D58] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Loop here
              </button>
            )}
          </div>
        ) : format === 'grid' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {folderItems.map((item) => {
              const priceStr = formatPriceDisplay(item.price, item.currency);
              const sharerMember = memberMap.get(item.sharerId);
              const itemResolved = resolveNodeVisibility(
                space.visibility,
                collections,
                item,
                space.name,
                space.sharedWithUids
              );
              const itemFolder =
                item.collectionId && item.collectionId !== activeFolder?.id
                  ? colMap.get(item.collectionId)
                  : undefined;
              return (
                <div
                  key={item.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setPopupNodeId(item.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setPopupNodeId(item.id);
                    }
                  }}
                  className="group rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#080808] hover:border-[#FF2469]/60 overflow-hidden transition-colors cursor-pointer flex flex-col"
                >
                  {item.imageUrl && (
                    <div className="h-32 w-full bg-zinc-100 dark:bg-[#0E0E12] overflow-hidden">
                      <SmartImage
                        src={item.imageUrl}
                        alt={item.title}
                        className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                      />
                    </div>
                  )}

                  <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <NodeTypeLabel nodeType={item.nodeType} iconOnly />
                          <span className="text-[11px] font-mono text-zinc-400 truncate">
                            {item.source || 'Direct note'}
                            {itemFolder ? ` · ${itemFolder.title}` : ''}
                          </span>
                        </div>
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
                          people={shareablePeople}
                          canEdit={canEdit}
                          size="xs"
                          label={item.title}
                          onChange={(vis, uids, opts) =>
                            onChangeNodeVisibility(item.id, vis, uids, opts)
                          }
                        />
                      </div>

                      <div className="text-sm font-semibold text-zinc-900 dark:text-white line-clamp-2 group-hover:text-[#E11D58] dark:group-hover:text-[#FF4081]">
                        {item.title}
                      </div>

                      {item.notes && (
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 line-clamp-2">
                          {item.notes}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-zinc-100 dark:border-white/8 text-[11px]">
                      <div className="flex items-center gap-2">
                        <DecisionStatusLabel status={item.decisionStatus} />
                        {priceStr && (
                          <span className="font-mono font-semibold text-zinc-900 dark:text-white tabular-nums">
                            {priceStr}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 text-zinc-400">
                        {item.messageCount > 0 && (
                          <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                            <MessageSquare className="w-3 h-3" />
                            {item.messageCount}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenProfile?.({
                              uid: item.sharerId,
                              displayName: sharerMember?.displayName || item.sharerName,
                              photoUrl: sharerMember?.photoUrl,
                            });
                          }}
                          title={`Added by ${item.sharerName}`}
                          className="w-5 h-5 rounded-full bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-[10px] font-semibold flex items-center justify-center hover:scale-110 transition-transform cursor-pointer"
                        >
                          {(item.sharerName || '?').charAt(0).toUpperCase()}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenNode(item.id);
                          }}
                          title="Open full Conversation page"
                          aria-label={`Open ${item.title} in Conversation`}
                          className="w-6 h-6 rounded-md flex items-center justify-center text-zinc-400 hover:text-[#FF2469] hover:bg-rose-50/70 dark:hover:bg-[#FF2469]/15 transition-colors cursor-pointer"
                        >
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl divide-y divide-zinc-100 dark:divide-white/8">
            {folderItems.map((item) => {
              const priceStr = formatPriceDisplay(item.price, item.currency);
              const itemResolved = resolveNodeVisibility(
                space.visibility,
                collections,
                item,
                space.name,
                space.sharedWithUids
              );
              const itemFolder =
                item.collectionId && item.collectionId !== activeFolder?.id
                  ? colMap.get(item.collectionId)
                  : undefined;
              return (
                <div
                  key={item.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setPopupNodeId(item.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setPopupNodeId(item.id);
                    }
                  }}
                  className={`group px-4 ${
                    format === 'compact' ? 'py-2' : 'py-3'
                  } flex items-center justify-between gap-3 hover:bg-zinc-50 dark:hover:bg-white/[0.03] transition-colors cursor-pointer`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <NodeTypeLabel nodeType={item.nodeType} iconOnly />
                    {item.depth > 0 && (
                      <GitBranch className="w-3 h-3 text-zinc-400 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-zinc-900 dark:text-white truncate group-hover:text-[#E11D58] dark:group-hover:text-[#FF4081]">
                        {item.title}
                      </div>
                      {(format === 'list' && (item.notes || itemFolder)) && (
                        <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate max-w-xl">
                          {itemFolder ? `[${itemFolder.title}] ` : ''}
                          {item.notes}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    {format === 'compact' && itemFolder && (
                      <span className="hidden sm:inline font-mono text-[10px] text-zinc-400 truncate max-w-[120px]">
                        {itemFolder.title}
                      </span>
                    )}
                    {priceStr && (
                      <span className="font-mono text-xs text-zinc-700 dark:text-zinc-200 tabular-nums">
                        {priceStr}
                      </span>
                    )}
                    <DecisionStatusLabel status={item.decisionStatus} />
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
                      people={shareablePeople}
                      canEdit={canEdit}
                      size="xs"
                      label={item.title}
                      onChange={(vis, uids, opts) =>
                        onChangeNodeVisibility(item.id, vis, uids, opts)
                      }
                    />
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenNode(item.id);
                      }}
                      title="Open full Conversation page"
                      aria-label={`Open ${item.title} in Conversation`}
                      className="w-6 h-6 rounded-md flex items-center justify-center text-zinc-400 hover:text-[#FF2469] hover:bg-rose-50/70 dark:hover:bg-[#FF2469]/15 transition-colors cursor-pointer"
                    >
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Same-page Conversation Popup Modal */}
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
              aria-label={`Conversation · ${popupNode.title}`}
              initial={{ opacity: 0, scale: 0.97, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 8 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-4xl h-[86vh] flex flex-col bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/15 rounded-2xl shadow-2xl overflow-hidden"
            >
              <div className="px-4 sm:px-5 py-2.5 border-b border-zinc-200 dark:border-white/10 bg-zinc-50/80 dark:bg-[#050507] flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <MessageSquare className="w-3.5 h-3.5 text-[#FF2469] shrink-0" />
                  <span className="text-xs font-semibold text-zinc-900 dark:text-white truncate">
                    {popupNode.title}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      const targetId = popupNode.id;
                      setPopupNodeId(null);
                      onOpenNode(targetId);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 h-8 rounded-lg border border-zinc-200 dark:border-white/12 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10 cursor-pointer"
                  >
                    <span>Open Conversation</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPopupNodeId(null)}
                    aria-label="Close conversation popup"
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-500 hover:text-zinc-900 hover:bg-zinc-200/70 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/10 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="flex-1 min-h-0 p-3 sm:p-4 bg-zinc-50/40 dark:bg-[#050507]">
                <DiscussionPane
                  node={popupNode}
                  ancestors={popupAncestors}
                  childrenNodes={popupChildren}
                  messages={popupMessages}
                  decisions={popupDecisions}
                  members={members}
                  shareablePeople={shareablePeople}
                  space={space}
                  collections={collections}
                  currentUserId={currentUserId}
                  userRole={userRole}
                  onSelectNode={(nextId) => setPopupNodeId(nextId)}
                  onAddChild={(nodeType, parent) => onAddChildNode?.(nodeType, parent)}
                  onEditNode={(n) => onEditNodeDetails?.(n)}
                  onDecisionChange={async (target, toStatus, reason) => {
                    await onDecisionChange?.(target, toStatus, reason);
                  }}
                  onPostMessage={async (target, payload) => {
                    await onPostMessage?.(target, payload);
                  }}
                  onResolveRequest={async (target, msgId) => {
                    await onResolveRequest?.(target, msgId);
                  }}
                  onChangeNodeVisibility={(nid, vis, uids, opts) =>
                    onChangeNodeVisibility(nid, vis, uids, opts)
                  }
                  onUpdateNodeMedia={onUpdateNodeMedia}
                  onOpenProfile={onOpenProfile}
                  onOpenShareTree={onOpenShareTree}
                />
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
