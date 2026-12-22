import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Check,
  FileText,
  Folder,
  FolderPlus,
  Globe,
  Loader2,
  Lock,
  Plus,
  X,
} from 'lucide-react';
import { lookupInvite } from '../services/wishloopService';
import { toUserFacingError } from '../utils/safeErrors.ts';
import type {
  CollectionItem,
  CollectionKind,
  SpaceInvite,
  SpaceVisibility,
} from '../types/wishloop';
import type { ShareablePerson } from './VisibilityControl';
import { getParentPathConstraint } from '../utils/visibility';
import { FolderTreePicker, getFolderPathLabel } from './ui/FolderTreePicker';

export interface StarterFolderInput {
  tempId: string;
  title: string;
  parentId: string;
  kind: CollectionKind;
}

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

function FolderTreeDropdown({
  collections,
  spaceName,
  spaceVisibility,
  value,
  onChange,
  rootLabel,
  ariaLabel,
  includePages = false,
}: {
  collections: CollectionItem[];
  spaceName: string;
  spaceVisibility: SpaceVisibility;
  value: string;
  onChange: (nextId: string) => void;
  rootLabel?: string;
  ariaLabel: string;
  includePages?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const selected = collections.find((c) => c.id === value);
  const labelText = value
    ? getFolderPathLabel(value, collections, rootLabel || spaceName)
    : rootLabel || `${spaceName} (Root)`;

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={ariaLabel}
        className="w-full h-9 px-3 rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0D0D10] text-xs text-zinc-900 dark:text-zinc-100 hover:border-zinc-300 dark:hover:border-white/25 focus:outline-none focus:border-[#FF2469] flex items-center justify-between gap-2 cursor-pointer"
      >
        <span className="inline-flex items-center gap-2 min-w-0">
          {selected?.kind === 'page' ? (
            <FileText className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
          ) : (
            <Folder className="w-3.5 h-3.5 text-[#FF2469] shrink-0" />
          )}
          <span className="truncate font-medium">{labelText}</span>
        </span>
      </button>

      {open && (
        <div className="absolute left-0 right-0 top-full mt-1.5 z-50 rounded-xl border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0E0E13] shadow-2xl p-1.5">
          <FolderTreePicker
            collections={collections}
            spaceName={spaceName}
            spaceVisibility={spaceVisibility}
            value={value}
            onChange={(nextId) => {
              onChange(nextId);
              setOpen(false);
            }}
            allowRoot
            includePages={includePages}
            rootLabel={rootLabel || `${spaceName} (Root)`}
            ariaLabel={ariaLabel}
            maxHeightClass="max-h-48"
          />
        </div>
      )}
    </div>
  );
}

export type UniversalCreateTab = 'folder' | 'page' | 'space' | 'link';

export function CreateSpaceModal({
  open,
  onClose,
  onCreate,
  collections = [],
  spaceName = 'Space',
  spaceVisibility = 'private',
  availableUsers = [],
  defaultParentId = '',
  defaultTab = 'folder',
  canEditInSpace = true,
  onCreateCollection,
  onQuickAddLink,
}: {
  open: boolean;
  onClose: () => void;
  onCreate: (payload: {
    name: string;
    description: string;
    visibility: SpaceVisibility;
    starterFolders?: StarterFolderInput[];
  }) => Promise<void>;
  collections?: CollectionItem[];
  spaceName?: string;
  spaceVisibility?: SpaceVisibility;
  availableUsers?: ShareablePerson[];
  defaultParentId?: string;
  defaultTab?: UniversalCreateTab;
  canEditInSpace?: boolean;
  onCreateCollection?: (payload: {
    title: string;
    occasion: string;
    description: string;
    visibility: SpaceVisibility;
    parentId?: string;
    kind?: CollectionKind;
    sharedWithUids?: string[];
    widenParents?: boolean;
  }) => Promise<void>;
  onQuickAddLink?: () => void;
}) {
  const supportsUnified = Boolean(onCreateCollection);
  const [tab, setTab] = useState<UniversalCreateTab>(supportsUnified ? defaultTab : 'space');
  const [name, setName] = useState('');
  const [occasion, setOccasion] = useState('');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<SpaceVisibility>('private');
  const [parentId, setParentId] = useState(defaultParentId);
  const [sharedWithUids, setSharedWithUids] = useState<string[]>([]);
  const [widenParents, setWidenParents] = useState(true);
  const [showMore, setShowMore] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setTab(
      supportsUnified && canEditInSpace
        ? defaultTab === 'link' && !onQuickAddLink
          ? 'folder'
          : defaultTab
        : 'space'
    );
    setName('');
    setOccasion('');
    setDescription('');
    setVisibility(spaceVisibility === 'private' ? 'private' : 'private');
    setParentId(defaultParentId);
    setSharedWithUids([]);
    setWidenParents(true);
    setShowMore(false);
    setError('');
  }, [open, supportsUnified, canEditInSpace, defaultTab, defaultParentId, spaceVisibility, onQuickAddLink]);

  if (!open) return null;

  const isCollectionTab = tab === 'folder' || tab === 'page';

  const parentConstraint = getParentPathConstraint(
    spaceVisibility,
    collections,
    parentId,
    visibility,
    visibility === 'shared' ? sharedWithUids : [],
    spaceName
  );

  const toggleUser = (uid: string) => {
    setSharedWithUids((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError(`${tab === 'space' ? 'Space' : tab === 'page' ? 'Page' : 'Folder'} name is required.`);
      return;
    }
    setSaving(true);
    setError('');
    try {
      if (isCollectionTab && onCreateCollection) {
        const finalVis: SpaceVisibility =
          visibility === 'public'
            ? 'public'
            : sharedWithUids.length > 0
            ? 'shared'
            : 'private';
        await onCreateCollection({
          title: name.trim(),
          occasion: occasion.trim(),
          description: description.trim(),
          visibility: finalVis,
          parentId,
          kind: tab,
          sharedWithUids: finalVis === 'shared' ? sharedWithUids : [],
          widenParents: parentConstraint.needsWiden ? widenParents : false,
        });
      } else {
        await onCreate({
          name: name.trim(),
          description: description.trim(),
          visibility,
        });
      }
      setName('');
      setOccasion('');
      setDescription('');
      setSharedWithUids([]);
      onClose();
    } catch (err) {
      setError(toUserFacingError(err, `Failed to create ${tab}.`));
    } finally {
      setSaving(false);
    }
  };

  const tabs: { id: UniversalCreateTab; label: string; icon: typeof Folder }[] = [
    ...(supportsUnified && canEditInSpace
      ? [
          { id: 'folder' as const, label: 'Folder', icon: Folder },
          { id: 'page' as const, label: 'Page', icon: FileText },
        ]
      : []),
    { id: 'space' as const, label: 'Space', icon: FolderPlus },
    ...(onQuickAddLink && canEditInSpace
      ? [{ id: 'link' as const, label: 'Link', icon: Plus }]
      : []),
  ];

  const heading =
    tab === 'space' ? 'Create Space' : tab === 'page' ? 'Create Page' : 'Create Folder';

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-[2px] p-4 overflow-y-auto"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={heading}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/15 rounded-2xl shadow-2xl my-auto overflow-visible"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-zinc-200 dark:border-white/10">
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">
            {tabs.length > 1 ? 'Create' : heading}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded-lg text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Universal Type Selector */}
          {tabs.length > 1 && (
            <div className="grid grid-flow-col auto-cols-fr gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-white/8">
              {tabs.map((item) => {
                const Icon = item.icon;
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (item.id === 'link' && onQuickAddLink) {
                        onClose();
                        onQuickAddLink();
                        return;
                      }
                      setTab(item.id);
                      setError('');
                    }}
                    className={`h-8 px-2 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-white dark:bg-[#14141A] text-zinc-900 dark:text-white shadow-xs'
                        : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                    }`}
                  >
                    <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-[#FF2469]' : ''}`} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Name */}
          <div className="space-y-1">
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              {tab === 'space' ? 'Space Name *' : tab === 'page' ? 'Page Name *' : 'Folder Name *'}
            </label>
            <input
              type="text"
              autoFocus
              required
              maxLength={tab === 'space' ? 120 : 100}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={
                tab === 'space'
                  ? 'e.g., Apartment Move, Family Gifts'
                  : tab === 'page'
                  ? 'e.g., Desk Specs, Notes'
                  : 'e.g., Lighting, Desk Gear'
              }
              className="w-full h-9 px-3 text-xs rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0D0D10] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#FF2469]/30 focus:border-[#FF2469]"
            />
          </div>

          {/* Collapsible Dropdown Tree Structure for Parent Location */}
          {isCollectionTab && (
            <div className="space-y-1">
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Inside Folder
              </label>
              <FolderTreeDropdown
                collections={collections}
                spaceName={spaceName}
                spaceVisibility={spaceVisibility}
                value={parentId}
                onChange={setParentId}
                includePages={tab === 'page'}
                rootLabel={`${spaceName} (Root)`}
                ariaLabel="Choose parent folder"
              />
            </div>
          )}

          {/* Visibility */}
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
            {isCollectionTab && parentConstraint.needsWiden && (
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
                  Make parent ({parentConstraint.blockedLabel || 'parent'}) {visibility} too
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

          {/* Quiet Collapsible More Options */}
          <div className="pt-1 border-t border-zinc-100 dark:border-white/8">
            <button
              type="button"
              onClick={() => setShowMore((v) => !v)}
              className="w-full py-1 text-left text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
            >
              {showMore ? 'Hide options' : 'More options'}
            </button>

            {showMore && (
              <div className="pt-2.5 space-y-3">
                {isCollectionTab && (
                  <div className="space-y-1">
                    <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
                      Occasion
                    </label>
                    <input
                      type="text"
                      maxLength={80}
                      value={occasion}
                      onChange={(e) => setOccasion(e.target.value)}
                      placeholder="Optional tag"
                      className="w-full h-8 px-2.5 text-xs rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0D0D10] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-[#FF2469]"
                    />
                  </div>
                )}

                <div className="space-y-1">
                  <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
                    {tab === 'space' ? 'Description' : 'Notes'}
                  </label>
                  <textarea
                    rows={2}
                    maxLength={tab === 'space' ? 400 : 300}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Optional note..."
                    className="w-full p-2.5 text-xs rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0D0D10] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-[#FF2469]"
                  />
                </div>

                {isCollectionTab && visibility !== 'public' && availableUsers.length > 0 && (
                  <div className="space-y-1.5 p-2.5 rounded-xl border border-zinc-200/80 dark:border-white/10 bg-zinc-50/70 dark:bg-[#0D0D10]">
                    <div className="flex items-center justify-between text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
                      <span>
                        {sharedWithUids.length === 0
                          ? 'Share with specific people'
                          : `Sharing with ${sharedWithUids.length} ${sharedWithUids.length === 1 ? 'person' : 'people'}`}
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
                    <div className="max-h-28 overflow-y-auto saasto-scrollbar space-y-1">
                      {availableUsers.map((person) => {
                        const checked = sharedWithUids.includes(person.uid);
                        return (
                          <button
                            key={person.uid}
                            type="button"
                            onClick={() => toggleUser(person.uid)}
                            className={`w-full flex items-center justify-between gap-2 px-2 py-1 rounded-lg text-xs cursor-pointer transition-colors ${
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
              </div>
            )}
          </div>

          {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-3.5 text-xs font-medium rounded-lg border border-zinc-200 dark:border-white/15 text-zinc-700 dark:text-zinc-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="h-9 px-4 text-xs font-semibold rounded-lg bg-[#FF2469] text-white hover:bg-[#E11D58] disabled:opacity-50 inline-flex items-center gap-2 cursor-pointer"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Create {tab === 'space' ? 'Space' : tab === 'page' ? 'Page' : 'Folder'}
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
  const [showMore, setShowMore] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setKind(defaultKind);
    setParentId(defaultParentId);
    setVisibility(defaultVisibility);
    setSharedWithUids([]);
    setWidenParents(true);
    setShowMore(false);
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
      setError(toUserFacingError(err, 'Could not create folder.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-[2px] p-4 overflow-y-auto"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`New ${kind === 'page' ? 'Page' : 'Folder'}`}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/15 rounded-2xl shadow-2xl my-auto overflow-visible"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-zinc-200 dark:border-white/10">
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">
            New {kind === 'page' ? 'Page' : 'Folder'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded-lg text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-white/8">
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
                  className={`h-8 flex items-center justify-center gap-1.5 px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-white dark:bg-[#14141A] text-zinc-900 dark:text-white shadow-xs'
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 ${active ? 'text-[#FF2469]' : ''}`} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              {kind === 'page' ? 'Page Name *' : 'Folder Name *'}
            </label>
            <input
              type="text"
              autoFocus
              required
              maxLength={100}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={kind === 'page' ? 'e.g., Desk Specs, Shortlist Notes' : 'e.g., Lighting, Desk Gear'}
              className="w-full h-9 px-3 text-xs rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0D0D10] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#FF2469]/30 focus:border-[#FF2469]"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Inside Folder
            </label>
            <FolderTreeDropdown
              collections={collections}
              spaceName={spaceName}
              spaceVisibility={spaceVisibility}
              value={parentId}
              onChange={setParentId}
              includePages={kind === 'page'}
              rootLabel={`${spaceName} (Root)`}
              ariaLabel="Choose parent folder"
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

          <div className="pt-1 border-t border-zinc-100 dark:border-white/8">
            <button
              type="button"
              onClick={() => setShowMore((v) => !v)}
              className="w-full py-1 text-left text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
            >
              {showMore ? 'Hide options' : 'More options'}
            </button>

            {showMore && (
              <div className="pt-2.5 space-y-3">
                <div className="space-y-1">
                  <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
                    Occasion
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={occasion}
                    onChange={(e) => setOccasion(e.target.value)}
                    placeholder="Optional tag"
                    className="w-full h-8 px-2.5 text-xs rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0D0D10] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-[#FF2469]"
                  />
                </div>

                {visibility !== 'public' && availableUsers.length > 0 && (
                  <div className="space-y-1.5 p-2.5 rounded-xl border border-zinc-200/80 dark:border-white/10 bg-zinc-50/70 dark:bg-[#0D0D10]">
                    <div className="flex items-center justify-between text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
                      <span>
                        {sharedWithUids.length === 0
                          ? 'Optionally share with people'
                          : `Sharing with ${sharedWithUids.length} ${sharedWithUids.length === 1 ? 'person' : 'people'}`}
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
                    <div className="max-h-28 overflow-y-auto saasto-scrollbar space-y-1">
                      {availableUsers.map((person) => {
                        const checked = sharedWithUids.includes(person.uid);
                        return (
                          <button
                            key={person.uid}
                            type="button"
                            onClick={() => toggleUser(person.uid)}
                            className={`w-full flex items-center justify-between gap-2 px-2 py-1 rounded-lg text-xs cursor-pointer transition-colors ${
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

                <div className="space-y-1">
                  <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
                    Notes
                  </label>
                  <input
                    type="text"
                    maxLength={300}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Optional note"
                    className="w-full h-8 px-2.5 text-xs rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0D0D10] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-[#FF2469]"
                  />
                </div>
              </div>
            )}
          </div>

          {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-3.5 text-xs font-medium rounded-lg border border-zinc-200 dark:border-white/15 text-zinc-700 dark:text-zinc-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="h-9 px-4 text-xs font-semibold rounded-lg bg-[#FF2469] text-white hover:bg-[#E11D58] disabled:opacity-50 inline-flex items-center gap-2 cursor-pointer"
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
        setError('This invite is restricted to a different email address.');
      } else {
        setPreview(inv);
      }
    } catch (err) {
      setError(toUserFacingError(err, 'Unable to verify invite code.'));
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
      setError(toUserFacingError(err, 'Could not join space.'));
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
