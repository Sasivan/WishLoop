import { useEffect, useMemo, useState } from 'react';
import { Check, RefreshCw, X } from 'lucide-react';
import {
  DEFAULT_AVATAR_SEEDS,
  DICEBEAR_STYLES,
  encodeDiceBearAvatar,
  generateDiceBearDataUri,
  generateRandomAvatarSeeds,
  isDiceBearStyleLoaded,
  loadDiceBearStyle,
  parseDiceBearAvatar,
  type DiceBearStyleId,
} from '../utils/avatar';
import { IconButton } from './ui/WorkspacePrimitives';

interface AvatarPickerModalProps {
  open: boolean;
  currentPhotoUrl?: string;
  displayName?: string;
  onClose: () => void;
  onSelect: (avatarRef: string) => void;
}

export function AvatarPickerModal({
  open,
  currentPhotoUrl = '',
  displayName = 'Member',
  onClose,
  onSelect,
}: AvatarPickerModalProps) {
  const initialParsed = parseDiceBearAvatar(currentPhotoUrl);
  const [activeStyle, setActiveStyle] = useState<DiceBearStyleId>(
    initialParsed?.style || 'lorelei'
  );
  const [seeds, setSeeds] = useState<string[]>(DEFAULT_AVATAR_SEEDS);
  const [selectedRef, setSelectedRef] = useState<string>(
    currentPhotoUrl || encodeDiceBearAvatar('lorelei', DEFAULT_AVATAR_SEEDS[0])
  );
  const [customSeed, setCustomSeed] = useState<string>(initialParsed?.seed || '');
  const [styleRevision, setStyleRevision] = useState(0);

  useEffect(() => {
    if (!open) return;
    const parsed = parseDiceBearAvatar(currentPhotoUrl);
    if (parsed) {
      setActiveStyle(parsed.style);
      setSelectedRef(encodeDiceBearAvatar(parsed.style, parsed.seed));
      setCustomSeed(parsed.seed);
    } else {
      setSelectedRef(currentPhotoUrl || encodeDiceBearAvatar('lorelei', DEFAULT_AVATAR_SEEDS[0]));
      setCustomSeed('');
    }
  }, [open, currentPhotoUrl]);

  useEffect(() => {
    if (!open) return;
    const parsedSelected = parseDiceBearAvatar(selectedRef);
    const stylesToLoad = new Set<DiceBearStyleId>([activeStyle]);
    if (parsedSelected) stylesToLoad.add(parsedSelected.style);

    let cancelled = false;
    for (const style of stylesToLoad) {
      if (!isDiceBearStyleLoaded(style)) {
        void loadDiceBearStyle(style).then((loaded) => {
          if (!cancelled && loaded) {
            setStyleRevision((r) => r + 1);
          }
        });
      }
    }
    return () => {
      cancelled = true;
    };
  }, [open, activeStyle, selectedRef]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const previewUri = useMemo(() => {
    void styleRevision;
    const parsed = parseDiceBearAvatar(selectedRef);
    if (parsed) return generateDiceBearDataUri(parsed.style, parsed.seed);
    return selectedRef;
  }, [selectedRef, styleRevision]);

  if (!open) return null;

  const handleShuffle = () => {
    const fresh = generateRandomAvatarSeeds(12);
    setSeeds(fresh);
  };

  const handleApplyCustomSeed = (val: string) => {
    setCustomSeed(val);
    const cleaned = val.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
    if (cleaned) {
      setSelectedRef(encodeDiceBearAvatar(activeStyle, cleaned));
    }
  };

  const handleStyleChange = (style: DiceBearStyleId) => {
    setActiveStyle(style);
    const seed = customSeed.trim() || seeds[0] || 'nova';
    setSelectedRef(encodeDiceBearAvatar(style, seed));
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/60 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Choose avatar"
    >
      <div className="w-full max-w-lg rounded-2xl border border-zinc-200 dark:border-white/12 bg-white dark:bg-[#0B0B0F] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-zinc-100 dark:border-white/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {previewUri ? (
              <img
                src={previewUri}
                alt={displayName}
                className="w-10 h-10 rounded-xl object-cover border border-zinc-200 dark:border-white/15 bg-zinc-100 dark:bg-[#141418] shrink-0"
              />
            ) : (
              <span className="w-10 h-10 rounded-xl bg-[#FF2469] text-white font-semibold flex items-center justify-center shrink-0">
                {(displayName.trim().charAt(0) || '?').toUpperCase()}
              </span>
            )}
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-white truncate">
                Choose Avatar
              </h2>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                Pick a style and character
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <IconButton label="Shuffle avatars" title="Shuffle" size="md" onClick={handleShuffle}>
              <RefreshCw className="w-3.5 h-3.5" />
            </IconButton>
            <IconButton label="Close avatar picker" title="Close" size="md" tone="ghost" onClick={onClose}>
              <X className="w-4 h-4" />
            </IconButton>
          </div>
        </div>

        {/* Style Tabs */}
        <div className="px-5 pt-3 pb-2 border-b border-zinc-100 dark:border-white/8 flex items-center gap-1 overflow-x-auto saasto-scrollbar">
          {DICEBEAR_STYLES.map((style) => {
            const active = activeStyle === style.id;
            return (
              <button
                key={style.id}
                type="button"
                onClick={() => handleStyleChange(style.id)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-zinc-900 text-white dark:bg-white/15 dark:text-white'
                    : 'text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-white/8 hover:text-zinc-900 dark:hover:text-white'
                }`}
              >
                {style.label}
              </button>
            );
          })}
        </div>

        {/* Avatar Grid */}
        <div className="p-5 overflow-y-auto saasto-scrollbar space-y-4">
          <div className="grid grid-cols-4 gap-3">
            {seeds.map((seed) => {
              const ref = encodeDiceBearAvatar(activeStyle, seed);
              const uri = generateDiceBearDataUri(activeStyle, seed);
              const isSelected = selectedRef === ref;
              return (
                <button
                  key={`${activeStyle}:${seed}`}
                  type="button"
                  onClick={() => {
                    setSelectedRef(ref);
                    setCustomSeed(seed);
                  }}
                  className={`relative aspect-square rounded-2xl p-1.5 border transition-all cursor-pointer group flex items-center justify-center ${
                    isSelected
                      ? 'border-[#FF2469] bg-rose-50/70 dark:bg-[#FF2469]/15 ring-2 ring-[#FF2469]/30'
                      : 'border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#121216] hover:border-zinc-400 dark:hover:border-white/25'
                  }`}
                >
                  {uri ? (
                    <img
                      src={uri}
                      alt={seed}
                      className="w-full h-full object-contain rounded-xl transition-transform group-hover:scale-105"
                    />
                  ) : (
                    <div className="w-full h-full rounded-xl bg-zinc-200/70 dark:bg-white/5 animate-pulse" />
                  )}
                  {isSelected && (
                    <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-[#FF2469] text-white flex items-center justify-center shadow-sm">
                      <Check className="w-3 h-3" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Custom seed input */}
          <div className="flex items-center gap-2">
            <label htmlFor="avatar-seed-input" className="text-[11px] font-medium text-zinc-500 shrink-0">
              Custom seed
            </label>
            <input
              id="avatar-seed-input"
              type="text"
              maxLength={48}
              value={customSeed}
              onChange={(e) => handleApplyCustomSeed(e.target.value)}
              placeholder="Type any word..."
              className="flex-1 h-8 px-3 rounded-lg border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-[#111116] text-xs text-zinc-900 dark:text-white focus:outline-none focus:border-[#FF2469]"
            />
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-zinc-100 dark:border-white/10 flex items-center justify-between gap-2 bg-zinc-50/50 dark:bg-[#08080B]">
          <button
            type="button"
            onClick={() => onSelect('')}
            className="text-[11px] font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
          >
            Use initials
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-8 px-3 rounded-lg border border-zinc-200 dark:border-white/15 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/8 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => onSelect(selectedRef)}
              className="h-8 px-4 rounded-lg bg-[#FF2469] text-white text-xs font-semibold hover:bg-[#E11D58] cursor-pointer"
            >
              Apply
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
