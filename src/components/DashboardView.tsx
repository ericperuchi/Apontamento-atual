import React, { useMemo, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  AreaChart,
  Area,
  Cell,
  LabelList,
} from 'recharts';
import {
  AlertTriangle,
  ArrowRight,
  ArrowRightLeft,
  CheckCircle2,
  ClipboardPlus,
  Clock,
  Flame,
  Gauge,
  LayoutGrid,
  Layers,
  List,
  PackageCheck,
  Pencil,
  RefreshCw,
  Search,
  TrendingUp,
} from 'lucide-react';
import {
  AlertItem,
  DEFAULT_SCHEDULE,
  MachineStop,
  Order,
  Priority,
  ProductionEntry,
  STAGES,
  WorkSchedule,
} from '../types/production';
import {
  computeAlerts,
  computeDashboardMetrics,
  computeEfficiencyReport,
  getDailyProductionSeries,
  getOrderProducedTotal,
  getScheduleDailyMetrics,
} from '../lib/calculations';
import {
  compareOpAsc,
  formatDateBR,
  formatDateISO,
  formatHours,
  formatNumber,
  formatPercent,
} from '../lib/format';

interface DashboardViewProps {
  orders: Order[];
  entries: ProductionEntry[];
  machineStops?: MachineStop[];
  machines?: string[];
  schedule?: WorkSchedule;
  onFilterOrdersByStage: (stage: string) => void;
  onJumpToOrdersFilter: (filter: 'active' | 'urgent' | 'overdue' | 'done') => void;
  onOpenTransfer: (order: Order) => void;
  onOpenNewOrder: () => void;
  onOpenNewEntry: (orderId?: number) => void;
  onEditOrderEntries: (order: Order) => void;
  onQuickFinalizeOrder: (order: Order) => void;
  onOpenImport?: () => void;
  onRefresh: () => void;
}

type DashPriorityFilter = 'all' | 'Urgente' | 'Alta' | 'Normal' | 'overdue';

const PRIORITY_TEXT: Record<Priority, string> = {
  Urgente: 'font-semibold text-red-700',
  Alta: 'font-semibold text-amber-700',
  Normal: 'font-medium text-slate-600',
};

const ALERT_TEXT_CLASS: Record<AlertItem['level'], string> = {
  ATRASADA: 'text-red-700 font-semibold',
  URGENTE: 'text-amber-700 font-semibold',
  PARADA: 'text-slate-700 font-semibold',
};

interface RadialRingProps {
  percent: number;
  size?: number;
  strokeWidth?: number;
  color: string;
  trackColor?: string;
  label: string;
  sublabel?: string;
  textColorClass?: string;
  subColorClass?: string;
}

const RadialRing: React.FC<RadialRingProps> = ({
  percent,
  size = 92,
  strokeWidth = 8,
  color,
  trackColor = '#e2e8f0',
  label,
  sublabel,
  textColorClass = 'text-slate-900',
  subColorClass = 'text-slate-500',
}) => {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, percent));
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={trackColor}
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center leading-none">
        <span className={`font-mono font-semibold tabular-nums ${size >= 84 ? 'text-lg' : 'text-[13px]'} ${textColorClass}`}>
          {label}
        </span>
        {sublabel && (
          <span className={`mt-1 text-[10px] font-medium ${subColorClass}`}>{sublabel}</span>
        )}
      </div>
    </div>
  );
};

const shortStageLabel = (stage: string): string => {
  if (stage === 'Liberação de produção') return 'Liberação';
  if (stage === 'Puncionadeira paralelo') return 'Punc. paralelo';
  if (stage === 'Puncionadeira cônico') return 'Punc. cônico';
  return stage;
};

const formatTodayHeader = (): string => {
  try {
    const raw = new Intl.DateTimeFormat('pt-BR', {
      weekday: 'long',
      day: '2-digit',
      month: 'long',
    }).format(new Date());
    return raw.charAt(0).toUpperCase() + raw.slice(1);
  } catch {
    return formatDateBR(formatDateISO());
  }
};

export const DashboardView: React.FC<DashboardViewProps> = ({
  orders,
  entries,
  machineStops = [],
  machines = [],
  schedule = DEFAULT_SCHEDULE,
  onFilterOrdersByStage,
  onJumpToOrdersFilter,
  onOpenTransfer,
  onOpenNewOrder,
  onOpenNewEntry,
  onEditOrderEntries,
  onQuickFinalizeOrder,
  onOpenImport,
  onRefresh,
}) => {
  const [priorityFilter, setPriorityFilter] = useState<DashPriorityFilter>('all');
  const [sectorFilter, setSectorFilter] = useState('');
  const [machineFilter, setMachineFilter] = useState('');
  const [showAllMachines, setShowAllMachines] = useState(false);
  const [search, setSearch] = useState('');
  const [sectorLayout, setSectorLayout] = useState<'grid' | 'list'>('grid');

  const today = formatDateISO();
  const todayLabel = useMemo(() => formatTodayHeader(), []);

  const metrics = useMemo(
    () => computeDashboardMetrics(orders, entries, machineStops),
    [orders, entries, machineStops]
  );
  const schMetrics = useMemo(() => getScheduleDailyMetrics(schedule), [schedule]);
  const alerts = useMemo(() => computeAlerts(orders), [orders]);
  const dailySeries = useMemo(() => getDailyProductionSeries(entries, 10), [entries]);
  const shiftReport = useMemo(() => computeEfficiencyReport(entries, 'shift'), [entries]);

  const producedByOrder = useMemo(() => {
    const map = new Map<number, number>();
    for (const o of orders) {
      map.set(o.id, getOrderProducedTotal(o.id, entries));
    }
    return map;
  }, [orders, entries]);

  const entryCountByOrder = useMemo(() => {
    const map = new Map<number, number>();
    for (const e of entries) {
      map.set(e.orderId, (map.get(e.orderId) ?? 0) + 1);
    }
    return map;
  }, [entries]);

  const orderById = useMemo(() => new Map(orders.map((o) => [o.id, o])), [orders]);

  const activeStages = useMemo(() => STAGES.filter((s) => s !== 'Finalizada'), []);

  const activeOrders = useMemo(
    () => orders.filter((o) => o.status !== 'Finalizada'),
    [orders]
  );

  // Portfolio progress across all active orders
  const activePortfolio = useMemo(() => {
    let programmed = 0;
    let produced = 0;
    let urgent = 0;
    let high = 0;
    let normal = 0;

    for (const o of activeOrders) {
      const p = producedByOrder.get(o.id) ?? 0;
      programmed += Math.max(0, o.quantity);
      produced += Math.min(Math.max(0, o.quantity), p);
      if (o.priority === 'Urgente') urgent += 1;
      else if (o.priority === 'Alta') high += 1;
      else normal += 1;
    }

    const remaining = Math.max(0, programmed - produced);
    const pct = programmed > 0 ? (produced / programmed) * 100 : 0;
    return { programmed, produced, remaining, pct, urgent, high, normal };
  }, [activeOrders, producedByOrder]);

  const stageData = useMemo(() => {
    return activeStages
      .map((stage) => ({
        stage,
        shortName: shortStageLabel(stage),
        count: orders.filter((o) => o.stage === stage && o.status !== 'Finalizada').length,
      }))
      .filter((item) => item.count > 0);
  }, [orders, activeStages]);

  const machineChartData = useMemo(() => {
    const map = new Map<
      string,
      { machine: string; count: number; urgent: number; overdue: number; remaining: number }
    >();

    const ensure = (name: string) => {
      if (!map.has(name)) {
        map.set(name, { machine: name, count: 0, urgent: 0, overdue: 0, remaining: 0 });
      }
      return map.get(name)!;
    };

    if (showAllMachines) {
      for (const m of machines) {
        if (m.trim()) ensure(m.trim());
      }
    }

    for (const o of activeOrders) {
      const key = o.machine.trim() || 'Sem máquina';
      const item = ensure(key);
      item.count += 1;
      if (o.priority === 'Urgente') item.urgent += 1;
      if (o.dueDate && o.dueDate < today) item.overdue += 1;
      const produced = producedByOrder.get(o.id) ?? 0;
      item.remaining += Math.max(0, o.quantity - produced);
    }

    return Array.from(map.values()).sort(
      (a, b) => b.count - a.count || a.machine.localeCompare(b.machine, 'pt-BR')
    );
  }, [activeOrders, machines, showAllMachines, producedByOrder, today]);

  const filteredActiveOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeOrders
      .filter((o) => {
        if (sectorFilter && o.stage !== sectorFilter) return false;
        if (machineFilter) {
          const orderMachine = o.machine.trim() || 'Sem máquina';
          if (orderMachine !== machineFilter) return false;
        }
        if (priorityFilter === 'overdue') {
          if (!o.dueDate || o.dueDate >= today) return false;
        } else if (priorityFilter !== 'all' && o.priority !== priorityFilter) {
          return false;
        }
        if (!q) return true;
        return (
          o.op.toLowerCase().includes(q) ||
          (o.salesOrder ?? '').toLowerCase().includes(q) ||
          (o.client ?? '').toLowerCase().includes(q) ||
          o.product.toLowerCase().includes(q) ||
          o.stage.toLowerCase().includes(q) ||
          o.machine.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => compareOpAsc(a.op, b.op));
  }, [activeOrders, sectorFilter, machineFilter, priorityFilter, search, today]);

  const groupedBySector = useMemo(() => {
    return activeStages
      .map((stage) => {
        const items = filteredActiveOrders.filter((o) => o.stage === stage);
        const urgentCount = items.filter((o) => o.priority === 'Urgente').length;
        const overdueCount = items.filter((o) => o.dueDate && o.dueDate < today).length;
        let totalQty = 0;
        let totalProducedCapped = 0;
        let totalRemaining = 0;

        for (const o of items) {
          const produced = producedByOrder.get(o.id) ?? 0;
          totalQty += Math.max(0, o.quantity);
          totalProducedCapped += Math.min(Math.max(0, o.quantity), produced);
          totalRemaining += Math.max(0, o.quantity - produced);
        }

        const sectorPct = totalQty > 0 ? (totalProducedCapped / totalQty) * 100 : 0;

        return {
          stage,
          items,
          urgentCount,
          overdueCount,
          totalRemaining,
          sectorPct,
        };
      })
      .filter((g) => g.items.length > 0);
  }, [activeStages, filteredActiveOrders, producedByOrder, today]);

  const kpiCards = [
    {
      id: 'active',
      label: 'OPs em andamento',
      value: formatNumber(metrics.activeCount),
      sub: `${formatNumber(metrics.totalOrders)} cadastradas`,
      icon: Layers,
      iconClass: 'bg-blue-50 text-blue-700',
      tone: 'text-slate-900',
      barPct: metrics.totalOrders > 0 ? (metrics.activeCount / metrics.totalOrders) * 100 : 0,
      barColor: '#2563eb',
      active: priorityFilter === 'all' && !sectorFilter,
      action: () => {
        setPriorityFilter('all');
        setSectorFilter('');
      },
    },
    {
      id: 'urgent',
      label: 'Prioridade urgente',
      value: formatNumber(metrics.urgentCount),
      sub: metrics.urgentCount > 0 ? 'Atenção imediata' : 'Nenhuma pendência',
      icon: Flame,
      iconClass: metrics.urgentCount > 0 ? 'bg-red-50 text-red-700' : 'bg-slate-100 text-slate-500',
      tone: metrics.urgentCount > 0 ? 'text-red-700' : 'text-slate-900',
      barPct: metrics.activeCount > 0 ? (metrics.urgentCount / metrics.activeCount) * 100 : 0,
      barColor: '#dc2626',
      active: priorityFilter === 'Urgente',
      action: () => setPriorityFilter((p) => (p === 'Urgente' ? 'all' : 'Urgente')),
    },
    {
      id: 'overdue',
      label: 'OPs atrasadas',
      value: formatNumber(metrics.overdueCount),
      sub: metrics.overdueCount > 0 ? 'Prazo vencido' : 'Dentro do prazo',
      icon: AlertTriangle,
      iconClass: metrics.overdueCount > 0 ? 'bg-amber-50 text-amber-700' : 'bg-slate-100 text-slate-500',
      tone: metrics.overdueCount > 0 ? 'text-red-700' : 'text-slate-900',
      barPct: metrics.activeCount > 0 ? (metrics.overdueCount / metrics.activeCount) * 100 : 0,
      barColor: '#d97706',
      active: priorityFilter === 'overdue',
      action: () => setPriorityFilter((p) => (p === 'overdue' ? 'all' : 'overdue')),
    },
    {
      id: 'done',
      label: 'OPs finalizadas',
      value: formatNumber(metrics.doneCount),
      sub: 'Concluídas no total',
      icon: PackageCheck,
      iconClass: 'bg-emerald-50 text-emerald-700',
      tone: 'text-emerald-700',
      barPct: metrics.totalOrders > 0 ? (metrics.doneCount / metrics.totalOrders) * 100 : 0,
      barColor: '#15803d',
      active: false,
      action: () => onJumpToOrdersFilter('done'),
    },
    {
      id: 'today',
      label: 'Produzidas hoje',
      value: formatNumber(metrics.producedToday),
      sub: `${formatNumber(metrics.rejectedToday)} refugos hoje`,
      icon: TrendingUp,
      iconClass: 'bg-indigo-50 text-indigo-700',
      tone: 'text-blue-700',
      barPct:
        metrics.producedToday + metrics.rejectedToday > 0
          ? (metrics.producedToday / (metrics.producedToday + metrics.rejectedToday)) * 100
          : 0,
      barColor: '#4f46e5',
      active: false,
      action: () => onOpenNewEntry(),
    },
    {
      id: 'eff',
      label: 'Eficiência geral',
      value: metrics.totalExpected > 0 ? formatPercent(metrics.efficiency) : '—',
      sub: `${formatHours(metrics.totalProductiveHours)} prod. · ${formatHours(metrics.totalOvertimeHours)} extra`,
      icon: Gauge,
      iconClass:
        metrics.totalExpected === 0
          ? 'bg-slate-100 text-slate-500'
          : metrics.efficiency >= 95
            ? 'bg-emerald-50 text-emerald-700'
            : metrics.efficiency >= 80
              ? 'bg-amber-50 text-amber-700'
              : 'bg-red-50 text-red-700',
      tone:
        metrics.totalExpected === 0
          ? 'text-slate-400'
          : metrics.efficiency >= 95
            ? 'text-emerald-700'
            : metrics.efficiency >= 80
              ? 'text-amber-700'
              : 'text-red-700',
      barPct: metrics.totalExpected > 0 ? Math.min(100, metrics.efficiency) : 0,
      barColor:
        metrics.efficiency >= 95 ? '#15803d' : metrics.efficiency >= 80 ? '#d97706' : '#dc2626',
      active: false,
      action: undefined,
    },
  ];

  const isCompletelyEmpty = orders.length === 0 && entries.length === 0;

  if (isCompletelyEmpty) {
    return (
      <div className="surface-card rounded-2xl px-6 py-20 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
          <Layers className="h-6 w-6" />
        </div>
        <h2 className="mt-4 text-lg font-semibold text-slate-900">
          Nenhuma ordem cadastrada ainda
        </h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-slate-500">
          Cadastre a primeira ordem de produção ou importe sua planilha Excel/JSON. Tudo fica salvo automaticamente na sua conta Google na nuvem.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onOpenNewOrder}
            className="rounded-lg bg-gradient-to-b from-blue-600 to-blue-700 px-4 py-2.5 text-sm font-medium text-white shadow-sm transition-colors hover:from-blue-500 hover:to-blue-600 whitespace-nowrap"
          >
            Cadastrar primeira OP
          </button>
          {onOpenImport && (
            <button
              type="button"
              onClick={onOpenImport}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 shadow-sm transition-colors hover:bg-slate-50 whitespace-nowrap"
            >
              Importar planilha / backup
            </button>
          )}
        </div>
      </div>
    );
  }

  const filterChips: { id: DashPriorityFilter; label: string; count: number }[] = [
    { id: 'all', label: 'Todas', count: activeOrders.length },
    { id: 'Urgente', label: 'Urgente', count: activePortfolio.urgent },
    { id: 'Alta', label: 'Alta', count: activePortfolio.high },
    { id: 'Normal', label: 'Normal', count: activePortfolio.normal },
    {
      id: 'overdue',
      label: 'Atrasadas',
      count: activeOrders.filter((o) => o.dueDate && o.dueDate < today).length,
    },
  ];

  const getProgressMeta = (o: Order) => {
    const produced = producedByOrder.get(o.id) ?? 0;
    const pct = o.quantity > 0 ? (produced / o.quantity) * 100 : 0;
    const barPct = Math.min(100, pct);
    const remaining = Math.max(0, o.quantity - produced);
    const isOverdue = Boolean(o.dueDate) && o.dueDate < today;
    const barGradient =
      pct >= 100
        ? 'linear-gradient(90deg, #16a34a 0%, #15803d 100%)'
        : isOverdue || o.priority === 'Urgente'
          ? 'linear-gradient(90deg, #ef4444 0%, #dc2626 100%)'
          : o.priority === 'Alta'
            ? 'linear-gradient(90deg, #f59e0b 0%, #d97706 100%)'
            : 'linear-gradient(90deg, #3b82f6 0%, #1d4ed8 100%)';
    return { produced, pct, barPct, remaining, isOverdue, barGradient };
  };

  const renderOrderRow = (o: Order) => {
    const { produced, pct, barPct, remaining, isOverdue, barGradient } = getProgressMeta(o);
    const hasEntries = (entryCountByOrder.get(o.id) ?? 0) > 0;

    return (
      <div
        key={o.id}
        className="group px-5 py-4 transition-colors hover:bg-slate-50/80"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="flex min-w-0 items-baseline gap-2">
            <span className="font-mono text-xs font-semibold tracking-tight text-slate-900 tabular-nums whitespace-nowrap">
              {o.op}
            </span>
            {o.salesOrder && (
              <span className="font-mono text-[11px] font-medium text-slate-500 tabular-nums whitespace-nowrap">
                · {o.salesOrder}
              </span>
            )}
            <span className={`text-xs whitespace-nowrap ${PRIORITY_TEXT[o.priority]}`}>
              {o.priority}
            </span>
            {isOverdue && (
              <span className="text-xs font-semibold text-red-700 whitespace-nowrap">
                · Atrasada
              </span>
            )}
          </div>
          {o.dueDate && (
            <span
              className={`font-mono text-[11px] tabular-nums whitespace-nowrap ${
                isOverdue ? 'font-semibold text-red-700' : 'text-slate-500'
              }`}
            >
              Prazo {formatDateBR(o.dueDate)}
            </span>
          )}
        </div>

        <p className="mt-1.5 text-[14px] font-semibold leading-snug text-slate-900">
          {o.product}
        </p>
        <div className="mt-0.5 text-xs text-slate-500">
          {o.client ? (
            <>
              <span className="font-medium text-slate-700">{o.client}</span>
              <span aria-hidden="true"> · </span>
            </>
          ) : null}
          {o.machine || 'Sem máquina definida'}
        </div>

        {/* Sleek Progress Meter */}
        <div className="mt-3">
          <div className="flex items-baseline justify-between gap-2 text-xs tabular-nums">
            <span className="font-mono font-semibold text-slate-900">
              {formatPercent(Math.min(999, pct))}{' '}
              <span className="font-normal text-slate-500">
                ({formatNumber(produced)}/{formatNumber(o.quantity)})
              </span>
            </span>
            <span
              className={`font-mono font-semibold whitespace-nowrap ${
                remaining > 0
                  ? isOverdue || o.priority === 'Urgente'
                    ? 'text-red-700'
                    : 'text-amber-700'
                  : 'text-emerald-700'
              }`}
            >
              {remaining > 0 ? `Faltam ${formatNumber(remaining)} pçs` : 'Meta atingida'}
            </span>
          </div>
          <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full transition-all"
              style={{ width: `${barPct}%`, background: barGradient }}
            />
          </div>
        </div>

        {/* Action Strip */}
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
          <button
            type="button"
            onClick={() => onOpenNewEntry(o.id)}
            className="inline-flex items-center gap-1.5 font-semibold text-blue-700 transition-colors hover:text-blue-900 whitespace-nowrap"
          >
            <ClipboardPlus className="h-3.5 w-3.5" />
            Apontar
          </button>
          {hasEntries && (
            <button
              type="button"
              onClick={() => onEditOrderEntries(o)}
              className="inline-flex items-center gap-1.5 font-medium text-slate-700 transition-colors hover:text-blue-800 whitespace-nowrap"
            >
              <Pencil className="h-3.5 w-3.5" />
              Editar qtd.
            </button>
          )}
          <button
            type="button"
            onClick={() => onOpenTransfer(o)}
            className="inline-flex items-center gap-1.5 font-medium text-slate-600 transition-colors hover:text-slate-900 whitespace-nowrap"
          >
            <ArrowRightLeft className="h-3.5 w-3.5" />
            Transferir
          </button>
          <button
            type="button"
            onClick={() => onQuickFinalizeOrder(o)}
            className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 transition-colors hover:text-emerald-900 whitespace-nowrap"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            Finalizar tarefa
          </button>
        </div>
      </div>
    );
  };

  const totalActiveCount = Math.max(1, activeOrders.length);
  const urgentShare = (activePortfolio.urgent / totalActiveCount) * 100;
  const highShare = (activePortfolio.high / totalActiveCount) * 100;
  const normalShare = (activePortfolio.normal / totalActiveCount) * 100;

  return (
    <div className="space-y-6">
      {/* Executive Hero Banner */}
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0f172a] via-[#13203d] to-[#172f5f] p-6 text-white shadow-[0_14px_34px_-16px_rgba(15,23,42,0.45)] sm:p-7">
        {/* Subtle ambient geometric sheen */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-24 h-72 w-72 rounded-full bg-blue-500/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-28 left-1/3 h-64 w-64 rounded-full bg-indigo-400/10 blur-3xl"
        />

        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 max-w-xl">
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-blue-200/90">
              <span>{todayLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5 text-blue-300" />
                {schedule.workStart}–{schedule.workEnd} ({schMetrics.label}/dia)
              </span>
            </div>
            <h2 className="mt-2 text-2xl font-semibold tracking-tight text-white [text-wrap:balance] sm:text-[28px]">
              Painel de produção por setor
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-300">
              Acompanhe em tempo real o andamento de cada ordem, o grau de urgência, a porcentagem concluída e o saldo de peças faltantes.
            </p>

            {/* Interactive urgency distribution track */}
            {activeOrders.length > 0 && (
              <div className="mt-5 max-w-md">
                <div className="mb-1.5 flex items-center justify-between text-[11px] font-medium text-slate-300">
                  <span>Distribuição por urgência</span>
                  <span className="font-mono tabular-nums text-slate-200">
                    {activeOrders.length} OP{activeOrders.length > 1 ? 's' : ''} ativa{activeOrders.length > 1 ? 's' : ''}
                  </span>
                </div>
                <div className="flex h-2 w-full overflow-hidden rounded-full bg-white/10">
                  {urgentShare > 0 && (
                    <button
                      type="button"
                      onClick={() => setPriorityFilter((p) => (p === 'Urgente' ? 'all' : 'Urgente'))}
                      title={`Urgente: ${activePortfolio.urgent} OP(s)`}
                      className="h-full bg-red-500 transition-opacity hover:opacity-85"
                      style={{ width: `${urgentShare}%` }}
                    />
                  )}
                  {highShare > 0 && (
                    <button
                      type="button"
                      onClick={() => setPriorityFilter((p) => (p === 'Alta' ? 'all' : 'Alta'))}
                      title={`Alta: ${activePortfolio.high} OP(s)`}
                      className="h-full bg-amber-400 transition-opacity hover:opacity-85"
                      style={{ width: `${highShare}%` }}
                    />
                  )}
                  {normalShare > 0 && (
                    <button
                      type="button"
                      onClick={() => setPriorityFilter((p) => (p === 'Normal' ? 'all' : 'Normal'))}
                      title={`Normal: ${activePortfolio.normal} OP(s)`}
                      className="h-full bg-blue-400 transition-opacity hover:opacity-85"
                      style={{ width: `${normalShare}%` }}
                    />
                  )}
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-300 tabular-nums">
                  <button
                    type="button"
                    onClick={() => setPriorityFilter((p) => (p === 'Urgente' ? 'all' : 'Urgente'))}
                    className="transition-colors hover:text-white"
                  >
                    Urgente <span className="font-mono font-semibold text-red-300">{activePortfolio.urgent}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPriorityFilter((p) => (p === 'Alta' ? 'all' : 'Alta'))}
                    className="transition-colors hover:text-white"
                  >
                    Alta <span className="font-mono font-semibold text-amber-300">{activePortfolio.high}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPriorityFilter((p) => (p === 'Normal' ? 'all' : 'Normal'))}
                    className="transition-colors hover:text-white"
                  >
                    Normal <span className="font-mono font-semibold text-blue-300">{activePortfolio.normal}</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Right side: radial progress summary */}
          <div className="flex flex-wrap items-center gap-6 lg:shrink-0 lg:justify-end">
            <div className="flex items-center gap-4">
              <RadialRing
                percent={activePortfolio.pct}
                size={96}
                strokeWidth={9}
                color="#38bdf8"
                trackColor="rgba(255,255,255,0.12)"
                label={`${Math.round(activePortfolio.pct)}%`}
                sublabel="concluído"
                textColorClass="text-white"
                subColorClass="text-blue-200/80"
              />
              <div className="space-y-1.5 text-sm">
                <div className="text-xs font-medium text-blue-200/80">
                  Andamento das OPs ativas
                </div>
                <div className="font-mono text-lg font-semibold text-white tabular-nums">
                  {formatNumber(activePortfolio.produced)}{' '}
                  <span className="text-sm font-normal text-slate-300">
                    / {formatNumber(activePortfolio.programmed)} pçs
                  </span>
                </div>
                <div className="font-mono text-xs text-sky-300 tabular-nums">
                  {activePortfolio.remaining > 0
                    ? `Faltam ${formatNumber(activePortfolio.remaining)} pçs no total`
                    : 'Todas as metas atingidas'}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onRefresh}
              className="inline-flex items-center gap-2 rounded-lg bg-white/10 px-3.5 py-2 text-xs font-medium text-white ring-1 ring-white/15 backdrop-blur-sm transition-colors hover:bg-white/20 whitespace-nowrap"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Atualizar painel
            </button>
          </div>
        </div>
      </section>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          const Tag = card.action ? 'button' : 'div';
          return (
            <Tag
              key={card.id}
              {...(card.action ? { type: 'button' as const, onClick: card.action } : {})}
              className={`surface-card flex flex-col justify-between rounded-2xl p-4 text-left ${
                card.action ? 'surface-card-interactive' : ''
              } ${card.active ? 'ring-2 ring-blue-600/20 border-blue-400' : ''}`}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium leading-tight text-slate-500">
                  {card.label}
                </span>
                <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${card.iconClass}`}>
                  <Icon className="h-3.5 w-3.5" />
                </span>
              </div>

              <div className="mt-3">
                <div className={`font-mono text-[26px] font-semibold leading-none tracking-tight tabular-nums ${card.tone}`}>
                  {card.value}
                </div>
                <div className="mt-1.5 truncate text-xs text-slate-500 tabular-nums">
                  {card.sub}
                </div>
              </div>

              <div className="mt-3 h-1 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${Math.min(100, Math.max(card.barPct > 0 ? 4 : 0, card.barPct))}%`,
                    backgroundColor: card.barColor,
                  }}
                />
              </div>
            </Tag>
          );
        })}
      </div>

      {/* Focal Custom Section: Ordens de produção por setor */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2 px-0.5">
          <div>
            <h3 className="text-base font-semibold tracking-tight text-slate-900">
              Ordens de produção por setor
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              {filteredActiveOrders.length} OP{filteredActiveOrders.length !== 1 ? 's' : ''} exibida{filteredActiveOrders.length !== 1 ? 's' : ''} em {groupedBySector.length} setor{groupedBySector.length !== 1 ? 'es' : ''}
            </p>
          </div>
          {(priorityFilter !== 'all' || sectorFilter || machineFilter || search) && (
            <button
              type="button"
              onClick={() => {
                setPriorityFilter('all');
                setSectorFilter('');
                setMachineFilter('');
                setSearch('');
              }}
              className="text-xs font-medium text-blue-700 hover:text-blue-900 whitespace-nowrap"
            >
              Limpar filtros ativos
              {machineFilter ? ` (${machineFilter})` : ''}
            </button>
          )}
        </div>

        <div className="surface-card flex flex-col gap-3 rounded-2xl p-3.5 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-100/90 p-1">
            {filterChips.map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => setPriorityFilter(chip.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-all whitespace-nowrap ${
                  priorityFilter === chip.id
                    ? 'bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {chip.label}{' '}
                <span className="ml-1 font-mono text-[11px] text-slate-400 tabular-nums">
                  {chip.count}
                </span>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[210px] flex-1 sm:flex-none">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar OP, pedido, cliente, produto..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50/60 py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-blue-600 focus:bg-white focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
              />
            </div>

            <select
              value={sectorFilter}
              onChange={(e) => setSectorFilter(e.target.value)}
              aria-label="Filtrar por setor"
              className="rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2 text-sm text-slate-700 transition-colors focus:border-blue-600 focus:bg-white focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
            >
              <option value="">Todos os setores</option>
              {activeStages.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

            <div className="flex items-center rounded-xl bg-slate-100/90 p-1">
              <button
                type="button"
                onClick={() => setSectorLayout('grid')}
                aria-label="Agrupar em cartões por setor"
                className={`rounded-lg p-1.5 transition-all ${
                  sectorLayout === 'grid'
                    ? 'bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <LayoutGrid className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setSectorLayout('list')}
                aria-label="Exibir em tabela única"
                className={`rounded-lg p-1.5 transition-all ${
                  sectorLayout === 'list'
                    ? 'bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <List className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        {filteredActiveOrders.length === 0 ? (
          <div className="surface-card rounded-2xl px-6 py-14 text-center">
            <p className="text-sm font-semibold text-slate-900">
              Nenhuma OP ativa encontrada para os filtros atuais
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Ajuste o filtro de prioridade, setor ou termo de busca para visualizar as ordens.
            </p>
            {(priorityFilter !== 'all' || sectorFilter || machineFilter || search) && (
              <button
                type="button"
                onClick={() => {
                  setPriorityFilter('all');
                  setSectorFilter('');
                  setMachineFilter('');
                  setSearch('');
                }}
                className="mt-4 rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
              >
                Limpar filtros
              </button>
            )}
          </div>
        ) : sectorLayout === 'grid' ? (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
            {groupedBySector.map((group) => {
              const headerBarColor =
                group.sectorPct >= 100
                  ? '#15803d'
                  : group.overdueCount > 0 || group.urgentCount > 0
                    ? '#dc2626'
                    : '#2563eb';
              return (
                <article
                  key={group.stage}
                  className="surface-card flex flex-col overflow-hidden rounded-2xl"
                >
                  <div className="relative bg-gradient-to-b from-slate-50/90 to-white px-5 pt-4 pb-3.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h4 className="truncate text-[15px] font-semibold tracking-tight text-slate-900">
                          {group.stage}
                        </h4>
                        <div className="mt-1 text-xs text-slate-500 tabular-nums">
                          {group.items.length} OP{group.items.length > 1 ? 's' : ''}
                          {' · '}Faltam {formatNumber(group.totalRemaining)} pçs
                          {group.urgentCount > 0 && (
                            <span className="font-semibold text-red-700">
                              {' · '}{group.urgentCount} urgente{group.urgentCount > 1 ? 's' : ''}
                            </span>
                          )}
                          {group.overdueCount > 0 && (
                            <span className="font-semibold text-red-700">
                              {' · '}{group.overdueCount} atrasada{group.overdueCount > 1 ? 's' : ''}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-3">
                        <span className="font-mono text-xs font-semibold text-slate-700 tabular-nums">
                          {Math.round(group.sectorPct)}%
                        </span>
                        <button
                          type="button"
                          onClick={() => onFilterOrdersByStage(group.stage)}
                          className="text-xs font-semibold text-blue-700 transition-colors hover:text-blue-900 whitespace-nowrap"
                        >
                          Ver
                        </button>
                      </div>
                    </div>
                    <div className="absolute right-0 bottom-0 left-0 h-[3px] bg-slate-100">
                      <div
                        className="h-full"
                        style={{
                          width: `${Math.min(100, group.sectorPct)}%`,
                          backgroundColor: headerBarColor,
                        }}
                      />
                    </div>
                  </div>

                  <div className="divide-y divide-slate-100">
                    {group.items.map((o) => renderOrderRow(o))}
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="surface-card overflow-hidden rounded-2xl">
            <div className="app-scroll max-h-[52vh] overflow-auto">
              <table className="table-sticky-frame w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200/80 bg-slate-50/80 text-xs font-medium text-slate-500">
                    <th className="px-5 py-3">OP</th>
                    <th className="px-4 py-3">Produto / Máquina</th>
                    <th className="px-4 py-3">Setor</th>
                    <th className="px-4 py-3">Urgência / Prazo</th>
                    <th className="px-4 py-3 min-w-[200px]">Progresso</th>
                    <th className="px-4 py-3 text-right">Restam</th>
                    <th className="px-5 py-3 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredActiveOrders.map((o) => {
                    const { produced, pct, barPct, remaining, isOverdue, barGradient } =
                      getProgressMeta(o);
                    return (
                      <tr key={o.id} className="transition-colors hover:bg-slate-50/80">
                        <td className="px-5 py-3.5 font-mono text-xs font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                          <div>{o.op}</div>
                          {o.salesOrder && (
                            <div className="mt-0.5 font-normal text-[11px] text-slate-500">
                              {o.salesOrder}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="font-medium text-slate-900 leading-snug">{o.product}</div>
                          <div className="text-xs text-slate-500">
                            {o.client ? (
                              <>
                                <span className="font-medium text-slate-700">{o.client}</span>
                                <span aria-hidden="true"> · </span>
                              </>
                            ) : null}
                            {o.machine || 'Sem máquina definida'}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-xs text-slate-700 whitespace-nowrap">
                          {shortStageLabel(o.stage)}
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <div className="text-xs">
                            <span className={PRIORITY_TEXT[o.priority]}>{o.priority}</span>
                            {isOverdue && (
                              <span className="font-semibold text-red-700"> · Atrasada</span>
                            )}
                          </div>
                          {o.dueDate && (
                            <div
                              className={`mt-0.5 font-mono text-[11px] tabular-nums ${
                                isOverdue ? 'font-semibold text-red-700' : 'text-slate-500'
                              }`}
                            >
                              {formatDateBR(o.dueDate)}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex items-baseline justify-between gap-2 text-xs tabular-nums">
                            <span className="font-mono font-semibold text-slate-900">
                              {formatPercent(Math.min(999, pct))}
                            </span>
                            <span className="font-mono text-[11px] text-slate-500">
                              {formatNumber(produced)}/{formatNumber(o.quantity)}
                            </span>
                          </div>
                          <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                            <div
                              className="h-full rounded-full"
                              style={{ width: `${barPct}%`, background: barGradient }}
                            />
                          </div>
                        </td>
                        <td
                          className={`px-4 py-3.5 text-right font-mono text-xs font-semibold tabular-nums whitespace-nowrap ${
                            remaining > 0
                              ? isOverdue || o.priority === 'Urgente'
                                ? 'text-red-700'
                                : 'text-amber-700'
                              : 'text-emerald-700'
                          }`}
                        >
                          {remaining > 0 ? `${formatNumber(remaining)} pçs` : 'Concluída'}
                        </td>
                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-3 text-xs">
                            <button
                              type="button"
                              onClick={() => onOpenNewEntry(o.id)}
                              className="font-semibold text-blue-700 hover:text-blue-900"
                            >
                              Apontar
                            </button>
                            {(entryCountByOrder.get(o.id) ?? 0) > 0 && (
                              <button
                                type="button"
                                onClick={() => onEditOrderEntries(o)}
                                className="font-medium text-slate-700 hover:text-blue-800"
                              >
                                Editar qtd.
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onOpenTransfer(o)}
                              className="font-medium text-slate-600 hover:text-slate-900"
                            >
                              Transferir
                            </button>
                            <button
                              type="button"
                              onClick={() => onQuickFinalizeOrder(o)}
                              className="font-semibold text-emerald-700 hover:text-emerald-900"
                            >
                              Finalizar
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Quantidade de OPs por máquina */}
      <section className="surface-card rounded-2xl p-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-[15px] font-semibold tracking-tight text-slate-900">
              Quantidade de OPs por máquina
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Clique em uma barra para filtrar as ordens daquela máquina
            </p>
          </div>

          <div className="flex items-center gap-3">
            {machineFilter && (
              <button
                type="button"
                onClick={() => setMachineFilter('')}
                className="text-xs font-medium text-blue-700 hover:text-blue-900 whitespace-nowrap"
              >
                Limpar filtro ({machineFilter})
              </button>
            )}
            {machines.length > 0 && (
              <div className="flex items-center gap-1 rounded-xl bg-slate-100/90 p-1 text-xs">
                <button
                  type="button"
                  onClick={() => setShowAllMachines(false)}
                  className={`rounded-lg px-2.5 py-1 font-medium transition-all whitespace-nowrap ${
                    !showAllMachines
                      ? 'bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Com OPs
                </button>
                <button
                  type="button"
                  onClick={() => setShowAllMachines(true)}
                  className={`rounded-lg px-2.5 py-1 font-medium transition-all whitespace-nowrap ${
                    showAllMachines
                      ? 'bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Todas
                </button>
              </div>
            )}
          </div>
        </div>

        {machineChartData.length === 0 ? (
          <div className="flex h-64 items-center justify-center text-sm text-slate-400">
            Nenhuma OP ativa vinculada a máquinas no momento
          </div>
        ) : (
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={machineChartData}
                margin={{
                  top: 22,
                  right: 16,
                  left: -14,
                  bottom: machineChartData.length > 8 ? 48 : 20,
                }}
              >
                <defs>
                  <linearGradient id="machineBarGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#4f46e5" />
                    <stop offset="100%" stopColor="#1d4ed8" />
                  </linearGradient>
                  <linearGradient id="machineBarActiveGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#334155" />
                    <stop offset="100%" stopColor="#0f172a" />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="machine"
                  interval={0}
                  angle={machineChartData.length > 8 ? -32 : 0}
                  textAnchor={machineChartData.length > 8 ? 'end' : 'middle'}
                  height={machineChartData.length > 8 ? 64 : 36}
                  tick={{ fontSize: 11, fill: '#334155', fontWeight: 500 }}
                  axisLine={{ stroke: '#e2e8f0' }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: '#f1f5f9', radius: 6 }}
                  contentStyle={{
                    borderRadius: 10,
                    border: '1px solid #e2e8f0',
                    boxShadow: '0 10px 24px -8px rgba(15,23,42,0.14)',
                    fontSize: 12,
                    padding: '10px 12px',
                  }}
                  formatter={(value, _name, item) => {
                    const row = item?.payload as
                      | { urgent: number; overdue: number; remaining: number }
                      | undefined;
                    const extras: string[] = [];
                    if (row?.urgent) extras.push(`${row.urgent} urgente${row.urgent > 1 ? 's' : ''}`);
                    if (row?.overdue) extras.push(`${row.overdue} atrasada${row.overdue > 1 ? 's' : ''}`);
                    if (row?.remaining) extras.push(`faltam ${formatNumber(row.remaining)} pçs`);
                    return [
                      extras.length > 0 ? `${value} OP(s) · ${extras.join(' · ')}` : `${value} OP(s)`,
                      'OPs ativas',
                    ];
                  }}
                />
                <Bar
                  dataKey="count"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={42}
                  className="cursor-pointer"
                  onClick={(data) => {
                    const name = (data?.payload as { machine?: string } | undefined)?.machine;
                    if (name) setMachineFilter((prev) => (prev === name ? '' : name));
                  }}
                >
                  <LabelList
                    dataKey="count"
                    position="top"
                    style={{ fill: '#334155', fontSize: 11, fontWeight: 600 }}
                  />
                  {machineChartData.map((entry) => (
                    <Cell
                      key={entry.machine}
                      fill={
                        machineFilter === entry.machine
                          ? 'url(#machineBarActiveGrad)'
                          : 'url(#machineBarGrad)'
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      {/* Secondary Analytics Row */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="surface-card rounded-2xl p-6 lg:col-span-6">
          <div className="mb-5 flex items-baseline justify-between gap-4">
            <div>
              <h3 className="text-[15px] font-semibold tracking-tight text-slate-900">
                Volume de OPs por setor
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Clique em uma barra para filtrar o setor acima
              </p>
            </div>
            <span className="font-mono text-xs font-medium text-slate-500 tabular-nums">
              {metrics.activeCount} ativas
            </span>
          </div>
          {stageData.length === 0 ? (
            <div className="flex h-64 items-center justify-center text-sm text-slate-400">
              Nenhuma OP ativa no momento
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={stageData}
                  layout="vertical"
                  margin={{ top: 4, right: 32, left: 4, bottom: 4 }}
                >
                  <defs>
                    <linearGradient id="sectorBarGrad" x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0%" stopColor="#3b82f6" />
                      <stop offset="100%" stopColor="#1d4ed8" />
                    </linearGradient>
                    <linearGradient id="sectorBarActiveGrad" x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0%" stopColor="#1e293b" />
                      <stop offset="100%" stopColor="#0f172a" />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                  <XAxis
                    type="number"
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={{ stroke: '#e2e8f0' }}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="shortName"
                    width={110}
                    tick={{ fontSize: 12, fill: '#334155', fontWeight: 500 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: '#f1f5f9', radius: 6 }}
                    contentStyle={{
                      borderRadius: 10,
                      border: '1px solid #e2e8f0',
                      boxShadow: '0 10px 24px -8px rgba(15,23,42,0.14)',
                      fontSize: 12,
                      padding: '8px 12px',
                    }}
                    formatter={(value) => [`${value} OP(s)`, 'Quantidade']}
                    labelFormatter={(_, payload) => payload?.[0]?.payload?.stage ?? ''}
                  />
                  <Bar
                    dataKey="count"
                    radius={[0, 6, 6, 0]}
                    maxBarSize={22}
                    className="cursor-pointer"
                    onClick={(data) => {
                      const stage = (data?.payload as { stage?: string } | undefined)?.stage;
                      if (stage) setSectorFilter((prev) => (prev === stage ? '' : stage));
                    }}
                  >
                    <LabelList
                      dataKey="count"
                      position="right"
                      style={{ fill: '#334155', fontSize: 11, fontWeight: 600 }}
                    />
                    {stageData.map((entry) => (
                      <Cell
                        key={entry.stage}
                        fill={
                          sectorFilter === entry.stage
                            ? 'url(#sectorBarActiveGrad)'
                            : 'url(#sectorBarGrad)'
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <section className="surface-card rounded-2xl p-6 lg:col-span-6">
          <div className="mb-5 flex flex-wrap items-baseline justify-between gap-4">
            <div>
              <h3 className="text-[15px] font-semibold tracking-tight text-slate-900">
                Produção diária (últimos 10 dias)
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Peças produzidas versus refugo registrado
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-[2px] bg-blue-700" />
                Produzido
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-[2px] bg-red-600" />
                Refugo
              </span>
              <span className="font-mono font-medium text-slate-700 tabular-nums">
                {formatNumber(metrics.totalProduced)} acum.
              </span>
            </div>
          </div>
          {entries.length === 0 ? (
            <div className="flex h-64 items-center justify-center text-sm text-slate-400">
              Sem apontamentos registrados
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={dailySeries} margin={{ top: 8, right: 12, left: -10, bottom: 4 }}>
                  <defs>
                    <linearGradient id="producedGradRich" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#2563eb" stopOpacity={0.28} />
                      <stop offset="100%" stopColor="#2563eb" stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={{ stroke: '#e2e8f0' }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      borderRadius: 10,
                      border: '1px solid #e2e8f0',
                      boxShadow: '0 10px 24px -8px rgba(15,23,42,0.14)',
                      fontSize: 12,
                      padding: '8px 12px',
                    }}
                    formatter={(value, name) => [
                      formatNumber(Number(value)),
                      name === 'produced' ? 'Produzido' : 'Refugo',
                    ]}
                  />
                  <Area
                    type="monotone"
                    dataKey="produced"
                    stroke="#1d4ed8"
                    strokeWidth={2.5}
                    fillOpacity={1}
                    fill="url(#producedGradRich)"
                    activeDot={{ r: 5, stroke: '#ffffff', strokeWidth: 2, fill: '#1d4ed8' }}
                  />
                  <Area
                    type="monotone"
                    dataKey="rejected"
                    stroke="#dc2626"
                    strokeWidth={1.75}
                    fillOpacity={0}
                    activeDot={{ r: 4, stroke: '#ffffff', strokeWidth: 2, fill: '#dc2626' }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>

      {/* Bottom Split: Alertas e atenção + Desempenho por turno */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="surface-card overflow-hidden rounded-2xl lg:col-span-7">
          <div className="flex items-baseline justify-between border-b border-slate-200/80 px-6 py-4">
            <div>
              <h3 className="text-[15px] font-semibold tracking-tight text-slate-900">
                Alertas e atenção
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                OPs com prazo vencido, prioridade urgente ou sem atualização há mais de 24 h
              </p>
            </div>
            <span className="font-mono text-xs font-semibold text-slate-600 tabular-nums">
              {alerts.length}
            </span>
          </div>
          {alerts.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
              <CheckCircle2 className="h-7 w-7 text-emerald-600" />
              <p className="mt-2 text-sm font-medium text-slate-900">Nenhum alerta no momento</p>
              <p className="mt-0.5 text-xs text-slate-500">
                Todas as ordens seguem dentro do fluxo previsto.
              </p>
            </div>
          ) : (
            <div className="app-scroll max-h-[42vh] overflow-auto">
              <table className="table-sticky-frame w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200/80 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="px-6 py-2.5">Nível</th>
                    <th className="px-4 py-2.5">OP</th>
                    <th className="px-4 py-2.5">Situação</th>
                    <th className="px-6 py-2.5 text-right">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {alerts.slice(0, 10).map((alert) => {
                    const order = orderById.get(alert.orderId);
                    return (
                      <tr key={alert.id} className="transition-colors hover:bg-slate-50/80">
                        <td className={`px-6 py-3 text-xs tracking-wide whitespace-nowrap ${ALERT_TEXT_CLASS[alert.level]}`}>
                          {alert.level}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap tabular-nums">
                          {alert.op}
                        </td>
                        <td className="px-4 py-3 text-slate-700">{alert.message}</td>
                        <td className="px-6 py-3 text-right whitespace-nowrap">
                          {order && (
                            <button
                              type="button"
                              onClick={() => onOpenTransfer(order)}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 transition-colors hover:text-blue-900"
                            >
                              Transferir
                              <ArrowRight className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="surface-card overflow-hidden rounded-2xl lg:col-span-5">
          <div className="flex items-baseline justify-between border-b border-slate-200/80 px-6 py-4">
            <div>
              <h3 className="text-[15px] font-semibold tracking-tight text-slate-900">
                Desempenho por turno
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Eficiência acumulada, produção e horas produtivas
              </p>
            </div>
          </div>
          {shiftReport.length === 0 ? (
            <div className="px-6 py-12 text-center text-sm text-slate-500">
              Sem dados de turno registrados ainda.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {shiftReport.map((row) => {
                const effColor =
                  row.expected === 0
                    ? '#94a3b8'
                    : row.efficiency >= 95
                      ? '#15803d'
                      : row.efficiency >= 80
                        ? '#d97706'
                        : '#dc2626';
                return (
                  <div
                    key={row.key}
                    className="flex items-center justify-between gap-4 px-6 py-4 transition-colors hover:bg-slate-50/70"
                  >
                    <div className="flex min-w-0 items-center gap-4">
                      <RadialRing
                        percent={row.expected > 0 ? row.efficiency : 0}
                        size={60}
                        strokeWidth={6}
                        color={effColor}
                        trackColor="#e2e8f0"
                        label={row.expected > 0 ? `${Math.round(row.efficiency)}%` : '—'}
                        textColorClass={
                          row.expected === 0
                            ? 'text-slate-400'
                            : row.efficiency >= 95
                              ? 'text-emerald-700'
                              : row.efficiency >= 80
                                ? 'text-amber-700'
                                : 'text-red-700'
                        }
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900">{row.shift}</div>
                        <div className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums">
                          {schedule.workStart}–{schedule.workEnd} · {schedule.weekdaysOnly ? 'seg–sex' : 'todos os dias'} · almoço {schedule.lunchStart}–{schedule.lunchEnd}
                        </div>
                        <div className="mt-1 text-xs text-slate-500 tabular-nums">
                          {formatNumber(row.records)} apont. · {formatHours(row.productiveHours)} prod. · {formatNumber(row.rejected)} refugos · {formatHours(row.overtimeHours)} extra
                        </div>
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <div className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                        {formatNumber(row.produced)} pçs
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums">
                        {row.expected > 0 ? `Meta ${formatNumber(row.expected)}` : 'Sem meta'}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <p className="text-xs text-slate-500">
        Jornada padrão ({schedule.weekdaysOnly ? 'segunda a sexta' : 'todos os dias'}):{' '}
        {schedule.workStart}–{schedule.workEnd} com almoço das {schedule.lunchStart} às{' '}
        {schedule.lunchEnd} ({schMetrics.label}/dia). Paradas acumuladas:{' '}
        {formatHours(metrics.totalDowntimeHours)}.
      </p>
    </div>
  );
};
