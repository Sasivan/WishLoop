import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  PolarAngleAxis,
  PolarGrid,
  Radar,
  RadarChart,
  RadialBar,
  RadialBarChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  Treemap,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import { parseNumericPrice } from '../../utils/price';
import { toSortableTimestampMs } from '../../utils/sortEngine';
import type {
  BuiltinInsightsWidgetId,
  CustomChartDimension,
  CustomChartMetric,
  CustomInsightChartConfig,
  InsightsWidgetRenderContext,
} from './widgetCatalogMeta';

const formatINR = (val: number) => `₹${Math.round(val).toLocaleString('en-IN')}`;
const shortINR = (val: number) => (val >= 1000 ? `₹${Math.round(val / 1000)}k` : `₹${Math.round(val)}`);

const CHART_PALETTE = ['#FF2469', '#6366F1', '#10B981', '#F59E0B', '#0EA5E9', '#EC4899', '#8B5CF6'];

export function computeCustomChartSeries(
  config: CustomInsightChartConfig,
  ctx: Pick<InsightsWidgetRenderContext, 'spaceNodes' | 'collections' | 'members'>
) {
  const folderMap = new Map(ctx.collections.map((c) => [c.id, c.title]));
  const scopedNodes = config.collectionFilter
    ? ctx.spaceNodes.filter((n) => n.collectionId === config.collectionFilter)
    : ctx.spaceNodes;

  const getDimLabel = (n: (typeof scopedNodes)[number], dim: CustomChartDimension): string => {
    switch (dim) {
      case 'decisionStatus':
        return n.decisionStatus.charAt(0).toUpperCase() + n.decisionStatus.slice(1);
      case 'nodeType':
        return n.nodeType.charAt(0).toUpperCase() + n.nodeType.slice(1);
      case 'collectionId':
        return n.collectionId ? folderMap.get(n.collectionId) || 'Folder' : 'Unsorted';
      case 'source':
        return n.source?.trim() || 'Direct Note';
      case 'sharerName':
        return n.sharerName?.trim() || 'Member';
      case 'visibility':
        return (n.visibility || 'private').charAt(0).toUpperCase() + (n.visibility || 'private').slice(1);
      case 'depth':
        return `Depth ${n.depth || 0}`;
    }
  };

  interface Bucket {
    name: string;
    count: number;
    totalSpend: number;
    pricedCount: number;
    messageCount: number;
    pendingCount: number;
  }

  const buckets = new Map<string, Bucket>();
  for (const node of scopedNodes) {
    const label = getDimLabel(node, config.dimension);
    const cur = buckets.get(label) || {
      name: label,
      count: 0,
      totalSpend: 0,
      pricedCount: 0,
      messageCount: 0,
      pendingCount: 0,
    };
    const p = parseNumericPrice(node.price);
    cur.count += 1;
    if (p !== null && p > 0) {
      cur.totalSpend += p;
      cur.pricedCount += 1;
    }
    cur.messageCount += node.messageCount || 0;
    if (node.needsResponseFrom) cur.pendingCount += 1;
    buckets.set(label, cur);
  }

  const readMetric = (b: Bucket, metric: CustomChartMetric): number => {
    switch (metric) {
      case 'count':
        return b.count;
      case 'totalSpend':
        return Math.round(b.totalSpend);
      case 'avgPrice':
        return b.pricedCount > 0 ? Math.round(b.totalSpend / b.pricedCount) : 0;
      case 'messageCount':
        return b.messageCount;
      case 'pendingCount':
        return b.pendingCount;
    }
  };

  const rows = Array.from(buckets.values())
    .map((b) => ({
      name: b.name.length > 16 ? `${b.name.slice(0, 15)}…` : b.name,
      fullName: b.name,
      value: readMetric(b, config.metric),
      secondary: b.count,
      spend: Math.round(b.totalSpend),
      replies: b.messageCount,
    }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 10);

  return rows.length > 0 ? rows : [{ name: 'No data', fullName: 'No data', value: 0, secondary: 0, spend: 0, replies: 0 }];
}

export function CustomInsightChartBody({
  config,
  ctx,
}: {
  config: CustomInsightChartConfig;
  ctx: Pick<InsightsWidgetRenderContext, 'spaceNodes' | 'collections' | 'members' | 'theme'>;
}) {
  const isDark = ctx.theme === 'dark';
  const gridStroke = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.07)';
  const tickFill = isDark ? '#a1a1aa' : '#71717a';
  const accent = config.accentColor || '#FF2469';
  const tooltipStyle = {
    backgroundColor: isDark ? '#0B0B0E' : '#FFFFFF',
    border: isDark ? '1px solid rgba(255,255,255,0.14)' : '1px solid #e4e4e7',
    borderRadius: '8px',
    fontSize: '12px',
    color: isDark ? '#f4f4f5' : '#18181b',
  };
  const isCurrency = config.metric === 'totalSpend' || config.metric === 'avgPrice';
  const data = computeCustomChartSeries(config, ctx);

  if (config.chartType === 'horizontal-bar') {
    return (
      <div className="w-full h-full min-h-[190px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} layout="vertical" margin={{ top: 6, right: 14, left: 6, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} horizontal={false} />
            <XAxis
              type="number"
              allowDecimals={false}
              tick={{ fill: tickFill, fontSize: 10 }}
              tickFormatter={isCurrency ? shortINR : undefined}
              axisLine={false}
              tickLine={false}
            />
            <YAxis type="category" dataKey="name" width={88} tick={{ fill: tickFill, fontSize: 10 }} axisLine={false} tickLine={false} />
            <Tooltip contentStyle={tooltipStyle} formatter={(v) => [isCurrency ? formatINR(Number(v) || 0) : v, config.title]} />
            <Bar dataKey="value" fill={accent} radius={[0, 6, 6, 0]} maxBarSize={22} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    );
  }

  if (config.chartType === 'line') {
    return (
      <div className="w-full h-full min-h-[190px]">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 10, left: -12, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
            <XAxis dataKey="name" tick={{ fill: tickFill, fontSize: 10 }} axisLine={false} tickLine={false} />
            <YAxis allowDecimals={false} tick={{ fill: tickFill, fontSize: 10 }} tickFormatter={isCurrency ? shortINR : undefined} axisLine={false} tickLine={false} />
            <Tooltip contentStyle={tooltipStyle} formatter={(v) => [isCurrency ? formatINR(Number(v) || 0) : v, config.title]} />
            <Line type="monotone" dataKey="value" stroke={accent} strokeWidth={2.5} dot={{ r: 3.5, fill: accent }} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    );
  }

  if (config.chartType === 'area') {
    return (
      <div className="w-full h-full min-h-[190px]">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 8, right: 10, left: -12, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
            <XAxis dataKey="name" tick={{ fill: tickFill, fontSize: 10 }} axisLine={false} tickLine={false} />
            <YAxis allowDecimals={false} tick={{ fill: tickFill, fontSize: 10 }} tickFormatter={isCurrency ? shortINR : undefined} axisLine={false} tickLine={false} />
            <Tooltip contentStyle={tooltipStyle} formatter={(v) => [isCurrency ? formatINR(Number(v) || 0) : v, config.title]} />
            <Area type="monotone" dataKey="value" stroke={accent} strokeWidth={2} fill={accent} fillOpacity={0.2} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    );
  }

  if (config.chartType === 'pie') {
    return (
      <div className="w-full h-full min-h-[190px] flex flex-col">
        <div className="flex-1 min-h-[150px]">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={data} dataKey="value" nameKey="name" innerRadius="48%" outerRadius="78%" paddingAngle={3}>
                {data.map((row, idx) => (
                  <Cell key={row.name} fill={idx === 0 ? accent : CHART_PALETTE[(idx + 1) % CHART_PALETTE.length]} />
                ))}
              </Pie>
              <Tooltip contentStyle={tooltipStyle} formatter={(v) => [isCurrency ? formatINR(Number(v) || 0) : v, config.title]} />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2.5 text-[10px] text-zinc-500 dark:text-zinc-400">
          {data.slice(0, 4).map((d, idx) => (
            <span key={d.name} className="inline-flex items-center gap-1 font-mono tabular-nums">
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: idx === 0 ? accent : CHART_PALETTE[(idx + 1) % CHART_PALETTE.length] }} />
              {d.name}: {isCurrency ? shortINR(d.value) : d.value}
            </span>
          ))}
        </div>
      </div>
    );
  }

  if (config.chartType === 'radar') {
    return (
      <div className="w-full h-full min-h-[190px]">
        <ResponsiveContainer width="100%" height="100%">
          <RadarChart data={data}>
            <PolarGrid stroke={gridStroke} />
            <PolarAngleAxis dataKey="name" tick={{ fill: tickFill, fontSize: 10 }} />
            <Tooltip contentStyle={tooltipStyle} />
            <Radar dataKey="value" stroke={accent} fill={accent} fillOpacity={0.28} />
          </RadarChart>
        </ResponsiveContainer>
      </div>
    );
  }

  if (config.chartType === 'scatter') {
    return (
      <div className="w-full h-full min-h-[190px]">
        <ResponsiveContainer width="100%" height="100%">
          <ScatterChart margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
            <XAxis type="number" dataKey="secondary" name="Items" allowDecimals={false} tick={{ fill: tickFill, fontSize: 10 }} axisLine={false} tickLine={false} />
            <YAxis type="number" dataKey="value" name={config.title} tick={{ fill: tickFill, fontSize: 10 }} tickFormatter={isCurrency ? shortINR : undefined} axisLine={false} tickLine={false} />
            <ZAxis type="number" dataKey="replies" range={[50, 220]} />
            <Tooltip contentStyle={tooltipStyle} />
            <Scatter data={data} fill={accent} />
          </ScatterChart>
        </ResponsiveContainer>
      </div>
    );
  }

  if (config.chartType === 'radial') {
    const radialData = data.slice(0, 5).map((d, idx) => ({
      ...d,
      fill: idx === 0 ? accent : CHART_PALETTE[(idx + 1) % CHART_PALETTE.length],
    }));
    return (
      <div className="w-full h-full min-h-[190px]">
        <ResponsiveContainer width="100%" height="100%">
          <RadialBarChart innerRadius="28%" outerRadius="92%" data={radialData} startAngle={180} endAngle={0}>
            <RadialBar background={{ fill: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)' }} dataKey="value" cornerRadius={6} />
            <Tooltip contentStyle={tooltipStyle} formatter={(v) => [isCurrency ? formatINR(Number(v) || 0) : v, config.title]} />
          </RadialBarChart>
        </ResponsiveContainer>
      </div>
    );
  }

  if (config.chartType === 'treemap') {
    const treeData = data.filter((d) => d.value > 0);
    return (
      <div className="w-full h-full min-h-[190px]">
        <ResponsiveContainer width="100%" height="100%">
          <Treemap
            data={treeData.length > 0 ? treeData : [{ name: 'Empty', value: 1 }]}
            dataKey="value"
            nameKey="name"
            stroke={isDark ? '#0B0B0E' : '#FFFFFF'}
            fill={accent}
          >
            <Tooltip contentStyle={tooltipStyle} formatter={(v) => [isCurrency ? formatINR(Number(v) || 0) : v, config.title]} />
          </Treemap>
        </ResponsiveContainer>
      </div>
    );
  }

  if (config.chartType === 'composed') {
    return (
      <div className="w-full h-full min-h-[190px]">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 8, right: 10, left: -12, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
            <XAxis dataKey="name" tick={{ fill: tickFill, fontSize: 10 }} axisLine={false} tickLine={false} />
            <YAxis allowDecimals={false} tick={{ fill: tickFill, fontSize: 10 }} tickFormatter={isCurrency ? shortINR : undefined} axisLine={false} tickLine={false} />
            <Tooltip contentStyle={tooltipStyle} />
            <Bar dataKey="value" name={config.metric} fill={accent} radius={[6, 6, 0, 0]} maxBarSize={32} />
            <Line type="monotone" dataKey="replies" name="Replies" stroke="#10b981" strokeWidth={2} dot={{ r: 3 }} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    );
  }

  // Default: vertical bar
  return (
    <div className="w-full h-full min-h-[190px]">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
          <XAxis dataKey="name" tick={{ fill: tickFill, fontSize: 10 }} axisLine={false} tickLine={false} />
          <YAxis allowDecimals={false} tick={{ fill: tickFill, fontSize: 10 }} tickFormatter={isCurrency ? shortINR : undefined} axisLine={false} tickLine={false} />
          <Tooltip contentStyle={tooltipStyle} formatter={(v) => [isCurrency ? formatINR(Number(v) || 0) : v, config.title]} />
          <Bar dataKey="value" fill={accent} radius={[6, 6, 0, 0]} maxBarSize={36} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ExtendedBuiltinChartBody({
  id,
  ctx,
}: {
  id: BuiltinInsightsWidgetId;
  ctx: InsightsWidgetRenderContext;
}) {
  const { spaceNodes, collections, members, decisions, globalMessages, theme } = ctx;
  const isDark = theme === 'dark';
  const gridStroke = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.07)';
  const tickFill = isDark ? '#a1a1aa' : '#71717a';
  const tooltipStyle = {
    backgroundColor: isDark ? '#0B0B0E' : '#FFFFFF',
    border: isDark ? '1px solid rgba(255,255,255,0.14)' : '1px solid #e4e4e7',
    borderRadius: '8px',
    fontSize: '12px',
    color: isDark ? '#f4f4f5' : '#18181b',
  };

  if (id === 'source_bar') {
    const map = new Map<string, { source: string; count: number; spend: number }>();
    for (const n of spaceNodes) {
      const src = n.source?.trim() || 'Direct Note';
      const cur = map.get(src) || { source: src, count: 0, spend: 0 };
      cur.count += 1;
      cur.spend += parseNumericPrice(n.price) || 0;
      map.set(src, cur);
    }
    const data = Array.from(map.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);
    const safeData = data.length > 0 ? data : [{ source: 'No items', count: 0, spend: 0 }];
    return (
      <div className="w-full h-full min-h-[190px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={safeData} layout="vertical" margin={{ top: 6, right: 16, left: 6, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} horizontal={false} />
            <XAxis type="number" allowDecimals={false} tick={{ fill: tickFill, fontSize: 10 }} axisLine={false} tickLine={false} />
            <YAxis type="category" dataKey="source" width={92} tick={{ fill: tickFill, fontSize: 10 }} axisLine={false} tickLine={false} />
            <Tooltip contentStyle={tooltipStyle} />
            <Bar dataKey="count" name="Items" fill="#FF2469" radius={[0, 6, 6, 0]} maxBarSize={20} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    );
  }

  if (id === 'decision_radial') {
    const total = Math.max(1, spaceNodes.length);
    const finalizedPct = Math.round(
      (spaceNodes.filter((n) => n.decisionStatus === 'finalized').length / total) * 100
    );
    const decidedPct = Math.round(
      (spaceNodes.filter((n) => n.decisionStatus === 'selected' || n.decisionStatus === 'finalized').length / total) * 100
    );
    const discussedPct = Math.round(
      (spaceNodes.filter((n) => (n.messageCount || 0) > 0).length / total) * 100
    );
    const data = [
      { name: 'Finalized %', value: finalizedPct, fill: '#FF2469' },
      { name: 'Selected+ %', value: decidedPct, fill: '#10B981' },
      { name: 'Discussed %', value: discussedPct, fill: '#6366F1' },
    ];
    return (
      <div className="w-full h-full min-h-[190px] flex flex-col">
        <div className="flex-1 min-h-[155px]">
          <ResponsiveContainer width="100%" height="100%">
            <RadialBarChart innerRadius="30%" outerRadius="95%" data={data} startAngle={90} endAngle={-270}>
              <RadialBar background={{ fill: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)' }} dataKey="value" cornerRadius={8} />
              <Tooltip contentStyle={tooltipStyle} formatter={(v) => [`${v}%`, 'Progress']} />
            </RadialBarChart>
          </ResponsiveContainer>
        </div>
        <div className="flex items-center justify-center gap-3 text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
          {data.map((d) => (
            <span key={d.name} className="inline-flex items-center gap-1 tabular-nums">
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: d.fill }} />
              {d.value}%
            </span>
          ))}
        </div>
      </div>
    );
  }

  if (id === 'depth_profile') {
    const counts = new Map<number, number>();
    for (const n of spaceNodes) {
      const d = Math.min(3, Math.max(0, n.depth || 0));
      counts.set(d, (counts.get(d) || 0) + 1);
    }
    const labels = ['L0 Loops', 'L1 Options', 'L2 Variants', 'L3+ Notes'];
    const data = [0, 1, 2, 3].map((d) => ({ tier: labels[d], count: counts.get(d) || 0 }));
    return (
      <div className="w-full h-full min-h-[190px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
            <XAxis dataKey="tier" tick={{ fill: tickFill, fontSize: 10 }} axisLine={false} tickLine={false} />
            <YAxis allowDecimals={false} tick={{ fill: tickFill, fontSize: 10 }} axisLine={false} tickLine={false} />
            <Tooltip contentStyle={tooltipStyle} />
            <Bar dataKey="count" name="Nodes" radius={[6, 6, 0, 0]} maxBarSize={36}>
              {data.map((row, idx) => (
                <Cell key={row.tier} fill={CHART_PALETTE[idx % CHART_PALETTE.length]} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    );
  }

  if (id === 'budget_treemap') {
    const colMap = new Map(collections.map((c) => [c.id, c.title]));
    const spendByCol = new Map<string, number>();
    for (const n of spaceNodes) {
      if (n.decisionStatus === 'rejected') continue;
      const label = n.collectionId ? colMap.get(n.collectionId) || 'Folder' : 'Unsorted';
      const p = parseNumericPrice(n.price) || 0;
      if (p > 0) spendByCol.set(label, (spendByCol.get(label) || 0) + p);
    }
    const data = Array.from(spendByCol.entries()).map(([name, size]) => ({
      name,
      size: Math.round(size),
    }));
    const safeData = data.length > 0 ? data : [{ name: 'No priced items', size: 1 }];
    return (
      <div className="w-full h-full min-h-[190px]">
        <ResponsiveContainer width="100%" height="100%">
          <Treemap
            data={safeData}
            dataKey="size"
            nameKey="name"
            stroke={isDark ? '#0B0B0E' : '#FFFFFF'}
            fill="#FF2469"
          >
            <Tooltip contentStyle={tooltipStyle} formatter={(v) => [formatINR(Number(v) || 0), 'Budget']} />
          </Treemap>
        </ResponsiveContainer>
      </div>
    );
  }

  if (id === 'message_types_donut') {
    const counts = [
      { name: 'Comments', value: globalMessages.filter((m) => m.messageType === 'comment').length, color: '#6366F1' },
      { name: 'Open Requests', value: globalMessages.filter((m) => m.messageType === 'request' && !m.resolved).length, color: '#FF2469' },
      { name: 'Resolved', value: globalMessages.filter((m) => m.messageType === 'request' && m.resolved).length, color: '#10B981' },
      { name: 'Decisions', value: globalMessages.filter((m) => m.messageType === 'decision_event').length, color: '#F59E0B' },
    ].filter((d) => d.value > 0);
    const data = counts.length > 0 ? counts : [{ name: 'Quiet', value: 1, color: '#71717a' }];
    return (
      <div className="w-full h-full min-h-[190px] flex flex-col">
        <div className="flex-1 min-h-[150px]">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={data} dataKey="value" nameKey="name" innerRadius="50%" outerRadius="80%" paddingAngle={3}>
                {data.map((d) => (
                  <Cell key={d.name} fill={d.color} />
                ))}
              </Pie>
              <Tooltip contentStyle={tooltipStyle} />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-1 text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
          {counts.map((c) => (
            <span key={c.name} className="inline-flex items-center gap-1 tabular-nums">
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: c.color }} />
              {c.name}: {c.value}
            </span>
          ))}
        </div>
      </div>
    );
  }

  if (id === 'contributor_bar') {
    const map = new Map<string, { name: string; exploring: number; decided: number }>();
    for (const m of members) {
      map.set(m.uid, { name: m.displayName.split(' ')[0] || m.displayName, exploring: 0, decided: 0 });
    }
    for (const n of spaceNodes) {
      const cur = map.get(n.sharerId) || {
        name: (n.sharerName || 'Member').split(' ')[0],
        exploring: 0,
        decided: 0,
      };
      if (n.decisionStatus === 'selected' || n.decisionStatus === 'finalized') {
        cur.decided += 1;
      } else {
        cur.exploring += 1;
      }
      map.set(n.sharerId, cur);
    }
    const data = Array.from(map.values()).slice(0, 6);
    const safeData = data.length > 0 ? data : [{ name: 'No members', exploring: 0, decided: 0 }];
    return (
      <div className="w-full h-full min-h-[190px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={safeData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
            <XAxis dataKey="name" tick={{ fill: tickFill, fontSize: 10 }} axisLine={false} tickLine={false} />
            <YAxis allowDecimals={false} tick={{ fill: tickFill, fontSize: 10 }} axisLine={false} tickLine={false} />
            <Tooltip contentStyle={tooltipStyle} />
            <Legend wrapperStyle={{ fontSize: '11px' }} />
            <Bar dataKey="decided" name="Selected/Final" stackId="a" fill="#FF2469" radius={[0, 0, 0, 0]} maxBarSize={32} />
            <Bar dataKey="exploring" name="Exploring" stackId="a" fill={isDark ? '#52525b' : '#cbd5e1'} radius={[6, 6, 0, 0]} maxBarSize={32} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    );
  }

  if (id === 'visibility_split') {
    const counts = [
      { name: 'Private', value: spaceNodes.filter((n) => (n.visibility || 'private') === 'private').length, color: '#71717a' },
      { name: 'Shared', value: spaceNodes.filter((n) => n.visibility === 'shared').length, color: '#6366F1' },
      { name: 'Public', value: spaceNodes.filter((n) => n.visibility === 'public').length, color: '#FF2469' },
    ].filter((d) => d.value > 0);
    const data = counts.length > 0 ? counts : [{ name: 'None', value: 1, color: '#d4d4d8' }];
    return (
      <div className="w-full h-full min-h-[190px] flex flex-col">
        <div className="flex-1 min-h-[150px]">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={data} dataKey="value" nameKey="name" outerRadius="78%" paddingAngle={2}>
                {data.map((d) => (
                  <Cell key={d.name} fill={d.color} />
                ))}
              </Pie>
              <Tooltip contentStyle={tooltipStyle} />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <div className="flex items-center justify-center gap-3 text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
          {counts.map((c) => (
            <span key={c.name} className="inline-flex items-center gap-1 tabular-nums">
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: c.color }} />
              {c.name}: {c.value}
            </span>
          ))}
        </div>
      </div>
    );
  }

  if (id === 'price_bands') {
    const bands = [
      { band: '<₹1k', min: 0, max: 999, count: 0 },
      { band: '₹1k–5k', min: 1000, max: 4999, count: 0 },
      { band: '₹5k–15k', min: 5000, max: 14999, count: 0 },
      { band: '₹15k–50k', min: 15000, max: 49999, count: 0 },
      { band: '₹50k+', min: 50000, max: Number.POSITIVE_INFINITY, count: 0 },
    ];
    for (const n of spaceNodes) {
      const p = parseNumericPrice(n.price);
      if (p === null || p <= 0) continue;
      const target = bands.find((b) => p >= b.min && p <= b.max);
      if (target) target.count += 1;
    }
    return (
      <div className="w-full h-full min-h-[190px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={bands} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
            <XAxis dataKey="band" tick={{ fill: tickFill, fontSize: 10 }} axisLine={false} tickLine={false} />
            <YAxis allowDecimals={false} tick={{ fill: tickFill, fontSize: 10 }} axisLine={false} tickLine={false} />
            <Tooltip contentStyle={tooltipStyle} />
            <Bar dataKey="count" name="Options" fill="#6366F1" radius={[6, 6, 0, 0]} maxBarSize={34} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    );
  }

  if (id === 'timeline_activity') {
    const sorted = [...spaceNodes].sort(
      (a, b) => (toSortableTimestampMs(a.createdAt) ?? 0) - (toSortableTimestampMs(b.createdAt) ?? 0)
    );
    const stepSize = Math.max(1, Math.ceil(sorted.length / 8));
    const points: { label: string; cumulative: number; decided: number }[] = [];
    let runningDecided = 0;
    sorted.forEach((n, idx) => {
      if (n.decisionStatus === 'selected' || n.decisionStatus === 'finalized') runningDecided += 1;
      if ((idx + 1) % stepSize === 0 || idx === sorted.length - 1) {
        points.push({
          label: `#${idx + 1}`,
          cumulative: idx + 1,
          decided: runningDecided,
        });
      }
    });
    const safePoints = points.length > 0 ? points : [{ label: '0', cumulative: 0, decided: 0 }];
    return (
      <div className="w-full h-full min-h-[190px]">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={safePoints} margin={{ top: 8, right: 12, left: -14, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
            <XAxis dataKey="label" tick={{ fill: tickFill, fontSize: 10 }} axisLine={false} tickLine={false} />
            <YAxis allowDecimals={false} tick={{ fill: tickFill, fontSize: 10 }} axisLine={false} tickLine={false} />
            <Tooltip contentStyle={tooltipStyle} />
            <Legend wrapperStyle={{ fontSize: '11px' }} />
            <Line type="monotone" dataKey="cumulative" name={`Added (${spaceNodes.length})`} stroke="#6366F1" strokeWidth={2} dot={{ r: 3 }} />
            <Line type="monotone" dataKey="decided" name={`Decided (${decisions.length})`} stroke="#FF2469" strokeWidth={2} dot={{ r: 3 }} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    );
  }

  // id === 'avg_price_folder'
  const colRows = collections.slice(0, 6).map((c) => {
    const priced = spaceNodes
      .filter((n) => n.collectionId === c.id)
      .map((n) => parseNumericPrice(n.price))
      .filter((v): v is number => v !== null && v > 0);
    const avg = priced.length > 0 ? Math.round(priced.reduce((a, b) => a + b, 0) / priced.length) : 0;
    const max = priced.length > 0 ? Math.round(Math.max(...priced)) : 0;
    return {
      folder: c.title.length > 10 ? `${c.title.slice(0, 10)}…` : c.title,
      avg,
      max,
    };
  });
  const safeAvgData = colRows.length > 0 ? colRows : [{ folder: 'None', avg: 0, max: 0 }];
  return (
    <div className="w-full h-full min-h-[190px]">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={safeAvgData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
          <XAxis dataKey="folder" tick={{ fill: tickFill, fontSize: 10 }} axisLine={false} tickLine={false} />
          <YAxis tick={{ fill: tickFill, fontSize: 10 }} tickFormatter={shortINR} axisLine={false} tickLine={false} />
          <Tooltip contentStyle={tooltipStyle} formatter={(v) => formatINR(Number(v) || 0)} />
          <Legend wrapperStyle={{ fontSize: '11px' }} />
          <Bar dataKey="avg" name="Avg ₹" fill="#FF2469" radius={[6, 6, 0, 0]} maxBarSize={28} />
          <Line type="monotone" dataKey="max" name="Peak ₹" stroke="#F59E0B" strokeWidth={2} dot={{ r: 3 }} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
