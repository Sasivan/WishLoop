import { useEffect, useState, type FormEvent } from 'react';
import {
  Check,
  Copy,
  Folder,
  FolderPlus,
  Globe,
  Link2,
  Lock,
  Plus,
  Shield,
  Trash2,
  UserPlus,
} from 'lucide-react';
import type { User } from '../firebase';
import {
  createSpaceInvite,
  listMySpaceInvites,
  removeSpaceMember,
  revokeInvite,
  updateMemberRole,
} from '../services/wishloopService';
import type {
  CollectionItem,
  MemberRole,
  Space,
  SpaceInvite,
  SpaceMember,
} from '../types/wishloop';
import { CustomSelect } from './ui/CustomSelect';

export interface MembersDemoAdapter {
  invites: SpaceInvite[];
  onCreateInvite: (role: 'editor' | 'viewer', invitedEmail: string) => SpaceInvite;
  onRevokeInvite: (code: string) => void;
  onUpdateMemberRole: (memberUid: string, role: 'editor' | 'viewer') => void;
  onRemoveMember: (memberUid: string) => void;
}

interface SharePageViewProps {
  space: Space;
  members: SpaceMember[];
  collections: CollectionItem[];
  nodesCount: number;
  currentUser: User | { uid: string; displayName?: string | null; email?: string | null };
  userRole: MemberRole;
  canEdit: boolean;
  demoAdapter?: MembersDemoAdapter;
  onShareLink: () => void;
  onCreateFolder: () => void;
}

export function SharePageView({
  space,
  members,
  collections,
  nodesCount,
  currentUser,
  userRole,
  canEdit,
  demoAdapter,
  onShareLink,
  onCreateFolder,
}: SharePageViewProps) {
  const [invites, setInvites] = useState<SpaceInvite[]>([]);
  const [role, setRole] = useState<'editor' | 'viewer'>('editor');
  const [invitedEmail, setInvitedEmail] = useState('');
  const [creating, setCreating] = useState(false);
  const [copiedCode, setCopiedCode] = useState('');
  const [error, setError] = useState('');

  const isOwner = userRole === 'owner';

  useEffect(() => {
    if (demoAdapter) {
      setInvites(demoAdapter.invites);
      return;
    }
    if (!isOwner || space.visibility !== 'shared') return;
    void listMySpaceInvites(currentUser.uid, space.id).then(setInvites);
  }, [demoAdapter, isOwner, space.id, space.visibility, currentUser.uid]);

  const handleCreateInvite = async (e: FormEvent) => {
    e.preventDefault();
    if (!isOwner) return;
    setError('');
    setCreating(true);
    try {
      if (demoAdapter) {
        const created = demoAdapter.onCreateInvite(role, invitedEmail.trim());
        setInvites((prev) => [created, ...prev]);
        setInvitedEmail('');
      } else {
        const created = await createSpaceInvite(
          space,
          currentUser as User,
          role,
          invitedEmail.trim()
        );
        setInvites((prev) => [created, ...prev]);
        setInvitedEmail('');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create invite.');
    } finally {
      setCreating(false);
    }
  };

  const copyInvite = async (code: string) => {
    const shareUrl = `${window.location.origin}/?invite=${encodeURIComponent(code)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(''), 2000);
    } catch {
      setCopiedCode(code);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Top Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-semibold text-zinc-900 dark:text-white tracking-tight">
              Share · {space.name}
            </h1>
            <span className="inline-flex items-center gap-1 text-xs text-zinc-500 dark:text-zinc-400">
              {space.visibility === 'shared' ? (
                <Globe className="w-3.5 h-3.5" />
              ) : (
                <Lock className="w-3.5 h-3.5" />
              )}
              <span className="capitalize">{space.visibility}</span>
            </span>
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            This folder holds {collections.length} sub-folders and {nodesCount} shared items.
            Invite people to collaborate here or share new links directly.
          </p>
        </div>

        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onCreateFolder}
              className="inline-flex items-center gap-1.5 px-3 h-9 text-xs font-medium rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#080808] text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-white/5 cursor-pointer"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              <span>New Sub-folder</span>
            </button>
            <button
              type="button"
              onClick={onShareLink}
              className="inline-flex items-center gap-1.5 px-3.5 h-9 text-xs font-semibold rounded-lg bg-[#FF2469] text-white hover:bg-[#E11D58] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Share Link</span>
            </button>
          </div>
        )}
      </div>

      {/* Folder Structure Preview */}
      <section className="bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl p-4 space-y-3">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-zinc-900 dark:text-white">
            Sub-folders inside {space.name}
          </span>
          <span className="font-mono text-zinc-400 tabular-nums">{collections.length}</span>
        </div>
        {collections.length === 0 ? (
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            No sub-folders yet. Organize links by occasion or category.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
            {collections.map((c) => (
              <div
                key={c.id}
                className="flex items-center gap-2.5 px-3 py-2 rounded-lg border border-zinc-200/80 dark:border-white/10 bg-zinc-50/60 dark:bg-[#0C0C10]"
              >
                <Folder className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-medium text-zinc-900 dark:text-white truncate">
                    {c.title}
                  </div>
                  {c.occasion && (
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                      {c.occasion}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Invite Generator (Shared Space Owner) */}
      {isOwner && space.visibility === 'shared' ? (
        <section className="bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-zinc-900 dark:text-white">
            <UserPlus className="w-4 h-4 text-zinc-500 dark:text-zinc-400" />
            <span>Invite Link &amp; Access Code</span>
          </div>

          <form onSubmit={handleCreateInvite} className="flex flex-wrap gap-2.5 items-center">
            <input
              type="email"
              maxLength={254}
              value={invitedEmail}
              onChange={(e) => setInvitedEmail(e.target.value)}
              placeholder="Optional: restrict to specific email"
              className="flex-1 min-w-[200px] px-3 py-2 text-xs rounded-lg border border-zinc-200 dark:border-white/15 bg-zinc-50 dark:bg-[#0D0D10] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#FF2469]/30 focus:border-[#FF2469]"
            />
            <CustomSelect
              ariaLabel="Invite role"
              value={role}
              size="md"
              options={[
                { value: 'editor', label: 'Editor', description: 'Add & decide' },
                { value: 'viewer', label: 'Viewer', description: 'Read-only' },
              ]}
              onChange={setRole}
            />
            <button
              type="submit"
              disabled={creating}
              className="px-4 min-h-[38px] text-xs font-semibold rounded-lg bg-[#FF2469] text-white hover:bg-[#E11D58] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {creating ? 'Creating...' : 'Create Invite Link'}
            </button>
          </form>

          {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}

          {invites.length > 0 && (
            <div className="divide-y divide-zinc-200 dark:divide-white/10 border-t border-zinc-200 dark:border-white/10 pt-2">
              {invites.map((inv) => (
                <div
                  key={inv.code}
                  className="py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="font-mono text-zinc-900 dark:text-white">{inv.code}</div>
                    <div className="text-zinc-500 dark:text-zinc-400">
                      Role: {inv.role} · {inv.invitedEmail || 'Anyone with link'} ·{' '}
                      {inv.active ? 'Active' : 'Revoked'}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {inv.active ? (
                      <>
                        <button
                          type="button"
                          onClick={() => void copyInvite(inv.code)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-white/15 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-white/10 cursor-pointer"
                        >
                          {copiedCode === inv.code ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>Copy link</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            if (demoAdapter) {
                              demoAdapter.onRevokeInvite(inv.code);
                            } else {
                              await revokeInvite(inv.code);
                            }
                            setInvites((prev) =>
                              prev.map((p) => (p.code === inv.code ? { ...p, active: false } : p))
                            );
                          }}
                          className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-white/15 text-zinc-600 dark:text-zinc-400 hover:text-rose-600 hover:bg-zinc-50 dark:hover:bg-white/10 cursor-pointer"
                        >
                          Revoke
                        </button>
                      </>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-zinc-400">
                        <Link2 className="w-3.5 h-3.5" />
                        Revoked
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      ) : (
        space.visibility === 'private' && (
          <div className="bg-zinc-50 dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl p-4 text-xs text-zinc-500 dark:text-zinc-400">
            This is a Private folder. Create a Shared Space folder from the sidebar to invite collaborators.
          </div>
        )
      )}

      {/* Members List */}
      <section className="bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl divide-y divide-zinc-200 dark:divide-white/10">
        <div className="px-5 py-3.5 flex items-center justify-between">
          <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
            People with access ({members.length})
          </span>
          <span className="inline-flex items-center gap-1.5 text-xs text-zinc-400">
            <Shield className="w-3.5 h-3.5" />
            Permission enforced
          </span>
        </div>

        {members.map((m) => (
          <div
            key={m.uid}
            className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-8 h-8 rounded-full bg-zinc-200 dark:bg-white/10 flex items-center justify-center text-xs font-semibold text-zinc-700 dark:text-zinc-200 shrink-0">
                {m.displayName.slice(0, 2).toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-medium text-zinc-900 dark:text-white truncate">
                  {m.displayName} {m.uid === currentUser.uid ? '(You)' : ''}
                </div>
                <div className="text-xs text-zinc-500 dark:text-zinc-400 capitalize">{m.role}</div>
              </div>
            </div>

            {isOwner && m.role !== 'owner' && (
              <div className="flex items-center gap-2">
                <CustomSelect
                  ariaLabel={`Change role for ${m.displayName}`}
                  value={m.role as 'editor' | 'viewer'}
                  align="right"
                  options={[
                    { value: 'editor', label: 'Editor' },
                    { value: 'viewer', label: 'Viewer' },
                  ]}
                  onChange={(nextRole) => {
                    if (demoAdapter) {
                      demoAdapter.onUpdateMemberRole(m.uid, nextRole);
                    } else {
                      void updateMemberRole(space.id, m.uid, nextRole);
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={() => {
                    if (demoAdapter) {
                      demoAdapter.onRemoveMember(m.uid);
                    } else {
                      void removeSpaceMember(space.id, m.uid);
                    }
                  }}
                  aria-label={`Remove ${m.displayName}`}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-400 hover:text-rose-600 hover:bg-zinc-100 dark:hover:bg-white/10 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        ))}
      </section>
    </div>
  );
}
