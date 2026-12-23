import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Clock,
  Inbox,
  Loader2,
  Mail,
  MessageSquarePlus,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type { User } from '../firebase';
import {
  deleteFeedbackItem,
  submitFeedback,
  updateFeedbackAdminAction,
} from '../services/feedbackService';
import type {
  FeedbackCategory,
  FeedbackItem,
  FeedbackSource,
  FeedbackStatus,
} from '../types/wishloop';
import { FEEDBACK_ADMIN_EMAIL, isFeedbackAdmin } from '../utils/feedbackAdmin';
import {
  sortItemsWithState,
  toSortableTimestampMs,
  type SortFieldOption,
  type SortState,
} from '../utils/sortEngine';
import { formatTimestamp } from '../utils/urlSafety';
import { toUserFacingError } from '../utils/safeErrors';
import { UserAvatar } from './ui/UserAvatar';
import { SortControlButton } from './ui/SortControlButton';

type FeedbackTab = 'send' | 'mine' | 'admin';

const CATEGORY_OPTIONS: { id: FeedbackCategory; label: string }[] = [
  { id: 'bug', label: 'Bug report' },
  { id: 'feature', label: 'Feature request' },
  { id: 'ui', label: 'UI & UX' },
  { id: 'general', label: 'General' },
];

const STATUS_BADGE: Record<FeedbackStatus, string> = {
  open: 'bg-rose-50 text-[#E11D58] border-rose-200 dark:bg-[#FF2469]/15 dark:text-[#FF4081] dark:border-[#FF2469]/30',
  reviewed:
    'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30',
  resolved:
    'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30',
};

const ADMIN_SORT_FIELDS: SortFieldOption<'date' | 'status' | 'subject'>[] = [
  { id: 'date', label: 'Date', type: 'date' },
  { id: 'status', label: 'Status', type: 'text' },
  { id: 'subject', label: 'Subject', type: 'text' },
];

interface FeedbackModalProps {
  open: boolean;
  onClose: () => void;
  user: User | null;
  source: FeedbackSource;
  authorNameOverride?: string;
  authorPhotoOverride?: string;
  initialTab?: FeedbackTab;
  myFeedback?: FeedbackItem[];
  adminFeedback?: FeedbackItem[];
  onRequestSignIn?: () => void;
}

export function FeedbackModal({
  open,
  onClose,
  user,
  source,
  authorNameOverride,
  authorPhotoOverride,
  initialTab,
  myFeedback = [],
  adminFeedback = [],
  onRequestSignIn,
}: FeedbackModalProps) {
  const isAdmin = isFeedbackAdmin(user);
  const [tab, setTab] = useState<FeedbackTab>('send');
  const [category, setCategory] = useState<FeedbackCategory>('general');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState(false);
  const [error, setError] = useState('');

  // Admin filters & editing
  const [statusFilter, setStatusFilter] = useState<'all' | FeedbackStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortState, setSortState] = useState<SortState<'date' | 'status' | 'subject'>>({
    field: 'date',
    direction: 'default',
  });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftStatus, setDraftStatus] = useState<FeedbackStatus>('reviewed');
  const [draftNote, setDraftNote] = useState('');
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const defaultTab: FeedbackTab =
      initialTab === 'admin' && isAdmin
        ? 'admin'
        : initialTab === 'mine' && user
        ? 'mine'
        : 'send';
    setTab(defaultTab);
    setError('');
    setSubmitSuccess(false);
    setEditingId(null);
    setConfirmDeleteId(null);
  }, [open, initialTab, isAdmin, user]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const filteredAdminItems = useMemo(() => {
    if (!isAdmin) return [];
    const q = searchQuery.trim().toLowerCase();
    const filtered = adminFeedback.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (!q) return true;
      return (
        item.subject.toLowerCase().includes(q) ||
        item.message.toLowerCase().includes(q) ||
        item.authorName.toLowerCase().includes(q) ||
        item.authorEmail.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
    return sortItemsWithState(filtered, sortState, {
      date: { type: 'date', get: (item) => toSortableTimestampMs(item.createdAt) },
      status: { type: 'text', get: (item) => item.status },
      subject: { type: 'text', get: (item) => item.subject },
    });
  }, [isAdmin, adminFeedback, statusFilter, searchQuery, sortState]);

  const openCount = useMemo(
    () => (isAdmin ? adminFeedback.filter((f) => f.status === 'open').length : 0),
    [isAdmin, adminFeedback]
  );

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setError('');
    setSubmitSuccess(false);
    if (!subject.trim()) {
      setError('Please enter a short subject.');
      return;
    }
    if (!message.trim()) {
      setError('Please describe your feedback.');
      return;
    }
    setSubmitting(true);
    try {
      await submitFeedback(user, {
        category,
        subject,
        message,
        source,
        authorNameOverride,
        authorPhotoOverride,
      });
      setSubject('');
      setMessage('');
      setCategory('general');
      setSubmitSuccess(true);
    } catch (err) {
      setError(toUserFacingError(err, 'Could not send feedback right now.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenEdit = (item: FeedbackItem) => {
    setEditingId(item.id);
    setDraftStatus(item.status);
    setDraftNote(item.adminNote || '');
    setConfirmDeleteId(null);
    setError('');
  };

  const handleSaveAction = async (item: FeedbackItem, nextStatus?: FeedbackStatus) => {
    if (!user || !isAdmin) return;
    setActionBusyId(item.id);
    setError('');
    try {
      await updateFeedbackAdminAction(item.id, user, {
        status: nextStatus ?? draftStatus,
        adminNote: editingId === item.id ? draftNote : item.adminNote || '',
      });
      if (editingId === item.id) {
        setEditingId(null);
      }
    } catch (err) {
      setError(toUserFacingError(err, 'Could not update feedback.'));
    } finally {
      setActionBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    if (!user || !isAdmin) return;
    setActionBusyId(id);
    setError('');
    try {
      await deleteFeedbackItem(id, user);
      setConfirmDeleteId(null);
      if (editingId === id) setEditingId(null);
    } catch (err) {
      setError(toUserFacingError(err, 'Could not delete feedback.'));
    } finally {
      setActionBusyId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="feedback-modal-title"
    >
      <div className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-2xl border border-zinc-200 dark:border-white/12 bg-white dark:bg-[#0B0B0E] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-zinc-200 dark:border-white/10 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-rose-50 dark:bg-[#FF2469]/15 text-[#E11D58] dark:text-[#FF4081] flex items-center justify-center shrink-0">
              <MessageSquarePlus className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="feedback-modal-title"
                className="text-sm font-semibold text-zinc-900 dark:text-white truncate"
              >
                Feedback
              </h2>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                Sent privately to admin ({FEEDBACK_ADMIN_EMAIL})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close feedback"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 dark:hover:text-white dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        {user && (
          <div className="px-5 pt-3 border-b border-zinc-200 dark:border-white/10 flex items-center gap-4 shrink-0">
            <button
              type="button"
              onClick={() => setTab('send')}
              className={`pb-2.5 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
                tab === 'send'
                  ? 'border-[#FF2469] text-zinc-900 dark:text-white'
                  : 'border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
              }`}
            >
              Send feedback
            </button>
            <button
              type="button"
              onClick={() => setTab('mine')}
              className={`pb-2.5 text-xs font-medium border-b-2 transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                tab === 'mine'
                  ? 'border-[#FF2469] text-zinc-900 dark:text-white'
                  : 'border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
              }`}
            >
              <span>My submissions</span>
              {myFeedback.length > 0 && (
                <span className="text-[10px] font-mono text-zinc-400">{myFeedback.length}</span>
              )}
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => setTab('admin')}
                className={`pb-2.5 text-xs font-medium border-b-2 transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                  tab === 'admin'
                    ? 'border-[#FF2469] text-zinc-900 dark:text-white'
                    : 'border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5 text-[#FF2469]" />
                <span>Admin inbox</span>
                {openCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-[#FF2469] text-white text-[10px] font-mono leading-none">
                    {openCount}
                  </span>
                )}
              </button>
            )}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-5 saasto-scrollbar">
          {error && (
            <div className="mb-4 px-3 py-2 rounded-lg border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-700 dark:text-rose-200">
              {error}
            </div>
          )}

          {!user ? (
            <div className="py-8 text-center space-y-4">
              <div className="w-11 h-11 rounded-xl bg-rose-50 dark:bg-[#FF2469]/15 text-[#E11D58] dark:text-[#FF4081] flex items-center justify-center mx-auto">
                <Mail className="w-5 h-5" />
              </div>
              <div className="space-y-1 max-w-sm mx-auto">
                <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">
                  Sign in to submit feedback
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                  Only signed-in members can send feedback directly to the admin inbox and track responses.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                {onRequestSignIn && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onRequestSignIn();
                    }}
                    className="px-4 py-2 rounded-lg bg-[#FF2469] hover:bg-[#E11D58] text-white text-xs font-semibold transition-colors cursor-pointer"
                  >
                    Sign in to send
                  </button>
                )}
                <a
                  href={`mailto:${FEEDBACK_ADMIN_EMAIL}?subject=WishLoop%20Feedback`}
                  className="px-4 py-2 rounded-lg border border-zinc-200 dark:border-white/15 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-white/5 transition-colors inline-flex items-center gap-1.5"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>Email admin</span>
                </a>
              </div>
            </div>
          ) : tab === 'send' ? (
            <form onSubmit={handleSubmit} className="space-y-4">
              {submitSuccess && (
                <div className="px-3.5 py-2.5 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-950/30 text-xs text-emerald-700 dark:text-emerald-200 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Feedback sent to {FEEDBACK_ADMIN_EMAIL}. You can track status in My submissions.</span>
                </div>
              )}

              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Category
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {CATEGORY_OPTIONS.map((opt) => {
                    const active = category === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setCategory(opt.id)}
                        className={`px-3 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                          active
                            ? 'border-[#FF2469] bg-rose-50 text-[#E11D58] dark:bg-[#FF2469]/15 dark:text-[#FF4081]'
                            : 'border-zinc-200 dark:border-white/12 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-white/5'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="feedback-subject"
                  className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  Subject
                </label>
                <input
                  id="feedback-subject"
                  type="text"
                  maxLength={120}
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Short summary of your feedback"
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-white/12 bg-white dark:bg-[#0D0D10] text-sm text-zinc-900 dark:text-white placeholder:text-zinc-400 focus:outline-none focus:border-[#FF2469]"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="feedback-message"
                  className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  Message
                </label>
                <textarea
                  id="feedback-message"
                  rows={5}
                  maxLength={2000}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Share details, steps to reproduce, or suggestions..."
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-white/12 bg-white dark:bg-[#0D0D10] text-sm text-zinc-900 dark:text-white placeholder:text-zinc-400 focus:outline-none focus:border-[#FF2469] resize-none"
                />
                <div className="flex items-center justify-between text-[11px] text-zinc-400">
                  <span>Only the admin can view submitted feedback.</span>
                  <span className="font-mono tabular-nums">{message.length}/2000</span>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2 rounded-lg border border-zinc-200 dark:border-white/12 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-white/5 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#FF2469] hover:bg-[#E11D58] disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  {submitting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  <span>{submitting ? 'Sending...' : 'Send feedback'}</span>
                </button>
              </div>
            </form>
          ) : tab === 'mine' ? (
            myFeedback.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <Inbox className="w-7 h-7 text-zinc-300 dark:text-zinc-600 mx-auto" />
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  You haven&apos;t sent any feedback yet.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {myFeedback.map((item) => (
                  <div
                    key={item.id}
                    className="p-3.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50/50 dark:bg-white/[0.02] space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-zinc-900 dark:text-white truncate">
                          {item.subject}
                        </div>
                        <div className="text-[11px] text-zinc-400 flex items-center gap-2 mt-0.5">
                          <span className="capitalize">{item.category}</span>
                          <span>·</span>
                          <span>{formatTimestamp(item.createdAt)}</span>
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full border text-[10px] font-medium capitalize shrink-0 ${STATUS_BADGE[item.status]}`}
                      >
                        {item.status}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-600 dark:text-zinc-300 whitespace-pre-wrap leading-relaxed">
                      {item.message}
                    </p>
                    {item.adminNote && (
                      <div className="mt-2 p-2.5 rounded-lg border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#0D0D10] text-xs space-y-0.5">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-[#E11D58] dark:text-[#FF4081]">
                          Admin response
                        </div>
                        <p className="text-zinc-700 dark:text-zinc-200 whitespace-pre-wrap">
                          {item.adminNote}
                        </p>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )
          ) : isAdmin ? (
            <div className="space-y-4">
              {/* Admin toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {(['all', 'open', 'reviewed', 'resolved'] as const).map((st) => {
                    const active = statusFilter === st;
                    const count =
                      st === 'all'
                        ? adminFeedback.length
                        : adminFeedback.filter((f) => f.status === st).length;
                    return (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setStatusFilter(st)}
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium capitalize transition-colors cursor-pointer ${
                          active
                            ? 'border-[#FF2469] bg-rose-50 text-[#E11D58] dark:bg-[#FF2469]/15 dark:text-[#FF4081]'
                            : 'border-zinc-200 dark:border-white/12 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-white/5'
                        }`}
                      >
                        {st} <span className="font-mono opacity-70">{count}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search..."
                      className="h-8 w-36 sm:w-44 pl-8 pr-2.5 rounded-lg border border-zinc-200 dark:border-white/12 bg-white dark:bg-[#0D0D10] text-xs text-zinc-900 dark:text-white placeholder:text-zinc-400 focus:outline-none focus:border-[#FF2469]"
                    />
                  </div>
                  <SortControlButton
                    compact
                    state={sortState}
                    fields={ADMIN_SORT_FIELDS}
                    onChange={setSortState}
                  />
                </div>
              </div>

              {filteredAdminItems.length === 0 ? (
                <div className="py-10 text-center space-y-2">
                  <Inbox className="w-7 h-7 text-zinc-300 dark:text-zinc-600 mx-auto" />
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    No feedback items match this view.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredAdminItems.map((item) => {
                    const isEditing = editingId === item.id;
                    const busy = actionBusyId === item.id;
                    return (
                      <div
                        key={item.id}
                        className="p-4 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50/50 dark:bg-white/[0.02] space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <UserAvatar
                              name={item.authorName}
                              photoUrl={item.authorPhoto}
                              size="sm"
                              shape="circle"
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-zinc-900 dark:text-white truncate">
                                {item.subject}
                              </div>
                              <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                                {item.authorName}
                                {item.authorEmail ? ` (${item.authorEmail})` : ''} ·{' '}
                                <span className="capitalize">{item.category}</span> ·{' '}
                                <span className="capitalize">{item.source}</span> ·{' '}
                                {formatTimestamp(item.createdAt)}
                              </div>
                            </div>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-full border text-[10px] font-medium capitalize shrink-0 ${STATUS_BADGE[item.status]}`}
                          >
                            {item.status}
                          </span>
                        </div>

                        <p className="text-xs text-zinc-700 dark:text-zinc-300 whitespace-pre-wrap leading-relaxed">
                          {item.message}
                        </p>

                        {!isEditing && item.adminNote && (
                          <div className="p-2.5 rounded-lg border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#0D0D10] text-xs">
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#E11D58] dark:text-[#FF4081] mr-1.5">
                              Admin note:
                            </span>
                            <span className="text-zinc-700 dark:text-zinc-200 whitespace-pre-wrap">
                              {item.adminNote}
                            </span>
                          </div>
                        )}

                        {isEditing ? (
                          <div className="pt-2 border-t border-zinc-200 dark:border-white/10 space-y-2.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {(['open', 'reviewed', 'resolved'] as FeedbackStatus[]).map((st) => (
                                <button
                                  key={st}
                                  type="button"
                                  onClick={() => setDraftStatus(st)}
                                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium capitalize cursor-pointer ${
                                    draftStatus === st
                                      ? 'border-[#FF2469] bg-rose-50 text-[#E11D58] dark:bg-[#FF2469]/15 dark:text-[#FF4081]'
                                      : 'border-zinc-200 dark:border-white/12 text-zinc-600 dark:text-zinc-300'
                                  }`}
                                >
                                  {st}
                                </button>
                              ))}
                            </div>
                            <textarea
                              rows={2}
                              maxLength={1000}
                              value={draftNote}
                              onChange={(e) => setDraftNote(e.target.value)}
                              placeholder="Optional note visible to the sender..."
                              className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-white/12 bg-white dark:bg-[#0D0D10] text-xs text-zinc-900 dark:text-white placeholder:text-zinc-400 focus:outline-none focus:border-[#FF2469] resize-none"
                            />
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setEditingId(null)}
                                className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-white/12 text-[11px] font-medium text-zinc-600 dark:text-zinc-300 cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleSaveAction(item)}
                                className="px-3 py-1.5 rounded-lg bg-[#FF2469] hover:bg-[#E11D58] disabled:opacity-60 text-white text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1"
                              >
                                {busy && <Loader2 className="w-3 h-3 animate-spin" />}
                                Save action
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="pt-2 border-t border-zinc-200/80 dark:border-white/8 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {item.status !== 'reviewed' && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleSaveAction(item, 'reviewed')}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-white/12 text-[11px] font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10 cursor-pointer"
                                >
                                  <Clock className="w-3 h-3" />
                                  Mark reviewed
                                </button>
                              )}
                              {item.status !== 'resolved' && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleSaveAction(item, 'resolved')}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 text-[11px] font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-500/20 cursor-pointer"
                                >
                                  <CheckCircle2 className="w-3 h-3" />
                                  Resolve
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleOpenEdit(item)}
                                className="px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-white/12 text-[11px] font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10 cursor-pointer"
                              >
                                {item.adminNote ? 'Edit note' : 'Reply / action'}
                              </button>
                            </div>

                            {confirmDeleteId === item.id ? (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleDelete(item.id)}
                                  className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-semibold cursor-pointer"
                                >
                                  Confirm delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-2 py-1 text-[11px] text-zinc-500 cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(item.id)}
                                aria-label="Delete feedback"
                                className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
