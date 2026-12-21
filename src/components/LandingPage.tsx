import { useEffect, useRef, useState } from 'react';
import Lenis from 'lenis';
import { AnimatePresence, motion, useScroll, useTransform } from 'motion/react';
import {
  ArrowUpRight,
  BarChart3,
  Bell,
  CheckCircle2,
  ChevronDown,
  GitBranch,
  History,
  Inbox,
  Layers,
  Link2,
  ListTree,
  Lock,
  MessageSquare,
  Moon,
  Repeat,
  Search,
  ShieldCheck,
  Sun,
  Table2,
  Users,
} from 'lucide-react';
import { WaveGradientCanvas } from './WaveGradientCanvas';
import {
  BranchActivityChart,
  DecisionMixChart,
  PriceCompareChart,
  SpecBenchmarkChart,
} from './WishLoopCharts';

interface LandingPageProps {
  theme: 'light' | 'dark';
  authBusy: boolean;
  authError: string;
  onSignIn: () => void;
  onOpenAuth?: (mode: 'signin' | 'signup') => void;
  onLaunchDemo: () => void;
  onToggleTheme: () => void;
}

type PreviewMode = 'conversation' | 'tree' | 'compare' | 'charts';
type ViewTab = 'conversation' | 'tree' | 'cards' | 'comparison' | 'analytics';

const SPRING_REVEAL = {
  type: 'spring' as const,
  stiffness: 150,
  damping: 30,
  mass: 1,
};

const HERO_BRANCHES = [
  {
    id: 'root',
    kind: 'Loop',
    title: 'Herman Miller Aeron Chair',
    source: 'store.hermanmiller.com',
    price: '₹1,19,900 INR',
    status: 'Shortlisted',
    msgs: 4,
    author: 'Maya',
    image: '/src/assets/images/product_ergonomic_chair_1797437792980.jpg',
    comments: [
      {
        author: 'Maya',
        time: '2h ago',
        body: 'Benchmarked the breathable Pellicle mesh for all-day studio sessions. Keeping this as the main Loop.',
      },
      {
        author: 'Liam',
        time: '1h ago',
        body: 'Agreed. Let us branch the Steelcase Leap V2 alongside it and check Size B vs Size C in a dedicated variant.',
      },
    ],
  },
  {
    id: 'alt',
    kind: 'Alternative',
    title: 'Steelcase Leap V2',
    source: 'store.steelcase.com',
    price: '₹1,07,900 INR',
    status: 'Input requested',
    msgs: 3,
    author: 'Liam',
    image: '/src/assets/images/product_mechanical_keyboard_1797437794265.jpg',
    comments: [
      {
        author: 'Liam',
        time: '45m ago',
        body: 'Lower lumbar flex adjusts cleanly when leaning back. Requested feedback from Maya before shortlisting.',
      },
    ],
  },
  {
    id: 'variant',
    kind: 'Variant',
    title: 'Size B Graphite + PostureFit SL',
    source: 'store.hermanmiller.com',
    price: '₹1,25,900 INR',
    status: 'Selected',
    msgs: 2,
    author: 'Maya',
    image: '/src/assets/images/product_ceramic_kettle_1797437794074.jpg',
    comments: [
      {
        author: 'Maya',
        time: '20m ago',
        body: 'Size B fits both of us at the shared desk and Graphite matches the oak monitor riser.',
      },
    ],
  },
];

const PINK_STRIP_PHRASES = [
  'Share any link from any site',
  'Branch parallel alternatives',
  'Isolate every variant thread',
  'Compare prices & specs side by side',
  'Preserve immutable decision history',
  'Resolve open Action Inbox requests',
];

const LINK_SOURCES = [
  { category: 'Furniture & Home', examples: 'Herman Miller · Article · Crate & Barrel' },
  { category: 'Desk & Electronics', examples: 'Keychron · Sony · Apple · B&H' },
  { category: 'Kitchen & Coffee', examples: 'Fellow · Breville · Williams Sonoma' },
  { category: 'Travel & Luggage', examples: 'Peak Design · Away · Rimowa' },
  { category: 'Apparel & Gear', examples: 'Patagonia · Arc’teryx · Bellroy' },
  { category: 'Articles & Specs', examples: 'Manual overrides for any private URL' },
];

const HOW_IT_WORKS_STEPS = [
  {
    num: '01',
    title: 'Create a Private or Shared Space',
    body: 'Start a solo wishlist or invite partners, friends, or teammates with database-enforced Owner, Editor, or Viewer permissions.',
    previewTitle: 'Studio & Home Upgrades',
    previewMeta: 'Shared Space · 3 members · 2 collections',
  },
  {
    num: '02',
    title: 'Share Links & Branch Every Option',
    body: 'Paste any URL to extract its card image, title, and price—or enter details manually—then branch alternatives, variants, and subtopics.',
    previewTitle: 'Herman Miller Aeron Loop',
    previewMeta: '1 Alternative · 1 Variant · 1 Subtopic',
  },
  {
    num: '03',
    title: 'Compare & Finalize Without Losing Context',
    body: 'Discuss each branch in isolation, track responses in Action Inbox, compare specs side by side, and log final decisions permanently.',
    previewTitle: 'Size B + PostureFit SL',
    previewMeta: 'Selected · 9 isolated replies preserved',
  },
];

const BENEFITS = [
  {
    icon: Layers,
    title: 'Unified Decision Spaces',
    body: 'Group shared items by occasion or collection so home projects, gifts, and trips never bury each other.',
  },
  {
    icon: MessageSquare,
    title: 'Isolated Branch Threads',
    body: 'Color questions stay inside the color Variant; competing products stay inside Alternative branches.',
  },
  {
    icon: GitBranch,
    title: 'Parallel Choices up to 6 Levels',
    body: 'Expand from a single shared URL into Alternatives, Variants, and focused Subtopics cleanly.',
  },
  {
    icon: Inbox,
    title: 'Targeted Action Inbox',
    body: 'Surface @member input requests, unresolved Loops, and scheduled reminder dates in one queue.',
  },
  {
    icon: ShieldCheck,
    title: 'Role-Enforced Access',
    body: 'Invite collaborators as Editors or read-only Viewers while keeping finalized choices locked by Owners.',
  },
  {
    icon: History,
    title: 'Searchable Decision Audit',
    body: 'Rejected and postponed options retain every comment and rationale so your group never re-debates twice.',
  },
];

const VIEW_TABS: {
  id: ViewTab;
  label: string;
  headline: string;
  summary: string;
  bullets: string[];
}[] = [
  {
    id: 'conversation',
    label: 'Conversation',
    headline: 'Isolated branch threads that never cross wires.',
    summary:
      'Every Loop, parallel alternative, color or size variant, and focused subtopic carries its own dedicated discussion and reply chain.',
    bullets: [
      'Direct replies and targeted input requests (@member or everyone)',
      'Inline immutable decision log whenever status changes',
      'Sub-branch navigation keeps parent and child context one click away',
    ],
  },
  {
    id: 'tree',
    label: 'Tree Outline',
    headline: 'See the entire decision hierarchy at a glance.',
    summary:
      'Expand or collapse nested branches up to six levels deep to trace how an initial link evolved into concrete variants and subtopics.',
    bullets: [
      'Clear nesting across Loops, Alternatives, Variants, and Subtopics',
      'Instant counts of branch messages and unresolved input requests',
      'Create new child branches directly from any node in the tree',
    ],
  },
  {
    id: 'cards',
    label: 'Smart Cards',
    headline: 'Clean visual gallery for every shared link.',
    summary:
      'Review product photography, source domain, pricing, collection tags, sharer attribution, and current decision status in one grid.',
    bullets: [
      'Automatic OpenGraph & price extraction with manual editing fallback',
      'Collection and occasion filtering inside private or shared Spaces',
      'Resilient card frames even when websites block preview images',
    ],
  },
  {
    id: 'comparison',
    label: 'Comparison Table',
    headline: 'Compare specs, prices, and decisions side by side.',
    summary:
      'Pull the original Loop and all parallel choices into a structured table aligned by price, source, status, specs, and notes.',
    bullets: [
      'Tabular price alignment and custom specification rows',
      'Quick shortlist, select, reject, or finalize actions per column',
      'Jump straight into any column thread without losing your place',
    ],
  },
  {
    id: 'analytics',
    label: 'Visual Charts',
    headline: 'Visualize price spreads and decision progress instantly.',
    summary:
      'Inspect price deltas across alternatives, weekly discussion momentum, and status distribution across your Space.',
    bullets: [
      'Compare upfront costs across base Loops, alternatives, and upgrades',
      'Track Exploring, Shortlisted, Selected, and Finalized counts',
      'Spot unanswered branches before a group deadline hits',
    ],
  },
];

const TICKER_ROW_1 = [
  {
    space: 'Studio & Home Upgrades',
    role: 'Shared · 3 members',
    title: 'Herman Miller Aeron vs. Steelcase Leap V2',
    outcome: 'Size B Graphite selected after 9 isolated branch replies',
    author: 'Maya Lin · Owner',
  },
  {
    space: 'Weekend Cabin Trip',
    role: 'Shared · 4 members',
    title: '38L Leather Carry-On vs. Ripstop Weekender',
    outcome: 'Postponed with Dec 28 reminder; full spec notes kept',
    author: 'Liam Patel · Editor',
  },
  {
    space: 'Kitchen Espresso Bar',
    role: 'Shared · 2 members',
    title: 'Fellow Stagg EKG Pro (Matte Black + Walnut)',
    outcome: 'Finalized and locked by Owner with counter clearance check',
    author: 'Maya Lin · Owner',
  },
  {
    space: 'Personal Audio Wishlist',
    role: 'Private Space',
    title: 'Sennheiser HD 660S2 vs. Sony WH-1000XM5',
    outcome: 'Open-back shortlisted for desk; ANC compared for travel',
    author: 'Private Wishlist',
  },
];

const TICKER_ROW_2 = [
  {
    space: 'Living Room Refresh',
    role: 'Shared · 2 members',
    title: 'Walnut Modular Sofa · Performance Bouclé Swatch',
    outcome: 'Fabric variant thread kept separate from frame dimensions',
    author: 'Noah Brooks · Viewer',
  },
  {
    space: 'Q1 Engineering Gear',
    role: 'Shared · 5 members',
    title: 'Keychron Q2 Pro + Silent Tactile Switch Variant',
    outcome: 'Audio test notes attached inside switch subtopic branch',
    author: 'Liam Patel · Editor',
  },
  {
    space: 'Anniversary Gift Ideas',
    role: 'Private Space',
    title: 'Ceramic Pour-Over Carafe & Linen Apron Loop',
    outcome: '2 alternatives compared by price and delivery window',
    author: 'Private Wishlist',
  },
  {
    space: 'Backyard Lighting Plan',
    role: 'Shared · 3 members',
    title: 'Warm 2700K Festoon String Lights · 48ft Variant',
    outcome: 'Action Inbox request resolved by partner on sizing',
    author: 'Maya Lin · Owner',
  },
];

const FAQ_ITEMS = [
  {
    num: '01',
    q: 'How is a Loop different from a regular bookmark folder or group chat?',
    a: 'Group chats bury older links beneath new messages, while bookmark folders strip away all conversation. WishLoop binds each shared link to a structured tree where alternatives, variants, and subtopics each keep their own isolated discussion and decision status.',
  },
  {
    num: '02',
    q: 'What happens to discussions when we reject or finalize an option?',
    a: 'Nothing is erased. Rejecting, postponing, or finalizing appends an immutable decision event with optional rationale while keeping every comment and reply searchable so your Space always remembers why a choice was made.',
  },
  {
    num: '03',
    q: 'Can I paste links from any store or website?',
    a: 'Yes. WishLoop extracts page titles, preview images, source domains, and pricing whenever metadata is available, and lets you edit any field manually whenever a site blocks automated previews.',
  },
  {
    num: '04',
    q: 'How do Private and Shared Spaces control access?',
    a: 'Private Spaces are visible strictly to you. Shared Spaces use invite links with explicit Owner, Editor, or Viewer roles enforced directly in database security rules.',
  },
  {
    num: '05',
    q: 'How does the Action Inbox help groups move forward?',
    a: 'Action Inbox aggregates every unresolved input request directed to you, Loops still awaiting a decision, and scheduled reminder dates across all of your Spaces.',
  },
  {
    num: '06',
    q: 'Can I try WishLoop before signing in with Google?',
    a: 'Yes. Click Try Interactive Demo anywhere on this page to explore a full collaborative workspace with branching, isolated threads, charts, Action Inbox, and member-role switching right in your browser.',
  },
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
  const [selectedBranchId, setSelectedBranchId] = useState<string>('root');
  const [activeViewTab, setActiveViewTab] = useState<ViewTab>('conversation');
  const [openFaq, setOpenFaq] = useState<string>('01');

  const heroFrameRef = useRef<HTMLDivElement | null>(null);
  const stripSectionRef = useRef<HTMLDivElement | null>(null);

  // Lenis Smooth Scroll
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const lenis = new Lenis({
      duration: 1.15,
      smoothWheel: true,
      touchMultiplier: 1.5,
    });

    let rafId = 0;
    const raf = (time: number) => {
      lenis.raf(time);
      rafId = requestAnimationFrame(raf);
    };
    rafId = requestAnimationFrame(raf);

    return () => {
      cancelAnimationFrame(rafId);
      lenis.destroy();
    };
  }, []);

  // 3D Hero Perspective Scroll Tilt-Up
  const { scrollYProgress: heroScrollProgress } = useScroll({
    target: heroFrameRef,
    offset: ['start end', 'center center'],
  });
  const heroRotateX = useTransform(heroScrollProgress, [0, 1], [16, 0]);
  const heroScale = useTransform(heroScrollProgress, [0, 1], [0.92, 1]);

  // Tilted Pink Strip Scroll Parallax
  const { scrollYProgress: stripScrollProgress } = useScroll({
    target: stripSectionRef,
    offset: ['start end', 'end start'],
  });
  const stripTranslateX = useTransform(stripScrollProgress, [0, 1], ['0%', '-16%']);

  const activeBranch =
    HERO_BRANCHES.find((b) => b.id === selectedBranchId) || HERO_BRANCHES[0];
  const activeTabInfo =
    VIEW_TABS.find((t) => t.id === activeViewTab) || VIEW_TABS[0];

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-[#010101] text-zinc-900 dark:text-zinc-100 flex flex-col relative overflow-x-hidden">
      {/* Subtle Film Grain Overlay */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 saasto-grain opacity-[0.025] dark:opacity-[0.045] z-50"
      />

      {/* 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 w-full border-b border-zinc-200/80 dark:border-white/10 bg-white/85 dark:bg-[#010101]/85 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <a
            href="/"
            className="text-lg font-bold tracking-tight text-zinc-900 dark:text-white whitespace-nowrap shrink-0 font-display"
          >
            WishLoop
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-zinc-600 dark:text-zinc-400">
            <a
              href="#how-it-works"
              className="hover:text-zinc-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              How It Works
            </a>
            <a
              href="#features"
              className="hover:text-zinc-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Features
            </a>
            <a
              href="#workflow"
              className="hover:text-zinc-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Workflow
            </a>
            <a
              href="#views"
              className="hover:text-zinc-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Views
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
        {/* 1. HERO WITH WEBGL WAVE GRADIENT + 3D TILTED WORKSPACE */}
        <section className="relative overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-[680px] opacity-55 dark:opacity-75"
          >
            <WaveGradientCanvas theme={theme} />
          </div>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-[760px] saasto-hero-glow"
          />

          <div className="relative max-w-6xl mx-auto px-6 pt-14 lg:pt-20 pb-14">
            <motion.div
              initial={{ opacity: 0, y: 36 }}
              animate={{ opacity: 1, y: 0 }}
              transition={SPRING_REVEAL}
              className="max-w-3xl mx-auto text-center space-y-6"
            >
              <h1 className="text-4xl sm:text-5xl lg:text-[3.75rem] font-bold tracking-tight text-zinc-900 dark:text-white leading-[1.06] [text-wrap:balance]">
                Share links, branch every choice, and decide together.
              </h1>
              <p className="text-base sm:text-lg text-zinc-700 dark:text-zinc-300 leading-relaxed max-w-2xl mx-auto">
                WishLoop turns scattered product and article links into structured decision Loops. Compare parallel alternatives, discuss variants and subtopics in isolated threads, and preserve every final choice.
              </p>

              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => (onOpenAuth ? onOpenAuth('signup') : onSignIn())}
                  disabled={authBusy}
                  className="px-6 py-3 text-sm font-semibold rounded-xl bg-[#FF2469] text-white hover:bg-[#E11D58] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-lg shadow-[#FF2469]/20"
                >
                  {authBusy ? 'Connecting...' : 'Get Started Free'}
                </button>
                <button
                  type="button"
                  onClick={onLaunchDemo}
                  className="inline-flex items-center gap-1.5 px-5 py-3 text-sm font-medium rounded-xl border border-zinc-300 dark:border-white/20 bg-white/90 dark:bg-[#080808]/90 text-zinc-900 dark:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors whitespace-nowrap shrink-0 cursor-pointer backdrop-blur-sm"
                >
                  <span>Try Interactive Demo</span>
                  <ArrowUpRight className="w-4 h-4 text-[#E11D58] dark:text-[#FF4081]" />
                </button>
                <button
                  type="button"
                  onClick={onToggleTheme}
                  aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
                  className="inline-flex items-center gap-2 px-4 py-3 text-sm font-medium rounded-xl border border-zinc-300 dark:border-white/20 bg-white/90 dark:bg-[#080808]/90 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors whitespace-nowrap shrink-0 cursor-pointer backdrop-blur-sm"
                >
                  {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                  <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
                </button>
              </div>

              {authError && (
                <p className="text-xs text-rose-600 dark:text-rose-400">{authError}</p>
              )}
            </motion.div>

            {/* 3D Perspective Scroll-Revealed Interactive Workspace */}
            <div ref={heroFrameRef} id="interactive-preview" className="mt-12 lg:mt-16 perspective-1200">
              <motion.div
                style={{ rotateX: heroRotateX, scale: heroScale }}
                initial={{ opacity: 0.45, y: 40 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.75, ease: [0.16, 1, 0.3, 1] }}
                className="rounded-2xl p-[1px] saasto-frame-glow"
              >
                <div className="rounded-2xl bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 overflow-hidden shadow-2xl shadow-black/10 dark:shadow-black/70">
                  {/* Preview Chrome */}
                  <div className="px-5 py-3 border-b border-zinc-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-3 bg-zinc-50/90 dark:bg-[#050505]">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-2.5 h-2.5 rounded-full bg-zinc-300 dark:bg-white/15 shrink-0" />
                      <span className="w-2.5 h-2.5 rounded-full bg-zinc-300 dark:bg-white/15 shrink-0" />
                      <span className="w-2.5 h-2.5 rounded-full bg-zinc-300 dark:bg-white/15 shrink-0" />
                      <span className="ml-2 text-xs text-zinc-500 dark:text-zinc-400 truncate">
                        Studio &amp; Home Upgrades · Shared Space
                      </span>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      <div className="flex items-center gap-1 p-1 rounded-lg bg-zinc-200/70 dark:bg-white/5">
                        {(
                          [
                            { id: 'conversation', label: 'Conversation', icon: MessageSquare },
                            { id: 'tree', label: 'Tree', icon: ListTree },
                            { id: 'compare', label: 'Compare', icon: Table2 },
                            { id: 'charts', label: 'Charts', icon: BarChart3 },
                          ] as const
                        ).map((m) => {
                          const Icon = m.icon;
                          const active = previewMode === m.id;
                          return (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => setPreviewMode(m.id)}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                                active
                                  ? 'bg-white dark:bg-[#141416] text-zinc-900 dark:text-white shadow-xs'
                                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                              }`}
                            >
                              <Icon className="w-3.5 h-3.5" />
                              <span>{m.label}</span>
                            </button>
                          );
                        })}
                      </div>

                      <button
                        type="button"
                        onClick={onLaunchDemo}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0D0D10] text-zinc-800 dark:text-zinc-200 hover:border-[#FF2469]/50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <span>Open full demo</span>
                        <ArrowUpRight className="w-3.5 h-3.5 text-[#E11D58] dark:text-[#FF4081]" />
                      </button>
                    </div>
                  </div>

                  {/* Preview Body */}
                  <div className="grid grid-cols-1 lg:grid-cols-12">
                    <div className="lg:col-span-3 border-b lg:border-b-0 lg:border-r border-zinc-200 dark:border-white/10 p-4 space-y-5 bg-zinc-50/40 dark:bg-[#040404]">
                      <div className="space-y-1">
                        <div className="px-3 py-2 rounded-lg bg-gradient-to-r from-[#FF2469] to-[#FF2469]/25 text-white text-xs font-semibold flex items-center gap-2">
                          <Repeat className="w-3.5 h-3.5 shrink-0" />
                          <span>Workspace</span>
                        </div>
                        <div className="px-3 py-2 rounded-lg text-zinc-600 dark:text-zinc-400 text-xs flex items-center justify-between">
                          <span className="inline-flex items-center gap-2">
                            <Inbox className="w-3.5 h-3.5 shrink-0" />
                            Action Inbox
                          </span>
                          <span className="font-mono text-[11px] tabular-nums text-[#E11D58] dark:text-[#FF4081]">
                            2
                          </span>
                        </div>
                        <div className="px-3 py-2 rounded-lg text-zinc-600 dark:text-zinc-400 text-xs flex items-center gap-2">
                          <Users className="w-3.5 h-3.5 shrink-0" />
                          <span>Members &amp; Roles</span>
                        </div>
                      </div>

                      <div className="pt-3 border-t border-zinc-200 dark:border-white/10 space-y-1.5">
                        <div className="px-2 text-[11px] font-semibold text-zinc-500 dark:text-zinc-500">
                          Active Loop Branches
                        </div>
                        {HERO_BRANCHES.map((branch) => {
                          const active = branch.id === selectedBranchId;
                          return (
                            <button
                              key={branch.id}
                              type="button"
                              onClick={() => setSelectedBranchId(branch.id)}
                              className={`w-full text-left px-3 py-2 rounded-lg text-xs transition-colors cursor-pointer space-y-0.5 ${
                                active
                                  ? 'bg-rose-50 dark:bg-[#FF2469]/15 text-zinc-900 dark:text-white border border-rose-200 dark:border-[#FF2469]/40'
                                  : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-white/5 border border-transparent'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                                <span>{branch.kind}</span>
                                <span className="font-mono tabular-nums">{branch.msgs} msgs</span>
                              </div>
                              <div className="font-medium truncate text-zinc-900 dark:text-zinc-100">
                                {branch.title}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="lg:col-span-9 p-5 sm:p-6">
                      {previewMode === 'conversation' && (
                        <div className="space-y-5">
                          <div className="flex flex-col sm:flex-row gap-4 items-start">
                            <div className="w-full sm:w-44 h-32 rounded-xl overflow-hidden border border-zinc-200 dark:border-white/10 shrink-0 bg-zinc-100 dark:bg-zinc-900">
                              <img
                                src={activeBranch.image}
                                alt={activeBranch.title}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            </div>
                            <div className="flex-1 min-w-0 space-y-2">
                              <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                                <span>{activeBranch.kind}</span>
                                <span aria-hidden="true">·</span>
                                <span className="text-[#E11D58] dark:text-[#FF4081] font-medium">
                                  {activeBranch.status}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono font-semibold text-zinc-900 dark:text-white tabular-nums">
                                  {activeBranch.price}
                                </span>
                              </div>
                              <h2 className="text-lg font-semibold text-zinc-900 dark:text-white">
                                {activeBranch.title}
                              </h2>
                              <div className="text-xs text-zinc-500 dark:text-zinc-400">
                                {activeBranch.source} · Shared by {activeBranch.author}
                              </div>
                            </div>
                          </div>

                          <div className="pt-4 border-t border-zinc-200 dark:border-white/10 space-y-3">
                            <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
                              <span className="font-medium text-zinc-900 dark:text-zinc-200">
                                Isolated Branch Discussion
                              </span>
                              <span>{activeBranch.comments.length} shown</span>
                            </div>
                            <div className="space-y-2.5">
                              {activeBranch.comments.map((c, idx) => (
                                <div
                                  key={idx}
                                  className="p-3.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50/70 dark:bg-[#0D0D0F] space-y-1"
                                >
                                  <div className="flex items-center justify-between text-xs">
                                    <span className="font-semibold text-zinc-900 dark:text-white">
                                      {c.author}
                                    </span>
                                    <span className="font-mono text-[11px] text-zinc-400">
                                      {c.time}
                                    </span>
                                  </div>
                                  <p className="text-xs sm:text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed">
                                    {c.body}
                                  </p>
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      )}

                      {previewMode === 'tree' && (
                        <div className="space-y-3">
                          <div className="text-xs text-zinc-500 dark:text-zinc-400 pb-2 border-b border-zinc-200 dark:border-white/10">
                            Full nested hierarchy — click any node to inspect its isolated thread
                          </div>
                          <div className="space-y-2">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedBranchId('root');
                                setPreviewMode('conversation');
                              }}
                              className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50/70 dark:bg-[#0D0D0F] text-xs cursor-pointer hover:border-[#FF2469]/50"
                            >
                              <span className="font-medium text-zinc-900 dark:text-white">
                                Loop · Herman Miller Aeron Chair
                              </span>
                              <span className="font-mono text-zinc-500 tabular-nums">
                                ₹1,19,900 · Shortlisted
                              </span>
                            </button>
                            <div className="ml-6 pl-4 border-l border-zinc-200 dark:border-white/15 space-y-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedBranchId('alt');
                                  setPreviewMode('conversation');
                                }}
                                className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-white/10 text-xs cursor-pointer hover:border-[#FF2469]/50"
                              >
                                <span className="font-medium text-zinc-800 dark:text-zinc-200">
                                  Alternative · Steelcase Leap V2
                                </span>
                                <span className="font-mono text-amber-600 dark:text-amber-400 tabular-nums">
                                  ₹1,07,900 · Input requested
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedBranchId('variant');
                                  setPreviewMode('conversation');
                                }}
                                className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-white/10 text-xs cursor-pointer hover:border-[#FF2469]/50"
                              >
                                <span className="font-medium text-zinc-800 dark:text-zinc-200">
                                  Variant · Size B Graphite + PostureFit SL
                                </span>
                                <span className="font-mono text-emerald-600 dark:text-emerald-400 tabular-nums">
                                  ₹1,25,900 · Selected
                                </span>
                              </button>
                            </div>
                          </div>
                        </div>
                      )}

                      {previewMode === 'compare' && (
                        <div className="overflow-x-auto">
                          <table className="w-full text-left border-collapse text-xs">
                            <thead>
                              <tr className="border-b border-zinc-200 dark:border-white/10 text-zinc-500 dark:text-zinc-400">
                                <th className="py-2.5 pr-4 font-semibold">Attribute</th>
                                <th className="py-2.5 px-4 font-semibold text-zinc-900 dark:text-white">
                                  Herman Miller Aeron
                                </th>
                                <th className="py-2.5 px-4 font-semibold text-zinc-900 dark:text-white">
                                  Steelcase Leap V2
                                </th>
                                <th className="py-2.5 pl-4 font-semibold text-zinc-900 dark:text-white">
                                  Aeron Size B Variant
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-zinc-200 dark:divide-white/10">
                              <tr>
                                <td className="py-2.5 pr-4 text-zinc-500 dark:text-zinc-400">Price</td>
                                <td className="py-2.5 px-4 font-mono tabular-nums">₹1,19,900 INR</td>
                                <td className="py-2.5 px-4 font-mono tabular-nums">₹1,07,900 INR</td>
                                <td className="py-2.5 pl-4 font-mono tabular-nums">₹1,25,900 INR</td>
                              </tr>
                              <tr>
                                <td className="py-2.5 pr-4 text-zinc-500 dark:text-zinc-400">Decision</td>
                                <td className="py-2.5 px-4 text-[#E11D58] dark:text-[#FF4081]">
                                  Shortlisted
                                </td>
                                <td className="py-2.5 px-4 text-amber-600 dark:text-amber-400">
                                  Input requested
                                </td>
                                <td className="py-2.5 pl-4 text-emerald-600 dark:text-emerald-400 font-medium">
                                  Selected
                                </td>
                              </tr>
                              <tr>
                                <td className="py-2.5 pr-4 text-zinc-500 dark:text-zinc-400">
                                  Back Support
                                </td>
                                <td className="py-2.5 px-4">Pellicle Mesh</td>
                                <td className="py-2.5 px-4">LiveBack Flex</td>
                                <td className="py-2.5 pl-4">PostureFit SL</td>
                              </tr>
                            </tbody>
                          </table>
                        </div>
                      )}

                      {previewMode === 'charts' && (
                        <div className="space-y-3">
                          <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
                            <span className="font-medium text-zinc-900 dark:text-white">
                              Price Comparison Across Loop &amp; Branches
                            </span>
                            <span className="font-mono tabular-nums">USD</span>
                          </div>
                          <PriceCompareChart theme={theme} />
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </motion.div>
            </div>
          </div>
        </section>

        {/* 2. TILTED WEBSITE PINK SCROLL-PARALLAX STRIP */}
        <div ref={stripSectionRef} className="py-8 overflow-hidden select-none">
          <div className="-rotate-1.5 scale-105 saasto-pink-strip py-3.5 border-y border-white/20 shadow-lg shadow-[#FF2469]/20">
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

        {/* 3. COMPATIBLE SOURCES STRIP (Trusted By Counterpart) */}
        <section className="max-w-6xl mx-auto px-6 py-12 space-y-6">
          <p className="text-center text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Works with shared links from any store, catalog, or spec sheet
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            {LINK_SOURCES.map((src) => (
              <div
                key={src.category}
                className="p-4 rounded-xl bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 space-y-1 text-center"
              >
                <div className="text-xs font-semibold text-zinc-900 dark:text-white">
                  {src.category}
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                  {src.examples}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* 4. HOW IT WORKS (3 Staggered Spring Cards) */}
        <section
          id="how-it-works"
          className="max-w-6xl mx-auto px-6 py-16 border-t border-zinc-200 dark:border-white/10 space-y-10"
        >
          <div className="max-w-2xl space-y-2">
            <div className="text-xs font-semibold text-[#E11D58] dark:text-[#FF4081]">
              How It Works
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 dark:text-white [text-wrap:balance]">
              From a single shared link to a clear group decision.
            </h2>
            <p className="text-sm sm:text-base text-zinc-600 dark:text-zinc-400">
              Every step preserves parallel alternatives, nested variants, and isolated conversations cleanly.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {HOW_IT_WORKS_STEPS.map((step, idx) => (
              <motion.div
                key={step.num}
                initial={{ opacity: 0, y: 40 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.25 }}
                transition={{ ...SPRING_REVEAL, delay: idx * 0.1 }}
                className="p-6 rounded-2xl bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 flex flex-col justify-between gap-6"
              >
                <div className="p-4 rounded-xl bg-zinc-50 dark:bg-[#0D0D10] border border-zinc-200 dark:border-white/10 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-mono text-[#E11D58] dark:text-[#FF4081]">
                    <span>Step {step.num}</span>
                    <Link2 className="w-3.5 h-3.5" />
                  </div>
                  <div className="text-xs font-semibold text-zinc-900 dark:text-white truncate">
                    {step.previewTitle}
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                    {step.previewMeta}
                  </div>
                </div>

                <div className="space-y-2">
                  <h3 className="text-base font-semibold text-zinc-900 dark:text-white">
                    {step.title}
                  </h3>
                  <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                    {step.body}
                  </p>
                </div>
              </motion.div>
            ))}
          </div>
        </section>

        {/* 5. FEATURES ASYMMETRIC BENTO WITH ANIMATED VISUAL CHARTS */}
        <section
          id="features"
          className="max-w-6xl mx-auto px-6 py-16 border-t border-zinc-200 dark:border-white/10 space-y-10"
        >
          <div className="max-w-2xl space-y-2">
            <div className="text-xs font-semibold text-[#E11D58] dark:text-[#FF4081]">
              Features
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 dark:text-white [text-wrap:balance]">
              Built for clarity when choices multiply.
            </h2>
            <p className="text-sm sm:text-base text-zinc-600 dark:text-zinc-400">
              Visual charts and structured branches keep prices, feedback, and decision outcomes transparent across your entire Space.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Bento 1: Branch Activity Area Chart */}
            <motion.div
              initial={{ opacity: 0, y: 36 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={SPRING_REVEAL}
              className="lg:col-span-7 p-6 sm:p-8 rounded-2xl bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 flex flex-col justify-between gap-6"
            >
              <div className="space-y-2">
                <div className="inline-flex items-center gap-2 text-xs font-medium text-[#E11D58] dark:text-[#FF4081]">
                  <GitBranch className="w-4 h-4" />
                  <span>Nested Loops &amp; Isolated Discussions</span>
                </div>
                <h3 className="text-xl font-semibold text-zinc-900 dark:text-white">
                  Track branch activity without tangling threads.
                </h3>
                <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                  Watch options evolve from a single URL into parallel alternatives and color/size variants—each holding its own dedicated discussion history.
                </p>
              </div>
              <div className="p-4 rounded-xl bg-zinc-50 dark:bg-[#0D0D10] border border-zinc-200 dark:border-white/10">
                <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400 mb-2">
                  <span>Weekly branch &amp; reply activity</span>
                  <span className="font-mono tabular-nums text-[#E11D58] dark:text-[#FF4081]">
                    18 branches · 52 replies
                  </span>
                </div>
                <BranchActivityChart theme={theme} />
              </div>
            </motion.div>

            {/* Bento 2: Price Comparison Bar Chart */}
            <motion.div
              initial={{ opacity: 0, y: 36 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ ...SPRING_REVEAL, delay: 0.1 }}
              className="lg:col-span-5 p-6 sm:p-8 rounded-2xl bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 flex flex-col justify-between gap-6"
            >
              <div className="space-y-2">
                <div className="inline-flex items-center gap-2 text-xs font-medium text-[#E11D58] dark:text-[#FF4081]">
                  <BarChart3 className="w-4 h-4" />
                  <span>Price Spread Visualization</span>
                </div>
                <h3 className="text-xl font-semibold text-zinc-900 dark:text-white">
                  Compare option budgets at a glance.
                </h3>
                <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                  Every extracted price aligns across base Loops, alternatives, and selected upgrades so budget trade-offs stay obvious.
                </p>
              </div>
              <div className="p-4 rounded-xl bg-zinc-50 dark:bg-[#0D0D10] border border-zinc-200 dark:border-white/10">
                <PriceCompareChart theme={theme} />
              </div>
            </motion.div>

            {/* Bento 3: Decision Outcomes Chart */}
            <motion.div
              initial={{ opacity: 0, y: 36 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ ...SPRING_REVEAL, delay: 0.15 }}
              className="lg:col-span-5 p-6 sm:p-8 rounded-2xl bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 flex flex-col justify-between gap-6"
            >
              <div className="space-y-2">
                <div className="inline-flex items-center gap-2 text-xs font-medium text-[#E11D58] dark:text-[#FF4081]">
                  <Lock className="w-4 h-4" />
                  <span>Immutable Decision Funnel</span>
                </div>
                <h3 className="text-xl font-semibold text-zinc-900 dark:text-white">
                  Shortlist, reject, or finalize cleanly.
                </h3>
                <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                  Status changes record who decided and why while preserving every rejected or postponed branch for future reference.
                </p>
              </div>
              <div className="p-4 rounded-xl bg-zinc-50 dark:bg-[#0D0D10] border border-zinc-200 dark:border-white/10">
                <DecisionMixChart theme={theme} />
              </div>
            </motion.div>

            {/* Bento 4: Role-Enforced Access & Action Inbox */}
            <motion.div
              initial={{ opacity: 0, y: 36 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ ...SPRING_REVEAL, delay: 0.2 }}
              className="lg:col-span-7 p-6 sm:p-8 rounded-2xl bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 flex flex-col justify-between gap-6"
            >
              <div className="space-y-2">
                <div className="inline-flex items-center gap-2 text-xs font-medium text-[#E11D58] dark:text-[#FF4081]">
                  <ShieldCheck className="w-4 h-4" />
                  <span>Role-Enforced Spaces &amp; Action Inbox</span>
                </div>
                <h3 className="text-xl font-semibold text-zinc-900 dark:text-white">
                  Collaborate with clear Owner, Editor, and Viewer boundaries.
                </h3>
                <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                  Send targeted input requests to specific members or the whole Space, and lock finalized choices so only Owners can reopen them.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-4 rounded-xl bg-zinc-50 dark:bg-[#0D0D10] border border-zinc-200 dark:border-white/10 space-y-1">
                  <div className="text-xs font-semibold text-zinc-900 dark:text-white">Owner</div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    Manage invites, roles, and reopen finalized Loops
                  </div>
                </div>
                <div className="p-4 rounded-xl bg-zinc-50 dark:bg-[#0D0D10] border border-zinc-200 dark:border-white/10 space-y-1">
                  <div className="text-xs font-semibold text-zinc-900 dark:text-white">Editor</div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    Share links, branch choices, comment, and record decisions
                  </div>
                </div>
                <div className="p-4 rounded-xl bg-zinc-50 dark:bg-[#0D0D10] border border-zinc-200 dark:border-white/10 space-y-1">
                  <div className="text-xs font-semibold text-zinc-900 dark:text-white">Viewer</div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    Read every thread, comparison table, and decision log
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        </section>

        {/* 6. BENEFITS 6-CARD GRID */}
        <section className="max-w-6xl mx-auto px-6 py-16 border-t border-zinc-200 dark:border-white/10 space-y-10">
          <div className="max-w-2xl space-y-2">
            <div className="text-xs font-semibold text-[#E11D58] dark:text-[#FF4081]">
              Benefits
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 dark:text-white [text-wrap:balance]">
              Everything your group needs to decide without losing context.
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {BENEFITS.map((b, i) => {
              const Icon = b.icon;
              return (
                <motion.div
                  key={b.title}
                  initial={{ opacity: 0, y: 28 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{ ...SPRING_REVEAL, delay: (i % 3) * 0.08 }}
                  className="p-6 rounded-2xl bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 space-y-3"
                >
                  <div className="w-9 h-9 rounded-lg bg-rose-50 dark:bg-[#FF2469]/15 text-[#E11D58] dark:text-[#FF4081] flex items-center justify-center">
                    <Icon className="w-4 h-4" />
                  </div>
                  <h3 className="text-base font-semibold text-zinc-900 dark:text-white">
                    {b.title}
                  </h3>
                  <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                    {b.body}
                  </p>
                </motion.div>
              );
            })}
          </div>
        </section>

        {/* 7. CORE VIEWS TABS WITH WAVE GRADIENT BACKDROP */}
        <section
          id="views"
          className="relative overflow-hidden border-t border-zinc-200 dark:border-white/10"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-35 dark:opacity-50"
          >
            <WaveGradientCanvas theme={theme} />
          </div>

          <div className="relative max-w-6xl mx-auto px-6 py-16 space-y-8">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
              <div className="max-w-xl space-y-2">
                <div className="text-xs font-semibold text-[#E11D58] dark:text-[#FF4081]">
                  Workspace Views
                </div>
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 dark:text-white [text-wrap:balance]">
                  Inspect every Space the way the moment calls for.
                </h2>
                <p className="text-sm sm:text-base text-zinc-600 dark:text-zinc-300">
                  Switch between threads, trees, cards, comparison tables, and charts without duplicating a single item.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-white/90 dark:bg-[#0B0B0D]/90 border border-zinc-200 dark:border-white/15 backdrop-blur-sm">
                {VIEW_TABS.map((tab) => {
                  const active = tab.id === activeViewTab;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveViewTab(tab.id)}
                      className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-[#FF2469] text-white shadow-xs'
                          : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="p-6 sm:p-8 rounded-2xl bg-white/95 dark:bg-[#080808]/95 border border-zinc-200 dark:border-white/10 backdrop-blur-md grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-6 space-y-4">
                <h3 className="text-xl sm:text-2xl font-bold text-zinc-900 dark:text-white">
                  {activeTabInfo.headline}
                </h3>
                <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                  {activeTabInfo.summary}
                </p>
                <ul className="space-y-2.5 pt-2">
                  {activeTabInfo.bullets.map((b, i) => (
                    <li
                      key={i}
                      className="flex items-start gap-2.5 text-sm text-zinc-700 dark:text-zinc-300"
                    >
                      <span className="font-mono text-xs text-[#E11D58] dark:text-[#FF4081] pt-0.5">
                        0{i + 1}.
                      </span>
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="lg:col-span-6 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#0D0D10] p-5 min-h-[220px] flex flex-col justify-center">
                <AnimatePresence mode="wait">
                  <motion.div
                    key={activeViewTab}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.2 }}
                  >
                    {activeViewTab === 'conversation' && (
                      <div className="space-y-3">
                        <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
                          <span className="inline-flex items-center gap-1.5 font-medium text-zinc-900 dark:text-white">
                            <MessageSquare className="w-3.5 h-3.5 text-[#E11D58] dark:text-[#FF4081]" />
                            Branch: Size B Graphite
                          </span>
                          <span>Isolated thread</span>
                        </div>
                        <div className="p-3.5 rounded-lg bg-white dark:bg-[#060608] border border-zinc-200 dark:border-white/10 text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed">
                          PostureFit SL lumbar pads are confirmed in stock for Friday delivery—desk clearance verified at 28.5 inches.
                        </div>
                      </div>
                    )}
                    {activeViewTab === 'tree' && (
                      <div className="space-y-2 text-xs">
                        <div className="font-medium text-zinc-900 dark:text-white flex items-center gap-2">
                          <ListTree className="w-4 h-4 text-[#E11D58] dark:text-[#FF4081]" />
                          <span>Home Office Chair Loop</span>
                        </div>
                        <div className="ml-5 pl-3 border-l border-zinc-300 dark:border-white/15 space-y-2 text-zinc-600 dark:text-zinc-400">
                          <div>Alternative · Steelcase Leap V2 (₹1,07,900)</div>
                          <div>Variant · Size B Graphite (₹1,25,900)</div>
                          <div>Subtopic · Hardwood Caster Upgrade</div>
                        </div>
                      </div>
                    )}
                    {activeViewTab === 'cards' && (
                      <div className="grid grid-cols-2 gap-3">
                        <div className="rounded-lg overflow-hidden border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#060608]">
                          <img
                            src="/src/assets/images/product_ergonomic_chair_1797437792980.jpg"
                            alt="Ergonomic chair card"
                            referrerPolicy="no-referrer"
                            className="w-full h-24 object-cover"
                          />
                          <div className="p-2.5 text-xs">
                            <div className="font-medium text-zinc-900 dark:text-white truncate">
                              Aeron Chair
                            </div>
                            <div className="font-mono text-zinc-500">₹1,19,900</div>
                          </div>
                        </div>
                        <div className="rounded-lg overflow-hidden border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#060608]">
                          <img
                            src="/src/assets/images/product_leather_weekender_1797437793573.jpg"
                            alt="Leather weekender bag card"
                            referrerPolicy="no-referrer"
                            className="w-full h-24 object-cover"
                          />
                          <div className="p-2.5 text-xs">
                            <div className="font-medium text-zinc-900 dark:text-white truncate">
                              Weekender Bag
                            </div>
                            <div className="font-mono text-zinc-500">₹29,900</div>
                          </div>
                        </div>
                      </div>
                    )}
                    {activeViewTab === 'comparison' && (
                      <div className="space-y-2 text-xs">
                        <div className="flex items-center gap-1.5 font-medium text-zinc-900 dark:text-white">
                          <Layers className="w-4 h-4 text-[#E11D58] dark:text-[#FF4081]" />
                          <span>Side-by-side Spec Comparison</span>
                        </div>
                        <div className="grid grid-cols-3 gap-2 pt-1 text-zinc-600 dark:text-zinc-400">
                          <div className="font-medium text-zinc-900 dark:text-zinc-200">Option</div>
                          <div className="font-medium text-zinc-900 dark:text-zinc-200">Price</div>
                          <div className="font-medium text-zinc-900 dark:text-zinc-200">Status</div>
                          <div>Aeron</div>
                          <div className="font-mono tabular-nums">₹1,19,900</div>
                          <div className="text-[#E11D58] dark:text-[#FF4081]">Shortlisted</div>
                          <div>Leap V2</div>
                          <div className="font-mono tabular-nums">₹1,07,900</div>
                          <div>Exploring</div>
                        </div>
                      </div>
                    )}
                    {activeViewTab === 'analytics' && <PriceCompareChart theme={theme} />}
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>
          </div>
        </section>

        {/* 8. PRODUCT FEATURE 1 (Left Copy / Right Spec Benchmark Chart) */}
        <section className="max-w-6xl mx-auto px-6 py-16 border-t border-zinc-200 dark:border-white/10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <motion.div
              initial={{ opacity: 0, y: 32 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={SPRING_REVEAL}
              className="lg:col-span-5 space-y-4"
            >
              <div className="text-xs font-semibold text-[#E11D58] dark:text-[#FF4081]">
                Structured Comparison
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 dark:text-white [text-wrap:balance]">
                Compare specifications with complete visibility.
              </h2>
              <p className="text-sm sm:text-base text-zinc-600 dark:text-zinc-400 leading-relaxed">
                Evaluate warranty length, sizing, materials, and studio fit notes side by side before locking a final choice.
              </p>
              <ul className="space-y-2 text-sm text-zinc-700 dark:text-zinc-300 pt-1">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#E11D58] dark:text-[#FF4081] shrink-0" />
                  <span>Track custom spec rows per Loop and Alternative</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#E11D58] dark:text-[#FF4081] shrink-0" />
                  <span>Promote or reject any option with documented rationale</span>
                </li>
              </ul>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 32 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ ...SPRING_REVEAL, delay: 0.1 }}
              className="lg:col-span-7 p-6 rounded-2xl bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 space-y-4"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-zinc-900 dark:text-white">
                  Studio Seating Spec Comparison
                </span>
                <span className="text-zinc-500 dark:text-zinc-400">
                  Aeron vs. Steelcase Leap V2
                </span>
              </div>
              <SpecBenchmarkChart theme={theme} />
            </motion.div>
          </div>
        </section>

        {/* 9. PRODUCT FEATURE 2 (Left Action Inbox Visual / Right Copy) */}
        <section className="max-w-6xl mx-auto px-6 py-16 border-t border-zinc-200 dark:border-white/10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <motion.div
              initial={{ opacity: 0, y: 32 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={SPRING_REVEAL}
              className="lg:col-span-7 order-2 lg:order-1 p-6 rounded-2xl bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 space-y-3"
            >
              <div className="flex items-center justify-between pb-2 border-b border-zinc-200 dark:border-white/10 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-zinc-900 dark:text-white">
                  <Bell className="w-3.5 h-3.5 text-[#E11D58] dark:text-[#FF4081]" />
                  Action Inbox Queue
                </span>
                <span className="font-mono text-zinc-500 dark:text-zinc-400 tabular-nums">
                  3 open items
                </span>
              </div>
              <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#0D0D10] border border-zinc-200 dark:border-white/10 space-y-1 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-zinc-900 dark:text-white">
                    Steelcase Leap V2 · Input Requested
                  </span>
                  <span className="text-amber-600 dark:text-amber-400 font-medium">For Maya</span>
                </div>
                <p className="text-zinc-600 dark:text-zinc-400">
                  &ldquo;Should we test the upholstered cushion this Friday before finalizing the Aeron?&rdquo;
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#0D0D10] border border-zinc-200 dark:border-white/10 space-y-1 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-zinc-900 dark:text-white">
                    Hardwood Casters &amp; Clearance · Spec Check
                  </span>
                  <span className="text-[#E11D58] dark:text-[#FF4081] font-medium">Everyone</span>
                </div>
                <p className="text-zinc-600 dark:text-zinc-400">
                  &ldquo;Confirm 28.5-inch desk apron clearance before checkout.&rdquo;
                </p>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 32 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ ...SPRING_REVEAL, delay: 0.1 }}
              className="lg:col-span-5 order-1 lg:order-2 space-y-4"
            >
              <div className="text-xs font-semibold text-[#E11D58] dark:text-[#FF4081]">
                Decision Momentum
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 dark:text-white [text-wrap:balance]">
                Turn open questions into finalized choices.
              </h2>
              <p className="text-sm sm:text-base text-zinc-600 dark:text-zinc-400 leading-relaxed">
                Action Inbox pulls every unanswered request, active shortlist, and reminder date across your Spaces into one calm checklist—and Search &amp; History lets you revisit any thread months later.
              </p>
              <div className="flex flex-wrap gap-3 pt-1">
                <button
                  type="button"
                  onClick={onLaunchDemo}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#FF2469] text-white hover:bg-[#E11D58] transition-colors cursor-pointer"
                >
                  <span>Explore Action Inbox in Demo</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </motion.div>
          </div>
        </section>

        {/* 10. CONNECTED WORKFLOW ORBIT (Integrations Counterpart) */}
        <section
          id="workflow"
          className="max-w-6xl mx-auto px-6 py-16 border-t border-zinc-200 dark:border-white/10 space-y-10"
        >
          <div className="max-w-2xl mx-auto text-center space-y-2">
            <div className="text-xs font-semibold text-[#E11D58] dark:text-[#FF4081]">
              Connected Workflow
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 dark:text-white [text-wrap:balance]">
              Every part of the decision connected around one Loop.
            </h2>
            <p className="text-sm sm:text-base text-zinc-600 dark:text-zinc-400">
              Links, alternatives, variants, subtopics, inbox alerts, and search history all stay synchronized inside each Space.
            </p>
          </div>

          <div className="relative rounded-2xl bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 p-8 sm:p-12 overflow-hidden">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-center relative z-10">
              <div className="space-y-3">
                <div className="p-4 rounded-xl bg-zinc-50 dark:bg-[#0D0D10] border border-zinc-200 dark:border-white/10 flex items-center gap-3">
                  <Link2 className="w-4 h-4 text-[#E11D58] dark:text-[#FF4081] shrink-0" />
                  <div className="text-xs">
                    <div className="font-semibold text-zinc-900 dark:text-white">Universal Links</div>
                    <div className="text-zinc-500 dark:text-zinc-400">Auto-extracted or manual</div>
                  </div>
                </div>
                <div className="p-4 rounded-xl bg-zinc-50 dark:bg-[#0D0D10] border border-zinc-200 dark:border-white/10 flex items-center gap-3">
                  <GitBranch className="w-4 h-4 text-[#E11D58] dark:text-[#FF4081] shrink-0" />
                  <div className="text-xs">
                    <div className="font-semibold text-zinc-900 dark:text-white">
                      Parallel Alternatives
                    </div>
                    <div className="text-zinc-500 dark:text-zinc-400">Compare competing picks</div>
                  </div>
                </div>
                <div className="p-4 rounded-xl bg-zinc-50 dark:bg-[#0D0D10] border border-zinc-200 dark:border-white/10 flex items-center gap-3">
                  <Layers className="w-4 h-4 text-[#E11D58] dark:text-[#FF4081] shrink-0" />
                  <div className="text-xs">
                    <div className="font-semibold text-zinc-900 dark:text-white">
                      Variants &amp; Subtopics
                    </div>
                    <div className="text-zinc-500 dark:text-zinc-400">Sizes, finishes, specs</div>
                  </div>
                </div>
              </div>

              <div className="flex flex-col items-center justify-center py-4">
                <div className="relative w-36 h-36 rounded-full border border-[#FF2469]/30 bg-rose-50/70 dark:bg-[#FF2469]/10 flex flex-col items-center justify-center text-center p-4 shadow-lg shadow-[#FF2469]/10">
                  <Repeat className="w-7 h-7 text-[#FF2469] mb-1.5" />
                  <span className="text-sm font-bold font-display text-zinc-900 dark:text-white">
                    WishLoop
                  </span>
                  <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Space Hub
                  </span>
                </div>
              </div>

              <div className="space-y-3">
                <div className="p-4 rounded-xl bg-zinc-50 dark:bg-[#0D0D10] border border-zinc-200 dark:border-white/10 flex items-center gap-3">
                  <Inbox className="w-4 h-4 text-[#E11D58] dark:text-[#FF4081] shrink-0" />
                  <div className="text-xs">
                    <div className="font-semibold text-zinc-900 dark:text-white">Action Inbox</div>
                    <div className="text-zinc-500 dark:text-zinc-400">Open questions &amp; reminders</div>
                  </div>
                </div>
                <div className="p-4 rounded-xl bg-zinc-50 dark:bg-[#0D0D10] border border-zinc-200 dark:border-white/10 flex items-center gap-3">
                  <Search className="w-4 h-4 text-[#E11D58] dark:text-[#FF4081] shrink-0" />
                  <div className="text-xs">
                    <div className="font-semibold text-zinc-900 dark:text-white">
                      Search &amp; History
                    </div>
                    <div className="text-zinc-500 dark:text-zinc-400">Find past links &amp; choices</div>
                  </div>
                </div>
                <div className="p-4 rounded-xl bg-zinc-50 dark:bg-[#0D0D10] border border-zinc-200 dark:border-white/10 flex items-center gap-3">
                  <Users className="w-4 h-4 text-[#E11D58] dark:text-[#FF4081] shrink-0" />
                  <div className="text-xs">
                    <div className="font-semibold text-zinc-900 dark:text-white">
                      Role Permissions
                    </div>
                    <div className="text-zinc-500 dark:text-zinc-400">Owner · Editor · Viewer</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 11. DUAL OPPOSING INFINITE TICKERS (Saasto Card Ticker Showcase) */}
        <section className="py-16 border-t border-zinc-200 dark:border-white/10 space-y-8 overflow-hidden marquee-group">
          <div className="max-w-6xl mx-auto px-6 space-y-2">
            <div className="text-xs font-semibold text-[#E11D58] dark:text-[#FF4081]">
              Decision Examples
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 dark:text-white">
              How groups keep every thread organized.
            </h2>
          </div>

          <div className="space-y-4">
            {/* Row 1 Left */}
            <div className="flex gap-4 w-max animate-marquee-left px-4">
              {[...TICKER_ROW_1, ...TICKER_ROW_1].map((item, idx) => (
                <div
                  key={idx}
                  className="w-80 shrink-0 p-5 rounded-2xl bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 space-y-2.5"
                >
                  <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
                    <span>{item.space}</span>
                    <span>{item.role}</span>
                  </div>
                  <div className="text-sm font-semibold text-zinc-900 dark:text-white">
                    {item.title}
                  </div>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                    {item.outcome}
                  </p>
                  <div className="text-[11px] text-[#E11D58] dark:text-[#FF4081] font-medium pt-1">
                    {item.author}
                  </div>
                </div>
              ))}
            </div>

            {/* Row 2 Right */}
            <div className="flex gap-4 w-max animate-marquee-right px-4">
              {[...TICKER_ROW_2, ...TICKER_ROW_2].map((item, idx) => (
                <div
                  key={idx}
                  className="w-80 shrink-0 p-5 rounded-2xl bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 space-y-2.5"
                >
                  <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
                    <span>{item.space}</span>
                    <span>{item.role}</span>
                  </div>
                  <div className="text-sm font-semibold text-zinc-900 dark:text-white">
                    {item.title}
                  </div>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                    {item.outcome}
                  </p>
                  <div className="text-[11px] text-[#E11D58] dark:text-[#FF4081] font-medium pt-1">
                    {item.author}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 12. FAQ ACCORDION */}
        <section
          id="faq"
          className="max-w-4xl mx-auto px-6 py-16 border-t border-zinc-200 dark:border-white/10 space-y-8"
        >
          <div className="space-y-2">
            <div className="text-xs font-semibold text-[#E11D58] dark:text-[#FF4081]">FAQs</div>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 dark:text-white">
              Have questions? We&apos;ve got answers.
            </h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              Everything you need to know before launching your first collaborative Space.
            </p>
          </div>

          <div className="divide-y divide-zinc-200 dark:divide-white/10 border-y border-zinc-200 dark:border-white/10">
            {FAQ_ITEMS.map((item) => {
              const isOpen = openFaq === item.num;
              return (
                <div key={item.num}>
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? '' : item.num)}
                    className="w-full py-4 flex items-center justify-between gap-4 text-left cursor-pointer"
                  >
                    <div className="flex items-baseline gap-4 min-w-0">
                      <span className="font-mono text-xs text-[#E11D58] dark:text-[#FF4081] shrink-0">
                        {item.num}
                      </span>
                      <span className="text-sm sm:text-base font-medium text-zinc-900 dark:text-white">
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
                    <div className="pb-4 pl-8 pr-6 text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* 13. TILTED PRE-FOOTER CTA BANNER */}
        <section className="max-w-6xl mx-auto px-6 pb-16">
          <div className="relative rounded-3xl overflow-hidden border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#080808] p-8 sm:p-12">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 opacity-30 dark:opacity-55"
            >
              <WaveGradientCanvas theme={theme} />
            </div>

            <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-7 space-y-4">
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 dark:text-white [text-wrap:balance]">
                  Share better. Decide clearer. Keep every choice intact.
                </h2>
                <p className="text-sm sm:text-base text-zinc-600 dark:text-zinc-300 max-w-xl leading-relaxed">
                  Bring links, parallel alternatives, nested variants, and final choices into one workspace your whole group can navigate effortlessly.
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

              {/* Tilted Mini Workspace Preview Card */}
              <div className="lg:col-span-5">
                <div className="rotate-2 hover:rotate-0 transition-transform duration-300 rounded-2xl bg-white dark:bg-[#0C0C0F] border border-zinc-200 dark:border-white/15 p-5 shadow-xl space-y-3">
                  <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
                    <span>Loop · Ergonomic Chair</span>
                    <span className="font-mono text-emerald-600 dark:text-emerald-400 font-medium">
                      Selected
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-zinc-900 dark:text-white">
                    Herman Miller Aeron · Size B Graphite
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="p-2.5 rounded-lg bg-zinc-50 dark:bg-[#141418] border border-zinc-200 dark:border-white/10">
                      <div className="text-zinc-500 dark:text-zinc-400">Branches</div>
                      <div className="font-mono font-semibold text-zinc-900 dark:text-white">
                        4 active
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-zinc-50 dark:bg-[#141418] border border-zinc-200 dark:border-white/10">
                      <div className="text-zinc-500 dark:text-zinc-400">Thread History</div>
                      <div className="font-mono font-semibold text-zinc-900 dark:text-white">
                        9 preserved
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* 14. MULTI-COLUMN FOOTER */}
      <footer className="relative z-10 border-t border-zinc-200 dark:border-white/10 bg-white dark:bg-[#010101]">
        <div className="max-w-6xl mx-auto px-6 py-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 text-xs">
          <div className="space-y-2.5">
            <span className="font-display font-bold text-base text-zinc-900 dark:text-white block">
              WishLoop
            </span>
            <p className="text-zinc-500 dark:text-zinc-400 leading-relaxed">
              Collaborative link sharing, nested option discussions, and lasting group decisions.
            </p>
          </div>

          <div className="space-y-2.5">
            <div className="font-semibold text-zinc-900 dark:text-white">Overview</div>
            <div className="flex flex-col gap-2 text-zinc-500 dark:text-zinc-400">
              <a href="#how-it-works" className="hover:text-zinc-900 dark:hover:text-white">
                How It Works
              </a>
              <a href="#features" className="hover:text-zinc-900 dark:hover:text-white">
                Features &amp; Charts
              </a>
              <a href="#workflow" className="hover:text-zinc-900 dark:hover:text-white">
                Connected Workflow
              </a>
              <a href="#faq" className="hover:text-zinc-900 dark:hover:text-white">
                Frequently Asked Questions
              </a>
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="font-semibold text-zinc-900 dark:text-white">Workspace</div>
            <div className="flex flex-col gap-2 text-zinc-500 dark:text-zinc-400">
              <a href="#views" className="hover:text-zinc-900 dark:hover:text-white">
                Conversation &amp; Tree Views
              </a>
              <a href="#views" className="hover:text-zinc-900 dark:hover:text-white">
                Smart Cards &amp; Compare
              </a>
              <button
                type="button"
                onClick={onLaunchDemo}
                className="text-left hover:text-zinc-900 dark:hover:text-white cursor-pointer"
              >
                Launch Interactive Demo
              </button>
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="font-semibold text-zinc-900 dark:text-white">Appearance &amp; Access</div>
            <div className="flex flex-col gap-2 text-zinc-500 dark:text-zinc-400">
              <button
                type="button"
                onClick={() => (onOpenAuth ? onOpenAuth('signin') : onSignIn())}
                className="text-left hover:text-zinc-900 dark:hover:text-white cursor-pointer"
              >
                Sign in / Sign up
              </button>
              <button
                type="button"
                onClick={onToggleTheme}
                className="text-left hover:text-zinc-900 dark:hover:text-white cursor-pointer"
              >
                Switch to {theme === 'dark' ? 'Light' : 'Dark'} theme
              </button>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
