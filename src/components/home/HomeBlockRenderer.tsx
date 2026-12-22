import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Code2,
  Copy,
  FileText,
  FolderOpen,
  Hash,
  Image as ImageIcon,
  Send,
  Smile,
  Upload,
} from 'lucide-react';
import { subscribeChannelMessages } from '../../services/chatService';
import { subscribeNodeThread } from '../../services/wishloopService';
import type {
  BranchMessage,
  ChatChannel,
  ChatMessage,
  CollectionItem,
  DecisionEvent,
  LoopNode,
  MessageType,
  SpaceMember,
} from '../../types/wishloop';
import { formatPriceDisplay, isSafeHttpUrl } from '../../utils/urlSafety';
import { SafeAppError } from '../../utils/safeErrors.ts';
import { createSafeLogger, safeSerializeError } from '../../utils/safeLogger.ts';

const homeBlockLogger = createSafeLogger('home-block');
import {
  WIDGET_CATALOG,
  type InsightsWidgetId,
} from '../insights/widgetCatalogMeta';
import { SmartImage } from '../SmartImage';

const InsightsWidgetBody = lazy(() =>
  import('../insights/InsightsWidgetCatalog').then((m) => ({ default: m.InsightsWidgetBody }))
);
import { StaticCodeBlock } from '../messages/chatThemeAndCode';
import { DecisionStatusLabel, NodeTypeLabel } from '../StatusIndicator';
import type { ProfileTarget } from '../UserProfilePanel';
import {
  BLOCK_TYPE_ICONS,
  EmptyCardSlot,
  contrastInkForHex,
  isHexColorDark,
  resolveSurfaceInk,
  type SurfaceInkTokens,
} from '../ui/WorkspacePrimitives';
import {
  BLOCK_TYPE_META,
  CODE_LANGUAGES,
  CODE_THEMES,
  SAFE_IMAGE_DATA_URL,
  SAFE_VIDEO_DATA_URL,
  buildBlockTransformCss,
  resolveFontCss,
  resolveMediaFilterCss,
  resolveShadowCss,
  type HomeBlock,
  type HomeBlockType,
} from './homeCanvasTypes';

export function isVideoUrl(value?: string): boolean {
  if (!value) return false;
  if (SAFE_VIDEO_DATA_URL.test(value)) return true;
  if (!isSafeHttpUrl(value)) return false;
  return /\.(mp4|webm|ogg|mov)(\?.*)?$/i.test(value);
}

export function isRenderableMediaUrl(value?: string): boolean {
  if (!value) return false;
  if (value.startsWith('/') && !value.startsWith('//')) return true;
  if (SAFE_IMAGE_DATA_URL.test(value) || SAFE_VIDEO_DATA_URL.test(value)) return true;
  return isSafeHttpUrl(value);
}

function formatShortTime(ts?: { toDate?: () => Date } | null): string {
  try {
    if (!ts || typeof ts.toDate !== 'function') return '';
    return ts.toDate().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

/**
 * Lightweight, safe React-element syntax highlighter (zero dangerouslySetInnerHTML).
 */
function CodeLineTokens({
  line,
  palette,
}: {
  line: string;
  palette: (typeof CODE_THEMES)[keyof typeof CODE_THEMES];
}) {
  const trimmed = line.trimStart();
  if (
    trimmed.startsWith('//') ||
    trimmed.startsWith('# ') ||
    trimmed.startsWith('-- ') ||
    trimmed.startsWith('/*')
  ) {
    return <span style={{ color: palette.comment }}>{line || ' '}</span>;
  }

  const parts = line.split(
    /("(?:\\.|[^"])*"|'(?:\\.|[^'])*'|`(?:\\.|[^`])*`|\b(?:const|let|var|export|import|from|return|function|async|await|type|interface|if|else|for|while|switch|case|default|true|false|null|undefined|SELECT|FROM|WHERE|INSERT|UPDATE|CREATE|def|class|try|catch)\b|\b\d+(?:\.\d+)?\b)/g
  );

  return (
    <>
      {parts.map((part, idx) => {
        if (!part) return null;
        if (/^["'`]/.test(part)) {
          return (
            <span key={idx} style={{ color: palette.string }}>
              {part}
            </span>
          );
        }
        if (/^\d+(?:\.\d+)?$/.test(part)) {
          return (
            <span key={idx} style={{ color: palette.number }}>
              {part}
            </span>
          );
        }
        if (
          /^(?:const|let|var|export|import|from|return|function|async|await|type|interface|if|else|for|while|switch|case|default|true|false|null|undefined|SELECT|FROM|WHERE|INSERT|UPDATE|CREATE|def|class|try|catch)$/.test(
            part
          )
        ) {
          return (
            <span key={idx} style={{ color: palette.keyword, fontWeight: 500 }}>
              {part}
            </span>
          );
        }
        return <span key={idx}>{part}</span>;
      })}
    </>
  );
}

function getCardTransformCss(block: HomeBlock): string | undefined {
  const s = block.style || {};
  // Keep flipX / flipY scoped to the media/emoji surface so text & captions remain readable
  const cardOnly = {
    perspective: s.perspective,
    rotateX: s.rotateX,
    rotateY: s.rotateY,
    rotation: s.rotation,
    flipX: block.type === 'visual' || block.type === 'emoji' ? false : s.flipX,
    flipY: block.type === 'visual' || block.type === 'emoji' ? false : s.flipY,
  };
  return buildBlockTransformCss(cardOnly);
}

export function getBlockSurfaceInk(block: HomeBlock, theme: 'light' | 'dark'): SurfaceInkTokens {
  const s = block.style || {};
  if (s.bgMode === 'dark') return resolveSurfaceInk('#0B0B0F', true);
  if (s.bgMode === 'custom' && s.bgColor) {
    return resolveSurfaceInk(s.bgColor, theme === 'dark');
  }
  return resolveSurfaceInk(undefined, theme === 'dark');
}

export function getBlockOuterVisualStyle(
  block: HomeBlock,
  selected: boolean
): { className: string; inlineStyle: React.CSSProperties } {
  const s = block.style || {};
  const radius = s.borderRadius ?? 12;
  const shadowCss = resolveShadowCss(s.shadow);
  const transform = getCardTransformCss(block);
  const opacity = s.blockOpacity !== undefined && s.blockOpacity < 1 ? s.blockOpacity : undefined;

  // Special case: sticker renders its own bespoke card silhouette
  if (block.type === 'sticker' && !block.emptySlot) {
    return {
      className: selected ? 'ring-2 ring-[#FF2469] ring-offset-1 ring-offset-transparent' : '',
      inlineStyle: {
        borderRadius: radius,
        transform,
        opacity,
        boxShadow: shadowCss,
      },
    };
  }

  let surfaceClass = 'bg-white dark:bg-[#080808]';
  let customBg: string | undefined;

  if (s.bgMode === 'transparent') {
    surfaceClass = 'bg-transparent';
  } else if (s.bgMode === 'subtle') {
    surfaceClass = 'bg-zinc-50/95 dark:bg-[#0D0D12]';
  } else if (s.bgMode === 'accent') {
    surfaceClass = 'bg-rose-50/85 dark:bg-[#2A0E19]';
  } else if (s.bgMode === 'dark') {
    surfaceClass = 'bg-zinc-950 text-zinc-100';
  } else if (s.bgMode === 'gradient') {
    surfaceClass = 'bg-white dark:bg-[#09090D]';
    customBg = 'linear-gradient(135deg, rgba(255,36,105,0.12) 0%, rgba(99,102,241,0.10) 100%)';
  } else if (s.bgMode === 'custom' && s.bgColor) {
    surfaceClass = '';
    customBg = s.bgColor;
  } else if (block.emptySlot) {
    surfaceClass = 'bg-white/80 dark:bg-[#0A0A0E]/85';
  } else if (block.tone === 'subtle') {
    surfaceClass = 'bg-zinc-50/95 dark:bg-[#0D0D11]';
  } else if (block.tone === 'accent') {
    surfaceClass = 'bg-rose-50/75 dark:bg-[#260D17]';
  }

  const defaultBorderWidth = s.bgMode === 'transparent' && !selected ? 0 : 1;
  const resolvedStyle =
    s.borderStyle === 'none'
      ? 'none'
      : s.borderStyle || (block.emptySlot && !selected ? 'dashed' : 'solid');
  const borderWidth = resolvedStyle === 'none' && !selected ? 0 : s.borderWidth ?? defaultBorderWidth;
  const borderClass = selected
    ? 'border-[#FF2469]'
    : s.borderColor
    ? ''
    : block.emptySlot
    ? 'border-zinc-300 dark:border-white/18 hover:border-[#FF2469]/60'
    : 'border-zinc-200 dark:border-white/12 hover:border-zinc-300 dark:hover:border-white/22';

  return {
    className: `${surfaceClass} ${borderClass}`,
    inlineStyle: {
      background: customBg,
      borderRadius: radius,
      borderWidth: selected ? Math.max(1, borderWidth) : borderWidth,
      borderStyle: selected ? 'solid' : resolvedStyle,
      borderColor: selected ? '#FF2469' : s.borderColor || undefined,
      boxShadow: shadowCss,
      transform,
      opacity,
    },
  };
}

interface HomeConversationBodyProps {
  spaceId: string;
  nodes: LoopNode[];
  selectedNodeId: string;
  messagesByNode?: Record<string, BranchMessage[]>;
  isDemo: boolean;
  canEdit: boolean;
  editMode: boolean;
  isPreview?: boolean;
  onChangeNodeId?: (nextId: string) => void;
  onOpenNode?: (nodeId: string) => void;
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
}

function HomeConversationBody({
  spaceId,
  nodes,
  selectedNodeId,
  messagesByNode,
  isDemo,
  canEdit,
  editMode,
  isPreview = false,
  onChangeNodeId,
  onOpenNode,
  onPostMessage,
}: HomeConversationBodyProps) {
  const [liveMessages, setLiveMessages] = useState<BranchMessage[]>([]);
  const [, setLiveDecisions] = useState<DecisionEvent[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);

  const activeNode = useMemo(
    () => nodes.find((n) => n.id === selectedNodeId) || nodes[0] || null,
    [nodes, selectedNodeId]
  );

  useEffect(() => {
    if (!activeNode || isDemo) {
      setLiveMessages([]);
      return;
    }
    const unsub = subscribeNodeThread(spaceId, activeNode.id, setLiveMessages, setLiveDecisions);
    return unsub;
  }, [spaceId, activeNode, isDemo]);

  const threadMessages = useMemo(() => {
    const raw = isDemo ? (activeNode && messagesByNode?.[activeNode.id]) || [] : liveMessages;
    return raw.filter((m) => m.messageType !== 'decision_event').slice(-20);
  }, [isDemo, activeNode, messagesByNode, liveMessages]);

  const handleSend = async () => {
    if (isPreview || !activeNode || !onPostMessage || !draft.trim() || sending) return;
    setSending(true);
    try {
      await onPostMessage(activeNode, { body: draft.trim(), messageType: 'comment' });
      setDraft('');
    } catch (err) {
      homeBlockLogger.warn('Failed to send quick conversation reply', {
        operation: 'homeBlock.postMessage',
        errorCode: err instanceof SafeAppError ? err.code : 'post_failed',
        error: safeSerializeError(err),
      });
    } finally {
      setSending(false);
    }
  };

  if (!activeNode) {
    return (
      <div className="h-full flex items-center justify-center p-4 text-center text-xs text-zinc-400">
        Add an item in this Space to attach a live conversation thread.
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col min-h-0">
      <div className="px-3 py-2 border-b border-zinc-100 dark:border-white/8 flex items-center gap-2 shrink-0">
        {editMode && onChangeNodeId && !isPreview ? (
          <select
            value={activeNode.id}
            onChange={(e) => onChangeNodeId(e.target.value)}
            aria-label="Conversation item"
            className="flex-1 min-w-0 text-xs font-medium bg-zinc-50 dark:bg-[#111115] border border-zinc-200 dark:border-white/12 rounded-md px-2 py-1 text-zinc-900 dark:text-white focus:outline-none focus:border-[#FF2469]"
          >
            {nodes.map((n) => (
              <option key={n.id} value={n.id}>
                {n.title}
              </option>
            ))}
          </select>
        ) : (
          <span className="flex-1 min-w-0 text-xs font-medium text-zinc-900 dark:text-white truncate">
            {activeNode.title}
          </span>
        )}
        {onOpenNode && !isPreview && (
          <button
            type="button"
            onClick={() => onOpenNode(activeNode.id)}
            title="Open full conversation"
            aria-label="Open full conversation"
            className="w-6 h-6 rounded-md flex items-center justify-center text-zinc-400 hover:text-[#FF2469] hover:bg-rose-50/70 dark:hover:bg-[#FF2469]/12 cursor-pointer shrink-0"
          >
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto saasto-scrollbar p-3 space-y-2.5">
        {threadMessages.length === 0 ? (
          <div className="h-full flex items-center justify-center text-center text-[11px] text-zinc-400 px-2">
            No messages yet on {activeNode.title}.
          </div>
        ) : (
          threadMessages.map((msg) => (
            <div key={msg.id} className="space-y-0.5">
              <div className="flex items-center justify-between gap-2 text-[10px] text-zinc-400">
                <span className="font-medium text-zinc-700 dark:text-zinc-200 truncate">
                  {msg.authorName}
                </span>
                <span className="font-mono tabular-nums shrink-0">
                  {formatShortTime(msg.createdAt)}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-300 whitespace-pre-wrap break-words">
                {msg.body}
              </p>
            </div>
          ))
        )}
      </div>

      {canEdit && onPostMessage && !isPreview && (
        <div className="p-2.5 border-t border-zinc-100 dark:border-white/8 flex items-center gap-1.5 shrink-0">
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleSend();
              }
            }}
            placeholder="Write a quick note..."
            aria-label="Write a message in home conversation"
            className="flex-1 min-w-0 h-8 px-2.5 text-xs rounded-lg border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-[#0D0D11] text-zinc-900 dark:text-white focus:outline-none focus:border-[#FF2469]"
          />
          <button
            type="button"
            disabled={!draft.trim() || sending}
            onClick={() => void handleSend()}
            aria-label="Send message"
            className="w-8 h-8 rounded-lg bg-[#FF2469] text-white hover:bg-[#E11D58] disabled:opacity-40 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

interface HomeLiveChatBodyProps {
  spaceId: string;
  channels: ChatChannel[];
  selectedChannelId: string;
  channelMessagesByKey?: Record<string, ChatMessage[]>;
  currentUserId?: string;
  showHeader: boolean;
  showComposer: boolean;
  showReactions: boolean;
  isDemo: boolean;
  canEdit: boolean;
  editMode: boolean;
  isPreview?: boolean;
  onChangeChannelId?: (nextId: string) => void;
  onOpenMessages?: (channelId?: string) => void;
  onSendChannelMessage?: (channelId: string, body: string) => Promise<void>;
}

function HomeLiveChatBody({
  spaceId,
  channels,
  selectedChannelId,
  channelMessagesByKey,
  currentUserId = '',
  showHeader,
  showComposer,
  showReactions,
  isDemo,
  canEdit,
  editMode,
  isPreview = false,
  onChangeChannelId,
  onOpenMessages,
  onSendChannelMessage,
}: HomeLiveChatBodyProps) {
  const [liveMessages, setLiveMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);

  const activeChannel = useMemo(
    () => channels.find((c) => c.id === selectedChannelId) || channels[0] || null,
    [channels, selectedChannelId]
  );

  useEffect(() => {
    if (!activeChannel || isDemo || isPreview) {
      setLiveMessages([]);
      return;
    }
    const unsub = subscribeChannelMessages(spaceId, activeChannel.id, setLiveMessages);
    return unsub;
  }, [spaceId, activeChannel, isDemo, isPreview]);

  const messages = useMemo(() => {
    if (!activeChannel) return [];
    const key = `${spaceId}::${activeChannel.id}`;
    const raw = isDemo
      ? channelMessagesByKey?.[key] || []
      : isPreview
      ? channelMessagesByKey?.[key] || liveMessages
      : liveMessages;
    return raw.slice(-24);
  }, [activeChannel, spaceId, isDemo, isPreview, channelMessagesByKey, liveMessages]);

  const handleSend = async () => {
    if (isPreview || !activeChannel || !onSendChannelMessage || !draft.trim() || sending) return;
    setSending(true);
    try {
      await onSendChannelMessage(activeChannel.id, draft.trim());
      setDraft('');
    } catch (err) {
      homeBlockLogger.warn('Failed to send quick channel message', {
        operation: 'homeBlock.sendChannelMessage',
        errorCode: err instanceof SafeAppError ? err.code : 'channel_send_failed',
        error: safeSerializeError(err),
      });
    } finally {
      setSending(false);
    }
  };

  if (!activeChannel) {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-2 p-4 text-center text-xs text-zinc-400">
        <Hash className="w-5 h-5 opacity-50" />
        <span>Open Messages to start a channel in this Space.</span>
        {onOpenMessages && !isPreview && (
          <button
            type="button"
            onClick={() => onOpenMessages()}
            className="px-3 py-1.5 rounded-lg bg-[#FF2469] text-white text-[11px] font-semibold hover:bg-[#E11D58] cursor-pointer"
          >
            Open Messages
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col min-h-0">
      {showHeader && (
        <div className="px-3 py-2 border-b border-zinc-100 dark:border-white/8 flex items-center gap-2 shrink-0">
          <Hash className="w-3.5 h-3.5 text-[#FF2469] shrink-0" />
          {editMode && onChangeChannelId && !isPreview && channels.length > 1 ? (
            <select
              value={activeChannel.id}
              onChange={(e) => onChangeChannelId(e.target.value)}
              aria-label="Live chat channel"
              className="flex-1 min-w-0 text-xs font-medium bg-zinc-50 dark:bg-[#111115] border border-zinc-200 dark:border-white/12 rounded-md px-2 py-0.5 text-zinc-900 dark:text-white focus:outline-none focus:border-[#FF2469]"
            >
              {channels.map((c) => (
                <option key={c.id} value={c.id}>
                  #{c.name}
                </option>
              ))}
            </select>
          ) : (
            <span className="flex-1 min-w-0 text-xs font-semibold text-zinc-900 dark:text-white truncate">
              {activeChannel.name}
            </span>
          )}
          {onOpenMessages && !isPreview && (
            <button
              type="button"
              onClick={() => onOpenMessages(activeChannel.id)}
              title="Open in Messages"
              aria-label="Open channel in Messages"
              className="w-6 h-6 rounded-md flex items-center justify-center text-zinc-400 hover:text-[#FF2469] hover:bg-rose-50/70 dark:hover:bg-[#FF2469]/12 cursor-pointer shrink-0"
            >
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      <div className="flex-1 min-h-0 overflow-y-auto saasto-scrollbar p-3 space-y-2.5">
        {messages.length === 0 ? (
          <div className="h-full flex items-center justify-center text-center text-[11px] text-zinc-400 px-2">
            {isPreview
              ? `Live messages from #${activeChannel.name} appear here.`
              : `No messages in #${activeChannel.name} yet.`}
          </div>
        ) : (
          messages.map((msg) => {
            const isMine = Boolean(currentUserId && msg.authorId === currentUserId);
            const reactionEntries = showReactions
              ? Object.entries(msg.reactions || {}).filter(([, uids]) => uids.length > 0)
              : [];
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isMine ? 'items-end' : 'items-start'} gap-0.5`}
              >
                <div
                  className={`flex items-center gap-1.5 text-[10px] text-zinc-400 ${
                    isMine ? 'flex-row-reverse' : 'flex-row'
                  }`}
                >
                  <span className="font-semibold text-zinc-600 dark:text-zinc-300 truncate max-w-[140px]">
                    {isMine ? 'You' : msg.authorName}
                  </span>
                  <span className="font-mono tabular-nums shrink-0">
                    {formatShortTime(msg.createdAt)}
                  </span>
                </div>
                {msg.messageKind === 'code' ? (
                  <div className="w-full max-w-[92%]">
                    <StaticCodeBlock
                      code={msg.body}
                      language={msg.codeLanguage}
                      title={msg.attachmentTitle}
                      compact
                    />
                  </div>
                ) : (
                  <div
                    className={`max-w-[88%] rounded-2xl px-3 py-1.5 text-xs leading-relaxed whitespace-pre-wrap break-words ${
                      isMine
                        ? 'bg-[#FF2469] text-white rounded-tr-sm'
                        : 'bg-zinc-100 dark:bg-[#15151C] text-zinc-700 dark:text-zinc-200 rounded-tl-sm'
                    }`}
                  >
                    {msg.body}
                  </div>
                )}
                {reactionEntries.length > 0 && (
                  <div
                    className={`flex flex-wrap gap-1 pt-0.5 ${
                      isMine ? 'justify-end' : 'justify-start'
                    }`}
                  >
                    {reactionEntries.map(([emoji, uids]) => (
                      <span
                        key={emoji}
                        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-white/5 text-[10px] font-mono tabular-nums text-zinc-600 dark:text-zinc-300"
                      >
                        <span>{emoji}</span>
                        <span>{uids.length}</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {showComposer && (canEdit || onSendChannelMessage) && !isPreview && (
        <div className="p-2.5 border-t border-zinc-100 dark:border-white/8 flex items-center gap-1.5 shrink-0">
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleSend();
              }
            }}
            placeholder={`Message #${activeChannel.name}`}
            aria-label={`Send a message to #${activeChannel.name}`}
            className="flex-1 min-w-0 h-8 px-2.5 text-xs rounded-lg border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-[#0D0D11] text-zinc-900 dark:text-white focus:outline-none focus:border-[#FF2469]"
          />
          <button
            type="button"
            disabled={!draft.trim() || sending || !onSendChannelMessage}
            onClick={() => void handleSend()}
            aria-label="Send live chat message"
            className="w-8 h-8 rounded-lg bg-[#FF2469] text-white hover:bg-[#E11D58] disabled:opacity-40 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {showComposer && isPreview && (
        <div className="px-2.5 py-2 border-t border-zinc-100 dark:border-white/8 flex items-center gap-1.5 shrink-0 opacity-75">
          <div className="flex-1 h-7 px-2.5 rounded-lg border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-[#0D0D11] text-[11px] text-zinc-400 flex items-center truncate">
            Message #{activeChannel.name}
          </div>
          <div className="w-7 h-7 rounded-lg bg-[#FF2469] text-white flex items-center justify-center shrink-0">
            <Send className="w-3 h-3" />
          </div>
        </div>
      )}
    </div>
  );
}

export interface HomeBlockRendererProps {
  block: HomeBlock;
  spaceId: string;
  nodes: LoopNode[];
  collections: CollectionItem[];
  members: SpaceMember[];
  decisions: DecisionEvent[];
  globalMessages: BranchMessage[];
  messagesByNode?: Record<string, BranchMessage[]>;
  channels?: ChatChannel[];
  channelMessagesByKey?: Record<string, ChatMessage[]>;
  currentUserId?: string;
  theme: 'light' | 'dark';
  isDemo: boolean;
  canEdit: boolean;
  editMode: boolean;
  isPreview?: boolean;
  copiedId?: string | null;
  onUpdateBlock?: (id: string, patch: Partial<HomeBlock>) => void;
  onOpenNode?: (nodeId: string) => void;
  onOpenFolder?: (collectionId: string) => void;
  onOpenProfile?: (target: ProfileTarget) => void;
  onCopyCode?: (block: HomeBlock) => void;
  onTriggerUpload?: (blockId: string) => void;
  onOpenItemPicker?: (blockId: string) => void;
  onToggleEmojiMenu?: (blockId: string) => void;
  onEditBlock?: (block: HomeBlock) => void;
  onPostMessage?: HomeConversationBodyProps['onPostMessage'];
  onSendChannelMessage?: (channelId: string, body: string) => Promise<void>;
  onOpenMessages?: (channelId?: string) => void;
  emojiMenuNode?: React.ReactNode;
}

export function HomeBlockRenderer({
  block,
  spaceId,
  nodes,
  collections,
  members,
  decisions,
  globalMessages,
  messagesByNode,
  channels = [],
  channelMessagesByKey,
  currentUserId,
  theme,
  isDemo,
  canEdit,
  editMode,
  isPreview = false,
  copiedId = null,
  onUpdateBlock,
  onOpenNode,
  onOpenFolder,
  onOpenProfile,
  onCopyCode,
  onTriggerUpload,
  onOpenItemPicker,
  onToggleEmojiMenu,
  onEditBlock,
  onPostMessage,
  onSendChannelMessage,
  onOpenMessages,
  emojiMenuNode,
}: HomeBlockRendererProps) {
  const s = block.style || {};
  const interactive = !isPreview && editMode && canEdit && Boolean(onUpdateBlock);
  const nodeMap = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const colMap = useMemo(() => new Map(collections.map((c) => [c.id, c])), [collections]);
  const insightsCtx = useMemo(
    () => ({
      spaceNodes: nodes,
      collections,
      members,
      decisions,
      globalMessages,
      theme,
      onJumpToNode: (_sid: string, nid: string) => onOpenNode?.(nid),
      onOpenProfile,
    }),
    [nodes, collections, members, decisions, globalMessages, theme, onOpenNode, onOpenProfile]
  );

  const surfaceInk = getBlockSurfaceInk(block, theme);

  // Structured empty starter card slot (shown on brand-new signup workspaces or cleared templates)
  if (block.emptySlot && !isPreview) {
    const SlotIcon = BLOCK_TYPE_ICONS[block.type];
    const meta = BLOCK_TYPE_META[block.type];
    const emptyCopy: Record<HomeBlockType, { title: string; desc: string; cta: string }> = {
      text: {
        title: block.title || 'Add a note or brief',
        desc: 'Write your overview, goals, or custom notes here.',
        cta: 'Write note',
      },
      visual: {
        title: block.title || 'Add an image or video',
        desc: 'Upload PNG, JPG, WebP, GIF, SVG, AVIF, or MP4/WebM.',
        cta: 'Upload media',
      },
      code: {
        title: block.title || 'Add a code snippet',
        desc: 'Save static, read-only formatted snippets or JSON specs.',
        cta: 'Add snippet',
      },
      item: {
        title: block.title || 'Pin a folder, page, or link',
        desc: 'Attach any saved item or folder from your workspace.',
        cta: 'Choose item',
      },
      insight: {
        title: block.title || 'Add an Insights visual',
        desc: 'Show live charts and breakdowns once you add items.',
        cta: 'Configure chart',
      },
      emoji: {
        title: block.title || 'Add an emoji or icon',
        desc: 'Highlight mood, milestone, or status with custom size.',
        cta: 'Pick emoji',
      },
      sticker: {
        title: block.title || 'Add a sticker or ticket',
        desc: 'Create a custom ticket stub, badge, note, or quote.',
        cta: 'Style sticker',
      },
      conversation: {
        title: block.title || 'Attach a thread',
        desc: 'Embed a live discussion once you save your first link.',
        cta: 'Configure',
      },
      live_chat: {
        title: block.title || 'Connect a live chat channel',
        desc: 'Embed real-time Messages right on your Home page.',
        cta: 'Open Messages',
      },
    };
    const info = emptyCopy[block.type] || {
      title: meta.label,
      desc: meta.description,
      cta: 'Customize',
    };
    const primaryAction = () => {
      if (block.type === 'visual' && onTriggerUpload) {
        onTriggerUpload(block.id);
      } else if (block.type === 'item' && onOpenItemPicker && (nodes.length > 0 || collections.length > 0)) {
        onOpenItemPicker(block.id);
      } else if (block.type === 'live_chat' && onOpenMessages) {
        onOpenMessages(block.channelId);
      } else if (onEditBlock) {
        onEditBlock(block);
      } else if (onUpdateBlock) {
        onUpdateBlock(block.id, { emptySlot: false });
      }
    };

    return (
      <EmptyCardSlot
        icon={SlotIcon}
        title={info.title}
        description={info.desc}
        actionLabel={canEdit ? info.cta : undefined}
        onAction={canEdit ? primaryAction : undefined}
        secondaryLabel={
          canEdit && onEditBlock && (block.type === 'visual' || block.type === 'live_chat')
            ? 'Customize'
            : undefined
        }
        onSecondaryAction={canEdit && onEditBlock ? () => onEditBlock(block) : undefined}
        compact={block.h < 190 || block.w < 260}
        darkSurface={surfaceInk.isDark}
      />
    );
  }

  if (block.type === 'text') {
    const isDarkSurface = surfaceInk.isDark;
    const fontCss = resolveFontCss(s.fontFamily);
    const pad = s.padding ?? 16;
    const justifyClass =
      s.verticalAlign === 'center'
        ? 'justify-center'
        : s.verticalAlign === 'bottom'
        ? 'justify-end'
        : 'justify-start';
    const hasCustomSurface = s.bgMode === 'custom' && Boolean(s.bgColor);
    const textStyle: React.CSSProperties = {
      fontFamily: fontCss,
      fontSize: s.fontSize ?? 14,
      fontWeight: s.fontWeight ?? 400,
      fontStyle: s.italic ? 'italic' : 'normal',
      textDecoration: s.underline ? 'underline' : 'none',
      textTransform: s.uppercase ? 'uppercase' : 'none',
      textAlign: s.textAlign || 'left',
      lineHeight: s.lineHeight ?? 1.55,
      letterSpacing: s.letterSpacing !== undefined ? `${s.letterSpacing}em` : undefined,
      color: s.textColor || (hasCustomSurface || s.bgMode === 'dark' ? surfaceInk.body : undefined),
    };
    const headingStyle: React.CSSProperties = {
      fontFamily: fontCss,
      fontSize: s.headingSize ?? 20,
      textAlign: s.textAlign || 'left',
      letterSpacing: s.letterSpacing !== undefined ? `${s.letterSpacing}em` : undefined,
      textTransform: s.uppercase ? 'uppercase' : 'none',
      color:
        s.headingColor || (hasCustomSurface || s.bgMode === 'dark' ? surfaceInk.heading : undefined),
    };

    return (
      <div
        className={`relative h-full flex flex-col gap-2 min-h-0 ${justifyClass}`}
        style={{ padding: pad }}
      >
        {interactive ? (
          <>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={block.title || ''}
                onChange={(e) => onUpdateBlock!(block.id, { title: e.target.value })}
                placeholder="Heading"
                aria-label="Text block heading"
                style={headingStyle}
                className={`flex-1 min-w-0 font-semibold tracking-tight bg-transparent focus:outline-none ${
                  isDarkSurface
                    ? 'text-white placeholder:text-zinc-400'
                    : 'text-zinc-900 placeholder:text-zinc-400'
                }`}
              />
              {onToggleEmojiMenu && (
                <div className="relative shrink-0">
                  <button
                    type="button"
                    onClick={() => onToggleEmojiMenu(block.id)}
                    title="Insert emoji"
                    aria-label="Insert emoji into text"
                    className={`w-6 h-6 rounded-md flex items-center justify-center cursor-pointer ${
                      isDarkSurface
                        ? 'text-zinc-300 hover:text-white hover:bg-white/10'
                        : 'text-zinc-500 hover:text-zinc-900 hover:bg-black/5'
                    }`}
                  >
                    <Smile className="w-3.5 h-3.5" />
                  </button>
                  {emojiMenuNode}
                </div>
              )}
            </div>
            <textarea
              value={block.content || ''}
              onChange={(e) => onUpdateBlock!(block.id, { content: e.target.value })}
              placeholder="Write a description, note, or brief..."
              aria-label="Text block description"
              style={textStyle}
              className={`${
                s.verticalAlign === 'center' || s.verticalAlign === 'bottom'
                  ? 'max-h-full'
                  : 'flex-1 min-h-0'
              } w-full resize-none bg-transparent focus:outline-none saasto-scrollbar ${
                isDarkSurface
                  ? 'text-zinc-200 placeholder:text-zinc-400'
                  : 'text-zinc-700 placeholder:text-zinc-400'
              }`}
            />
          </>
        ) : (
          <>
            {block.title && (
              <h2
                style={headingStyle}
                className={`font-semibold tracking-tight text-balance leading-tight ${
                  isDarkSurface ? 'text-white' : 'text-zinc-900'
                }`}
              >
                {block.title}
              </h2>
            )}
            <p
              style={textStyle}
              className={`${
                s.verticalAlign === 'center' || s.verticalAlign === 'bottom'
                  ? 'max-h-full'
                  : 'flex-1 min-h-0'
              } overflow-y-auto saasto-scrollbar whitespace-pre-wrap ${
                isDarkSurface ? 'text-zinc-200' : 'text-zinc-700'
              }`}
            >
              {block.content}
            </p>
          </>
        )}
        {block.caption && (
          <div
            style={{
              textAlign: s.textAlign || 'left',
              borderColor: surfaceInk.divider,
              color: hasCustomSurface || s.bgMode === 'dark' ? surfaceInk.muted : undefined,
            }}
            className="pt-2 border-t text-[11px] font-mono tabular-nums truncate text-zinc-400"
          >
            {block.caption}
          </div>
        )}
      </div>
    );
  }

  if (block.type === 'emoji') {
    const pxSize =
      s.emojiPixelSize ??
      (block.emojiSize === 'md' ? 40 : block.emojiSize === 'lg' ? 56 : 72);
    const backdrop = s.emojiBackdrop || 'none';
    const backdropBg = s.emojiBackdropColor || '#FFF1F2';

    const backdropStyle: React.CSSProperties =
      backdrop === 'circle'
        ? {
            backgroundColor: backdropBg,
            borderRadius: '9999px',
            padding: Math.max(12, Math.round(pxSize * 0.28)),
          }
        : backdrop === 'rounded'
        ? {
            backgroundColor: backdropBg,
            borderRadius: 18,
            padding: Math.max(12, Math.round(pxSize * 0.24)),
          }
        : backdrop === 'square'
        ? {
            backgroundColor: backdropBg,
            borderRadius: 6,
            padding: Math.max(12, Math.round(pxSize * 0.24)),
          }
        : backdrop === 'glow'
        ? {
            background: `radial-gradient(circle, ${backdropBg} 0%, transparent 72%)`,
            borderRadius: '9999px',
            padding: Math.max(16, Math.round(pxSize * 0.34)),
          }
        : {};

    return (
      <div className="relative h-full flex flex-col items-center justify-center p-4 gap-2">
        <button
          type="button"
          disabled={!interactive || !onToggleEmojiMenu}
          onClick={() => onToggleEmojiMenu?.(block.id)}
          title={interactive ? 'Change emoji' : block.caption || 'Emoji'}
          style={{
            ...backdropStyle,
            fontSize: pxSize,
            lineHeight: 1.05,
            transform:
              s.flipX || s.flipY
                ? `scale(${s.flipX ? -1 : 1}, ${s.flipY ? -1 : 1})`
                : undefined,
          }}
          className={`select-none transition-transform tracking-wide text-center ${
            interactive && onToggleEmojiMenu ? 'hover:scale-105 cursor-pointer' : 'cursor-default'
          }`}
        >
          {block.emoji || '🎯'}
        </button>

        {interactive ? (
          <input
            type="text"
            value={block.caption || ''}
            onChange={(e) => onUpdateBlock!(block.id, { caption: e.target.value })}
            placeholder="Caption"
            aria-label="Emoji caption"
            style={{
              color:
                s.textColor ||
                (s.bgMode === 'custom' || s.bgMode === 'dark' ? surfaceInk.muted : undefined),
            }}
            className={`w-full text-center text-xs bg-transparent placeholder:text-zinc-400 focus:outline-none ${
              surfaceInk.isDark ? 'text-zinc-300' : 'text-zinc-600'
            }`}
          />
        ) : (
          block.caption && (
            <span
              style={{
                color:
                  s.textColor ||
                  (s.bgMode === 'custom' || s.bgMode === 'dark' ? surfaceInk.muted : undefined),
              }}
              className={`text-xs text-center truncate max-w-full ${
                surfaceInk.isDark ? 'text-zinc-300' : 'text-zinc-600'
              }`}
            >
              {block.caption}
            </span>
          )
        )}

        {emojiMenuNode}
      </div>
    );
  }

  if (block.type === 'sticker') {
    const variant = s.stickerVariant || 'ticket';
    const accent = s.stickerAccent || '#FF2469';
    const meta = s.stickerMeta || '';
    const accentDark = isHexColorDark(accent);
    const stubInk = contrastInkForHex(accent);
    // Keep accent label legible on both dark & light card backgrounds
    const safeAccentText =
      surfaceInk.isDark && accentDark
        ? '#F4F4F5'
        : !surfaceInk.isDark && !accentDark
        ? '#18181B'
        : accent;

    if (variant === 'ticket') {
      return (
        <div
          className="h-full flex items-stretch overflow-hidden bg-white dark:bg-[#0D0D12] border border-zinc-200 dark:border-white/14"
          style={{ borderRadius: s.borderRadius ?? 14 }}
        >
          <div
            className="w-14 shrink-0 flex flex-col items-center justify-center gap-1 relative"
            style={{ backgroundColor: accent, color: stubInk }}
          >
            <span className="text-2xl leading-none">{block.emoji || '🎟️'}</span>
            <span
              aria-hidden="true"
              style={{ borderColor: accentDark ? 'rgba(255,255,255,0.55)' : 'rgba(24,24,27,0.35)' }}
              className="absolute right-0 top-2 bottom-2 border-r border-dashed"
            />
          </div>
          <div className="flex-1 min-w-0 p-3 flex flex-col justify-between gap-1">
            <div className="min-h-0">
              {meta && (
                <div
                  className="text-[10px] font-mono font-semibold tracking-wider truncate"
                  style={{ color: safeAccentText }}
                >
                  {meta}
                </div>
              )}
              <div className="text-sm font-semibold text-zinc-900 dark:text-white truncate mt-0.5">
                {block.title || 'Ticket Title'}
              </div>
              {block.content && (
                <p className="text-xs text-zinc-500 dark:text-zinc-400 line-clamp-2 mt-0.5">
                  {block.content}
                </p>
              )}
            </div>
            <div className="flex items-center justify-between text-[10px] font-mono text-zinc-400">
              <span>{block.caption || 'Workspace Pass'}</span>
              <span className="tabular-nums">#{block.id.slice(-4).toUpperCase()}</span>
            </div>
          </div>
        </div>
      );
    }

    if (variant === 'badge') {
      return (
        <div
          className="h-full w-full flex items-center justify-center gap-3 px-4 py-3 border"
          style={{
            borderRadius: s.borderRadius ?? 16,
            backgroundColor: `${accent}16`,
            borderColor: `${accent}48`,
          }}
        >
          <span
            className="w-10 h-10 rounded-xl flex items-center justify-center text-xl shrink-0"
            style={{ backgroundColor: `${accent}24` }}
          >
            {block.emoji || '✅'}
          </span>
          <div className="min-w-0 flex-1">
            {meta && (
              <div
                className="text-[10px] font-mono font-semibold truncate"
                style={{ color: safeAccentText }}
              >
                {meta}
              </div>
            )}
            <div className="text-sm font-semibold text-zinc-900 dark:text-white truncate">
              {block.title || 'Highlight'}
            </div>
            {block.content && (
              <div className="text-xs text-zinc-600 dark:text-zinc-300 truncate">
                {block.content}
              </div>
            )}
          </div>
        </div>
      );
    }

    if (variant === 'quote') {
      return (
        <div
          className="h-full flex flex-col justify-between p-4 border border-zinc-200 dark:border-white/12 bg-zinc-50/90 dark:bg-[#0D0D12]"
          style={{ borderRadius: s.borderRadius ?? 14 }}
        >
          <div className="text-3xl leading-none font-serif" style={{ color: safeAccentText }}>
            {block.emoji || '“'}
          </div>
          <p className="text-sm font-medium leading-relaxed text-zinc-900 dark:text-white italic line-clamp-4">
            {block.content || 'Add a memorable pull quote or guiding note.'}
          </p>
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-200/70 dark:border-white/8 text-[11px] text-zinc-500 dark:text-zinc-400">
            <span className="font-medium truncate">{block.title || 'Direction'}</span>
            {meta && <span className="font-mono shrink-0">{meta}</span>}
          </div>
        </div>
      );
    }

    // note variant
    return (
      <div
        className="h-full flex flex-col justify-between p-4 border"
        style={{
          borderRadius: s.borderRadius ?? 12,
          backgroundColor: `${accent}18`,
          borderColor: `${accent}42`,
        }}
      >
        <div className="space-y-1.5 min-h-0">
          <div className="flex items-center gap-2">
            <span className="text-lg leading-none shrink-0">{block.emoji || '📌'}</span>
            <span className="text-sm font-semibold text-zinc-900 dark:text-white truncate">
              {block.title || 'Pinned note'}
            </span>
          </div>
          {block.content && (
            <p className="text-xs leading-relaxed text-zinc-700 dark:text-zinc-200 line-clamp-5">
              {block.content}
            </p>
          )}
        </div>
        {meta && (
          <div className="text-[10px] font-mono pt-2" style={{ color: safeAccentText }}>
            {meta}
          </div>
        )}
      </div>
    );
  }

  if (block.type === 'insight') {
    const widgetId: InsightsWidgetId = block.widgetId || 'pipeline';
    const meta = WIDGET_CATALOG.find((w) => w.id === widgetId) || WIDGET_CATALOG[0];
    const Icon = meta.icon;
    const showHeader = s.showInsightHeader !== false;
    const showKind = s.showInsightKind !== false;
    const pad = s.padding ?? 12;

    return (
      <div className="h-full flex flex-col min-h-0">
        {showHeader && (
          <div className="px-3 py-2 border-b border-zinc-100 dark:border-white/8 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <Icon className="w-3.5 h-3.5 text-[#FF2469] shrink-0" />
              {interactive ? (
                <select
                  value={widgetId}
                  onChange={(e) => {
                    const nextId = e.target.value as InsightsWidgetId;
                    const nextMeta = WIDGET_CATALOG.find((w) => w.id === nextId);
                    onUpdateBlock!(block.id, {
                      widgetId: nextId,
                      title: nextMeta?.title || 'Insight Visual',
                    });
                  }}
                  aria-label="Insight visual preset"
                  className="text-xs font-medium bg-transparent text-zinc-900 dark:text-white focus:outline-none cursor-pointer truncate max-w-[210px]"
                >
                  {WIDGET_CATALOG.map((w) => (
                    <option key={w.id} value={w.id} className="dark:bg-[#0B0B0E]">
                      {w.title}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="text-xs font-semibold text-zinc-900 dark:text-white truncate">
                  {block.title || meta.title}
                </span>
              )}
            </div>
            {showKind && (
              <span className="text-[10px] font-mono text-zinc-400 shrink-0">{meta.kind}</span>
            )}
          </div>
        )}
        <div
          className="flex-1 min-h-0 overflow-auto saasto-scrollbar"
          style={{ padding: pad }}
        >
          <Suspense fallback={<div className="h-full min-h-[140px] rounded-lg bg-zinc-100/70 dark:bg-white/[0.03] animate-pulse" />}>
            <InsightsWidgetBody id={widgetId} ctx={insightsCtx} />
          </Suspense>
        </div>
      </div>
    );
  }

  if (block.type === 'code') {
    const palette = CODE_THEMES[s.codeTheme || 'obsidian'] || CODE_THEMES.obsidian;
    const showHeader = s.showHeader !== false;
    const showLineNumbers = s.showLineNumbers !== false;
    const showCopy = s.showCopyButton !== false;
    const showLanguage = s.showLanguage !== false;
    const wordWrap = Boolean(s.wordWrap);
    const fontSize = s.fontSize ?? 12;
    const lineHeight = s.lineHeight ?? 1.55;
    const lines = (block.content || '').split('\n');

    return (
      <div
        className="h-full flex flex-col min-h-0 overflow-hidden"
        style={{
          backgroundColor: palette.bg,
          color: palette.text,
          borderRadius: Math.max(0, (s.borderRadius ?? 12) - 1),
        }}
      >
        {showHeader && (
          <div
            className="px-3 py-2 flex items-center justify-between gap-2 shrink-0"
            style={{
              backgroundColor: palette.headerBg,
              borderBottom: `1px solid ${palette.border}`,
            }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <Code2 className="w-3.5 h-3.5 shrink-0" style={{ color: palette.muted }} />
              {interactive ? (
                <input
                  type="text"
                  value={block.title || ''}
                  onChange={(e) => onUpdateBlock!(block.id, { title: e.target.value })}
                  placeholder="Snippet title"
                  aria-label="Code block title"
                  style={{ color: palette.text }}
                  className="min-w-0 w-36 text-xs font-medium bg-transparent focus:outline-none truncate"
                />
              ) : (
                <span className="text-xs font-medium truncate" style={{ color: palette.text }}>
                  {block.title || 'Code'}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {showLanguage &&
                (interactive ? (
                  <select
                    value={block.language || 'json'}
                    onChange={(e) => onUpdateBlock!(block.id, { language: e.target.value })}
                    aria-label="Code language"
                    style={{
                      color: palette.muted,
                      backgroundColor: 'rgba(128,128,128,0.14)',
                    }}
                    className="font-mono text-[10px] rounded px-1.5 py-0.5 focus:outline-none cursor-pointer"
                  >
                    {CODE_LANGUAGES.map((lang) => (
                      <option key={lang} value={lang} className="bg-zinc-900 text-white">
                        {lang}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="font-mono text-[10px]" style={{ color: palette.muted }}>
                    {block.language || 'code'}
                  </span>
                ))}
              {showCopy && onCopyCode && !isPreview && (
                <button
                  type="button"
                  onClick={() => onCopyCode(block)}
                  title="Copy code"
                  aria-label="Copy code"
                  style={{ color: palette.muted }}
                  className="w-6 h-6 rounded flex items-center justify-center hover:bg-white/10 cursor-pointer"
                >
                  {copiedId === block.id ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              )}
            </div>
          </div>
        )}

        {interactive ? (
          <textarea
            value={block.content || ''}
            onChange={(e) => onUpdateBlock!(block.id, { content: e.target.value })}
            spellCheck={false}
            aria-label="Code content"
            style={{
              backgroundColor: palette.bg,
              color: palette.text,
              fontSize,
              lineHeight,
              whiteSpace: wordWrap ? 'pre-wrap' : 'pre',
            }}
            className="flex-1 min-h-0 w-full resize-none p-3.5 font-mono focus:outline-none saasto-scrollbar"
          />
        ) : (
          <pre
            style={{
              backgroundColor: palette.bg,
              color: palette.text,
              fontSize,
              lineHeight,
              whiteSpace: wordWrap ? 'pre-wrap' : 'pre',
              wordBreak: wordWrap ? 'break-word' : 'normal',
            }}
            className="flex-1 min-h-0 overflow-auto p-3.5 font-mono saasto-scrollbar"
          >
            <code>
              {lines.map((line, i) => (
                <div key={i} className="flex">
                  {showLineNumbers && (
                    <span
                      className="select-none pr-3 text-right shrink-0 tabular-nums"
                      style={{
                        color: palette.lineNum,
                        minWidth: lines.length >= 10 ? 28 : 20,
                      }}
                    >
                      {i + 1}
                    </span>
                  )}
                  <span className="flex-1 min-w-0">
                    <CodeLineTokens line={line} palette={palette} />
                  </span>
                </div>
              ))}
            </code>
          </pre>
        )}
      </div>
    );
  }

  if (block.type === 'visual') {
    const validSrc = isRenderableMediaUrl(block.imageUrl);
    const showVideo = validSrc && (block.mediaKind === 'video' || isVideoUrl(block.imageUrl));
    const fit = s.imageFit || block.imageFit || 'cover';
    const filterCss = resolveMediaFilterCss(s);
    const opacity = s.opacity ?? 1;
    const frame = s.frameStyle || 'clean';
    const mediaFlip =
      s.flipX || s.flipY ? `scale(${s.flipX ? -1 : 1}, ${s.flipY ? -1 : 1})` : undefined;
    // Polaroid always uses an authentic crisp white print border + dark ink in both light & dark modes
    const framePad =
      frame === 'polaroid'
        ? 'p-3 pb-3 bg-white text-zinc-800'
        : frame === 'editorial'
        ? 'p-2'
        : '';

    return (
      <div className={`h-full flex flex-col min-h-0 ${framePad}`}>
        <div
          className={`relative flex-1 min-h-0 bg-zinc-100 dark:bg-[#0D0D12] overflow-hidden ${
            frame === 'editorial' ? 'rounded-lg' : ''
          }`}
        >
          {showVideo ? (
            <video
              src={block.imageUrl}
              controls={s.videoControls !== false}
              autoPlay={Boolean(s.videoAutoplay)}
              loop={Boolean(s.videoLoop)}
              muted={s.videoMuted !== false}
              playsInline
              style={{
                filter: filterCss !== 'none' ? filterCss : undefined,
                opacity,
                objectFit: fit,
                transform: mediaFlip,
              }}
              className="w-full h-full bg-black"
            />
          ) : validSrc ? (
            <div
              className="w-full h-full"
              style={{
                filter: filterCss !== 'none' ? filterCss : undefined,
                opacity,
                transform: mediaFlip,
              }}
            >
              <SmartImage
                src={block.imageUrl!}
                alt={block.altText || block.caption || block.title || 'Home visual'}
                fit={fit === 'fill' ? 'cover' : fit}
                className="w-full h-full"
              />
            </div>
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center gap-2 p-4 text-center text-zinc-400">
              <ImageIcon className="w-6 h-6 opacity-60" />
              <span className="text-xs">
                Drop PNG, JPG, WebP, GIF, SVG, AVIF, BMP, or MP4/WebM
              </span>
              {interactive && onTriggerUpload && (
                <button
                  type="button"
                  onClick={() => onTriggerUpload(block.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-medium cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Import media
                </button>
              )}
            </div>
          )}

          {interactive && validSrc && onTriggerUpload && (
            <div className="absolute top-2 right-2 flex items-center gap-1 opacity-0 group-hover/block:opacity-100 transition-opacity">
              {!showVideo && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateBlock!(block.id, {
                      imageFit: fit === 'contain' ? 'cover' : 'contain',
                      style: { ...s, imageFit: fit === 'contain' ? 'cover' : 'contain' },
                    })
                  }
                  className="px-2 py-1 rounded-md bg-black/70 text-white text-[10px] font-medium backdrop-blur-xs cursor-pointer"
                >
                  {fit === 'contain' ? 'Fill' : 'Fit'}
                </button>
              )}
              <button
                type="button"
                onClick={() => onTriggerUpload(block.id)}
                className="px-2 py-1 rounded-md bg-black/70 text-white text-[10px] font-medium backdrop-blur-xs cursor-pointer inline-flex items-center gap-1"
              >
                <Upload className="w-3 h-3" />
                Replace
              </button>
            </div>
          )}
        </div>

        {frame !== 'minimal' && (interactive || block.caption) ? (
          <div
            style={
              frame !== 'polaroid'
                ? { borderColor: surfaceInk.divider }
                : undefined
            }
            className={`px-3 py-2 space-y-1.5 shrink-0 ${
              frame === 'polaroid'
                ? 'pt-2.5 pb-1 px-1 text-zinc-700'
                : 'border-t'
            }`}
          >
            {interactive ? (
              <input
                type="text"
                value={block.caption || ''}
                onChange={(e) => onUpdateBlock!(block.id, { caption: e.target.value })}
                placeholder="Caption"
                aria-label="Visual caption"
                style={
                  frame !== 'polaroid' && (s.bgMode === 'custom' || s.bgMode === 'dark')
                    ? { color: surfaceInk.muted }
                    : undefined
                }
                className={`w-full text-xs bg-transparent placeholder:text-zinc-400 focus:outline-none ${
                  frame === 'polaroid'
                    ? 'text-center font-serif italic text-zinc-700'
                    : surfaceInk.isDark
                    ? 'text-zinc-300'
                    : 'text-zinc-700'
                }`}
              />
            ) : (
              <div
                style={
                  frame !== 'polaroid' && (s.bgMode === 'custom' || s.bgMode === 'dark')
                    ? { color: surfaceInk.muted }
                    : undefined
                }
                className={`text-xs truncate ${
                  frame === 'polaroid'
                    ? 'text-center font-serif italic text-zinc-700'
                    : surfaceInk.isDark
                    ? 'text-zinc-300'
                    : 'text-zinc-600'
                }`}
              >
                {block.caption}
              </div>
            )}
          </div>
        ) : null}
      </div>
    );
  }

  if (block.type === 'item') {
    const node = block.refKind === 'node' ? nodeMap.get(block.refId || '') : undefined;
    const col = block.refKind === 'collection' ? colMap.get(block.refId || '') : undefined;
    const priceStr = node ? formatPriceDisplay(node.price, node.currency) : '';

    if (!node && !col) {
      return (
        <div className="h-full flex flex-col items-center justify-center gap-2 p-4 text-center">
          <span className="text-xs text-zinc-400">Select a page, folder, or item to embed.</span>
          {interactive && onOpenItemPicker && (
            <button
              type="button"
              onClick={() => onOpenItemPicker(block.id)}
              className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-white/12 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-white/5 cursor-pointer"
            >
              Choose from Space
            </button>
          )}
        </div>
      );
    }

    if (col) {
      const isPage = col.kind === 'page';
      return (
        <div className="h-full flex flex-col justify-between p-4 gap-3 min-h-0">
          <div className="space-y-1.5 min-h-0">
            <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-400">
              <span className="inline-flex items-center gap-1.5">
                {isPage ? (
                  <FileText className="w-3.5 h-3.5" />
                ) : (
                  <FolderOpen className="w-3.5 h-3.5" />
                )}
                {isPage ? 'Page' : 'Folder'}
                {col.occasion ? ` · ${col.occasion}` : ''}
              </span>
              {interactive && onOpenItemPicker && (
                <button
                  type="button"
                  onClick={() => onOpenItemPicker(block.id)}
                  className="text-[10px] font-medium text-[#E11D58] dark:text-[#FF4081] hover:underline cursor-pointer"
                >
                  Change
                </button>
              )}
            </div>
            <div className="text-sm font-semibold text-zinc-900 dark:text-white truncate">
              {col.title}
            </div>
            {col.description && (
              <p className="text-xs text-zinc-500 dark:text-zinc-400 line-clamp-3">
                {col.description}
              </p>
            )}
          </div>
          <div className="flex items-center justify-between pt-2 border-t border-zinc-100 dark:border-white/8 text-[11px] text-zinc-400">
            <span className="font-mono tabular-nums">
              {nodes.filter((n) => n.collectionId === col.id).length} items
            </span>
            {onOpenFolder && !isPreview && (
              <button
                type="button"
                onClick={() => onOpenFolder(col.id)}
                className="inline-flex items-center gap-1 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:text-[#FF2469] cursor-pointer"
              >
                Open
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      );
    }

    return (
      <div className="h-full flex flex-col justify-between p-4 gap-3 min-h-0">
        <div className="flex items-start gap-3 min-h-0">
          {node!.imageUrl && isSafeHttpUrl(node!.imageUrl) && (
            <div className="w-16 h-16 rounded-lg overflow-hidden bg-zinc-100 dark:bg-[#121216] shrink-0">
              <SmartImage src={node!.imageUrl} alt={node!.title} className="w-full h-full" />
            </div>
          )}
          <div className="flex-1 min-w-0 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] text-zinc-400 min-w-0">
                <NodeTypeLabel nodeType={node!.nodeType} iconOnly />
                <span className="truncate font-mono">{node!.source || 'Loop item'}</span>
              </div>
              {interactive && onOpenItemPicker && (
                <button
                  type="button"
                  onClick={() => onOpenItemPicker(block.id)}
                  className="text-[10px] font-medium text-[#E11D58] dark:text-[#FF4081] hover:underline cursor-pointer shrink-0"
                >
                  Change
                </button>
              )}
            </div>
            <div className="text-sm font-semibold text-zinc-900 dark:text-white line-clamp-2">
              {node!.title}
            </div>
            {node!.notes && (
              <p className="text-xs text-zinc-500 dark:text-zinc-400 line-clamp-2">
                {node!.notes}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-zinc-100 dark:border-white/8 text-[11px] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <DecisionStatusLabel status={node!.decisionStatus} />
            {priceStr && (
              <span className="font-mono font-semibold text-zinc-900 dark:text-white tabular-nums">
                {priceStr}
              </span>
            )}
          </div>
          {onOpenNode && !isPreview && (
            <button
              type="button"
              onClick={() => onOpenNode(node!.id)}
              className="inline-flex items-center gap-1 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:text-[#FF2469] cursor-pointer shrink-0"
            >
              Open
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    );
  }

  if (block.type === 'live_chat') {
    return (
      <HomeLiveChatBody
        spaceId={spaceId}
        channels={channels}
        selectedChannelId={block.channelId || channels[0]?.id || ''}
        channelMessagesByKey={channelMessagesByKey}
        currentUserId={currentUserId}
        showHeader={s.showChatHeader !== false}
        showComposer={s.showChatComposer !== false}
        showReactions={s.showChatReactions !== false}
        isDemo={isDemo}
        canEdit={canEdit}
        editMode={editMode}
        isPreview={isPreview}
        onChangeChannelId={
          interactive ? (nextId) => onUpdateBlock!(block.id, { channelId: nextId }) : undefined
        }
        onOpenMessages={onOpenMessages}
        onSendChannelMessage={onSendChannelMessage}
      />
    );
  }

  return (
    <HomeConversationBody
      spaceId={spaceId}
      nodes={nodes}
      selectedNodeId={block.refId || nodes[0]?.id || ''}
      messagesByNode={messagesByNode}
      isDemo={isDemo}
      canEdit={canEdit}
      editMode={editMode}
      isPreview={isPreview}
      onChangeNodeId={
        interactive ? (nextId) => onUpdateBlock!(block.id, { refId: nextId }) : undefined
      }
      onOpenNode={onOpenNode}
      onPostMessage={onPostMessage}
    />
  );
}
