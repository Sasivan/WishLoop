import { useEffect, useRef, useState, type ChangeEvent, type ClipboardEvent, type DragEvent, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Folder,
  Globe,
  ImagePlus,
  Loader2,
  Plus,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { extractUrlMetadata, uploadMediaFile } from '../services/wishloopService';
import type { CollectionItem, LoopNode, NodeType, SpaceMember } from '../types/wishloop';
import { NODE_TYPE_LABELS } from '../types/wishloop';
import {
  extractDomain,
  extractFirstHttpUrl,
  formatPriceDisplay,
  sanitizeExternalHref,
} from '../utils/urlSafety';
import { SmartImage } from './SmartImage';
import { CustomSelect } from './ui/CustomSelect';
import { IconButton } from './ui/WorkspacePrimitives';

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
  const [step, setStep] = useState<'details' | 'verify'>('details');
  const [showMore, setShowMore] = useState(false);

  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [source, setSource] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [price, setPrice] = useState('');
  const [currency, setCurrency] = useState('INR');
  const [notes, setNotes] = useState('');
  const [collectionId, setCollectionId] = useState(defaultCollectionId);
  const [reminderAt, setReminderAt] = useState('');
  const [needsResponseFrom, setNeedsResponseFrom] = useState('');
  const [specRows, setSpecRows] = useState<{ key: string; value: string }[]>([]);

  const [extracting, setExtracting] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [imageCandidates, setImageCandidates] = useState<string[]>([]);
  const [extractionMethod, setExtractionMethod] = useState('');
  const [previewSource, setPreviewSource] = useState<'live' | 'oembed' | 'slug' | 'blocked' | null>(null);
  const [extractNotice, setExtractNotice] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const lastFetchedRef = useRef('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setStep('details');
    setError('');
    setExtractNotice('');
    setPreviewSource(null);
    setExtractionMethod('');
    setImageCandidates([]);
    setUploadingMedia(false);
    setDragActive(false);
    setCopiedLink(false);
    lastFetchedRef.current = '';

    if (mode === 'edit' && editingNode) {
      setUrl(editingNode.url);
      setTitle(editingNode.title);
      setSource(editingNode.source);
      setImageUrl(editingNode.imageUrl);
      setPrice(editingNode.price);
      setCurrency(editingNode.currency || 'INR');
      setNotes(editingNode.notes);
      setCollectionId(editingNode.collectionId);
      setReminderAt(editingNode.reminderAt);
      setNeedsResponseFrom(editingNode.needsResponseFrom);
      const specs = Object.entries(editingNode.specs || {}).map(([key, value]) => ({ key, value }));
      setSpecRows(specs);
      setShowMore(Boolean(editingNode.notes || editingNode.reminderAt || editingNode.needsResponseFrom || specs.length));
    } else {
      setUrl('');
      setTitle('');
      setSource('');
      setImageUrl('');
      setPrice('');
      setCurrency('INR');
      setNotes('');
      setCollectionId(parentNode ? parentNode.collectionId : defaultCollectionId);
      setReminderAt('');
      setNeedsResponseFrom('');
      setSpecRows([]);
      setShowMore(false);
    }
  }, [open, mode, editingNode, parentNode, defaultCollectionId]);

  useEffect(() => {
    if (!open) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [open, onClose]);

  if (!open) return null;

  const runExtract = async (rawInput: string) => {
    const cleaned = extractFirstHttpUrl(rawInput);
    if (!cleaned || !/^https?:\/\//i.test(cleaned)) {
      setError('Paste a valid website link (for example https://amzn.in/... or flipkart.com/...).');
      return;
    }
    setUrl(cleaned);
    setError('');
    setExtractNotice('');
    setExtracting(true);
    lastFetchedRef.current = cleaned;

    try {
      const meta = await extractUrlMetadata(cleaned, title.trim() || undefined);
      if (meta.url) setUrl(meta.url);
      if (meta.title) setTitle(meta.title);
      if (meta.source) setSource(meta.source);
      const candidates = Array.isArray(meta.imageCandidates)
        ? meta.imageCandidates.filter((u): u is string => Boolean(u))
        : meta.imageUrl
        ? [meta.imageUrl]
        : [];
      setImageCandidates(candidates);
      if (meta.imageUrl) {
        setImageUrl(meta.imageUrl);
      } else if (candidates[0]) {
        setImageUrl(candidates[0]);
      }
      if (meta.price) setPrice(meta.price);
      if (meta.currency) setCurrency(meta.currency);
      if (meta.description && !notes.trim()) setNotes(meta.description);
      if (meta.extractionMethod) setExtractionMethod(meta.extractionMethod);

      const pSource = meta.previewSource || (meta.ok ? 'live' : 'blocked');
      setPreviewSource(pSource);
      if (meta.reason) {
        setExtractNotice(meta.reason);
      } else if (pSource === 'oembed' || pSource === 'live') {
        setExtractNotice('Preview ready.');
      }
    } catch (err) {
      setPreviewSource('blocked');
      setExtractionMethod('');
      setExtractNotice(
        err instanceof Error
          ? `${err.message} You can still fill in details or upload media manually.`
          : 'Could not reach this link automatically. Enter details or upload media manually.'
      );
    } finally {
      setExtracting(false);
    }
  };

  const handleMediaFile = async (file: File | undefined) => {
    if (!file) return;
    const allowedTypes = new Set([
      'image/png',
      'image/jpeg',
      'image/webp',
      'image/gif',
      'image/avif',
      'video/mp4',
      'video/webm',
    ]);
    if (!allowedTypes.has(file.type.toLowerCase())) {
      setError('Supported media formats: PNG, JPG, WebP, GIF, AVIF images or MP4, WebM videos.');
      return;
    }
    setError('');
    setUploadingMedia(true);
    try {
      const uploaded = await uploadMediaFile(file);
      setImageUrl(uploaded.url);
      setImageCandidates((prev) =>
        prev.includes(uploaded.url) ? prev : [uploaded.url, ...prev].slice(0, 8)
      );
      setExtractionMethod(`Uploaded local ${uploaded.mediaKind} (${uploaded.mimeType})`);
      setExtractNotice(`${uploaded.mediaKind === 'video' ? 'Video' : 'Image'} uploaded and attached.`);
      if (!previewSource) setPreviewSource('live');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload media file.');
    } finally {
      setUploadingMedia(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    void handleMediaFile(e.target.files?.[0]);
  };

  const handleDropMedia = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) {
      void handleMediaFile(file);
    }
  };

  const handlePasteUrl = (e: ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData?.getData('text') || '';
    const extracted = extractFirstHttpUrl(pasted);
    if (extracted && /^https?:\/\/[^/\s]+\.[^/\s]+/i.test(extracted) && extracted !== lastFetchedRef.current) {
      e.preventDefault();
      setUrl(extracted);
      void runExtract(extracted);
    }
  };

  const handleSave = async () => {
    if (!title.trim()) {
      setError('Please add a title before saving.');
      setStep('details');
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
        url: extractFirstHttpUrl(url),
        source: source.trim() || extractDomain(extractFirstHttpUrl(url)),
        imageUrl: imageUrl.trim(),
        price: price.trim(),
        currency: price.trim() ? currency.trim().toUpperCase() || 'INR' : '',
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

  const handlePrimarySubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      if (url.trim() && url.trim() !== lastFetchedRef.current) {
        await runExtract(url);
        return;
      }
      setError('Please enter a title or fetch a link preview.');
      return;
    }
    setError('');
    if (mode === 'create' && step === 'details') {
      setStep('verify');
      return;
    }
    await handleSave();
  };

  const safeHref = sanitizeExternalHref(extractFirstHttpUrl(url));
  const selectedCollection = collections.find((c) => c.id === collectionId);
  const displaySource = source.trim() || extractDomain(safeHref) || 'Link';
  const displayPrice = formatPriceDisplay(price, currency);
  const filledSpecs = specRows.filter((r) => r.key.trim() && r.value.trim());

  const handleCopyLink = async () => {
    if (!safeHref) return;
    try {
      await navigator.clipboard.writeText(safeHref);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1600);
    } catch {
      // Clipboard may be blocked
    }
  };

  const heading =
    mode === 'edit'
      ? `Edit ${NODE_TYPE_LABELS[nodeType]}`
      : step === 'verify'
      ? 'Verify & Share'
      : nodeType === 'loop'
      ? 'Add Link'
      : `Add ${NODE_TYPE_LABELS[nodeType]}`;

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
        className="w-full max-w-lg bg-white dark:bg-[#08080A] border border-zinc-200 dark:border-white/15 rounded-2xl shadow-2xl overflow-hidden my-auto"
      >
        {/* Minimal Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-zinc-200 dark:border-white/10">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-white truncate">
              {heading}
            </h2>
            {mode === 'create' ? (
              <div className="flex items-center gap-2 mt-0.5 text-[11px] font-medium">
                <span className={step === 'details' ? 'text-[#FF2469]' : 'text-zinc-400'}>
                  1. Link &amp; details
                </span>
                <span className="text-zinc-300 dark:text-zinc-600">·</span>
                <span className={step === 'verify' ? 'text-[#FF2469]' : 'text-zinc-400'}>
                  2. Verify
                </span>
              </div>
            ) : parentNode ? (
              <p className="text-[11px] text-zinc-400 truncate">Inside: {parentNode.title}</p>
            ) : null}
          </div>
          <IconButton label="Close modal" size="sm" tone="ghost" onClick={onClose}>
            <X className="w-4 h-4" />
          </IconButton>
        </div>

        {/* STEP 1: Minimal Add Form */}
        {step === 'details' && (
          <form
            onSubmit={handlePrimarySubmit}
            className="p-5 space-y-4 max-h-[78vh] overflow-y-auto saasto-scrollbar"
          >
            {/* Paste URL + Auto Fetch */}
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <div className="relative flex-1 min-w-0">
                  <Globe className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    autoFocus={mode === 'create'}
                    value={url}
                    onPaste={handlePasteUrl}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder="Paste any product or web link..."
                    aria-label="Website link URL"
                    className="w-full h-9 pl-8 pr-3 text-xs rounded-lg border border-zinc-200 dark:border-white/15 bg-zinc-50 dark:bg-[#0D0D11] text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-[#FF2469]/25 focus:border-[#FF2469]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void runExtract(url)}
                  disabled={extracting || !url.trim()}
                  className="h-9 px-3.5 text-xs font-medium rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-white/5 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-white/10 disabled:opacity-45 whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {extracting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {extracting ? 'Fetching' : 'Fetch'}
                </button>
              </div>
              {extractNotice && (
                <p
                  className={`text-[11px] leading-snug ${
                    previewSource === 'live' || previewSource === 'oembed'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-zinc-500 dark:text-zinc-400'
                  }`}
                >
                  {extractNotice}
                </p>
              )}
            </div>

            {/* Preview & Local Media Upload Dropzone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={handleDropMedia}
              className={`rounded-xl border transition-colors p-2.5 space-y-2.5 ${
                dragActive
                  ? 'border-[#FF2469] bg-[#FF2469]/5'
                  : 'border-zinc-200 dark:border-white/10 bg-zinc-50/70 dark:bg-[#101014]'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif,image/avif,video/mp4,video/webm"
                onChange={handleFileInputChange}
                className="hidden"
              />
              <div className="flex items-center gap-3">
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    if (!uploadingMedia) fileInputRef.current?.click();
                  }}
                  onKeyDown={(e) => {
                    if ((e.key === 'Enter' || e.key === ' ') && !uploadingMedia) {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  title={imageUrl ? 'Click to replace image or video' : 'Click to upload image or video'}
                  aria-label={imageUrl ? 'Click to replace image or video' : 'Click to upload image or video'}
                  className="relative w-16 h-16 rounded-lg shrink-0 group cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#FF2469]/40"
                >
                  {imageUrl || extracting ? (
                    <SmartImage
                      src={imageUrl}
                      alt={title || displaySource}
                      source={displaySource}
                      nodeType={nodeType}
                      fit="contain"
                      className="w-16 h-16 rounded-lg border border-zinc-200/70 dark:border-white/10"
                    />
                  ) : (
                    <div className="w-16 h-16 rounded-lg border border-dashed border-zinc-300 dark:border-white/15 bg-white/80 dark:bg-[#141418] flex flex-col items-center justify-center gap-0.5 text-zinc-400 group-hover:border-[#FF2469]/60 group-hover:text-[#FF2469] transition-colors">
                      <ImagePlus className="w-5 h-5" />
                      <span className="text-[9px] font-medium">Upload</span>
                    </div>
                  )}

                  <div
                    className={`absolute inset-0 rounded-lg bg-black/45 flex items-center justify-center transition-opacity ${
                      uploadingMedia ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                    }`}
                  >
                    {uploadingMedia ? (
                      <Loader2 className="w-4 h-4 text-white animate-spin" />
                    ) : (
                      <ImagePlus className="w-4 h-4 text-white" />
                    )}
                  </div>

                  {imageUrl && !uploadingMedia && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setImageUrl('');
                      }}
                      title="Remove media"
                      aria-label="Remove media"
                      className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-zinc-900/90 text-white border border-white/20 hover:bg-rose-600 flex items-center justify-center cursor-pointer shadow-sm"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="text-[11px] text-zinc-400 truncate flex items-center gap-1.5">
                    <span>{title || url ? displaySource : 'Media preview'}</span>
                    {(previewSource === 'live' || previewSource === 'oembed') && (
                      <CheckCircle2 className="w-3 h-3 text-emerald-500 shrink-0" />
                    )}
                  </div>
                  <div className="text-xs font-semibold text-zinc-900 dark:text-white line-clamp-2 leading-snug">
                    {uploadingMedia
                      ? 'Uploading media...'
                      : extracting && !title
                      ? 'Fetching preview...'
                      : title || 'Click image box to upload or paste a link'}
                  </div>
                  {displayPrice && (
                    <div className="text-xs font-mono font-semibold text-[#E11D58] dark:text-[#FF5C8D] tabular-nums">
                      {displayPrice}
                    </div>
                  )}
                </div>
              </div>

              {imageCandidates.length > 1 && (
                <div className="pt-2 border-t border-zinc-200/70 dark:border-white/10 space-y-1.5">
                  <div className="text-[10px] font-medium text-zinc-400">
                    Choose cover image ({imageCandidates.length} found)
                  </div>
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 saasto-scrollbar">
                    {imageCandidates.map((cand, idx) => {
                      const active = cand === imageUrl;
                      return (
                        <button
                          key={`${cand}-${idx}`}
                          type="button"
                          onClick={() => setImageUrl(cand)}
                          title={`Select image ${idx + 1}`}
                          aria-label={`Select cover image ${idx + 1}`}
                          className={`relative w-12 h-12 rounded-lg overflow-hidden shrink-0 border-2 transition-all cursor-pointer ${
                            active
                              ? 'border-[#FF2469] ring-1 ring-[#FF2469]/30'
                              : 'border-zinc-200 dark:border-white/10 hover:border-zinc-400 dark:hover:border-white/30'
                          }`}
                        >
                          <SmartImage
                            src={cand}
                            alt={`Option ${idx + 1}`}
                            source={displaySource}
                            nodeType={nodeType}
                            fit="contain"
                            className="w-full h-full"
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {extractionMethod && (
                <div className="text-[10px] text-zinc-400 truncate" title={extractionMethod}>
                  Method: {extractionMethod}
                </div>
              )}
            </div>

            {/* Essential Title */}
            <div className="space-y-1">
              <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
                Title *
              </label>
              <input
                type="text"
                required
                maxLength={200}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  nodeType === 'subtopic' ? 'e.g., Warranty notes' : 'Product or page title'
                }
                className="w-full h-9 px-3 text-xs rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0D0D11] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#FF2469]/25 focus:border-[#FF2469]"
              />
            </div>

            {/* Compact Price + Folder Row */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
                  Price
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    maxLength={40}
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    placeholder="Optional"
                    className="flex-1 min-w-0 h-9 px-3 text-xs font-mono rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0D0D11] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-[#FF2469]"
                  />
                  <input
                    type="text"
                    maxLength={12}
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value.toUpperCase())}
                    aria-label="Currency"
                    className="w-16 h-9 px-2 text-center text-xs font-mono rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0D0D11] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-[#FF2469]"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
                  Folder / Page
                </label>
                <CustomSelect
                  ariaLabel="Select folder or page"
                  value={collectionId}
                  fullWidth
                  size="md"
                  icon={<Folder className="w-3.5 h-3.5" />}
                  options={[
                    { value: '', label: 'Uncategorized' },
                    ...collections.map((c) => ({
                      value: c.id,
                      label: c.title,
                      description: c.kind === 'page' ? 'Page' : 'Folder',
                    })),
                  ]}
                  onChange={setCollectionId}
                />
              </div>
            </div>

            {/* Quiet Collapsible More Details */}
            <div className="pt-1 border-t border-zinc-100 dark:border-white/8">
              <button
                type="button"
                onClick={() => setShowMore((v) => !v)}
                className="w-full py-1.5 flex items-center justify-between text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
              >
                <span>More options</span>
                {showMore ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>

              {showMore && (
                <div className="pt-3 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
                        Store / Source
                      </label>
                      <input
                        type="text"
                        maxLength={120}
                        value={source}
                        onChange={(e) => setSource(e.target.value)}
                        placeholder="e.g., Amazon, Flipkart"
                        className="w-full h-8 px-2.5 text-xs rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0D0D11] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-[#FF2469]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
                        Reminder
                      </label>
                      <input
                        type="date"
                        value={reminderAt}
                        onChange={(e) => setReminderAt(e.target.value)}
                        className="w-full h-8 px-2.5 text-xs font-mono rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0D0D11] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-[#FF2469]"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
                      Image or video URL
                    </label>
                    <input
                      type="text"
                      maxLength={1000}
                      value={imageUrl}
                      onChange={(e) => setImageUrl(e.target.value)}
                      placeholder="https://... or /api/media/..."
                      className="w-full h-8 px-2.5 text-xs rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0D0D11] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-[#FF2469]"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
                      Ask input from
                    </label>
                    <CustomSelect
                      ariaLabel="Request input from"
                      value={needsResponseFrom}
                      fullWidth
                      size="sm"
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

                  <div className="space-y-1">
                    <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
                      Notes
                    </label>
                    <textarea
                      rows={2}
                      maxLength={2000}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Short context or why this option stands out"
                      className="w-full p-2.5 text-xs rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0D0D11] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-[#FF2469] resize-y"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
                        Specs (for Compare)
                      </span>
                      {specRows.length < 10 && (
                        <button
                          type="button"
                          onClick={() => setSpecRows([...specRows, { key: '', value: '' }])}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-[#E11D58] dark:text-[#FF5C8D] hover:underline cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                          Add spec
                        </button>
                      )}
                    </div>
                    {specRows.map((row, idx) => (
                      <div key={idx} className="flex gap-1.5 items-center">
                        <input
                          type="text"
                          maxLength={40}
                          value={row.key}
                          onChange={(e) => {
                            const next = [...specRows];
                            next[idx] = { ...next[idx], key: e.target.value };
                            setSpecRows(next);
                          }}
                          placeholder="Key"
                          className="flex-1 h-8 px-2.5 text-xs rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0D0D11] text-zinc-900 dark:text-zinc-100"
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
                          placeholder="Value"
                          className="flex-1 h-8 px-2.5 text-xs rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0D0D11] text-zinc-900 dark:text-zinc-100"
                        />
                        <IconButton
                          label="Remove spec"
                          size="xs"
                          tone="danger"
                          onClick={() => setSpecRows(specRows.filter((_, i) => i !== idx))}
                        >
                          <Trash2 className="w-3 h-3" />
                        </IconButton>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {error && (
              <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">{error}</p>
            )}

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-zinc-100 dark:border-white/10">
              <button
                type="button"
                onClick={onClose}
                className="h-9 px-3.5 text-xs font-medium rounded-lg border border-zinc-200 dark:border-white/15 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-white/5 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || extracting || uploadingMedia}
                className="h-9 px-4 text-xs font-semibold rounded-lg bg-[#FF2469] text-white hover:bg-[#E11D58] disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {mode === 'edit' ? (
                  'Save Changes'
                ) : (
                  <>
                    <span>Continue</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </>
                )}
              </button>
            </div>
          </form>
        )}

        {/* STEP 2: Final Verify & Share Card Stage */}
        {step === 'verify' && (
          <div className="p-5 space-y-4">
            <div className="rounded-xl border border-zinc-200 dark:border-white/12 overflow-hidden bg-zinc-50/40 dark:bg-[#0E0E12]">
              <SmartImage
                src={imageUrl}
                alt={title || displaySource}
                source={displaySource}
                nodeType={nodeType}
                fit="contain"
                className="w-full h-44 border-b border-zinc-200/80 dark:border-white/10 bg-white dark:bg-[#111116]"
              />
              <div className="p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-zinc-500 dark:text-zinc-400 truncate font-medium">
                    {displaySource}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 font-medium shrink-0 ${
                      previewSource === 'live' || previewSource === 'oembed'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-zinc-500 dark:text-zinc-400'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {previewSource === 'live' || previewSource === 'oembed'
                      ? 'Preview verified'
                      : previewSource === 'slug' || previewSource === 'blocked'
                      ? 'Ready (manual details)'
                      : 'Ready to save'}
                  </span>
                </div>

                <h3 className="text-sm font-semibold text-zinc-900 dark:text-white leading-snug">
                  {title}
                </h3>

                {extractionMethod && (
                  <p className="text-[10px] text-zinc-400 truncate" title={extractionMethod}>
                    Method: {extractionMethod}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                  {displayPrice && (
                    <span className="font-mono font-semibold text-[#E11D58] dark:text-[#FF5C8D] tabular-nums">
                      {displayPrice}
                    </span>
                  )}
                  <span className="text-zinc-500 dark:text-zinc-400 inline-flex items-center gap-1">
                    <Folder className="w-3 h-3" />
                    {selectedCollection ? selectedCollection.title : 'Uncategorized'}
                  </span>
                  {reminderAt && (
                    <span className="text-zinc-400 font-mono text-[11px]">Due {reminderAt}</span>
                  )}
                </div>

                {notes.trim() && (
                  <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed line-clamp-3">
                    {notes.trim()}
                  </p>
                )}

                {filledSpecs.length > 0 && (
                  <div className="pt-2 border-t border-zinc-200/70 dark:border-white/10 grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
                    {filledSpecs.slice(0, 4).map((sp, i) => (
                      <div key={i} className="truncate">
                        <span className="text-zinc-400">{sp.key}: </span>
                        <span className="text-zinc-700 dark:text-zinc-200 font-medium">{sp.value}</span>
                      </div>
                    ))}
                  </div>
                )}

                {safeHref && (
                  <div className="pt-2 border-t border-zinc-200/70 dark:border-white/10 flex items-center justify-between gap-2">
                    <a
                      href={safeHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] font-medium text-zinc-500 hover:text-[#FF2469] truncate inline-flex items-center gap-1 min-w-0"
                    >
                      <ExternalLink className="w-3 h-3 shrink-0" />
                      <span className="truncate">{safeHref}</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleCopyLink()}
                      className="h-7 px-2.5 rounded-lg border border-zinc-200 dark:border-white/12 text-[11px] font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10 inline-flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      {copiedLink ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                      {copiedLink ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                )}
              </div>
            </div>

            {error && (
              <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">{error}</p>
            )}

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-100 dark:border-white/10">
              <button
                type="button"
                onClick={() => setStep('details')}
                disabled={saving}
                className="h-9 px-3.5 text-xs font-medium rounded-lg border border-zinc-200 dark:border-white/15 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-white/5 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave()}
                className="h-9 px-5 text-xs font-semibold rounded-lg bg-[#FF2469] text-white hover:bg-[#E11D58] disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Confirm &amp; Add
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
