import {
  Activity,
  BarChart3,
  BookOpen,
  FileText,
  Folder,
  Globe,
  IndianRupee,
  Lock,
  PieChart as PieIcon,
  Radar as RadarIcon,
  ScatterChart as ScatterIcon,
  Table2,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  PolarAngleAxis,
  PolarGrid,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import type {
  BranchMessage,
  CollectionItem,
  DecisionEvent,
  LoopNode,
  SpaceMember,
} from '../../types/wishloop';
import { formatTimestamp } from '../../utils/urlSafety';
import { parseNumericPrice } from '../LiveWorkspaceCharts';
import { DecisionStatusLabel } from '../StatusIndicator';
import type { ProfileTarget } from '../UserProfilePanel';

export type InsightsWidgetId =
  | 'pipeline'
  | 'activity'
  | 'budget_stage'
  | 'taxonomy_mix'
  | 'price_scatter'
  | 'velocity'
  | 'folder_radar'
  | 'folder_table'
  | 'contributor_matrix'
  | 'rationale_feed';

export type WidgetColSpan = 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;
export type WidgetRowSpan = 1 | 2 | 3;

export interface WidgetLayoutItem {
  id: InsightsWidgetId;
  colSpan: WidgetColSpan;
  rowSpan: WidgetRowSpan;
}

export interface WidgetCatalogEntry {
  id: InsightsWidgetId;
  title: string;
  subtitle: string;
  kind: 'Chart' | 'Table' | 'Feed';
  icon: typeof BarChart3;
  defaultColSpan: WidgetColSpan;
  defaultRowSpan: WidgetRowSpan;
}

export const WIDGET_CATALOG: WidgetCatalogEntry[] = [
  {
    id: 'pipeline',
    title: 'Decision Funnel',
    subtitle: 'Stage counts across active branches',
    kind: 'Chart',
    icon: BarChart3,
    defaultColSpan: 6,
    defaultRowSpan: 2,
  },
  {
    id: 'budget_stage',
    title: 'Budget by Stage (₹)',
    subtitle: 'Committed & candidate spend breakdown',
    kind: 'Chart',
    icon: IndianRupee,
    defaultColSpan: 6,
    defaultRowSpan: 2,
  },
  {
    id: 'activity',
    title: 'Discussion Momentum',
    subtitle: 'Branch replies & request volume',
    kind: 'Chart',
    icon: Activity,
    defaultColSpan: 4,
    defaultRowSpan: 2,
  },
  {
    id: 'taxonomy_mix',
    title: 'Node Type Mix',
    subtitle: 'Loops vs Options vs Notes ratio',
    kind: 'Chart',
    icon: PieIcon,
    defaultColSpan: 4,
    defaultRowSpan: 2,
  },
  {
    id: 'price_scatter',
    title: 'Price vs Engagement',
    subtitle: 'Item cost (₹) vs discussion depth',
    kind: 'Chart',
    icon: ScatterIcon,
    defaultColSpan: 4,
    defaultRowSpan: 2,
  },
  {
    id: 'velocity',
    title: 'Choice Velocity',
    subtitle: 'Added loops & finalized decisions',
    kind: 'Chart',
    icon: TrendingUp,
    defaultColSpan: 6,
    defaultRowSpan: 2,
  },
  {
    id: 'folder_radar',
    title: 'Folder Health Radar',
    subtitle: 'Coverage, consensus & spend balance',
    kind: 'Chart',
    icon: RadarIcon,
    defaultColSpan: 6,
    defaultRowSpan: 2,
  },
  {
    id: 'folder_table',
    title: 'Folder Breakdown',
    subtitle: 'Visibility, items & ₹ spend table',
    kind: 'Table',
    icon: Table2,
    defaultColSpan: 7,
    defaultRowSpan: 2,
  },
  {
    id: 'contributor_matrix',
    title: 'Contributor Matrix',
    subtitle: 'Shared picks & selection velocity',
    kind: 'Table',
    icon: Users,
    defaultColSpan: 5,
    defaultRowSpan: 2,
  },
  {
    id: 'rationale_feed',
    title: 'Decision Rationale Log',
    subtitle: 'Latest locked reasons & audit notes',
    kind: 'Feed',
    icon: BookOpen,
    defaultColSpan: 12,
    defaultRowSpan: 2,
  },
];

export const DEFAULT_INSIGHTS_LAYOUT: WidgetLayoutItem[] = [
  { id: 'pipeline', colSpan: 6, rowSpan: 2 },
  { id: 'budget_stage', colSpan: 6, rowSpan: 2 },
  { id: 'activity', colSpan: 4, rowSpan: 2 },
  { id: 'taxonomy_mix', colSpan: 4, rowSpan: 2 },
  { id: 'price_scatter', colSpan: 4, rowSpan: 2 },
  { id: 'folder_table', colSpan: 7, rowSpan: 2 },
  { id: 'contributor_matrix', colSpan: 5, rowSpan: 2 },
  { id: 'rationale_feed', colSpan: 12, rowSpan: 2 },
];

export interface InsightsWidgetRenderContext {
  spaceNodes: LoopNode[];
  collections: CollectionItem[];
  members: SpaceMember[];
  decisions: DecisionEvent[];
  globalMessages: BranchMessage[];
  theme: 'light' | 'dark';
  onJumpToNode: (spaceId: string, nodeId: string) => void;
  onOpenProfile?: (target: ProfileTarget) => void;
}

const formatINR = (val: number) => `₹${Math.round(val).toLocaleString('en-IN')}`;

export function InsightsWidgetBody({
  id,
  ctx,
}: {
  id: InsightsWidgetId;
  ctx: InsightsWidgetRenderContext;
}) {
  const { spaceNodes, collections, members, decisions, globalMessages, theme, onJumpToNode, onOpenProfile } =
    ctx;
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

  if (id === 'pipeline') {
    const stages = [
      { stage: 'Exploring', count: spaceNodes.filter((n) => n.decisionStatus === 'exploring').length },
      { stage: 'Shortlist', count: spaceNodes.filter((n) => n.decisionStatus === 'shortlisted').length },
      { stage: 'Selected', count: spaceNodes.filter((n) => n.decisionStatus === 'selected').length },
      { stage: 'Finalized', count: spaceNodes.filter((n) => n.decisionStatus === 'finalized').length },
      { stage: 'Rejected', count: spaceNodes.filter((n) => n.decisionStatus === 'rejected').length },
    ];
    return (
      <div className="w-full h-full min-h-[190px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={stages} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
            <XAxis dataKey="stage" tick={{ fill: tickFill, fontSize: 11 }} axisLine={false} tickLine={false} />
            <YAxis allowDecimals={false} tick={{ fill: tickFill, fontSize: 11 }} axisLine={false} tickLine={false} />
            <Tooltip contentStyle={tooltipStyle} />
            <Bar dataKey="count" radius={[6, 6, 0, 0]} maxBarSize={36}>
              {stages.map((entry, idx) => (
                <Cell
                  key={entry.stage}
                  fill={
                    entry.stage === 'Finalized'
                      ? '#FF2469'
                      : entry.stage === 'Selected'
                      ? '#10b981'
                      : idx === 1
                      ? '#6366f1'
                      : isDark
                      ? '#3f3f46'
                      : '#d4d4d8'
                  }
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    );
  }

  if (id === 'budget_stage') {
    const sumStage = (st: LoopNode['decisionStatus']) =>
      Math.round(
        spaceNodes
          .filter((n) => n.decisionStatus === st)
          .reduce((acc, n) => acc + (parseNumericPrice(n.price) || 0), 0)
      );
    const data = [
      { stage: 'Exploring', spend: sumStage('exploring') },
      { stage: 'Shortlist', spend: sumStage('shortlisted') },
      { stage: 'Selected', spend: sumStage('selected') },
      { stage: 'Finalized', spend: sumStage('finalized') },
    ];
    return (
      <div className="w-full h-full min-h-[190px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
            <XAxis dataKey="stage" tick={{ fill: tickFill, fontSize: 11 }} axisLine={false} tickLine={false} />
            <YAxis
              tick={{ fill: tickFill, fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              tickFormatter={(v) => (v >= 1000 ? `₹${Math.round(v / 1000)}k` : `₹${v}`)}
            />
            <Tooltip contentStyle={tooltipStyle} formatter={(val: any) => [formatINR(Number(val) || 0), 'Spend']} />
            <Bar dataKey="spend" radius={[6, 6, 0, 0]} maxBarSize={36} fill="#FF2469" />
          </BarChart>
        </ResponsiveContainer>
      </div>
    );
  }

  if (id === 'activity') {
    const topNodes = [...spaceNodes]
      .sort((a, b) => (b.messageCount || 0) - (a.messageCount || 0))
      .slice(0, 6)
      .map((n) => ({
        name: n.title.length > 12 ? `${n.title.slice(0, 12)}…` : n.title,
        messages: n.messageCount || 0,
      }));
    const data = topNodes.length > 0 ? topNodes : [{ name: 'No items', messages: 0 }];
    return (
      <div className="w-full h-full min-h-[190px]">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
            <XAxis dataKey="name" tick={{ fill: tickFill, fontSize: 10 }} axisLine={false} tickLine={false} />
            <YAxis allowDecimals={false} tick={{ fill: tickFill, fontSize: 11 }} axisLine={false} tickLine={false} />
            <Tooltip contentStyle={tooltipStyle} />
            <Area
              type="monotone"
              dataKey="messages"
              stroke="#FF2469"
              strokeWidth={2}
              fill={isDark ? 'rgba(255,36,105,0.22)' : 'rgba(255,36,105,0.14)'}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    );
  }

  if (id === 'taxonomy_mix') {
    const counts = [
      { name: 'Loops', value: spaceNodes.filter((n) => n.nodeType === 'loop').length, color: '#FF2469' },
      { name: 'Alternatives', value: spaceNodes.filter((n) => n.nodeType === 'alternative').length, color: '#18181b' },
      { name: 'Variants', value: spaceNodes.filter((n) => n.nodeType === 'variant').length, color: '#6366f1' },
      { name: 'Subtopics', value: spaceNodes.filter((n) => n.nodeType === 'subtopic').length, color: '#10b981' },
    ].filter((d) => d.value > 0);
    const data = counts.length > 0 ? counts : [{ name: 'Empty', value: 1, color: '#d4d4d8' }];
    return (
      <div className="w-full h-full min-h-[190px] flex flex-col">
        <div className="flex-1 min-h-[150px]">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={data}
                dataKey="value"
                nameKey="name"
                innerRadius="52%"
                outerRadius="80%"
                paddingAngle={3}
              >
                {data.map((d) => (
                  <Cell
                    key={d.name}
                    fill={d.color === '#18181b' && isDark ? '#e4e4e7' : d.color}
                  />
                ))}
              </Pie>
              <Tooltip contentStyle={tooltipStyle} />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
          {counts.map((c) => (
            <span key={c.name} className="inline-flex items-center gap-1.5 font-mono tabular-nums">
              <span
                className="w-2 h-2 rounded-full"
                style={{ backgroundColor: c.color === '#18181b' && isDark ? '#e4e4e7' : c.color }}
              />
              {c.name}: {c.value}
            </span>
          ))}
        </div>
      </div>
    );
  }

  if (id === 'price_scatter') {
    const points = spaceNodes
      .map((n) => {
        const price = parseNumericPrice(n.price);
        if (!price || price <= 0) return null;
        return {
          title: n.title,
          price: Math.round(price),
          messages: n.messageCount || 0,
          depth: (n.depth || 0) + 1,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
    const data = points.length > 0 ? points : [{ title: 'No priced items', price: 0, messages: 0, depth: 1 }];
    return (
      <div className="w-full h-full min-h-[190px]">
        <ResponsiveContainer width="100%" height="100%">
          <ScatterChart margin={{ top: 8, right: 10, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
            <XAxis
              type="number"
              dataKey="price"
              name="Price"
              tick={{ fill: tickFill, fontSize: 10 }}
              tickFormatter={(v) => (v >= 1000 ? `₹${Math.round(v / 1000)}k` : `₹${v}`)}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              type="number"
              dataKey="messages"
              name="Messages"
              allowDecimals={false}
              tick={{ fill: tickFill, fontSize: 10 }}
              axisLine={false}
              tickLine={false}
            />
            <ZAxis type="number" dataKey="depth" range={[45, 160]} />
            <Tooltip
              contentStyle={tooltipStyle}
              formatter={(value: any, name: any) =>
                name === 'Price' ? [formatINR(Number(value) || 0), 'Price'] : [value, name]
              }
            />
            <Scatter data={data} fill="#FF2469" />
          </ScatterChart>
        </ResponsiveContainer>
      </div>
    );
  }

  if (id === 'velocity') {
    const colBuckets = (collections.length > 0 ? collections.slice(0, 5) : [{ id: 'all', title: 'All' }]).map(
      (col) => {
        const subset = col.id === 'all' ? spaceNodes : spaceNodes.filter((n) => n.collectionId === col.id);
        const decided = subset.filter(
          (n) => n.decisionStatus === 'selected' || n.decisionStatus === 'finalized'
        ).length;
        return {
          name: col.title.length > 10 ? `${col.title.slice(0, 10)}…` : col.title,
          added: subset.length,
          decided,
          msgs: subset.reduce((a, n) => a + (n.messageCount || 0), 0),
        };
      }
    );
    return (
      <div className="w-full h-full min-h-[190px]">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={colBuckets} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
            <XAxis dataKey="name" tick={{ fill: tickFill, fontSize: 11 }} axisLine={false} tickLine={false} />
            <YAxis allowDecimals={false} tick={{ fill: tickFill, fontSize: 11 }} axisLine={false} tickLine={false} />
            <Tooltip contentStyle={tooltipStyle} />
            <Bar dataKey="added" name="Items" fill={isDark ? '#3f3f46' : '#d4d4d8'} radius={[4, 4, 0, 0]} maxBarSize={28} />
            <Bar dataKey="decided" name="Decided" fill="#FF2469" radius={[4, 4, 0, 0]} maxBarSize={28} />
            <Line type="monotone" dataKey="msgs" name="Replies" stroke="#10b981" strokeWidth={2} dot={{ r: 3 }} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    );
  }

  if (id === 'folder_radar') {
    const radarData = collections.slice(0, 6).map((c) => {
      const list = spaceNodes.filter((n) => n.collectionId === c.id);
      const decided = list.filter(
        (n) => n.decisionStatus === 'selected' || n.decisionStatus === 'finalized'
      ).length;
      const pct = list.length > 0 ? Math.round((decided / list.length) * 100) : 0;
      const engagement = Math.min(
        100,
        list.reduce((a, n) => a + (n.messageCount || 0) * 12, 0)
      );
      return {
        folder: c.title.length > 11 ? `${c.title.slice(0, 11)}…` : c.title,
        Consensus: pct,
        Engagement: engagement,
      };
    });
    const data =
      radarData.length >= 3
        ? radarData
        : [
            { folder: 'Items', Consensus: spaceNodes.length * 10, Engagement: 45 },
            { folder: 'Replies', Consensus: globalMessages.length * 5, Engagement: 70 },
            { folder: 'Folders', Consensus: collections.length * 20, Engagement: 55 },
          ];
    return (
      <div className="w-full h-full min-h-[190px]">
        <ResponsiveContainer width="100%" height="100%">
          <RadarChart data={data}>
            <PolarGrid stroke={gridStroke} />
            <PolarAngleAxis dataKey="folder" tick={{ fill: tickFill, fontSize: 10 }} />
            <Tooltip contentStyle={tooltipStyle} />
            <Radar name="Consensus %" dataKey="Consensus" stroke="#FF2469" fill="#FF2469" fillOpacity={0.25} />
            <Radar name="Activity" dataKey="Engagement" stroke="#10b981" fill="#10b981" fillOpacity={0.14} />
          </RadarChart>
        </ResponsiveContainer>
      </div>
    );
  }

  if (id === 'folder_table') {
    const rows = collections.map((col) => {
      const list = spaceNodes.filter((n) => n.collectionId === col.id);
      const decided = list.filter(
        (n) => n.decisionStatus === 'selected' || n.decisionStatus === 'finalized'
      ).length;
      const spend = list
        .filter((n) => n.decisionStatus !== 'rejected')
        .reduce((acc, n) => acc + (parseNumericPrice(n.price) || 0), 0);
      return {
        id: col.id,
        title: col.title,
        kind: col.kind || 'folder',
        visibility: col.visibility || 'shared',
        total: list.length,
        decided,
        pct: list.length > 0 ? Math.round((decided / list.length) * 100) : 0,
        spend: Math.round(spend),
      };
    });

    if (rows.length === 0) {
      return <div className="py-8 text-center text-xs text-zinc-400">No folders indexed yet.</div>;
    }

    return (
      <div className="overflow-x-auto h-full">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-zinc-200 dark:border-white/10 text-[10px] uppercase tracking-wider text-zinc-400">
              <th className="py-2 pr-3 font-medium">Folder / Page</th>
              <th className="py-2 px-2 font-medium text-right">Items</th>
              <th className="py-2 px-2 font-medium text-right">Budget</th>
              <th className="py-2 pl-2 font-medium text-right">Finalized</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-white/8">
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="py-2.5 pr-3">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {r.kind === 'page' ? (
                      <FileText className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                    ) : (
                      <Folder className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                    )}
                    <span className="font-medium text-zinc-900 dark:text-white truncate">
                      {r.title}
                    </span>
                    {r.visibility === 'public' ? (
                      <Globe className="w-3 h-3 text-[#FF2469] shrink-0" />
                    ) : r.visibility === 'private' ? (
                      <Lock className="w-3 h-3 text-zinc-400 shrink-0" />
                    ) : (
                      <Users className="w-3 h-3 text-zinc-400 shrink-0" />
                    )}
                  </div>
                </td>
                <td className="py-2.5 px-2 text-right font-mono tabular-nums text-zinc-600 dark:text-zinc-300">
                  {r.decided}/{r.total}
                </td>
                <td className="py-2.5 px-2 text-right font-mono tabular-nums text-zinc-900 dark:text-white">
                  {formatINR(r.spend)}
                </td>
                <td className="py-2.5 pl-2 text-right">
                  <div className="inline-flex items-center gap-1.5">
                    <span className="w-12 h-1.5 rounded-full bg-zinc-100 dark:bg-white/10 overflow-hidden">
                      <span
                        className="block h-full bg-[#FF2469] rounded-full"
                        style={{ width: `${r.pct}%` }}
                      />
                    </span>
                    <span className="font-mono text-[11px] text-zinc-500 tabular-nums w-8 text-right">
                      {r.pct}%
                    </span>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (id === 'contributor_matrix') {
    const map = new Map<
      string,
      { uid: string; name: string; shared: number; picked: number; spend: number; photoUrl?: string }
    >();
    for (const m of members) {
      map.set(m.uid, {
        uid: m.uid,
        name: m.displayName,
        shared: 0,
        picked: 0,
        spend: 0,
        photoUrl: m.photoUrl,
      });
    }
    for (const n of spaceNodes) {
      const cur = map.get(n.sharerId) || {
        uid: n.sharerId,
        name: n.sharerName || 'Member',
        shared: 0,
        picked: 0,
        spend: 0,
      };
      cur.shared += 1;
      if (n.decisionStatus === 'selected' || n.decisionStatus === 'finalized') cur.picked += 1;
      cur.spend += parseNumericPrice(n.price) || 0;
      map.set(n.sharerId, cur);
    }
    const list = Array.from(map.values()).sort((a, b) => b.shared - a.shared);

    return (
      <div className="overflow-x-auto h-full">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-zinc-200 dark:border-white/10 text-[10px] uppercase tracking-wider text-zinc-400">
              <th className="py-2 pr-2 font-medium">Member</th>
              <th className="py-2 px-2 font-medium text-right">Shared</th>
              <th className="py-2 px-2 font-medium text-right">Picked</th>
              <th className="py-2 pl-2 font-medium text-right">Value</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-white/8">
            {list.map((c) => (
              <tr key={c.uid}>
                <td className="py-2 pr-2">
                  <button
                    type="button"
                    onClick={() =>
                      onOpenProfile?.({
                        uid: c.uid,
                        displayName: c.name,
                        photoUrl: c.photoUrl,
                      })
                    }
                    className="inline-flex items-center gap-2 font-medium text-zinc-900 dark:text-white hover:text-[#E11D58] dark:hover:text-[#FF4081] cursor-pointer text-left"
                  >
                    <span className="w-5 h-5 rounded-full bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-[10px] font-semibold flex items-center justify-center shrink-0">
                      {c.name.slice(0, 1).toUpperCase()}
                    </span>
                    <span className="truncate max-w-[120px]">{c.name}</span>
                  </button>
                </td>
                <td className="py-2 px-2 text-right font-mono tabular-nums text-zinc-600 dark:text-zinc-300">
                  {c.shared}
                </td>
                <td className="py-2 px-2 text-right font-mono tabular-nums text-[#E11D58] dark:text-[#FF4081]">
                  {c.picked}
                </td>
                <td className="py-2 pl-2 text-right font-mono tabular-nums text-zinc-700 dark:text-zinc-300">
                  {formatINR(c.spend)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  // id === 'rationale_feed'
  const spaceNodeMap = new Map(spaceNodes.map((n) => [n.id, n]));
  const entries =
    decisions.length > 0
      ? decisions
          .filter(
            (d) =>
              Boolean(d.reason?.trim()) ||
              d.toStatus === 'selected' ||
              d.toStatus === 'finalized' ||
              d.toStatus === 'rejected'
          )
          .slice(0, 6)
          .map((d) => ({
            id: d.id,
            spaceId: d.spaceId,
            nodeId: d.nodeId,
            title: spaceNodeMap.get(d.nodeId)?.title || 'Item',
            actorName: d.actorName,
            toStatus: d.toStatus,
            reason: d.reason,
            timestamp: d.createdAt,
          }))
      : spaceNodes
          .filter(
            (n) =>
              Boolean(n.decisionReason?.trim()) ||
              n.decisionStatus === 'finalized' ||
              n.decisionStatus === 'selected'
          )
          .slice(0, 6)
          .map((n) => ({
            id: n.id,
            spaceId: n.spaceId,
            nodeId: n.id,
            title: n.title,
            actorName: n.decidedByName || n.sharerName,
            toStatus: n.decisionStatus,
            reason: n.decisionReason || `Marked ${n.decisionStatus}`,
            timestamp: n.updatedAt,
          }));

  if (entries.length === 0) {
    return <div className="py-8 text-center text-xs text-zinc-400">No logged rationales yet.</div>;
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
      {entries.map((e) => (
        <button
          key={e.id}
          type="button"
          onClick={() => onJumpToNode(e.spaceId, e.nodeId)}
          className="text-left p-3 rounded-lg border border-zinc-200/80 dark:border-white/10 hover:border-[#FF2469]/50 transition-colors space-y-1.5 cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-zinc-900 dark:text-white truncate">
              {e.title}
            </span>
            <DecisionStatusLabel status={e.toStatus} iconOnly />
          </div>
          {e.reason && (
            <p className="text-xs text-zinc-600 dark:text-zinc-400 line-clamp-2">
              &ldquo;{e.reason}&rdquo;
            </p>
          )}
          <div className="flex items-center justify-between text-[11px] font-mono text-zinc-400">
            <span className="truncate">{e.actorName}</span>
            <span>{formatTimestamp(e.timestamp)}</span>
          </div>
        </button>
      ))}
    </div>
  );
}
