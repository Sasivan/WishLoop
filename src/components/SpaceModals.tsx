import { useEffect, useState, type FormEvent } from 'react';
import { Check, FileText, Folder, Globe, Loader2, Lock, X } from 'lucide-react';
import { lookupInvite } from '../services/wishloopService';
import type {
  CollectionItem,
  CollectionKind,
  SpaceInvite,
  SpaceVisibility,
} from '../types/wishloop';
import type { ShareablePerson } from './VisibilityControl';
import { getParentPathConstraint } from '../utils/visibility';

const VISIBILITY_OPTIONS: {
  id: 'private' | 'public';
  label: string;
  hint: string;
  icon: typeof Lock;
}[] = [
  { id: 'private', label: 'Private', hint: 'Only you (or selected people)', icon: Lock },
  { id: 'public', label: 'Public', hint: 'Public showcase', icon: Globe },
];

function VisibilitySelector({
  value,
  onChange,
}: {
  value: SpaceVisibility;
  onChange: (next: SpaceVisibility) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {VISIBILITY_OPTIONS.map((opt) => {
        const Icon = opt.icon;
        const active = opt.id === 'public' ? value === 'public' : value !== 'public';
        return (
          <button
            key={opt.id}
            type="button"
            title={opt.hint}
            aria-label={`${opt.label} (${opt.hint})`}
            aria-pressed={active}
            onClick={() => onChange(opt.id)}
            className={`flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
              active
                ? 'border-[#FF2469] bg-rose-50/70 text-[#E11D58] dark:bg-[#FF2469]/15 dark:text-[#FF4081]'
                : 'border-zinc-200 dark:border-white/15 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-white/5'
            }`}
          >
            <Icon className="w-3.5 h-3.5 shrink-0" />
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function CreateSpaceModal({
  open,
  onClose,
  onCreate,
}: {
  open: boolean;
  onClose: () => void;
  onCreate: (payload: { name: string; description: string; visibility: SpaceVisibility }) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<SpaceVisibility>('private');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Space name is required.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onCreate({ name: name.trim(), description: description.trim(), visibility });
      setName('');
      setDescription('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create space.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-[2px] p-4">
      <div className="w-full max-w-md bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/15 rounded-2xl shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-200 dark:border-white/10">
          <h2 className="text-base font-semibold text-zinc-900 dark:text-white">Create Space</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-2 rounded-lg text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">Space Name *</label>
            <input
              type="text"
              required
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Apartment Move, Family Gift Ideas"
              className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0D0D10] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#FF2469]/30 focus:border-[#FF2469]"
            />
          </div>
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">Description</label>
            <textarea
              rows={2}
              maxLength={400}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short summary..."
              className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0D0D10] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#FF2469]/30 focus:border-[#FF2469]"
            />
          </div>
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">Visibility</label>
            <VisibilitySelector value={visibility} onChange={setVisibility} />
          </div>
          {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-zinc-200 dark:border-white/15 text-zinc-700 dark:text-zinc-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#FF2469] text-white hover:bg-[#E11D58] disabled:opacity-50 inline-flex items-center gap-2 cursor-pointer"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Create
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function CreateCollectionModal({
  open,
  onClose,
  onCreate,
  collections = [],
  defaultParentId = '',
  defaultKind = 'folder',
  defaultVisibility = 'private',
  spaceVisibility = 'private',
  spaceName = 'Space',
  availableUsers = [],
}: {
  open: boolean;
  onClose: () => void;
  onCreate: (payload: {
    title: string;
    occasion: string;
    description: string;
    visibility: SpaceVisibility;
    parentId?: string;
    kind?: CollectionKind;
    sharedWithUids?: string[];
    widenParents?: boolean;
  }) => Promise<void>;
  collections?: CollectionItem[];
  defaultParentId?: string;
  defaultKind?: CollectionKind;
  defaultVisibility?: SpaceVisibility;
  spaceVisibility?: SpaceVisibility;
  spaceName?: string;
  availableUsers?: ShareablePerson[];
}) {
  const [title, setTitle] = useState('');
  const [occasion, setOccasion] = useState('');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<SpaceVisibility>(defaultVisibility);
  const [kind, setKind] = useState<CollectionKind>(defaultKind);
  const [parentId, setParentId] = useState<string>(defaultParentId);
  const [sharedWithUids, setSharedWithUids] = useState<string[]>([]);
  const [widenParents, setWidenParents] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setKind(defaultKind);
    setParentId(defaultParentId);
    setVisibility(defaultVisibility);
    setSharedWithUids([]);
    setWidenParents(true);
    setError('');
  }, [open, defaultKind, defaultParentId, defaultVisibility]);

  if (!open) return null;

  const parentConstraint = getParentPathConstraint(
    spaceVisibility,
    collections,
    parentId,
    visibility,
    visibility === 'shared' ? sharedWithUids : [],
    spaceName
  );

  const folderOptions = collections.filter((c) => c.kind !== 'page');

  const toggleUser = (uid: string) => {
    setSharedWithUids((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError(`${kind === 'page' ? 'Page' : 'Folder'} name is required.`);
      return;
    }
    setSaving(true);
    setError('');
    const finalVis: SpaceVisibility =
      visibility === 'public'
        ? 'public'
        : sharedWithUids.length > 0
        ? 'shared'
        : 'private';
    try {
      await onCreate({
        title: title.trim(),
        occasion: occasion.trim(),
        description: description.trim(),
        visibility: finalVis,
        parentId,
        kind,
        sharedWithUids: finalVis === 'shared' ? sharedWithUids : [],
        widenParents: parentConstraint.needsWiden ? widenParents : false,
      });
      setTitle('');
      setOccasion('');
      setDescription('');
      setVisibility(defaultVisibility);
      setSharedWithUids([]);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create folder.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-[2px] p-4 overflow-y-auto">
      <div className="w-full max-w-md bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/15 rounded-2xl shadow-2xl my-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-200 dark:border-white/10">
          <h2 className="text-base font-semibold text-zinc-900 dark:text-white">
            New {kind === 'page' ? 'Page' : 'Folder'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-2 rounded-lg text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[82vh] overflow-y-auto saasto-scrollbar">
          {/* Folder vs Page Type */}
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { id: 'folder' as const, label: 'Folder', icon: Folder },
                { id: 'page' as const, label: 'Page', icon: FileText },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = kind === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setKind(item.id)}
                  className={`flex items-center justify-center gap-2 py-2 px-3 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? 'border-[#FF2469] bg-rose-50/70 text-[#E11D58] dark:bg-[#FF2469]/15 dark:text-[#FF4081]'
                      : 'border-zinc-200 dark:border-white/15 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-white/5'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              {kind === 'page' ? 'Page Name *' : 'Folder Name *'}
            </label>
            <input
              type="text"
              required
              maxLength={100}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={kind === 'page' ? 'e.g., Desk Specs, Shortlist Notes' : 'e.g., Lighting, Desk Gear'}
              className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0D0D10] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#FF2469]/30 focus:border-[#FF2469]"
            />
          </div>

          {folderOptions.length > 0 && (
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Inside Folder
              </label>
              <select
                value={parentId}
                onChange={(e) => setParentId(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0D0D10] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#FF2469]/30 focus:border-[#FF2469]"
              >
                <option value="">Space Root (Top level)</option>
                {folderOptions.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.title}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Occasion
            </label>
            <input
              type="text"
              maxLength={80}
              value={occasion}
              onChange={(e) => setOccasion(e.target.value)}
              placeholder="Optional tag"
              className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0D0D10] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#FF2469]/30 focus:border-[#FF2469]"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Visibility
            </label>
            <VisibilitySelector
              value={visibility}
              onChange={(next) => {
                setVisibility(next);
                if (next === 'public') setSharedWithUids([]);
              }}
            />
            {visibility === 'public' && (
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                One-side public showcase — visible on your public profile without selecting users.
              </p>
            )}
            {parentConstraint.needsWiden && (
              <button
                type="button"
                onClick={() => setWidenParents((v) => !v)}
                aria-pressed={widenParents}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border text-[11px] transition-colors cursor-pointer ${
                  widenParents
                    ? 'border-[#FF2469]/50 bg-rose-50/70 dark:bg-[#FF2469]/12 text-zinc-900 dark:text-white'
                    : 'border-zinc-200 dark:border-white/12 text-zinc-500 dark:text-zinc-400'
                }`}
              >
                <span className="truncate">
                  Make parent path ({parentConstraint.blockedLabel || 'parent'}) {visibility} too
                </span>
                <span
                  className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                    widenParents
                      ? 'bg-[#FF2469] border-[#FF2469] text-white'
                      : 'border-zinc-300 dark:border-white/20'
                  }`}
                >
                  {widenParents && <Check className="w-2.5 h-2.5" />}
                </span>
              </button>
            )}
          </div>

          {visibility !== 'public' && availableUsers.length > 0 && (
            <div className="space-y-1.5 p-3 rounded-xl border border-zinc-200/80 dark:border-white/10 bg-zinc-50/70 dark:bg-[#0D0D10]">
              <div className="flex items-center justify-between text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
                <span>
                  {sharedWithUids.length === 0
                    ? 'Optionally send privately to people'
                    : `Sending privately to ${sharedWithUids.length} ${sharedWithUids.length === 1 ? 'person' : 'people'}`}
                </span>
                {sharedWithUids.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSharedWithUids([])}
                    className="text-[#E11D58] hover:underline cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
              <div className="max-h-32 overflow-y-auto saasto-scrollbar space-y-1 pt-1">
                {availableUsers.map((person) => {
                  const checked = sharedWithUids.includes(person.uid);
                  return (
                    <button
                      key={person.uid}
                      type="button"
                      onClick={() => toggleUser(person.uid)}
                      className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-xs cursor-pointer transition-colors ${
                        checked
                          ? 'bg-rose-50/80 dark:bg-[#FF2469]/15 text-zinc-900 dark:text-white'
                          : 'hover:bg-white dark:hover:bg-white/5 text-zinc-700 dark:text-zinc-300'
                      }`}
                    >
                      <span className="truncate">
                        {person.displayName}
                        {person.username ? ` (@${person.username})` : ''}
                      </span>
                      <span
                        className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                          checked
                            ? 'bg-[#FF2469] border-[#FF2469] text-white'
                            : 'border-zinc-300 dark:border-white/20'
                        }`}
                      >
                        {checked && <Check className="w-2.5 h-2.5" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Notes
            </label>
            <input
              type="text"
              maxLength={300}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional note"
              className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0D0D10] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#FF2469]/30 focus:border-[#FF2469]"
            />
          </div>
          {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-zinc-200 dark:border-white/15 text-zinc-700 dark:text-zinc-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#FF2469] text-white hover:bg-[#E11D58] disabled:opacity-50 inline-flex items-center gap-2 cursor-pointer"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Create
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function JoinInviteModal({
  open,
  initialCode,
  userEmail,
  onClose,
  onJoin,
}: {
  open: boolean;
  initialCode: string;
  userEmail: string;
  onClose: () => void;
  onJoin: (invite: SpaceInvite) => Promise<void>;
}) {
  const [code, setCode] = useState(initialCode);
  const [preview, setPreview] = useState<SpaceInvite | null>(null);
  const [loading, setLoading] = useState(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setCode(initialCode);
      setPreview(null);
      setError('');
    }
  }, [open, initialCode]);

  if (!open) return null;

  const handleLookup = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setPreview(null);
    setLoading(true);
    try {
      const inv = await lookupInvite(code);
      if (!inv) {
        setError('No invite found with that code.');
      } else if (!inv.active) {
        setError('This invite link has been revoked.');
      } else if (inv.invitedEmail && inv.invitedEmail.toLowerCase() !== userEmail.toLowerCase()) {
        setError(`This invite is restricted to ${inv.invitedEmail}.`);
      } else {
        setPreview(inv);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to verify invite code.');
    } finally {
      setLoading(false);
    }
  };

  const handleAccept = async () => {
    if (!preview) return;
    setJoining(true);
    setError('');
    try {
      await onJoin(preview);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not join space.');
    } finally {
      setJoining(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-[2px] p-4">
      <div className="w-full max-w-md bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/15 rounded-2xl shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-200 dark:border-white/10">
          <h2 className="text-base font-semibold text-zinc-900 dark:text-white">Join Shared Space</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-2 rounded-lg text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-6 space-y-4">
          <form onSubmit={handleLookup} className="flex gap-2">
            <input
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="Paste invite code (e.g., wl_abc123...)"
              className="flex-1 px-3 py-2 text-sm font-mono rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0D0D10] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#FF2469]/30 focus:border-[#FF2469]"
            />
            <button
              type="submit"
              disabled={loading || !code.trim()}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-zinc-200 dark:border-white/15 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-white/10 disabled:opacity-50 cursor-pointer"
            >
              {loading ? 'Checking...' : 'Check'}
            </button>
          </form>

          {preview && (
            <div className="p-4 rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#0D0D10] space-y-3">
              <div>
                <div className="text-sm font-semibold text-zinc-900 dark:text-white">{preview.spaceName}</div>
                <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Invited by {preview.createdByName} · Role: {preview.role}
                </div>
              </div>
              <button
                type="button"
                onClick={handleAccept}
                disabled={joining}
                className="w-full px-4 py-2 text-xs font-semibold rounded-lg bg-[#FF2469] text-white hover:bg-[#E11D58] disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                {joining && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Accept &amp; Join Space
              </button>
            </div>
          )}

          {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}
        </div>
      </div>
    </div>
  );
}
