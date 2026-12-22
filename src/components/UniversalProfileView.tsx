import { Suspense, lazy, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ArrowUpRight,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  ExternalLink,
  FileText,
  Folder,
  FolderOpen,
  GitBranch,
  Globe,
  Loader2,
  Lock,
  LogOut,
  MapPin,
  MessageSquare,
  Pencil,
  Search,
  Share2,
  ShieldCheck,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  BranchMessage,
  CollectionItem,
  DecisionEvent,
  FriendRecord,
  FriendRequest,
  LoopNode,
  ProfileTarget,
  Space,
  SpaceMember,
  SpaceVisibility,
  UserMembership,
  UsernameRecord,
  UserPublicProfile,
} from '../types/wishloop';
import { formatPriceDisplay, formatTimestamp, sanitizeExternalHref } from '../utils/urlSafety';
import {
  canAccessResolved,
  resolveCollectionVisibility,
  resolveNodeVisibility,
} from '../utils/visibility';
import { DecisionStatusLabel, NodeTypeLabel } from './StatusIndicator';
import { CustomSelect } from './ui/CustomSelect';
import { SortControlButton } from './ui/SortControlButton';
import { UserAvatar } from './ui/UserAvatar';
import { uploadMediaFile } from '../services/wishloopService';
import { sortItemsWithState, type SortState } from '../utils/sortEngine';
import { toUserFacingError } from '../utils/safeErrors.ts';
const AvatarPickerModal = lazy(() =>
  import('./AvatarPickerModal').then((m) => ({ default: m.AvatarPickerModal }))
);

export interface UniversalProfileViewProps {
  mode: 'self' | 'peer';
  currentUserId: string;
  target?: ProfileTarget | null;
  fallbackDisplayName?: string;
  fallbackEmail?: string;
  fallbackPhotoUrl?: string;
  profileDetails?: Partial<UserPublicProfile> | null;
  loading?: boolean;
  memberships: UserMembership[];
  activeSpace?: Space | null;
  activeSpaceMembers: SpaceMember[];
  allCollections?: CollectionItem[];
  allSpaces?: Record<string, Space>;
  allCollectionsBySpace?: Record<string, CollectionItem[]>;
  allMembersBySpace?: Record<string, SpaceMember[]>;
  peerShowcase?: {
    spaces: Space[];
    collections: CollectionItem[];
    nodes: LoopNode[];
  };
  friends: FriendRecord[];
  friendRequests?: FriendRequest[];
  nodes: LoopNode[];
  messages: BranchMessage[];
  decisions?: DecisionEvent[];
  canShareActiveSpace?: boolean;
  onSaveProfile?: (updates: {
    displayName: string;
    headline: string;
    bio: string;
    location: string;
    website: string;
    photoUrl?: string;
  }) => Promise<void>;
  onSignOut?: () => void;
  onSendFriendRequest?: (record: UsernameRecord) => Promise<void> | void;
  onRespondFriendRequest?: (
    req: FriendRequest,
    decision: 'accepted' | 'declined'
  ) => Promise<void> | void;
  onCancelFriendRequest?: (requestId: string) => Promise<void> | void;
  onRemoveFriend?: (friendUid: string) => Promise<void> | void;
  onShareActiveSpace?: (target: ProfileTarget, role: 'editor' | 'viewer') => Promise<void> | void;
  onOpenSearchPopup?: () => void;
  onOpenProfile: (target: ProfileTarget) => void;
  onSelectSpace?: (spaceId: string, collectionId?: string) => void;
  onOpenShareSpace?: (spaceId: string) => void;
  onOpenNode?: (spaceId: string, nodeId: string) => void;
  onCloseModal?: () => void;
}

type ProfileTab = 'showcase' | 'connections' | 'activity';
type ShowcaseFilter = 'all' | 'public' | 'shared';

export function UniversalProfileView({
  mode,
  currentUserId,
  target,
  fallbackDisplayName = 'Member',
  fallbackEmail = '',
  fallbackPhotoUrl = '',
  profileDetails,
  loading = false,
  memberships,
  activeSpace,
  activeSpaceMembers,
  allCollections = [],
  allSpaces,
  allCollectionsBySpace,
  allMembersBySpace,
  peerShowcase,
  friends,
  friendRequests = [],
  nodes,
  messages,
  decisions = [],
  canShareActiveSpace = false,
  onSaveProfile,
  onSignOut,
  onSendFriendRequest,
  onRespondFriendRequest,
  onCancelFriendRequest,
  onRemoveFriend,
  onShareActiveSpace,
  onOpenSearchPopup,
  onOpenProfile,
  onSelectSpace,
  onOpenShareSpace,
  onOpenNode,
  onCloseModal,
}: UniversalProfileViewProps) {
  const isSelf = mode === 'self';
  const subjectUid = isSelf ? currentUserId : target?.uid || '';

  const [tab, setTab] = useState<ProfileTab>('showcase');
  const [editing, setEditing] = useState(false);
  const [avatarPickerOpen, setAvatarPickerOpen] = useState(false);
  const avatarFileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingAvatarFile, setPendingAvatarFile] = useState<File | null>(null);
  const [pendingAvatarPreviewUrl, setPendingAvatarPreviewUrl] = useState('');
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [avatarUploadError, setAvatarUploadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [copiedHandle, setCopiedHandle] = useState(false);
  const [shareRole, setShareRole] = useState<'editor' | 'viewer'>('editor');
  const [busyKey, setBusyKey] = useState('');
  const [expandedShowcaseSpaces, setExpandedShowcaseSpaces] = useState<Record<string, boolean>>({});
  const [expandedShowcaseFolders, setExpandedShowcaseFolders] = useState<Record<string, boolean>>({});
  const [connectionFilter, setConnectionFilter] = useState<'all' | 'incoming' | 'sent' | 'approved'>('all');
  const [connectionsQuery, setConnectionsQuery] = useState('');
  const [connectionSort, setConnectionSort] = useState<SortState<'name' | 'handle'>>({
    field: 'name',
    direction: 'default',
  });

  const resolvedDisplayName =
    profileDetails?.displayName ||
    (isSelf ? fallbackDisplayName : target?.displayName) ||
    'Member';
  const resolvedUsername = profileDetails?.username || target?.username || '';
  const resolvedHeadline = profileDetails?.headline || '';
  const resolvedBio = profileDetails?.bio || '';
  const resolvedLocation = profileDetails?.location || '';
  const resolvedWebsite = sanitizeExternalHref(profileDetails?.website || '');
  const resolvedPhotoUrl =
    profileDetails?.photoUrl !== undefined
      ? profileDetails.photoUrl
      : (isSelf ? fallbackPhotoUrl : target?.photoUrl) || '';

  const [draftName, setDraftName] = useState(resolvedDisplayName);
  const [draftHeadline, setDraftHeadline] = useState(resolvedHeadline);
  const [draftBio, setDraftBio] = useState(resolvedBio);
  const [draftLocation, setDraftLocation] = useState(resolvedLocation);
  const [draftWebsite, setDraftWebsite] = useState(profileDetails?.website || '');
  const [draftPhotoUrl, setDraftPhotoUrl] = useState(resolvedPhotoUrl);

  useEffect(() => {
    setDraftName(resolvedDisplayName);
    setDraftHeadline(resolvedHeadline);
    setDraftBio(resolvedBio);
    setDraftLocation(resolvedLocation);
    setDraftWebsite(profileDetails?.website || '');
    setDraftPhotoUrl(resolvedPhotoUrl);
  }, [
    resolvedDisplayName,
    resolvedHeadline,
    resolvedBio,
    resolvedLocation,
    profileDetails?.website,
    resolvedPhotoUrl,
  ]);

  useEffect(() => {
    setTab('showcase');
    setEditing(false);
    setAvatarPickerOpen(false);
    setCopiedHandle(false);
  }, [subjectUid, mode, isSelf]);

  useEffect(() => {
    if (!editing) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !avatarPickerOpen && !pendingAvatarFile) setEditing(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editing, avatarPickerOpen, pendingAvatarFile]);

  useEffect(() => {
    if (!pendingAvatarFile) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !avatarUploading) {
        setPendingAvatarFile(null);
        setAvatarUploadError('');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pendingAvatarFile, avatarUploading]);

  useEffect(() => {
    return () => {
      if (pendingAvatarPreviewUrl) {
        URL.revokeObjectURL(pendingAvatarPreviewUrl);
      }
    };
  }, [pendingAvatarPreviewUrl]);

  const incomingPendingRequests = useMemo(
    () => friendRequests.filter((r) => r.status === 'pending' && r.toUid === currentUserId),
    [friendRequests, currentUserId]
  );
  const outgoingPendingRequests = useMemo(
    () => friendRequests.filter((r) => r.status === 'pending' && r.fromUid === currentUserId),
    [friendRequests, currentUserId]
  );

  const unifiedConnectionRows = useMemo(() => {
    type Row =
      | { kind: 'incoming'; key: string; uid: string; displayName: string; username: string; photoUrl?: string; req: FriendRequest }
      | { kind: 'sent'; key: string; uid: string; displayName: string; username: string; photoUrl?: string; req: FriendRequest }
      | { kind: 'approved'; key: string; uid: string; displayName: string; username: string; photoUrl?: string };

    const allRows: Row[] = [
      ...incomingPendingRequests.map((req) => ({
        kind: 'incoming' as const,
        key: `in:${req.id}`,
        uid: req.fromUid,
        displayName: req.fromDisplayName,
        username: req.fromUsername,
        photoUrl: req.fromPhotoUrl,
        req,
      })),
      ...outgoingPendingRequests.map((req) => ({
        kind: 'sent' as const,
        key: `out:${req.id}`,
        uid: req.toUid,
        displayName: req.toDisplayName,
        username: req.toUsername,
        photoUrl: req.toPhotoUrl,
        req,
      })),
      ...friends.map((friend) => ({
        kind: 'approved' as const,
        key: `fr:${friend.uid}`,
        uid: friend.uid,
        displayName: friend.displayName,
        username: friend.username,
        photoUrl: friend.photoUrl,
      })),
    ];

    const byFilter =
      connectionFilter === 'all'
        ? allRows
        : allRows.filter((r) => r.kind === connectionFilter);

    const q = connectionsQuery.trim().toLowerCase();
    const filtered = !q
      ? byFilter
      : byFilter.filter(
          (r) =>
            (r.displayName || '').toLowerCase().includes(q) ||
            (r.username || '').toLowerCase().includes(q)
        );
    return sortItemsWithState(filtered, connectionSort, {
      name: { type: 'text', get: (r) => r.displayName || r.username || '' },
      handle: { type: 'text', get: (r) => r.username || '' },
    });
  }, [incomingPendingRequests, outgoingPendingRequests, friends, connectionFilter, connectionsQuery, connectionSort]);

  const isAcceptedFriend = useMemo(
    () => Boolean(!isSelf && subjectUid && friends.some((f) => f.uid === subjectUid)),
    [isSelf, subjectUid, friends]
  );
  const peerIncomingReq = useMemo(
    () =>
      !isSelf && subjectUid
        ? incomingPendingRequests.find((r) => r.fromUid === subjectUid) || null
        : null,
    [isSelf, subjectUid, incomingPendingRequests]
  );
  const peerOutgoingReq = useMemo(
    () =>
      !isSelf && subjectUid
        ? outgoingPendingRequests.find((r) => r.toUid === subjectUid) || null
        : null,
    [isSelf, subjectUid, outgoingPendingRequests]
  );

  const isInActiveSpace = Boolean(
    !isSelf && subjectUid && activeSpaceMembers.some((m) => m.uid === subjectUid)
  );
  const viewerSpaceIds = useMemo(() => new Set(memberships.map((m) => m.spaceId)), [memberships]);

  // Build Showcase Spaces -> Visible Folders/Pages -> Items (strict canonical visibility gating)
  const showcaseSpaces = useMemo(() => {
    const groups: {
      space: Space;
      role?: string;
      folders: { folder: CollectionItem | null; effectiveVis: SpaceVisibility; nodes: LoopNode[] }[];
      hiddenPrivateCount: number;
      totalVisibleItems: number;
    }[] = [];

    if (isSelf) {
      for (const m of memberships) {
        const sp =
          allSpaces?.[m.spaceId] ||
          (activeSpace?.id === m.spaceId
            ? activeSpace
            : ({
                id: m.spaceId,
                name: m.spaceName,
                description: '',
                visibility: m.visibility,
                ownerId: currentUserId,
                ownerName: resolvedDisplayName,
                defaultCurrency: 'INR',
                memberCount: 1,
                nodeCount: 0,
                createdAt: null,
                updatedAt: null,
              } as Space));

        const spCols =
          allCollectionsBySpace?.[m.spaceId] ||
          (activeSpace?.id === m.spaceId ? allCollections : []);
        const spNodes = nodes.filter((n) => n.spaceId === m.spaceId);

        const folders: {
          folder: CollectionItem | null;
          effectiveVis: SpaceVisibility;
          nodes: LoopNode[];
        }[] = spCols.map((col) => ({
          folder: col,
          effectiveVis: resolveCollectionVisibility(sp.visibility, spCols, col, sp.name).visibility,
          nodes: spNodes.filter((n) => n.collectionId === col.id),
        }));
        const unfiled = spNodes.filter(
          (n) => !n.collectionId || !spCols.some((c) => c.id === n.collectionId)
        );
        if (unfiled.length > 0) {
          folders.push({ folder: null, effectiveVis: sp.visibility, nodes: unfiled });
        }

        groups.push({
          space: sp,
          role: m.role,
          folders,
          hiddenPrivateCount: 0,
          totalVisibleItems: spNodes.length,
        });
      }
      return groups;
    }

    // Peer showcase: combine fetched peerShowcase + any mutual loaded spaces
    if (!subjectUid) return [];
    const candidateSpaces = new Map<string, Space>();

    if (peerShowcase) {
      for (const sp of peerShowcase.spaces) {
        candidateSpaces.set(sp.id, sp);
      }
    }
    if (allSpaces) {
      for (const sp of Object.values(allSpaces)) {
        const spMembers = allMembersBySpace?.[sp.id] || [];
        const targetParticipates =
          sp.ownerId === subjectUid || spMembers.some((m) => m.uid === subjectUid);
        if (!targetParticipates) continue;
        if (
          sp.visibility === 'public' ||
          (sp.visibility === 'shared' && (isAcceptedFriend || viewerSpaceIds.has(sp.id)))
        ) {
          candidateSpaces.set(sp.id, sp);
        }
      }
    }
    if (
      activeSpace &&
      (activeSpace.ownerId === subjectUid || activeSpaceMembers.some((m) => m.uid === subjectUid))
    ) {
      if (
        activeSpace.visibility === 'public' ||
        (activeSpace.visibility === 'shared' &&
          (isAcceptedFriend || viewerSpaceIds.has(activeSpace.id)))
      ) {
        candidateSpaces.set(activeSpace.id, activeSpace);
      }
    }

    for (const sp of candidateSpaces.values()) {
      const viewerIsMember = viewerSpaceIds.has(sp.id);
      const isViewerSpaceOwner = sp.ownerId === currentUserId;
      if (sp.visibility === 'private' && !isViewerSpaceOwner) continue;
      if (sp.visibility === 'shared' && !isAcceptedFriend && !viewerIsMember) continue;

      const rawCols =
        allCollectionsBySpace?.[sp.id] ||
        (sp.id === activeSpace?.id
          ? allCollections
          : (peerShowcase?.collections || []).filter((c) => c.spaceId === sp.id));

      const rawNodes =
        sp.id === activeSpace?.id || allSpaces?.[sp.id]
          ? nodes.filter((n) => n.spaceId === sp.id)
          : (peerShowcase?.nodes || []).filter((n) => n.spaceId === sp.id);

      const resolvedByCol = new Map(
        rawCols.map((c) => [c.id, resolveCollectionVisibility(sp.visibility, rawCols, c, sp.name)])
      );
      const visibleCols = rawCols.filter((c) => {
        const res = resolvedByCol.get(c.id)!;
        if (!canAccessResolved(res, currentUserId, isViewerSpaceOwner, c.createdBy)) return false;
        if (res.visibility === 'shared' && !isAcceptedFriend && !viewerIsMember) return false;
        return res.visibility !== 'private' || isViewerSpaceOwner;
      });
      const visibleColIds = new Set(visibleCols.map((c) => c.id));
      const hiddenPrivateCount = rawCols.length - visibleCols.length;

      const visibleNodes = rawNodes.filter((n) => {
        if (n.collectionId && !visibleColIds.has(n.collectionId)) return false;
        const res = resolveNodeVisibility(sp.visibility, rawCols, n, sp.name);
        if (!canAccessResolved(res, currentUserId, isViewerSpaceOwner, n.sharerId)) return false;
        if (res.visibility === 'shared' && !isAcceptedFriend && !viewerIsMember) return false;
        return res.visibility !== 'private' || isViewerSpaceOwner;
      });

      const folders: {
        folder: CollectionItem | null;
        effectiveVis: SpaceVisibility;
        nodes: LoopNode[];
      }[] = visibleCols.map((col) => ({
        folder: col,
        effectiveVis: resolvedByCol.get(col.id)!.visibility,
        nodes: visibleNodes.filter((n) => n.collectionId === col.id),
      }));
      const unfiled = visibleNodes.filter(
        (n) => !n.collectionId || !rawCols.some((c) => c.id === n.collectionId)
      );
      if (unfiled.length > 0) {
        folders.push({ folder: null, effectiveVis: sp.visibility, nodes: unfiled });
      }

      groups.push({
        space: sp,
        folders,
        hiddenPrivateCount,
        totalVisibleItems: visibleNodes.length,
      });
    }

    return groups;
  }, [
    isSelf,
    memberships,
    allSpaces,
    activeSpace,
    allCollectionsBySpace,
    allCollections,
    nodes,
    currentUserId,
    resolvedDisplayName,
    subjectUid,
    peerShowcase,
    allMembersBySpace,
    activeSpaceMembers,
    isAcceptedFriend,
    viewerSpaceIds,
  ]);

  const filteredShowcaseSpaces = showcaseSpaces;

  // Peer Mutual Collaborators + Mutual Activity
  const mutualCollaborators = useMemo(() => {
    if (isSelf || !subjectUid) return [];
    const map = new Map<string, ProfileTarget>();
    const consider = (uid: string, displayName: string, username?: string, photoUrl?: string) => {
      if (!uid || uid === subjectUid || uid === currentUserId) return;
      if (!map.has(uid)) map.set(uid, { uid, displayName, username, photoUrl });
    };

    for (const g of showcaseSpaces) {
      for (const m of allMembersBySpace?.[g.space.id] || []) {
        consider(m.uid, m.displayName, m.username, m.photoUrl);
      }
      if (g.space.id === activeSpace?.id) {
        for (const m of activeSpaceMembers) {
          consider(m.uid, m.displayName, m.username, m.photoUrl);
        }
      }
    }
    return Array.from(map.values());
  }, [isSelf, subjectUid, currentUserId, showcaseSpaces, allMembersBySpace, activeSpace?.id, activeSpaceMembers]);

  const activityItems = useMemo(() => {
    const visibleSpaceIds = new Set(showcaseSpaces.map((g) => g.space.id));
    const visibleNodeMap = new Map<string, LoopNode>();
    for (const g of showcaseSpaces) {
      for (const f of g.folders) {
        for (const n of f.nodes) visibleNodeMap.set(n.id, n);
      }
    }

    const relevantMessages = messages
      .filter(
        (m) =>
          visibleSpaceIds.has(m.spaceId) &&
          visibleNodeMap.has(m.nodeId) &&
          m.messageType !== 'decision_event' &&
          (isSelf ? m.authorId === currentUserId || m.requestedFromId === currentUserId : m.authorId === subjectUid || m.requestedFromId === subjectUid)
      )
      .slice(0, 14);

    const relevantDecisions = decisions
      .filter(
        (d) =>
          visibleSpaceIds.has(d.spaceId) &&
          visibleNodeMap.has(d.nodeId) &&
          (isSelf ? d.actorId === currentUserId : d.actorId === subjectUid)
      )
      .slice(0, 10);

    return { visibleNodeMap, relevantMessages, relevantDecisions };
  }, [showcaseSpaces, messages, decisions, isSelf, currentUserId, subjectUid]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!onSaveProfile) return;
    if (!draftName.trim()) {
      setSaveError('Display name is required.');
      return;
    }
    setSaveError('');
    setSaving(true);
    try {
      await onSaveProfile({
        displayName: draftName.trim(),
        headline: draftHeadline.trim(),
        bio: draftBio.trim(),
        location: draftLocation.trim(),
        website: draftWebsite.trim(),
        photoUrl: draftPhotoUrl,
      });
      setEditing(false);
    } catch (err) {
      setSaveError(toUserFacingError(err, 'Could not update profile.'));
    } finally {
      setSaving(false);
    }
  };

  const handleSelectAvatar = async (nextRef: string) => {
    setDraftPhotoUrl(nextRef);
    setAvatarPickerOpen(false);
    if (!editing && onSaveProfile) {
      setSaving(true);
      setSaveError('');
      try {
        await onSaveProfile({
          displayName: resolvedDisplayName,
          headline: resolvedHeadline,
          bio: resolvedBio,
          location: resolvedLocation,
          website: profileDetails?.website || '',
          photoUrl: nextRef,
        });
      } catch (err) {
        setSaveError(toUserFacingError(err, 'Could not save avatar.'));
      } finally {
        setSaving(false);
      }
    }
  };

  const openAvatarFilePicker = () => {
    setAvatarUploadError('');
    avatarFileInputRef.current?.click();
  };

  const handleAvatarFileChosen = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const allowed = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
    if (!allowed.includes(file.type)) {
      setAvatarUploadError('Please select a PNG, JPG, WebP, or GIF image.');
      setPendingAvatarFile(null);
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setAvatarUploadError('Image must be 10 MB or smaller.');
      setPendingAvatarFile(null);
      return;
    }
    if (pendingAvatarPreviewUrl) URL.revokeObjectURL(pendingAvatarPreviewUrl);
    setPendingAvatarPreviewUrl(URL.createObjectURL(file));
    setPendingAvatarFile(file);
    setAvatarUploadError('');
  };

  const closeAvatarPreview = () => {
    if (avatarUploading) return;
    if (pendingAvatarPreviewUrl) URL.revokeObjectURL(pendingAvatarPreviewUrl);
    setPendingAvatarPreviewUrl('');
    setPendingAvatarFile(null);
    setAvatarUploadError('');
  };

  const handleConfirmAvatarUpload = async () => {
    if (!pendingAvatarFile || !onSaveProfile) return;
    setAvatarUploading(true);
    setAvatarUploadError('');
    try {
      const uploaded = await uploadMediaFile(pendingAvatarFile);
      const absoluteUrl = /^https?:\/\//i.test(uploaded.url)
        ? uploaded.url
        : `${window.location.origin}${uploaded.url.startsWith('/') ? '' : '/'}${uploaded.url}`;

      if (editing) {
        setDraftPhotoUrl(absoluteUrl);
      } else {
        await onSaveProfile({
          displayName: resolvedDisplayName,
          headline: resolvedHeadline,
          bio: resolvedBio,
          location: resolvedLocation,
          website: profileDetails?.website || '',
          photoUrl: absoluteUrl,
        });
      }
      if (pendingAvatarPreviewUrl) URL.revokeObjectURL(pendingAvatarPreviewUrl);
      setPendingAvatarPreviewUrl('');
      setPendingAvatarFile(null);
    } catch (err) {
      setAvatarUploadError(
        toUserFacingError(err, 'Could not upload profile photo. Please try again.')
      );
    } finally {
      setAvatarUploading(false);
    }
  };

  const handleCopyUsername = async () => {
    if (!resolvedUsername) return;
    try {
      await navigator.clipboard.writeText(`@${resolvedUsername}`);
      setCopiedHandle(true);
      setTimeout(() => setCopiedHandle(false), 1600);
    } catch {
      // Ignore clipboard error
    }
  };

  const runBusy = async (key: string, fn?: () => Promise<void> | void) => {
    if (!fn) return;
    setBusyKey(key);
    try {
      await fn();
    } finally {
      setBusyKey('');
    }
  };

  const connectionsCount = isSelf
    ? friends.length + incomingPendingRequests.length + outgoingPendingRequests.length
    : mutualCollaborators.length + (isAcceptedFriend ? 1 : 0);

  const activityCount =
    activityItems.relevantMessages.length + activityItems.relevantDecisions.length;

  const totalVisibleShowcaseItems = useMemo(
    () => showcaseSpaces.reduce((sum, g) => sum + g.totalVisibleItems, 0),
    [showcaseSpaces]
  );

  const tabs: { id: ProfileTab; label: string; count: number; icon: typeof Globe }[] = isSelf
    ? [
        {
          id: 'showcase',
          label: 'Spaces & Saved',
          count: showcaseSpaces.length,
          icon: FolderOpen,
        },
        {
          id: 'connections',
          label: 'Friends & Requests',
          count: connectionsCount,
          icon: Users,
        },
        {
          id: 'activity',
          label: 'Contributions',
          count: activityCount,
          icon: GitBranch,
        },
      ]
    : [
        {
          id: 'showcase',
          label: 'Shared & Public',
          count: showcaseSpaces.length,
          icon: Globe,
        },
        {
          id: 'connections',
          label: 'Network & Mutuals',
          count: connectionsCount,
          icon: Users,
        },
        {
          id: 'activity',
          label: 'Contributions',
          count: activityCount,
          icon: GitBranch,
        },
      ];

  const handleOpenPeerNode = (spaceId: string, nodeId: string) => {
    if (onCloseModal) onCloseModal();
    onOpenNode?.(spaceId, nodeId);
  };

  const handleSwitchTarget = (next: ProfileTarget) => {
    onOpenProfile(next);
  };

  return (
    <div className="max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-[296px_minmax(0,1fr)] gap-5 items-start">
      {/* Left Rail: Compact Identity Card + Actions */}
      <aside className="relative lg:sticky lg:top-4 bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl p-5 space-y-4">
        {isSelf && onSaveProfile && (
          <button
            type="button"
            onClick={() => {
              setDraftName(resolvedDisplayName);
              setDraftHeadline(resolvedHeadline);
              setDraftBio(resolvedBio);
              setDraftLocation(resolvedLocation);
              setDraftWebsite(profileDetails?.website || '');
              setDraftPhotoUrl(resolvedPhotoUrl);
              setSaveError('');
              setEditing(true);
            }}
            aria-label="Edit profile"
            title="Edit profile"
            className="absolute top-3.5 right-3.5 w-8 h-8 rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0E0E12] text-zinc-500 dark:text-zinc-400 hover:text-[#E11D58] dark:hover:text-[#FF5C8D] hover:border-[#FF2469]/50 hover:bg-rose-50/70 dark:hover:bg-[#FF2469]/12 flex items-center justify-center transition-colors cursor-pointer"
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>
        )}
        <div className={`flex items-start gap-3.5 ${isSelf && onSaveProfile ? 'pr-9' : ''}`}>
          {isSelf && onSaveProfile ? (
            <button
              type="button"
              onClick={openAvatarFilePicker}
              title="Upload profile photo"
              aria-label="Upload profile photo"
              className="relative group/avatar shrink-0 cursor-pointer rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF2469]/60"
            >
              <UserAvatar
                name={resolvedDisplayName}
                photoUrl={resolvedPhotoUrl}
                size="xl"
                accent
              />
              <span className="absolute inset-0 rounded-2xl bg-black/50 opacity-0 group-hover/avatar:opacity-100 group-focus-visible/avatar:opacity-100 transition-opacity motion-reduce:transition-none flex items-center justify-center text-white">
                <Camera className="w-4 h-4" />
              </span>
            </button>
          ) : (
            <UserAvatar
              name={resolvedDisplayName}
              photoUrl={resolvedPhotoUrl}
              size="xl"
              accent={isSelf}
            />
          )}

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-1.5">
              <h1 className="text-base font-semibold text-zinc-900 dark:text-white tracking-tight truncate">
                {resolvedDisplayName}
              </h1>
              {loading && <Loader2 className="w-3.5 h-3.5 text-zinc-400 animate-spin shrink-0" />}
            </div>

            {resolvedUsername && (
              <button
                type="button"
                onClick={() => void handleCopyUsername()}
                title="Copy handle"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-white/5 font-mono text-[11px] text-zinc-600 dark:text-zinc-300 hover:border-[#FF2469]/40 cursor-pointer max-w-full"
              >
                <span className="truncate">@{resolvedUsername}</span>
                {copiedHandle ? (
                  <Check className="w-3 h-3 text-emerald-500 shrink-0" />
                ) : (
                  <Copy className="w-3 h-3 text-zinc-400 shrink-0" />
                )}
              </button>
            )}

            {!isSelf && isAcceptedFriend && (
              <div>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-emerald-200/80 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
                  <ShieldCheck className="w-3 h-3" />
                  <span>Connected</span>
                </span>
              </div>
            )}
          </div>
        </div>

        <div className="space-y-1.5">
          {resolvedHeadline ? (
            <p className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
              {resolvedHeadline}
            </p>
          ) : (
            isSelf &&
            fallbackEmail && <p className="text-xs text-zinc-400 truncate">{fallbackEmail}</p>
          )}

          {resolvedBio && (
            <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
              {resolvedBio}
            </p>
          )}

          {(resolvedLocation || resolvedWebsite) && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
              {resolvedLocation && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3 h-3 shrink-0" />
                  <span>{resolvedLocation}</span>
                </span>
              )}
              {resolvedWebsite && (
                <a
                  href={resolvedWebsite}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[#E11D58] dark:text-[#FF4081] hover:underline min-w-0"
                >
                  <Globe className="w-3 h-3 shrink-0" />
                  <span className="truncate max-w-[190px]">
                    {resolvedWebsite.replace(/^https?:\/\//, '')}
                  </span>
                  <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                </a>
              )}
            </div>
          )}
        </div>

        {/* Compact Metric Strip */}
        <div className="grid grid-cols-3 divide-x divide-zinc-100 dark:divide-white/8 border-y border-zinc-100 dark:border-white/8 py-2.5 text-center">
          <div>
            <div className="text-sm font-semibold font-mono tabular-nums text-zinc-900 dark:text-white">
              {showcaseSpaces.length}
            </div>
            <div className="text-[10px] text-zinc-400">Spaces</div>
          </div>
          <div>
            <div className="text-sm font-semibold font-mono tabular-nums text-zinc-900 dark:text-white">
              {totalVisibleShowcaseItems}
            </div>
            <div className="text-[10px] text-zinc-400">Items</div>
          </div>
          <div>
            <div className="text-sm font-semibold font-mono tabular-nums text-zinc-900 dark:text-white">
              {isSelf ? friends.length : mutualCollaborators.length}
            </div>
            <div className="text-[10px] text-zinc-400">{isSelf ? 'Friends' : 'Mutual'}</div>
          </div>
        </div>

        {/* Compact Action Controls */}
        <div className="space-y-2">
          {isSelf && onSignOut && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onSignOut}
                aria-label="Sign out"
                title="Sign out"
                className="w-full h-8 px-3 rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0E0E12] text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:border-rose-300 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50/70 dark:hover:bg-rose-500/10 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign out</span>
              </button>
            </div>
          )}

          {!isSelf && (
            <div className="flex flex-wrap items-center gap-2">
              {isAcceptedFriend ? (
                onRemoveFriend && (
                  <button
                    type="button"
                    disabled={busyKey === 'friend'}
                    onClick={() => void runBusy('friend', () => onRemoveFriend(subjectUid))}
                    title="Remove friend connection"
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 h-8 rounded-lg border border-zinc-200 dark:border-white/15 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:border-red-300 hover:text-red-600 cursor-pointer disabled:opacity-50"
                  >
                    <UserCheck className="w-3.5 h-3.5 text-[#FF2469]" />
                    <span>Friends</span>
                  </button>
                )
              ) : peerIncomingReq ? (
                <div className="w-full grid grid-cols-2 gap-1.5">
                  {onRespondFriendRequest && (
                    <>
                      <button
                        type="button"
                        disabled={busyKey === 'accept'}
                        onClick={() =>
                          void runBusy('accept', () =>
                            onRespondFriendRequest(peerIncomingReq, 'accepted')
                          )
                        }
                        className="inline-flex items-center justify-center gap-1 px-3 h-8 rounded-lg bg-[#FF2469] text-white text-xs font-medium hover:bg-[#E11D58] cursor-pointer disabled:opacity-50"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Accept</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyKey === 'decline'}
                        onClick={() =>
                          void runBusy('decline', () =>
                            onRespondFriendRequest(peerIncomingReq, 'declined')
                          )
                        }
                        className="px-2.5 h-8 rounded-lg border border-zinc-200 dark:border-white/15 text-xs text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10 cursor-pointer disabled:opacity-50"
                      >
                        Decline
                      </button>
                    </>
                  )}
                </div>
              ) : peerOutgoingReq ? (
                <button
                  type="button"
                  disabled={busyKey === 'cancel'}
                  onClick={() =>
                    void runBusy('cancel', () => onCancelFriendRequest?.(peerOutgoingReq.id))
                  }
                  title="Click to cancel pending request"
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 h-8 rounded-lg border border-amber-300/70 dark:border-amber-500/30 bg-amber-50/70 dark:bg-amber-500/10 text-xs font-medium text-amber-700 dark:text-amber-300 hover:bg-amber-100/70 cursor-pointer disabled:opacity-50"
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>Pending</span>
                </button>
              ) : (
                onSendFriendRequest &&
                resolvedUsername && (
                  <button
                    type="button"
                    disabled={busyKey === 'request'}
                    onClick={() =>
                      void runBusy('request', () =>
                        onSendFriendRequest({
                          uid: subjectUid,
                          username: resolvedUsername,
                          usernameLower: resolvedUsername.toLowerCase(),
                          displayName: resolvedDisplayName,
                          photoUrl: profileDetails?.photoUrl || target?.photoUrl || '',
                          createdAt: null,
                        })
                      )
                    }
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 h-8 rounded-lg bg-[#FF2469] text-white text-xs font-medium hover:bg-[#E11D58] cursor-pointer disabled:opacity-50"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Request Friend</span>
                  </button>
                )
              )}

              {canShareActiveSpace &&
                isAcceptedFriend &&
                !isInActiveSpace &&
                onShareActiveSpace &&
                target && (
                  <div className="w-full pt-1 flex items-center gap-1.5">
                    <CustomSelect
                      ariaLabel="Share role"
                      value={shareRole}
                      compact
                      options={[
                        { value: 'editor', label: 'Editor' },
                        { value: 'viewer', label: 'Viewer' },
                      ]}
                      onChange={setShareRole}
                    />
                    <button
                      type="button"
                      disabled={busyKey === 'share'}
                      onClick={() =>
                        void runBusy('share', () => onShareActiveSpace(target, shareRole))
                      }
                      className="flex-1 h-8 px-2.5 rounded-lg bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-medium inline-flex items-center justify-center gap-1.5 hover:opacity-90 disabled:opacity-50 cursor-pointer"
                    >
                      <Share2 className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">Share Space</span>
                    </button>
                  </div>
                )}
            </div>
          )}
        </div>
      </aside>

      {/* Right Column: Tabbed Workspace */}
      <div className="min-w-0 space-y-4">
        {/* Unified Tab Strip */}
        <div className="flex items-center gap-1 border-b border-zinc-200 dark:border-white/10 overflow-x-auto saasto-scrollbar">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`relative inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? 'text-zinc-900 dark:text-white'
                    : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${active ? 'text-[#FF2469]' : ''}`} />
                <span>{t.label}</span>
                <span className="font-mono text-[11px] text-zinc-400 tabular-nums">{t.count}</span>
                {active && <span className="absolute inset-x-2 bottom-0 h-[2px] rounded-full bg-[#FF2469]" />}
              </button>
            );
          })}
        </div>

        {/* TAB 1: SPACES & FOLDERS (self) | PUBLIC TREE (peer) */}
        {tab === 'showcase' && (
          <section className="bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 border-b border-zinc-100 dark:border-white/10 bg-zinc-50/60 dark:bg-[#050507] flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-zinc-900 dark:text-white truncate">
                {isSelf ? 'Your Spaces & Folders' : 'Public Folders'}
              </span>
              {isSelf && onOpenShareSpace && activeSpace && (
                <button
                  type="button"
                  onClick={() => onOpenShareSpace(activeSpace.id)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#E11D58] dark:text-[#FF4081] hover:underline cursor-pointer"
                >
                  <Share2 className="w-3 h-3" />
                  <span>Manage Sharing</span>
                </button>
              )}
            </div>

            {filteredShowcaseSpaces.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <Lock className="w-5 h-5 text-zinc-300 dark:text-zinc-600 mx-auto" />
                <p className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  {isSelf
                    ? 'No spaces or saved items yet.'
                    : isAcceptedFriend
                    ? 'No public folders visible yet.'
                    : 'Connect via friend request to exchange private items.'}
                </p>
                <p className="text-[11px] text-zinc-400">
                  {isSelf
                    ? 'Create a space from the workspace sidebar to organize loops and folders.'
                    : 'Private folders and loops always stay hidden.'}
                </p>
              </div>
            ) : (
            <div className="divide-y divide-zinc-100 dark:divide-white/8">
              {filteredShowcaseSpaces.map(({ space, folders, hiddenPrivateCount, totalVisibleItems }) => {
                const spaceOpen =
                  expandedShowcaseSpaces[space.id] !== undefined
                    ? expandedShowcaseSpaces[space.id]
                    : true;
                const viewerCanJump = viewerSpaceIds.has(space.id);
                const VisIcon =
                  space.visibility === 'public' ? Globe : space.visibility === 'shared' ? Users : Lock;

                const realFolders = folders.filter((f) => f.folder !== null) as {
                  folder: CollectionItem;
                  effectiveVis: SpaceVisibility;
                  nodes: LoopNode[];
                }[];
                const unfiledGroup = folders.find((f) => f.folder === null) || null;
                const colIds = new Set(realFolders.map((f) => f.folder.id));
                const childrenByParent = new Map<string, typeof realFolders>();
                const rootFolders: typeof realFolders = [];
                for (const entry of realFolders) {
                  const pid = entry.folder.parentId;
                  if (pid && colIds.has(pid) && pid !== entry.folder.id) {
                    const arr = childrenByParent.get(pid) || [];
                    arr.push(entry);
                    childrenByParent.set(pid, arr);
                  } else {
                    rootFolders.push(entry);
                  }
                }

                const renderFolderBranch = (
                  entry: { folder: CollectionItem; effectiveVis: SpaceVisibility; nodes: LoopNode[] },
                  depth: number
                ) => {
                  const { folder, effectiveVis, nodes: folderNodes } = entry;
                  const subFolders = childrenByParent.get(folder.id) || [];
                  const hasChildren = subFolders.length > 0 || folderNodes.length > 0;
                  const folderOpen =
                    expandedShowcaseFolders[folder.id] !== undefined
                      ? expandedShowcaseFolders[folder.id]
                      : true;
                  const isPage = folder.kind === 'page';
                  const FVisIcon = effectiveVis === 'public' ? Globe : Users;

                  return (
                    <div key={folder.id} className="space-y-0.5">
                      <div
                        style={{ paddingLeft: `${depth * 16}px` }}
                        className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg hover:bg-zinc-50 dark:hover:bg-white/[0.04] transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedShowcaseFolders((prev) => ({
                              ...prev,
                              [folder.id]: !folderOpen,
                            }))
                          }
                          className="flex items-center gap-1.5 min-w-0 flex-1 text-left cursor-pointer"
                        >
                          {hasChildren ? (
                            folderOpen ? (
                              <ChevronDown className="w-3 h-3 text-zinc-400 shrink-0" />
                            ) : (
                              <ChevronRight className="w-3 h-3 text-zinc-400 shrink-0" />
                            )
                          ) : (
                            <span className="w-3 shrink-0" />
                          )}
                          {isPage ? (
                            <FileText className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                          ) : folderOpen ? (
                            <FolderOpen className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400 shrink-0" />
                          ) : (
                            <Folder className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                          )}
                          <span className="text-xs font-medium text-zinc-800 dark:text-zinc-200 truncate">
                            {folder.title}
                          </span>
                          <FVisIcon
                            className={`w-3 h-3 shrink-0 ${
                              effectiveVis === 'public' ? 'text-[#FF2469]' : 'text-zinc-400'
                            }`}
                          />
                        </button>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono text-[10px] text-zinc-400 tabular-nums">
                            {folderNodes.length}
                          </span>
                          {viewerCanJump && onSelectSpace && (
                            <button
                              type="button"
                              onClick={() => {
                                if (onCloseModal) onCloseModal();
                                onSelectSpace(space.id, folder.id);
                              }}
                              title={`Open ${folder.title}`}
                              aria-label={`Open ${folder.title}`}
                              className="w-6 h-6 rounded flex items-center justify-center text-zinc-400 hover:text-[#FF2469] hover:bg-rose-50/70 dark:hover:bg-[#FF2469]/15 cursor-pointer"
                            >
                              <ArrowUpRight className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>

                      {folderOpen && hasChildren && (
                        <div className="space-y-0.5">
                          {subFolders.map((sub) => renderFolderBranch(sub, depth + 1))}
                          {folderNodes.map((node) => {
                            const priceStr = formatPriceDisplay(node.price, node.currency);
                            const safeHref = sanitizeExternalHref(node.url);
                            return (
                              <div
                                key={node.id}
                                style={{ paddingLeft: `${(depth + 1) * 16 + 16}px` }}
                                className="flex items-center justify-between gap-2 px-2 py-1 rounded-md hover:bg-zinc-50 dark:hover:bg-white/[0.04] transition-colors"
                              >
                                <div className="flex items-center gap-2 min-w-0 flex-1">
                                  <NodeTypeLabel nodeType={node.nodeType} iconOnly />
                                  {viewerCanJump && onOpenNode ? (
                                    <button
                                      type="button"
                                      onClick={() => handleOpenPeerNode(space.id, node.id)}
                                      className="text-xs text-zinc-700 dark:text-zinc-300 hover:text-[#E11D58] dark:hover:text-[#FF4081] truncate text-left cursor-pointer"
                                    >
                                      {node.title}
                                    </button>
                                  ) : (
                                    <span className="text-xs text-zinc-700 dark:text-zinc-300 truncate">
                                      {node.title}
                                    </span>
                                  )}
                                  <DecisionStatusLabel status={node.decisionStatus} iconOnly />
                                </div>

                                <div className="flex items-center gap-2 shrink-0 text-[11px]">
                                  {priceStr && (
                                    <span className="font-mono text-zinc-500 dark:text-zinc-400 tabular-nums">
                                      {priceStr}
                                    </span>
                                  )}
                                  {safeHref && (
                                    <a
                                      href={safeHref}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      aria-label={`Open ${node.title}`}
                                      className="text-zinc-400 hover:text-[#E11D58]"
                                    >
                                      <ExternalLink className="w-3 h-3" />
                                    </a>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                };

                return (
                  <div key={space.id} className="p-2.5 sm:p-3 space-y-1">
                    <div className="flex items-center justify-between gap-2 px-1.5 py-1">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedShowcaseSpaces((prev) => ({
                            ...prev,
                            [space.id]: !spaceOpen,
                          }))
                        }
                        className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        {spaceOpen ? (
                          <ChevronDown className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                        )}
                        <VisIcon
                          className={`w-3.5 h-3.5 shrink-0 ${
                            space.visibility === 'public' ? 'text-[#FF2469]' : 'text-zinc-400'
                          }`}
                        />
                        <span className="text-xs font-semibold text-zinc-900 dark:text-white truncate">
                          {space.name}
                        </span>
                        <span className="font-mono text-[10px] capitalize text-zinc-400 shrink-0">
                          {space.visibility}
                        </span>
                        {hiddenPrivateCount > 0 && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] text-zinc-400 shrink-0">
                            <Lock className="w-2.5 h-2.5" />
                            {hiddenPrivateCount}
                          </span>
                        )}
                      </button>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono text-[10px] text-zinc-400 tabular-nums">
                          {totalVisibleItems} item{totalVisibleItems === 1 ? '' : 's'}
                        </span>
                        {viewerCanJump && onSelectSpace && (
                          <button
                            type="button"
                            onClick={() => {
                              if (onCloseModal) onCloseModal();
                              onSelectSpace(space.id);
                            }}
                            title={`Open ${space.name} folder`}
                            aria-label={`Open ${space.name} folder`}
                            className="w-6 h-6 rounded border border-zinc-200 dark:border-white/12 flex items-center justify-center text-zinc-500 hover:text-[#FF2469] hover:border-[#FF2469]/40 cursor-pointer"
                          >
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {spaceOpen && (
                      <div className="ml-4 pl-2 border-l border-zinc-200/80 dark:border-white/10 space-y-0.5">
                        {rootFolders.length === 0 && !unfiledGroup ? (
                          <div className="px-2 py-1.5 text-[11px] text-zinc-400">
                            No visible folders.
                          </div>
                        ) : (
                          <>
                            {rootFolders.map((entry) => renderFolderBranch(entry, 0))}
                            {unfiledGroup &&
                              unfiledGroup.nodes.map((node) => {
                                const priceStr = formatPriceDisplay(node.price, node.currency);
                                const safeHref = sanitizeExternalHref(node.url);
                                return (
                                  <div
                                    key={node.id}
                                    className="flex items-center justify-between gap-2 px-2 py-1 rounded-md hover:bg-zinc-50 dark:hover:bg-white/[0.04] transition-colors"
                                  >
                                    <div className="flex items-center gap-2 min-w-0 flex-1">
                                      <NodeTypeLabel nodeType={node.nodeType} iconOnly />
                                      {viewerCanJump && onOpenNode ? (
                                        <button
                                          type="button"
                                          onClick={() => handleOpenPeerNode(space.id, node.id)}
                                          className="text-xs text-zinc-700 dark:text-zinc-300 hover:text-[#E11D58] dark:hover:text-[#FF4081] truncate text-left cursor-pointer"
                                        >
                                          {node.title}
                                        </button>
                                      ) : (
                                        <span className="text-xs text-zinc-700 dark:text-zinc-300 truncate">
                                          {node.title}
                                        </span>
                                      )}
                                      <DecisionStatusLabel status={node.decisionStatus} iconOnly />
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0 text-[11px]">
                                      {priceStr && (
                                        <span className="font-mono text-zinc-500 dark:text-zinc-400 tabular-nums">
                                          {priceStr}
                                        </span>
                                      )}
                                      {safeHref && (
                                        <a
                                          href={safeHref}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          aria-label={`Open ${node.title}`}
                                          className="text-zinc-400 hover:text-[#E11D58]"
                                        >
                                          <ExternalLink className="w-3 h-3" />
                                        </a>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 2: FRIENDS & REQUEST APPROVALS (self) | NETWORK & MUTUALS (peer) */}
      {tab === 'connections' && (
        <div className="space-y-4">
          {isSelf ? (
            <section className="bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 border-b border-zinc-100 dark:border-white/10 bg-zinc-50/50 dark:bg-[#050507] flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <div className="relative w-full max-w-[220px]">
                    <Search className="w-3 h-3 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={connectionsQuery}
                      onChange={(e) => setConnectionsQuery(e.target.value)}
                      placeholder="Search people..."
                      aria-label="Search friends and requests"
                      className="w-full h-7 pl-7 pr-6 text-[11px] rounded-lg border border-zinc-200 dark:border-white/12 bg-white dark:bg-[#0D0D11] text-zinc-900 dark:text-white placeholder:text-zinc-400 focus:outline-none focus:border-[#FF2469]"
                    />
                    {connectionsQuery && (
                      <button
                        type="button"
                        onClick={() => setConnectionsQuery('')}
                        aria-label="Clear search"
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 dark:hover:text-white cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                    {onOpenSearchPopup && (
                      <button
                        type="button"
                        onClick={onOpenSearchPopup}
                        title="Find @username"
                        aria-label="Find username"
                        className="h-7 px-2 rounded-lg border border-zinc-200 dark:border-white/12 text-[11px] font-medium text-zinc-600 dark:text-zinc-300 hover:border-[#FF2469]/40 inline-flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        <UserPlus className="w-3 h-3" />
                      </button>
                    )}
                    <SortControlButton
                      state={connectionSort}
                      onChange={setConnectionSort}
                      fields={[
                        { id: 'name', label: 'Name', type: 'text' },
                        { id: 'handle', label: 'Handle', type: 'text' },
                      ]}
                      compact
                      align="right"
                    />
                  </div>

                {/* Right-side one-click filter options */}
                <div className="inline-flex items-center p-0.5 rounded-lg border border-zinc-200 dark:border-white/12 bg-white dark:bg-[#0D0D11] shrink-0 overflow-x-auto max-w-full">
                  {(
                    [
                      {
                        id: 'all' as const,
                        label: 'All',
                        count:
                          incomingPendingRequests.length +
                          outgoingPendingRequests.length +
                          friends.length,
                      },
                      { id: 'incoming' as const, label: 'Incoming', count: incomingPendingRequests.length },
                      { id: 'sent' as const, label: 'Sent', count: outgoingPendingRequests.length },
                      { id: 'approved' as const, label: 'Approved', count: friends.length },
                    ] as const
                  ).map((opt) => {
                    const active = connectionFilter === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setConnectionFilter(opt.id)}
                        className={`inline-flex items-center gap-1 px-2.5 h-6 rounded-md text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                          active
                            ? 'bg-zinc-900 text-white dark:bg-white/15 dark:text-white'
                            : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                        }`}
                      >
                        <span>{opt.label}</span>
                        <span className="font-mono text-[10px] opacity-70 tabular-nums">
                          {opt.count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="max-h-[460px] overflow-y-auto saasto-scrollbar divide-y divide-zinc-100 dark:divide-white/8">
                {unifiedConnectionRows.length === 0 ? (
                  <div className="py-12 px-4 text-center text-xs text-zinc-400">
                    {connectionsQuery
                      ? 'No people match your search.'
                      : connectionFilter === 'incoming'
                      ? 'No incoming requests.'
                      : connectionFilter === 'sent'
                      ? 'No sent requests.'
                      : connectionFilter === 'approved'
                      ? 'No approved friends yet.'
                      : 'No friends or requests yet.'}
                  </div>
                ) : (
                  unifiedConnectionRows.map((row) => (
                    <div
                      key={row.key}
                      className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-zinc-50/70 dark:hover:bg-white/[0.03] transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          handleSwitchTarget({
                            uid: row.uid,
                            username: row.username,
                            displayName: row.displayName,
                            photoUrl: row.photoUrl,
                          })
                        }
                        className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer group"
                      >
                        <span
                          className={`w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-semibold shrink-0 ${
                            row.kind === 'sent'
                              ? 'bg-zinc-200 dark:bg-white/10 text-zinc-700 dark:text-zinc-200'
                              : 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900'
                          }`}
                        >
                          {(row.displayName || row.username || '?').charAt(0).toUpperCase()}
                        </span>
                        <div className="min-w-0 flex flex-wrap items-baseline gap-x-2">
                          <span className="text-xs font-medium text-zinc-900 dark:text-white group-hover:text-[#E11D58] truncate">
                            {row.displayName}
                          </span>
                          <span className="font-mono text-[11px] text-zinc-400 truncate">
                            @{row.username}
                          </span>
                          {connectionFilter === 'all' && (
                            <span className="font-mono text-[10px] capitalize text-zinc-400">
                              · {row.kind}
                            </span>
                          )}
                        </div>
                      </button>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {row.kind === 'incoming' && onRespondFriendRequest && (
                          <>
                            <button
                              type="button"
                              disabled={busyKey === row.req.id}
                              onClick={() =>
                                void runBusy(row.req.id, () =>
                                  onRespondFriendRequest(row.req, 'accepted')
                                )
                              }
                              className="inline-flex items-center gap-1 px-2.5 h-7 rounded-md bg-[#FF2469] text-white text-[11px] font-medium hover:bg-[#E11D58] cursor-pointer disabled:opacity-50"
                            >
                              <Check className="w-3 h-3" />
                              <span>Approve</span>
                            </button>
                            <button
                              type="button"
                              disabled={busyKey === row.req.id}
                              onClick={() =>
                                void runBusy(row.req.id, () =>
                                  onRespondFriendRequest(row.req, 'declined')
                                )
                              }
                              className="px-2 h-7 rounded-md border border-zinc-200 dark:border-white/15 text-[11px] text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10 cursor-pointer disabled:opacity-50"
                            >
                              Decline
                            </button>
                          </>
                        )}

                        {row.kind === 'sent' && onCancelFriendRequest && (
                          <button
                            type="button"
                            disabled={busyKey === row.req.id}
                            onClick={() =>
                              void runBusy(row.req.id, () => onCancelFriendRequest(row.req.id))
                            }
                            className="px-2.5 h-7 rounded-md border border-zinc-200 dark:border-white/15 text-[11px] text-zinc-500 hover:text-zinc-900 dark:hover:text-white cursor-pointer disabled:opacity-50"
                          >
                            Cancel
                          </button>
                        )}

                        {row.kind === 'approved' && onRemoveFriend && (
                          <button
                            type="button"
                            disabled={busyKey === row.uid}
                            onClick={() =>
                              void runBusy(row.uid, () => onRemoveFriend(row.uid))
                            }
                            title="Remove friend"
                            aria-label={`Remove ${row.displayName}`}
                            className="w-7 h-7 rounded-md flex items-center justify-center text-zinc-400 hover:text-red-500 cursor-pointer"
                          >
                            <UserMinus className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>
          ) : (
            <section className="bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-zinc-100 dark:border-white/10 bg-zinc-50/50 dark:bg-[#050507] text-xs font-semibold text-zinc-900 dark:text-white">
                Mutual Collaborators ({mutualCollaborators.length})
              </div>
              {mutualCollaborators.length === 0 ? (
                <div className="p-8 text-center text-xs text-zinc-400">
                  No mutual collaborators visible yet.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 p-3">
                  {mutualCollaborators.map((person) => (
                    <button
                      key={person.uid}
                      type="button"
                      onClick={() => handleSwitchTarget(person)}
                      className="p-2.5 rounded-lg border border-zinc-200/80 dark:border-white/10 bg-zinc-50/40 dark:bg-[#0D0D11] hover:border-[#FF2469]/50 flex items-center gap-2.5 text-left cursor-pointer transition-colors"
                    >
                      <span className="w-8 h-8 rounded-full bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 flex items-center justify-center text-xs font-semibold shrink-0">
                        {person.displayName.charAt(0).toUpperCase()}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-zinc-900 dark:text-white truncate">
                          {person.displayName}
                        </div>
                        {person.username && (
                          <div className="font-mono text-[11px] text-zinc-400 truncate">
                            @{person.username}
                          </div>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {/* TAB 3: CONTRIBUTIONS (Visible Non-Private Decisions & Notes) */}
      {tab === 'activity' && (
        <div className="bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl overflow-hidden">
          {activityCount === 0 ? (
            <div className="p-10 text-center text-xs text-zinc-400">
              No public or mutually shared branch contributions yet.
            </div>
          ) : (
            <div className="divide-y divide-zinc-100 dark:divide-white/8 p-2">
              {activityItems.relevantDecisions.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => handleOpenPeerNode(d.spaceId, d.nodeId)}
                  className="w-full p-2.5 rounded-lg hover:bg-zinc-50 dark:hover:bg-white/5 flex items-start justify-between gap-3 text-left cursor-pointer"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-xs text-zinc-900 dark:text-white">
                      Moved{' '}
                      <span className="font-semibold">
                        {activityItems.visibleNodeMap.get(d.nodeId)?.title || 'Item'}
                      </span>{' '}
                      to <span className="capitalize font-medium">{d.toStatus}</span>
                    </div>
                    {d.reason && (
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 line-clamp-1">
                        &ldquo;{d.reason}&rdquo;
                      </p>
                    )}
                  </div>
                  <span className="font-mono text-[10px] text-zinc-400 shrink-0">
                    {formatTimestamp(d.createdAt)}
                  </span>
                </button>
              ))}

              {activityItems.relevantMessages.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => handleOpenPeerNode(m.spaceId, m.nodeId)}
                  className="w-full p-2.5 rounded-lg hover:bg-zinc-50 dark:hover:bg-white/5 flex items-start justify-between gap-3 text-left cursor-pointer"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                      <MessageSquare className="w-3 h-3 shrink-0" />
                      <span className="font-medium text-zinc-900 dark:text-white truncate">
                        {activityItems.visibleNodeMap.get(m.nodeId)?.title || 'Branch'}
                      </span>
                      <NodeTypeLabel
                        nodeType={activityItems.visibleNodeMap.get(m.nodeId)?.nodeType || 'loop'}
                        iconOnly
                      />
                    </div>
                    <p className="text-xs text-zinc-600 dark:text-zinc-300 line-clamp-2">{m.body}</p>
                  </div>
                  <span className="font-mono text-[10px] text-zinc-400 shrink-0">
                    {formatTimestamp(m.createdAt)}
                  </span>
                </button>
              ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Edit Profile Popup Modal */}
      {isSelf && editing && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/60 backdrop-blur-[2px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setEditing(false);
          }}
          role="dialog"
          aria-modal="true"
          aria-label="Edit profile"
        >
          <div className="w-full max-w-md rounded-2xl border border-zinc-200 dark:border-white/12 bg-white dark:bg-[#0B0B0F] shadow-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-zinc-100 dark:border-white/10 flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">Edit Profile</h2>
              <button
                type="button"
                onClick={() => setEditing(false)}
                aria-label="Close edit profile"
                className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-500 hover:bg-zinc-100 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-5 space-y-4">
              {/* Avatar Row (click avatar directly to upload) */}
              <div className="flex items-center gap-3.5 p-3 rounded-xl border border-zinc-200/80 dark:border-white/10 bg-zinc-50/70 dark:bg-[#111116]">
                <button
                  type="button"
                  onClick={openAvatarFilePicker}
                  aria-label="Upload profile photo"
                  title="Upload profile photo"
                  className="relative group/editavatar shrink-0 rounded-2xl cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF2469]/60"
                >
                  <UserAvatar
                    name={draftName || resolvedDisplayName}
                    photoUrl={draftPhotoUrl}
                    size="lg"
                    accent
                  />
                  <span className="absolute inset-0 rounded-2xl bg-black/50 opacity-0 group-hover/editavatar:opacity-100 group-focus-visible/editavatar:opacity-100 transition-opacity motion-reduce:transition-none flex items-center justify-center text-white">
                    <Camera className="w-4 h-4" />
                  </span>
                </button>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="text-xs font-medium text-zinc-900 dark:text-white truncate">
                    Click photo to upload
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <button
                      type="button"
                      onClick={() => setAvatarPickerOpen(true)}
                      className="text-[11px] font-medium text-zinc-500 hover:text-[#FF2469] dark:text-zinc-400 dark:hover:text-[#FF4081] underline underline-offset-2 cursor-pointer"
                    >
                      Choose illustrated avatar instead
                    </button>
                    {draftPhotoUrl && (
                      <button
                        type="button"
                        onClick={() => setDraftPhotoUrl('')}
                        className="text-[11px] text-zinc-500 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-zinc-500">Display Name</label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    className="w-full px-3 h-9 text-xs rounded-lg border border-zinc-200 dark:border-white/15 bg-zinc-50 dark:bg-[#0E0E12] text-zinc-900 dark:text-white focus:outline-none focus:border-[#FF2469]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-zinc-500">Headline</label>
                  <input
                    type="text"
                    maxLength={100}
                    value={draftHeadline}
                    onChange={(e) => setDraftHeadline(e.target.value)}
                    placeholder="e.g. Product Designer"
                    className="w-full px-3 h-9 text-xs rounded-lg border border-zinc-200 dark:border-white/15 bg-zinc-50 dark:bg-[#0E0E12] text-zinc-900 dark:text-white focus:outline-none focus:border-[#FF2469]"
                  />
                </div>
                <div className="sm:col-span-2 space-y-1">
                  <label className="text-[11px] font-medium text-zinc-500">Bio</label>
                  <textarea
                    rows={2}
                    maxLength={300}
                    value={draftBio}
                    onChange={(e) => setDraftBio(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-zinc-200 dark:border-white/15 bg-zinc-50 dark:bg-[#0E0E12] text-zinc-900 dark:text-white focus:outline-none focus:border-[#FF2469] resize-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-zinc-500">Location</label>
                  <input
                    type="text"
                    maxLength={80}
                    value={draftLocation}
                    onChange={(e) => setDraftLocation(e.target.value)}
                    className="w-full px-3 h-9 text-xs rounded-lg border border-zinc-200 dark:border-white/15 bg-zinc-50 dark:bg-[#0E0E12] text-zinc-900 dark:text-white focus:outline-none focus:border-[#FF2469]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-zinc-500">Website</label>
                  <input
                    type="url"
                    maxLength={240}
                    value={draftWebsite}
                    onChange={(e) => setDraftWebsite(e.target.value)}
                    placeholder="https://..."
                    className="w-full px-3 h-9 text-xs rounded-lg border border-zinc-200 dark:border-white/15 bg-zinc-50 dark:bg-[#0E0E12] text-zinc-900 dark:text-white focus:outline-none focus:border-[#FF2469]"
                  />
                </div>
              </div>

              {saveError && <p className="text-xs text-red-500">{saveError}</p>}

              <div className="pt-2 border-t border-zinc-100 dark:border-white/10 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="px-3.5 h-8 text-xs font-medium rounded-lg border border-zinc-200 dark:border-white/15 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/8 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 h-8 text-xs font-semibold rounded-lg bg-[#FF2469] text-white hover:bg-[#E11D58] disabled:opacity-50 cursor-pointer"
                >
                  {saving ? 'Saving...' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Hidden file picker for direct avatar upload */}
      {isSelf && onSaveProfile && (
        <input
          ref={avatarFileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          onChange={handleAvatarFileChosen}
          className="hidden"
          aria-hidden="true"
          tabIndex={-1}
        />
      )}

      {/* Avatar Upload Preview & Confirm Modal */}
      {isSelf && onSaveProfile && (pendingAvatarFile || avatarUploadError) && !avatarPickerOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/60 backdrop-blur-[2px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) closeAvatarPreview();
          }}
          role="dialog"
          aria-modal="true"
          aria-label="Preview profile photo"
        >
          <div className="w-full max-w-sm rounded-2xl border border-zinc-200 dark:border-white/12 bg-white dark:bg-[#0B0B0F] shadow-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-zinc-100 dark:border-white/10 flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">
                Update profile photo
              </h2>
              <button
                type="button"
                disabled={avatarUploading}
                onClick={closeAvatarPreview}
                aria-label="Close photo preview"
                className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-500 hover:bg-zinc-100 dark:hover:bg-white/10 disabled:opacity-50 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {pendingAvatarPreviewUrl && (
                <div className="flex flex-col items-center gap-2">
                  <div className="w-28 h-28 rounded-2xl overflow-hidden border border-zinc-200 dark:border-white/12 bg-zinc-100 dark:bg-white/5">
                    <img
                      src={pendingAvatarPreviewUrl}
                      alt="Selected profile preview"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  {pendingAvatarFile && (
                    <span className="font-mono text-[11px] text-zinc-400 truncate max-w-full">
                      {pendingAvatarFile.name}
                    </span>
                  )}
                </div>
              )}

              {avatarUploadError && (
                <p
                  role="alert"
                  className="text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 border border-red-200/80 dark:border-red-500/30 rounded-lg px-3 py-2"
                >
                  {avatarUploadError}
                </p>
              )}

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-100 dark:border-white/10">
                <button
                  type="button"
                  disabled={avatarUploading}
                  onClick={() => {
                    closeAvatarPreview();
                    setAvatarPickerOpen(true);
                  }}
                  className="text-[11px] font-medium text-zinc-500 hover:text-[#FF2469] dark:text-zinc-400 dark:hover:text-[#FF4081] underline underline-offset-2 disabled:opacity-50 cursor-pointer"
                >
                  Choose illustrated avatar instead
                </button>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={avatarUploading}
                    onClick={closeAvatarPreview}
                    className="px-3 h-8 text-xs font-medium rounded-lg border border-zinc-200 dark:border-white/15 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/8 disabled:opacity-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                  {pendingAvatarFile && (
                    <button
                      type="button"
                      disabled={avatarUploading}
                      onClick={() => void handleConfirmAvatarUpload()}
                      className="inline-flex items-center gap-1.5 px-3.5 h-8 text-xs font-semibold rounded-lg bg-[#FF2469] text-white hover:bg-[#E11D58] disabled:opacity-60 cursor-pointer"
                    >
                      {avatarUploading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>{avatarUploading ? 'Uploading...' : 'Save photo'}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Open-Source DiceBear Avatar Picker Popup */}
      {isSelf && avatarPickerOpen && (
        <Suspense fallback={null}>
          <AvatarPickerModal
            open={avatarPickerOpen}
            currentPhotoUrl={editing ? draftPhotoUrl : resolvedPhotoUrl}
            displayName={editing ? draftName || resolvedDisplayName : resolvedDisplayName}
            onClose={() => setAvatarPickerOpen(false)}
            onSelect={(avatarRef) => void handleSelectAvatar(avatarRef)}
          />
        </Suspense>
      )}
    </div>
  );
}
