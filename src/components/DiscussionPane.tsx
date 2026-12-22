import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent, type KeyboardEvent } from 'react';
import {
  CheckCircle2,
  ChevronRight,
  Clock,
  Download,
  ExternalLink,
  FileText,
  GitBranch,
  HelpCircle,
  History,
  IndianRupee,
  Layers,
  Loader2,
  Lock,
  MessageSquare,
  Music2,
  Paperclip,
  Pencil,
  Reply,
  Send,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { uploadMediaFile } from '../services/wishloopService';
import { toUserFacingError } from '../utils/safeErrors.ts';
import type {
  BranchMessage,
  CollectionItem,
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
import { formatPriceDisplay, formatTimestamp, isSafeMediaUrl, sanitizeExternalHref, slugId } from '../utils/urlSafety';
import { resolveNodeVisibility, type VisibilityOptions } from '../utils/visibility';
import { SmartImage } from './SmartImage';
import { DecisionStatusLabel, NodeTypeLabel } from './StatusIndicator';
import type { ProfileTarget } from './UserProfilePanel';
import { VisibilityControl, type ShareablePerson } from './VisibilityControl';
import { CustomSelect, type SelectOption } from './ui/CustomSelect';

interface DiscussionPaneProps {
  node: LoopNode;
  ancestors: LoopNode[];
  childrenNodes: LoopNode[];
  messages: BranchMessage[];
  decisions: DecisionEvent[];
  members: SpaceMember[];
  shareablePeople?: ShareablePerson[];
  space?: Space | null;
  collections?: CollectionItem[];
  currentUserId: string;
  userRole: MemberRole;
  onSelectNode: (nodeId: string) => void;
  onAddChild: (nodeType: NodeType, parent: LoopNode) => void;
  onEditNode: (node: LoopNode) => void;
  onDecisionChange: (node: LoopNode, toStatus: DecisionStatus, reason: string) => Promise<void>;
  onPostMessage: (
    node: LoopNode,
    payload: {
      body: string;
      messageType: MessageType;
      replyTo?: BranchMessage | null;
      requestedFromId?: string;
      requestedFromName?: string;
    }
  ) => Promise<void>;
  onResolveRequest: (node: LoopNode, messageId: string) => Promise<void>;
  onChangeNodeVisibility?: (
    nodeId: string,
    visibility: SpaceVisibility,
    sharedWithUids: string[],
    options?: VisibilityOptions
  ) => Promise<void> | void;
  onUpdateNodeMedia?: (nodeId: string, mediaItems: SiteMediaItem[]) => Promise<void> | void;
  onOpenProfile?: (target: ProfileTarget) => void;
  onOpenShareTree?: (spaceId: string, nodeId: string) => void;
}

type LowerTab = 'discussion' | 'media' | 'branches' | 'decisions';

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const DECISION_OPTIONS: SelectOption<DecisionStatus>[] = [
  { value: 'exploring', label: 'Exploring', dotClass: 'bg-sky-500' },
  { value: 'shortlisted', label: 'Shortlisted', dotClass: 'bg-amber-500' },
  { value: 'selected', label: 'Selected', dotClass: 'bg-emerald-500' },
  { value: 'postponed', label: 'Postponed', dotClass: 'bg-zinc-500' },
  { value: 'rejected', label: 'Rejected', dotClass: 'bg-rose-500' },
  { value: 'finalized', label: 'Finalized', dotClass: 'bg-[#FF2469]' },
];

export function DiscussionPane({
  node,
  ancestors,
  childrenNodes,
  messages,
  decisions,
  members,
  shareablePeople,
  space,
  collections = [],
  currentUserId,
  userRole,
  onSelectNode,
  onAddChild,
  onEditNode,
  onDecisionChange,
  onPostMessage,
  onResolveRequest,
  onChangeNodeVisibility,
  onUpdateNodeMedia,
  onOpenProfile,
  onOpenShareTree,
}: DiscussionPaneProps) {
  const [body, setBody] = useState('');
  const [messageType, setMessageType] = useState<'comment' | 'request'>('comment');
  const [requestedFromId, setRequestedFromId] = useState('all');
  const [replyTo, setReplyTo] = useState<BranchMessage | null>(null);
  const [posting, setPosting] = useState(false);

  const [pendingDecision, setPendingDecision] = useState<DecisionStatus | null>(null);
  const [decisionReason, setDecisionReason] = useState('');
  const [savingDecision, setSavingDecision] = useState(false);
  const [lowerTab, setLowerTab] = useState<LowerTab>('discussion');
  const [uploadingSiteMedia, setUploadingSiteMedia] = useState(false);
  const [mediaError, setMediaError] = useState('');
  const [actionError, setActionError] = useState('');

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const mediaInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setPendingDecision(null);
    setDecisionReason('');
    setReplyTo(null);
    setLowerTab('discussion');
    setMediaError('');
    setActionError('');
  }, [node.id]);

  const mediaItems = useMemo(
    () => (Array.isArray(node.mediaItems) ? node.mediaItems.filter((m) => isSafeMediaUrl(m.url)) : []),
    [node.mediaItems]
  );

  const handleUploadSiteMedia = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !onUpdateNodeMedia) return;
    if (mediaItems.length >= 20) {
      setMediaError('Maximum 20 media attachments per site.');
      return;
    }
    setMediaError('');
    setUploadingSiteMedia(true);
    try {
      const uploaded = await uploadMediaFile(file);
      const nextItem: SiteMediaItem = {
        id: slugId('med'),
        name: file.name.slice(0, 160) || 'Attachment',
        url: uploaded.url,
        mimeType: uploaded.mimeType,
        kind: uploaded.mediaKind,
        size: uploaded.size,
      };
      await onUpdateNodeMedia(node.id, [...mediaItems, nextItem]);
    } catch (err) {
      setMediaError(toUserFacingError(err, 'Could not upload file.'));
    } finally {
      setUploadingSiteMedia(false);
      if (mediaInputRef.current) mediaInputRef.current.value = '';
    }
  };

  const handleRemoveSiteMedia = async (itemId: string) => {
    if (!onUpdateNodeMedia) return;
    setMediaError('');
    try {
      await onUpdateNodeMedia(
        node.id,
        mediaItems.filter((m) => m.id !== itemId)
      );
    } catch (err) {
      setMediaError(toUserFacingError(err, 'Could not remove attachment.'));
    }
  };

  // Auto-size textarea smoothly
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  }, [body]);

  const canEdit = userRole === 'owner' || userRole === 'editor';
  const isLocked = node.decisionStatus === 'finalized' && userRole !== 'owner';
  const safeHref = sanitizeExternalHref(node.url);
  const formattedPrice = formatPriceDisplay(node.price, node.currency);
  const specEntries = Object.entries(node.specs || {});

  const resolvedNodeVis = useMemo(
    () =>
      resolveNodeVisibility(
        space?.visibility || 'shared',
        collections,
        node,
        space?.name || 'Space',
        space?.sharedWithUids
      ),
    [space?.visibility, space?.name, space?.sharedWithUids, collections, node]
  );

  const effectiveVisibility: SpaceVisibility = resolvedNodeVis.visibility;
  const effectiveSharedUids = resolvedNodeVis.sharedWithUids;

  const resolvedShareablePeople = useMemo<ShareablePerson[]>(() => {
    if (shareablePeople && shareablePeople.length > 0) return shareablePeople;
    return members
      .filter((m) => m.uid !== currentUserId)
      .map((m) => ({
        uid: m.uid,
        displayName: m.displayName,
        username: m.username,
        photoUrl: m.photoUrl,
        role: m.role,
      }));
  }, [shareablePeople, members, currentUserId]);

  const openMemberProfile = (uid: string, name: string) => {
    if (!onOpenProfile || !uid) return;
    const mem = members.find((m) => m.uid === uid);
    onOpenProfile({ uid, displayName: name || mem?.displayName || 'Member', photoUrl: mem?.photoUrl });
  };

  const handleCopyNodeLink = async () => {
    const shareUrl = `${window.location.origin}/?space=${encodeURIComponent(node.spaceId)}&node=${encodeURIComponent(node.id)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      // Ignore clipboard failure
    }
  };

  const insertSnippet = (prefix: string) => {
    setBody((prev) => {
      if (!prev.trim()) return prefix;
      if (prev.startsWith(prefix)) return prev;
      return `${prefix}${prev}`;
    });
    setLowerTab('discussion');
    setTimeout(() => textareaRef.current?.focus(), 0);
  };

  const submitMessage = async () => {
    if (!body.trim() || !canEdit || isLocked || posting) return;
    setPosting(true);
    setActionError('');
    try {
      const targetMember = members.find((m) => m.uid === requestedFromId);
      await onPostMessage(node, {
        body: body.trim(),
        messageType,
        replyTo,
        requestedFromId: messageType === 'request' ? requestedFromId : '',
        requestedFromName:
          messageType === 'request' ? targetMember?.displayName || 'Everyone' : '',
      });
      setBody('');
      setReplyTo(null);
      setMessageType('comment');
    } catch (err) {
      setActionError(toUserFacingError(err, 'Could not send message. Please try again.'));
    } finally {
      setPosting(false);
    }
  };

  const handleSend = (e: FormEvent) => {
    e.preventDefault();
    void submitMessage();
  };

  const handleComposerKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void submitMessage();
    }
  };

  const confirmDecision = async () => {
    if (!pendingDecision) return;
    setSavingDecision(true);
    setActionError('');
    try {
      await onDecisionChange(node, pendingDecision, decisionReason.trim());
      setPendingDecision(null);
      setDecisionReason('');
    } catch (err) {
      setActionError(toUserFacingError(err, 'Could not update decision status. Please try again.'));
    } finally {
      setSavingDecision(false);
    }
  };

  return (
    <div className="flex flex-col h-full bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl overflow-hidden">
      {/* Top Breadcrumb (no-wrap horizontal scroll) + Folder-style VisibilityControl + Collaborators + Edit */}
      <div className="px-4 sm:px-5 py-2.5 border-b border-zinc-200 dark:border-white/10 bg-zinc-50/70 dark:bg-[#050505] flex items-center justify-between gap-2.5 flex-nowrap shrink-0">
        <nav
          aria-label="Branch path"
          className="flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400 flex-1 min-w-0 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden whitespace-nowrap"
        >
          {ancestors.map((anc) => (
            <div key={anc.id} className="inline-flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => onSelectNode(anc.id)}
                className="hover:text-zinc-900 dark:hover:text-white hover:underline truncate max-w-[130px] cursor-pointer"
              >
                {anc.title}
              </button>
              <ChevronRight className="w-3.5 h-3.5 shrink-0 text-zinc-400" />
            </div>
          ))}
          <span className="font-medium text-zinc-900 dark:text-white truncate max-w-[200px] shrink-0">
            {node.title}
          </span>
        </nav>

        <div className="flex items-center gap-1.5 shrink-0">
          <VisibilityControl
            visibility={effectiveVisibility}
            sharedWithUids={effectiveSharedUids}
            ownerUid={space?.ownerId}
            people={resolvedShareablePeople}
            canEdit={Boolean(onChangeNodeVisibility) && canEdit && !isLocked}
            lockedByParent={resolvedNodeVis.lockedByParent}
            lockedByLabel={resolvedNodeVis.lockedByLabel}
            constrainedByLabel={resolvedNodeVis.constrainedByLabel}
            constrainedByVisibility={resolvedNodeVis.constrainedByVisibility}
            ancestorCount={resolvedNodeVis.ancestorCollectionIds.length + 1}
            inheritedFromParent={resolvedNodeVis.inheritedFromParent}
            size="sm"
            align="right"
            label={node.title}
            targetKind="site"
            targetUrl={node.url}
            onCopyLink={() => void handleCopyNodeLink()}
            onOpenShareTree={
              onOpenShareTree ? () => onOpenShareTree(node.spaceId, node.id) : undefined
            }
            onChange={(vis, uids, opts) => {
              if (onChangeNodeVisibility) {
                return onChangeNodeVisibility(node.id, vis, uids, opts);
              }
            }}
          />

          {canEdit && !isLocked && (
            <button
              type="button"
              onClick={() => onEditNode(node)}
              aria-label="Edit card details"
              title="Edit details"
              className="w-7 h-7 rounded-md border border-zinc-200 dark:border-white/15 flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Smart Card + 3-Tab Lower Section */}
      <div className="flex-1 min-h-0 overflow-y-auto saasto-scrollbar">
        {/* Selected Node Smart Card Summary */}
        <div className="p-4 sm:p-5 space-y-3.5">
          <div className="flex flex-col sm:flex-row gap-4">
            {(node.imageUrl || node.nodeType === 'loop') && (
              <div className="w-full sm:w-40 h-28 shrink-0 rounded-lg overflow-hidden border border-zinc-200 dark:border-white/10">
                <SmartImage
                  src={node.imageUrl}
                  alt={node.title}
                  source={node.source}
                  nodeType={node.nodeType}
                  className="w-full h-full"
                />
              </div>
            )}

            <div className="flex-1 min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <NodeTypeLabel nodeType={node.nodeType} />
                <span className="text-zinc-300 dark:text-zinc-700">·</span>
                <DecisionStatusLabel status={node.decisionStatus} />
                {formattedPrice && (
                  <>
                    <span className="text-zinc-300 dark:text-zinc-700">·</span>
                    <span className="font-mono font-semibold text-zinc-900 dark:text-white tabular-nums">
                      {formattedPrice}
                    </span>
                  </>
                )}
              </div>

              <h2 className="text-base sm:text-lg font-semibold text-zinc-900 dark:text-white leading-snug">
                {node.title}
              </h2>

              <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                <span>{node.source || 'Direct'}</span>
                <span aria-hidden="true">·</span>
                {onOpenProfile ? (
                  <button
                    type="button"
                    onClick={() => openMemberProfile(node.sharerId, node.sharerName)}
                    className="hover:text-[#E11D58] dark:hover:text-[#FF4081] hover:underline font-medium cursor-pointer"
                  >
                    {node.sharerName}
                  </button>
                ) : (
                  <span>{node.sharerName}</span>
                )}
                {node.reminderAt && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 font-mono">
                      <Clock className="w-3 h-3" />
                      {node.reminderAt}
                    </span>
                  </>
                )}
                {safeHref && (
                  <>
                    <span aria-hidden="true">·</span>
                    <a
                      href={safeHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[#E11D58] dark:text-[#FF4081] hover:underline font-medium"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>Link</span>
                    </a>
                  </>
                )}
              </div>

              {node.notes && (
                <p className="text-xs sm:text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed pt-0.5">
                  {node.notes}
                </p>
              )}

              {node.decisionReason && (
                <p className="text-xs text-zinc-500 dark:text-zinc-400 pt-0.5">
                  Decision note (
                  {onOpenProfile && node.decidedBy ? (
                    <button
                      type="button"
                      onClick={() => openMemberProfile(node.decidedBy, node.decidedByName)}
                      className="hover:text-[#E11D58] dark:hover:text-[#FF4081] hover:underline cursor-pointer"
                    >
                      {node.decidedByName}
                    </button>
                  ) : (
                    node.decidedByName
                  )}
                  ): {node.decisionReason}
                </p>
              )}
            </div>
          </div>

          {/* Key Specs Strip */}
          {specEntries.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-zinc-100 dark:border-white/10">
              {specEntries.map(([k, v]) => (
                <div key={k} className="min-w-0">
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">{k}</div>
                  <div className="text-xs font-medium text-zinc-900 dark:text-white truncate">{v}</div>
                </div>
              ))}
            </div>
          )}

          {/* Compact Icon-Only Branch Triggers + Decision Selector Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t border-zinc-100 dark:border-white/10">
            {canEdit && (
              <div className="flex items-center gap-1.5" role="group" aria-label="Create sub-branch">
                <button
                  type="button"
                  onClick={() => onAddChild('alternative', node)}
                  aria-label="Add Alternative"
                  title="Add Alternative"
                  className="w-8 h-8 rounded-lg border border-zinc-200 dark:border-white/15 flex items-center justify-center text-sky-600 dark:text-sky-400 hover:border-[#FF2469]/50 hover:bg-rose-50/70 dark:hover:bg-[#FF2469]/15 transition-colors cursor-pointer"
                >
                  <GitBranch className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onAddChild('variant', node)}
                  aria-label="Add Variant"
                  title="Add Variant"
                  className="w-8 h-8 rounded-lg border border-zinc-200 dark:border-white/15 flex items-center justify-center text-violet-600 dark:text-violet-400 hover:border-[#FF2469]/50 hover:bg-rose-50/70 dark:hover:bg-[#FF2469]/15 transition-colors cursor-pointer"
                >
                  <Layers className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onAddChild('subtopic', node)}
                  aria-label="Add Subtopic"
                  title="Add Subtopic"
                  className="w-8 h-8 rounded-lg border border-zinc-200 dark:border-white/15 flex items-center justify-center text-teal-600 dark:text-teal-400 hover:border-[#FF2469]/50 hover:bg-rose-50/70 dark:hover:bg-[#FF2469]/15 transition-colors cursor-pointer"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div className="flex items-center gap-2 ml-auto">
              {isLocked ? (
                <div className="inline-flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                  <Lock className="w-3.5 h-3.5" />
                  <span>Finalized</span>
                </div>
              ) : (
                canEdit && (
                  <CustomSelect
                    ariaLabel="Update branch decision"
                    value={pendingDecision || node.decisionStatus}
                    align="right"
                    options={DECISION_OPTIONS}
                    onChange={(nextStatus) => {
                      if (nextStatus === node.decisionStatus) {
                        setPendingDecision(null);
                      } else {
                        setPendingDecision(nextStatus);
                      }
                    }}
                  />
                )
              )}
            </div>
          </div>

          {/* Pending Decision Confirmation Inline */}
          {pendingDecision && (
            <div className="p-3 rounded-lg bg-zinc-50 dark:bg-[#0D0D10] border border-zinc-200 dark:border-white/10 space-y-2">
              <div className="text-xs font-medium text-zinc-900 dark:text-white">
                Set status: <span className="capitalize">{pendingDecision}</span>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  maxLength={500}
                  value={decisionReason}
                  onChange={(e) => setDecisionReason(e.target.value)}
                  placeholder="Optional reason..."
                  className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#050505] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#FF2469]/25 focus:border-[#FF2469]"
                />
                <div className="flex gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setPendingDecision(null);
                      setDecisionReason('');
                    }}
                    className="px-3 py-1.5 text-xs font-medium rounded-lg border border-zinc-200 dark:border-white/15 text-zinc-600 dark:text-zinc-300 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={confirmDecision}
                    disabled={savingDecision}
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#FF2469] text-white hover:bg-[#E11D58] disabled:opacity-50 cursor-pointer"
                  >
                    {savingDecision ? 'Saving...' : 'Confirm'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Lower Section: Sleek 3-Tab Panel */}
        <div className="border-t border-zinc-200 dark:border-white/10">
          <div className="px-4 sm:px-5 flex items-center gap-1 border-b border-zinc-200 dark:border-white/10 bg-zinc-50/50 dark:bg-[#050507] overflow-x-auto saasto-scrollbar">
            {(
              [
                {
                  id: 'discussion' as LowerTab,
                  label: 'Discussion',
                  count: messages.length,
                  icon: MessageSquare,
                },
                {
                  id: 'media' as LowerTab,
                  label: 'Media',
                  count: mediaItems.length,
                  icon: Paperclip,
                },
                {
                  id: 'branches' as LowerTab,
                  label: 'Sub-branches',
                  count: childrenNodes.length,
                  icon: GitBranch,
                },
                {
                  id: 'decisions' as LowerTab,
                  label: 'Decisions',
                  count: decisions.length,
                  icon: History,
                },
              ]
            ).map((tab) => {
              const Icon = tab.icon;
              const active = lowerTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setLowerTab(tab.id)}
                  className={`relative inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'text-zinc-900 dark:text-white'
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 ${active ? 'text-[#FF2469]' : ''}`} />
                  <span>{tab.label}</span>
                  <span className="font-mono text-[11px] text-zinc-400 dark:text-zinc-500 tabular-nums">
                    {tab.count}
                  </span>
                  {active && (
                    <motion.span
                      layoutId="discussion-lower-tab"
                      transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                      className="absolute inset-x-2 bottom-0 h-[2px] rounded-full bg-[#FF2469]"
                    />
                  )}
                </button>
              );
            })}
          </div>

          <div className="p-4 sm:p-5">
            {lowerTab === 'discussion' && (
              <>
                {messages.length === 0 ? (
                  <div className="py-8 text-center text-xs text-zinc-500 dark:text-zinc-400">
                    No messages on this branch yet. Start writing below.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {messages.map((msg) => {
                      const isMine = msg.authorId === currentUserId;
                      const isDecision = msg.messageType === 'decision_event';
                      const isRequest = msg.messageType === 'request';

                      if (isDecision) {
                        return (
                          <div
                            key={msg.id}
                            className="py-1.5 px-3 rounded-lg bg-zinc-50 dark:bg-[#0D0D10] border border-zinc-200/70 dark:border-white/10 text-xs text-zinc-600 dark:text-zinc-400 flex items-center justify-between gap-3"
                          >
                            <span>{msg.body}</span>
                            <span className="font-mono text-[11px] text-zinc-400 shrink-0">
                              {formatTimestamp(msg.createdAt)}
                            </span>
                          </div>
                        );
                      }

                      return (
                        <div
                          key={msg.id}
                          className={`p-3 rounded-xl border transition-colors ${
                            isRequest && !msg.resolved
                              ? 'border-amber-300 dark:border-amber-500/40 bg-amber-50/40 dark:bg-amber-950/20'
                              : 'border-zinc-200/90 dark:border-white/10 bg-white dark:bg-[#0C0C0E]'
                          }`}
                        >
                          {msg.replyToId && (
                            <div className="mb-1.5 pl-2.5 border-l border-zinc-300 dark:border-white/20 text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                              Replying to <span className="font-medium">{msg.replyToAuthor}</span>:{' '}
                              {msg.replyToExcerpt}
                            </div>
                          )}

                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2 text-xs">
                              {onOpenProfile ? (
                                <button
                                  type="button"
                                  onClick={() => openMemberProfile(msg.authorId, msg.authorName)}
                                  className="font-semibold text-zinc-900 dark:text-white hover:text-[#E11D58] dark:hover:text-[#FF4081] hover:underline cursor-pointer"
                                >
                                  {msg.authorName}
                                </button>
                              ) : (
                                <span className="font-semibold text-zinc-900 dark:text-white">
                                  {msg.authorName}
                                </span>
                              )}
                              {isMine && (
                                <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
                                  You
                                </span>
                              )}
                              {isRequest && (
                                <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                                  · {msg.requestedFromName || 'Everyone'}
                                  {msg.resolved ? ' (Resolved)' : ''}
                                </span>
                              )}
                            </div>
                            <span className="font-mono text-[11px] text-zinc-400 dark:text-zinc-500 shrink-0">
                              {formatTimestamp(msg.createdAt)}
                            </span>
                          </div>

                          <p className="text-sm text-zinc-800 dark:text-zinc-200 mt-1 whitespace-pre-wrap leading-relaxed">
                            {msg.body}
                          </p>

                          <div className="flex items-center gap-3 mt-2">
                            {canEdit && !isLocked && (
                              <button
                                type="button"
                                onClick={() => {
                                  setReplyTo(msg);
                                  textareaRef.current?.focus();
                                }}
                                className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white cursor-pointer"
                              >
                                <Reply className="w-3 h-3" />
                                Reply
                              </button>
                            )}
                            {isRequest && !msg.resolved && canEdit && (
                              <button
                                type="button"
                                onClick={() => onResolveRequest(node, msg.id)}
                                className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                              >
                                <CheckCircle2 className="w-3 h-3" />
                                Mark responded
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}

            {lowerTab === 'branches' && (
              <>
                {childrenNodes.length === 0 ? (
                  <div className="py-8 text-center space-y-3">
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      No sub-branches under this item yet.
                    </p>
                    {canEdit && (
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onAddChild('alternative', node)}
                          aria-label="Add Alternative"
                          title="Add Alternative"
                          className="w-8 h-8 rounded-lg border border-zinc-200 dark:border-white/15 flex items-center justify-center text-sky-600 dark:text-sky-400 hover:border-[#FF2469]/50 cursor-pointer"
                        >
                          <GitBranch className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onAddChild('variant', node)}
                          aria-label="Add Variant"
                          title="Add Variant"
                          className="w-8 h-8 rounded-lg border border-zinc-200 dark:border-white/15 flex items-center justify-center text-violet-600 dark:text-violet-400 hover:border-[#FF2469]/50 cursor-pointer"
                        >
                          <Layers className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onAddChild('subtopic', node)}
                          aria-label="Add Subtopic"
                          title="Add Subtopic"
                          className="w-8 h-8 rounded-lg border border-zinc-200 dark:border-white/15 flex items-center justify-center text-teal-600 dark:text-teal-400 hover:border-[#FF2469]/50 cursor-pointer"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {childrenNodes.map((child) => {
                      const childPrice = formatPriceDisplay(child.price, child.currency);
                      return (
                        <button
                          key={child.id}
                          type="button"
                          onClick={() => onSelectNode(child.id)}
                          className="flex items-center justify-between gap-3 p-3 rounded-xl border border-zinc-200 dark:border-white/10 hover:border-[#FF2469]/40 hover:bg-zinc-50 dark:hover:bg-white/5 text-left transition-colors cursor-pointer"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex items-center gap-2">
                              <NodeTypeLabel nodeType={child.nodeType} iconOnly />
                              <span className="text-xs font-semibold text-zinc-900 dark:text-white truncate">
                                {child.title}
                              </span>
                            </div>
                            <div className="text-[11px] text-zinc-500 dark:text-zinc-400 pl-5.5 flex items-center gap-2">
                              <span>{childPrice || child.source || 'Branch'}</span>
                              <span>·</span>
                              <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                                <MessageSquare className="w-2.5 h-2.5" />
                                {child.messageCount}
                              </span>
                            </div>
                          </div>
                          <DecisionStatusLabel status={child.decisionStatus} iconOnly />
                        </button>
                      );
                    })}
                  </div>
                )}
              </>
            )}

            {lowerTab === 'decisions' && (
              <>
                {decisions.length === 0 ? (
                  <div className="py-8 text-center text-xs text-zinc-500 dark:text-zinc-400">
                    No status changes recorded yet on this branch.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {decisions.map((d) => (
                      <div
                        key={d.id}
                        className="flex flex-wrap items-baseline justify-between gap-2 text-xs py-2 border-b border-zinc-200/70 dark:border-white/10 last:border-0"
                      >
                        <div className="space-y-0.5">
                          {onOpenProfile ? (
                            <button
                              type="button"
                              onClick={() => openMemberProfile(d.actorId, d.actorName)}
                              className="font-medium text-zinc-900 dark:text-white hover:text-[#E11D58] dark:hover:text-[#FF4081] hover:underline cursor-pointer"
                            >
                              {d.actorName}
                            </button>
                          ) : (
                            <span className="font-medium text-zinc-900 dark:text-white">
                              {d.actorName}
                            </span>
                          )}{' '}
                          <span className="text-zinc-600 dark:text-zinc-400">
                            moved from <span className="capitalize">{d.fromStatus}</span> to{' '}
                            <span className="font-medium capitalize text-zinc-900 dark:text-white">
                              {d.toStatus}
                            </span>
                          </span>
                          {d.reason && (
                            <div className="text-zinc-600 dark:text-zinc-400">
                              &ldquo;{d.reason}&rdquo;
                            </div>
                          )}
                        </div>
                        <span className="font-mono text-[11px] text-zinc-400 dark:text-zinc-500">
                          {formatTimestamp(d.createdAt)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {lowerTab === 'media' && (
              <div className="space-y-3.5">
                {canEdit && onUpdateNodeMedia && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-zinc-100 dark:border-white/10">
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      Images, video, audio, PDF, or TXT · up to 10 MB each ({mediaItems.length}/20)
                    </div>
                    <input
                      ref={mediaInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif,image/avif,video/mp4,video/webm,audio/mpeg,audio/wav,audio/ogg,audio/mp4,.mp3,.wav,.ogg,.m4a,.pdf,.txt"
                      onChange={(e) => void handleUploadSiteMedia(e)}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={uploadingSiteMedia || mediaItems.length >= 20}
                      onClick={() => mediaInputRef.current?.click()}
                      className="h-8 px-3 rounded-lg bg-[#FF2469] text-white text-xs font-semibold hover:bg-[#E11D58] disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {uploadingSiteMedia ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Upload className="w-3.5 h-3.5" />
                      )}
                      <span>{uploadingSiteMedia ? 'Uploading...' : 'Add media'}</span>
                    </button>
                  </div>
                )}

                {mediaError && (
                  <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">
                    {mediaError}
                  </p>
                )}

                {mediaItems.length === 0 ? (
                  <div className="py-10 text-center space-y-1.5 rounded-xl border border-dashed border-zinc-200 dark:border-white/12 bg-zinc-50/50 dark:bg-white/[0.02]">
                    <Paperclip className="w-5 h-5 text-zinc-400 mx-auto" />
                    <p className="text-xs font-medium text-zinc-600 dark:text-zinc-300">
                      No media attached yet
                    </p>
                    <p className="text-[11px] text-zinc-400">
                      Attach screenshots, videos, voice notes, PDFs, or text files to this site.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {mediaItems.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#0C0C0E] overflow-hidden flex flex-col"
                      >
                        {item.kind === 'image' ? (
                          <a
                            href={item.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="block bg-zinc-50 dark:bg-[#121217] h-40 overflow-hidden"
                          >
                            <SmartImage
                              src={item.url}
                              alt={item.name}
                              source={node.source}
                              nodeType={node.nodeType}
                              fit="contain"
                              className="w-full h-full"
                            />
                          </a>
                        ) : item.kind === 'video' ? (
                          <video
                            src={item.url}
                            controls
                            preload="metadata"
                            className="w-full h-40 bg-black object-contain"
                          />
                        ) : item.kind === 'audio' ? (
                          <div className="px-3 py-5 bg-zinc-50 dark:bg-[#121217] flex flex-col items-center gap-2.5">
                            <Music2 className="w-5 h-5 text-[#FF2469]" />
                            <audio src={item.url} controls preload="metadata" className="w-full h-8" />
                          </div>
                        ) : (
                          <div className="px-3 py-6 bg-zinc-50 dark:bg-[#121217] flex items-center justify-center">
                            <FileText className="w-8 h-8 text-zinc-400" />
                          </div>
                        )}

                        <div className="px-3 py-2 flex items-center justify-between gap-2 border-t border-zinc-100 dark:border-white/8">
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-zinc-900 dark:text-white truncate">
                              {item.name}
                            </div>
                            <div className="text-[10px] text-zinc-400 font-mono">
                              {item.kind.toUpperCase()} · {formatFileSize(item.size)}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <a
                              href={item.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              download={item.kind === 'file' ? item.name : undefined}
                              title="Open / download"
                              aria-label={`Download ${item.name}`}
                              className="w-7 h-7 rounded-lg border border-zinc-200 dark:border-white/12 flex items-center justify-center text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-50 dark:hover:bg-white/10"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </a>
                            {canEdit && onUpdateNodeMedia && (
                              <button
                                type="button"
                                onClick={() => void handleRemoveSiteMedia(item.id)}
                                title="Remove attachment"
                                aria-label={`Remove ${item.name}`}
                                className="w-7 h-7 rounded-lg border border-zinc-200 dark:border-white/12 flex items-center justify-center text-zinc-400 hover:text-rose-500 hover:border-rose-300 dark:hover:border-rose-500/40 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Universal Unified Message Composer */}
      {canEdit && !isLocked ? (
        <form
          onSubmit={handleSend}
          className="p-3 sm:p-4 border-t border-zinc-200 dark:border-white/10 bg-zinc-50/70 dark:bg-[#050505] shrink-0"
        >
          {actionError && (
            <p className="mb-2 text-xs text-rose-600 dark:text-rose-400 font-medium">
              {actionError}
            </p>
          )}
          <div className="rounded-xl border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0D0D10] focus-within:ring-2 focus-within:ring-[#FF2469]/25 focus-within:border-[#FF2469] transition-all">
            {replyTo && (
              <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-zinc-200/70 dark:border-white/10 bg-zinc-50/80 dark:bg-white/[0.03] text-xs rounded-t-xl">
                <span className="text-zinc-600 dark:text-zinc-300 truncate">
                  Replying to <strong>{replyTo.authorName}</strong>: {replyTo.body}
                </span>
                <button
                  type="button"
                  onClick={() => setReplyTo(null)}
                  aria-label="Cancel reply"
                  className="text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <textarea
              ref={textareaRef}
              rows={1}
              maxLength={2000}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              onKeyDown={handleComposerKeyDown}
              placeholder={
                messageType === 'request'
                  ? `Ask a question on "${node.title}"...`
                  : `Write a note, feedback, or question on "${node.title}"...`
              }
              className="w-full resize-none bg-transparent px-3.5 pt-2.5 pb-1.5 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none saasto-scrollbar max-h-32"
            />

            {/* Integrated Bottom Composer Options Toolbar */}
            <div className="px-2.5 pb-2 pt-1 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1">
                {/* Mode Toggle: Comment vs Request Input */}
                <button
                  type="button"
                  onClick={() =>
                    setMessageType((t) => (t === 'comment' ? 'request' : 'comment'))
                  }
                  aria-label={
                    messageType === 'request'
                      ? 'Switch to regular comment'
                      : 'Request input from someone'
                  }
                  title={
                    messageType === 'request' ? 'Requesting input' : 'Request input from member'
                  }
                  className={`inline-flex items-center gap-1.5 px-2 h-7 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    messageType === 'request'
                      ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30'
                      : 'text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-white/10 hover:text-zinc-900 dark:hover:text-white'
                  }`}
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">
                    {messageType === 'request' ? 'Request' : 'Ask'}
                  </span>
                </button>

                {messageType === 'request' && (
                  <CustomSelect
                    ariaLabel="Request input from member"
                    value={requestedFromId}
                    align="left"
                    icon={<Users className="w-3.5 h-3.5" />}
                    options={[
                      { value: 'all', label: 'Everyone' },
                      ...members.map((m) => ({
                        value: m.uid,
                        label: m.displayName,
                        description: m.role,
                      })),
                    ]}
                    onChange={setRequestedFromId}
                  />
                )}

                <span className="h-4 w-px bg-zinc-200 dark:bg-white/12 mx-0.5" aria-hidden="true" />

                {/* Quick Decision Tag Inserts */}
                <button
                  type="button"
                  onClick={() => insertSnippet('+ Pro: ')}
                  aria-label="Insert Pro note"
                  title="Add Pro point"
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-500/15 transition-colors cursor-pointer"
                >
                  <ThumbsUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => insertSnippet('- Con: ')}
                  aria-label="Insert Con note"
                  title="Add Con point"
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/15 transition-colors cursor-pointer"
                >
                  <ThumbsDown className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => insertSnippet('Price check (₹): ')}
                  aria-label="Insert Price note"
                  title="Add Price note"
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-500/15 transition-colors cursor-pointer"
                >
                  <IndianRupee className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="flex items-center gap-2 ml-auto">
                {body.length > 0 && (
                  <span className="font-mono text-[10px] text-zinc-400 tabular-nums hidden sm:inline">
                    {body.length}/2000
                  </span>
                )}
                <span className="text-[11px] text-zinc-400 hidden md:inline">
                  Enter to send
                </span>
                <button
                  type="submit"
                  disabled={posting || !body.trim()}
                  aria-label="Send message"
                  title="Send message"
                  className="px-3 h-7 text-xs font-semibold rounded-lg bg-[#FF2469] text-white hover:bg-[#E11D58] disabled:opacity-40 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{posting ? '...' : 'Send'}</span>
                </button>
              </div>
            </div>
          </div>
        </form>
      ) : (
        <div className="px-5 py-3 border-t border-zinc-200 dark:border-white/10 text-xs text-zinc-500 dark:text-zinc-400 shrink-0">
          {userRole === 'viewer'
            ? 'Viewer access: read-only on all branches.'
            : 'This branch is finalized.'}
        </div>
      )}
    </div>
  );
}
