import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Globe, Link2, Lock, Share2, X } from 'lucide-react';
import type { SpaceVisibility } from '../types/wishloop';
import type { VisibilityOptions } from '../utils/visibility';
import { PrivateShareModal } from './PrivateShareModal';

export interface ShareablePerson {
  uid: string;
  displayName: string;
  username?: string;
  photoUrl?: string;
  role?: string;
}

export interface PrivateShareEvent {
  targetKind: 'space' | 'folder' | 'page' | 'site';
  targetTitle: string;
  targetUrl?: string;
  recipientUids: string[];
  note: string;
}

const PrivateShareNotifyContext = createContext<
  ((event: PrivateShareEvent) => Promise<void> | void) | null
>(null);

export const PrivateShareNotifyProvider = PrivateShareNotifyContext.Provider;

interface VisibilityControlProps {
  visibility: SpaceVisibility;
  sharedWithUids?: string[];
  people: ShareablePerson[];
  canEdit: boolean;
  align?: 'left' | 'right';
  size?: 'xs' | 'sm';
  label?: string;
  targetKind?: 'space' | 'folder' | 'page' | 'site';
  targetUrl?: string;
  ownerUid?: string;
  lockedByParent?: boolean;
  lockedByLabel?: string;
  constrainedByLabel?: string;
  constrainedByVisibility?: SpaceVisibility;
  inheritedFromParent?: boolean;
  ancestorCount?: number;
  descendantSummary?: { subfolders: number; items: number };
  showUserPicker?: boolean;
  showShareButton?: boolean;
  onCopyLink?: () => void;
  onOpenShareTree?: () => void;
  onChange: (
    nextVisibility: SpaceVisibility,
    nextSharedWithUids: string[],
    options?: VisibilityOptions
  ) => Promise<void> | void;
}

const MODES: {
  id: 'private' | 'public';
  label: string;
  hint: string;
  icon: typeof Lock;
}[] = [
  { id: 'private', label: 'Private', hint: 'Only you (or selected people)', icon: Lock },
  { id: 'public', label: 'Public', hint: 'Visible on your public profile', icon: Globe },
];

export function VisibilityControl({
  visibility,
  sharedWithUids = [],
  people,
  canEdit,
  align = 'right',
  size = 'sm',
  label,
  targetKind = 'folder',
  targetUrl,
  ownerUid,
  lockedByParent = false,
  lockedByLabel,
  constrainedByLabel,
  constrainedByVisibility,
  inheritedFromParent = false,
  ancestorCount = 0,
  descendantSummary,
  showUserPicker = true,
  showShareButton = true,
  onCopyLink,
  onOpenShareTree,
  onChange,
}: VisibilityControlProps) {
  const [open, setOpen] = useState(false);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [applyToChildren, setApplyToChildren] = useState(false);
  const [widenParents, setWidenParents] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const notifyPrivateShare = useContext(PrivateShareNotifyContext);

  const hasFooterActions = Boolean(onCopyLink);
  const canOpenPopover = canEdit || hasFooterActions;
  const hasDescendants = Boolean(
    descendantSummary && (descendantSummary.subfolders > 0 || descendantSummary.items > 0)
  );
  const isConstrainedByParent = Boolean(
    lockedByParent ||
      (constrainedByLabel && constrainedByVisibility && constrainedByVisibility !== 'public')
  );

  useEffect(() => {
    if (!open) return;
    if (isConstrainedByParent) {
      setWidenParents(true);
    }
    const handleOutside = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open, isConstrainedByParent]);

  const effectiveSharedUids = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const raw of sharedWithUids) {
      const uid = typeof raw === 'string' ? raw.trim() : '';
      if (!uid || (ownerUid && uid === ownerUid) || seen.has(uid)) continue;
      seen.add(uid);
      out.push(uid);
    }
    return out;
  }, [sharedWithUids, ownerUid]);

  const applyChange = async (nextVis: SpaceVisibility, nextUids: string[]) => {
    setSaving(true);
    try {
      const cleanUids =
        nextVis === 'shared'
          ? Array.from(
              new Set(
                nextUids
                  .map((id) => id.trim())
                  .filter((id) => Boolean(id) && (!ownerUid || id !== ownerUid))
              )
            )
          : [];
      const shouldWiden =
        nextVis !== 'private' && isConstrainedByParent && (widenParents || lockedByParent);
      await onChange(
        nextVis,
        cleanUids,
        hasDescendants || shouldWiden
          ? {
              applyToChildren: hasDescendants ? applyToChildren : undefined,
              widenParents: shouldWiden ? true : undefined,
            }
          : undefined
      );
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmPrivateShare = async (selectedUids: string[], note: string) => {
    if (selectedUids.length === 0) {
      await applyChange('private', []);
      return;
    }
    await applyChange('shared', selectedUids);
    if (notifyPrivateShare) {
      await notifyPrivateShare({
        targetKind,
        targetTitle: label || 'Shared item',
        targetUrl,
        recipientUids: selectedUids,
        note,
      });
    }
  };

  const isPublic = visibility === 'public';
  const TriggerIcon = isPublic ? Globe : Lock;
  const btnDims = size === 'xs' ? 'h-6 min-w-6 px-1.5' : 'h-7 min-w-7 px-1.5';
  const iconDims = size === 'xs' ? 'w-3 h-3' : 'w-3.5 h-3.5';

  const summaryTitle = lockedByParent
    ? `Private via ${lockedByLabel || 'parent'}${canEdit ? ' — click to switch visibility' : ''}`
    : isPublic
    ? 'Public — visible on your public profile'
    : effectiveSharedUids.length > 0
    ? `Private — sent to ${effectiveSharedUids.length} ${effectiveSharedUids.length === 1 ? 'person' : 'people'}${inheritedFromParent ? ' (from parent)' : ''}`
    : 'Private — only you';

  const canShowShare = showShareButton && showUserPicker && canEdit;

  return (
    <div
      ref={rootRef}
      className="relative inline-flex items-center gap-1 shrink-0"
      onClick={(e) => e.stopPropagation()}
    >
      {/* Private / Public visibility toggle */}
      <button
        type="button"
        disabled={!canOpenPopover || saving}
        onClick={() => canOpenPopover && setOpen((v) => !v)}
        title={label ? `${label}: ${summaryTitle}` : summaryTitle}
        aria-label={label ? `${label}: ${summaryTitle}` : summaryTitle}
        aria-expanded={open}
        className={`${btnDims} rounded-lg border inline-flex items-center justify-center gap-1 text-[11px] font-medium transition-colors shrink-0 ${
          canOpenPopover ? 'cursor-pointer' : 'cursor-default opacity-75'
        } ${
          open
            ? 'border-[#FF2469] bg-rose-50/70 text-[#E11D58] dark:bg-[#FF2469]/15 dark:text-[#FF4081]'
            : isPublic
            ? 'border-zinc-200 dark:border-white/12 text-[#E11D58] dark:text-[#FF4081] hover:border-[#FF2469]/60 hover:bg-rose-50/60 dark:hover:bg-[#FF2469]/10'
            : 'border-zinc-200 dark:border-white/12 text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:border-zinc-300 dark:hover:border-white/25 hover:bg-zinc-50 dark:hover:bg-white/5'
        }`}
      >
        <TriggerIcon className={iconDims} />
      </button>

      {/* Dedicated Share icon button right beside Private/Public */}
      {canShowShare && (
        <button
          type="button"
          disabled={saving}
          onClick={() => {
            setOpen(false);
            setShareModalOpen(true);
          }}
          title={
            effectiveSharedUids.length > 0
              ? `Send privately (${effectiveSharedUids.length} selected)`
              : `Send ${label || targetKind} privately`
          }
          aria-label={`Share ${label || targetKind} privately`}
          className={`${btnDims} rounded-lg border inline-flex items-center justify-center gap-1 text-[11px] font-medium transition-colors shrink-0 cursor-pointer ${
            effectiveSharedUids.length > 0
              ? 'border-[#FF2469]/40 bg-rose-50/60 text-[#E11D58] dark:bg-[#FF2469]/12 dark:text-[#FF4081] hover:bg-rose-100/70 dark:hover:bg-[#FF2469]/20'
              : 'border-zinc-200 dark:border-white/12 text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:border-zinc-300 dark:hover:border-white/25 hover:bg-zinc-50 dark:hover:bg-white/5'
          }`}
        >
          <Share2 className={iconDims} />
          {effectiveSharedUids.length > 0 && (
            <span className="font-mono text-[10px] tabular-nums leading-none">
              {effectiveSharedUids.length}
            </span>
          )}
        </button>
      )}

      {open && canOpenPopover && (
        <div
          className={`absolute top-full mt-1.5 z-50 w-64 max-w-[calc(100vw-2rem)] rounded-xl border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0B0B0E] shadow-xl p-3 space-y-3 ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 truncate">
              {label ? `Visibility · ${label}` : 'Visibility'}
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close visibility menu"
              className="w-5 h-5 rounded flex items-center justify-center text-zinc-400 hover:text-zinc-900 dark:hover:text-white cursor-pointer shrink-0"
            >
              <X className="w-3 h-3" />
            </button>
          </div>

          {canEdit ? (
            <div className="grid grid-cols-2 gap-1.5">
              {MODES.map((m) => {
                const Icon = m.icon;
                const active = m.id === 'public' ? isPublic : !isPublic;
                return (
                  <button
                    key={m.id}
                    type="button"
                    disabled={saving}
                    onClick={() => void applyChange(m.id, [])}
                    title={m.hint}
                    className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                      active
                        ? 'border-[#FF2469] bg-rose-50/80 text-[#E11D58] dark:bg-[#FF2469]/15 dark:text-[#FF4081]'
                        : 'border-zinc-200/80 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-white/5'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="flex items-center gap-2 px-2.5 py-2 rounded-lg border border-zinc-200/80 dark:border-white/10 bg-zinc-50/70 dark:bg-white/[0.03] text-xs text-zinc-700 dark:text-zinc-300">
              <TriggerIcon
                className={`w-3.5 h-3.5 shrink-0 ${isPublic ? 'text-[#FF2469]' : 'text-zinc-500'}`}
              />
              <span className="truncate">{summaryTitle}</span>
            </div>
          )}

          {canEdit && isConstrainedByParent && (
            <div className="space-y-1.5">
              {constrainedByLabel && constrainedByVisibility && (
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 px-1">
                  Parent cap:{' '}
                  <span className="font-medium text-zinc-700 dark:text-zinc-200">
                    {constrainedByLabel}
                  </span>{' '}
                  ({constrainedByVisibility === 'public' ? 'public' : 'private'})
                </p>
              )}
              <button
                type="button"
                onClick={() => setWidenParents((v) => !v)}
                aria-pressed={widenParents}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-[11px] transition-colors cursor-pointer text-left ${
                  widenParents
                    ? 'border-[#FF2469]/50 bg-rose-50/70 dark:bg-[#FF2469]/12 text-zinc-900 dark:text-white'
                    : 'border-zinc-200/80 dark:border-white/10 text-zinc-500 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-white/5'
                }`}
              >
                <span className="truncate">
                  Update parent path{ancestorCount > 0 ? ` · ${ancestorCount}` : ''}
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
            </div>
          )}

          {canEdit && hasDescendants && descendantSummary && (
            <button
              type="button"
              onClick={() => setApplyToChildren((v) => !v)}
              aria-pressed={applyToChildren}
              className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-[11px] transition-colors cursor-pointer ${
                applyToChildren
                  ? 'border-[#FF2469]/50 bg-rose-50/70 dark:bg-[#FF2469]/12 text-zinc-900 dark:text-white'
                  : 'border-zinc-200/80 dark:border-white/10 text-zinc-500 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-white/5'
              }`}
            >
              <span className="truncate">
                Apply to contents ({descendantSummary.subfolders}f · {descendantSummary.items}i)
              </span>
              <span
                className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                  applyToChildren
                    ? 'bg-[#FF2469] border-[#FF2469] text-white'
                    : 'border-zinc-300 dark:border-white/20'
                }`}
              >
                {applyToChildren && <Check className="w-2.5 h-2.5" />}
              </span>
            </button>
          )}

          {hasFooterActions && (
            <div className="pt-2 border-t border-zinc-100 dark:border-white/10 flex items-center gap-1.5">
              {onCopyLink && (
                <button
                  type="button"
                  onClick={() => {
                    onCopyLink();
                    setCopiedLink(true);
                    window.setTimeout(() => setCopiedLink(false), 1600);
                  }}
                  title="Copy link"
                  className="flex-1 h-7 px-2.5 rounded-lg border border-zinc-200 dark:border-white/12 text-[11px] font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-white/5 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {copiedLink ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-500" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Link2 className="w-3 h-3" />
                      <span>Copy link</span>
                    </>
                  )}
                </button>
              )}
            </div>
          )}

          {canShowShare && (
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setShareModalOpen(true);
              }}
              className="w-full h-8 px-2.5 rounded-lg bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-[11px] font-medium hover:opacity-90 inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Share2 className="w-3 h-3" />
              <span>Send privately to people</span>
            </button>
          )}
        </div>
      )}

      {canShowShare && (
        <PrivateShareModal
          open={shareModalOpen}
          targetKind={targetKind}
          targetTitle={label || targetKind}
          targetUrl={targetUrl}
          shareablePeople={people}
          initialSelectedUids={effectiveSharedUids}
          onClose={() => setShareModalOpen(false)}
          onConfirmShare={handleConfirmPrivateShare}
        />
      )}
    </div>
  );
}
