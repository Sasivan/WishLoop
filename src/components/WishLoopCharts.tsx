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

interface ChartThemeProps {
  theme: 'light' | 'dark';
}

// Exact USD prices and statuses from src/data/demoSeed.ts (Studio Seating Loop)
const PRICE_COMPARE_DATA = [
  { name: 'ErgoChair Pro', price: 499, status: 'Rejected', fill: '#71717A' },
  { name: 'Leap V2', price: 1299, status: 'Exploring', fill: '#F59E0B' },
  { name: 'Aeron Base', price: 1445, status: 'Shortlisted', fill: '#FF2469' },
  { name: 'Size B Variant', price: 1520, status: 'Selected', fill: '#10B981' },
];

// Exact decision status distribution across src/data/demoSeed.ts (19 total demo nodes)
const DECISION_FUNNEL_DATA = [
  { stage: 'Exploring', count: 6, fill: '#A1A1AA' },
  { stage: 'Shortlisted', count: 6, fill: '#FF2469' },
  { stage: 'Selected', count: 2, fill: '#10B981' },
  { stage: 'Finalized', count: 3, fill: '#FF4081' },
  { stage: 'Postponed', count: 1, fill: '#F59E0B' },
  { stage: 'Rejected', count: 1, fill: '#52525B' },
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

export function PriceCompareChart({ theme }: ChartThemeProps) {
  const c = getChartColors(theme);
  return (
    <div className="w-full h-44">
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
            tickFormatter={(v: number) => `$${v.toLocaleString('en-US')}`}
          />
          <Tooltip
            formatter={(value) => [`$${Number(value ?? 0).toLocaleString('en-US')} USD`, 'Price']}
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
    <div className="w-full h-44">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={DECISION_FUNNEL_DATA}
          layout="vertical"
          margin={{ top: 4, right: 16, left: 10, bottom: 0 }}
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
            width={74}
            tick={{ fill: c.axis, fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            formatter={(value) => [`${Number(value ?? 0)} items`, 'Count']}
            contentStyle={{
              backgroundColor: c.tooltipBg,
              borderColor: c.tooltipBorder,
              borderRadius: '10px',
              color: c.tooltipText,
              fontSize: '12px',
            }}
          />
          <Bar dataKey="count" radius={[0, 6, 6, 0]} barSize={15}>
            {DECISION_FUNNEL_DATA.map((entry, idx) => (
              <Cell key={idx} fill={entry.fill} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
