import {
  Activity,
  BarChart2,
  BarChart3,
  BookOpen,
  Compass,
  Eye,
  GitBranch,
  IndianRupee,
  Layers,
  LayoutGrid,
  LineChart as LineIcon,
  MessageSquare,
  PieChart as PieIcon,
  Radar as RadarIcon,
  ScatterChart as ScatterIcon,
  Store,
  Table2,
  TrendingUp,
  Users,
} from 'lucide-react';
import type {
  BranchMessage,
  CollectionItem,
  DecisionEvent,
  LoopNode,
  SpaceMember,
} from '../../types/wishloop';
import type { ProfileTarget } from '../UserProfilePanel';

export type BuiltinInsightsWidgetId =
  | 'pipeline'
  | 'activity'
  | 'budget_stage'
  | 'taxonomy_mix'
  | 'price_scatter'
  | 'velocity'
  | 'folder_radar'
  | 'folder_table'
  | 'contributor_matrix'
  | 'rationale_feed'
  // 10 Extended Chart Variations
  | 'source_bar'
  | 'decision_radial'
  | 'depth_profile'
  | 'budget_treemap'
  | 'message_types_donut'
  | 'contributor_bar'
  | 'visibility_split'
  | 'price_bands'
  | 'timeline_activity'
  | 'avg_price_folder';

export type InsightsWidgetId = BuiltinInsightsWidgetId | `custom:${string}`;

export type CustomChartType =
  | 'bar'
  | 'horizontal-bar'
  | 'line'
  | 'area'
  | 'pie'
  | 'scatter'
  | 'radar'
  | 'radial'
  | 'treemap'
  | 'composed';

export type CustomChartDimension =
  | 'decisionStatus'
  | 'nodeType'
  | 'collectionId'
  | 'source'
  | 'sharerName'
  | 'visibility'
  | 'depth';

export type CustomChartMetric =
  | 'count'
  | 'totalSpend'
  | 'avgPrice'
  | 'messageCount'
  | 'pendingCount';

export interface CustomInsightChartConfig {
  id: string;
  title: string;
  subtitle?: string;
  chartType: CustomChartType;
  dimension: CustomChartDimension;
  metric: CustomChartMetric;
  accentColor: string;
  collectionFilter?: string;
  defaultColSpan: WidgetColSpan;
  createdAt: number;
}

export type WidgetColSpan = 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;
export type WidgetRowSpan = 1 | 2 | 3;

export interface WidgetLayoutItem {
  id: InsightsWidgetId;
  colSpan: WidgetColSpan;
  rowSpan: WidgetRowSpan;
}

export interface WidgetCatalogEntry {
  id: BuiltinInsightsWidgetId;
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
    id: 'source_bar',
    title: 'Merchant & Source Share',
    subtitle: 'Items & spend ranked by store source',
    kind: 'Chart',
    icon: Store,
    defaultColSpan: 6,
    defaultRowSpan: 2,
  },
  {
    id: 'decision_radial',
    title: 'Decision Progress Rings',
    subtitle: 'Finalized rate, selection & replies %',
    kind: 'Chart',
    icon: Compass,
    defaultColSpan: 4,
    defaultRowSpan: 2,
  },
  {
    id: 'depth_profile',
    title: 'Hierarchy Depth Profile',
    subtitle: 'Distribution from Loops to Variants',
    kind: 'Chart',
    icon: GitBranch,
    defaultColSpan: 4,
    defaultRowSpan: 2,
  },
  {
    id: 'budget_treemap',
    title: 'Folder Budget Treemap',
    subtitle: 'Proportional ₹ spend across folders',
    kind: 'Chart',
    icon: LayoutGrid,
    defaultColSpan: 6,
    defaultRowSpan: 2,
  },
  {
    id: 'message_types_donut',
    title: 'Thread Message Mix',
    subtitle: 'Comments, requests & media entries',
    kind: 'Chart',
    icon: MessageSquare,
    defaultColSpan: 4,
    defaultRowSpan: 2,
  },
  {
    id: 'contributor_bar',
    title: 'Contributor Pick Output',
    subtitle: 'Selected vs exploring items per member',
    kind: 'Chart',
    icon: BarChart2,
    defaultColSpan: 6,
    defaultRowSpan: 2,
  },
  {
    id: 'visibility_split',
    title: 'Privacy & Access Split',
    subtitle: 'Private vs Shared vs Public footprint',
    kind: 'Chart',
    icon: Eye,
    defaultColSpan: 4,
    defaultRowSpan: 2,
  },
  {
    id: 'price_bands',
    title: 'Price Bracket Tiers',
    subtitle: 'Option count grouped by ₹ budget band',
    kind: 'Chart',
    icon: Layers,
    defaultColSpan: 6,
    defaultRowSpan: 2,
  },
  {
    id: 'timeline_activity',
    title: 'Activity Trend Line',
    subtitle: 'Cumulative items & logged decisions',
    kind: 'Chart',
    icon: LineIcon,
    defaultColSpan: 6,
    defaultRowSpan: 2,
  },
  {
    id: 'avg_price_folder',
    title: 'Avg Price by Folder',
    subtitle: 'Average vs peak ₹ price per folder',
    kind: 'Chart',
    icon: IndianRupee,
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
  customCharts?: CustomInsightChartConfig[];
  onJumpToNode: (spaceId: string, nodeId: string) => void;
  onOpenProfile?: (target: ProfileTarget) => void;
}
