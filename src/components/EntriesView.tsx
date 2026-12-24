import React, { useMemo, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';
import { CheckCircle2, Download, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import {
  DEFAULT_SCHEDULE,
  MachineStop,
  Order,
  ProductionEntry,
  WorkSchedule,
} from '../types/production';
import {
  computeDowntimeSummary,
  formatMinutesAsHHMM,
  getEntryEfficiency,
  getEntryExpected,
  getEntryHours,
  getOrderProducedTotal,
  getScheduleDailyMetrics,
} from '../lib/calculations';
import {
  downloadCSV,
  formatDateISO,
  formatDateTimeBR,
  formatHours,
  formatNumber,
  formatPercent,
} from '../lib/format';

interface EntriesViewProps {
  orders: Order[];
  entries: ProductionEntry[];
  machineStops: MachineStop[];
  machines: string[];
  schedule?: WorkSchedule;
  onOpenNewEntry: () => void;
  onOpenNewEntryForOrder?: (orderId: number) => void;
  onEditEntry: (entry: ProductionEntry) => void;
  onDeleteEntry: (entry: ProductionEntry) => void;
  onQuickFinalizeOrder: (refEntry: ProductionEntry) => void;
  onOpenNewStop: () => void;
  onEditStop: (stop: MachineStop) => void;
  onDeleteStop: (stop: MachineStop) => void;
}

export const EntriesView: React.FC<EntriesViewProps> = ({
  orders,
  entries,
  machineStops,
  machines,
  schedule = DEFAULT_SCHEDULE,
  onOpenNewEntry,
  onOpenNewEntryForOrder,
  onEditEntry,
  onDeleteEntry,
  onQuickFinalizeOrder,
  onOpenNewStop,
  onEditStop,
  onDeleteStop,
}) => {
  const [tab, setTab] = useState<'entries' | 'stops'>('entries');
  const [orderStatusFilter, setOrderStatusFilter] = useState<'all' | 'open' | 'done'>('all');
  const [search, setSearch] = useState('');
  const [machineFilter, setMachineFilter] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const orderMap = useMemo(() => new Map(orders.map((o) => [o.id, o])), [orders]);
  const producedByOrder = useMemo(() => {
    const map = new Map<number, number>();
    for (const o of orders) {
      map.set(o.id, getOrderProducedTotal(o.id, entries));
    }
    return map;
  }, [orders, entries]);
  const schMetrics = useMemo(() => getScheduleDailyMetrics(schedule), [schedule]);

  const entryStatusCounts = useMemo(() => {
    let open = 0;
    let done = 0;
    for (const e of entries) {
      const o = orderMap.get(e.orderId);
      if (o?.status === 'Finalizada') done += 1;
      else open += 1;
    }
    return { all: entries.length, open, done };
  }, [entries, orderMap]);

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...entries]
      .sort((a, b) => b.id - a.id)
      .filter((e) => {
        const o = orderMap.get(e.orderId);
        const isDone = o?.status === 'Finalizada';
        if (orderStatusFilter === 'open' && isDone) return false;
        if (orderStatusFilter === 'done' && !isDone) return false;
        if (machineFilter && e.machine !== machineFilter) return false;
        if (!q) return true;
        return (
          (o?.op ?? '').toLowerCase().includes(q) ||
          (o?.salesOrder ?? '').toLowerCase().includes(q) ||
          (o?.client ?? '').toLowerCase().includes(q) ||
          (o?.product ?? '').toLowerCase().includes(q) ||
          e.machine.toLowerCase().includes(q) ||
          e.operator.toLowerCase().includes(q) ||
          e.stopReason.toLowerCase().includes(q)
        );
      });
  }, [entries, machineFilter, orderStatusFilter, search, orderMap]);

  const totals = useMemo(() => {
    let produced = 0;
    let rejected = 0;
    let downtimeMin = 0;
    let overtimeMin = 0;
    let productiveHours = 0;
    for (const e of filteredEntries) {
      produced += e.produced;
      rejected += e.rejected;
      downtimeMin += e.downtimeMin;
      overtimeMin += e.overtimeMin || 0;
      productiveHours += getEntryHours(e).productiveHours;
    }
    return { produced, rejected, downtimeMin, overtimeMin, productiveHours };
  }, [filteredEntries]);

  // Combined stops for Paradas de máquina tab
  const filteredStopsList = useMemo(() => {
    const q = search.trim().toLowerCase();
    const standalone = machineStops.map((s) => ({
      uid: `st-${s.id}`,
      source: 'avulsa' as const,
      rawStop: s,
      rawEntry: null as ProductionEntry | null,
      machine: s.machine,
      orderId: s.orderId ?? null,
      shift: s.shift,
      operator: s.operator || '—',
      startAt: s.startAt,
      durationMin: s.durationMin,
      reason: s.reason,
      notes: s.notes,
    }));

    const fromEntries = entries.flatMap((e) => {
      if (e.stops && e.stops.length > 0) {
        return e.stops.map((item) => ({
          uid: `ent-${e.id}-${item.id}`,
          source: 'apontamento' as const,
          rawStop: null as MachineStop | null,
          rawEntry: e,
          machine: e.machine,
          orderId: e.orderId,
          shift: e.shift,
          operator: e.operator,
          startAt: e.startAt,
          durationMin: item.minutes,
          reason: item.reason,
          notes: item.notes || e.notes,
        }));
      }
      if (e.downtimeMin > 0) {
        return [
          {
            uid: `ent-${e.id}-legacy`,
            source: 'apontamento' as const,
            rawStop: null as MachineStop | null,
            rawEntry: e,
            machine: e.machine,
            orderId: e.orderId,
            shift: e.shift,
            operator: e.operator,
            startAt: e.startAt,
            durationMin: e.downtimeMin,
            reason: e.stopReason || 'Parada apontada',
            notes: e.notes,
          },
        ];
      }
      return [];
    });

    return [...standalone, ...fromEntries]
      .sort((a, b) => b.startAt.localeCompare(a.startAt))
      .filter((s) => {
        if (machineFilter && s.machine !== machineFilter) return false;
        if (!q) return true;
        const o = s.orderId ? orderMap.get(s.orderId) : undefined;
        return (
          s.machine.toLowerCase().includes(q) ||
          s.reason.toLowerCase().includes(q) ||
          s.operator.toLowerCase().includes(q) ||
          (o?.op ?? '').toLowerCase().includes(q)
        );
      });
  }, [machineStops, entries, machineFilter, search, orderMap]);

  const downtimeSummary = useMemo(
    () => computeDowntimeSummary(entries, machineStops),
    [entries, machineStops]
  );

  const handleExportEntriesCSV = () => {
    downloadCSV(
      `apontamentos_producao_${formatDateISO()}.csv`,
      [
        'OP',
        'Situação da OP',
        'Pedido de venda',
        'Cliente',
        'Produto',
        'Máquina',
        'Operador',
        'Turno',
        'Início',
        'Fim',
        'Almoço (min)',
        'Hora extra (min)',
        'Produzido',
        'Refugo',
        'Parada (min)',
        'Motivo da parada',
        'Meta/hora',
        'Horas produtivas',
        'Eficiência (%)',
        'Observações',
      ],
      filteredEntries.map((e) => {
        const o = orderMap.get(e.orderId);
        const { productiveHours } = getEntryHours(e);
        const expected = getEntryExpected(e);
        const eff = expected > 0 ? getEntryEfficiency(e).toFixed(1).replace('.', ',') : '';
        return [
          o?.op ?? '',
          o ? (o.status === 'Finalizada' ? 'Finalizada' : 'Em aberto') : '',
          o?.salesOrder ?? '',
          o?.client ?? '',
          o?.product ?? '',
          e.machine,
          e.operator,
          e.shift,
          formatDateTimeBR(e.startAt),
          formatDateTimeBR(e.endAt),
          e.lunchDeductedMin ?? 0,
          e.overtimeMin ?? 0,
          e.produced,
          e.rejected,
          e.downtimeMin,
          e.stopReason,
          e.targetHour,
          productiveHours.toFixed(2).replace('.', ','),
          eff,
          e.notes,
        ];
      })
    );
  };

  const handleExportStopsCSV = () => {
    downloadCSV(
      `paradas_maquina_${formatDateISO()}.csv`,
      ['Origem', 'Data/Hora', 'Máquina', 'OP', 'Turno', 'Operador', 'Motivo', 'Duração (h e min)', 'Observações'],
      filteredStopsList.map((s) => {
        const o = s.orderId ? orderMap.get(s.orderId) : undefined;
        return [
          s.source === 'avulsa' ? 'Registro avulso' : 'Apontamento',
          formatDateTimeBR(s.startAt),
          s.machine,
          o?.op ?? '',
          s.shift,
          s.operator,
          s.reason,
          formatMinutesAsHHMM(s.durationMin),
          s.notes,
        ];
      })
    );
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-slate-900">
            {tab === 'entries' ? 'Apontamentos de produção' : 'Paradas de máquina'}
          </h2>
          <p className="mt-0.5 text-sm text-slate-500 tabular-nums">
            {tab === 'entries' ? (
              <>
                {filteredEntries.length} registros · {formatNumber(totals.produced)} produzidas ·{' '}
                {formatHours(totals.productiveHours)} produtivas · {formatMinutesAsHHMM(totals.overtimeMin)} extra
              </>
            ) : (
              <>
                {filteredStopsList.length} ocorrências ·{' '}
                {formatMinutesAsHHMM(filteredStopsList.reduce((s, r) => s + r.durationMin, 0))} parados
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={tab === 'entries' ? handleExportEntriesCSV : handleExportStopsCSV}
            disabled={tab === 'entries' ? filteredEntries.length === 0 : filteredStopsList.length === 0}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            Exportar CSV
          </button>
          <button
            type="button"
            onClick={onOpenNewStop}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Registrar parada
          </button>
          <button
            type="button"
            onClick={onOpenNewEntry}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Novo apontamento
          </button>
        </div>
      </div>

      {/* Mode switch + filters */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setTab('entries')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'entries' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Apontamentos{' '}
            <span className="ml-1 font-mono text-[11px] text-slate-400 tabular-nums">{entries.length}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('stops')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'stops' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Paradas de máquina{' '}
            <span className="ml-1 font-mono text-[11px] text-slate-400 tabular-nums">
              {downtimeSummary.totalCount}
            </span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {tab === 'entries' && (
            <div
              className="inline-flex items-center gap-0.5 rounded-lg bg-slate-100 p-1"
              role="group"
              aria-label="Filtrar apontamentos por situação da OP"
            >
              {(
                [
                  ['all', 'Todas', entryStatusCounts.all],
                  ['open', 'Em aberto', entryStatusCounts.open],
                  ['done', 'Finalizadas', entryStatusCounts.done],
                ] as const
              ).map(([key, label, count]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setOrderStatusFilter(key)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    orderStatusFilter === key
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}{' '}
                  <span className="ml-0.5 font-mono text-[11px] text-slate-400 tabular-nums">{count}</span>
                </button>
              ))}
            </div>
          )}

          <div className="relative min-w-[200px] flex-1 sm:flex-none">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={tab === 'entries' ? 'Buscar OP, operador ou motivo...' : 'Buscar máquina, motivo ou OP...'}
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
            />
          </div>

          <select
            value={machineFilter}
            onChange={(e) => setMachineFilter(e.target.value)}
            aria-label="Filtrar por máquina"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
          >
            <option value="">Todas as máquinas</option>
            {machines.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>
      </div>

      {tab === 'entries' ? (
        filteredEntries.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white px-6 py-14 text-center">
            <p className="text-sm font-medium text-slate-900">Nenhum apontamento encontrado</p>
            <p className="mt-1 text-sm text-slate-500">
              Lance o primeiro apontamento para calcular horas produtivas, hora extra, eficiência e carga das máquinas.
            </p>
            <button
              type="button"
              onClick={onOpenNewEntry}
              className="mt-4 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
            >
              Novo apontamento
            </button>
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="app-scroll max-h-[calc(100dvh-240px)] overflow-auto">
              <table className="table-sticky-frame w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500">
                    <th className="px-4 py-3">OP / Produto</th>
                    <th className="px-4 py-3">Máquina</th>
                    <th className="px-4 py-3">Operador</th>
                    <th className="px-4 py-3">Início / Fim</th>
                    <th className="px-4 py-3 text-right">Extra</th>
                    <th className="px-4 py-3 text-right">Produzido</th>
                    <th className="px-4 py-3">Progresso da OP</th>
                    <th className="px-4 py-3 text-right">Refugo</th>
                    <th className="px-4 py-3 text-right">Parada</th>
                    <th className="px-4 py-3 text-right">Hrs prod.</th>
                    <th className="px-4 py-3 text-right">Eficiência</th>
                    <th className="px-4 py-3 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredEntries.map((e) => {
                    const o = orderMap.get(e.orderId);
                    const { productiveHours } = getEntryHours(e);
                    const expected = getEntryExpected(e);
                    const eff = expected > 0 ? getEntryEfficiency(e) : 0;
                    const confirming = confirmDeleteId === `e-${e.id}`;
                    const otMin = e.overtimeMin ?? 0;
                    const totalOrderProduced = producedByOrder.get(e.orderId) ?? 0;
                    const orderQty = o?.quantity ?? 0;
                    const orderPct = orderQty > 0 ? (totalOrderProduced / orderQty) * 100 : 0;
                    const orderBarPct = Math.min(100, orderPct);
                    const orderRemaining = Math.max(0, orderQty - totalOrderProduced);
                    const isOrderDone = o?.status === 'Finalizada';

                    return (
                      <tr key={e.id} className="transition-colors hover:bg-slate-50/90">
                        <td className="max-w-[230px] px-4 py-3">
                          <div className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                            {o?.op ?? 'OP removida'}
                            {o?.salesOrder && (
                              <span className="ml-1.5 font-normal text-slate-500">
                                · {o.salesOrder}
                              </span>
                            )}
                          </div>
                          <div className="truncate text-xs text-slate-500" title={o?.product ?? ''}>
                            {o?.client ? `${o.client} · ` : ''}
                            {o?.product ?? '—'}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-800 whitespace-nowrap">
                          <div>{e.machine || '—'}</div>
                          <div className="text-[11px] text-slate-400">{e.shift}</div>
                        </td>
                        <td className="px-4 py-3 text-slate-700 whitespace-nowrap">{e.operator || '—'}</td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-600 whitespace-nowrap tabular-nums">
                          <div>{formatDateTimeBR(e.startAt)}</div>
                          <div className="text-slate-400">
                            {formatDateTimeBR(e.endAt)}
                            {(e.lunchDeductedMin ?? 0) > 0 && ` · -${e.lunchDeductedMin}m almoço`}
                          </div>
                        </td>
                        <td
                          className={`px-4 py-3 text-right font-mono text-xs whitespace-nowrap tabular-nums ${
                            otMin > 0 ? 'font-semibold text-blue-700' : 'text-slate-400'
                          }`}
                        >
                          {otMin > 0 ? formatMinutesAsHHMM(otMin) : '—'}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs font-semibold text-slate-900 whitespace-nowrap tabular-nums">
                          {formatNumber(e.produced)}
                        </td>
                        <td className="min-w-[165px] px-4 py-3">
                          {o ? (
                            <div>
                              <div className="flex items-baseline justify-between gap-2 font-mono text-[11px] tabular-nums">
                                <span className={isOrderDone || orderPct >= 100 ? 'font-semibold text-emerald-700' : 'font-semibold text-slate-800'}>
                                  {formatPercent(Math.min(999, orderPct))}
                                </span>
                                <span className="text-slate-500">
                                  {formatNumber(totalOrderProduced)}/{formatNumber(orderQty)}
                                </span>
                              </div>
                              <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                                <div
                                  className="h-full rounded-full transition-all"
                                  style={{
                                    width: `${orderBarPct}%`,
                                    backgroundColor:
                                      isOrderDone || orderPct >= 100 ? '#15803d' : '#2563eb',
                                  }}
                                />
                              </div>
                              <div
                                className={`mt-1 text-[11px] tabular-nums ${
                                  isOrderDone
                                    ? 'font-medium text-emerald-700'
                                    : orderRemaining > 0
                                      ? 'text-amber-700'
                                      : 'font-medium text-emerald-700'
                                }`}
                              >
                                {isOrderDone
                                  ? 'Finalizada'
                                  : orderRemaining > 0
                                    ? `Em aberto · restam ${formatNumber(orderRemaining)} pçs`
                                    : 'Em aberto · meta atingida'}
                              </div>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                        <td
                          className={`px-4 py-3 text-right font-mono text-xs whitespace-nowrap tabular-nums ${
                            e.rejected > 0 ? 'text-red-700' : 'text-slate-400'
                          }`}
                        >
                          {formatNumber(e.rejected)}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="font-mono text-xs text-slate-700 tabular-nums">
                            {e.downtimeMin > 0 ? formatMinutesAsHHMM(e.downtimeMin) : '—'}
                          </div>
                          {e.stopReason && (
                            <div className="max-w-[140px] truncate text-[11px] text-slate-400" title={e.stopReason}>
                              {e.stopReason}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs text-slate-700 whitespace-nowrap tabular-nums">
                          {formatHours(productiveHours)}
                        </td>
                        <td
                          className={`px-4 py-3 text-right font-mono text-xs font-semibold whitespace-nowrap tabular-nums ${
                            expected === 0
                              ? 'text-slate-400 font-normal'
                              : eff >= 95
                                ? 'text-emerald-700'
                                : eff >= 80
                                  ? 'text-amber-700'
                                  : 'text-red-700'
                          }`}
                        >
                          {expected > 0 ? formatPercent(eff) : 'Sem meta'}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          {confirming ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteEntry(e);
                                  setConfirmDeleteId(null);
                                }}
                                className="rounded bg-red-600 px-2 py-1 text-xs font-semibold text-white hover:bg-red-700"
                              >
                                Excluir
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="rounded px-2 py-1 text-xs text-slate-600 hover:bg-slate-100"
                              >
                                Cancelar
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1">
                              {o && onOpenNewEntryForOrder && (
                                <button
                                  type="button"
                                  onClick={() => onOpenNewEntryForOrder(o.id)}
                                  title={
                                    isOrderDone
                                      ? `Novo apontamento na OP finalizada ${o.op}`
                                      : `Novo apontamento na ${o.op}`
                                  }
                                  className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-blue-50 hover:text-blue-700"
                                >
                                  <Plus className="h-4 w-4" />
                                </button>
                              )}
                              {o && !isOrderDone && (
                                <button
                                  type="button"
                                  onClick={() => onQuickFinalizeOrder(e)}
                                  title={
                                    orderRemaining > 0
                                      ? `Finalizar tarefa e somar ${formatNumber(orderRemaining)} pçs restantes`
                                      : 'Finalizar tarefa e concluir OP'
                                  }
                                  className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-800 transition-colors hover:bg-emerald-100 whitespace-nowrap"
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  Finalizar
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => onEditEntry(e)}
                                title="Editar apontamento"
                                className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
                              >
                                <Pencil className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(`e-${e.id}`)}
                                title="Excluir apontamento"
                                className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-700"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : (
        <div className="space-y-6">
          {/* Summary cards + Reason Chart */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7">
              <div className="mb-3">
                <h3 className="text-sm font-semibold text-slate-900">Principais motivos de parada</h3>
                <p className="mt-0.5 text-xs text-slate-500">Soma das paradas avulsas e das registradas dentro dos apontamentos</p>
              </div>
              {downtimeSummary.byReason.length === 0 ? (
                <div className="flex h-56 items-center justify-center text-sm text-slate-400">
                  Nenhuma parada registrada
                </div>
              ) : (
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={downtimeSummary.byReason.slice(0, 7)}
                      layout="vertical"
                      margin={{ top: 4, right: 20, left: 8, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                      <XAxis
                        type="number"
                        tick={{ fontSize: 12, fill: '#64748b' }}
                        tickFormatter={(v) => formatMinutesAsHHMM(Number(v))}
                        axisLine={{ stroke: '#e2e8f0' }}
                        tickLine={false}
                      />
                      <YAxis
                        type="category"
                        dataKey="reason"
                        width={165}
                        tick={{ fontSize: 11, fill: '#334155' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        cursor={{ fill: '#f1f5f9' }}
                        contentStyle={{
                          borderRadius: 8,
                          border: '1px solid #e2e8f0',
                          boxShadow: '0 4px 12px rgba(15,23,42,0.08)',
                          fontSize: 12,
                        }}
                        formatter={(value) => [formatMinutesAsHHMM(Number(value)), 'Tempo parado']}
                      />
                      <Bar dataKey="minutes" fill="#dc2626" radius={[0, 4, 4, 0]} maxBarSize={22} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5">
              <div className="mb-3">
                <h3 className="text-sm font-semibold text-slate-900">Máquinas com mais tempo parado</h3>
                <p className="mt-0.5 text-xs text-slate-500">Total acumulado em horas e minutos</p>
              </div>
              {downtimeSummary.byMachine.length === 0 ? (
                <div className="flex h-56 items-center justify-center text-sm text-slate-400">
                  Nenhuma parada registrada
                </div>
              ) : (
                <div className="max-h-56 divide-y divide-slate-100 overflow-y-auto">
                  {downtimeSummary.byMachine.map((m) => (
                    <div key={m.machine} className="flex items-center justify-between py-2.5 text-sm">
                      <div>
                        <div className="font-medium text-slate-900">{m.machine}</div>
                        <div className="text-xs text-slate-500 tabular-nums">{m.count} parada(s)</div>
                      </div>
                      <div className="text-right font-mono text-xs font-semibold text-red-700 tabular-nums">
                        {formatMinutesAsHHMM(m.minutes)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Combined stops table */}
          {filteredStopsList.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center">
              <p className="text-sm font-medium text-slate-900">Nenhuma parada de máquina encontrada</p>
              <button
                type="button"
                onClick={onOpenNewStop}
                className="mt-4 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
              >
                Registrar primeira parada
              </button>
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="app-scroll max-h-[calc(100dvh-280px)] overflow-auto">
                <table className="table-sticky-frame w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500">
                      <th className="px-4 py-3">Data / Hora</th>
                      <th className="px-4 py-3">Máquina</th>
                      <th className="px-4 py-3">Motivo</th>
                      <th className="px-4 py-3">OP</th>
                      <th className="px-4 py-3">Operador</th>
                      <th className="px-4 py-3">Origem</th>
                      <th className="px-4 py-3 text-right">Duração</th>
                      <th className="px-4 py-3 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredStopsList.map((s) => {
                      const o = s.orderId ? orderMap.get(s.orderId) : undefined;
                      const confirming = confirmDeleteId === s.uid;
                      return (
                        <tr key={s.uid} className="transition-colors hover:bg-slate-50/90">
                          <td className="px-4 py-3 font-mono text-xs text-slate-600 whitespace-nowrap tabular-nums">
                            {formatDateTimeBR(s.startAt)}
                          </td>
                          <td className="px-4 py-3 font-medium text-slate-900 whitespace-nowrap">
                            {s.machine}
                          </td>
                          <td className="px-4 py-3 text-slate-800">
                            <div>{s.reason}</div>
                            {s.notes && <div className="text-xs text-slate-500">{s.notes}</div>}
                          </td>
                          <td className="px-4 py-3 font-mono text-xs text-slate-600 whitespace-nowrap tabular-nums">
                            {o?.op ?? '—'}
                          </td>
                          <td className="px-4 py-3 text-slate-700 whitespace-nowrap">{s.operator || '—'}</td>
                          <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">
                            {s.source === 'avulsa' ? 'Registro avulso' : 'Apontamento'}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-xs font-semibold text-red-700 whitespace-nowrap tabular-nums">
                            {formatMinutesAsHHMM(s.durationMin)}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            {confirming && s.rawStop ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    onDeleteStop(s.rawStop!);
                                    setConfirmDeleteId(null);
                                  }}
                                  className="rounded bg-red-600 px-2 py-1 text-xs font-semibold text-white hover:bg-red-700"
                                >
                                  Excluir
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="rounded px-2 py-1 text-xs text-slate-600 hover:bg-slate-100"
                                >
                                  Cancelar
                                </button>
                              </div>
                            ) : s.rawStop ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => onEditStop(s.rawStop!)}
                                  title="Editar parada"
                                  className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
                                >
                                  <Pencil className="h-4 w-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(s.uid)}
                                  title="Excluir parada"
                                  className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-700"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </div>
                            ) : s.rawEntry ? (
                              <button
                                type="button"
                                onClick={() => onEditEntry(s.rawEntry!)}
                                className="text-xs font-medium text-blue-700 hover:text-blue-900"
                              >
                                Editar apontamento
                              </button>
                            ) : null}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      <p className="text-xs text-slate-500">
        Jornada de referência ({schedule.weekdaysOnly ? 'segunda a sexta' : 'todos os dias'}):{' '}
        {schedule.workStart}–{schedule.lunchStart} e {schedule.lunchEnd}–{schedule.workEnd} ({schMetrics.label}/dia,{' '}
        {formatHours(schMetrics.netHours)}). Horas extras e paradas de máquina são contabilizadas separadamente do almoço.
      </p>
    </div>
  );
};
