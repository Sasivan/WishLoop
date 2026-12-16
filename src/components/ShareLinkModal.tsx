import { useEffect, useState, type FormEvent } from 'react';
import { Folder, Globe, Loader2, Plus, Trash2, Users, X } from 'lucide-react';
import { extractUrlMetadata } from '../services/wishloopService';
import type { CollectionItem, LoopNode, NodeType, SpaceMember } from '../types/wishloop';
import { NODE_TYPE_LABELS } from '../types/wishloop';
import { CustomSelect } from './ui/CustomSelect';

interface ShareLinkModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  nodeType: NodeType;
  parentNode: LoopNode | null;
  editingNode?: LoopNode | null;
  collections: CollectionItem[];
  members: SpaceMember[];
  defaultCollectionId: string;
  onClose: () => void;
  onSubmit: (payload: {
    title: string;
    url: string;
    source: string;
    imageUrl: string;
    price: string;
    currency: string;
    notes: string;
    specs: Record<string, string>;
    collectionId: string;
    reminderAt: string;
    needsResponseFrom: string;
  }) => Promise<void>;
}

export function ShareLinkModal({
  open,
  mode,
  nodeType,
  parentNode,
  editingNode,
  collections,
  members,
  defaultCollectionId,
  onClose,
  onSubmit,
}: ShareLinkModalProps) {
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [source, setSource] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [price, setPrice] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [notes, setNotes] = useState('');
  const [collectionId, setCollectionId] = useState(defaultCollectionId);
  const [reminderAt, setReminderAt] = useState('');
  const [needsResponseFrom, setNeedsResponseFrom] = useState('');
  const [specRows, setSpecRows] = useState<{ key: string; value: string }[]>([]);

  const [extracting, setExtracting] = useState(false);
  const [extractNotice, setExtractNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    setExtractNotice('');
    if (mode === 'edit' && editingNode) {
      setUrl(editingNode.url);
      setTitle(editingNode.title);
      setSource(editingNode.source);
      setImageUrl(editingNode.imageUrl);
      setPrice(editingNode.price);
      setCurrency(editingNode.currency || 'USD');
      setNotes(editingNode.notes);
      setCollectionId(editingNode.collectionId);
      setReminderAt(editingNode.reminderAt);
      setNeedsResponseFrom(editingNode.needsResponseFrom);
      setSpecRows(
        Object.entries(editingNode.specs || {}).map(([key, value]) => ({ key, value }))
      );
    } else {
      setUrl('');
      setTitle('');
      setSource('');
      setImageUrl('');
      setPrice('');
      setCurrency('USD');
      setNotes('');
      setCollectionId(parentNode ? parentNode.collectionId : defaultCollectionId);
      setReminderAt('');
      setNeedsResponseFrom('');
      setSpecRows([]);
    }
  }, [open, mode, editingNode, parentNode, defaultCollectionId]);

  if (!open) return null;

  const handleExtract = async () => {
    const trimmed = url.trim();
    if (!trimmed) {
      setError('Paste a link first to fetch its title, image, and price.');
      return;
    }
    setError('');
    setExtractNotice('');
    setExtracting(true);
    try {
      const meta = await extractUrlMetadata(trimmed);
      setUrl(meta.url || trimmed);
      if (meta.title && !title.trim()) setTitle(meta.title);
      else if (meta.title) setTitle(meta.title);
      if (meta.source) setSource(meta.source);
      if (meta.imageUrl) setImageUrl(meta.imageUrl);
      if (meta.price) setPrice(meta.price);
      if (meta.currency) setCurrency(meta.currency);
      if (meta.description && !notes.trim()) setNotes(meta.description);
      if (meta.manualRequired) {
        setExtractNotice(meta.reason || 'Automatic preview was limited. Edit the card fields manually below.');
      } else {
        setExtractNotice('Metadata extracted. Review or adjust any field before saving.');
      }
    } catch (err) {
      setExtractNotice(
        err instanceof Error
          ? `${err.message} You can still complete the card manually.`
          : 'Could not reach this link automatically. Enter details manually.'
      );
    } finally {
      setExtracting(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Please enter a title for this item or topic.');
      return;
    }
    setError('');
    setSaving(true);
    try {
      const specs: Record<string, string> = {};
      for (const row of specRows) {
        if (row.key.trim() && row.value.trim()) {
          specs[row.key.trim()] = row.value.trim();
        }
      }
      await onSubmit({
        title: title.trim(),
        url: url.trim(),
        source: source.trim(),
        imageUrl: imageUrl.trim(),
        price: price.trim(),
        currency: price.trim() ? currency.trim() || 'USD' : '',
        notes: notes.trim(),
        specs,
        collectionId,
        reminderAt,
        needsResponseFrom,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save item.');
    } finally {
      setSaving(false);
    }
  };

  const heading =
    mode === 'edit'
      ? `Edit ${NODE_TYPE_LABELS[nodeType]}`
      : nodeType === 'loop'
      ? 'Share Link or Start Loop'
      : `Add ${NODE_TYPE_LABELS[nodeType]}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-[2px] p-4 overflow-y-auto">
      <div className="w-full max-w-2xl bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/15 rounded-2xl shadow-2xl overflow-hidden my-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-200 dark:border-white/10">
          <div>
            <h2 className="text-base font-semibold text-zinc-900 dark:text-white">{heading}</h2>
            {parentNode && mode === 'create' && (
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 truncate max-w-md">
                Inside: {parentNode.title}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 rounded-lg text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[82vh] overflow-y-auto saasto-scrollbar">
          {/* Universal Link Extractor */}
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Link URL {nodeType === 'subtopic' ? '(optional)' : ''}
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Globe className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://example.com/product"
                  className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-zinc-200 dark:border-white/15 bg-zinc-50 dark:bg-[#0D0D10] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#FF2469]/30 focus:border-[#FF2469]"
                />
              </div>
              <button
                type="button"
                onClick={handleExtract}
                disabled={extracting || !url.trim()}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-white/5 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-white/10 disabled:opacity-50 whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 cursor-pointer"
              >
                {extracting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {extracting ? 'Fetching...' : 'Fetch Preview'}
              </button>
            </div>
            {extractNotice && (
              <p className="text-xs text-zinc-600 dark:text-zinc-400">{extractNotice}</p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2 space-y-1.5">
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Title *
              </label>
              <input
                type="text"
                required
                maxLength={200}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  nodeType === 'subtopic'
                    ? 'e.g., Warranty & Return Window'
                    : nodeType === 'variant'
                    ? 'e.g., Graphite · Size B'
                    : 'Item or topic title'
                }
                className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0D0D10] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#FF2469]/30 focus:border-[#FF2469]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Source / Store
              </label>
              <input
                type="text"
                maxLength={120}
                value={source}
                onChange={(e) => setSource(e.target.value)}
                placeholder="e.g., store.hermanmiller.com"
                className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0D0D10] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#FF2469]/30 focus:border-[#FF2469]"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2 space-y-1.5">
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Price
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  placeholder="249.00"
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0D0D10] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#FF2469]/30 focus:border-[#FF2469]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Currency
                </label>
                <input
                  type="text"
                  maxLength={12}
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value.toUpperCase())}
                  placeholder="USD"
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0D0D10] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#FF2469]/30 focus:border-[#FF2469]"
                />
              </div>
            </div>

            <div className="sm:col-span-2 space-y-1.5">
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Image URL (optional)
              </label>
              <input
                type="text"
                maxLength={1000}
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="https://... (auto-filled when available)"
                className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0D0D10] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#FF2469]/30 focus:border-[#FF2469]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Collection
              </label>
              <CustomSelect
                ariaLabel="Select collection"
                value={collectionId}
                fullWidth
                size="md"
                icon={<Folder className="w-3.5 h-3.5" />}
                options={[
                  { value: '', label: 'Uncategorized' },
                  ...collections.map((c) => ({
                    value: c.id,
                    label: c.title,
                    description: c.occasion || undefined,
                  })),
                ]}
                onChange={setCollectionId}
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Reminder Date
              </label>
              <input
                type="date"
                value={reminderAt}
                onChange={(e) => setReminderAt(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0D0D10] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#FF2469]/30 focus:border-[#FF2469]"
              />
            </div>

            <div className="sm:col-span-2 space-y-1.5">
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Request Input From
              </label>
              <CustomSelect
                ariaLabel="Request input from"
                value={needsResponseFrom}
                fullWidth
                size="md"
                icon={<Users className="w-3.5 h-3.5" />}
                options={[
                  { value: '', label: 'No specific request' },
                  { value: 'all', label: 'Everyone in this Space' },
                  ...members.map((m) => ({
                    value: m.uid,
                    label: m.displayName,
                    description: m.role,
                  })),
                ]}
                onChange={setNeedsResponseFrom}
              />
            </div>

            <div className="sm:col-span-2 space-y-1.5">
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Notes / Context
              </label>
              <textarea
                rows={2}
                maxLength={2000}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Why are we considering this option? Key pros, tradeoffs, or fit notes."
                className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0D0D10] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#FF2469]/30 focus:border-[#FF2469]"
              />
            </div>

            {/* Key Specs for Comparison View */}
            <div className="sm:col-span-2 space-y-2 pt-2 border-t border-zinc-200 dark:border-white/10">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Specifications for Comparison View (optional, up to 10)
                </label>
                {specRows.length < 10 && (
                  <button
                    type="button"
                    onClick={() => setSpecRows([...specRows, { key: '', value: '' }])}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#E11D58] dark:text-[#FF4081] hover:underline cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add spec
                  </button>
                )}
              </div>
              {specRows.map((row, idx) => (
                <div key={idx} className="flex gap-2 items-center">
                  <input
                    type="text"
                    maxLength={40}
                    value={row.key}
                    onChange={(e) => {
                      const next = [...specRows];
                      next[idx] = { ...next[idx], key: e.target.value };
                      setSpecRows(next);
                    }}
                    placeholder="Attribute (e.g., Color, Size)"
                    className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0D0D10] text-zinc-900 dark:text-zinc-100"
                  />
                  <input
                    type="text"
                    maxLength={120}
                    value={row.value}
                    onChange={(e) => {
                      const next = [...specRows];
                      next[idx] = { ...next[idx], value: e.target.value };
                      setSpecRows(next);
                    }}
                    placeholder="Value (e.g., Walnut, Medium)"
                    className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0D0D10] text-zinc-900 dark:text-zinc-100"
                  />
                  <button
                    type="button"
                    onClick={() => setSpecRows(specRows.filter((_, i) => i !== idx))}
                    aria-label="Remove spec"
                    className="p-1.5 text-zinc-400 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {error && (
            <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">{error}</p>
          )}

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-zinc-200 dark:border-white/10">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-zinc-200 dark:border-white/15 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-white/5 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#FF2469] text-white hover:bg-[#E11D58] disabled:opacity-50 inline-flex items-center gap-2 cursor-pointer"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {mode === 'edit' ? 'Save Changes' : 'Save to Space'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
