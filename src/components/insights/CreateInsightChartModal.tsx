import { useEffect, useState, type FormEvent } from 'react';
import {
  Activity,
  BarChart2,
  BarChart3,
  Compass,
  LayoutGrid,
  LineChart,
  PieChart,
  Radar,
  ScatterChart,
  TrendingUp,
  X,
} from 'lucide-react';
import type {
  CollectionItem,
  LoopNode,
  SpaceMember,
} from '../../types/wishloop';
import { CustomInsightChartBody } from './ExtendedInsightCharts';
import type {
  CustomChartDimension,
  CustomChartMetric,
  CustomChartType,
  CustomInsightChartConfig,
  WidgetColSpan,
} from './widgetCatalogMeta';

interface CreateInsightChartModalProps {
  open: boolean;
  initialConfig?: CustomInsightChartConfig | null;
  spaceNodes: LoopNode[];
  collections: CollectionItem[];
  members: SpaceMember[];
  theme: 'light' | 'dark';
  onClose: () => void;
  onSave: (config: CustomInsightChartConfig) => void;
}

const CHART_TYPES: { id: CustomChartType; label: string; icon: typeof BarChart3 }[] = [
  { id: 'bar', label: 'Column', icon: BarChart3 },
  { id: 'horizontal-bar', label: 'Ranked Bar', icon: BarChart2 },
  { id: 'line', label: 'Line', icon: LineChart },
  { id: 'area', label: 'Area', icon: Activity },
  { id: 'pie', label: 'Donut', icon: PieChart },
  { id: 'composed', label: 'Bar + Line', icon: TrendingUp },
  { id: 'radar', label: 'Radar', icon: Radar },
  { id: 'scatter', label: 'Scatter', icon: ScatterChart },
  { id: 'radial', label: 'Radial', icon: Compass },
  { id: 'treemap', label: 'Treemap', icon: LayoutGrid },
];

const DIMENSIONS: { id: CustomChartDimension; label: string }[] = [
  { id: 'decisionStatus', label: 'Decision Stage' },
  { id: 'nodeType', label: 'Node Type' },
  { id: 'collectionId', label: 'Folder' },
  { id: 'source', label: 'Store / Source' },
  { id: 'sharerName', label: 'Contributor' },
  { id: 'visibility', label: 'Privacy Visibility' },
  { id: 'depth', label: 'Branch Depth' },
];

const METRICS: { id: CustomChartMetric; label: string }[] = [
  { id: 'count', label: 'Item Count' },
  { id: 'totalSpend', label: 'Total Spend (₹)' },
  { id: 'avgPrice', label: 'Average Price (₹)' },
  { id: 'messageCount', label: 'Total Replies' },
  { id: 'pendingCount', label: 'Open Requests' },
];

const ACCENT_COLORS = ['#FF2469', '#6366F1', '#10B981', '#F59E0B', '#0EA5E9'];

const SPAN_CHOICES: { value: WidgetColSpan; label: string }[] = [
  { value: 4, label: 'Compact (1/3)' },
  { value: 6, label: 'Medium (1/2)' },
  { value: 8, label: 'Wide (2/3)' },
  { value: 12, label: 'Full Width' },
];

export function CreateInsightChartModal({
  open,
  initialConfig,
  spaceNodes,
  collections,
  members,
  theme,
  onClose,
  onSave,
}: CreateInsightChartModalProps) {
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [chartType, setChartType] = useState<CustomChartType>('bar');
  const [dimension, setDimension] = useState<CustomChartDimension>('collectionId');
  const [metric, setMetric] = useState<CustomChartMetric>('totalSpend');
  const [accentColor, setAccentColor] = useState('#FF2469');
  const [collectionFilter, setCollectionFilter] = useState('');
  const [defaultColSpan, setDefaultColSpan] = useState<WidgetColSpan>(6);

  useEffect(() => {
    if (!open) return;
    if (initialConfig) {
      setTitle(initialConfig.title);
      setSubtitle(initialConfig.subtitle || '');
      setChartType(initialConfig.chartType);
      setDimension(initialConfig.dimension);
      setMetric(initialConfig.metric);
      setAccentColor(initialConfig.accentColor || '#FF2469');
      setCollectionFilter(initialConfig.collectionFilter || '');
      setDefaultColSpan(initialConfig.defaultColSpan || 6);
    } else {
      setTitle('');
      setSubtitle('');
      setChartType('bar');
      setDimension('collectionId');
      setMetric('totalSpend');
      setAccentColor('#FF2469');
      setCollectionFilter('');
      setDefaultColSpan(6);
    }
  }, [open, initialConfig]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const autoTitle =
    title.trim() ||
    `${METRICS.find((m) => m.id === metric)?.label || 'Metric'} by ${
      DIMENSIONS.find((d) => d.id === dimension)?.label || 'Group'
    }`;

  const previewConfig: CustomInsightChartConfig = {
    id: initialConfig?.id || `chart_${Date.now()}`,
    title: autoTitle,
    subtitle:
      subtitle.trim() ||
      `${CHART_TYPES.find((t) => t.id === chartType)?.label || 'Chart'} · Live space data`,
    chartType,
    dimension,
    metric,
    accentColor,
    collectionFilter: collectionFilter || undefined,
    defaultColSpan,
    createdAt: initialConfig?.createdAt || Date.now(),
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSave(previewConfig);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center bg-black/60 backdrop-blur-[2px] p-3 sm:p-5 overflow-y-auto"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Create Custom Chart"
    >
      <div className="w-full max-w-4xl bg-white dark:bg-[#08080A] border border-zinc-200 dark:border-white/15 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-zinc-200 dark:border-white/10 shrink-0">
          <div>
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">
              {initialConfig ? 'Edit Custom Insight Chart' : 'Create Custom Insight Chart'}
            </h2>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
              Choose chart geometry, data dimension &amp; metric with live preview
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close chart studio"
            className="p-2 rounded-lg text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Two-column Body (modeled on BlockStudioModal) */}
        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
          {/* LEFT: Chart Configuration Controls */}
          <div className="lg:w-[55%] max-h-[50%] lg:max-h-none min-h-0 overflow-y-auto saasto-scrollbar p-5 space-y-4 border-b lg:border-b-0 lg:border-r border-zinc-200 dark:border-white/10">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
                  Chart Title
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Store Budget Breakdown"
                  className="w-full h-9 px-3 text-xs rounded-lg border border-zinc-200 dark:border-white/12 bg-white dark:bg-[#0D0D11] text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#FF2469]/25 focus:border-[#FF2469]"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
                  Subtitle (optional)
                </label>
                <input
                  type="text"
                  maxLength={100}
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                  placeholder="Short description..."
                  className="w-full h-9 px-3 text-xs rounded-lg border border-zinc-200 dark:border-white/12 bg-white dark:bg-[#0D0D11] text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#FF2469]/25 focus:border-[#FF2469]"
                />
              </div>
            </div>

            {/* Chart Type Selector */}
            <div className="space-y-1.5">
              <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
                Chart Visualization
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                {CHART_TYPES.map((ct) => {
                  const Icon = ct.icon;
                  const active = chartType === ct.id;
                  return (
                    <button
                      key={ct.id}
                      type="button"
                      onClick={() => setChartType(ct.id)}
                      className={`flex flex-col items-center justify-center gap-1 py-2 px-1.5 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                        active
                          ? 'border-[#FF2469] bg-rose-50/80 dark:bg-[#FF2469]/15 text-[#E11D58] dark:text-[#FF5C8D]'
                          : 'border-zinc-200 dark:border-white/12 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-white/5'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span className="truncate max-w-full">{ct.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Dimension & Metric */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
                  Group By (Dimension)
                </label>
                <select
                  value={dimension}
                  onChange={(e) => setDimension(e.target.value as CustomChartDimension)}
                  className="w-full h-9 px-2.5 text-xs rounded-lg border border-zinc-200 dark:border-white/12 bg-white dark:bg-[#0D0D11] text-zinc-900 dark:text-white focus:outline-none focus:border-[#FF2469]"
                >
                  {DIMENSIONS.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
                  Measure (Y Axis)
                </label>
                <select
                  value={metric}
                  onChange={(e) => setMetric(e.target.value as CustomChartMetric)}
                  className="w-full h-9 px-2.5 text-xs rounded-lg border border-zinc-200 dark:border-white/12 bg-white dark:bg-[#0D0D11] text-zinc-900 dark:text-white focus:outline-none focus:border-[#FF2469]"
                >
                  {METRICS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Scope Filter & Width */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
                  Folder Scope
                </label>
                <select
                  value={collectionFilter}
                  onChange={(e) => setCollectionFilter(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs rounded-lg border border-zinc-200 dark:border-white/12 bg-white dark:bg-[#0D0D11] text-zinc-900 dark:text-white focus:outline-none focus:border-[#FF2469]"
                >
                  <option value="">All folders in Space</option>
                  {collections.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
                  Card Width
                </label>
                <select
                  value={defaultColSpan}
                  onChange={(e) => setDefaultColSpan(Number(e.target.value) as WidgetColSpan)}
                  className="w-full h-9 px-2.5 text-xs rounded-lg border border-zinc-200 dark:border-white/12 bg-white dark:bg-[#0D0D11] text-zinc-900 dark:text-white focus:outline-none focus:border-[#FF2469]"
                >
                  {SPAN_CHOICES.map((sc) => (
                    <option key={sc.value} value={sc.value}>
                      {sc.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Accent Color */}
            <div className="space-y-1.5">
              <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
                Accent Palette
              </label>
              <div className="flex items-center gap-2">
                {ACCENT_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setAccentColor(hex)}
                    aria-label={`Use accent ${hex}`}
                    className={`w-7 h-7 rounded-full border-2 transition-transform cursor-pointer ${
                      accentColor === hex
                        ? 'scale-110 border-zinc-900 dark:border-white'
                        : 'border-transparent opacity-80 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* RIGHT: Live Preview + Submit Actions */}
          <div className="lg:w-[45%] flex flex-col justify-between p-5 bg-zinc-50/70 dark:bg-[#0D0D12] min-h-0 overflow-y-auto saasto-scrollbar">
            <div className="space-y-2.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Live Preview
              </div>
              <div className="rounded-xl border border-zinc-200 dark:border-white/12 bg-white dark:bg-[#080808] p-4 space-y-3">
                <div className="border-b border-zinc-100 dark:border-white/8 pb-2">
                  <div className="text-xs font-semibold text-zinc-900 dark:text-white truncate">
                    {previewConfig.title}
                  </div>
                  <div className="text-[11px] text-zinc-400 truncate">
                    {previewConfig.subtitle}
                  </div>
                </div>
                <div className="h-52">
                  <CustomInsightChartBody
                    config={previewConfig}
                    ctx={{ spaceNodes, collections, members, theme }}
                  />
                </div>
              </div>
            </div>

            <div className="pt-4 mt-4 border-t border-zinc-200 dark:border-white/10 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="h-8 px-3.5 rounded-lg border border-zinc-200 dark:border-white/12 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/8 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="h-8 px-4 rounded-lg bg-[#FF2469] text-white text-xs font-semibold hover:bg-[#E11D58] cursor-pointer"
              >
                {initialConfig ? 'Update Chart' : 'Add Chart to Insights'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
