import { useEffect, useMemo, useState } from 'react';
import { toUserFacingError } from '../../utils/safeErrors.ts';
import {
  Check,
  ChevronDown,
  ChevronRight,
  FileText,
  Folder,
  FolderOpen,
  Globe,
  Loader2,
  Lock,
  Users,
  X,
} from 'lucide-react';
import type { CollectionItem, SpaceVisibility } from '../../types/wishloop';
import { resolveCollectionVisibility } from '../../utils/visibility';

export interface FolderTreePickerProps {
  collections: CollectionItem[];
  spaceName?: string;
  spaceVisibility?: SpaceVisibility;
  spaceSharedWithUids?: string[];
  value: string;
  onChange: (folderId: string) => void;
  disabledIds?: string[];
  allowRoot?: boolean;
  rootLabel?: string;
  includePages?: boolean;
  currentParentLabel?: string;
  ariaLabel?: string;
  maxHeightClass?: string;
}

export function getDescendantCollectionIds(
  rootId: string,
  collections: CollectionItem[]
): Set<string> {
  const result = new Set<string>();
  const stack = [rootId];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    if (result.has(cur)) continue;
    result.add(cur);
    for (const c of collections) {
      if (c.parentId === cur && !result.has(c.id)) {
        stack.push(c.id);
      }
    }
  }
  return result;
}

export function getFolderPathLabel(
  folderId: string,
  collections: CollectionItem[],
  spaceName = 'Space Root'
): string {
  if (!folderId) return spaceName;
  const byId = new Map(collections.map((c) => [c.id, c]));
  const chain: string[] = [];
  let cur = byId.get(folderId);
  let guard = 0;
  while (cur && guard < 12) {
    chain.unshift(cur.title);
    cur = cur.parentId ? byId.get(cur.parentId) : undefined;
    guard++;
  }
  return chain.length > 0 ? `${spaceName} / ${chain.join(' / ')}` : spaceName;
}

export function FolderTreePicker({
  collections,
  spaceName = 'Space Root',
  spaceVisibility = 'private',
  spaceSharedWithUids = [],
  value,
  onChange,
  disabledIds = [],
  allowRoot = true,
  rootLabel,
  includePages = false,
  ariaLabel = 'Select destination folder',
  maxHeightClass = 'max-h-60',
}: FolderTreePickerProps) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const disabledSet = useMemo(() => new Set(disabledIds), [disabledIds]);

  const visibleCollections = useMemo(
    () => (includePages ? collections : collections.filter((c) => c.kind !== 'page')),
    [collections, includePages]
  );

  const colIdSet = useMemo(
    () => new Set(visibleCollections.map((c) => c.id)),
    [visibleCollections]
  );

  const { roots, childrenByParent } = useMemo(() => {
    const map = new Map<string, CollectionItem[]>();
    const rootList: CollectionItem[] = [];
    for (const col of visibleCollections) {
      if (col.parentId && colIdSet.has(col.parentId) && col.parentId !== col.id) {
        const arr = map.get(col.parentId) || [];
        arr.push(col);
        map.set(col.parentId, arr);
      } else {
        rootList.push(col);
      }
    }
    return { roots: rootList, childrenByParent: map };
  }, [visibleCollections, colIdSet]);

  const selectedPath = useMemo(
    () => getFolderPathLabel(value, collections, rootLabel || spaceName),
    [value, collections, rootLabel, spaceName]
  );

  const toggleExpand = (id: string) => {
    setExpanded((prev) => ({
      ...prev,
      [id]: prev[id] === undefined ? false : !prev[id],
    }));
  };

  const renderNode = (col: CollectionItem, depth: number) => {
    const kids = childrenByParent.get(col.id) || [];
    const hasKids = kids.length > 0;
    const isExpanded = expanded[col.id] !== undefined ? expanded[col.id] : true;
    const isSelected = value === col.id;
    const isDisabled = disabledSet.has(col.id);
    const resolved = resolveCollectionVisibility(
      spaceVisibility,
      collections,
      col,
      spaceName,
      spaceSharedWithUids
    );
    const VisIcon =
      resolved.visibility === 'public'
        ? Globe
        : resolved.visibility === 'shared'
        ? Users
        : Lock;

    return (
      <div key={col.id} role="treeitem" aria-selected={isSelected} aria-expanded={hasKids ? isExpanded : undefined}>
        <div
          style={{ paddingLeft: `${depth * 14 + 4}px` }}
          className={`flex items-center gap-1 pr-2 py-1 rounded-lg transition-colors ${
            isSelected
              ? 'bg-rose-50/90 dark:bg-[#FF2469]/15 text-zinc-900 dark:text-white'
              : isDisabled
              ? 'opacity-45 text-zinc-400'
              : 'hover:bg-zinc-100/80 dark:hover:bg-white/[0.06] text-zinc-700 dark:text-zinc-200'
          }`}
        >
          {hasKids ? (
            <button
              type="button"
              onClick={() => toggleExpand(col.id)}
              aria-label={isExpanded ? `Collapse ${col.title}` : `Expand ${col.title}`}
              className="w-5 h-5 rounded flex items-center justify-center text-zinc-400 hover:text-zinc-900 dark:hover:text-white cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF2469]/45"
            >
              {isExpanded ? (
                <ChevronDown className="w-3 h-3" />
              ) : (
                <ChevronRight className="w-3 h-3" />
              )}
            </button>
          ) : (
            <span className="w-5 shrink-0" />
          )}

          <button
            type="button"
            disabled={isDisabled}
            onClick={() => onChange(col.id)}
            title={
              isDisabled
                ? 'Cannot move a folder into itself or its subfolder'
                : col.title
            }
            className="flex-1 min-w-0 flex items-center justify-between gap-2 py-0.5 text-left text-xs cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF2469]/45 rounded"
          >
            <span className="flex items-center gap-1.5 min-w-0">
              {col.kind === 'page' ? (
                <FileText className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
              ) : hasKids && isExpanded ? (
                <FolderOpen
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isSelected ? 'text-[#FF2469]' : 'text-zinc-400'
                  }`}
                />
              ) : (
                <Folder
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isSelected ? 'text-[#FF2469]' : 'text-zinc-400'
                  }`}
                />
              )}
              <span className={`truncate ${isSelected ? 'font-semibold' : 'font-medium'}`}>
                {col.title}
              </span>
            </span>

            <span className="flex items-center gap-1.5 shrink-0">
              <VisIcon
                aria-hidden="true"
                className={`w-2.5 h-2.5 ${
                  resolved.visibility === 'public' ? 'text-[#FF2469]' : 'text-zinc-400'
                }`}
              />
              {isSelected && <Check className="w-3.5 h-3.5 text-[#FF2469]" />}
            </span>
          </button>
        </div>

        {hasKids && isExpanded && (
          <div role="group" className="space-y-0.5 mt-0.5">
            {kids.map((kid) => renderNode(kid, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="rounded-xl border border-zinc-200 dark:border-white/12 bg-zinc-50/50 dark:bg-[#0D0D10] overflow-hidden">
      <div
        role="tree"
        aria-label={ariaLabel}
        className={`${maxHeightClass} overflow-y-auto saasto-scrollbar p-1.5 space-y-0.5`}
      >
        {allowRoot && (
          <div role="treeitem" aria-selected={value === ''}>
            <button
              type="button"
              onClick={() => onChange('')}
              className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF2469]/45 ${
                value === ''
                  ? 'bg-rose-50/90 dark:bg-[#FF2469]/15 text-zinc-900 dark:text-white font-semibold'
                  : 'text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100/80 dark:hover:bg-white/[0.06]'
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <FolderOpen
                  className={`w-3.5 h-3.5 shrink-0 ${
                    value === '' ? 'text-[#FF2469]' : 'text-zinc-400'
                  }`}
                />
                <span className="truncate">{rootLabel || `${spaceName} (Root)`}</span>
              </span>
              {value === '' && <Check className="w-3.5 h-3.5 text-[#FF2469] shrink-0" />}
            </button>
          </div>
        )}

        {roots.map((r) => renderNode(r, allowRoot ? 1 : 0))}

        {!allowRoot && roots.length === 0 && (
          <div className="py-5 px-3 text-center text-xs text-zinc-400">
            No folders yet. Create a folder first.
          </div>
        )}
      </div>

      <div className="px-3 py-1.5 border-t border-zinc-200/80 dark:border-white/10 bg-white dark:bg-[#080808] flex items-center gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400 min-w-0">
        <span className="shrink-0">Destination:</span>
        <span className="font-medium text-zinc-900 dark:text-zinc-100 truncate">
          {selectedPath}
        </span>
      </div>
    </div>
  );
}

interface FolderTreePickerDialogProps {
  open: boolean;
  title: string;
  description?: string;
  confirmLabel?: string;
  collections: CollectionItem[];
  spaceName?: string;
  spaceVisibility?: SpaceVisibility;
  spaceSharedWithUids?: string[];
  initialValue?: string;
  disabledIds?: string[];
  allowRoot?: boolean;
  rootLabel?: string;
  onClose: () => void;
  onConfirm: (destinationFolderId: string) => Promise<void> | void;
}

export function FolderTreePickerDialog({
  open,
  title,
  description,
  confirmLabel = 'Move here',
  collections,
  spaceName = 'Space Root',
  spaceVisibility = 'private',
  spaceSharedWithUids = [],
  initialValue = '',
  disabledIds = [],
  allowRoot = true,
  rootLabel,
  onClose,
  onConfirm,
}: FolderTreePickerDialogProps) {
  const [selectedId, setSelectedId] = useState(initialValue);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [doneMsg, setDoneMsg] = useState('');

  useEffect(() => {
    if (!open) return;
    setSelectedId(initialValue);
    setSubmitting(false);
    setError('');
    setDoneMsg('');
  }, [open, initialValue]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, submitting, onClose]);

  if (!open) return null;

  const isDisabledTarget = Boolean(selectedId && disabledIds.includes(selectedId));

  const handleConfirm = async () => {
    if (isDisabledTarget) {
      setError('Choose a different destination folder.');
      return;
    }
    setError('');
    setDoneMsg('');
    setSubmitting(true);
    try {
      await onConfirm(selectedId);
      setDoneMsg('Updated.');
      window.setTimeout(() => {
        onClose();
      }, 220);
    } catch (err) {
      setError(toUserFacingError(err, 'Action failed. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/60 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="w-full max-w-md rounded-2xl border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0B0B0F] shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
        <div className="px-5 py-3.5 border-b border-zinc-100 dark:border-white/10 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-white truncate">
              {title}
            </h2>
            {description && (
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">{description}</p>
            )}
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close folder picker"
            className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 cursor-pointer shrink-0 disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 overflow-y-auto saasto-scrollbar">
          <FolderTreePicker
            collections={collections}
            spaceName={spaceName}
            spaceVisibility={spaceVisibility}
            spaceSharedWithUids={spaceSharedWithUids}
            value={selectedId}
            onChange={(id) => {
              setSelectedId(id);
              if (error) setError('');
            }}
            disabledIds={disabledIds}
            allowRoot={allowRoot}
            rootLabel={rootLabel}
            ariaLabel={title}
            maxHeightClass="max-h-72"
          />

          {error && (
            <p className="text-xs text-rose-600 dark:text-rose-400" role="alert">
              {error}
            </p>
          )}
          {doneMsg && (
            <p className="text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
              <Check className="w-3.5 h-3.5" />
              <span>{doneMsg}</span>
            </p>
          )}
        </div>

        <div className="px-5 py-3 border-t border-zinc-100 dark:border-white/10 bg-zinc-50/50 dark:bg-[#08080B] flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="h-8 px-3 rounded-lg border border-zinc-200 dark:border-white/15 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/8 cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={submitting || isDisabledTarget || (!allowRoot && !selectedId)}
            onClick={() => void handleConfirm()}
            className="h-8 px-4 rounded-lg bg-[#FF2469] text-white text-xs font-semibold hover:bg-[#E11D58] disabled:opacity-45 inline-flex items-center gap-1.5 cursor-pointer"
          >
            {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{confirmLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
