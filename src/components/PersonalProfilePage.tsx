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
  UserMembership,
  UserPublicProfile,
} from '../types/wishloop';
import { UniversalProfileView } from './UniversalProfileView';

interface PersonalProfilePageProps {
  currentUserId: string;
  fallbackDisplayName: string;
  fallbackEmail?: string;
  fallbackPhotoUrl?: string;
  profileDetails?: Partial<UserPublicProfile> | null;
  memberships: UserMembership[];
  activeSpace: Space | null;
  activeSpaceMembers: SpaceMember[];
  collections: CollectionItem[];
  allSpaces?: Record<string, Space>;
  allCollectionsBySpace?: Record<string, CollectionItem[]>;
  friends: FriendRecord[];
  friendRequests?: FriendRequest[];
  nodes: LoopNode[];
  messages: BranchMessage[];
  decisions?: DecisionEvent[];
  canShareActiveSpace: boolean;
  onSaveProfile: (updates: {
    displayName: string;
    headline: string;
    bio: string;
    location: string;
    website: string;
    photoUrl?: string;
  }) => Promise<void>;
  onSignOut?: () => void;
  onRespondFriendRequest?: (
    req: FriendRequest,
    decision: 'accepted' | 'declined'
  ) => Promise<void> | void;
  onCancelFriendRequest?: (requestId: string) => Promise<void> | void;
  onRemoveFriend?: (friendUid: string) => Promise<void> | void;
  onShareActiveSpace?: (target: ProfileTarget, role: 'editor' | 'viewer') => Promise<void> | void;
  onOpenSearchPopup?: () => void;
  onOpenProfile: (target: ProfileTarget) => void;
  onSelectSpace: (spaceId: string, collectionId?: string) => void;
  onOpenShareSpace?: (spaceId: string) => void;
  onOpenNode: (spaceId: string, nodeId: string) => void;
}

export function PersonalProfilePage({
  currentUserId,
  fallbackDisplayName,
  fallbackEmail = '',
  fallbackPhotoUrl = '',
  profileDetails,
  memberships,
  activeSpace,
  activeSpaceMembers,
  collections,
  allSpaces,
  allCollectionsBySpace,
  friends,
  friendRequests = [],
  nodes,
  messages,
  decisions = [],
  canShareActiveSpace,
  onSaveProfile,
  onSignOut,
  onRespondFriendRequest,
  onCancelFriendRequest,
  onRemoveFriend,
  onShareActiveSpace,
  onOpenSearchPopup,
  onOpenProfile,
  onSelectSpace,
  onOpenShareSpace,
  onOpenNode,
}: PersonalProfilePageProps) {
  return (
    <UniversalProfileView
      mode="self"
      currentUserId={currentUserId}
      fallbackDisplayName={fallbackDisplayName}
      fallbackEmail={fallbackEmail}
      fallbackPhotoUrl={fallbackPhotoUrl}
      profileDetails={profileDetails}
      memberships={memberships}
      activeSpace={activeSpace}
      activeSpaceMembers={activeSpaceMembers}
      allCollections={collections}
      allSpaces={allSpaces}
      allCollectionsBySpace={allCollectionsBySpace}
      friends={friends}
      friendRequests={friendRequests}
      nodes={nodes}
      messages={messages}
      decisions={decisions}
      canShareActiveSpace={canShareActiveSpace}
      onSaveProfile={onSaveProfile}
      onSignOut={onSignOut}
      onRespondFriendRequest={onRespondFriendRequest}
      onCancelFriendRequest={onCancelFriendRequest}
      onRemoveFriend={onRemoveFriend}
      onShareActiveSpace={onShareActiveSpace}
      onOpenSearchPopup={onOpenSearchPopup}
      onOpenProfile={onOpenProfile}
      onSelectSpace={onSelectSpace}
      onOpenShareSpace={onOpenShareSpace}
      onOpenNode={onOpenNode}
    />
  );
}
