import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import Lenis from 'lenis';
import { AnimatePresence, motion, useScroll, useTransform } from 'motion/react';
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  ArrowUpDown,
  ArrowUpRight,
  BarChart3,
  Check,
  ChevronDown,
  Copy,
  Folder,
  FolderInput,
  FolderOpen,
  Home,
  Inbox,
  LayoutGrid,
  List,
  ListFilter,
  ListTree,
  MessageSquare,
  MessagesSquare,
  Moon,
  Plus,
  Search,
  Sun,
  Table2,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { auth } from '../firebase';
import { DEMO_IMAGES } from '../data/demoImages';
import { WaveGradientCanvas } from './WaveGradientCanvas';
import { WishLoopLogo } from './ui/WishLoopLogo';

const FeedbackModal = lazy(() =>
  import('./FeedbackModal').then((m) => ({ default: m.FeedbackModal }))
);
const DecisionMixChart = lazy(() =>
  import('./WishLoopCharts').then((m) => ({ default: m.DecisionMixChart }))
);
const PriceCompareChart = lazy(() =>
  import('./WishLoopCharts').then((m) => ({ default: m.PriceCompareChart }))
);

interface LandingPageProps {
  theme: 'light' | 'dark';
  authBusy: boolean;
  authError: string;
  onSignIn: () => void;
  onOpenAuth?: (mode: 'signin' | 'signup') => void;
  onLaunchDemo: () => void;
  onToggleTheme: () => void;
}

type PreviewMode = 'folder' | 'conversation' | 'comparison' | 'insights';
type PreviewFolderFormat = 'content' | 'grid' | 'list';
type ContentSide = 'left' | 'top' | 'right' | 'bottom';
type SortField = 'title' | 'price' | 'status';

const SPRING_REVEAL = {
  type: 'spring' as const,
  stiffness: 150,
  damping: 30,
  mass: 1,
};

interface DemoPreviewItem {
  id: string;
  kind: 'Loop' | 'Alternative' | 'Variant' | 'Subtopic';
  folder: string;
  title: string;
  source: string;
  price: number | null;
  priceLabel: string;
  status: 'Shortlisted' | 'Exploring' | 'Selected' | 'Rejected';
  frame: string;
  warranty: string;
  author: string;
  image: string;
  comments: { author: string; body: string }[];
}

// Exact records synced from src/data/demoSeed.ts (Studio & Home Upgrades -> Home Office Refresh)
const STUDIO_ITEMS: DemoPreviewItem[] = [
  {
    id: 'aeron',
    kind: 'Loop',
    folder: 'Home Office Refresh',
    title: 'Herman Miller Aeron Ergonomic Chair',
    source: 'store.hermanmiller.com',
    price: 1445,
    priceLabel: '$1,445 USD',
    status: 'Shortlisted',
    frame: 'Graphite Aluminum',
    warranty: '12 years',
    author: 'Maya Lin',
    image: DEMO_IMAGES.aeronChair,
    comments: [
      {
        author: 'Maya Lin',
        body: 'Pinned the Aeron as our main studio seating Loop. Let us keep alternatives like Leap V2 branched underneath so discussions never tangle.',
      },
      {
        author: 'Liam Patel',
        body: 'Tried the showroom model yesterday—the 8Z Pellicle mesh stays noticeably cooler than foam seats after two hours.',
      },
    ],
  },
  {
    id: 'leap',
    kind: 'Alternative',
    folder: 'Home Office Refresh',
    title: 'Steelcase Leap V2 Upholstered',
    source: 'store.steelcase.com',
    price: 1299,
    priceLabel: '$1,299 USD',
    status: 'Exploring',
    frame: 'Matte Black',
    warranty: '12 years',
    author: 'Liam Patel',
    image: DEMO_IMAGES.steelcaseChair,
    comments: [
      {
        author: 'Liam Patel',
        body: 'Added Leap V2 as a parallel alternative—lower lumbar flex feels softer if you tend to sit cross-legged.',
      },
      {
        author: 'Maya Lin',
        body: 'Should we test the Leap upholstered seat cushion side-by-side this Friday before finalizing the Aeron?',
      },
    ],
  },
  {
    id: 'sizeb',
    kind: 'Variant',
    folder: 'Ergonomic Seating',
    title: 'Size B · Graphite + PostureFit SL',
    source: 'store.hermanmiller.com',
    price: 1520,
    priceLabel: '$1,520 USD',
    status: 'Selected',
    frame: 'Graphite · Size B',
    warranty: '12 years',
    author: 'Maya Lin',
    image: DEMO_IMAGES.aeronChair,
    comments: [
      {
        author: 'Maya Lin',
        body: 'Checked Herman Miller sizing chart: Size B covers 5 ft 3 in to 6 ft 1 in cleanly, whereas Size C seat pan touches the back of the knee.',
      },
    ],
  },
  {
    id: 'ergochair',
    kind: 'Alternative',
    folder: 'Ergonomic Seating',
    title: 'Autonomous ErgoChair Pro',
    source: 'autonomous.ai',
    price: 499,
    priceLabel: '$499 USD',
    status: 'Rejected',
    frame: 'Polycarbonate',
    warranty: '2 years',
    author: 'Liam Patel',
    image: DEMO_IMAGES.autonomousChair,
    comments: [
      {
        author: 'Liam Patel',
        body: 'Updated decision status to Rejected — Seat foam compressed too quickly in long-term studio reviews.',
      },
    ],
  },
];

// Exact records synced across the 3 Spaces in src/data/demoSeed.ts
const DEMO_MARQUEE_ITEMS = [
  {
    space: 'Studio & Home Upgrades',
    visibility: 'Shared',
    title: 'Herman Miller Aeron Ergonomic Chair',
    meta: '$1,445 USD · Shortlisted · store.hermanmiller.com',
    image: DEMO_IMAGES.aeronChair,
  },
  {
    space: 'Studio & Home Upgrades',
    visibility: 'Shared',
    title: 'Steelcase Leap V2 Upholstered',
    meta: '$1,299 USD · Exploring · store.steelcase.com',
    image: DEMO_IMAGES.steelcaseChair,
  },
  {
    space: 'Studio & Home Upgrades',
    visibility: 'Shared',
    title: 'Fellow Stagg EKG Pro Kettle',
    meta: '$195 USD · Finalized · fellowproducts.com',
    image: DEMO_IMAGES.pourKettle,
  },
  {
    space: 'Studio & Home Upgrades',
    visibility: 'Shared',
    title: 'Acaia Pearl S Coffee Scale',
    meta: '$195 USD · Shortlisted · acaia.co',
    image: DEMO_IMAGES.coffeeScale,
  },
  {
    space: 'Public Desk & Audio Showcase',
    visibility: 'Public',
    title: 'BenQ ScreenBar Halo Monitor Light',
    meta: '$169 USD · Shortlisted · benq.com',
    image: DEMO_IMAGES.monitorLight,
  },
  {
    space: 'Public Desk & Audio Showcase',
    visibility: 'Public',
    title: 'Grovemade Merino Wool Felt Desk Pad',
    meta: '$90 USD · Finalized · grovemade.com',
    image: DEMO_IMAGES.deskPadFelt,
  },
  {
    space: 'Personal Audio Wishlist',
    visibility: 'Private',
    title: 'Sennheiser HD 660S2 Open-Back',
    meta: '$499 USD · Exploring · sennheiser-hearing.com',
    image: DEMO_IMAGES.studioHeadphones,
  },
  {
    space: 'Studio & Home Upgrades',
    visibility: 'Shared',
    title: 'Keychron Q2 Pro 65% Keyboard',
    meta: '$199 USD · Exploring · keychron.com',
    image: DEMO_IMAGES.mechKeyboard,
  },
];

const PINK_STRIP_PHRASES = [
  'Universal Create for folders, pages, spaces & links',
  'Single-stage Add Link with clipboard paste',
  'Folders with Copy & Move floating bar',
  'Content view with 4-way image rotation',
  'Tree-first Conversation with left/right split',
  'Compare & Insights synced to your Spaces',
];

const HOW_IT_WORKS_STEPS = [
  {
    num: '01',
    title: 'Organize with Universal Create',
    body: 'Use one `+` popup to create a Folder, Page, Space, or Link with a collapsible folder tree picker and Private, Shared, or Public visibility.',
    meta: 'Folder · Page · Space · Link',
  },
  {
    num: '02',
    title: 'Add Links in One Step',
    body: 'Paste any URL directly from your clipboard to fetch its title, image, and price, then save immediately or open More options for specs and notes.',
    meta: 'Quick Paste · Auto-extract · Manual edit',
  },
  {
    num: '03',
    title: 'Discuss, Sort & Decide Clearly',
    body: 'Browse Folders with Sort, Filter, Search, and rotatable Content cards, jump from a Conversation tree into a split thread, or compare prices side by side.',
    meta: 'Conversation · Compare · Insights',
  },
];

const FAQ_ITEMS = [
  {
    num: '01',
    q: 'How are Spaces, Folders, and Pages organized?',
    a: 'Spaces sit at the top with Private, Shared, or Public visibility. Inside any Space, the universal Create popup lets you add nested Folders, Pages, or Links anywhere via the collapsible folder tree.',
  },
  {
    num: '02',
    q: 'How does the updated Conversation view work?',
    a: 'Opening Conversation starts in a full-page Tree outline (with an option to show folders inline). Click any item to split into two panels with a left/right swap button and its isolated discussion thread.',
  },
  {
    num: '03',
    q: 'What can I do inside a Folder view?',
    a: 'Switch between Grid, Content (with a rotatable image box on left, top, right, or bottom), List, and Compact views. Use Sort, Filter, Search, or click Copy/Move to open the floating bottom selection bar.',
  },
  {
    num: '04',
    q: 'Can I try everything before signing in?',
    a: 'Yes. Try Interactive Demo opens the live client workspace with all three sample Spaces (Studio & Home Upgrades, Public Desk & Audio Showcase, and Personal Audio Wishlist) plus role switching for Owner, Editor, and Viewer.',
  },
];

const CONTENT_SIDE_ORDER: ContentSide[] = ['left', 'top', 'right', 'bottom'];

const STATUS_COLOR_MAP: Record<DemoPreviewItem['status'], string> = {
  Shortlisted: 'text-[#E11D58] dark:text-[#FF4081]',
  Exploring: 'text-amber-600 dark:text-amber-400',
  Selected: 'text-emerald-600 dark:text-emerald-400',
  Rejected: 'text-zinc-500 dark:text-zinc-400',
};

const SIDEBAR_ITEMS: {
  id: string;
  label: string;
  icon: typeof Home;
  preview?: PreviewMode;
}[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'messages', label: 'Messages', icon: MessagesSquare },
  { id: 'folder', label: 'Folders', icon: FolderOpen, preview: 'folder' },
  { id: 'conversation', label: 'Conversation', icon: MessageSquare, preview: 'conversation' },
  { id: 'unsorted', label: 'Unsorted', icon: Inbox },
  { id: 'comparison', label: 'Compare', icon: Table2, preview: 'comparison' },
  { id: 'insights', label: 'Insights', icon: BarChart3, preview: 'insights' },
  { id: 'share', label: 'People & Share', icon: Users },
];

export function LandingPage({
  theme,
  authBusy,
  authError,
  onSignIn,
  onOpenAuth,
  onLaunchDemo,
  onToggleTheme,
}: LandingPageProps) {
  const [previewMode, setPreviewMode] = useState<PreviewMode>('conversation');
  const [folderFormat, setFolderFormat] = useState<PreviewFolderFormat>('content');
  const [contentSide, setContentSide] = useState<ContentSide>('left');
  const [sortOpen, setSortOpen] = useState(false);
  const [sortField, setSortField] = useState<SortField | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [previewSearchOpen, setPreviewSearchOpen] = useState(false);
  const [previewSearch, setPreviewSearch] = useState('');
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [convSplitOpen, setConvSplitOpen] = useState(true);
  const [convSelectedId, setConvSelectedId] = useState('aeron');
  const [convTreeSide, setConvTreeSide] = useState<'left' | 'right'>('left');
  const [convShowFolders, setConvShowFolders] = useState(true);
  const [openFaq, setOpenFaq] = useState<string>('01');
  const [feedbackOpen, setFeedbackOpen] = useState(false);

  const heroFrameRef = useRef<HTMLDivElement | null>(null);
  const stripSectionRef = useRef<HTMLDivElement | null>(null);
  const sortRef = useRef<HTMLDivElement | null>(null);

  // Close sort dropdown on outside click
  useEffect(() => {
    if (!sortOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (sortRef.current && !sortRef.current.contains(e.target as Node)) {
        setSortOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [sortOpen]);

  // Lenis Smooth Scroll
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const lenis = new Lenis({
      duration: 1.05,
      smoothWheel: true,
      touchMultiplier: 1.5,
    });

    let rafId = 0;
    let active = !document.hidden;
    const raf = (time: number) => {
      if (!active) return;
      lenis.raf(time);
      rafId = requestAnimationFrame(raf);
    };

    const handleVisibility = () => {
      active = !document.hidden;
      cancelAnimationFrame(rafId);
      if (active) {
        rafId = requestAnimationFrame(raf);
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    if (active) {
      rafId = requestAnimationFrame(raf);
    }

    return () => {
      active = false;
      document.removeEventListener('visibilitychange', handleVisibility);
      cancelAnimationFrame(rafId);
      lenis.destroy();
    };
  }, []);

  // 3D Hero Perspective Scroll Tilt-Up
  const { scrollYProgress: heroScrollProgress } = useScroll({
    target: heroFrameRef,
    offset: ['start end', 'center center'],
  });
  const heroRotateX = useTransform(heroScrollProgress, [0, 1], [15, 0]);
  const heroScale = useTransform(heroScrollProgress, [0, 1], [0.93, 1]);

  // Tilted Pink Strip Scroll Parallax
  const { scrollYProgress: stripScrollProgress } = useScroll({
    target: stripSectionRef,
    offset: ['start end', 'end start'],
  });
  const stripTranslateX = useTransform(stripScrollProgress, [0, 1], ['0%', '-15%']);

  const filteredStudioItems = useMemo(() => {
    const q = previewSearch.trim().toLowerCase();
    const list = q
      ? STUDIO_ITEMS.filter(
          (item) =>
            item.title.toLowerCase().includes(q) ||
            item.source.toLowerCase().includes(q) ||
            item.status.toLowerCase().includes(q)
        )
      : [...STUDIO_ITEMS];

    if (sortField) {
      list.sort((a, b) => {
        let cmp = 0;
        if (sortField === 'price') {
          cmp = (a.price ?? 0) - (b.price ?? 0);
        } else if (sortField === 'status') {
          cmp = a.status.localeCompare(b.status);
        } else {
          cmp = a.title.localeCompare(b.title);
        }
        return sortDir === 'asc' ? cmp : -cmp;
      });
    }
    return list;
  }, [previewSearch, sortField, sortDir]);

  const activeConvItem =
    STUDIO_ITEMS.find((item) => item.id === convSelectedId) || STUDIO_ITEMS[0];

  const handleSortOption = (field: SortField) => {
    if (sortField === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir('asc');
    }
  };

  const rotateContentSide = () => {
    setContentSide((prev) => {
      const idx = CONTENT_SIDE_ORDER.indexOf(prev);
      return CONTENT_SIDE_ORDER[(idx + 1) % CONTENT_SIDE_ORDER.length];
    });
  };

  const toggleSelectItem = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((itemId) => itemId !== id) : [...prev, id]
    );
  };

  const handleOpenConversation = (itemId: string) => {
    setConvSelectedId(itemId);
    setConvSplitOpen(true);
  };

  const contentFlexClass =
    contentSide === 'left'
      ? 'flex-row'
      : contentSide === 'right'
      ? 'flex-row-reverse'
      : contentSide === 'top'
      ? 'flex-col'
      : 'flex-col-reverse';

  const contentImgSizeClass =
    contentSide === 'left' || contentSide === 'right'
      ? 'w-24 sm:w-28 h-20 shrink-0'
      : 'w-full h-24';

  const convTreePanel = (
    <div className="space-y-2.5 min-w-0">
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-zinc-200 dark:border-white/10">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-zinc-900 dark:text-white truncate">
          <ListTree className="w-3.5 h-3.5 text-[#E11D58] dark:text-[#FF4081] shrink-0" />
          <span>{convSplitOpen ? 'Branches' : 'Conversation Tree'}</span>
        </span>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setConvShowFolders((v) => !v)}
            className={`px-2 py-1 text-[10px] font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              convShowFolders
                ? 'border-[#FF2469]/40 bg-rose-50 dark:bg-[#FF2469]/15 text-[#E11D58] dark:text-[#FF4081]'
                : 'border-zinc-200 dark:border-white/15 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-white/5'
            }`}
          >
            Folders
          </button>
          {convSplitOpen && (
            <>
              <button
                type="button"
                onClick={() => setConvTreeSide((s) => (s === 'left' ? 'right' : 'left'))}
                title="Swap tree panel side"
                aria-label="Swap tree panel side"
                className="w-6 h-6 rounded-md border border-zinc-200 dark:border-white/15 flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10 cursor-pointer"
              >
                <ArrowLeftRight className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => setConvSplitOpen(false)}
                className="px-2 py-1 text-[10px] font-medium rounded-md border border-zinc-200 dark:border-white/15 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Full Tree
              </button>
            </>
          )}
        </div>
      </div>

      <div className="space-y-1.5">
        {convShowFolders && (
          <div className="flex items-center gap-1.5 px-2 py-1 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
            <Folder className="w-3 h-3 text-[#FF2469] shrink-0" />
            <span className="truncate">Home Office Refresh</span>
          </div>
        )}
        <div className={convShowFolders ? 'ml-3 space-y-1.5' : 'space-y-1.5'}>
          {STUDIO_ITEMS.map((item, idx) => {
            const active = convSplitOpen && item.id === convSelectedId;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleOpenConversation(item.id)}
                className={`w-full text-left px-2.5 py-2 rounded-lg border text-xs transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                  idx > 0 ? 'ml-3 w-[calc(100%-0.75rem)]' : ''
                } ${
                  active
                    ? 'border-[#FF2469]/50 bg-rose-50/70 dark:bg-[#FF2469]/12 text-zinc-900 dark:text-white'
                    : 'border-zinc-200 dark:border-white/10 bg-zinc-50/60 dark:bg-[#0D0D10] text-zinc-800 dark:text-zinc-200 hover:border-zinc-300 dark:hover:border-white/25'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-[10px] text-zinc-500 dark:text-zinc-400 truncate">
                    {item.kind} · {item.status}
                  </div>
                  <div className="font-medium truncate">{item.title}</div>
                </div>
                <span className="font-mono text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400 shrink-0">
                  {item.priceLabel.replace(' USD', '')}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );

  const convThreadPanel = (
    <div className="space-y-3 min-w-0">
      <div className="flex items-start gap-3 pb-3 border-b border-zinc-200 dark:border-white/10">
        <div className="w-16 h-14 rounded-lg overflow-hidden border border-zinc-200 dark:border-white/10 shrink-0 bg-zinc-100 dark:bg-zinc-900">
          <img
            src={activeConvItem.image}
            alt={activeConvItem.title}
            referrerPolicy="no-referrer"
            decoding="async"
            className="w-full h-full object-cover"
          />
        </div>
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
            <span>{activeConvItem.kind}</span>
            <span aria-hidden="true">·</span>
            <span className={`font-medium ${STATUS_COLOR_MAP[activeConvItem.status]}`}>
              {activeConvItem.status}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-zinc-900 dark:text-white">
              {activeConvItem.priceLabel}
            </span>
          </div>
          <div className="text-xs sm:text-sm font-semibold text-zinc-900 dark:text-white truncate">
            {activeConvItem.title}
          </div>
          <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
            {activeConvItem.source} · {activeConvItem.author}
          </div>
        </div>
      </div>

      <div className="space-y-2">
        {activeConvItem.comments.map((comment, idx) => (
          <div
            key={idx}
            className="p-3 rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50/70 dark:bg-[#0D0D10] space-y-0.5"
          >
            <div className="text-[11px] font-semibold text-zinc-900 dark:text-white">
              {comment.author}
            </div>
            <p className="text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed">
              {comment.body}
            </p>
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-[#010101] text-zinc-900 dark:text-zinc-100 flex flex-col relative overflow-x-hidden">
      {/* Subtle Film Grain Overlay */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 saasto-grain opacity-[0.025] dark:opacity-[0.045] z-50"
      />

      {/* 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 w-full border-b border-zinc-200/80 dark:border-white/10 bg-white/85 dark:bg-[#010101]/85 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-6 py-3.5 flex items-center justify-between gap-8">
          <a
            href="/"
            className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-zinc-900 dark:text-white whitespace-nowrap shrink-0 font-display"
          >
            <WishLoopLogo size="sm" alt="WishLoop" />
            <span className="uppercase tracking-tight font-bold">WISHLOOP</span>
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-zinc-600 dark:text-zinc-400">
            <a
              href="#how-it-works"
              className="hover:text-zinc-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              How It Works
            </a>
            <a
              href="#views"
              className="hover:text-zinc-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Views
            </a>
            <a
              href="#spaces"
              className="hover:text-zinc-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Demo Spaces
            </a>
            <a
              href="#faq"
              className="hover:text-zinc-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              FAQ
            </a>
          </nav>

          <div className="shrink-0 flex items-center gap-2">
            <button
              type="button"
              onClick={() => (onOpenAuth ? onOpenAuth('signin') : onSignIn())}
              disabled={authBusy}
              className="px-3.5 py-2 text-xs font-medium rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#080808] text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-white/10 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => (onOpenAuth ? onOpenAuth('signup') : onSignIn())}
              disabled={authBusy}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#FF2469] text-white hover:bg-[#E11D58] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sign up
            </button>
          </div>
        </div>
      </header>

      <main className="relative z-10 flex-1">
        {/* 1. HERO + 3D TILTED REAL WISHLOOP WORKSPACE */}
        <section className="relative overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-[560px] opacity-50 dark:opacity-70"
          >
            <WaveGradientCanvas theme={theme} />
          </div>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-[620px] saasto-hero-glow"
          />

          <div className="relative max-w-6xl mx-auto px-6 pt-10 lg:pt-14 pb-10">
            <motion.div
              initial={{ opacity: 0, y: 28 }}
              animate={{ opacity: 1, y: 0 }}
              transition={SPRING_REVEAL}
              className="max-w-3xl mx-auto text-center space-y-4"
            >
              <h1 className="text-4xl sm:text-5xl lg:text-[3.5rem] font-bold tracking-tight text-zinc-900 dark:text-white leading-[1.06] [text-wrap:balance]">
                Share links, organize folders, and decide together.
              </h1>
              <p className="text-sm sm:text-base text-zinc-700 dark:text-zinc-300 leading-relaxed max-w-2xl mx-auto">
                Keep saved links, nested folders, isolated conversation threads, side-by-side comparisons, and insights inside one Private, Shared, or Public Space.
              </p>

              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => (onOpenAuth ? onOpenAuth('signup') : onSignIn())}
                  disabled={authBusy}
                  className="px-5 py-2.5 text-sm font-semibold rounded-xl bg-[#FF2469] text-white hover:bg-[#E11D58] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-lg shadow-[#FF2469]/20"
                >
                  {authBusy ? 'Connecting...' : 'Get Started Free'}
                </button>
                <button
                  type="button"
                  onClick={onLaunchDemo}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium rounded-xl border border-zinc-300 dark:border-white/20 bg-white/90 dark:bg-[#080808]/90 text-zinc-900 dark:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors whitespace-nowrap shrink-0 cursor-pointer backdrop-blur-sm"
                >
                  <span>Try Interactive Demo</span>
                  <ArrowUpRight className="w-4 h-4 text-[#E11D58] dark:text-[#FF4081]" />
                </button>
                <button
                  type="button"
                  onClick={onToggleTheme}
                  aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-sm font-medium rounded-xl border border-zinc-300 dark:border-white/20 bg-white/90 dark:bg-[#080808]/90 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors whitespace-nowrap shrink-0 cursor-pointer backdrop-blur-sm"
                >
                  {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                  <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
                </button>
              </div>

              {authError && (
                <p className="text-xs text-rose-600 dark:text-rose-400">{authError}</p>
              )}
            </motion.div>

            {/* 3D Perspective Real Updated WishLoop Workspace Preview */}
            <div ref={heroFrameRef} id="interactive-preview" className="mt-10 perspective-1200">
              <motion.div
                style={{ rotateX: heroRotateX, scale: heroScale }}
                initial={{ opacity: 0.5, y: 32 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
                className="rounded-2xl p-[1px] saasto-frame-glow"
              >
                <div className="relative rounded-2xl bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 overflow-hidden shadow-2xl shadow-black/10 dark:shadow-black/70">
                  <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[430px]">
                    {/* Authentic Updated WorkspaceSidebar Mirror */}
                    <aside className="lg:col-span-3 border-b lg:border-b-0 lg:border-r border-zinc-200 dark:border-white/10 bg-white dark:bg-[#040404] flex flex-col">
                      <div className="px-4 h-12 border-b border-zinc-200 dark:border-white/10 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <WishLoopLogo size="xs" alt="WishLoop" />
                          <span className="text-sm font-bold tracking-tight font-display text-zinc-900 dark:text-white uppercase truncate">
                            WISHLOOP
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={onLaunchDemo}
                          title="Open live workspace"
                          className="text-[10px] font-medium text-[#E11D58] dark:text-[#FF4081] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Open Demo
                        </button>
                      </div>

                      <div className="px-3 pt-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            setPreviewMode('folder');
                            setPreviewSearchOpen(true);
                          }}
                          className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-[11px] rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50/70 dark:bg-[#0E0E12] text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <Search className="w-3 h-3" />
                            <span>Search...</span>
                          </span>
                          <span className="font-mono text-[10px]">⌘K</span>
                        </button>
                      </div>

                      <div className="px-3 py-2.5 space-y-3 flex-1">
                        <nav className="space-y-0.5" aria-label="Workspace preview navigation">
                          {SIDEBAR_ITEMS.map((item) => {
                            const Icon = item.icon;
                            const isActive = item.preview === previewMode;
                            return (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => {
                                  if (item.preview) {
                                    setPreviewMode(item.preview);
                                    if (item.preview === 'conversation') {
                                      setConvSplitOpen(false);
                                    }
                                  } else {
                                    onLaunchDemo();
                                  }
                                }}
                                className={`w-full flex items-center gap-2 px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                                  isActive
                                    ? 'bg-zinc-900 text-white dark:bg-white/12 dark:text-white'
                                    : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-white/5 hover:text-zinc-900 dark:hover:text-white'
                                }`}
                              >
                                <Icon
                                  className={`w-3.5 h-3.5 shrink-0 ${
                                    isActive ? 'text-[#FF4081]' : 'text-zinc-400 dark:text-zinc-500'
                                  }`}
                                />
                                <span className="truncate">{item.label}</span>
                              </button>
                            );
                          })}
                        </nav>

                        <div className="pt-2.5 border-t border-zinc-200/80 dark:border-white/10 space-y-1">
                          <div className="px-2 flex items-center justify-between text-[10px] font-semibold text-zinc-400 dark:text-zinc-500">
                            <span>Folders</span>
                            <button
                              type="button"
                              onClick={onLaunchDemo}
                              title="Create folder, page, space, or link"
                              aria-label="Open create popup in demo"
                              className="w-5 h-5 rounded flex items-center justify-center hover:bg-zinc-100 dark:hover:bg-white/10 text-zinc-500 cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                          <div className="space-y-0.5 text-[11px] text-zinc-700 dark:text-zinc-300">
                            <button
                              type="button"
                              onClick={() => setPreviewMode('folder')}
                              className="w-full flex items-center gap-1.5 px-2 py-1 rounded-md hover:bg-zinc-100 dark:hover:bg-white/5 font-medium truncate cursor-pointer"
                            >
                              <Folder className="w-3 h-3 text-[#FF2469] shrink-0" />
                              <span className="truncate">Studio &amp; Home Upgrades</span>
                            </button>
                            <div className="pl-5 space-y-0.5 text-zinc-500 dark:text-zinc-400">
                              <div className="truncate py-0.5 text-zinc-900 dark:text-zinc-200">
                                Home Office Refresh
                              </div>
                              <div className="truncate py-0.5">Ergonomic Seating</div>
                              <div className="truncate py-0.5">Kitchen &amp; Travel</div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </aside>

                    {/* Main Interactive Workspace Pane */}
                    <div className="lg:col-span-9 flex flex-col bg-zinc-50/40 dark:bg-[#070709] relative">
                      {/* Authentic Updated Top Toolbar */}
                      <div className="px-4 h-12 border-b border-zinc-200 dark:border-white/10 bg-white dark:bg-[#050505] flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-xs min-w-0">
                          <span className="text-zinc-500 dark:text-zinc-400 truncate hidden sm:inline">
                            Studio &amp; Home Upgrades
                          </span>
                          <span className="text-zinc-300 dark:text-zinc-600 hidden sm:inline">/</span>
                          <span className="font-semibold text-zinc-900 dark:text-white truncate">
                            {previewMode === 'folder' && 'Home Office Refresh'}
                            {previewMode === 'conversation' && 'Conversation'}
                            {previewMode === 'comparison' && 'Compare'}
                            {previewMode === 'insights' && 'Insights'}
                          </span>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {previewMode === 'folder' && (
                            <>
                              <button
                                type="button"
                                onClick={() => setSelectionMode(true)}
                                title="Copy items (opens bottom selection bar)"
                                aria-label="Copy items"
                                className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                                  selectionMode
                                    ? 'bg-rose-50 dark:bg-[#FF2469]/15 text-[#E11D58] dark:text-[#FF4081]'
                                    : 'text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/10'
                                }`}
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setSelectionMode(true)}
                                title="Move items (opens bottom selection bar)"
                                aria-label="Move items"
                                className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                                  selectionMode
                                    ? 'bg-rose-50 dark:bg-[#FF2469]/15 text-[#E11D58] dark:text-[#FF4081]'
                                    : 'text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/10'
                                }`}
                              >
                                <FolderInput className="w-3.5 h-3.5" />
                              </button>

                              {/* Interactive Sort Dropdown */}
                              <div ref={sortRef} className="relative">
                                <button
                                  type="button"
                                  onClick={() => setSortOpen((v) => !v)}
                                  title="Sort items"
                                  aria-label="Sort items"
                                  className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                                    sortField
                                      ? 'bg-rose-50 dark:bg-[#FF2469]/15 text-[#E11D58] dark:text-[#FF4081]'
                                      : 'text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/10'
                                  }`}
                                >
                                  <ArrowUpDown className="w-3.5 h-3.5" />
                                </button>
                                {sortOpen && (
                                  <div className="absolute right-0 top-full mt-1.5 z-30 w-44 rounded-xl border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#111115] shadow-xl p-1 text-xs">
                                    {(
                                      [
                                        { id: 'title', label: 'Title' },
                                        { id: 'price', label: 'Price' },
                                        { id: 'status', label: 'Status' },
                                      ] as const
                                    ).map((opt) => {
                                      const active = sortField === opt.id;
                                      return (
                                        <button
                                          key={opt.id}
                                          type="button"
                                          onClick={() => handleSortOption(opt.id)}
                                          className={`w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 cursor-pointer ${
                                            active
                                              ? 'bg-rose-50 dark:bg-[#FF2469]/15 text-[#E11D58] dark:text-[#FF4081] font-medium'
                                              : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/5'
                                          }`}
                                        >
                                          <span>{opt.label}</span>
                                          {active && (
                                            <span className="inline-flex items-center gap-0.5 text-[10px]">
                                              {sortDir === 'asc' ? (
                                                <ArrowUp className="w-3 h-3" />
                                              ) : (
                                                <ArrowDown className="w-3 h-3" />
                                              )}
                                              {sortDir === 'asc' ? 'Asc' : 'Desc'}
                                            </span>
                                          )}
                                        </button>
                                      );
                                    })}
                                    {sortField && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setSortField(null);
                                          setSortOpen(false);
                                        }}
                                        className="w-full mt-0.5 pt-1 border-t border-zinc-200 dark:border-white/10 px-2.5 py-1 text-left text-[11px] text-zinc-500 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                                      >
                                        Reset default order
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>

                              <button
                                type="button"
                                onClick={onLaunchDemo}
                                title="Filter items (full controls in Demo)"
                                aria-label="Filter items"
                                className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/10 cursor-pointer"
                              >
                                <ListFilter className="w-3.5 h-3.5" />
                              </button>

                              {previewSearchOpen ? (
                                <div className="relative flex items-center">
                                  <Search className="w-3 h-3 text-zinc-400 absolute left-2 pointer-events-none" />
                                  <input
                                    type="text"
                                    value={previewSearch}
                                    onChange={(e) => setPreviewSearch(e.target.value)}
                                    placeholder="Search..."
                                    aria-label="Search folder preview"
                                    className="h-7 w-28 pl-6 pr-5 text-[11px] rounded-lg border border-zinc-200 dark:border-white/15 bg-zinc-50 dark:bg-[#0D0D12] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-[#FF2469]"
                                  />
                                  <button
                                    type="button"
                                    aria-label="Close search"
                                    onClick={() => {
                                      setPreviewSearch('');
                                      setPreviewSearchOpen(false);
                                    }}
                                    className="absolute right-1.5 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                                  >
                                    <X className="w-3 h-3" />
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setPreviewSearchOpen(true)}
                                  title="Search folder"
                                  aria-label="Search folder"
                                  className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/10 cursor-pointer"
                                >
                                  <Search className="w-3.5 h-3.5" />
                                </button>
                              )}

                              {/* View Mode Switcher (Content rotates 4 ways on re-click!) */}
                              <div className="hidden sm:flex items-center gap-0.5 p-0.5 rounded-lg bg-zinc-100 dark:bg-white/5 ml-1">
                                {(
                                  [
                                    { id: 'grid', label: 'Grid', icon: LayoutGrid },
                                    { id: 'content', label: 'Content', icon: FolderOpen },
                                    { id: 'list', label: 'List', icon: List },
                                  ] as const
                                ).map((v) => {
                                  const Icon = v.icon;
                                  const active = folderFormat === v.id;
                                  return (
                                    <button
                                      key={v.id}
                                      type="button"
                                      onClick={() => {
                                        if (v.id === 'content' && folderFormat === 'content') {
                                          rotateContentSide();
                                        } else {
                                          setFolderFormat(v.id);
                                        }
                                      }}
                                      title={
                                        v.id === 'content'
                                          ? `Content (Image: ${contentSide} — click again to rotate)`
                                          : v.label
                                      }
                                      className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                                        active
                                          ? 'bg-white dark:bg-[#16161B] text-zinc-900 dark:text-white shadow-xs'
                                          : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                                      }`}
                                    >
                                      <Icon className="w-3 h-3" />
                                      <span>{v.label}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            </>
                          )}

                          <button
                            type="button"
                            onClick={onLaunchDemo}
                            title="Open full workspace"
                            className="w-7 h-7 rounded-lg bg-[#FF2469] text-white flex items-center justify-center hover:bg-[#E11D58] transition-colors ml-1 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Workspace Body */}
                      <div className="p-4 flex-1">
                        {previewMode === 'folder' && (
                          <div className="space-y-3">
                            {folderFormat === 'content' && (
                              <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
                                <span>
                                  Content layout · Image on{' '}
                                  <button
                                    type="button"
                                    onClick={rotateContentSide}
                                    className="font-medium text-[#E11D58] dark:text-[#FF4081] hover:underline capitalize cursor-pointer"
                                  >
                                    {contentSide}
                                  </button>{' '}
                                  (click to rotate)
                                </span>
                                <span className="font-mono tabular-nums">
                                  {filteredStudioItems.length} items
                                </span>
                              </div>
                            )}

                            {folderFormat === 'content' && (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                {filteredStudioItems.map((item) => {
                                  const selected = selectedIds.includes(item.id);
                                  return (
                                    <div
                                      key={item.id}
                                      onClick={() =>
                                        selectionMode
                                          ? toggleSelectItem(item.id)
                                          : handleOpenConversation(item.id)
                                      }
                                      className={`flex ${contentFlexClass} rounded-xl border overflow-hidden bg-white dark:bg-[#0D0D11] transition-colors cursor-pointer ${
                                        selected
                                          ? 'border-[#FF2469] ring-1 ring-[#FF2469]/30'
                                          : 'border-zinc-200 dark:border-white/10 hover:border-zinc-300 dark:hover:border-white/25'
                                      }`}
                                    >
                                      <div
                                        onClick={(e) => {
                                          if (!selectionMode) {
                                            e.stopPropagation();
                                            rotateContentSide();
                                          }
                                        }}
                                        className={`relative ${contentImgSizeClass} bg-zinc-100 dark:bg-zinc-900 overflow-hidden`}
                                      >
                                        <img
                                          src={item.image}
                                          alt={item.title}
                                          referrerPolicy="no-referrer"
                                          decoding="async"
                                          className="w-full h-full object-cover"
                                        />
                                        {selectionMode && (
                                          <span
                                            className={`absolute top-1.5 left-1.5 w-4 h-4 rounded border flex items-center justify-center ${
                                              selected
                                                ? 'bg-[#FF2469] border-[#FF2469] text-white'
                                                : 'bg-white/90 border-zinc-300 dark:bg-zinc-900/90 dark:border-white/30'
                                            }`}
                                          >
                                            {selected && <Check className="w-2.5 h-2.5" />}
                                          </span>
                                        )}
                                      </div>
                                      <div className="p-2.5 min-w-0 flex-1 flex flex-col justify-between gap-1">
                                        <div>
                                          <div className="text-[10px] text-zinc-500 dark:text-zinc-400 truncate">
                                            {item.kind} ·{' '}
                                            <span className={STATUS_COLOR_MAP[item.status]}>
                                              {item.status}
                                            </span>
                                          </div>
                                          <div className="text-xs font-semibold text-zinc-900 dark:text-white line-clamp-2 leading-snug">
                                            {item.title}
                                          </div>
                                        </div>
                                        <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
                                          <span className="truncate">{item.source}</span>
                                          <span className="font-mono font-medium tabular-nums text-zinc-900 dark:text-white shrink-0">
                                            {item.priceLabel.replace(' USD', '')}
                                          </span>
                                        </div>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}

                            {folderFormat === 'grid' && (
                              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                                {filteredStudioItems.map((item) => {
                                  const selected = selectedIds.includes(item.id);
                                  return (
                                    <div
                                      key={item.id}
                                      onClick={() =>
                                        selectionMode
                                          ? toggleSelectItem(item.id)
                                          : handleOpenConversation(item.id)
                                      }
                                      className={`rounded-xl border overflow-hidden bg-white dark:bg-[#0D0D11] cursor-pointer transition-colors ${
                                        selected
                                          ? 'border-[#FF2469] ring-1 ring-[#FF2469]/30'
                                          : 'border-zinc-200 dark:border-white/10 hover:border-zinc-300 dark:hover:border-white/25'
                                      }`}
                                    >
                                      <div className="relative h-24 bg-zinc-100 dark:bg-zinc-900">
                                        <img
                                          src={item.image}
                                          alt={item.title}
                                          referrerPolicy="no-referrer"
                                          decoding="async"
                                          className="w-full h-full object-cover"
                                        />
                                        {selectionMode && (
                                          <span
                                            className={`absolute top-1.5 left-1.5 w-4 h-4 rounded border flex items-center justify-center ${
                                              selected
                                                ? 'bg-[#FF2469] border-[#FF2469] text-white'
                                                : 'bg-white/90 border-zinc-300 dark:bg-zinc-900/90 dark:border-white/30'
                                            }`}
                                          >
                                            {selected && <Check className="w-2.5 h-2.5" />}
                                          </span>
                                        )}
                                      </div>
                                      <div className="p-2.5 space-y-0.5">
                                        <div className="text-xs font-semibold text-zinc-900 dark:text-white truncate">
                                          {item.title}
                                        </div>
                                        <div className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                                          {item.priceLabel.replace(' USD', '')} ·{' '}
                                          <span className={STATUS_COLOR_MAP[item.status]}>
                                            {item.status}
                                          </span>
                                        </div>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}

                            {folderFormat === 'list' && (
                              <div className="divide-y divide-zinc-200 dark:divide-white/10 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#0D0D11] overflow-hidden">
                                {filteredStudioItems.map((item) => {
                                  const selected = selectedIds.includes(item.id);
                                  return (
                                    <div
                                      key={item.id}
                                      onClick={() =>
                                        selectionMode
                                          ? toggleSelectItem(item.id)
                                          : handleOpenConversation(item.id)
                                      }
                                      className="px-3 py-2.5 flex items-center justify-between gap-3 text-xs hover:bg-zinc-50 dark:hover:bg-white/[0.03] cursor-pointer"
                                    >
                                      <div className="flex items-center gap-2.5 min-w-0">
                                        {selectionMode && (
                                          <span
                                            className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                                              selected
                                                ? 'bg-[#FF2469] border-[#FF2469] text-white'
                                                : 'border-zinc-300 dark:border-white/30'
                                            }`}
                                          >
                                            {selected && <Check className="w-2.5 h-2.5" />}
                                          </span>
                                        )}
                                        <img
                                          src={item.image}
                                          alt={item.title}
                                          referrerPolicy="no-referrer"
                                          decoding="async"
                                          className="w-8 h-8 rounded object-cover shrink-0 bg-zinc-100 dark:bg-zinc-900"
                                        />
                                        <div className="min-w-0">
                                          <div className="font-medium text-zinc-900 dark:text-white truncate">
                                            {item.title}
                                          </div>
                                          <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                                            {item.source} · {item.folder}
                                          </div>
                                        </div>
                                      </div>
                                      <div className="flex items-center gap-3 shrink-0 text-[11px]">
                                        <span className={STATUS_COLOR_MAP[item.status]}>
                                          {item.status}
                                        </span>
                                        <span className="font-mono font-medium tabular-nums text-zinc-900 dark:text-white">
                                          {item.priceLabel.replace(' USD', '')}
                                        </span>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}

                            {/* Floating Bottom Selection Bar inside preview */}
                            <AnimatePresence>
                              {selectionMode && (
                                <motion.div
                                  initial={{ opacity: 0, y: 12 }}
                                  animate={{ opacity: 1, y: 0 }}
                                  exit={{ opacity: 0, y: 12 }}
                                  transition={{ duration: 0.18 }}
                                  className="flex justify-center pt-1"
                                >
                                  <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-900 dark:bg-[#141418] text-white border border-white/15 shadow-xl text-[11px]">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setSelectedIds(
                                          selectedIds.length === filteredStudioItems.length
                                            ? []
                                            : filteredStudioItems.map((i) => i.id)
                                        )
                                      }
                                      className="px-2 py-1 rounded-md hover:bg-white/10 font-medium cursor-pointer"
                                    >
                                      {selectedIds.length > 0
                                        ? `${selectedIds.length} selected`
                                        : 'Select all'}
                                    </button>
                                    <span className="w-px h-4 bg-white/20" />
                                    <button
                                      type="button"
                                      onClick={onLaunchDemo}
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md hover:bg-white/10 cursor-pointer"
                                    >
                                      <Copy className="w-3 h-3" />
                                      <span>Copy</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={onLaunchDemo}
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md hover:bg-white/10 cursor-pointer"
                                    >
                                      <FolderInput className="w-3 h-3" />
                                      <span>Move</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={onLaunchDemo}
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md hover:bg-rose-500/20 text-rose-300 cursor-pointer"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                      <span>Delete</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectionMode(false);
                                        setSelectedIds([]);
                                      }}
                                      aria-label="Close selection bar"
                                      className="w-6 h-6 rounded-md hover:bg-white/10 flex items-center justify-center cursor-pointer"
                                    >
                                      <X className="w-3 h-3" />
                                    </button>
                                  </div>
                                </motion.div>
                              )}
                            </AnimatePresence>
                          </div>
                        )}

                        {previewMode === 'conversation' && (
                          <div className="space-y-2">
                            {!convSplitOpen ? (
                              <div className="max-w-xl mx-auto py-1 space-y-2">
                                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                                  Conversation opens as a full tree. Click any item to split into two panels.
                                </p>
                                {convTreePanel}
                              </div>
                            ) : (
                              <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                                <div
                                  className={`md:col-span-5 ${
                                    convTreeSide === 'right' ? 'md:order-2' : 'md:order-1'
                                  }`}
                                >
                                  {convTreePanel}
                                </div>
                                <div
                                  className={`md:col-span-7 ${
                                    convTreeSide === 'right' ? 'md:order-1' : 'md:order-2'
                                  }`}
                                >
                                  {convThreadPanel}
                                </div>
                              </div>
                            )}
                          </div>
                        )}

                        {previewMode === 'comparison' && (
                          <div className="overflow-x-auto rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#0D0D11]">
                            <table className="w-full text-left border-collapse text-xs">
                              <thead>
                                <tr className="border-b border-zinc-200 dark:border-white/10 text-zinc-500 dark:text-zinc-400">
                                  <th className="py-2.5 px-3 font-semibold">Attribute</th>
                                  {STUDIO_ITEMS.map((item) => (
                                    <th
                                      key={item.id}
                                      className="py-2.5 px-3 font-semibold text-zinc-900 dark:text-white whitespace-nowrap"
                                    >
                                      {item.title.split(' ').slice(0, 2).join(' ')}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-zinc-200 dark:divide-white/10">
                                <tr>
                                  <td className="py-2.5 px-3 text-zinc-500 dark:text-zinc-400">
                                    Price
                                  </td>
                                  {STUDIO_ITEMS.map((item) => (
                                    <td
                                      key={item.id}
                                      className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap"
                                    >
                                      {item.priceLabel}
                                    </td>
                                  ))}
                                </tr>
                                <tr>
                                  <td className="py-2.5 px-3 text-zinc-500 dark:text-zinc-400">
                                    Status
                                  </td>
                                  {STUDIO_ITEMS.map((item) => (
                                    <td
                                      key={item.id}
                                      className={`py-2.5 px-3 font-medium whitespace-nowrap ${STATUS_COLOR_MAP[item.status]}`}
                                    >
                                      {item.status}
                                    </td>
                                  ))}
                                </tr>
                                <tr>
                                  <td className="py-2.5 px-3 text-zinc-500 dark:text-zinc-400">
                                    Frame
                                  </td>
                                  {STUDIO_ITEMS.map((item) => (
                                    <td key={item.id} className="py-2.5 px-3 whitespace-nowrap">
                                      {item.frame}
                                    </td>
                                  ))}
                                </tr>
                                <tr>
                                  <td className="py-2.5 px-3 text-zinc-500 dark:text-zinc-400">
                                    Warranty
                                  </td>
                                  {STUDIO_ITEMS.map((item) => (
                                    <td key={item.id} className="py-2.5 px-3 whitespace-nowrap">
                                      {item.warranty}
                                    </td>
                                  ))}
                                </tr>
                              </tbody>
                            </table>
                          </div>
                        )}

                        {previewMode === 'insights' && (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <div className="p-3.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#0D0D11] space-y-2">
                              <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
                                <span className="font-semibold text-zinc-900 dark:text-white">
                                  Studio Seating Prices
                                </span>
                                <span className="font-mono tabular-nums">USD</span>
                              </div>
                              <Suspense
                                fallback={
                                  <div className="w-full h-44 rounded-lg bg-zinc-100/70 dark:bg-white/[0.04]" />
                                }
                              >
                                <PriceCompareChart theme={theme} />
                              </Suspense>
                            </div>
                            <div className="p-3.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#0D0D11] space-y-2">
                              <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
                                <span className="font-semibold text-zinc-900 dark:text-white">
                                  Decision Status Mix
                                </span>
                                <span className="font-mono tabular-nums">19 demo items</span>
                              </div>
                              <Suspense
                                fallback={
                                  <div className="w-full h-44 rounded-lg bg-zinc-100/70 dark:bg-white/[0.04]" />
                                }
                              >
                                <DecisionMixChart theme={theme} />
                              </Suspense>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </motion.div>
            </div>
          </div>
        </section>

        {/* 2. TILTED PINK SCROLL-PARALLAX STRIP */}
        <div ref={stripSectionRef} className="py-6 overflow-hidden select-none">
          <div className="-rotate-1.5 scale-105 saasto-pink-strip py-3 border-y border-white/20 shadow-lg shadow-[#FF2469]/20">
            <motion.div
              style={{ x: stripTranslateX }}
              className="flex items-center gap-8 whitespace-nowrap text-xs sm:text-sm font-semibold tracking-wide text-white px-6 w-max"
            >
              {[...PINK_STRIP_PHRASES, ...PINK_STRIP_PHRASES, ...PINK_STRIP_PHRASES].map(
                (phrase, idx) => (
                  <span key={idx} className="inline-flex items-center gap-8">
                    <span>{phrase}</span>
                    <span aria-hidden="true" className="text-white/60">
                      /
                    </span>
                  </span>
                )
              )}
            </motion.div>
          </div>
        </div>

        {/* 3. HOW IT WORKS (3 Tight Cards) */}
        <section
          id="how-it-works"
          className="max-w-6xl mx-auto px-6 py-12 border-t border-zinc-200 dark:border-white/10 space-y-8"
        >
          <div className="max-w-2xl space-y-1.5">
            <div className="text-xs font-semibold text-[#E11D58] dark:text-[#FF4081]">
              How It Works
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 dark:text-white [text-wrap:balance]">
              Built around the way you actually organize links.
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {HOW_IT_WORKS_STEPS.map((step, idx) => (
              <motion.div
                key={step.num}
                initial={{ opacity: 0, y: 28 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.25 }}
                transition={{ ...SPRING_REVEAL, delay: idx * 0.08 }}
                className="p-5 rounded-2xl bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 space-y-3"
              >
                <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
                  <span className="font-mono font-semibold text-[#E11D58] dark:text-[#FF4081]">
                    {step.num}
                  </span>
                  <span className="truncate">{step.meta}</span>
                </div>
                <h3 className="text-base font-semibold text-zinc-900 dark:text-white">
                  {step.title}
                </h3>
                <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                  {step.body}
                </p>
              </motion.div>
            ))}
          </div>
        </section>

        {/* 4. REAL VIEWS & CHARTS BENTO (Compact Asymmetric Grid) */}
        <section
          id="views"
          className="max-w-6xl mx-auto px-6 py-12 border-t border-zinc-200 dark:border-white/10 space-y-8"
        >
          <div className="max-w-2xl space-y-1.5">
            <div className="text-xs font-semibold text-[#E11D58] dark:text-[#FF4081]">
              Workspace Views
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 dark:text-white [text-wrap:balance]">
              Every view inside WishLoop, synced to one dataset.
            </h2>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Price Chart (Real Studio Seating USD prices) */}
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={SPRING_REVEAL}
              className="lg:col-span-6 p-5 rounded-2xl bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 space-y-3"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-zinc-900 dark:text-white">
                  Insights · Studio Seating Prices
                </span>
                <span className="font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                  USD
                </span>
              </div>
              <Suspense
                fallback={<div className="w-full h-44 rounded-lg bg-zinc-100/70 dark:bg-white/[0.04]" />}
              >
                <PriceCompareChart theme={theme} />
              </Suspense>
            </motion.div>

            {/* Decision Status Mix (Real 19 Demo Nodes) */}
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ ...SPRING_REVEAL, delay: 0.08 }}
              className="lg:col-span-6 p-5 rounded-2xl bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 space-y-3"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-zinc-900 dark:text-white">
                  Insights · Decision Status Mix
                </span>
                <span className="font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                  19 demo items
                </span>
              </div>
              <Suspense
                fallback={<div className="w-full h-44 rounded-lg bg-zinc-100/70 dark:bg-white/[0.04]" />}
              >
                <DecisionMixChart theme={theme} />
              </Suspense>
            </motion.div>

            {/* Real Workspace Capabilities Strip (Strictly existing features) */}
            <div className="lg:col-span-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                {
                  label: 'Home & Messages',
                  desc: 'Custom Home blocks plus channels and direct messages with item attachments.',
                },
                {
                  label: 'Folders & Floating Dock',
                  desc: 'Grid, Content (4-way image), List, and Compact views with Copy, Move, and Delete bar.',
                },
                {
                  label: 'Conversation Split',
                  desc: 'Starts as a full tree with folder toggle; click any item to split left or right.',
                },
                {
                  label: 'People & Roles',
                  desc: 'Owner, Editor, and Viewer roles across Private, Shared, and Public Spaces.',
                },
              ].map((cap) => (
                <div
                  key={cap.label}
                  className="p-4 rounded-xl bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 space-y-1"
                >
                  <div className="text-xs font-semibold text-zinc-900 dark:text-white">
                    {cap.label}
                  </div>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                    {cap.desc}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 5. REAL DEMO SPACES MARQUEE (Single Tight Row — 100% Real demoSeed.ts Items) */}
        <section
          id="spaces"
          className="py-10 border-t border-zinc-200 dark:border-white/10 space-y-5 overflow-hidden marquee-group"
        >
          <div className="max-w-6xl mx-auto px-6 flex items-end justify-between gap-4 flex-wrap">
            <div className="space-y-1">
              <div className="text-xs font-semibold text-[#E11D58] dark:text-[#FF4081]">
                Inside Demo Mode
              </div>
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-zinc-900 dark:text-white">
                Explore real items across 3 sample Spaces.
              </h2>
            </div>
            <button
              type="button"
              onClick={onLaunchDemo}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#E11D58] dark:text-[#FF4081] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Launch Demo</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex gap-4 w-max animate-marquee-left px-4">
            {[...DEMO_MARQUEE_ITEMS, ...DEMO_MARQUEE_ITEMS].map((item, idx) => (
              <button
                key={idx}
                type="button"
                onClick={onLaunchDemo}
                className="w-72 shrink-0 flex items-center gap-3 p-2.5 rounded-xl bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 hover:border-[#FF2469]/40 transition-colors text-left cursor-pointer"
              >
                <img
                  src={item.image}
                  alt={item.title}
                  referrerPolicy="no-referrer"
                  loading="lazy"
                  decoding="async"
                  className="w-14 h-14 rounded-lg object-cover shrink-0 bg-zinc-100 dark:bg-zinc-900"
                />
                <div className="min-w-0 space-y-0.5">
                  <div className="text-[10px] text-zinc-500 dark:text-zinc-400 truncate">
                    {item.space} · {item.visibility}
                  </div>
                  <div className="text-xs font-semibold text-zinc-900 dark:text-white truncate">
                    {item.title}
                  </div>
                  <div className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 truncate">
                    {item.meta}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>

        {/* 6. COMPACT FAQ ACCORDION (4 Real Questions) */}
        <section
          id="faq"
          className="max-w-4xl mx-auto px-6 py-10 border-t border-zinc-200 dark:border-white/10 space-y-5"
        >
          <div className="space-y-1">
            <div className="text-xs font-semibold text-[#E11D58] dark:text-[#FF4081]">FAQ</div>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-zinc-900 dark:text-white">
              Quick answers
            </h2>
          </div>

          <div className="divide-y divide-zinc-200 dark:divide-white/10 border-y border-zinc-200 dark:border-white/10">
            {FAQ_ITEMS.map((item) => {
              const isOpen = openFaq === item.num;
              return (
                <div key={item.num}>
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? '' : item.num)}
                    className="w-full py-3.5 flex items-center justify-between gap-4 text-left cursor-pointer"
                  >
                    <div className="flex items-baseline gap-3 min-w-0">
                      <span className="font-mono text-xs text-[#E11D58] dark:text-[#FF4081] shrink-0">
                        {item.num}
                      </span>
                      <span className="text-sm font-medium text-zinc-900 dark:text-white">
                        {item.q}
                      </span>
                    </div>
                    <ChevronDown
                      className={`w-4 h-4 text-zinc-500 shrink-0 transition-transform duration-200 ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="pb-3.5 pl-7 pr-6 text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* 7. COMPACT PRE-FOOTER CTA WITH TILTED CONTENT CARD */}
        <section className="max-w-6xl mx-auto px-6 pb-12">
          <div className="relative rounded-3xl overflow-hidden border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#080808] p-7 sm:p-10">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 opacity-25 dark:opacity-50"
            >
              <WaveGradientCanvas theme={theme} />
            </div>

            <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-7 space-y-3">
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 dark:text-white [text-wrap:balance]">
                  Ready to try the updated WishLoop workspace?
                </h2>
                <p className="text-sm text-zinc-600 dark:text-zinc-300 max-w-lg leading-relaxed">
                  Create your own Space or jump straight into the interactive demo with Owner, Editor, and Viewer role previewing.
                </p>
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => (onOpenAuth ? onOpenAuth('signup') : onSignIn())}
                    disabled={authBusy}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-semibold rounded-xl bg-[#FF2469] text-white hover:bg-[#E11D58] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>{authBusy ? 'Signing in...' : 'Open WishLoop'}</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={onLaunchDemo}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium rounded-xl border border-zinc-300 dark:border-white/20 bg-white/90 dark:bg-[#0D0D10]/90 text-zinc-900 dark:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>Try Interactive Demo</span>
                  </button>
                </div>
              </div>

              {/* Tilted Mini Content Card (matches real Folder Content view) */}
              <div className="lg:col-span-5">
                <button
                  type="button"
                  onClick={onLaunchDemo}
                  className="w-full text-left rotate-2 hover:rotate-0 transition-transform duration-300 rounded-2xl bg-white dark:bg-[#0C0C0F] border border-zinc-200 dark:border-white/15 overflow-hidden shadow-xl flex flex-row cursor-pointer"
                >
                  <img
                    src={DEMO_IMAGES.aeronChair}
                    alt="Herman Miller Aeron Size B"
                    referrerPolicy="no-referrer"
                    loading="lazy"
                    decoding="async"
                    className="w-28 h-28 object-cover shrink-0 bg-zinc-100 dark:bg-zinc-900"
                  />
                  <div className="p-4 flex flex-col justify-between min-w-0 flex-1">
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      Variant ·{' '}
                      <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                        Selected
                      </span>
                    </div>
                    <div className="text-sm font-semibold text-zinc-900 dark:text-white truncate">
                      Size B · Graphite + PostureFit SL
                    </div>
                    <div className="text-xs font-mono tabular-nums text-zinc-600 dark:text-zinc-300">
                      $1,520 USD · store.hermanmiller.com
                    </div>
                  </div>
                </button>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* QUIET COMPACT FOOTER */}
      <footer className="relative z-10 border-t border-zinc-200 dark:border-white/10 bg-white dark:bg-[#010101]">
        <div className="max-w-6xl mx-auto px-6 py-8 grid grid-cols-1 sm:grid-cols-3 gap-6 text-xs">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2.5">
              <WishLoopLogo size="sm" alt="WishLoop" />
              <span className="font-display font-bold text-base text-zinc-900 dark:text-white uppercase tracking-tight">
                WISHLOOP
              </span>
            </div>
            <p className="text-zinc-500 dark:text-zinc-400 leading-relaxed">
              Shared folders, isolated threads, and structured decisions.
            </p>
          </div>

          <div className="flex flex-wrap gap-x-5 gap-y-2 items-start text-zinc-500 dark:text-zinc-400">
            <a href="#how-it-works" className="hover:text-zinc-900 dark:hover:text-white">
              How It Works
            </a>
            <a href="#views" className="hover:text-zinc-900 dark:hover:text-white">
              Views
            </a>
            <a href="#spaces" className="hover:text-zinc-900 dark:hover:text-white">
              Demo Spaces
            </a>
            <a href="#faq" className="hover:text-zinc-900 dark:hover:text-white">
              FAQ
            </a>
          </div>

          <div className="flex flex-wrap sm:justify-end gap-x-5 gap-y-2 items-start text-zinc-500 dark:text-zinc-400">
            <button
              type="button"
              onClick={onLaunchDemo}
              className="hover:text-zinc-900 dark:hover:text-white cursor-pointer"
            >
              Interactive Demo
            </button>
            <button
              type="button"
              onClick={() => (onOpenAuth ? onOpenAuth('signin') : onSignIn())}
              className="hover:text-zinc-900 dark:hover:text-white cursor-pointer"
            >
              Sign in / Sign up
            </button>
            <button
              type="button"
              onClick={() => setFeedbackOpen(true)}
              className="hover:text-zinc-900 dark:hover:text-white cursor-pointer"
            >
              Feedback
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              className="hover:text-zinc-900 dark:hover:text-white cursor-pointer"
            >
              {theme === 'dark' ? 'Light theme' : 'Dark theme'}
            </button>
          </div>
        </div>
      </footer>

      {feedbackOpen && (
        <Suspense fallback={null}>
          <FeedbackModal
            open={feedbackOpen}
            onClose={() => setFeedbackOpen(false)}
            user={auth.currentUser}
            source="homepage"
            onRequestSignIn={() => (onOpenAuth ? onOpenAuth('signin') : onSignIn())}
          />
        </Suspense>
      )}
    </div>
  );
}
