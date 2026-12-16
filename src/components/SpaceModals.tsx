import { useEffect, useState, type FormEvent } from 'react';
import { Loader2, Lock, Users, X } from 'lucide-react';
import { lookupInvite } from '../services/wishloopService';
import type { SpaceInvite, SpaceVisibility } from '../types/wishloop';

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
  const [visibility, setVisibility] = useState<SpaceVisibility>('shared');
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
              placeholder="What decisions or links live here?"
              className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0D0D10] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#FF2469]/30 focus:border-[#FF2469]"
            />
          </div>
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">Visibility</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setVisibility('shared')}
                className={`flex items-center gap-2 px-3 py-2.5 text-xs font-medium rounded-lg border text-left cursor-pointer transition-colors ${
                  visibility === 'shared'
                    ? 'border-[#FF2469] bg-rose-50/70 text-[#E11D58] dark:bg-[#FF2469]/15 dark:text-[#FF4081]'
                    : 'border-zinc-200 dark:border-white/15 text-zinc-700 dark:text-zinc-300'
                }`}
              >
                <Users className="w-4 h-4 shrink-0" />
                <div>
                  <div>Shared Space</div>
                  <div className="text-[11px] font-normal opacity-75">Invite collaborators</div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => setVisibility('private')}
                className={`flex items-center gap-2 px-3 py-2.5 text-xs font-medium rounded-lg border text-left cursor-pointer transition-colors ${
                  visibility === 'private'
                    ? 'border-[#FF2469] bg-rose-50/70 text-[#E11D58] dark:bg-[#FF2469]/15 dark:text-[#FF4081]'
                    : 'border-zinc-200 dark:border-white/15 text-zinc-700 dark:text-zinc-300'
                }`}
              >
                <Lock className="w-4 h-4 shrink-0" />
                <div>
                  <div>Private Space</div>
                  <div className="text-[11px] font-normal opacity-75">Only visible to you</div>
                </div>
              </button>
            </div>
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
              Create Space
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
}: {
  open: boolean;
  onClose: () => void;
  onCreate: (payload: { title: string; occasion: string; description: string }) => Promise<void>;
}) {
  const [title, setTitle] = useState('');
  const [occasion, setOccasion] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Collection title is required.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onCreate({
        title: title.trim(),
        occasion: occasion.trim(),
        description: description.trim(),
      });
      setTitle('');
      setOccasion('');
      setDescription('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create collection.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-[2px] p-4">
      <div className="w-full max-w-md bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/15 rounded-2xl shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-200 dark:border-white/10">
          <h2 className="text-base font-semibold text-zinc-900 dark:text-white">New Collection</h2>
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
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Collection Name *
            </label>
            <input
              type="text"
              required
              maxLength={100}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Lighting, Anniversary Dinner, Desk Gear"
              className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0D0D10] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#FF2469]/30 focus:border-[#FF2469]"
            />
          </div>
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Occasion or Category (optional)
            </label>
            <input
              type="text"
              maxLength={80}
              value={occasion}
              onChange={(e) => setOccasion(e.target.value)}
              placeholder="e.g., Housewarming, Summer Trip"
              className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0D0D10] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#FF2469]/30 focus:border-[#FF2469]"
            />
          </div>
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Description
            </label>
            <input
              type="text"
              maxLength={300}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Brief notes for this group of items"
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
              Create Collection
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
