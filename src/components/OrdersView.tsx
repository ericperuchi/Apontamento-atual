import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArrowRightLeft,
  CheckCircle2,
  ClipboardPlus,
  Download,
  History,
  LayoutGrid,
  List,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  Upload,
} from 'lucide-react';
import { Order, ProductionEntry, STAGES } from '../types/production';
import { getOrderProducedTotal } from '../lib/calculations';
import {
  compareOpAsc,
  downloadCSV,
  formatDateBR,
  formatDateISO,
  formatDateTimeBR,
  formatNumber,
  formatPercent,
} from '../lib/format';

export type OrderQuickFilter = 'all' | 'active' | 'urgent' | 'overdue' | 'done';

interface OrdersViewProps {
  orders: Order[];
  entries: ProductionEntry[];
  quickFilter: OrderQuickFilter;
  onQuickFilterChange: (f: OrderQuickFilter) => void;
  stageFilter: string;
  onStageFilterChange: (s: string) => void;
  onOpenNewOrder: () => void;
  onEditOrder: (order: Order) => void;
  onDeleteOrder: (order: Order) => void;
  onOpenTransfer: (order: Order) => void;
  onOpenHistory: (order: Order) => void;
  onOpenNewEntryForOrder: (orderId: number) => void;
  onEditOrderEntries: (order: Order) => void;
  onQuickFinalizeOrder?: (order: Order) => void;
  onOpenArchived?: () => void;
  onOpenImport?: () => void;
}

const PRIORITY_TEXT: Record<Order['priority'], string> = {
  Urgente: 'text-red-700 font-semibold',
  Alta: 'text-amber-700 font-medium',
  Normal: 'text-slate-600',
};

export const OrdersView: React.FC<OrdersViewProps> = ({
  orders,
  entries,
  quickFilter,
  onQuickFilterChange,
  stageFilter,
  onStageFilterChange,
  onOpenNewOrder,
  onEditOrder,
  onDeleteOrder,
  onOpenTransfer,
  onOpenHistory,
  onOpenNewEntryForOrder,
  onEditOrderEntries,
  onQuickFinalizeOrder,
  onOpenArchived,
  onOpenImport,
}) => {
  const [search, setSearch] = useState('');
  const [mode, setMode] = useState<'table' | 'board'>('table');
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  const today = formatDateISO();

  const counts = useMemo(() => {
    const active = orders.filter((o) => o.status !== 'Finalizada');
    return {
      all: active.length,
      active: active.length,
      urgent: active.filter((o) => o.priority === 'Urgente').length,
      overdue: active.filter((o) => o.dueDate && o.dueDate < today).length,
      done: orders.filter((o) => o.status === 'Finalizada').length,
    };
  }, [orders, today]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders
      .filter((o) => {
        if (quickFilter !== 'done' && o.status === 'Finalizada') return false;
        if (quickFilter === 'urgent' && o.priority !== 'Urgente') return false;
        if (quickFilter === 'overdue' && (!o.dueDate || o.dueDate >= today)) return false;
        if (quickFilter === 'done' && o.status !== 'Finalizada') return false;
        if (stageFilter && o.stage !== stageFilter) return false;
        if (!q) return true;
        return (
          o.op.toLowerCase().includes(q) ||
          (o.salesOrder ?? '').toLowerCase().includes(q) ||
          (o.salesOrderItem ?? '').toLowerCase().includes(q) ||
          (o.customerPurchaseOrder ?? '').toLowerCase().includes(q) ||
          (o.contact ?? '').toLowerCase().includes(q) ||
          (o.salesperson ?? '').toLowerCase().includes(q) ||
          (o.salesOrderStatus ?? '').toLowerCase().includes(q) ||
          (o.client ?? '').toLowerCase().includes(q) ||
          (o.productCode ?? '').toLowerCase().includes(q) ||
          o.product.toLowerCase().includes(q) ||
          o.stage.toLowerCase().includes(q) ||
          o.machine.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => compareOpAsc(a.op, b.op));
  }, [orders, quickFilter, stageFilter, search, today]);

  const producedMap = useMemo(() => {
    const map = new Map<number, number>();
    for (const o of orders) {
      map.set(o.id, getOrderProducedTotal(o.id, entries));
    }
    return map;
  }, [orders, entries]);

  const entryCountMap = useMemo(() => {
    const map = new Map<number, number>();
    for (const e of entries) {
      map.set(e.orderId, (map.get(e.orderId) ?? 0) + 1);
    }
    return map;
  }, [entries]);

  const handleExportCSV = () => {
    const fmtMoney = (v?: number) =>
      typeof v === 'number' && Number.isFinite(v) ? v.toFixed(2).replace('.', ',') : '';
    downloadCSV(
      `ordens_producao_${today}.csv`,
      [
        'Ordens relacionadas (OP)',
        'Pedido de venda',
        'Item do pedido de venda',
        'Pedido de compra do cliente',
        'Contato do pedido de venda',
        'Vendedor do pedido de venda',
        'Status do pedido de venda',
        'Razão social do cliente',
        'Código do produto',
        'Descrição do produto',
        'Quantidade pedida',
        'Unidade de medida',
        'Quantidade produzida',
        'Prioridade',
        'Setor atual',
        'Máquina',
        'Data de emissão',
        'Data de entrega',
        'Preço unitário',
        'Valor total do item',
        'Status',
        'Finalizada em',
        'Observações',
      ],
      filtered.map((o) => [
        o.op,
        o.salesOrder ?? '',
        o.salesOrderItem ?? '',
        o.customerPurchaseOrder ?? '',
        o.contact ?? '',
        o.salesperson ?? '',
        o.salesOrderStatus ?? '',
        o.client ?? '',
        o.productCode ?? '',
        o.product,
        o.quantity,
        o.unit ?? '',
        producedMap.get(o.id) ?? 0,
        o.priority,
        o.stage,
        o.machine || '',
        o.issueDate ? formatDateBR(o.issueDate) : '',
        o.dueDate ? formatDateBR(o.dueDate) : '',
        fmtMoney(o.unitPrice),
        fmtMoney(o.totalValue),
        o.status,
        o.status === 'Finalizada' ? formatDateTimeBR(o.completedAt || o.updatedAt) : '',
        o.notes,
      ])
    );
  };

  const filterButtons: { id: OrderQuickFilter; label: string; count: number }[] = [
    { id: 'active', label: 'Em andamento', count: counts.active },
    { id: 'urgent', label: 'Urgentes', count: counts.urgent },
    { id: 'overdue', label: 'Atrasadas', count: counts.overdue },
  ];

  const stagesWithItems = STAGES.filter((s) => filtered.some((o) => o.stage === s));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-slate-900">Ordens de produção</h2>
          <p className="mt-0.5 text-sm text-slate-500 tabular-nums">
            {counts.active} em andamento · {counts.urgent} urgentes · {counts.overdue} atrasadas · {counts.done} arquivadas
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onOpenArchived && (
            <button
              type="button"
              onClick={onOpenArchived}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
            >
              <Archive className="h-4 w-4 text-slate-500" />
              Arquivadas ({counts.done})
            </button>
          )}
          {onOpenImport && (
            <button
              type="button"
              onClick={onOpenImport}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
            >
              <Upload className="h-4 w-4" />
              Importar dados
            </button>
          )}
          <button
            type="button"
            onClick={handleExportCSV}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            Exportar CSV
          </button>
          <button
            type="button"
            onClick={onOpenNewOrder}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Nova OP
          </button>
        </div>
      </div>

      {/* Controls toolbar */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
          {filterButtons.map((btn) => (
            <button
              key={btn.id}
              type="button"
              onClick={() => onQuickFilterChange(btn.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                quickFilter === btn.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {btn.label} <span className="ml-1 font-mono text-[11px] text-slate-400 tabular-nums">{btn.count}</span>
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
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
            />
          </div>

          <select
            value={stageFilter}
            onChange={(e) => onStageFilterChange(e.target.value)}
            aria-label="Filtrar por setor"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
          >
            <option value="">Todos os setores</option>
            {STAGES.map((stage) => (
              <option key={stage} value={stage}>
                {stage}
              </option>
            ))}
          </select>

          <div className="flex items-center rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setMode('table')}
              aria-label="Visualizar em tabela"
              className={`rounded-md p-1.5 transition-colors ${
                mode === 'table' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <List className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setMode('board')}
              aria-label="Visualizar em quadro por setor"
              className={`rounded-md p-1.5 transition-colors ${
                mode === 'board' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <LayoutGrid className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Content */}
      {filtered.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-14 text-center">
          <p className="text-sm font-medium text-slate-900">Nenhuma ordem encontrada para os filtros selecionados</p>
          <p className="mt-1 text-sm text-slate-500">Ajuste a busca, troque o setor ou cadastre uma nova OP.</p>
          {(stageFilter || search || quickFilter !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                onStageFilterChange('');
                onQuickFilterChange('all');
              }}
              className="mt-4 rounded-lg border border-slate-200 px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Limpar filtros
            </button>
          )}
        </div>
      ) : mode === 'table' ? (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="app-scroll max-h-[calc(100dvh-235px)] overflow-auto">
            <table className="table-sticky-frame w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500">
                  <th className="px-4 py-3">OP</th>
                  <th className="px-4 py-3">Pedido de venda</th>
                  <th className="px-4 py-3">Cliente</th>
                  <th className="px-4 py-3">Produto</th>
                  <th className="px-4 py-3 text-right">Progresso</th>
                  <th className="px-4 py-3">Prioridade</th>
                  <th className="px-4 py-3">Setor atual</th>
                  <th className="px-4 py-3">Máquina</th>
                  <th className="px-4 py-3">Prazo</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((o) => {
                  const produced = producedMap.get(o.id) ?? 0;
                  const pct = o.quantity > 0 ? (produced / o.quantity) * 100 : 0;
                  const barPct = Math.min(100, pct);
                  const remaining = Math.max(0, o.quantity - produced);
                  const isOverdue = o.status !== 'Finalizada' && Boolean(o.dueDate) && o.dueDate < today;
                  const confirmingDelete = confirmDeleteId === o.id;

                  return (
                    <tr key={o.id} className="transition-colors hover:bg-slate-50/90">
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap tabular-nums">
                        {o.op}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-700 whitespace-nowrap tabular-nums">
                        <div>
                          {o.salesOrder || '—'}
                          {o.salesOrderItem && (
                            <span className="ml-1 text-[11px] text-slate-400">#{o.salesOrderItem}</span>
                          )}
                        </div>
                        {o.customerPurchaseOrder && (
                          <div className="mt-0.5 text-[11px] font-normal text-slate-500">
                            OC: {o.customerPurchaseOrder}
                          </div>
                        )}
                      </td>
                      <td className="max-w-[200px] px-4 py-3 text-xs text-slate-700">
                        <div className="truncate font-medium" title={o.client || ''}>
                          {o.client || '—'}
                        </div>
                        {(o.contact || o.salesperson) && (
                          <div
                            className="truncate text-[11px] text-slate-500"
                            title={[o.contact, o.salesperson].filter(Boolean).join(' · ')}
                          >
                            {[o.contact, o.salesperson ? `Vend.: ${o.salesperson}` : '']
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                        )}
                      </td>
                      <td className="max-w-[260px] px-4 py-3">
                        <div className="truncate font-medium text-slate-900" title={o.product}>
                          {o.product}
                        </div>
                        {(o.productCode || o.unit || typeof o.totalValue === 'number') && (
                          <div className="truncate font-mono text-[11px] text-slate-500 tabular-nums">
                            {[
                              o.productCode ? `Cód. ${o.productCode}` : '',
                              o.unit || '',
                              typeof o.totalValue === 'number'
                                ? o.totalValue.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
                                : '',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                        )}
                        {o.notes && (
                          <div className="truncate text-xs text-slate-500" title={o.notes}>
                            {o.notes}
                          </div>
                        )}
                      </td>
                      <td className="min-w-[165px] px-4 py-3 whitespace-nowrap">
                        <div className="flex items-baseline justify-between gap-2 font-mono text-[11px] tabular-nums">
                          <span className={o.status === 'Finalizada' || pct >= 100 ? 'font-semibold text-emerald-700' : 'font-semibold text-slate-900'}>
                            {formatPercent(Math.min(999, pct))}
                          </span>
                          <span className="text-slate-500">
                            {formatNumber(produced)} / {formatNumber(o.quantity)}
                          </span>
                        </div>
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${barPct}%`,
                              backgroundColor: o.status === 'Finalizada' || pct >= 100 ? '#15803d' : '#1d4ed8',
                            }}
                          />
                        </div>
                        <div
                          className={`mt-1 text-[11px] tabular-nums ${
                            o.status === 'Finalizada'
                              ? 'text-emerald-700'
                              : remaining > 0
                                ? 'text-amber-700'
                                : 'text-emerald-700'
                          }`}
                        >
                          {o.status === 'Finalizada'
                            ? 'Concluída'
                            : remaining > 0
                              ? `Faltam ${formatNumber(remaining)} pçs`
                              : 'Meta atingida'}
                        </div>
                      </td>
                      <td className={`px-4 py-3 text-xs whitespace-nowrap ${PRIORITY_TEXT[o.priority]}`}>
                        {o.priority}
                      </td>
                      <td className="px-4 py-3 text-slate-700 whitespace-nowrap">{o.stage}</td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-600 whitespace-nowrap">
                        {o.machine || '—'}
                      </td>
                      <td
                        className={`px-4 py-3 font-mono text-xs whitespace-nowrap tabular-nums ${
                          isOverdue ? 'font-semibold text-red-700' : 'text-slate-600'
                        }`}
                      >
                        {o.dueDate ? formatDateBR(o.dueDate) : '—'}
                      </td>
                      <td
                        className={`px-4 py-3 text-xs font-medium whitespace-nowrap ${
                          o.status === 'Finalizada' ? 'text-emerald-700' : 'text-slate-700'
                        }`}
                      >
                        <div>{o.status}</div>
                        {o.status === 'Finalizada' && (
                          <div className="mt-0.5 font-mono text-[11px] font-normal text-slate-500 tabular-nums">
                            {formatDateTimeBR(o.completedAt || o.updatedAt)}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {confirmingDelete ? (
                          <div className="inline-flex items-center gap-1.5">
                            <span className="text-xs text-red-700">Excluir?</span>
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteOrder(o);
                                setConfirmDeleteId(null);
                              }}
                              className="rounded px-2 py-1 text-xs font-semibold text-white bg-red-600 hover:bg-red-700"
                            >
                              Sim
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100"
                            >
                              Não
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            {onQuickFinalizeOrder && o.status !== 'Finalizada' && (
                              <button
                                type="button"
                                onClick={() => onQuickFinalizeOrder(o)}
                                title="Finalizar e arquivar OP com data/hora atual"
                                className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-emerald-50 hover:text-emerald-700"
                              >
                                <CheckCircle2 className="h-4 w-4" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onOpenTransfer(o)}
                              title="Transferir etapa"
                              className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-blue-700"
                            >
                              <ArrowRightLeft className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenNewEntryForOrder(o.id)}
                              title="Lançar apontamento nesta OP"
                              className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-emerald-700"
                            >
                              <ClipboardPlus className="h-4 w-4" />
                            </button>
                            {(entryCountMap.get(o.id) ?? 0) > 0 && (
                              <button
                                type="button"
                                onClick={() => onEditOrderEntries(o)}
                                title="Editar quantidades apontadas"
                                className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-blue-50 hover:text-blue-700"
                              >
                                <SlidersHorizontal className="h-4 w-4" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onOpenHistory(o)}
                              title="Ver histórico"
                              className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
                            >
                              <History className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onEditOrder(o)}
                              title="Editar OP"
                              className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(o.id)}
                              title="Excluir OP"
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
      ) : (
        <div className="app-scroll flex max-h-[calc(100dvh-225px)] gap-3 overflow-auto pb-2">
          {stagesWithItems.map((stage) => {
            const items = filtered.filter((o) => o.stage === stage);
            return (
              <div
                key={stage}
                className="flex w-72 shrink-0 flex-col rounded-xl border border-slate-200 bg-slate-100/70"
              >
                <div className="flex items-center justify-between border-b border-slate-200 px-3.5 py-2.5">
                  <span className="truncate text-xs font-semibold text-slate-800">{stage}</span>
                  <span className="font-mono text-xs text-slate-500 tabular-nums">{items.length}</span>
                </div>
                <div className="flex flex-col gap-2.5 p-2.5">
                  {items.map((o) => {
                    const produced = producedMap.get(o.id) ?? 0;
                    const pct = o.quantity > 0 ? (produced / o.quantity) * 100 : 0;
                    const barPct = Math.min(100, pct);
                    const remaining = Math.max(0, o.quantity - produced);
                    const isOverdue = o.status !== 'Finalizada' && Boolean(o.dueDate) && o.dueDate < today;
                    return (
                      <div
                        key={o.id}
                        className="rounded-lg border border-slate-200 bg-white p-3 transition-colors hover:border-slate-300"
                      >
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                            {o.op}
                            {o.salesOrder && (
                              <span className="ml-1.5 font-normal text-[11px] text-slate-500">
                                · {o.salesOrder}
                              </span>
                            )}
                          </span>
                          <span className={`text-xs ${PRIORITY_TEXT[o.priority]}`}>{o.priority}</span>
                        </div>
                        <p className="mt-1 text-sm font-medium text-slate-800 leading-snug">{o.product}</p>
                        <div className="mt-1 text-xs text-slate-500">
                          {o.client ? (
                            <>
                              <span className="font-medium text-slate-700">{o.client}</span>
                              <span aria-hidden="true"> · </span>
                            </>
                          ) : null}
                          {o.machine || 'Sem máquina'}
                        </div>
                        <div className="mt-2">
                          <div className="flex items-baseline justify-between gap-2 font-mono text-[11px] tabular-nums">
                            <span className="font-semibold text-slate-900">
                              {formatPercent(Math.min(999, pct))}
                            </span>
                            <span className={o.status === 'Finalizada' || remaining === 0 ? 'font-medium text-emerald-700' : 'font-medium text-amber-700'}>
                              {o.status === 'Finalizada'
                                ? 'Concluída'
                                : remaining > 0
                                  ? `Faltam ${formatNumber(remaining)} pçs`
                                  : 'Meta atingida'}
                            </span>
                          </div>
                          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${barPct}%`,
                                backgroundColor: o.status === 'Finalizada' || pct >= 100 ? '#15803d' : '#2563eb',
                              }}
                            />
                          </div>
                          <div className="mt-1 font-mono text-[11px] text-slate-500 tabular-nums">
                            {formatNumber(produced)} / {formatNumber(o.quantity)} pçs
                          </div>
                        </div>
                        {o.status === 'Finalizada' ? (
                          <div className="mt-1 font-mono text-[11px] text-emerald-700 tabular-nums">
                            Finalizada em: {formatDateTimeBR(o.completedAt || o.updatedAt)}
                          </div>
                        ) : (
                          o.dueDate && (
                            <div
                              className={`mt-1 font-mono text-xs tabular-nums ${
                                isOverdue ? 'font-semibold text-red-700' : 'text-slate-500'
                              }`}
                            >
                              Prazo: {formatDateBR(o.dueDate)}
                            </div>
                          )
                        )}
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2">
                          {onQuickFinalizeOrder && o.status !== 'Finalizada' && (
                            <button
                              type="button"
                              onClick={() => onQuickFinalizeOrder(o)}
                              className="text-xs font-medium text-emerald-700 hover:text-emerald-900"
                            >
                              Finalizar
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onOpenTransfer(o)}
                            className="text-xs font-medium text-blue-700 hover:text-blue-900"
                          >
                            Transferir
                          </button>
                          {(entryCountMap.get(o.id) ?? 0) > 0 && (
                            <button
                              type="button"
                              onClick={() => onEditOrderEntries(o)}
                              className="text-xs font-medium text-slate-700 hover:text-blue-800"
                            >
                              Editar qtd.
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onOpenHistory(o)}
                            className="text-xs text-slate-500 hover:text-slate-900"
                          >
                            Histórico
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
