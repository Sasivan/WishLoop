import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  FileText,
  Filter,
  Folder,
  FolderOpen,
  FolderTree,
  Globe,
  Hash,
  Image as ImageIcon,
  MessageSquare,
  Palette,
  PanelRight,
  Pencil,
  Plus,
  Reply,
  Search,
  Send,
  Smile,
  Trash2,
  User as UserIcon,
  Users,
  X,
} from 'lucide-react';
import { getUserPublicProfile } from '../../services/wishloopService';
import type {
  ChatChannel,
  ChatMessage,
  ChatMessageKind,
  CollectionItem,
  DirectChat,
  FriendRecord,
  LoopNode,
  ProfileTarget,
  Space,
  SpaceMember,
  UserPublicProfile,
} from '../../types/wishloop';
import {
  sortItemsWithState,
  type SortFieldOption,
  type SortState,
} from '../../utils/sortEngine';
import { formatPriceDisplay, isSafeHttpUrl } from '../../utils/urlSafety';
import { EMOJI_CATEGORIES } from '../home/homeCanvasTypes';
import { SmartImage } from '../SmartImage';
import { SortControlButton } from '../ui/SortControlButton';
import { UserAvatar } from '../ui/UserAvatar';
import {
  CHAT_ACCENTS,
  MessageTextContent,
  StaticCodeBlock,
  getChatBackdropStyle,
  loadChatStylePrefs,
  loadRecentEmojis,
  pushRecentEmoji,
  saveChatStylePrefs,
  type ChatAccentOption,
  type ChatBackdropOption,
  type ChatDensityOption,
  type ChatLayoutOption,
  type ChatStylePrefs,
} from './chatThemeAndCode';

export interface MessagesPageProps {
  space: Space;
  members: SpaceMember[];
  friends: FriendRecord[];
  nodes: LoopNode[];
  collections: CollectionItem[];
  currentUserId: string;
  currentUserName: string;
  canEditChannels: boolean;
  isOwner: boolean;
  channels: ChatChannel[];
  directChats: DirectChat[];
  activeTarget: { kind: 'channel' | 'dm'; id: string };
  messages: ChatMessage[];
  onSelectTarget: (target: { kind: 'channel' | 'dm'; id: string }) => void;
  onCreateChannel: (name: string, description: string) => Promise<void>;
  onStartDirectChat: (peer: { uid: string; displayName: string; photoUrl?: string }) => Promise<void>;
  onSendMessage: (payload: {
    body: string;
    messageKind: ChatMessageKind;
    codeLanguage?: string;
    attachmentTitle?: string;
    attachmentUrl?: string;
    attachmentRefId?: string;
    attachmentRefKind?: '' | 'node' | 'collection';
    replyTo?: ChatMessage | null;
  }) => Promise<void>;
  onEditMessage: (msg: ChatMessage, nextBody: string) => Promise<void>;
  onDeleteMessage: (msg: ChatMessage) => Promise<void>;
  onToggleReaction: (msg: ChatMessage, emoji: string) => Promise<void>;
  onTogglePin?: (msg: ChatMessage) => Promise<void>;
  onOpenNode: (nodeId: string) => void;
  onOpenFolder: (collectionId: string) => void;
  onOpenProfile?: (target: ProfileTarget) => void;
  isDemo?: boolean;
}

const QUICK_REACTIONS = ['👍', '❤️', '🔥', '✅', '👀', '🎯'];

const MSG_SORT_FIELDS: readonly SortFieldOption<'date' | 'author'>[] = [
  { id: 'date', label: 'Date', type: 'date' },
  { id: 'author', label: 'Sender', type: 'text' },
];

type DraftAttachment = {
  kind: 'node' | 'collection';
  id: string;
  title: string;
  subtitle: string;
  url?: string;
};

function initials(name: string): string {
  const parts = (name || '?').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formatTime(ts?: { toDate?: () => Date } | null): string {
  try {
    if (!ts || typeof ts.toDate !== 'function') return '';
    return ts.toDate().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function getMs(ts?: { toMillis?: () => number; toDate?: () => Date } | null): number {
  try {
    if (!ts) return 0;
    if (typeof ts.toMillis === 'function') return ts.toMillis();
    if (typeof ts.toDate === 'function') return ts.toDate().getTime();
    return 0;
  } catch {
    return 0;
  }
}

function formatDateHeading(ts?: { toDate?: () => Date } | null): string {
  try {
    if (!ts || typeof ts.toDate !== 'function') return 'Today';
    const d = ts.toDate();
    const now = new Date();
    const sameDay =
      d.getFullYear() === now.getFullYear() &&
      d.getMonth() === now.getMonth() &&
      d.getDate() === now.getDate();
    if (sameDay) return 'Today';
    const yest = new Date(now);
    yest.setDate(now.getDate() - 1);
    const isYest =
      d.getFullYear() === yest.getFullYear() &&
      d.getMonth() === yest.getMonth() &&
      d.getDate() === yest.getDate();
    if (isYest) return 'Yesterday';
    return d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
  } catch {
    return 'Today';
  }
}

function CompactAvatar({
  name,
  photoUrl,
  size = 'md',
}: {
  name: string;
  photoUrl?: string;
  size?: 'sm' | 'md';
}) {
  return <UserAvatar name={name} photoUrl={photoUrl} size={size === 'sm' ? 'xs' : 'md'} />;
}

function peerForDirectChat(chat: DirectChat, currentUserId: string) {
  const isA = chat.uidA === currentUserId;
  return {
    uid: isA ? chat.uidB : chat.uidA,
    displayName: isA ? chat.nameB : chat.nameA,
    photoUrl: isA ? chat.photoB : chat.photoA,
  };
}

export function MessagesPage({
  space,
  members,
  friends,
  nodes,
  collections,
  currentUserId,
  currentUserName,
  canEditChannels,
  isOwner,
  channels,
  directChats,
  activeTarget,
  messages,
  onSelectTarget,
  onCreateChannel,
  onStartDirectChat,
  onSendMessage,
  onEditMessage,
  onDeleteMessage,
  onToggleReaction,
  onTogglePin: _onTogglePin,
  onOpenNode,
  onOpenFolder,
  onOpenProfile,
  isDemo = false,
}: MessagesPageProps) {
  // Style & theme preferences (persisted locally)
  const [stylePrefs, setStylePrefs] = useState<ChatStylePrefs>(() => loadChatStylePrefs());
  const [recentEmojis, setRecentEmojis] = useState<string[]>(() => loadRecentEmojis());

  const accentTheme = CHAT_ACCENTS[stylePrefs.accent];
  const isBubbles = stylePrefs.layout === 'bubbles';
  const isCompactDensity = stylePrefs.density === 'compact';

  useEffect(() => {
    saveChatStylePrefs(stylePrefs);
  }, [stylePrefs]);

  // Navigation / filter / drawer state
  const [sidebarQuery, setSidebarQuery] = useState('');
  const [chatSearch, setChatSearch] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [filterTab, setFilterTab] = useState<'all' | 'items' | 'images'>('all');
  const [filterOpen, setFilterOpen] = useState(false);
  const [msgSortState, setMsgSortState] = useState<SortState<'date' | 'author'>>({
    field: 'date',
    direction: 'default',
  });
  const [styleOpen, setStyleOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [drawerTab, setDrawerTab] = useState<'members' | 'tree'>('members');
  const [profilePeer, setProfilePeer] = useState<{
    uid: string;
    displayName: string;
    photoUrl?: string;
    role?: string;
    username?: string;
  } | null>(null);
  const [profileTab, setProfileTab] = useState<'profile' | 'media' | 'shared'>('profile');
  const [peerDetails, setPeerDetails] = useState<Partial<UserPublicProfile> | null>(null);
  const [peerDetailsLoading, setPeerDetailsLoading] = useState(false);
  const [treeQuery, setTreeQuery] = useState('');
  const [collapsedTreeFolders, setCollapsedTreeFolders] = useState<Record<string, boolean>>({});

  // Create channel modal
  const [newChannelOpen, setNewChannelOpen] = useState(false);
  const [newChannelName, setNewChannelName] = useState('');
  const [newChannelDesc, setNewChannelDesc] = useState('');
  const [creatingChannel, setCreatingChannel] = useState(false);

  // Composer state
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [composerKind, setComposerKind] = useState<ChatMessageKind>('text');
  const [codeLang, setCodeLang] = useState<string>('ts');
  const [codeTitle, setCodeTitle] = useState<string>('');
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [draftAttachment, setDraftAttachment] = useState<DraftAttachment | null>(null);

  // Popovers (mutually exclusive & toggleable)
  const [itemPickerOpen, setItemPickerOpen] = useState(false);
  const [itemPickerTab, setItemPickerTab] = useState<'all' | 'folders' | 'sites'>('all');
  const [itemPickerQuery, setItemPickerQuery] = useState('');
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [emojiTab, setEmojiTab] = useState<'recent' | number>('recent');
  const [emojiQuery, setEmojiQuery] = useState('');
  const [reactMenuMsgId, setReactMenuMsgId] = useState<string | null>(null);
  const [reactFullEmojiMsgId, setReactFullEmojiMsgId] = useState<string | null>(null);

  // Reply & edit state
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingBody, setEditingBody] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const timelineEndRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const composerPopoverAreaRef = useRef<HTMLDivElement | null>(null);
  const stylePopoverRef = useRef<HTMLDivElement | null>(null);
  const filterPopoverRef = useRef<HTMLDivElement | null>(null);

  const closeAllPopovers = () => {
    setEmojiOpen(false);
    setItemPickerOpen(false);
    setStyleOpen(false);
    setFilterOpen(false);
    setReactMenuMsgId(null);
    setReactFullEmojiMsgId(null);
  };

  useEffect(() => {
    timelineEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, activeTarget.kind, activeTarget.id]);

  useEffect(() => {
    setReplyTo(null);
    setEditingMsgId(null);
    setReactMenuMsgId(null);
    setReactFullEmojiMsgId(null);
    setChatSearch('');
    setSearchOpen(false);
    setFilterTab('all');
    setSendError('');
    setDraftAttachment(null);
  }, [activeTarget.kind, activeTarget.id]);

  useEffect(() => {
    if (!profilePeer) {
      setPeerDetails(null);
      setPeerDetailsLoading(false);
      return;
    }
    setProfileTab('profile');
    if (isDemo) {
      setPeerDetails(null);
      setPeerDetailsLoading(false);
      return;
    }
    let cancelled = false;
    setPeerDetailsLoading(true);
    void getUserPublicProfile(profilePeer.uid)
      .then((res) => {
        if (!cancelled) setPeerDetails(res);
      })
      .catch(() => {
        if (!cancelled) setPeerDetails(null);
      })
      .finally(() => {
        if (!cancelled) setPeerDetailsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [profilePeer, isDemo]);

  useEffect(() => {
    if (searchOpen) {
      window.setTimeout(() => searchInputRef.current?.focus(), 0);
    }
  }, [searchOpen]);

  // Global outside-click & Escape handling for all popovers and inline search
  useEffect(() => {
    const anyOpen =
      emojiOpen ||
      itemPickerOpen ||
      styleOpen ||
      filterOpen ||
      Boolean(reactMenuMsgId) ||
      Boolean(reactFullEmojiMsgId);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (anyOpen) {
        closeAllPopovers();
      } else if (searchOpen) {
        setSearchOpen(false);
        setChatSearch('');
      } else if (editingMsgId) {
        setEditingMsgId(null);
      } else if (replyTo) {
        setReplyTo(null);
      }
    };

    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        (emojiOpen || itemPickerOpen) &&
        composerPopoverAreaRef.current &&
        !composerPopoverAreaRef.current.contains(target)
      ) {
        setEmojiOpen(false);
        setItemPickerOpen(false);
      }
      if (
        styleOpen &&
        stylePopoverRef.current &&
        !stylePopoverRef.current.contains(target)
      ) {
        setStyleOpen(false);
      }
      if (
        filterOpen &&
        filterPopoverRef.current &&
        !filterPopoverRef.current.contains(target)
      ) {
        setFilterOpen(false);
      }
      if (reactMenuMsgId || reactFullEmojiMsgId) {
        const el = e.target as HTMLElement | null;
        if (!el?.closest('[data-reaction-popover="true"]')) {
          setReactMenuMsgId(null);
          setReactFullEmojiMsgId(null);
        }
      }
    };

    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [emojiOpen, itemPickerOpen, styleOpen, filterOpen, reactMenuMsgId, reactFullEmojiMsgId, searchOpen, editingMsgId, replyTo]);

  const nodeMap = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const colMap = useMemo(() => new Map(collections.map((c) => [c.id, c])), [collections]);

  const activeChannel = useMemo(
    () =>
      activeTarget.kind === 'channel'
        ? channels.find((c) => c.id === activeTarget.id) || channels[0] || null
        : null,
    [activeTarget, channels]
  );

  const activeDm = useMemo(
    () =>
      activeTarget.kind === 'dm'
        ? directChats.find((d) => d.id === activeTarget.id) || null
        : null,
    [activeTarget, directChats]
  );

  const activeDmPeer = activeDm ? peerForDirectChat(activeDm, currentUserId) : null;

  const peopleDirectory = useMemo(() => {
    const map = new Map<string, { uid: string; displayName: string; photoUrl: string; tag: string }>();
    members.forEach((m) => {
      if (m.uid === currentUserId) return;
      map.set(m.uid, {
        uid: m.uid,
        displayName: m.displayName,
        photoUrl: m.photoUrl,
        tag: m.role,
      });
    });
    friends.forEach((f) => {
      if (f.uid === currentUserId || map.has(f.uid)) return;
      map.set(f.uid, {
        uid: f.uid,
        displayName: f.displayName,
        photoUrl: f.photoUrl,
        tag: 'friend',
      });
    });
    return Array.from(map.values());
  }, [members, friends, currentUserId]);

  const filteredChannels = useMemo(() => {
    const q = sidebarQuery.trim().toLowerCase();
    return channels.filter(
      (c) => !q || c.name.toLowerCase().includes(q) || c.description.toLowerCase().includes(q)
    );
  }, [channels, sidebarQuery]);

  const filteredDms = useMemo(() => {
    const q = sidebarQuery.trim().toLowerCase();
    return directChats.filter((chat) => {
      const peer = peerForDirectChat(chat, currentUserId);
      return !q || peer.displayName.toLowerCase().includes(q);
    });
  }, [directChats, currentUserId, sidebarQuery]);

  const existingDmPeerIds = useMemo(
    () => new Set(directChats.map((c) => peerForDirectChat(c, currentUserId).uid)),
    [directChats, currentUserId]
  );

  const quickStartPeople = useMemo(() => {
    const q = sidebarQuery.trim().toLowerCase();
    return peopleDirectory.filter(
      (p) => !existingDmPeerIds.has(p.uid) && (!q || p.displayName.toLowerCase().includes(q))
    );
  }, [peopleDirectory, existingDmPeerIds, sidebarQuery]);

  const filteredMessages = useMemo(() => {
    const q = chatSearch.trim().toLowerCase();
    const list = messages.filter((m) => {
      if (filterTab === 'items' && m.messageKind !== 'item') return false;
      if (filterTab === 'images' && m.messageKind !== 'image') return false;
      if (q) {
        const hit =
          m.body.toLowerCase().includes(q) ||
          m.authorName.toLowerCase().includes(q) ||
          m.attachmentTitle.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
    return sortItemsWithState(list, msgSortState, {
      date: { type: 'date', get: (m) => m.createdAt },
      author: { type: 'text', get: (m) => m.authorName },
    });
  }, [messages, filterTab, chatSearch, msgSortState]);

  const openPersonDrawer = (person: {
    uid: string;
    displayName: string;
    photoUrl?: string;
    role?: string;
    username?: string;
  }) => {
    if (!person.uid) return;
    const mem = members.find((m) => m.uid === person.uid);
    const fr = friends.find((f) => f.uid === person.uid);
    setProfilePeer({
      uid: person.uid,
      displayName: person.displayName || mem?.displayName || fr?.displayName || 'Member',
      photoUrl: person.photoUrl || mem?.photoUrl || fr?.photoUrl || '',
      role: person.role || mem?.role || (fr ? 'friend' : ''),
      username: person.username || fr?.username || '',
    });
    setDrawerOpen(true);
  };

  const peerSharedMedia = useMemo(() => {
    if (!profilePeer) return [];
    return messages.filter(
      (m) =>
        m.authorId === profilePeer.uid &&
        m.messageKind === 'image' &&
        m.attachmentUrl &&
        isSafeHttpUrl(m.attachmentUrl)
    );
  }, [messages, profilePeer]);

  const peerSharedContent = useMemo(() => {
    if (!profilePeer) return { cols: [] as CollectionItem[], nodes: [] as LoopNode[] };
    const msgRefNodes = new Set<string>();
    const msgRefCols = new Set<string>();
    for (const m of messages) {
      if (m.authorId === profilePeer.uid && m.messageKind === 'item' && m.attachmentRefId) {
        if (m.attachmentRefKind === 'collection') msgRefCols.add(m.attachmentRefId);
        else msgRefNodes.add(m.attachmentRefId);
      }
    }
    const cols = collections.filter(
      (c) => msgRefCols.has(c.id) || c.createdBy === profilePeer.uid
    );
    const sharedNodes = nodes.filter(
      (n) => msgRefNodes.has(n.id) || n.sharerId === profilePeer.uid
    );
    return { cols, nodes: sharedNodes };
  }, [messages, collections, nodes, profilePeer]);

  const filterSpaceDatabase = (query: string, tab: 'all' | 'folders' | 'sites') => {
    const q = query.trim().toLowerCase();
    const matchingCols =
      tab === 'sites'
        ? []
        : collections.filter(
            (c) =>
              !q ||
              c.title.toLowerCase().includes(q) ||
              (c.description || '').toLowerCase().includes(q)
          );
    const matchingNodes =
      tab === 'folders'
        ? []
        : nodes.filter(
            (n) =>
              !q ||
              n.title.toLowerCase().includes(q) ||
              (n.source || '').toLowerCase().includes(q) ||
              (n.url || '').toLowerCase().includes(q)
          );
    return { cols: matchingCols, nodes: matchingNodes };
  };

  const pickerResults = useMemo(
    () => filterSpaceDatabase(itemPickerQuery, itemPickerTab),
    [collections, nodes, itemPickerQuery, itemPickerTab]
  );

  const treeData = useMemo(() => {
    const q = treeQuery.trim().toLowerCase();
    const colIdSet = new Set(collections.map((c) => c.id));
    const childCols = new Map<string, CollectionItem[]>();
    const rootCols: CollectionItem[] = [];
    for (const c of collections) {
      if (c.parentId && colIdSet.has(c.parentId) && c.parentId !== c.id) {
        const list = childCols.get(c.parentId) || [];
        list.push(c);
        childCols.set(c.parentId, list);
      } else {
        rootCols.push(c);
      }
    }

    const nodesByCol = new Map<string, LoopNode[]>();
    const unfiledNodes: LoopNode[] = [];
    for (const n of nodes) {
      if (n.collectionId && colIdSet.has(n.collectionId)) {
        const list = nodesByCol.get(n.collectionId) || [];
        list.push(n);
        nodesByCol.set(n.collectionId, list);
      } else {
        unfiledNodes.push(n);
      }
    }

    const matchesNode = (n: LoopNode) =>
      !q ||
      n.title.toLowerCase().includes(q) ||
      (n.source || '').toLowerCase().includes(q) ||
      (n.url || '').toLowerCase().includes(q);

    const hasMatchInCol = (colId: string, seen = new Set<string>()): boolean => {
      if (seen.has(colId)) return false;
      seen.add(colId);
      const col = colMap.get(colId);
      if (col && (!q || col.title.toLowerCase().includes(q))) return true;
      const directNodes = nodesByCol.get(colId) || [];
      if (directNodes.some(matchesNode)) return true;
      const subCols = childCols.get(colId) || [];
      return subCols.some((sub) => hasMatchInCol(sub.id, seen));
    };

    const byTitle = <T extends { title: string }>(a: T, b: T) =>
      a.title.localeCompare(b.title);

    rootCols.sort(byTitle);
    childCols.forEach((list) => list.sort(byTitle));
    nodesByCol.forEach((list) => list.sort(byTitle));
    unfiledNodes.sort(byTitle);

    return {
      rootCols: q ? rootCols.filter((c) => hasMatchInCol(c.id)) : rootCols,
      childCols,
      nodesByCol,
      unfiledNodes: q ? unfiledNodes.filter(matchesNode) : unfiledNodes,
      matchesNode,
      hasMatchInCol,
    };
  }, [collections, nodes, treeQuery, colMap]);

  const emojiItems = useMemo(() => {
    const q = emojiQuery.trim().toLowerCase();
    if (q) {
      return EMOJI_CATEGORIES.flatMap((cat) =>
        cat.items.filter((item) => item.name.toLowerCase().includes(q) || item.char === q)
      );
    }
    if (emojiTab === 'recent') {
      return recentEmojis.map((char) => ({ char, name: 'Recent' }));
    }
    const cat = EMOJI_CATEGORIES[emojiTab] || EMOJI_CATEGORIES[0];
    return cat.items;
  }, [emojiQuery, emojiTab, recentEmojis]);

  const patchStylePrefs = (patch: Partial<ChatStylePrefs>) => {
    setStylePrefs((prev) => ({ ...prev, ...patch }));
  };

  const handleToggleSearch = () => {
    setStyleOpen(false);
    setFilterOpen(false);
    setSearchOpen((prev) => {
      if (prev) {
        setChatSearch('');
        return false;
      }
      return true;
    });
  };

  const handleInsertEmoji = (char: string) => {
    setRecentEmojis(pushRecentEmoji(char));
    setDraft((prev) => `${prev}${char}`);
    composerRef.current?.focus();
  };

  const handleReactWithEmoji = async (msg: ChatMessage, emoji: string) => {
    setRecentEmojis(pushRecentEmoji(emoji));
    setReactMenuMsgId(null);
    setReactFullEmojiMsgId(null);
    try {
      await onToggleReaction(msg, emoji);
    } catch {
      setSendError('Could not update reaction. Please try again.');
    }
  };

  const handleSend = async () => {
    if (sending) return;
    setSendError('');

    // Validate image URL if in image mode
    if (composerKind === 'image') {
      const trimmedUrl = imageUrlInput.trim();
      if (!trimmedUrl) {
        setSendError('Paste a direct http:// or https:// image URL before sending.');
        return;
      }
      if (!isSafeHttpUrl(trimmedUrl)) {
        setSendError('Only valid http:// or https:// image links are allowed.');
        return;
      }
    }

    // If a database Folder or Site is attached as draft chip
    if (draftAttachment) {
      setSending(true);
      try {
        await onSendMessage({
          body: draft.trim() || `Shared ${draftAttachment.kind === 'collection' ? 'folder' : 'site'}: ${draftAttachment.title}`,
          messageKind: 'item',
          attachmentRefKind: draftAttachment.kind,
          attachmentRefId: draftAttachment.id,
          attachmentTitle: draftAttachment.title,
          attachmentUrl: draftAttachment.url && isSafeHttpUrl(draftAttachment.url) ? draftAttachment.url : '',
          replyTo,
        });
        setDraft('');
        setDraftAttachment(null);
        setComposerKind('text');
        setReplyTo(null);
        closeAllPopovers();
      } catch {
        setSendError('Message failed to send. Check your connection and try again.');
      } finally {
        setSending(false);
      }
      return;
    }

    const text =
      composerKind === 'image' ? draft.trim() || 'Shared an image' : draft.trim();
    if (!text) return;

    const cleanFileName =
      codeTitle.trim() || (composerKind === 'code' ? `snippet.${codeLang}` : '');

    setSending(true);
    try {
      await onSendMessage({
        body: text,
        messageKind: composerKind,
        codeLanguage: composerKind === 'code' ? codeLang : '',
        attachmentUrl: composerKind === 'image' ? imageUrlInput.trim() : '',
        attachmentTitle: composerKind === 'code' ? cleanFileName : '',
        replyTo,
      });
      setDraft('');
      setCodeTitle('');
      setImageUrlInput('');
      setComposerKind('text');
      setReplyTo(null);
      closeAllPopovers();
    } catch {
      setSendError('Message failed to send. Check your connection and try again.');
    } finally {
      setSending(false);
    }
  };

  const handleQuickSendRef = async (refItem: DraftAttachment) => {
    if (sending) return;
    setSendError('');
    setItemPickerOpen(false);
    setItemPickerQuery('');
    setSending(true);
    try {
      await onSendMessage({
        body:
          draft.trim() ||
          `Shared ${refItem.kind === 'collection' ? 'folder' : 'site'}: ${refItem.title}`,
        messageKind: 'item',
        attachmentRefKind: refItem.kind,
        attachmentRefId: refItem.id,
        attachmentTitle: refItem.title,
        attachmentUrl: refItem.url && isSafeHttpUrl(refItem.url) ? refItem.url : '',
        replyTo,
      });
      setDraft('');
      setDraftAttachment(null);
      setReplyTo(null);
    } catch {
      setSendError('Could not share that Space item right now.');
    } finally {
      setSending(false);
    }
  };

  const handleSaveEdit = async (msg: ChatMessage) => {
    if (savingEdit || !editingBody.trim()) return;
    setSavingEdit(true);
    setSendError('');
    try {
      await onEditMessage(msg, editingBody.trim());
      setEditingMsgId(null);
    } catch {
      setSendError('Could not save your edited message.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteSafe = async (msg: ChatMessage) => {
    setSendError('');
    try {
      await onDeleteMessage(msg);
    } catch {
      setSendError('Could not delete that message.');
    }
  };

  const handleCreateChannelSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newChannelName.trim() || creatingChannel) return;
    setCreatingChannel(true);
    try {
      await onCreateChannel(newChannelName.trim(), newChannelDesc.trim());
      setNewChannelName('');
      setNewChannelDesc('');
      setNewChannelOpen(false);
    } catch {
      setSendError('Could not create channel.');
    } finally {
      setCreatingChannel(false);
    }
  };

  const headerTitle = activeDmPeer
    ? activeDmPeer.displayName
    : activeChannel
    ? activeChannel.name
    : 'Messages';
  const headerSubtitle = activeDmPeer
    ? 'Direct message'
    : activeChannel?.description || `Channel in ${space.name}`;

  const canSend =
    !sending &&
    (draftAttachment !== null ||
      (composerKind === 'image' ? Boolean(imageUrlInput.trim()) : Boolean(draft.trim())));

  const renderAttachmentCard = (msg: ChatMessage, onOwnBubble: boolean) => {
    const isCol = msg.attachmentRefKind === 'collection';
    const liveCol = isCol ? colMap.get(msg.attachmentRefId) : undefined;
    const liveNode = !isCol ? nodeMap.get(msg.attachmentRefId) : undefined;
    const title = liveCol?.title || liveNode?.title || msg.attachmentTitle || 'Open reference';
    const externalUrl = liveNode?.url || msg.attachmentUrl || '';
    const hasSafeExternal = isSafeHttpUrl(externalUrl);
    const priceText = liveNode ? formatPriceDisplay(liveNode.price, liveNode.currency) : '';
    const itemCount = liveCol ? nodes.filter((n) => n.collectionId === liveCol.id).length : 0;

    return (
      <div
        className={`mt-1.5 rounded-xl border p-2.5 flex flex-col gap-2 text-left max-w-xs sm:max-w-sm ${
          onOwnBubble
            ? 'bg-white/95 dark:bg-[#111116] border-white/40 text-zinc-900 dark:text-white'
            : 'bg-white dark:bg-[#101016] border-zinc-200 dark:border-white/12 text-zinc-900 dark:text-white'
        }`}
      >
        <div className="flex items-start gap-2.5 min-w-0">
          {liveNode?.imageUrl && isSafeHttpUrl(liveNode.imageUrl) ? (
            <div className="w-11 h-11 rounded-lg overflow-hidden bg-zinc-100 dark:bg-[#191922] shrink-0">
              <SmartImage src={liveNode.imageUrl} alt={title} className="w-full h-full" />
            </div>
          ) : (
            <span className="w-9 h-9 rounded-lg bg-zinc-100 dark:bg-white/8 flex items-center justify-center text-[#FF2469] shrink-0">
              {isCol ? (
                <FolderOpen className="w-4 h-4" />
              ) : hasSafeExternal ? (
                <Globe className="w-4 h-4" />
              ) : (
                <FileText className="w-4 h-4" />
              )}
            </span>
          )}

          <div className="min-w-0 flex-1">
            <div className="text-[10px] font-medium text-zinc-400 truncate">
              {isCol
                ? `${liveCol?.kind === 'page' ? 'Page' : 'Folder'} · ${itemCount} items`
                : [liveNode?.source || 'Site', priceText].filter(Boolean).join(' · ')}
            </div>
            <div className="text-xs font-semibold text-zinc-900 dark:text-white truncate mt-0.5">
              {title}
            </div>
            {liveCol?.description && (
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400 line-clamp-1 mt-0.5">
                {liveCol.description}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-zinc-100 dark:border-white/8 text-[11px]">
          <button
            type="button"
            onClick={() =>
              isCol ? onOpenFolder(msg.attachmentRefId) : onOpenNode(msg.attachmentRefId)
            }
            className="inline-flex items-center gap-1 font-medium text-zinc-700 dark:text-zinc-200 hover:text-[#FF2469] cursor-pointer whitespace-nowrap"
          >
            <span>Open in workspace</span>
            <ArrowUpRight className="w-3 h-3" />
          </button>

          {hasSafeExternal && (
            <a
              href={externalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-zinc-400 hover:text-zinc-900 dark:hover:text-white whitespace-nowrap"
            >
              <span>Visit</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="h-[calc(100vh-5.75rem)] min-h-[560px] rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#080808] overflow-hidden flex">
      {/* LEFT RAIL: Channels & Direct Messages */}
      <aside className="hidden md:flex w-60 lg:w-64 shrink-0 border-r border-zinc-200 dark:border-white/10 flex-col bg-zinc-50/55 dark:bg-[#0A0A0D]">
        <div className="px-3.5 h-13 border-b border-zinc-200 dark:border-white/10 flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-zinc-900 dark:text-white truncate">
              Messages
            </div>
            <div className="text-[10px] text-zinc-400 truncate">{space.name}</div>
          </div>
          {canEditChannels && (
            <button
              type="button"
              onClick={() => setNewChannelOpen(true)}
              title="New channel"
              aria-label="New channel"
              className="w-7 h-7 rounded-lg border border-zinc-200 dark:border-white/12 bg-white dark:bg-[#111116] flex items-center justify-center text-zinc-500 hover:text-[#FF2469] cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="p-2.5 shrink-0">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={sidebarQuery}
              onChange={(e) => setSidebarQuery(e.target.value)}
              placeholder="Find channel or person..."
              className="w-full h-8 pl-8 pr-7 rounded-lg border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#101015] text-xs text-zinc-900 dark:text-white placeholder:text-zinc-400 focus:outline-none focus:border-[#FF2469]"
            />
            {sidebarQuery && (
              <button
                type="button"
                onClick={() => setSidebarQuery('')}
                aria-label="Clear sidebar search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto saasto-scrollbar px-2 pb-3 space-y-4">
          {/* Channels */}
          <div className="space-y-0.5">
            <div className="px-2 pb-1 flex items-center justify-between text-[11px] font-medium text-zinc-400">
              <span>Channels</span>
              <span className="font-mono text-[10px] tabular-nums">{filteredChannels.length}</span>
            </div>
            {filteredChannels.map((ch) => {
              const active = activeTarget.kind === 'channel' && activeChannel?.id === ch.id;
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => onSelectTarget({ kind: 'channel', id: ch.id })}
                  className={`w-full px-2.5 py-2 rounded-lg text-left flex items-start gap-2 transition-colors cursor-pointer ${
                    active
                      ? 'bg-zinc-900 text-white dark:bg-white/12 dark:text-white'
                      : 'text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/60 dark:hover:bg-white/6'
                  }`}
                >
                  <Hash
                    className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${
                      active ? 'text-[#FF4081]' : 'text-zinc-400'
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-medium truncate">{ch.name}</div>
                    {ch.lastMessageText && (
                      <div
                        className={`text-[10px] truncate mt-0.5 ${
                          active ? 'text-zinc-300' : 'text-zinc-400'
                        }`}
                      >
                        {ch.lastMessageText}
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Direct Messages */}
          <div className="space-y-0.5 pt-2 border-t border-zinc-200/70 dark:border-white/8">
            <div className="px-2 pb-1 flex items-center justify-between text-[11px] font-medium text-zinc-400">
              <span>Direct messages</span>
              <span className="font-mono text-[10px] tabular-nums">{filteredDms.length}</span>
            </div>
            {filteredDms.map((dm) => {
              const peer = peerForDirectChat(dm, currentUserId);
              const active = activeTarget.kind === 'dm' && activeTarget.id === dm.id;
              return (
                <button
                  key={dm.id}
                  type="button"
                  onClick={() => onSelectTarget({ kind: 'dm', id: dm.id })}
                  className={`w-full px-2 py-1.5 rounded-lg text-left flex items-center gap-2 transition-colors cursor-pointer ${
                    active
                      ? 'bg-zinc-900 text-white dark:bg-white/12 dark:text-white'
                      : 'text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/60 dark:hover:bg-white/6'
                  }`}
                >
                  <CompactAvatar name={peer.displayName} photoUrl={peer.photoUrl} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-medium truncate">{peer.displayName}</div>
                    {dm.lastMessageText && (
                      <div
                        className={`text-[10px] truncate ${
                          active ? 'text-zinc-300' : 'text-zinc-400'
                        }`}
                      >
                        {dm.lastMessageText}
                      </div>
                    )}
                  </div>
                </button>
              );
            })}

            {quickStartPeople.length > 0 && (
              <div className="pt-2 space-y-0.5">
                <div className="px-2 text-[10px] text-zinc-400">Start chat</div>
                {quickStartPeople.slice(0, 6).map((person) => (
                  <button
                    key={person.uid}
                    type="button"
                    onClick={() =>
                      void onStartDirectChat({
                        uid: person.uid,
                        displayName: person.displayName,
                        photoUrl: person.photoUrl,
                      })
                    }
                    className="w-full px-2 py-1.5 rounded-lg text-left flex items-center gap-2 text-zinc-500 dark:text-zinc-400 hover:bg-zinc-200/60 dark:hover:bg-white/6 hover:text-zinc-900 dark:hover:text-white cursor-pointer transition-colors"
                  >
                    <CompactAvatar name={person.displayName} photoUrl={person.photoUrl} size="sm" />
                    <span className="text-xs truncate flex-1">{person.displayName}</span>
                    <Plus className="w-3 h-3 shrink-0 opacity-60" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* CENTER: Live Chat Timeline & Composer */}
      <section className="flex-1 min-w-0 flex flex-col bg-white dark:bg-[#080808]">
        {/* Channel / DM Header */}
        <header className="px-4 h-13 border-b border-zinc-200 dark:border-white/10 flex items-center justify-between gap-2 shrink-0 relative">
          <div className="flex items-center gap-2.5 min-w-0">
            {activeDmPeer ? (
              <button
                type="button"
                onClick={() =>
                  openPersonDrawer({
                    uid: activeDmPeer.uid,
                    displayName: activeDmPeer.displayName,
                    photoUrl: activeDmPeer.photoUrl,
                  })
                }
                aria-label={`View ${activeDmPeer.displayName}'s profile`}
                className="flex items-center gap-2.5 min-w-0 text-left group cursor-pointer rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF2469]/45 pr-1"
              >
                <CompactAvatar name={activeDmPeer.displayName} photoUrl={activeDmPeer.photoUrl} size="sm" />
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-zinc-900 dark:text-white truncate group-hover:text-[#E11D58] dark:group-hover:text-[#FF4081] transition-colors">
                    {headerTitle}
                  </div>
                  <div className="text-[11px] text-zinc-400 truncate hidden sm:block">
                    {headerSubtitle}
                  </div>
                </div>
              </button>
            ) : (
              <>
                <Hash className={`w-4 h-4 shrink-0 ${accentTheme.activeTextClass}`} />
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-zinc-900 dark:text-white truncate">
                    {headerTitle}
                  </div>
                  <div className="text-[11px] text-zinc-400 truncate hidden sm:block">
                    {headerSubtitle}
                  </div>
                </div>
              </>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* Universal Sort / Filter / Search Icon Cluster */}
            <SortControlButton
              state={msgSortState}
              fields={MSG_SORT_FIELDS}
              onChange={setMsgSortState}
              compact
            />

            <div ref={filterPopoverRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setFilterOpen((v) => !v);
                  setStyleOpen(false);
                  setEmojiOpen(false);
                  setItemPickerOpen(false);
                }}
                title="Filter messages"
                aria-label="Filter messages"
                aria-expanded={filterOpen}
                className={`relative w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer transition-colors ${
                  filterOpen || filterTab !== 'all'
                    ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900'
                    : 'text-zinc-500 hover:bg-zinc-100 dark:hover:bg-white/8'
                }`}
              >
                <Filter className="w-3.5 h-3.5" />
                {filterTab !== 'all' && (
                  <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-[#FF2469]" />
                )}
              </button>

              {filterOpen && (
                <div className="absolute right-0 top-full mt-2 w-44 rounded-xl border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0D0D12] shadow-2xl p-1.5 z-50 space-y-0.5">
                  {(
                    [
                      ['all', 'All messages'],
                      ['items', 'Shared items'],
                      ['images', 'Images'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setFilterTab(id);
                        setFilterOpen(false);
                      }}
                      className={`w-full px-2.5 h-7 rounded-lg text-left text-xs font-medium cursor-pointer transition-colors ${
                        filterTab === id
                          ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900'
                          : 'text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/8'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Search Toggle */}
            <button
              type="button"
              onClick={handleToggleSearch}
              title={searchOpen ? 'Close search' : 'Search messages'}
              aria-label={searchOpen ? 'Close search' : 'Search messages'}
              aria-pressed={searchOpen}
              className={`w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer transition-colors ${
                searchOpen
                  ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900'
                  : 'text-zinc-500 hover:bg-zinc-100 dark:hover:bg-white/8'
              }`}
            >
              <Search className="w-3.5 h-3.5" />
            </button>

            {/* Style / Theme Popover Toggle */}
            <div ref={stylePopoverRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setStyleOpen((v) => !v);
                  setFilterOpen(false);
                  setEmojiOpen(false);
                  setItemPickerOpen(false);
                }}
                title="Chat style & theme"
                aria-label="Chat style and theme"
                aria-expanded={styleOpen}
                className={`w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer transition-colors ${
                  styleOpen
                    ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900'
                    : 'text-zinc-500 hover:bg-zinc-100 dark:hover:bg-white/8'
                }`}
              >
                <Palette className="w-3.5 h-3.5" />
              </button>

              {styleOpen && (
                <div className="absolute right-0 top-full mt-2 w-72 rounded-xl border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0D0D12] shadow-2xl p-3.5 space-y-3.5 z-50">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-zinc-900 dark:text-white">
                      Chat Style
                    </span>
                    <button
                      type="button"
                      onClick={() => setStyleOpen(false)}
                      aria-label="Close style options"
                      className="w-5 h-5 rounded flex items-center justify-center text-zinc-400 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Accent Color */}
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                      Accent theme
                    </div>
                    <div className="flex items-center gap-2">
                      {(Object.keys(CHAT_ACCENTS) as ChatAccentOption[]).map((key) => {
                        const item = CHAT_ACCENTS[key];
                        const active = stylePrefs.accent === key;
                        return (
                          <button
                            key={key}
                            type="button"
                            title={item.label}
                            onClick={() => patchStylePrefs({ accent: key })}
                            style={{ backgroundColor: item.swatch }}
                            className={`w-6 h-6 rounded-full cursor-pointer transition-transform ${
                              active
                                ? 'ring-2 ring-offset-2 ring-zinc-900 dark:ring-white dark:ring-offset-[#0D0D12] scale-110'
                                : 'opacity-80 hover:opacity-100'
                            }`}
                          />
                        );
                      })}
                    </div>
                  </div>

                  {/* Layout */}
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                      Message layout
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(
                        [
                          ['bubbles', 'Bubbles (Right)'],
                          ['compact', 'Stream (Left)'],
                        ] as [ChatLayoutOption, string][]
                      ).map(([id, label]) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => patchStylePrefs({ layout: id })}
                          className={`h-7 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors ${
                            stylePrefs.layout === id
                              ? accentTheme.activeBorderBgClass
                              : 'border-zinc-200 dark:border-white/12 text-zinc-600 dark:text-zinc-300'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Backdrop & Density */}
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                        Background
                      </div>
                      <select
                        value={stylePrefs.backdrop}
                        onChange={(e) =>
                          patchStylePrefs({ backdrop: e.target.value as ChatBackdropOption })
                        }
                        className="w-full h-7 px-2 rounded-lg border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-[#14141B] text-[11px] text-zinc-900 dark:text-white focus:outline-none"
                      >
                        <option value="clean">Clean</option>
                        <option value="dots">Dots</option>
                        <option value="grid">Grid</option>
                        <option value="tint">Soft tint</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                        Spacing
                      </div>
                      <select
                        value={stylePrefs.density}
                        onChange={(e) =>
                          patchStylePrefs({ density: e.target.value as ChatDensityOption })
                        }
                        className="w-full h-7 px-2 rounded-lg border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-[#14141B] text-[11px] text-zinc-900 dark:text-white focus:outline-none"
                      >
                        <option value="comfortable">Comfortable</option>
                        <option value="compact">Compact</option>
                      </select>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Right Drawer Toggle */}
            <button
              type="button"
              onClick={() => setDrawerOpen((v) => !v)}
              title="Toggle details panel"
              aria-label="Toggle details panel"
              aria-pressed={drawerOpen}
              className={`w-7 h-7 rounded-lg hidden xl:flex items-center justify-center cursor-pointer transition-colors ${
                drawerOpen
                  ? 'bg-zinc-100 dark:bg-white/12 text-zinc-900 dark:text-white'
                  : 'text-zinc-500 hover:bg-zinc-100 dark:hover:bg-white/8'
              }`}
            >
              <PanelRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </header>

        {/* Mobile Channel Switcher */}
        <div className="md:hidden px-3 py-2 border-b border-zinc-100 dark:border-white/8 flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden shrink-0">
          {channels.map((ch) => (
            <button
              key={ch.id}
              type="button"
              onClick={() => onSelectTarget({ kind: 'channel', id: ch.id })}
              className={`px-2.5 h-7 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                activeTarget.kind === 'channel' && activeChannel?.id === ch.id
                  ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900'
                  : 'bg-zinc-100 dark:bg-white/8 text-zinc-600 dark:text-zinc-300'
              }`}
            >
              #{ch.name}
            </button>
          ))}
          {directChats.map((dm) => {
            const peer = peerForDirectChat(dm, currentUserId);
            return (
              <button
                key={dm.id}
                type="button"
                onClick={() => onSelectTarget({ kind: 'dm', id: dm.id })}
                className={`px-2.5 h-7 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTarget.kind === 'dm' && activeTarget.id === dm.id
                    ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900'
                    : 'bg-zinc-100 dark:bg-white/8 text-zinc-600 dark:text-zinc-300'
                }`}
              >
                {peer.displayName}
              </button>
            );
          })}
        </div>

        {/* Toggleable Inline Search Bar */}
        {searchOpen && (
          <div className="px-4 py-2 border-b border-zinc-100 dark:border-white/8 flex items-center gap-2 shrink-0 bg-zinc-50/75 dark:bg-[#0D0D11]">
            <Search className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
            <input
              ref={searchInputRef}
              type="text"
              value={chatSearch}
              onChange={(e) => setChatSearch(e.target.value)}
              placeholder="Search messages, people, or folders..."
              className="flex-1 min-w-0 text-xs bg-transparent text-zinc-900 dark:text-white placeholder:text-zinc-400 focus:outline-none"
            />
            {chatSearch && (
              <span className="text-[10px] font-mono tabular-nums text-zinc-400 shrink-0">
                {filteredMessages.length} found
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                setChatSearch('');
                setSearchOpen(false);
              }}
              aria-label="Close message search"
              className="w-6 h-6 rounded flex items-center justify-center text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Messages Feed */}
        <div
          style={getChatBackdropStyle(stylePrefs.backdrop)}
          className={`flex-1 min-h-0 overflow-y-auto saasto-scrollbar px-4 py-4 ${
            isCompactDensity ? 'space-y-1' : 'space-y-2'
          }`}
        >
          {filteredMessages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center gap-2 text-zinc-400 px-6">
              <MessageSquare className="w-7 h-7 opacity-40" />
              <div className="text-sm font-medium text-zinc-700 dark:text-zinc-200">
                {chatSearch || filterTab !== 'all' ? 'No matching messages' : 'No messages yet'}
              </div>
              <p className="text-xs max-w-xs">
                {chatSearch || filterTab !== 'all'
                  ? 'Try clearing your search or switching back to All.'
                  : `Start the conversation in ${activeDmPeer ? activeDmPeer.displayName : `#${headerTitle}`} or send a folder or site from the tree panel.`}
              </p>
              {(chatSearch || filterTab !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setChatSearch('');
                    setFilterTab('all');
                  }}
                  className="mt-1 px-3 h-7 rounded-lg border border-zinc-200 dark:border-white/12 text-xs text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/8 cursor-pointer"
                >
                  Reset filter
                </button>
              )}
            </div>
          ) : (
            filteredMessages.map((msg, idx) => {
              const prev = idx > 0 ? filteredMessages[idx - 1] : null;
              const dateLabel = formatDateHeading(msg.createdAt);
              const prevDateLabel = prev ? formatDateHeading(prev.createdAt) : '';
              const showDateDivider = idx === 0 || dateLabel !== prevDateLabel;
              const closeInTime =
                prev && Math.abs(getMs(msg.createdAt) - getMs(prev.createdAt)) < 5 * 60_000;
              const grouped = Boolean(
                !showDateDivider &&
                  prev &&
                  prev.authorId === msg.authorId &&
                  !msg.replyToId &&
                  closeInTime
              );
              const isMine = Boolean(currentUserId && msg.authorId === currentUserId);
              const alignRight = isBubbles && isMine;
              const reactionEntries = Object.entries(msg.reactions || {}).filter(
                ([, uids]) => Array.isArray(uids) && uids.length > 0
              );

              return (
                <div key={msg.id}>
                  {showDateDivider && (
                    <div className="flex items-center gap-3 my-4">
                      <span className="h-px flex-1 bg-zinc-200/70 dark:bg-white/10" />
                      <span className="text-[11px] font-medium text-zinc-400">{dateLabel}</span>
                      <span className="h-px flex-1 bg-zinc-200/70 dark:bg-white/10" />
                    </div>
                  )}

                  <div
                    className={`group/msg relative flex ${
                      alignRight ? 'justify-end' : 'justify-start'
                    } ${grouped ? 'mt-0.5' : isCompactDensity ? 'mt-1.5' : 'mt-3'}`}
                  >
                    <div
                      className={`relative flex gap-2.5 ${
                        alignRight
                          ? 'flex-row-reverse max-w-[85%] sm:max-w-[74%]'
                          : isBubbles
                          ? 'flex-row max-w-[85%] sm:max-w-[74%]'
                          : 'flex-row w-full'
                      }`}
                    >
                      {/* Avatar (shown on left for others, hidden for own right-aligned bubbles) */}
                      {!alignRight &&
                        (grouped ? (
                          <div className="w-8 shrink-0 text-[9px] font-mono text-zinc-400 text-right opacity-0 group-hover/msg:opacity-100 pt-1.5 tabular-nums">
                            {formatTime(msg.createdAt)}
                          </div>
                        ) : (
                          <div className="pt-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                openPersonDrawer({
                                  uid: msg.authorId,
                                  displayName: msg.authorName,
                                  photoUrl: msg.authorPhoto,
                                })
                              }
                              aria-label={`View ${isMine ? 'your' : `${msg.authorName}'s`} profile`}
                              className="rounded-lg cursor-pointer hover:opacity-85 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF2469]/45"
                            >
                              <CompactAvatar name={msg.authorName} photoUrl={msg.authorPhoto} />
                            </button>
                          </div>
                        ))}

                      {/* Message Column */}
                      <div
                        className={`min-w-0 flex flex-col ${
                          alignRight ? 'items-end' : 'items-start'
                        } ${!isBubbles ? 'flex-1' : ''}`}
                      >
                        {!grouped && (
                          <div
                            className={`flex items-baseline gap-2 mb-1 text-[11px] ${
                              alignRight ? 'flex-row-reverse' : 'flex-row'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() =>
                                openPersonDrawer({
                                  uid: msg.authorId,
                                  displayName: msg.authorName,
                                  photoUrl: msg.authorPhoto,
                                })
                              }
                              className="font-semibold text-zinc-900 dark:text-white hover:text-[#E11D58] dark:hover:text-[#FF4081] truncate cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF2469]/45 rounded"
                            >
                              {isMine ? 'You' : msg.authorName}
                            </button>
                            <span className="text-[10px] font-mono tabular-nums text-zinc-400 shrink-0">
                              {formatTime(msg.createdAt)}
                            </span>
                            {msg.edited && (
                              <span className="text-[10px] text-zinc-400">Edited</span>
                            )}
                          </div>
                        )}

                        {/* Hover Action Bar (left of own right-aligned bubbles, right of others) */}
                        <div className="relative flex items-start gap-1.5">
                          <div
                            data-reaction-popover="true"
                            className={`opacity-0 group-hover/msg:opacity-100 focus-within:opacity-100 absolute top-0 ${
                              alignRight ? 'right-full mr-1.5' : 'left-full ml-1.5'
                            } ${
                              reactMenuMsgId === msg.id || reactFullEmojiMsgId === msg.id
                                ? 'opacity-100'
                                : ''
                            } flex items-center gap-0.5 p-0.5 rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#121218] shadow-sm transition-opacity z-20`}
                          >
                            <div className="relative">
                              <button
                                type="button"
                                title="React"
                                aria-label="React to message"
                                onClick={() => {
                                  setReactFullEmojiMsgId(null);
                                  setReactMenuMsgId((prev) => (prev === msg.id ? null : msg.id));
                                }}
                                className="w-6 h-6 rounded flex items-center justify-center text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 cursor-pointer"
                              >
                                <Smile className="w-3.5 h-3.5" />
                              </button>

                              {reactMenuMsgId === msg.id && (
                                <div
                                  className={`absolute ${
                                    alignRight ? 'right-0' : 'left-0'
                                  } bottom-full mb-1.5 flex items-center gap-0.5 p-1 rounded-xl border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#111116] shadow-xl z-40`}
                                >
                                  {QUICK_REACTIONS.map((emoji) => (
                                    <button
                                      key={emoji}
                                      type="button"
                                      onClick={() => void handleReactWithEmoji(msg, emoji)}
                                      className="w-7 h-7 rounded-lg hover:bg-zinc-100 dark:hover:bg-white/10 flex items-center justify-center text-sm cursor-pointer"
                                    >
                                      {emoji}
                                    </button>
                                  ))}
                                  <button
                                    type="button"
                                    title="More emojis"
                                    onClick={() => {
                                      setReactMenuMsgId(null);
                                      setReactFullEmojiMsgId(msg.id);
                                    }}
                                    className="w-7 h-7 rounded-lg hover:bg-zinc-100 dark:hover:bg-white/10 flex items-center justify-center text-zinc-400 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}

                              {reactFullEmojiMsgId === msg.id && (
                                <div
                                  className={`absolute ${
                                    alignRight ? 'right-0' : 'left-0'
                                  } bottom-full mb-1.5 w-60 rounded-xl border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0D0D12] shadow-2xl p-2 grid grid-cols-6 gap-1 max-h-44 overflow-y-auto saasto-scrollbar z-40`}
                                >
                                  {EMOJI_CATEGORIES.flatMap((c) => c.items)
                                    .slice(0, 48)
                                    .map((it) => (
                                      <button
                                        key={`${it.char}-${it.name}`}
                                        type="button"
                                        title={it.name}
                                        onClick={() => void handleReactWithEmoji(msg, it.char)}
                                        className="h-8 rounded hover:bg-zinc-100 dark:hover:bg-white/10 flex items-center justify-center text-base cursor-pointer"
                                      >
                                        {it.char}
                                      </button>
                                    ))}
                                </div>
                              )}
                            </div>

                            <button
                              type="button"
                              title="Reply"
                              aria-label="Reply to message"
                              onClick={() => {
                                setReplyTo(msg);
                                composerRef.current?.focus();
                              }}
                              className="w-6 h-6 rounded flex items-center justify-center text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 cursor-pointer"
                            >
                              <Reply className="w-3.5 h-3.5" />
                            </button>

                            {isMine &&
                              (msg.messageKind === 'text' || msg.messageKind === 'code') && (
                                <button
                                  type="button"
                                  title="Edit"
                                  aria-label="Edit message"
                                  onClick={() => {
                                    setEditingMsgId(msg.id);
                                    setEditingBody(msg.body);
                                  }}
                                  className="w-6 h-6 rounded flex items-center justify-center text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 cursor-pointer"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                              )}

                            {(isMine || (isOwner && activeTarget.kind === 'channel')) && (
                              <button
                                type="button"
                                title="Delete"
                                aria-label="Delete message"
                                onClick={() => void handleDeleteSafe(msg)}
                                className="w-6 h-6 rounded flex items-center justify-center text-zinc-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/15 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>

                          {/* Actual Message Surface */}
                          {editingMsgId === msg.id ? (
                            <div className="w-full min-w-[260px] sm:min-w-[360px] space-y-1.5 p-2.5 rounded-xl border border-[#FF2469] bg-white dark:bg-[#111116]">
                              <textarea
                                value={editingBody}
                                onChange={(e) => setEditingBody(e.target.value)}
                                onKeyDown={(e) => {
                                  if (
                                    e.key === 'Enter' &&
                                    ((msg.messageKind === 'code' && (e.metaKey || e.ctrlKey)) ||
                                      (msg.messageKind !== 'code' && !e.shiftKey))
                                  ) {
                                    e.preventDefault();
                                    void handleSaveEdit(msg);
                                  }
                                }}
                                rows={msg.messageKind === 'code' ? 5 : 2}
                                autoFocus
                                className={`w-full resize-y bg-transparent text-xs text-zinc-900 dark:text-white focus:outline-none ${
                                  msg.messageKind === 'code' ? 'font-mono' : ''
                                }`}
                              />
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setEditingMsgId(null)}
                                  className="px-2.5 h-6 rounded-md text-[11px] text-zinc-500 hover:bg-zinc-100 dark:hover:bg-white/10 cursor-pointer"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  disabled={savingEdit || !editingBody.trim()}
                                  onClick={() => void handleSaveEdit(msg)}
                                  className={`px-2.5 h-6 rounded-md text-[11px] font-medium cursor-pointer disabled:opacity-40 ${accentTheme.sendButtonClass}`}
                                >
                                  Save
                                </button>
                              </div>
                            </div>
                          ) : msg.messageKind === 'code' ? (
                            <div className="w-full min-w-[260px] sm:min-w-[380px] max-w-xl">
                              <StaticCodeBlock
                                code={msg.body}
                                language={msg.codeLanguage}
                                title={msg.attachmentTitle}
                                theme={stylePrefs.codeTheme}
                                showLineNumbers={stylePrefs.codeLineNumbers}
                                wordWrap={stylePrefs.codeWordWrap}
                              />
                            </div>
                          ) : (
                            <div
                              className={`${
                                isBubbles
                                  ? `rounded-2xl border px-3.5 py-2 ${
                                      isMine
                                        ? `${accentTheme.ownBubbleClass} rounded-tr-sm`
                                        : 'bg-zinc-100/90 dark:bg-[#13131A] border-zinc-200/80 dark:border-white/10 rounded-tl-sm'
                                    }`
                                  : ''
                              }`}
                            >
                              {msg.replyToId && (
                                <div
                                  className={`mb-1.5 px-2.5 py-1 rounded-lg text-[11px] flex items-center gap-1.5 truncate ${
                                    alignRight
                                      ? 'bg-black/15 text-current/90'
                                      : 'bg-white/80 dark:bg-white/6 text-zinc-500 dark:text-zinc-400'
                                  }`}
                                >
                                  <Reply className="w-3 h-3 shrink-0 opacity-75" />
                                  <span className="font-semibold shrink-0">
                                    {msg.replyToAuthor}
                                  </span>
                                  <span className="truncate opacity-85">{msg.replyToExcerpt}</span>
                                </div>
                              )}

                              {msg.body && (
                                <MessageTextContent
                                  text={msg.body}
                                  isMineBubble={alignRight}
                                  mentionClass={accentTheme.mentionClass}
                                />
                              )}

                              {msg.messageKind === 'image' &&
                                msg.attachmentUrl &&
                                isSafeHttpUrl(msg.attachmentUrl) && (
                                  <div className="mt-2 rounded-xl overflow-hidden border border-black/10 dark:border-white/10 bg-zinc-100 dark:bg-[#121216] max-w-sm">
                                    <SmartImage
                                      src={msg.attachmentUrl}
                                      alt={msg.attachmentTitle || 'Shared image'}
                                      fit="contain"
                                      className="w-full max-h-64"
                                    />
                                  </div>
                                )}

                              {msg.messageKind === 'item' &&
                                msg.attachmentRefId &&
                                renderAttachmentCard(msg, alignRight)}
                            </div>
                          )}
                        </div>

                        {/* Reactions Row */}
                        {reactionEntries.length > 0 && (
                          <div
                            className={`flex flex-wrap items-center gap-1 mt-1 ${
                              alignRight ? 'justify-end' : 'justify-start'
                            }`}
                          >
                            {reactionEntries.map(([emoji, uids]) => {
                              const reacted = uids.includes(currentUserId);
                              return (
                                <button
                                  key={emoji}
                                  type="button"
                                  onClick={() => void handleReactWithEmoji(msg, emoji)}
                                  className={`h-6 px-1.5 rounded-md border text-[11px] inline-flex items-center gap-1 cursor-pointer transition-colors ${
                                    reacted
                                      ? accentTheme.activeBorderBgClass
                                      : 'border-zinc-200 dark:border-white/12 bg-white dark:bg-white/[0.04] text-zinc-600 dark:text-zinc-300 hover:border-zinc-300'
                                  }`}
                                >
                                  <span>{emoji}</span>
                                  <span className="font-mono text-[10px] tabular-nums">
                                    {uids.length}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
          <div ref={timelineEndRef} />
        </div>

        {/* Composer */}
        <div
          ref={composerPopoverAreaRef}
          className="p-3 border-t border-zinc-200 dark:border-white/10 shrink-0 bg-white dark:bg-[#080808] space-y-2 relative"
        >
          {sendError && (
            <div className="px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-500/35 bg-rose-50 dark:bg-rose-500/12 text-[11px] text-rose-700 dark:text-rose-200 flex items-center justify-between gap-2">
              <span>{sendError}</span>
              <button
                type="button"
                onClick={() => setSendError('')}
                aria-label="Dismiss error"
                className="cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {replyTo && (
            <div className="px-3 py-1.5 rounded-lg bg-zinc-50 dark:bg-[#101016] border border-zinc-200 dark:border-white/10 flex items-center justify-between gap-2 text-xs">
              <div className="min-w-0 truncate text-zinc-500 inline-flex items-center gap-1.5">
                <Reply className="w-3.5 h-3.5 shrink-0" />
                <span className="font-semibold text-zinc-900 dark:text-white shrink-0">
                  {replyTo.authorName}:
                </span>
                <span className="truncate">{replyTo.body}</span>
              </div>
              <button
                type="button"
                onClick={() => setReplyTo(null)}
                aria-label="Cancel reply"
                className="text-zinc-400 hover:text-zinc-900 dark:hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {draftAttachment && (
            <div className="px-3 py-2 rounded-lg border border-zinc-200 dark:border-white/12 bg-zinc-50/80 dark:bg-[#111118] flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-7 h-7 rounded-lg bg-white dark:bg-white/10 flex items-center justify-center text-[#FF2469] shrink-0">
                  {draftAttachment.kind === 'collection' ? (
                    <FolderOpen className="w-3.5 h-3.5" />
                  ) : (
                    <Globe className="w-3.5 h-3.5" />
                  )}
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-zinc-900 dark:text-white truncate">
                    {draftAttachment.title}
                  </div>
                  <div className="text-[10px] text-zinc-400 truncate">
                    {draftAttachment.subtitle} · Add a note below and send
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDraftAttachment(null)}
                aria-label="Remove attachment"
                className="text-zinc-400 hover:text-zinc-900 dark:hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {composerKind === 'image' && (
            <div className="flex items-center gap-2">
              <input
                type="url"
                value={imageUrlInput}
                onChange={(e) => {
                  setImageUrlInput(e.target.value);
                  if (sendError) setSendError('');
                }}
                placeholder="Paste direct image link (https://...)"
                className="flex-1 h-8 px-2.5 rounded-lg border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-[#101016] text-xs text-zinc-900 dark:text-white focus:outline-none focus:border-[#FF2469]"
              />
              <button
                type="button"
                onClick={() => {
                  setComposerKind('text');
                  setImageUrlInput('');
                }}
                className="text-xs text-zinc-400 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}

          <div className="rounded-xl border border-zinc-200 dark:border-white/12 bg-zinc-50/60 dark:bg-[#0E0E13] focus-within:border-[#FF2469] transition-colors">
            <textarea
              ref={composerRef}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSend();
                }
              }}
              rows={2}
              placeholder={
                draftAttachment
                  ? `Add a note about ${draftAttachment.title}...`
                  : `Message ${activeDmPeer ? activeDmPeer.displayName : `#${headerTitle}`} as ${currentUserName}`
              }
              className="w-full resize-none px-3 pt-2.5 pb-1 bg-transparent text-xs text-zinc-900 dark:text-white placeholder:text-zinc-400 focus:outline-none"
            />

            <div className="px-2 pb-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-0.5 relative">
                {/* Emoji Toggle */}
                <button
                  type="button"
                  onClick={() => {
                    setEmojiOpen((v) => !v);
                    setItemPickerOpen(false);
                    setStyleOpen(false);
                  }}
                  title="Emojis"
                  aria-label="Insert emoji"
                  aria-expanded={emojiOpen}
                  className={`w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer transition-colors ${
                    emojiOpen
                      ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900'
                      : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/60 dark:hover:bg-white/10'
                  }`}
                >
                  <Smile className="w-4 h-4" />
                </button>

                {/* Image Link Toggle */}
                <button
                  type="button"
                  onClick={() => {
                    setComposerKind((prev) => (prev === 'image' ? 'text' : 'image'));
                    setDraftAttachment(null);
                  }}
                  title="Share image link"
                  aria-label="Toggle image link mode"
                  aria-pressed={composerKind === 'image'}
                  className={`w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer transition-colors ${
                    composerKind === 'image'
                      ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900'
                      : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/60 dark:hover:bg-white/10'
                  }`}
                >
                  <ImageIcon className="w-4 h-4" />
                </button>

                {/* Database Folders & Sites Picker Toggle */}
                <button
                  type="button"
                  onClick={() => {
                    setItemPickerOpen((v) => !v);
                    setEmojiOpen(false);
                    setStyleOpen(false);
                  }}
                  title="Attach Folder or Site from Space"
                  aria-label="Attach folder or site from database"
                  aria-expanded={itemPickerOpen}
                  className={`w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer transition-colors ${
                    itemPickerOpen || draftAttachment
                      ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900'
                      : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/60 dark:hover:bg-white/10'
                  }`}
                >
                  <FolderOpen className="w-4 h-4" />
                </button>

                {/* Searchable Emoji Popover */}
                {emojiOpen && (
                  <div className="absolute left-0 bottom-full mb-2 w-72 max-w-[calc(100vw-3rem)] rounded-xl border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0D0D12] shadow-2xl p-2.5 space-y-2 z-40">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        autoFocus
                        value={emojiQuery}
                        onChange={(e) => setEmojiQuery(e.target.value)}
                        placeholder="Search emoji..."
                        className="w-full h-7 pl-8 pr-7 rounded-lg border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-[#14141C] text-xs text-zinc-900 dark:text-white focus:outline-none"
                      />
                      {emojiQuery && (
                        <button
                          type="button"
                          onClick={() => setEmojiQuery('')}
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>

                    {!emojiQuery && (
                      <div className="flex items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                        <button
                          type="button"
                          onClick={() => setEmojiTab('recent')}
                          className={`px-2 py-0.5 rounded text-[10px] font-medium whitespace-nowrap cursor-pointer ${
                            emojiTab === 'recent'
                              ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900'
                              : 'text-zinc-500 hover:bg-zinc-100 dark:hover:bg-white/8'
                          }`}
                        >
                          Recent
                        </button>
                        {EMOJI_CATEGORIES.map((cat, idx) => (
                          <button
                            key={cat.label}
                            type="button"
                            onClick={() => setEmojiTab(idx)}
                            className={`px-2 py-0.5 rounded text-[10px] font-medium whitespace-nowrap cursor-pointer ${
                              emojiTab === idx
                                ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900'
                                : 'text-zinc-500 hover:bg-zinc-100 dark:hover:bg-white/8'
                            }`}
                          >
                            {cat.label}
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="grid grid-cols-6 gap-1 max-h-40 overflow-y-auto saasto-scrollbar">
                      {emojiItems.map((item) => (
                        <button
                          key={`${item.char}-${item.name}`}
                          type="button"
                          title={item.name}
                          onClick={() => handleInsertEmoji(item.char)}
                          className="h-8 rounded-lg hover:bg-zinc-100 dark:hover:bg-white/10 flex items-center justify-center text-lg cursor-pointer"
                        >
                          {item.char}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Folders & Sites Database Picker Popover */}
                {itemPickerOpen && (
                  <div className="absolute left-0 bottom-full mb-2 w-80 max-w-[calc(100vw-3rem)] rounded-xl border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0D0D12] shadow-2xl overflow-hidden z-40">
                    <div className="p-2.5 border-b border-zinc-100 dark:border-white/8 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-zinc-900 dark:text-white">
                          Space Folders &amp; Sites
                        </span>
                        <button
                          type="button"
                          onClick={() => setItemPickerOpen(false)}
                          className="text-zinc-400 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          autoFocus
                          value={itemPickerQuery}
                          onChange={(e) => setItemPickerQuery(e.target.value)}
                          placeholder="Search folders, pages, or sites..."
                          className="w-full h-8 pl-8 pr-2.5 rounded-lg border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-[#14141C] text-xs text-zinc-900 dark:text-white focus:outline-none focus:border-[#FF2469]"
                        />
                      </div>
                      <div className="flex items-center gap-1 p-0.5 rounded-lg bg-zinc-100 dark:bg-white/8">
                        {(['all', 'folders', 'sites'] as const).map((t) => (
                          <button
                            key={t}
                            type="button"
                            onClick={() => setItemPickerTab(t)}
                            className={`flex-1 h-6 rounded-md text-[10px] font-medium capitalize cursor-pointer ${
                              itemPickerTab === t
                                ? 'bg-white dark:bg-white/15 text-zinc-900 dark:text-white shadow-xs'
                                : 'text-zinc-500'
                            }`}
                          >
                            {t}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="max-h-60 overflow-y-auto saasto-scrollbar p-1.5 space-y-0.5">
                      {pickerResults.cols.map((c) => {
                        const count = nodes.filter((n) => n.collectionId === c.id).length;
                        const refData: DraftAttachment = {
                          kind: 'collection',
                          id: c.id,
                          title: c.title,
                          subtitle: `${c.kind === 'page' ? 'Page' : 'Folder'} · ${count} items`,
                        };
                        return (
                          <div
                            key={c.id}
                            className="px-2 py-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-white/8 flex items-center gap-2"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setDraftAttachment(refData);
                                setComposerKind('text');
                                setItemPickerOpen(false);
                                composerRef.current?.focus();
                              }}
                              className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer"
                            >
                              <FolderOpen className="w-3.5 h-3.5 text-[#FF2469] shrink-0" />
                              <div className="min-w-0">
                                <div className="text-xs font-medium text-zinc-900 dark:text-white truncate">
                                  {c.title}
                                </div>
                                <div className="text-[10px] text-zinc-400 truncate">
                                  {refData.subtitle}
                                </div>
                              </div>
                            </button>
                            <button
                              type="button"
                              title="Send immediately"
                              onClick={() => void handleQuickSendRef(refData)}
                              className="w-6 h-6 rounded flex items-center justify-center text-zinc-400 hover:text-[#FF2469] hover:bg-white dark:hover:bg-white/10 cursor-pointer shrink-0"
                            >
                              <Send className="w-3 h-3" />
                            </button>
                          </div>
                        );
                      })}

                      {pickerResults.nodes.map((n) => {
                        const price = formatPriceDisplay(n.price, n.currency);
                        const refData: DraftAttachment = {
                          kind: 'node',
                          id: n.id,
                          title: n.title,
                          subtitle: [n.source || 'Site', price].filter(Boolean).join(' · '),
                          url: n.url,
                        };
                        return (
                          <div
                            key={n.id}
                            className="px-2 py-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-white/8 flex items-center gap-2"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setDraftAttachment(refData);
                                setComposerKind('text');
                                setItemPickerOpen(false);
                                composerRef.current?.focus();
                              }}
                              className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer"
                            >
                              <Globe className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                              <div className="min-w-0">
                                <div className="text-xs font-medium text-zinc-900 dark:text-white truncate">
                                  {n.title}
                                </div>
                                <div className="text-[10px] text-zinc-400 truncate">
                                  {refData.subtitle}
                                </div>
                              </div>
                            </button>
                            <button
                              type="button"
                              title="Send immediately"
                              onClick={() => void handleQuickSendRef(refData)}
                              className="w-6 h-6 rounded flex items-center justify-center text-zinc-400 hover:text-[#FF2469] hover:bg-white dark:hover:bg-white/10 cursor-pointer shrink-0"
                            >
                              <Send className="w-3 h-3" />
                            </button>
                          </div>
                        );
                      })}

                      {pickerResults.cols.length === 0 && pickerResults.nodes.length === 0 && (
                        <div className="py-6 text-center text-xs text-zinc-400">
                          No matching folders or sites.
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                disabled={!canSend}
                onClick={() => void handleSend()}
                className={`h-8 px-3.5 rounded-lg disabled:opacity-40 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${accentTheme.sendButtonClass}`}
              >
                <Send className="w-3.5 h-3.5" />
                <span>Send</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* RIGHT DRAWER: Profile Panel (Instagram-inspired) or Members / Space Library */}
      {(drawerOpen || profilePeer) && (
        <aside
          className={`${
            profilePeer
              ? 'flex fixed inset-y-0 right-0 z-50 w-80 max-w-[92vw] shadow-2xl xl:static xl:z-auto xl:w-72 xl:shadow-none'
              : 'hidden xl:flex w-68'
          } shrink-0 border-l border-zinc-200 dark:border-white/10 flex-col bg-white xl:bg-zinc-50/40 dark:bg-[#0A0A0D]`}
        >
          {profilePeer ? (
            <>
              <div className="px-3.5 h-13 border-b border-zinc-200 dark:border-white/10 flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <UserIcon className="w-3.5 h-3.5 text-[#FF2469] shrink-0" />
                  <span className="text-xs font-semibold text-zinc-900 dark:text-white truncate">
                    Profile
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setProfilePeer(null)}
                  aria-label="Close profile panel"
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto saasto-scrollbar">
                {/* Identity Summary */}
                <div className="p-4 text-center space-y-2.5 border-b border-zinc-100 dark:border-white/8">
                  <div className="flex justify-center">
                    <UserAvatar
                      name={peerDetails?.displayName || profilePeer.displayName}
                      photoUrl={peerDetails?.photoUrl || profilePeer.photoUrl}
                      size="lg"
                      shape="circle"
                      accent={profilePeer.uid === currentUserId}
                    />
                  </div>
                  <div className="space-y-0.5">
                    <div className="text-sm font-semibold text-zinc-900 dark:text-white truncate">
                      {peerDetails?.displayName || profilePeer.displayName}
                    </div>
                    {(peerDetails?.username || profilePeer.username) && (
                      <div className="font-mono text-[11px] text-zinc-400 truncate">
                        @{peerDetails?.username || profilePeer.username}
                      </div>
                    )}
                    {profilePeer.role && (
                      <div className="text-[10px] uppercase tracking-wider text-zinc-400">
                        {profilePeer.role}
                      </div>
                    )}
                  </div>

                  {peerDetailsLoading ? (
                    <div className="text-[11px] text-zinc-400">Loading profile…</div>
                  ) : (
                    <>
                      {peerDetails?.headline && (
                        <p className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                          {peerDetails.headline}
                        </p>
                      )}
                      {peerDetails?.bio && (
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                          {peerDetails.bio}
                        </p>
                      )}
                    </>
                  )}

                  <div className="flex items-center justify-center gap-2 pt-1">
                    {profilePeer.uid !== currentUserId && (
                      <button
                        type="button"
                        onClick={() =>
                          void onStartDirectChat({
                            uid: profilePeer.uid,
                            displayName: peerDetails?.displayName || profilePeer.displayName,
                            photoUrl: peerDetails?.photoUrl || profilePeer.photoUrl,
                          })
                        }
                        className="h-7 px-3 rounded-lg bg-[#FF2469] text-white text-xs font-medium hover:bg-[#E11D58] inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <MessageSquare className="w-3 h-3" />
                        <span>Message</span>
                      </button>
                    )}
                    {onOpenProfile && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenProfile({
                            uid: profilePeer.uid,
                            displayName: peerDetails?.displayName || profilePeer.displayName,
                            username: peerDetails?.username || profilePeer.username,
                            photoUrl: peerDetails?.photoUrl || profilePeer.photoUrl,
                          })
                        }
                        className="h-7 px-3 rounded-lg border border-zinc-200 dark:border-white/15 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/8 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <span>Full profile</span>
                        <ArrowUpRight className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Profile Tabs */}
                <div className="px-2.5 py-2 border-b border-zinc-100 dark:border-white/8 flex items-center gap-1">
                  {(
                    [
                      ['profile', 'Profile'],
                      ['media', `Media (${peerSharedMedia.length})`],
                      ['shared', `Shared (${peerSharedContent.cols.length + peerSharedContent.nodes.length})`],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setProfileTab(id)}
                      className={`flex-1 h-7 rounded-md text-[11px] font-medium whitespace-nowrap px-1 cursor-pointer transition-colors ${
                        profileTab === id
                          ? 'bg-zinc-900 text-white dark:bg-white/15 dark:text-white'
                          : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="p-3 space-y-2.5">
                  {profileTab === 'profile' && (
                    <div className="space-y-2 text-xs text-zinc-600 dark:text-zinc-300">
                      <div className="p-2.5 rounded-lg border border-zinc-200/80 dark:border-white/10 bg-zinc-50/70 dark:bg-[#101016] flex items-center justify-between">
                        <span className="text-zinc-400">Media in chat</span>
                        <span className="font-mono font-semibold text-zinc-900 dark:text-white tabular-nums">
                          {peerSharedMedia.length}
                        </span>
                      </div>
                      <div className="p-2.5 rounded-lg border border-zinc-200/80 dark:border-white/10 bg-zinc-50/70 dark:bg-[#101016] flex items-center justify-between">
                        <span className="text-zinc-400">Shared items</span>
                        <span className="font-mono font-semibold text-zinc-900 dark:text-white tabular-nums">
                          {peerSharedContent.cols.length + peerSharedContent.nodes.length}
                        </span>
                      </div>
                      {peerDetails?.location && (
                        <div className="p-2.5 rounded-lg border border-zinc-200/80 dark:border-white/10 bg-zinc-50/70 dark:bg-[#101016]">
                          <div className="text-[10px] text-zinc-400">Location</div>
                          <div className="font-medium text-zinc-900 dark:text-white">
                            {peerDetails.location}
                          </div>
                        </div>
                      )}
                      {peerDetails?.website && isSafeHttpUrl(peerDetails.website) && (
                        <a
                          href={peerDetails.website}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-2.5 rounded-lg border border-zinc-200/80 dark:border-white/10 bg-zinc-50/70 dark:bg-[#101016] flex items-center justify-between text-[#E11D58] dark:text-[#FF4081] hover:underline"
                        >
                          <span className="truncate">{peerDetails.website.replace(/^https?:\/\//, '')}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      )}
                    </div>
                  )}

                  {profileTab === 'media' && (
                    peerSharedMedia.length === 0 ? (
                      <div className="py-8 text-center text-xs text-zinc-400">
                        No images shared in this conversation yet.
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-1.5">
                        {peerSharedMedia.map((m) => (
                          <div
                            key={m.id}
                            className="aspect-square rounded-lg overflow-hidden border border-zinc-200 dark:border-white/10 bg-zinc-100 dark:bg-[#14141C]"
                          >
                            <SmartImage
                              src={m.attachmentUrl}
                              alt={m.attachmentTitle || 'Shared image'}
                              className="w-full h-full object-cover"
                            />
                          </div>
                        ))}
                      </div>
                    )
                  )}

                  {profileTab === 'shared' && (
                    peerSharedContent.cols.length === 0 && peerSharedContent.nodes.length === 0 ? (
                      <div className="py-8 text-center text-xs text-zinc-400">
                        No shared folders or items yet.
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {peerSharedContent.cols.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => onOpenFolder(c.id)}
                            className="w-full p-2 rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50/70 dark:bg-[#101016] hover:border-[#FF2469]/50 flex items-center gap-2 text-left cursor-pointer"
                          >
                            <FolderOpen className="w-3.5 h-3.5 text-[#FF2469] shrink-0" />
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-medium text-zinc-900 dark:text-white truncate">
                                {c.title}
                              </div>
                              <div className="text-[10px] text-zinc-400 capitalize">
                                {c.kind === 'page' ? 'Page' : 'Folder'}
                              </div>
                            </div>
                            <ArrowUpRight className="w-3 h-3 text-zinc-400 shrink-0" />
                          </button>
                        ))}
                        {peerSharedContent.nodes.map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => onOpenNode(n.id)}
                            className="w-full p-2 rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50/70 dark:bg-[#101016] hover:border-[#FF2469]/50 flex items-center gap-2 text-left cursor-pointer"
                          >
                            <Globe className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-medium text-zinc-900 dark:text-white truncate">
                                {n.title}
                              </div>
                              <div className="text-[10px] text-zinc-400 truncate">
                                {n.source || 'Saved item'}
                              </div>
                            </div>
                            <ArrowUpRight className="w-3 h-3 text-zinc-400 shrink-0" />
                          </button>
                        ))}
                      </div>
                    )
                  )}
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="px-2.5 h-13 border-b border-zinc-200 dark:border-white/10 flex items-center gap-1 shrink-0">
                {(
                  [
                    ['members', 'Members', Users],
                    ['tree', 'Tree', FolderTree],
                  ] as const
                ).map(([id, label, Icon]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setDrawerTab(id)}
                    className={`flex-1 h-7 rounded-md text-[11px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer transition-colors whitespace-nowrap ${
                      drawerTab === id
                        ? 'bg-white dark:bg-white/12 text-zinc-900 dark:text-white shadow-xs'
                        : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-white'
                    }`}
                  >
                    <Icon className="w-3 h-3" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto saasto-scrollbar p-3 space-y-2">
                {drawerTab === 'members' &&
                  members.map((m) => (
                    <div
                      key={m.uid}
                      className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-white/6"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          openPersonDrawer({
                            uid: m.uid,
                            displayName: m.displayName,
                            photoUrl: m.photoUrl,
                            role: m.role,
                          })
                        }
                        className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer group"
                      >
                        <CompactAvatar name={m.displayName} photoUrl={m.photoUrl} size="sm" />
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-zinc-900 dark:text-white group-hover:text-[#E11D58] truncate">
                            {m.displayName}
                          </div>
                          <div className="text-[10px] text-zinc-400 capitalize">{m.role}</div>
                        </div>
                      </button>
                      {m.uid !== currentUserId && (
                        <button
                          type="button"
                          title={`Message ${m.displayName}`}
                          aria-label={`Message ${m.displayName}`}
                          onClick={() =>
                            void onStartDirectChat({
                              uid: m.uid,
                              displayName: m.displayName,
                              photoUrl: m.photoUrl,
                            })
                          }
                          className="w-6 h-6 rounded flex items-center justify-center text-zinc-400 hover:text-[#FF2469] cursor-pointer shrink-0"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}

                {drawerTab === 'tree' && (
                  <div className="space-y-2.5">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={treeQuery}
                        onChange={(e) => setTreeQuery(e.target.value)}
                        placeholder="Search tree to send..."
                        className="w-full h-8 pl-8 pr-7 rounded-lg border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111118] text-xs text-zinc-900 dark:text-white focus:outline-none focus:border-[#FF2469]"
                      />
                      {treeQuery && (
                        <button
                          type="button"
                          onClick={() => setTreeQuery('')}
                          aria-label="Clear tree search"
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>

                    <div className="space-y-0.5">
                      {(() => {
                        const renderTreeNode = (col: CollectionItem, depth: number) => {
                          const subCols = (treeData.childCols.get(col.id) || []).filter((sub) =>
                            treeQuery.trim() ? treeData.hasMatchInCol(sub.id) : true
                          );
                          const colNodes = (treeData.nodesByCol.get(col.id) || []).filter(
                            treeData.matchesNode
                          );
                          const totalCount =
                            (treeData.nodesByCol.get(col.id) || []).length +
                            (treeData.childCols.get(col.id) || []).length;
                          const hasKids = subCols.length > 0 || colNodes.length > 0;
                          const isCollapsed = !treeQuery.trim() && Boolean(collapsedTreeFolders[col.id]);
                          const colRef: DraftAttachment = {
                            kind: 'collection',
                            id: col.id,
                            title: col.title,
                            subtitle: `${col.kind === 'page' ? 'Page' : 'Folder'} · ${totalCount} items`,
                          };

                          return (
                            <div key={col.id} className="space-y-0.5">
                              <div
                                style={{ paddingLeft: `${depth * 12}px` }}
                                className="flex items-center gap-1 pr-1 py-1 rounded-lg hover:bg-zinc-100 dark:hover:bg-white/6 group"
                              >
                                <button
                                  type="button"
                                  onClick={() =>
                                    hasKids &&
                                    setCollapsedTreeFolders((prev) => ({
                                      ...prev,
                                      [col.id]: !isCollapsed,
                                    }))
                                  }
                                  aria-label={isCollapsed ? `Expand ${col.title}` : `Collapse ${col.title}`}
                                  className={`w-4 h-4 flex items-center justify-center shrink-0 text-zinc-400 ${
                                    hasKids ? 'cursor-pointer hover:text-zinc-900 dark:hover:text-white' : 'opacity-0 pointer-events-none'
                                  }`}
                                >
                                  {isCollapsed ? (
                                    <ChevronRight className="w-3 h-3" />
                                  ) : (
                                    <ChevronDown className="w-3 h-3" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onOpenFolder(col.id)}
                                  className="min-w-0 flex-1 flex items-center gap-1.5 text-left cursor-pointer"
                                >
                                  {col.kind === 'page' ? (
                                    <FileText className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                                  ) : isCollapsed ? (
                                    <Folder className="w-3.5 h-3.5 text-[#FF2469] shrink-0" />
                                  ) : (
                                    <FolderOpen className="w-3.5 h-3.5 text-[#FF2469] shrink-0" />
                                  )}
                                  <span className="text-xs font-medium text-zinc-900 dark:text-white truncate">
                                    {col.title}
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  title={`Send ${col.title}`}
                                  aria-label={`Send ${col.title} to chat`}
                                  onClick={() => void handleQuickSendRef(colRef)}
                                  className="w-6 h-6 rounded flex items-center justify-center text-zinc-400 hover:text-[#FF2469] hover:bg-white dark:hover:bg-white/10 cursor-pointer shrink-0"
                                >
                                  <Send className="w-3 h-3" />
                                </button>
                              </div>

                              {!isCollapsed && hasKids && (
                                <div className="space-y-0.5">
                                  {subCols.map((sub) => renderTreeNode(sub, depth + 1))}
                                  {colNodes.map((n) => {
                                    const nRef: DraftAttachment = {
                                      kind: 'node',
                                      id: n.id,
                                      title: n.title,
                                      subtitle: n.source || 'Site',
                                      url: n.url,
                                    };
                                    return (
                                      <div
                                        key={n.id}
                                        style={{ paddingLeft: `${(depth + 1) * 12 + 16}px` }}
                                        className="flex items-center gap-1 pr-1 py-1 rounded-lg hover:bg-zinc-100 dark:hover:bg-white/6 group"
                                      >
                                        <button
                                          type="button"
                                          onClick={() => onOpenNode(n.id)}
                                          className="min-w-0 flex-1 flex items-center gap-1.5 text-left cursor-pointer"
                                        >
                                          <Globe className="w-3 h-3 text-zinc-400 shrink-0" />
                                          <span className="text-xs text-zinc-700 dark:text-zinc-300 truncate">
                                            {n.title}
                                          </span>
                                        </button>
                                        <button
                                          type="button"
                                          title={`Send ${n.title}`}
                                          aria-label={`Send ${n.title} to chat`}
                                          onClick={() => void handleQuickSendRef(nRef)}
                                          className="w-6 h-6 rounded flex items-center justify-center text-zinc-400 hover:text-[#FF2469] hover:bg-white dark:hover:bg-white/10 cursor-pointer shrink-0"
                                        >
                                          <Send className="w-3 h-3" />
                                        </button>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          );
                        };

                        return treeData.rootCols.map((col) => renderTreeNode(col, 0));
                      })()}

                      {treeData.unfiledNodes.length > 0 && (
                        <div className="pt-2 mt-2 border-t border-zinc-200 dark:border-white/10 space-y-0.5">
                          <div className="px-2 pb-1 text-[10px] font-medium uppercase tracking-wider text-zinc-400">
                            Unsorted
                          </div>
                          {treeData.unfiledNodes.map((n) => {
                            const nRef: DraftAttachment = {
                              kind: 'node',
                              id: n.id,
                              title: n.title,
                              subtitle: n.source || 'Site',
                              url: n.url,
                            };
                            return (
                              <div
                                key={n.id}
                                className="flex items-center gap-1 pl-2 pr-1 py-1 rounded-lg hover:bg-zinc-100 dark:hover:bg-white/6"
                              >
                                <button
                                  type="button"
                                  onClick={() => onOpenNode(n.id)}
                                  className="min-w-0 flex-1 flex items-center gap-1.5 text-left cursor-pointer"
                                >
                                  <Globe className="w-3 h-3 text-zinc-400 shrink-0" />
                                  <span className="text-xs text-zinc-700 dark:text-zinc-300 truncate">
                                    {n.title}
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  title={`Send ${n.title}`}
                                  aria-label={`Send ${n.title} to chat`}
                                  onClick={() => void handleQuickSendRef(nRef)}
                                  className="w-6 h-6 rounded flex items-center justify-center text-zinc-400 hover:text-[#FF2469] hover:bg-white dark:hover:bg-white/10 cursor-pointer shrink-0"
                                >
                                  <Send className="w-3 h-3" />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {treeData.rootCols.length === 0 && treeData.unfiledNodes.length === 0 && (
                        <div className="py-6 text-center text-xs text-zinc-400">
                          No matching items.
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </aside>
      )}

      {/* New Channel Modal */}
      {newChannelOpen && (
        <div
          onClick={() => setNewChannelOpen(false)}
          className="fixed inset-0 z-[80] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <form
            onSubmit={(e) => void handleCreateChannelSubmit(e)}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-xl border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0B0B0E] shadow-2xl p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="text-sm font-semibold text-zinc-900 dark:text-white">
                Create channel
              </div>
              <button
                type="button"
                onClick={() => setNewChannelOpen(false)}
                className="w-6 h-6 rounded flex items-center justify-center text-zinc-400 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
                Channel name
              </label>
              <input
                type="text"
                autoFocus
                required
                value={newChannelName}
                onChange={(e) => setNewChannelName(e.target.value)}
                placeholder="e.g. specs, budget, shipping"
                className="w-full h-9 px-3 rounded-lg border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-[#121218] text-xs text-zinc-900 dark:text-white focus:outline-none focus:border-[#FF2469]"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
                Description
              </label>
              <input
                type="text"
                value={newChannelDesc}
                onChange={(e) => setNewChannelDesc(e.target.value)}
                placeholder="What is this channel for?"
                className="w-full h-9 px-3 rounded-lg border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-[#121218] text-xs text-zinc-900 dark:text-white focus:outline-none focus:border-[#FF2469]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setNewChannelOpen(false)}
                className="h-8 px-3 rounded-lg border border-zinc-200 dark:border-white/12 text-xs text-zinc-600 dark:text-zinc-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!newChannelName.trim() || creatingChannel}
                className={`h-8 px-4 rounded-lg text-xs font-semibold disabled:opacity-40 cursor-pointer ${accentTheme.sendButtonClass}`}
              >
                Create
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
