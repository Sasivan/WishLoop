import type { Timestamp } from 'firebase/firestore';

export type SpaceVisibility = 'private' | 'shared' | 'public';
export type MemberRole = 'owner' | 'editor' | 'viewer';
export type NodeType = 'loop' | 'alternative' | 'variant' | 'subtopic';
export type DecisionStatus =
  | 'exploring'
  | 'shortlisted'
  | 'selected'
  | 'rejected'
  | 'postponed'
  | 'finalized';

export type MessageType = 'comment' | 'request' | 'decision_event';
export type CollectionKind = 'folder' | 'page';
export type FriendRequestStatus = 'pending' | 'accepted' | 'declined';
export type WorkspaceView =
  | 'home'
  | 'messages'
  | 'folder'
  | 'conversation'
  | 'unsorted'
  | 'cards'
  | 'comparison'
  | 'insights';
export type AppSection = 'workspace' | 'share' | 'search' | 'profile';

export const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
export const USERNAME_PATTERN = /^[a-z0-9_]{3,24}$/;

export const FIELD_LIMITS = {
  id: 128,
  inviteCode: 64,
  username: 24,
  displayName: 100,
  photoUrl: 500,
  headline: 100,
  bio: 300,
  location: 80,
  website: 240,
  email: 254,
  spaceName: 120,
  spaceDescription: 400,
  collectionTitle: 100,
  occasion: 80,
  collectionDescription: 300,
  nodeTitle: 200,
  url: 1000,
  source: 120,
  imageUrl: 1000,
  price: 40,
  currency: 12,
  notes: 2000,
  decisionReason: 500,
  messageBody: 2000,
  replyExcerpt: 160,
  channelName: 64,
  channelDescription: 240,
  attachmentTitle: 160,
  codeLanguage: 24,
  maxSpecs: 10,
  maxDepth: 6,
} as const;

export interface UserPublicProfile {
  uid: string;
  username?: string;
  usernameLower?: string;
  displayName: string;
  photoUrl: string;
  headline?: string;
  bio?: string;
  location?: string;
  website?: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface ProfileTarget {
  uid: string;
  username?: string;
  displayName: string;
  photoUrl?: string;
}

export interface UserMembership {
  spaceId: string;
  spaceName: string;
  visibility: SpaceVisibility;
  role: MemberRole;
  joinedAt: Timestamp | null;
}

export interface Space {
  id: string;
  name: string;
  description: string;
  visibility: SpaceVisibility;
  sharedWithUids?: string[];
  ownerId: string;
  ownerName: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface SpaceMember {
  uid: string;
  username?: string;
  displayName: string;
  photoUrl: string;
  role: MemberRole;
  inviteCode: string;
  joinedAt: Timestamp | null;
}

export interface UsernameRecord {
  usernameLower: string;
  username: string;
  uid: string;
  displayName: string;
  photoUrl: string;
  createdAt: Timestamp | null;
}

export interface FriendRecord {
  uid: string;
  username: string;
  displayName: string;
  photoUrl: string;
  addedAt: Timestamp | null;
}

export interface FriendRequest {
  id: string;
  fromUid: string;
  fromUsername: string;
  fromDisplayName: string;
  fromPhotoUrl: string;
  toUid: string;
  toUsername: string;
  toDisplayName: string;
  toPhotoUrl: string;
  status: FriendRequestStatus;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface SpaceInvite {
  code: string;
  spaceId: string;
  spaceName: string;
  role: 'editor' | 'viewer';
  invitedEmail: string;
  createdBy: string;
  createdByName: string;
  active: boolean;
  createdAt: Timestamp | null;
}

export interface CollectionItem {
  id: string;
  spaceId: string;
  title: string;
  occasion: string;
  description: string;
  visibility?: SpaceVisibility;
  parentId?: string;
  kind?: CollectionKind;
  sharedWithUids?: string[];
  createdBy: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export type SiteMediaKind = 'image' | 'video' | 'audio' | 'file';

export interface SiteMediaItem {
  id: string;
  name: string;
  url: string;
  mimeType: string;
  kind: SiteMediaKind;
  size: number;
}

export interface LoopNode {
  id: string;
  spaceId: string;
  collectionId: string;
  rootLoopId: string;
  parentId: string;
  depth: number;
  nodeType: NodeType;
  title: string;
  url: string;
  source: string;
  imageUrl: string;
  price: string;
  currency: string;
  notes: string;
  specs: Record<string, string>;
  decisionStatus: DecisionStatus;
  decisionReason: string;
  decidedBy: string;
  decidedByName: string;
  decidedAt: string;
  sharerId: string;
  sharerName: string;
  messageCount: number;
  pendingRequestCount: number;
  needsResponseFrom: string;
  reminderAt: string;
  visibility?: SpaceVisibility;
  sharedWithUids?: string[];
  mediaItems?: SiteMediaItem[];
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface BranchMessage {
  id: string;
  spaceId: string;
  nodeId: string;
  rootLoopId: string;
  authorId: string;
  authorName: string;
  authorPhoto: string;
  body: string;
  messageType: MessageType;
  replyToId: string;
  replyToAuthor: string;
  replyToExcerpt: string;
  requestedFromId: string;
  requestedFromName: string;
  resolved: boolean;
  decisionSnapshot: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface DecisionEvent {
  id: string;
  spaceId: string;
  nodeId: string;
  rootLoopId: string;
  fromStatus: string;
  toStatus: DecisionStatus;
  reason: string;
  actorId: string;
  actorName: string;
  createdAt: Timestamp | null;
}

export interface ExtractedLinkMetadata {
  ok: boolean;
  manualRequired?: boolean;
  url: string;
  source: string;
  title: string;
  imageUrl: string;
  imageCandidates?: string[];
  price: string;
  currency: string;
  description: string;
  reason?: string;
  previewSource?: 'live' | 'oembed' | 'slug' | 'blocked';
  extractionMethod?: string;
}

export const DECISION_LABELS: Record<DecisionStatus, string> = {
  exploring: 'Exploring',
  shortlisted: 'Shortlisted',
  selected: 'Selected',
  rejected: 'Rejected',
  postponed: 'Postponed',
  finalized: 'Finalized',
};

export const NODE_TYPE_LABELS: Record<NodeType, string> = {
  loop: 'Loop',
  alternative: 'Alternative',
  variant: 'Variant',
  subtopic: 'Subtopic',
};

export type ChatMessageKind = 'text' | 'code' | 'item' | 'image';

export interface ChatChannel {
  id: string;
  spaceId: string;
  name: string;
  description: string;
  isDefault: boolean;
  createdBy: string;
  lastMessageText: string;
  lastMessageAuthor: string;
  lastMessageAt: Timestamp | null;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface ChatMessage {
  id: string;
  spaceId?: string;
  channelId?: string;
  chatId?: string;
  authorId: string;
  authorName: string;
  authorPhoto: string;
  body: string;
  messageKind: ChatMessageKind;
  codeLanguage: string;
  attachmentTitle: string;
  attachmentUrl: string;
  attachmentRefId: string;
  attachmentRefKind: '' | 'node' | 'collection';
  replyToId: string;
  replyToAuthor: string;
  replyToExcerpt: string;
  reactions: Record<string, string[]>;
  pinned: boolean;
  edited: boolean;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface DirectChat {
  id: string;
  uidA: string;
  uidB: string;
  nameA: string;
  nameB: string;
  photoA: string;
  photoB: string;
  lastMessageText: string;
  lastMessageAuthor: string;
  lastMessageAt: Timestamp | null;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export type FeedbackCategory = 'bug' | 'feature' | 'ui' | 'general';
export type FeedbackStatus = 'open' | 'reviewed' | 'resolved';
export type FeedbackSource = 'app' | 'homepage';

export interface FeedbackItem {
  id: string;
  authorId: string;
  authorName: string;
  authorEmail: string;
  authorPhoto: string;
  category: FeedbackCategory;
  subject: string;
  message: string;
  source: FeedbackSource;
  status: FeedbackStatus;
  adminNote: string;
  reviewedBy: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}


