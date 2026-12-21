import { useMemo, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { DecisionStatus, LoopNode } from '../types/wishloop';

const STATUS_META: { status: DecisionStatus; label: string; highlight?: boolean }[] = [
  { status: 'exploring', label: 'Exploring' },
  { status: 'shortlisted', label: 'Shortlisted' },
  { status: 'selected', label: 'Selected', highlight: true },
  { status: 'finalized', label: 'Finalized', highlight: true },
  { status: 'postponed', label: 'Postponed' },
  { status: 'rejected', label: 'Rejected' },
];

function getChartTheme(theme: 'light' | 'dark') {
  return {
    grid: theme === 'dark' ? 'rgba(255,255,255,0.06)' : 'rgba(24,24,27,0.06)',
    axis: theme === 'dark' ? '#A1A1AA' : '#52525B',
    neutralBar: theme === 'dark' ? '#3F3F46' : '#D4D4D8',
    midBar: theme === 'dark' ? '#71717A' : '#71717A',
    accentBar: '#FF2469',
    tooltipBg: theme === 'dark' ? '#0D0D10' : '#FFFFFF',
    tooltipBorder: theme === 'dark' ? 'rgba(255,255,255,0.12)' : '#E4E4E7',
    tooltipText: theme === 'dark' ? '#FAFAFA' : '#18181B',
  };
}

export function parseNumericPrice(raw: string): number | null {
  if (!raw) return null;
  const cleaned = raw.replace(/[^0-9.]/g, '');
  if (!cleaned) return null;
  const num = Number.parseFloat(cleaned);
  return Number.isFinite(num) && num > 0 ? num : null;
}

interface LiveWorkspaceChartsProps {
  nodes: LoopNode[];
  theme: 'light' | 'dark';
  onFilterByStatus?: (status: 'all' | DecisionStatus) => void;
}

export function LiveWorkspaceCharts({
  nodes,
  theme,
  onFilterByStatus,
}: LiveWorkspaceChartsProps) {
  const c = getChartTheme(theme);
  const containerRef = useRef<HTMLDivElement>(null);
  const [leftPct, setLeftPct] = useState(50);

  const handleResizeStart = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startPct = leftPct;
    const rectWidth = containerRef.current?.getBoundingClientRect().width || 900;

    const handleMove = (moveEvent: MouseEvent) => {
      const deltaPct = ((moveEvent.clientX - startX) / rectWidth) * 100;
      setLeftPct(Math.max(32, Math.min(68, Math.round((startPct + deltaPct) * 10) / 10)));
    };

    const handleUp = () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };

    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
  };

  const decisionMix = useMemo(() => {
    const counts = new Map<DecisionStatus, number>();
    for (const n of nodes) {
      counts.set(n.decisionStatus, (counts.get(n.decisionStatus) || 0) + 1);
    }
    return STATUS_META.map((m) => ({
      status: m.status,
      stage: m.label,
      count: counts.get(m.status) || 0,
      fill:
        m.status === 'finalized'
          ? c.accentBar
          : m.status === 'selected'
          ? c.midBar
          : c.neutralBar,
    }));
  }, [nodes, c]);

  const loopBreakdown = useMemo(() => {
    const roots = nodes.filter((n) => n.nodeType === 'loop');
    return roots.slice(0, 6).map((root) => {
      const children = nodes.filter((n) => n.rootLoopId === root.id);
      const totalMsgs = children.reduce((acc, item) => acc + (item.messageCount || 0), 0);
      return {
        id: root.id,
        name: root.title.length > 16 ? `${root.title.slice(0, 15)}…` : root.title,
        branches: Math.max(0, children.length - 1),
        messages: totalMsgs,
      };
    });
  }, [nodes]);

  if (nodes.length === 0) {
    return (
      <div className="p-8 text-center text-xs text-zinc-500 dark:text-zinc-400 border border-zinc-200 dark:border-white/10 rounded-xl bg-white dark:bg-[#080808]">
        Add Loops or branches to view Space insights.
      </div>
    );
  }

  return (
    <div ref={containerRef} className="flex flex-col lg:flex-row items-stretch gap-4 lg:gap-0">
      {/* 1. Decision Funnel */}
      <div
        style={{ ['--chart-left-w' as string]: `calc(${leftPct}% - 6px)` }}
        className="w-full lg:w-[var(--chart-left-w)] lg:shrink-0 min-w-0 bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl p-4 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-zinc-900 dark:text-white">
            Decision Pipeline
          </span>
          <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
            {nodes.length} branches
          </span>
        </div>

        <div className="w-full h-44">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={decisionMix}
              layout="vertical"
              margin={{ top: 2, right: 14, left: 6, bottom: 0 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke={c.grid} horizontal={false} />
              <XAxis
                type="number"
                allowDecimals={false}
                tick={{ fill: c.axis, fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                type="category"
                dataKey="stage"
                width={76}
                tick={{ fill: c.axis, fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                formatter={(val) => [`${Number(val ?? 0)}`, 'Count']}
                contentStyle={{
                  backgroundColor: c.tooltipBg,
                  borderColor: c.tooltipBorder,
                  borderRadius: '10px',
                  color: c.tooltipText,
                  fontSize: '12px',
                }}
              />
              <Bar
                dataKey="count"
                radius={[0, 5, 5, 0]}
                barSize={14}
                onClick={(_entry, index) => {
                  const target = decisionMix[index];
                  if (onFilterByStatus && target?.status) {
                    onFilterByStatus(target.status);
                  }
                }}
                className={onFilterByStatus ? 'cursor-pointer' : ''}
              >
                {decisionMix.map((entry) => (
                  <Cell key={entry.status} fill={entry.fill} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Hover-highlighted Stretchable Divider */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize charts"
        title="Drag to resize · Double-click to reset"
        onMouseDown={handleResizeStart}
        onDoubleClick={() => setLeftPct(50)}
        className="hidden lg:flex w-3 shrink-0 cursor-col-resize items-center justify-center group select-none"
      >
        <span className="w-[3px] h-10 rounded-full bg-transparent group-hover:bg-[#FF2469] group-hover:scale-y-125 transition-all" />
      </div>

      {/* 2. Loop Activity */}
      <div className="flex-1 min-w-0 bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-zinc-900 dark:text-white">
            Loop Depth &amp; Activity
          </span>
          <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
            Top {loopBreakdown.length} loops
          </span>
        </div>

        <div className="w-full h-44">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={loopBreakdown}
              margin={{ top: 6, right: 10, left: -18, bottom: 0 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke={c.grid} vertical={false} />
              <XAxis
                dataKey="name"
                tick={{ fill: c.axis, fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fill: c.axis, fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: c.tooltipBg,
                  borderColor: c.tooltipBorder,
                  borderRadius: '10px',
                  color: c.tooltipText,
                  fontSize: '12px',
                }}
              />
              <Bar dataKey="branches" name="Branches" fill={c.neutralBar} radius={[4, 4, 0, 0]} />
              <Bar dataKey="messages" name="Messages" fill={c.accentBar} radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}

export function LiveComparisonPriceChart({
  items,
  theme,
}: {
  items: LoopNode[];
  theme: 'light' | 'dark';
}) {
  const c = getChartTheme(theme);

  const data = useMemo(() => {
    return items
      .map((item) => {
        const numeric = parseNumericPrice(item.price);
        if (numeric === null) return null;
        const isChosen =
          item.decisionStatus === 'finalized' || item.decisionStatus === 'selected';
        return {
          name: item.title.length > 18 ? `${item.title.slice(0, 17)}…` : item.title,
          price: numeric,
          fill: isChosen ? c.accentBar : c.neutralBar,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [items, c]);

  if (data.length < 2) return null;

  return (
    <div className="bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-zinc-900 dark:text-white">
          Price Comparison ({data.length} options)
        </span>
        <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
          ₹{Math.min(...data.map((d) => d.price)).toLocaleString('en-IN')} – ₹
          {Math.max(...data.map((d) => d.price)).toLocaleString('en-IN')}
        </span>
      </div>

      <div className="w-full h-40">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 6, right: 12, left: -8, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={c.grid} vertical={false} />
            <XAxis
              dataKey="name"
              tick={{ fill: c.axis, fontSize: 11 }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              tick={{ fill: c.axis, fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              tickFormatter={(v: number) => `₹${v.toLocaleString('en-IN')}`}
            />
            <Tooltip
              formatter={(value) => [`₹${Number(value ?? 0).toLocaleString('en-IN')}`, 'Price']}
              contentStyle={{
                backgroundColor: c.tooltipBg,
                borderColor: c.tooltipBorder,
                borderRadius: '10px',
                color: c.tooltipText,
                fontSize: '12px',
              }}
            />
            <Bar dataKey="price" radius={[5, 5, 0, 0]} maxBarSize={52}>
              {data.map((entry, idx) => (
                <Cell key={idx} fill={entry.fill} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function LiveBudgetStageChart({
  nodes,
  theme,
}: {
  nodes: LoopNode[];
  theme: 'light' | 'dark';
}) {
  const c = getChartTheme(theme);

  const stageTotals = useMemo(() => {
    const groups: { key: DecisionStatus; label: string; highlight?: boolean }[] = [
      { key: 'exploring', label: 'Exploring' },
      { key: 'shortlisted', label: 'Shortlisted' },
      { key: 'selected', label: 'Selected', highlight: true },
      { key: 'finalized', label: 'Finalized', highlight: true },
    ];
    return groups.map((g) => {
      const sum = nodes
        .filter((n) => n.decisionStatus === g.key)
        .reduce((acc, n) => acc + (parseNumericPrice(n.price) || 0), 0);
      return {
        label: g.label,
        amount: Math.round(sum),
        fill:
          g.key === 'finalized'
            ? c.accentBar
            : g.key === 'selected'
            ? c.midBar
            : c.neutralBar,
      };
    });
  }, [nodes, c]);

  const totalAll = stageTotals.reduce((acc, s) => acc + s.amount, 0);
  if (totalAll <= 0) return null;

  return (
    <div className="bg-white dark:bg-[#080808] border border-zinc-200 dark:border-white/10 rounded-xl p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-zinc-900 dark:text-white">
          Budget by Decision Stage
        </span>
        <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
          ₹{totalAll.toLocaleString('en-IN')} indexed
        </span>
      </div>

      <div className="w-full h-40">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={stageTotals} margin={{ top: 6, right: 12, left: -8, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={c.grid} vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fill: c.axis, fontSize: 11 }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              tick={{ fill: c.axis, fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              tickFormatter={(v: number) => `₹${v.toLocaleString('en-IN')}`}
            />
            <Tooltip
              formatter={(value) => [`₹${Number(value ?? 0).toLocaleString('en-IN')}`, 'Total Value']}
              contentStyle={{
                backgroundColor: c.tooltipBg,
                borderColor: c.tooltipBorder,
                borderRadius: '10px',
                color: c.tooltipText,
                fontSize: '12px',
              }}
            />
            <Bar dataKey="amount" radius={[5, 5, 0, 0]} maxBarSize={52}>
              {stageTotals.map((entry, idx) => (
                <Cell key={idx} fill={entry.fill} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
