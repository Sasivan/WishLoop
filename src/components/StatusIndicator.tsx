import {
  BookmarkCheck,
  CheckCircle2,
  Clock,
  Compass,
  GitBranch,
  Layers,
  Lock,
  MessageSquare,
  Repeat,
  XCircle,
} from 'lucide-react';
import {
  DECISION_LABELS,
  NODE_TYPE_LABELS,
  type DecisionStatus,
  type NodeType,
} from '../types/wishloop';

const DECISION_CONFIG: Record<
  DecisionStatus,
  { icon: typeof Compass; cls: string; dotCls: string }
> = {
  exploring: {
    icon: Compass,
    cls: 'text-sky-600 dark:text-sky-400',
    dotCls: 'bg-sky-500',
  },
  shortlisted: {
    icon: BookmarkCheck,
    cls: 'text-amber-600 dark:text-amber-400',
    dotCls: 'bg-amber-500',
  },
  selected: {
    icon: CheckCircle2,
    cls: 'text-emerald-600 dark:text-emerald-400',
    dotCls: 'bg-emerald-500',
  },
  rejected: {
    icon: XCircle,
    cls: 'text-rose-600 dark:text-rose-400',
    dotCls: 'bg-rose-500',
  },
  postponed: {
    icon: Clock,
    cls: 'text-zinc-500 dark:text-zinc-400',
    dotCls: 'bg-zinc-400',
  },
  finalized: {
    icon: Lock,
    cls: 'text-[#E11D58] dark:text-[#FF4081] font-semibold',
    dotCls: 'bg-[#FF2469]',
  },
};

const NODE_TYPE_CONFIG: Record<NodeType, { icon: typeof Repeat; cls: string }> = {
  loop: {
    icon: Repeat,
    cls: 'text-[#E11D58] dark:text-[#FF4081]',
  },
  alternative: {
    icon: GitBranch,
    cls: 'text-sky-600 dark:text-sky-400',
  },
  variant: {
    icon: Layers,
    cls: 'text-violet-600 dark:text-violet-400',
  },
  subtopic: {
    icon: MessageSquare,
    cls: 'text-teal-600 dark:text-teal-400',
  },
};

export function DecisionStatusLabel({
  status,
  iconOnly = false,
}: {
  status: DecisionStatus;
  iconOnly?: boolean;
}) {
  const { icon: Icon, cls } = DECISION_CONFIG[status] || DECISION_CONFIG.exploring;
  const label = DECISION_LABELS[status];

  if (iconOnly) {
    return (
      <span
        title={label}
        aria-label={label}
        className={`inline-flex items-center justify-center shrink-0 ${cls}`}
      >
        <Icon className="w-3.5 h-3.5 shrink-0" />
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${cls}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span>{label}</span>
    </span>
  );
}

export function NodeTypeLabel({
  nodeType,
  iconOnly = false,
}: {
  nodeType: NodeType;
  iconOnly?: boolean;
}) {
  const { icon: Icon, cls } = NODE_TYPE_CONFIG[nodeType] || NODE_TYPE_CONFIG.loop;
  const label = NODE_TYPE_LABELS[nodeType];

  if (iconOnly) {
    return (
      <span
        title={label}
        aria-label={label}
        className={`inline-flex items-center justify-center shrink-0 ${cls}`}
      >
        <Icon className="w-3.5 h-3.5 shrink-0" />
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-300 whitespace-nowrap shrink-0">
      <Icon className={`w-3.5 h-3.5 shrink-0 ${cls}`} />
      <span>{label}</span>
    </span>
  );
}
