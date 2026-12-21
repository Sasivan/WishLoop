import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

interface ChartThemeProps {
  theme: 'light' | 'dark';
}

const BRANCH_ACTIVITY_DATA = [
  { day: 'Mon', loops: 2, branches: 5, comments: 11 },
  { day: 'Tue', loops: 3, branches: 8, comments: 18 },
  { day: 'Wed', loops: 4, branches: 11, comments: 27 },
  { day: 'Thu', loops: 4, branches: 14, comments: 36 },
  { day: 'Fri', loops: 5, branches: 16, comments: 44 },
  { day: 'Sat', loops: 6, branches: 18, comments: 52 },
];

const PRICE_COMPARE_DATA = [
  { name: 'Leap V2', price: 107900, status: 'Input requested', fill: '#F59E0B' },
  { name: 'Aeron Base', price: 119900, status: 'Shortlisted', fill: '#FF2469' },
  { name: 'Aeron Size B', price: 125900, status: 'Selected', fill: '#10B981' },
  { name: 'ErgoChair Pro', price: 41500, status: 'Rejected', fill: '#71717A' },
];

const DECISION_FUNNEL_DATA = [
  { stage: 'Exploring', count: 6, fill: '#A1A1AA' },
  { stage: 'Shortlisted', count: 4, fill: '#FF2469' },
  { stage: 'Selected', count: 2, fill: '#10B981' },
  { stage: 'Finalized', count: 3, fill: '#FF4081' },
  { stage: 'Postponed', count: 2, fill: '#F59E0B' },
  { stage: 'Rejected', count: 2, fill: '#52525B' },
];

const SPEC_BENCHMARK_DATA = [
  { metric: 'Warranty (yrs)', aeron: 12, leap: 12 },
  { metric: 'Cooling Flow', aeron: 9, leap: 6 },
  { metric: 'Lumbar Flex', aeron: 8, leap: 9 },
  { metric: 'Desk Fit', aeron: 9, leap: 8 },
];

function getChartColors(theme: 'light' | 'dark') {
  return {
    grid: theme === 'dark' ? 'rgba(255,255,255,0.08)' : 'rgba(24,24,27,0.08)',
    axis: theme === 'dark' ? '#A1A1AA' : '#52525B',
    tooltipBg: theme === 'dark' ? '#0D0D10' : '#FFFFFF',
    tooltipBorder: theme === 'dark' ? 'rgba(255,255,255,0.14)' : '#E4E4E7',
    tooltipText: theme === 'dark' ? '#FAFAFA' : '#18181B',
  };
}

export function BranchActivityChart({ theme }: ChartThemeProps) {
  const c = getChartColors(theme);
  return (
    <div className="w-full h-44">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={BRANCH_ACTIVITY_DATA} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
          <defs>
            <linearGradient id="wlPinkArea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#FF2469" stopOpacity={0.42} />
              <stop offset="95%" stopColor="#FF2469" stopOpacity={0.0} />
            </linearGradient>
            <linearGradient id="wlMutedArea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#FF4081" stopOpacity={0.22} />
              <stop offset="95%" stopColor="#FF4081" stopOpacity={0.0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke={c.grid} vertical={false} />
          <XAxis
            dataKey="day"
            tick={{ fill: c.axis, fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis tick={{ fill: c.axis, fontSize: 11 }} axisLine={false} tickLine={false} />
          <Tooltip
            contentStyle={{
              backgroundColor: c.tooltipBg,
              borderColor: c.tooltipBorder,
              borderRadius: '10px',
              color: c.tooltipText,
              fontSize: '12px',
            }}
          />
          <Area
            type="monotone"
            dataKey="comments"
            name="Isolated replies"
            stroke="#FF2469"
            strokeWidth={2}
            fill="url(#wlPinkArea)"
          />
          <Area
            type="monotone"
            dataKey="branches"
            name="Branch options"
            stroke="#FF4081"
            strokeWidth={1.75}
            fill="url(#wlMutedArea)"
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function PriceCompareChart({ theme }: ChartThemeProps) {
  const c = getChartColors(theme);
  return (
    <div className="w-full h-48">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={PRICE_COMPARE_DATA} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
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
            formatter={(value) => [`₹${Number(value ?? 0).toLocaleString('en-IN')} INR`, 'Price']}
            contentStyle={{
              backgroundColor: c.tooltipBg,
              borderColor: c.tooltipBorder,
              borderRadius: '10px',
              color: c.tooltipText,
              fontSize: '12px',
            }}
          />
          <Bar dataKey="price" radius={[6, 6, 0, 0]}>
            {PRICE_COMPARE_DATA.map((entry, idx) => (
              <Cell key={idx} fill={entry.fill} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function DecisionMixChart({ theme }: ChartThemeProps) {
  const c = getChartColors(theme);
  return (
    <div className="w-full h-48">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={DECISION_FUNNEL_DATA}
          layout="vertical"
          margin={{ top: 4, right: 16, left: 10, bottom: 0 }}
        >
          <CartesianGrid strokeDasharray="3 3" stroke={c.grid} horizontal={false} />
          <XAxis type="number" tick={{ fill: c.axis, fontSize: 11 }} axisLine={false} tickLine={false} />
          <YAxis
            type="category"
            dataKey="stage"
            width={74}
            tick={{ fill: c.axis, fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            formatter={(value) => [`${Number(value ?? 0)} branches`, 'Count']}
            contentStyle={{
              backgroundColor: c.tooltipBg,
              borderColor: c.tooltipBorder,
              borderRadius: '10px',
              color: c.tooltipText,
              fontSize: '12px',
            }}
          />
          <Bar dataKey="count" radius={[0, 6, 6, 0]} barSize={16}>
            {DECISION_FUNNEL_DATA.map((entry, idx) => (
              <Cell key={idx} fill={entry.fill} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function SpecBenchmarkChart({ theme }: ChartThemeProps) {
  const c = getChartColors(theme);
  return (
    <div className="w-full h-56">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={SPEC_BENCHMARK_DATA} margin={{ top: 10, right: 10, left: -18, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={c.grid} vertical={false} />
          <XAxis
            dataKey="metric"
            tick={{ fill: c.axis, fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis tick={{ fill: c.axis, fontSize: 11 }} axisLine={false} tickLine={false} />
          <Tooltip
            contentStyle={{
              backgroundColor: c.tooltipBg,
              borderColor: c.tooltipBorder,
              borderRadius: '10px',
              color: c.tooltipText,
              fontSize: '12px',
            }}
          />
          <Bar dataKey="aeron" name="Herman Miller Aeron" fill="#FF2469" radius={[6, 6, 0, 0]} />
          <Bar
            dataKey="leap"
            name="Steelcase Leap V2"
            fill={theme === 'dark' ? '#52525B' : '#A1A1AA'}
            radius={[6, 6, 0, 0]}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
