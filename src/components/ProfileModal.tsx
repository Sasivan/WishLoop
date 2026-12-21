import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { fetchUserPublicShowcase, getUserPublicProfile } from '../services/wishloopService';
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
  UsernameRecord,
  UserPublicProfile,
} from '../types/wishloop';
import { UniversalProfileView } from './UniversalProfileView';

interface ProfileModalProps {
  target: ProfileTarget | null;
  currentUserId: string;
  isDemo?: boolean;
  demoProfilesMap?: Record<string, Partial<UserPublicProfile>>;
  demoSpaces?: Record<string, Space>;
  demoCollectionsBySpace?: Record<string, CollectionItem[]>;
  demoMembersBySpace?: Record<string, SpaceMember[]>;
  friends: FriendRecord[];
  friendRequests?: FriendRequest[];
  memberships: UserMembership[];
  members: SpaceMember[];
  activeSpace?: Space | null;
  allCollections?: CollectionItem[];
  canShareActiveSpace?: boolean;
  nodes: LoopNode[];
  messages: BranchMessage[];
  decisions: DecisionEvent[];
  onClose: () => void;
  onToggleFriend?: (record: UsernameRecord) => Promise<void> | void;
  onSendFriendRequest?: (record: UsernameRecord) => Promise<void> | void;
  onRespondFriendRequest?: (
    req: FriendRequest,
    decision: 'accepted' | 'declined'
  ) => Promise<void> | void;
  onCancelFriendRequest?: (requestId: string) => Promise<void> | void;
  onRemoveFriend?: (friendUid: string) => Promise<void> | void;
  onShareActiveSpace?: (target: ProfileTarget, role: 'editor' | 'viewer') => Promise<void> | void;
  onSwitchProfile?: (nextTarget: ProfileTarget) => void;
  onOpenNode?: (spaceId: string, nodeId: string) => void;
  onSelectSpace?: (spaceId: string, collectionId?: string) => void;
}

export function ProfileModal({
  target,
  currentUserId,
  isDemo = false,
  demoProfilesMap,
  demoSpaces,
  demoCollectionsBySpace,
  demoMembersBySpace,
  friends,
  friendRequests = [],
  memberships,
  members,
  activeSpace,
  allCollections = [],
  canShareActiveSpace = false,
  nodes,
  messages,
  decisions,
  onClose,
  onToggleFriend,
  onSendFriendRequest,
  onRespondFriendRequest,
  onCancelFriendRequest,
  onRemoveFriend,
  onShareActiveSpace,
  onSwitchProfile,
  onOpenNode,
  onSelectSpace,
}: ProfileModalProps) {
  const [profileDetails, setProfileDetails] = useState<Partial<UserPublicProfile> | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [liveShowcase, setLiveShowcase] = useState<{
    spaces: Space[];
    collections: CollectionItem[];
    nodes: LoopNode[];
  }>({ spaces: [], collections: [], nodes: [] });
  const [loadingShowcase, setLoadingShowcase] = useState(false);

  const isAcceptedFriend = Boolean(target && friends.some((f) => f.uid === target.uid));

  useEffect(() => {
    if (!target) {
      setProfileDetails(null);
      setLiveShowcase({ spaces: [], collections: [], nodes: [] });
      return;
    }

    if (isDemo) {
      setProfileDetails(demoProfilesMap?.[target.uid] || null);
      setLoadingProfile(false);
      setLoadingShowcase(false);
      return;
    }

    let cancelled = false;
    setLoadingProfile(true);
    setLoadingShowcase(true);

    void getUserPublicProfile(target.uid)
      .then((res) => {
        if (!cancelled) setProfileDetails(res);
      })
      .finally(() => {
        if (!cancelled) setLoadingProfile(false);
      });

    void fetchUserPublicShowcase(target.uid, currentUserId, isAcceptedFriend)
      .then((bundle) => {
        if (!cancelled) setLiveShowcase(bundle);
      })
      .finally(() => {
        if (!cancelled) setLoadingShowcase(false);
      });

    return () => {
      cancelled = true;
    };
  }, [target, isDemo, demoProfilesMap, currentUserId, isAcceptedFriend]);

  useEffect(() => {
    if (!target) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [target, onClose]);

  const isOwnTarget = Boolean(target && target.uid === currentUserId);

  return (
    <AnimatePresence>
      {target && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          onClick={onClose}
          className="fixed inset-0 z-[75] bg-black/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={`${profileDetails?.displayName || target.displayName} profile`}
            initial={{ opacity: 0, scale: 0.97, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 10 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl h-[86vh] flex flex-col bg-zinc-50 dark:bg-[#0B0B0E] border border-zinc-200 dark:border-white/15 rounded-2xl shadow-2xl overflow-hidden"
          >
            {/* Compact Dialog Chrome Bar */}
            <div className="px-5 py-2.5 border-b border-zinc-200 dark:border-white/10 bg-white dark:bg-[#080808] flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-xs font-semibold text-zinc-900 dark:text-white truncate">
                  {profileDetails?.displayName || target.displayName}
                </span>
                {(profileDetails?.username || target.username) && (
                  <span className="font-mono text-[11px] text-zinc-400 truncate">
                    @{profileDetails?.username || target.username}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close profile"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto saasto-scrollbar p-4 sm:p-5">
              <UniversalProfileView
                mode={isOwnTarget ? 'self' : 'peer'}
                currentUserId={currentUserId}
                target={target}
                profileDetails={profileDetails}
                loading={loadingProfile || loadingShowcase}
                memberships={memberships}
                activeSpace={activeSpace}
                activeSpaceMembers={members}
                allCollections={allCollections}
                allSpaces={isDemo ? demoSpaces : undefined}
                allCollectionsBySpace={isDemo ? demoCollectionsBySpace : undefined}
                allMembersBySpace={isDemo ? demoMembersBySpace : undefined}
                peerShowcase={isDemo ? undefined : liveShowcase}
                friends={friends}
                friendRequests={friendRequests}
                nodes={nodes}
                messages={messages}
                decisions={decisions}
                canShareActiveSpace={canShareActiveSpace}
                onSendFriendRequest={onSendFriendRequest || onToggleFriend}
                onRespondFriendRequest={onRespondFriendRequest}
                onCancelFriendRequest={onCancelFriendRequest}
                onRemoveFriend={onRemoveFriend}
                onShareActiveSpace={onShareActiveSpace}
                onOpenProfile={(next) => onSwitchProfile?.(next)}
                onSelectSpace={onSelectSpace}
                onOpenNode={onOpenNode}
                onCloseModal={onClose}
              />
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
