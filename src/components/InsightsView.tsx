import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Bell,
  Check,
  CheckCircle2,
  Clock,
  GripVertical,
  HelpCircle,
  MessageSquare,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import type {
  BranchMessage,
  CollectionItem,
  DecisionEvent,
  LoopNode,
  SpaceMember,
  UserMembership,
} from '../types/wishloop';
import {
  EMPTY_FILTER_STATE,
  type AdvancedFilterState,
} from '../utils/filterEngine';
import { formatTimestamp } from '../utils/urlSafety';
import { parseNumericPrice } from '../utils/price';
import { DecisionStatusLabel } from './StatusIndicator';
import type { ProfileTarget } from './UserProfilePanel';
import { InsightsWidgetBody } from './insights/InsightsWidgetCatalog';
import {
  DEFAULT_INSIGHTS_LAYOUT,
  WIDGET_CATALOG,
  type CustomInsightChartConfig,
  type InsightsWidgetId,
  type WidgetColSpan,
  type WidgetLayoutItem,
  type WidgetRowSpan,
} from './insights/widgetCatalogMeta';
import { NotionFilterButton } from './ui/AdvancedFilterBar';

const CreateInsightChartModal = lazy(() =>
  import('./insights/CreateInsightChartModal').then((m) => ({
    default: m.CreateInsightChartModal,
  }))
);

const LAYOUT_STORAGE_KEY = 'wishloop_insights_layout_v2';
const CUSTOM_CHARTS_STORAGE_KEY = 'wishloop_insights_custom_charts_v1';

const COL_SPAN_CLASS: Record<WidgetColSpan, string> = {
  3: 'lg:col-span-3',
  4: 'lg:col-span-4',
  5: 'lg:col-span-5',
  6: 'lg:col-span-6',
  7: 'lg:col-span-7',
  8: 'lg:col-span-8',
  9: 'lg:col-span-9',
  10: 'lg:col-span-10',
  11: 'lg:col-span-11',
  12: 'lg:col-span-12',
};

const ROW_SPAN_CLASS: Record<WidgetRowSpan, string> = {
  1: 'lg:row-span-1',
  2: 'lg:row-span-2',
  3: 'lg:row-span-3',
};

interface InsightsViewProps {
  spaceNodes: LoopNode[];
  collections?: CollectionItem[];
  members?: SpaceMember[];
  decisions?: DecisionEvent[];
  memberships: UserMembership[];
  globalNodes: LoopNode[];
  globalMessages: BranchMessage[];
  currentUserId: string;
  theme: 'light' | 'dark';
  loading?: boolean;
  filterState?: AdvancedFilterState;
  onChangeFilterState?: (next: AdvancedFilterState) => void;
  onRefresh?: () => void;
  onJumpToNode: (spaceId: string, nodeId: string) => void;
  onOpenProfile?: (target: ProfileTarget) => void;
}

export function InsightsView({
  spaceNodes,
  collections = [],
  members = [],
  decisions = [],
  memberships,
  globalNodes,
  globalMessages,
  currentUserId,
  theme,
  loading = false,
  filterState,
  onChangeFilterState,
  onRefresh,
  onJumpToNode,
  onOpenProfile,
}: InsightsViewProps) {
  const [layout, setLayout] = useState<WidgetLayoutItem[]>(() => {
    try {
      const raw = localStorage.getItem(LAYOUT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as WidgetLayoutItem[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // Ignore parse failure
    }
    return DEFAULT_INSIGHTS_LAYOUT;
  });

  const [customCharts, setCustomCharts] = useState<CustomInsightChartConfig[]>(() => {
    try {
      const raw = localStorage.getItem(CUSTOM_CHARTS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as CustomInsightChartConfig[];
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore parse failure
    }
    return [];
  });

  const [layoutMode, setLayoutMode] = useState(false);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [chartStudioOpen, setChartStudioOpen] = useState(false);
  const [editingCustomChart, setEditingCustomChart] = useState<CustomInsightChartConfig | null>(null);
  const [draggingId, setDraggingId] = useState<InsightsWidgetId | null>(null);
  const addPopoverRef = useRef<HTMLDivElement | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(layout));
    } catch {
      // Ignore quota error
    }
  }, [layout]);

  useEffect(() => {
    try {
      localStorage.setItem(CUSTOM_CHARTS_STORAGE_KEY, JSON.stringify(customCharts));
    } catch {
      // Ignore quota error
    }
  }, [customCharts]);

  useEffect(() => {
    if (!addMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (addPopoverRef.current && !addPopoverRef.current.contains(e.target as Node)) {
        setAddMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [addMenuOpen]);

  const spaceNameMap = useMemo(
    () => new Map(memberships.map((m) => [m.spaceId, m.spaceName])),
    [memberships]
  );
  const nodeMap = useMemo(() => new Map(globalNodes.map((n) => [n.id, n])), [globalNodes]);

  const stats = useMemo(() => {
    const total = spaceNodes.length;
    const loopsCount = spaceNodes.filter((n) => n.nodeType === 'loop').length;
    const finalizedNodes = spaceNodes.filter((n) => n.decisionStatus === 'finalized');
    const activeShortlist = spaceNodes.filter(
      (n) => n.decisionStatus === 'shortlisted' || n.decisionStatus === 'selected'
    );
    const messagesTotal = spaceNodes.reduce((acc, n) => acc + (n.messageCount || 0), 0);
    const avgDepth =
      total > 0
        ? (spaceNodes.reduce((acc, n) => acc + (n.depth || 0), 0) / total).toFixed(1)
        : '0.0';
    const finalizedBudget = finalizedNodes.reduce(
      (acc, n) => acc + (parseNumericPrice(n.price) || 0),
      0
    );
    const activeBudget = activeShortlist.reduce(
      (acc, n) => acc + (parseNumericPrice(n.price) || 0),
      0
    );
    return {
      total,
      loopsCount,
      finalized: finalizedNodes.length,
      shortlisted: activeShortlist.length,
      messagesTotal,
      avgDepth,
      finalizedBudget: Math.round(finalizedBudget),
      activeBudget: Math.round(activeBudget),
    };
  }, [spaceNodes]);

  const openRequests = useMemo(
    () =>
      globalMessages.filter(
        (m) =>
          m.messageType === 'request' &&
          !m.resolved &&
          (m.requestedFromId === 'all' ||
            m.requestedFromId === currentUserId ||
            m.authorId === currentUserId)
      ),
    [globalMessages, currentUserId]
  );

  const nodeRequests = useMemo(
    () =>
      globalNodes.filter(
        (n) =>
          n.needsResponseFrom &&
          (n.needsResponseFrom === 'all' || n.needsResponseFrom === currentUserId) &&
          !openRequests.some((r) => r.nodeId === n.id)
      ),
    [globalNodes, currentUserId, openRequests]
  );

  const pendingDecisions = useMemo(
    () =>
      globalNodes.filter(
        (n) =>
          n.nodeType === 'loop' &&
          (n.decisionStatus === 'exploring' || n.decisionStatus === 'shortlisted')
      ),
    [globalNodes]
  );

  const reminders = useMemo(
    () =>
      globalNodes
        .filter((n) => Boolean(n.reminderAt))
        .sort((a, b) => a.reminderAt.localeCompare(b.reminderAt)),
    [globalNodes]
  );

  const catalogById = useMemo(() => {
    const entries = WIDGET_CATALOG.map((w) => [w.id as InsightsWidgetId, w] as const);
    for (const c of customCharts) {
      entries.push([
        `custom:${c.id}`,
        {
          id: `custom:${c.id}` as never,
          title: c.title,
          subtitle: c.subtitle || `${c.chartType} · ${c.dimension}`,
          kind: 'Chart' as const,
          icon: BarChart3,
          defaultColSpan: c.defaultColSpan || 6,
          defaultRowSpan: 2,
        },
      ]);
    }
    return new Map(entries);
  }, [customCharts]);
  const activeWidgetIds = useMemo(() => new Set(layout.map((l) => l.id)), [layout]);

  const addWidget = (id: InsightsWidgetId) => {
    const entry = catalogById.get(id);
    if (!entry) return;
    setLayout((prev) => {
      if (prev.some((w) => w.id === id)) return prev;
      return [...prev, { id, colSpan: entry.defaultColSpan, rowSpan: entry.defaultRowSpan }];
    });
    setAddMenuOpen(false);
  };

  const handleSaveCustomChart = (config: CustomInsightChartConfig) => {
    setCustomCharts((prev) => {
      const exists = prev.some((c) => c.id === config.id);
      return exists ? prev.map((c) => (c.id === config.id ? config : c)) : [config, ...prev];
    });
    const widgetId: InsightsWidgetId = `custom:${config.id}`;
    setLayout((prev) => {
      const exists = prev.some((w) => w.id === widgetId);
      if (exists) {
        return prev.map((w) => (w.id === widgetId ? { ...w, colSpan: config.defaultColSpan } : w));
      }
      return [{ id: widgetId, colSpan: config.defaultColSpan, rowSpan: 2 }, ...prev];
    });
    setEditingCustomChart(null);
  };

  const deleteCustomChart = (customId: string) => {
    setCustomCharts((prev) => prev.filter((c) => c.id !== customId));
    setLayout((prev) => prev.filter((w) => w.id !== `custom:${customId}`));
  };

  const removeWidget = (id: InsightsWidgetId) => {
    setLayout((prev) => prev.filter((w) => w.id !== id));
  };

  const handleResetInsights = () => {
    const freshLayout = DEFAULT_INSIGHTS_LAYOUT.map((w) => ({ ...w }));
    setLayout(freshLayout);
    setLayoutMode(false);
    setAddMenuOpen(false);
    setDraggingId(null);
    try {
      localStorage.removeItem(LAYOUT_STORAGE_KEY);
      localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(freshLayout));
    } catch {
      // Ignore storage error
    }
    if (onChangeFilterState) {
      onChangeFilterState(EMPTY_FILTER_STATE);
    }
  };

  const moveWidget = (index: number, delta: -1 | 1) => {
    setLayout((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const reorderByDrop = (targetId: InsightsWidgetId) => {
    if (!draggingId || draggingId === targetId) return;
    setLayout((prev) => {
      const fromIdx = prev.findIndex((w) => w.id === draggingId);
      const toIdx = prev.findIndex((w) => w.id === targetId);
      if (fromIdx < 0 || toIdx < 0) return prev;
      const next = [...prev];
      const [item] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, item);
      return next;
    });
    setDraggingId(null);
  };

  // Live all-direction resize handler (N / S / E / W / SE)
  const startResize = (
    e: React.PointerEvent<HTMLButtonElement>,
    widgetId: InsightsWidgetId,
    direction: 'n' | 's' | 'e' | 'w' | 'se'
  ) => {
    e.preventDefault();
    e.stopPropagation();

    const item = layout.find((w) => w.id === widgetId);
    if (!item) return;

    const startX = e.clientX;
    const startY = e.clientY;
    const initialCol = item.colSpan;
    const initialRow = item.rowSpan;
    const gridWidth = gridRef.current?.clientWidth || 1000;
    const colUnit = Math.max(56, gridWidth / 12);
    const rowUnit = 155;

    const onMove = (moveEvent: PointerEvent) => {
      const dx = moveEvent.clientX - startX;
      const dy = moveEvent.clientY - startY;

      let nextCol = initialCol;
      let nextRow = initialRow;

      if (direction === 'e' || direction === 'se') {
        const deltaCols = Math.round(dx / colUnit);
        nextCol = Math.max(3, Math.min(12, initialCol + deltaCols)) as WidgetColSpan;
      } else if (direction === 'w') {
        const deltaCols = Math.round(-dx / colUnit);
        nextCol = Math.max(3, Math.min(12, initialCol + deltaCols)) as WidgetColSpan;
      }

      if (direction === 's' || direction === 'se') {
        const deltaRows = Math.round(dy / rowUnit);
        nextRow = Math.max(1, Math.min(3, initialRow + deltaRows)) as WidgetRowSpan;
      } else if (direction === 'n') {
        const deltaRows = Math.round(-dy / rowUnit);
        nextRow = Math.max(1, Math.min(3, initialRow + deltaRows)) as WidgetRowSpan;
      }

      setLayout((prev) =>
        prev.map((w) => (w.id === widgetId ? { ...w, colSpan: nextCol, rowSpan: nextRow } : w))
      );
    };

    const onUp = () => {
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };

    document.body.style.cursor =
      direction === 'e' || direction === 'w'
        ? 'ew-resize'
        : direction === 'n' || direction === 's'
        ? 'ns-resize'
        : 'nwse-resize';
    document.body.style.userSelect = 'none';
    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp);
  };

  return (
    <div className="space-y-5">
      {/* Header Row with + (Add Div), Layout Editor Toggle, Filter & Sync */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h1 className="text-lg font-semibold text-zinc-900 dark:text-white tracking-tight">
            Insights &amp; Action Kanban
          </h1>
          <span className="font-mono text-xs text-zinc-400 tabular-nums">
            {layout.length}/{WIDGET_CATALOG.length + customCharts.length} widgets
          </span>
        </div>

        <div className="flex items-center gap-2">
          {filterState && onChangeFilterState && (
            <NotionFilterButton
              value={filterState}
              onChange={onChangeFilterState}
              members={members}
              collections={collections}
              align="right"
            />
          )}

          {/* Create Custom Chart Studio Trigger */}
          <button
            type="button"
            onClick={() => {
              setEditingCustomChart(null);
              setChartStudioOpen(true);
            }}
            title="Create custom chart"
            aria-label="Create custom chart"
            className="h-8 px-2.5 rounded-lg border border-zinc-200 dark:border-white/12 bg-white dark:bg-[#080808] text-zinc-700 dark:text-zinc-200 hover:border-[#FF2469]/50 hover:text-[#E11D58] dark:hover:text-[#FF5C8D] inline-flex items-center gap-1.5 text-xs font-medium transition-colors cursor-pointer shrink-0"
          >
            <BarChart3 className="w-3.5 h-3.5 text-[#FF2469]" />
            <span className="hidden sm:inline">Create chart</span>
          </button>

          {/* + Add Widget Catalog Popover */}
          <div ref={addPopoverRef} className="relative">
            <button
              type="button"
              onClick={() => setAddMenuOpen((v) => !v)}
              title="Add insight widget"
              aria-label="Add insight widget"
              aria-expanded={addMenuOpen}
              className={`w-8 h-8 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
                addMenuOpen
                  ? 'border-[#FF2469] bg-rose-50 dark:bg-[#FF2469]/15 text-[#E11D58] dark:text-[#FF4081]'
                  : 'border-zinc-200 dark:border-white/12 bg-white dark:bg-[#080808] text-zinc-700 dark:text-zinc-200 hover:border-zinc-300 dark:hover:border-white/25'
              }`}
            >
              <Plus className="w-4 h-4" />
            </button>

            {addMenuOpen && (
              <div className="absolute right-0 top-full mt-2 z-50 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#0B0B0E] shadow-xl p-3 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Insight Catalog ({WIDGET_CATALOG.length + customCharts.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => setAddMenuOpen(false)}
                    className="w-5 h-5 rounded flex items-center justify-center text-zinc-400 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setAddMenuOpen(false);
                    setEditingCustomChart(null);
                    setChartStudioOpen(true);
                  }}
                  className="w-full flex items-center justify-center gap-1.5 h-8 rounded-lg bg-[#FF2469] text-white text-xs font-semibold hover:bg-[#E11D58] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Build Custom Chart</span>
                </button>

                <div className="max-h-80 overflow-y-auto saasto-scrollbar space-y-1 pr-0.5">
                  {customCharts.length > 0 && (
                    <div className="px-2 pt-1 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                      Custom Charts ({customCharts.length})
                    </div>
                  )}
                  {customCharts.map((cc) => {
                    const cId: InsightsWidgetId = `custom:${cc.id}`;
                    const active = activeWidgetIds.has(cId);
                    return (
                      <div
                        key={cId}
                        className={`flex items-center justify-between gap-1 px-2.5 py-2 rounded-lg transition-colors ${
                          active
                            ? 'bg-rose-50/70 dark:bg-[#FF2469]/12 border border-[#FF2469]/30'
                            : 'hover:bg-zinc-50 dark:hover:bg-white/5 border border-transparent'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => (active ? removeWidget(cId) : addWidget(cId))}
                          className="flex-1 flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
                        >
                          <span className="w-7 h-7 rounded-md border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-white/5 flex items-center justify-center shrink-0">
                            <BarChart3 className="w-3.5 h-3.5 text-[#FF2469]" />
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-zinc-900 dark:text-white truncate">
                              {cc.title}
                            </div>
                            <div className="text-[11px] text-zinc-400 truncate">
                              Custom · {cc.chartType}
                            </div>
                          </div>
                        </button>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setAddMenuOpen(false);
                              setEditingCustomChart(cc);
                              setChartStudioOpen(true);
                            }}
                            aria-label={`Edit ${cc.title}`}
                            className="w-6 h-6 rounded flex items-center justify-center text-zinc-400 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteCustomChart(cc.id)}
                            aria-label={`Delete ${cc.title}`}
                            className="w-6 h-6 rounded flex items-center justify-center text-zinc-400 hover:text-rose-500 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}

                  {customCharts.length > 0 && (
                    <div className="px-2 pt-2 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                      Built-in Catalog ({WIDGET_CATALOG.length})
                    </div>
                  )}

                  {WIDGET_CATALOG.map((entry) => {
                    const Icon = entry.icon;
                    const active = activeWidgetIds.has(entry.id);
                    return (
                      <button
                        key={entry.id}
                        type="button"
                        onClick={() => (active ? removeWidget(entry.id) : addWidget(entry.id))}
                        className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-lg text-left transition-colors cursor-pointer ${
                          active
                            ? 'bg-rose-50/70 dark:bg-[#FF2469]/12 border border-[#FF2469]/30'
                            : 'hover:bg-zinc-50 dark:hover:bg-white/5 border border-transparent'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-7 h-7 rounded-md border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-white/5 flex items-center justify-center shrink-0">
                            <Icon className="w-3.5 h-3.5 text-zinc-600 dark:text-zinc-300" />
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-zinc-900 dark:text-white truncate">
                              {entry.title}
                            </div>
                            <div className="text-[11px] text-zinc-400 truncate">
                              {entry.kind} · {entry.subtitle}
                            </div>
                          </div>
                        </div>

                        <span className="shrink-0 text-[11px] font-medium">
                          {active ? (
                            <Check className="w-3.5 h-3.5 text-[#FF2469]" />
                          ) : (
                            <Plus className="w-3.5 h-3.5 text-zinc-400" />
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Edit Widgets Toggle (replaces Layout button) */}
          <button
            type="button"
            onClick={() => setLayoutMode((v) => !v)}
            title={layoutMode ? 'Done editing widgets' : 'Edit widgets (resize, reorder, remove)'}
            aria-label={layoutMode ? 'Done editing widgets' : 'Edit widgets'}
            aria-pressed={layoutMode}
            className={`w-8 h-8 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
              layoutMode
                ? 'border-[#FF2469] bg-[#FF2469] text-white'
                : 'border-zinc-200 dark:border-white/12 bg-white dark:bg-[#080808] text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-white/5'
            }`}
          >
            {layoutMode ? <Check className="w-3.5 h-3.5" /> : <Pencil className="w-3.5 h-3.5" />}
          </button>

          {/* Working Reset Layout & Filters Icon */}
          <button
            type="button"
            onClick={handleResetInsights}
            title="Reset widgets & filters"
            aria-label="Reset widgets and filters"
            className="w-8 h-8 rounded-lg border border-zinc-200 dark:border-white/12 bg-white dark:bg-[#080808] text-zinc-600 dark:text-zinc-300 hover:text-[#E11D58] hover:border-[#FF2469]/40 hover:bg-rose-50/60 dark:hover:text-[#FF4081] dark:hover:bg-[#FF2469]/15 flex items-center justify-center transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              aria-label="Sync insights"
              title="Sync insights"
              className="w-8 h-8 rounded-lg border border-zinc-200 dark:border-white/12 bg-white dark:bg-[#080808] text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-white/5 disabled:opacity-50 flex items-center justify-center cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          )}
        </div>
      </div>

      {/* Monochrome Metric Strip (INR ₹) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-zinc-200 dark:divide-white/10">
        <div className="p-4 space-y-1">
          <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
            Branches &amp; Depth
          </div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-zinc-900 dark:text-white">
            {stats.total}
          </div>
          <div className="text-[11px] font-mono text-zinc-400 tabular-nums">
            {stats.loopsCount} loops · avg {stats.avgDepth}d
          </div>
        </div>
        <div className="p-4 space-y-1">
          <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
            Active Shortlist Value
          </div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-zinc-900 dark:text-white">
            ₹{stats.activeBudget.toLocaleString('en-IN')}
          </div>
          <div className="text-[11px] font-mono text-zinc-400 tabular-nums">
            {stats.shortlisted} candidates
          </div>
        </div>
        <div className="p-4 space-y-1">
          <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
            Finalized Committed
          </div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-[#E11D58] dark:text-[#FF4081]">
            ₹{stats.finalizedBudget.toLocaleString('en-IN')}
          </div>
          <div className="text-[11px] font-mono text-zinc-400 tabular-nums">
            {stats.finalized} locked
          </div>
        </div>
        <div className="p-4 space-y-1">
          <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
            Threads &amp; Decisions
          </div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-zinc-900 dark:text-white">
            {stats.messagesTotal}
          </div>
          <div className="text-[11px] font-mono text-zinc-400 tabular-nums">
            {decisions.length} audit events
          </div>
        </div>
      </div>

      {/* Live 12-Column Resizable & Reorderable Widget Canvas */}
      {layout.length === 0 ? (
        <div className="bg-white dark:bg-[#080808] border border-dashed border-zinc-200 dark:border-white/15 rounded-xl p-10 text-center space-y-2.5">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            All widgets removed from canvas.
          </p>
          <button
            type="button"
            onClick={() => setAddMenuOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 h-8 rounded-lg bg-[#FF2469] text-white text-xs font-medium cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Insight Widget</span>
          </button>
        </div>
      ) : (
        <div
          ref={gridRef}
          className="grid grid-cols-1 lg:grid-cols-12 auto-rows-[minmax(155px,auto)] gap-4"
        >
          {layout.map((item, idx) => {
            const meta = catalogById.get(item.id);
            if (!meta) return null;
            const Icon = meta.icon;

            return (
              <section
                key={item.id}
                draggable={layoutMode}
                onDragStart={() => setDraggingId(item.id)}
                onDragOver={(e) => {
                  if (layoutMode) e.preventDefault();
                }}
                onDrop={() => reorderByDrop(item.id)}
                onDragEnd={() => setDraggingId(null)}
                className={`relative bg-white dark:bg-[#080808] border rounded-xl p-4 flex flex-col transition-shadow ${
                  COL_SPAN_CLASS[item.colSpan]
                } ${ROW_SPAN_CLASS[item.rowSpan]} ${
                  layoutMode
                    ? 'border-[#FF2469]/45 ring-1 ring-[#FF2469]/15 select-none'
                    : 'border-zinc-200 dark:border-white/10'
                }`}
              >
                {/* Widget Card Header */}
                <div className="flex items-center justify-between gap-2 pb-2.5 mb-2 border-b border-zinc-100 dark:border-white/8 shrink-0">
                  <div className="flex items-center gap-2 min-w-0">
                    {layoutMode && (
                      <GripVertical className="w-3.5 h-3.5 text-zinc-400 cursor-grab shrink-0" />
                    )}
                    <Icon className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                    <span className="text-xs font-semibold text-zinc-900 dark:text-white truncate">
                      {meta.title}
                    </span>
                    <span className="hidden sm:inline text-[11px] text-zinc-400 truncate">
                      · {meta.subtitle}
                    </span>
                  </div>

                  {layoutMode && (
                    <div className="flex items-center gap-1 shrink-0">
                      <span className="font-mono text-[10px] text-zinc-400 px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-white/8">
                        {item.colSpan}×{item.rowSpan}
                      </span>
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveWidget(idx, -1)}
                        aria-label="Move earlier"
                        className="w-6 h-6 rounded flex items-center justify-center text-zinc-400 hover:text-zinc-900 dark:hover:text-white disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowLeft className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === layout.length - 1}
                        onClick={() => moveWidget(idx, 1)}
                        aria-label="Move later"
                        className="w-6 h-6 rounded flex items-center justify-center text-zinc-400 hover:text-zinc-900 dark:hover:text-white disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowRight className="w-3 h-3" />
                      </button>
                      {item.id.startsWith('custom:') && (
                        <button
                          type="button"
                          onClick={() => {
                            const customObj = customCharts.find(
                              (c) => `custom:${c.id}` === item.id
                            );
                            if (customObj) {
                              setEditingCustomChart(customObj);
                              setChartStudioOpen(true);
                            }
                          }}
                          aria-label={`Edit ${meta.title}`}
                          className="w-6 h-6 rounded flex items-center justify-center text-zinc-400 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => removeWidget(item.id)}
                        aria-label={`Remove ${meta.title}`}
                        className="w-6 h-6 rounded flex items-center justify-center text-zinc-400 hover:text-red-500 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Widget Content */}
                <div className="flex-1 min-h-0">
                  <InsightsWidgetBody
                    id={item.id}
                    ctx={{
                      spaceNodes,
                      collections,
                      members,
                      decisions,
                      globalMessages,
                      theme,
                      customCharts,
                      onJumpToNode,
                      onOpenProfile,
                    }}
                  />
                </div>

                {/* All-Direction Resize Handles (N / S / E / W / SE) in Layout Mode */}
                {layoutMode && (
                  <>
                    <button
                      type="button"
                      aria-label="Resize top"
                      onPointerDown={(e) => startResize(e, item.id, 'n')}
                      className="hidden lg:block absolute inset-x-4 -top-1 h-2 cursor-ns-resize group"
                    >
                      <span className="block mx-auto w-8 h-1 rounded-full bg-zinc-300 dark:bg-zinc-600 group-hover:bg-[#FF2469]" />
                    </button>
                    <button
                      type="button"
                      aria-label="Resize bottom"
                      onPointerDown={(e) => startResize(e, item.id, 's')}
                      className="hidden lg:block absolute inset-x-4 -bottom-1 h-2 cursor-ns-resize group"
                    >
                      <span className="block mx-auto w-8 h-1 rounded-full bg-zinc-300 dark:bg-zinc-600 group-hover:bg-[#FF2469]" />
                    </button>
                    <button
                      type="button"
                      aria-label="Resize left"
                      onPointerDown={(e) => startResize(e, item.id, 'w')}
                      className="hidden lg:flex absolute inset-y-4 -left-1 w-2 cursor-ew-resize items-center justify-center group"
                    >
                      <span className="block w-1 h-8 rounded-full bg-zinc-300 dark:bg-zinc-600 group-hover:bg-[#FF2469]" />
                    </button>
                    <button
                      type="button"
                      aria-label="Resize right"
                      onPointerDown={(e) => startResize(e, item.id, 'e')}
                      className="hidden lg:flex absolute inset-y-4 -right-1 w-2 cursor-ew-resize items-center justify-center group"
                    >
                      <span className="block w-1 h-8 rounded-full bg-zinc-300 dark:bg-zinc-600 group-hover:bg-[#FF2469]" />
                    </button>
                    <button
                      type="button"
                      aria-label="Resize corner"
                      onPointerDown={(e) => startResize(e, item.id, 'se')}
                      className="hidden lg:flex absolute -right-1 -bottom-1 w-3.5 h-3.5 rounded-full bg-[#FF2469] border-2 border-white dark:border-[#080808] cursor-nwse-resize shadow-xs"
                    />
                  </>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* Action Inbox Kanban Board */}
      <div className="space-y-3 pt-2">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            Action Board
          </h2>
          <span className="font-mono text-[11px] text-zinc-400 tabular-nums">
            {openRequests.length + nodeRequests.length + pendingDecisions.length + reminders.length}{' '}
            items
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
          {/* Column 1: Needs Response */}
          <section className="bg-zinc-100/60 dark:bg-[#050507] border border-zinc-200 dark:border-white/10 rounded-xl p-3.5 space-y-3">
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2 text-xs font-semibold text-zinc-900 dark:text-white">
                <HelpCircle className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400" />
                <span>Needs Response</span>
              </div>
              <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
                {openRequests.length + nodeRequests.length}
              </span>
            </div>

            {openRequests.length === 0 && nodeRequests.length === 0 ? (
              <div className="py-8 text-center text-xs text-zinc-400 dark:text-zinc-500">
                All caught up
              </div>
            ) : (
              <div className="space-y-2">
                {openRequests.map((req) => {
                  const targetNode = nodeMap.get(req.nodeId);
                  return (
                    <div
                      key={req.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => onJumpToNode(req.spaceId, req.nodeId)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onJumpToNode(req.spaceId, req.nodeId);
                        }
                      }}
                      className="w-full text-left p-3 rounded-lg bg-white dark:bg-[#0B0B0E] border border-zinc-200/90 dark:border-white/10 hover:border-zinc-300 dark:hover:border-white/25 transition-colors space-y-1.5 cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-400 dark:text-zinc-500">
                        <span className="truncate">{spaceNameMap.get(req.spaceId) || 'Space'}</span>
                        <span className="font-mono shrink-0">{formatTimestamp(req.createdAt)}</span>
                      </div>
                      <div className="text-xs font-semibold text-zinc-900 dark:text-white truncate">
                        {targetNode?.title || 'Branch thread'}
                      </div>
                      <p className="text-xs text-zinc-600 dark:text-zinc-400 line-clamp-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            const mem = members.find((m) => m.uid === req.authorId);
                            onOpenProfile?.({
                              uid: req.authorId,
                              displayName: req.authorName,
                              photoUrl: mem?.photoUrl,
                            });
                          }}
                          className="font-medium text-zinc-800 dark:text-zinc-200 hover:text-[#E11D58] hover:underline cursor-pointer"
                        >
                          {req.authorName}
                        </button>
                        : {req.body}
                      </p>
                    </div>
                  );
                })}
                {nodeRequests.map((nr) => (
                  <button
                    key={nr.id}
                    type="button"
                    onClick={() => onJumpToNode(nr.spaceId, nr.id)}
                    className="w-full text-left p-3 rounded-lg bg-white dark:bg-[#0B0B0E] border border-zinc-200/90 dark:border-white/10 hover:border-zinc-300 dark:hover:border-white/25 transition-colors space-y-1 cursor-pointer"
                  >
                    <div className="text-[11px] text-zinc-400 truncate">
                      {spaceNameMap.get(nr.spaceId) || 'Space'}
                    </div>
                    <div className="text-xs font-semibold text-zinc-900 dark:text-white truncate">
                      {nr.title}
                    </div>
                    <div className="text-[11px] text-[#E11D58] dark:text-[#FF4081]">
                      Awaiting review
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Column 2: Pending Loop Decisions */}
          <section className="bg-zinc-100/60 dark:bg-[#050507] border border-zinc-200 dark:border-white/10 rounded-xl p-3.5 space-y-3">
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2 text-xs font-semibold text-zinc-900 dark:text-white">
                <CheckCircle2 className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400" />
                <span>Pending Decisions</span>
              </div>
              <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
                {pendingDecisions.length}
              </span>
            </div>

            {pendingDecisions.length === 0 ? (
              <div className="py-8 text-center text-xs text-zinc-400 dark:text-zinc-500">
                No pending Loops
              </div>
            ) : (
              <div className="space-y-2">
                {pendingDecisions.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onJumpToNode(item.spaceId, item.id)}
                    className="w-full text-left p-3 rounded-lg bg-white dark:bg-[#0B0B0E] border border-zinc-200/90 dark:border-white/10 hover:border-zinc-300 dark:hover:border-white/25 transition-colors space-y-1.5 cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-400 dark:text-zinc-500">
                      <span className="truncate">{spaceNameMap.get(item.spaceId) || 'Space'}</span>
                      <DecisionStatusLabel status={item.decisionStatus} iconOnly />
                    </div>
                    <div className="text-xs font-semibold text-zinc-900 dark:text-white truncate">
                      {item.title}
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                        <MessageSquare className="w-3 h-3" />
                        {item.messageCount}
                      </span>
                      <span className="inline-flex items-center gap-1 text-zinc-700 dark:text-zinc-300 font-medium">
                        Open <ArrowRight className="w-3 h-3" />
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Column 3: Reminders */}
          <section className="bg-zinc-100/60 dark:bg-[#050507] border border-zinc-200 dark:border-white/10 rounded-xl p-3.5 space-y-3">
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2 text-xs font-semibold text-zinc-900 dark:text-white">
                <Bell className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400" />
                <span>Reminders</span>
              </div>
              <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
                {reminders.length}
              </span>
            </div>

            {reminders.length === 0 ? (
              <div className="py-8 text-center text-xs text-zinc-400 dark:text-zinc-500">
                No reminders set
              </div>
            ) : (
              <div className="space-y-2">
                {reminders.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onJumpToNode(item.spaceId, item.id)}
                    className="w-full text-left p-3 rounded-lg bg-white dark:bg-[#0B0B0E] border border-zinc-200/90 dark:border-white/10 hover:border-zinc-300 dark:hover:border-white/25 transition-colors space-y-1.5 cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-zinc-400 dark:text-zinc-500 truncate">
                        {spaceNameMap.get(item.spaceId) || 'Space'}
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono text-zinc-600 dark:text-zinc-300 shrink-0">
                        <Clock className="w-3 h-3" />
                        {item.reminderAt}
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-zinc-900 dark:text-white truncate">
                      {item.title}
                    </div>
                    <DecisionStatusLabel status={item.decisionStatus} />
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
      {/* Chart Creation Studio Popup */}
      <Suspense fallback={null}>
        <CreateInsightChartModal
          open={chartStudioOpen}
          initialConfig={editingCustomChart}
          spaceNodes={spaceNodes}
          collections={collections}
          members={members}
          theme={theme}
          onClose={() => {
            setChartStudioOpen(false);
            setEditingCustomChart(null);
          }}
          onSave={handleSaveCustomChart}
        />
      </Suspense>
    </div>
  );
}
