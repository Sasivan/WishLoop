import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Check, Folder, Link2, Loader2, Search, Send, Users, X } from 'lucide-react';
import type { ShareablePerson } from './VisibilityControl';
import { UserAvatar } from './ui/UserAvatar';
import { IconButton } from './ui/WorkspacePrimitives';
import { toUserFacingError } from '../utils/safeErrors.ts';

export interface PrivateShareModalProps {
  open: boolean;
  targetKind: 'space' | 'folder' | 'page' | 'site';
  targetTitle: string;
  targetUrl?: string;
  shareablePeople: ShareablePerson[];
  initialSelectedUids: string[];
  onClose: () => void;
  onConfirmShare: (selectedUids: string[], note: string) => Promise<void> | void;
}

export function PrivateShareModal({
  open,
  targetKind,
  targetTitle,
  targetUrl,
  shareablePeople,
  initialSelectedUids,
  onClose,
  onConfirmShare,
}: PrivateShareModalProps) {
  const [selectedUids, setSelectedUids] = useState<string[]>(initialSelectedUids);
  const [query, setQuery] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setSelectedUids(initialSelectedUids);
    setQuery('');
    setNote('');
    setSaving(false);
    setError('');
  }, [open, initialSelectedUids]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const filteredPeople = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return shareablePeople;
    return shareablePeople.filter(
      (p) =>
        p.displayName.toLowerCase().includes(q) ||
        (p.username || '').toLowerCase().includes(q) ||
        (p.role || '').toLowerCase().includes(q)
    );
  }, [shareablePeople, query]);

  if (!open) return null;

  const toggleUid = (uid: string) => {
    setSelectedUids((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await onConfirmShare(selectedUids, note.trim());
      onClose();
    } catch (err) {
      setError(toUserFacingError(err, 'Could not send privately.'));
    } finally {
      setSaving(false);
    }
  };

  const isSite = targetKind === 'site';
  const kindLabel =
    targetKind === 'space'
      ? 'space'
      : targetKind === 'page'
      ? 'page'
      : targetKind === 'folder'
      ? 'folder'
      : 'site';

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 backdrop-blur-[2px] p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Share ${kindLabel} privately`}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white dark:bg-[#0B0B0F] border border-zinc-200 dark:border-white/15 rounded-2xl shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between gap-3 px-4 py-3.5 border-b border-zinc-200 dark:border-white/10">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#FF2469]/10 text-[#FF2469] flex items-center justify-center shrink-0">
              {isSite ? <Link2 className="w-4 h-4" /> : <Folder className="w-4 h-4" />}
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-white truncate">
                Send privately
              </h3>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                {targetTitle}
              </p>
            </div>
          </div>
          <IconButton label="Close share modal" size="sm" tone="ghost" onClick={onClose}>
            <X className="w-4 h-4" />
          </IconButton>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-4 space-y-3.5">
          {shareablePeople.length > 0 ? (
            <>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search people by name or @username..."
                  className="w-full h-9 pl-8 pr-3 text-xs rounded-lg border border-zinc-200 dark:border-white/15 bg-zinc-50 dark:bg-[#111116] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#FF2469]/25 focus:border-[#FF2469]"
                />
              </div>

              <div className="max-h-56 overflow-y-auto space-y-1 pr-0.5 saasto-scrollbar">
                {filteredPeople.length === 0 ? (
                  <p className="text-xs text-zinc-400 text-center py-6">No matching people found.</p>
                ) : (
                  filteredPeople.map((person) => {
                    const checked = selectedUids.includes(person.uid);
                    return (
                      <button
                        key={person.uid}
                        type="button"
                        onClick={() => toggleUid(person.uid)}
                        className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl border text-left transition-colors cursor-pointer ${
                          checked
                            ? 'border-[#FF2469]/50 bg-[#FF2469]/8 dark:bg-[#FF2469]/12'
                            : 'border-transparent hover:bg-zinc-100 dark:hover:bg-white/6'
                        }`}
                      >
                        <UserAvatar
                          photoUrl={person.photoUrl}
                          name={person.displayName}
                          size="sm"
                          shape="circle"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-medium text-zinc-900 dark:text-white truncate">
                            {person.displayName}
                          </div>
                          <div className="text-[11px] text-zinc-400 truncate">
                            {person.username ? `@${person.username}` : person.role || 'Member'}
                          </div>
                        </div>
                        <span
                          className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                            checked
                              ? 'bg-[#FF2469] border-[#FF2469] text-white'
                              : 'border-zinc-300 dark:border-white/20 bg-white dark:bg-[#14141A]'
                          }`}
                        >
                          {checked && <Check className="w-3 h-3" />}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </>
          ) : (
            <div className="rounded-xl border border-dashed border-zinc-200 dark:border-white/15 bg-zinc-50/70 dark:bg-white/[0.03] px-4 py-6 text-center space-y-1.5">
              <Users className="w-5 h-5 text-zinc-400 mx-auto" />
              <p className="text-xs font-medium text-zinc-700 dark:text-zinc-200">
                No people connected yet
              </p>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Add friends from your profile or Messages to send this {kindLabel} privately.
              </p>
            </div>
          )}

          {shareablePeople.length > 0 && (
            <div className="space-y-1">
              <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
                Optional message
              </label>
              <input
                type="text"
                maxLength={240}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={`Check out this ${kindLabel}...`}
                className="w-full h-9 px-3 text-xs rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#111116] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-[#FF2469]"
              />
            </div>
          )}

          {targetUrl && (
            <p className="text-[10px] text-zinc-400 truncate">Link: {targetUrl}</p>
          )}

          {error && (
            <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">{error}</p>
          )}

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-100 dark:border-white/10">
            <span className="text-[11px] text-zinc-400">
              {selectedUids.length === 0
                ? 'Private (only you)'
                : `${selectedUids.length} ${selectedUids.length === 1 ? 'person' : 'people'} selected`}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="h-8 px-3 text-xs font-medium rounded-lg border border-zinc-200 dark:border-white/15 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-white/5 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="h-8 px-3.5 text-xs font-semibold rounded-lg bg-[#FF2469] text-white hover:bg-[#E11D58] disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3 h-3" />}
                {selectedUids.length > 0 ? 'Send privately' : 'Save'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
