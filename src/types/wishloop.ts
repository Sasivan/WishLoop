import type { Timestamp } from 'firebase/firestore';

export type SpaceVisibility = 'private' | 'shared';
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
export type WorkspaceView = 'conversation' | 'tree' | 'cards' | 'comparison' | 'insights';
export type AppSection = 'workspace' | 'share' | 'search';

export const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;

export const FIELD_LIMITS = {
  id: 128,
  inviteCode: 64,
  displayName: 100,
  photoUrl: 500,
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
  maxSpecs: 10,
  maxDepth: 6,
} as const;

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
  ownerId: string;
  ownerName: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface SpaceMember {
  uid: string;
  displayName: string;
  photoUrl: string;
  role: MemberRole;
  inviteCode: string;
  joinedAt: Timestamp | null;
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
  createdBy: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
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
  price: string;
  currency: string;
  description: string;
  reason?: string;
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
