import React, { useMemo, useState } from 'react';
import {
  Archive,
  ClipboardPlus,
  Download,
  History,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { Order, ProductionEntry } from '../types/production';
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

interface ArchivedOrdersViewProps {
  orders: Order[];
  entries: ProductionEntry[];
  onReopenOrder: (order: Order) => void;
  onOpenNewEntryForOrder: (orderId: number) => void;
  onEditOrderEntries: (order: Order) => void;
  onOpenHistory: (order: Order) => void;
  onDeleteOrder: (order: Order) => void;
}

export const ArchivedOrdersView: React.FC<ArchivedOrdersViewProps> = ({
  orders,
  entries,
  onReopenOrder,
  onOpenNewEntryForOrder,
  onEditOrderEntries,
  onOpenHistory,
  onDeleteOrder,
}) => {
  const [search, setSearch] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  const archivedOrders = useMemo(
    () =>
      orders
        .filter((o) => o.status === 'Finalizada')
        .sort((a, b) => compareOpAsc(a.op, b.op)),
    [orders]
  );

  const producedMap = useMemo(() => {
    const map = new Map<number, number>();
    for (const o of archivedOrders) {
      map.set(o.id, getOrderProducedTotal(o.id, entries));
    }
    return map;
  }, [archivedOrders, entries]);

  const entryCountMap = useMemo(() => {
    const map = new Map<number, number>();
    for (const e of entries) {
      map.set(e.orderId, (map.get(e.orderId) ?? 0) + 1);
    }
    return map;
  }, [entries]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return archivedOrders;
    return archivedOrders.filter(
      (o) =>
        o.op.toLowerCase().includes(q) ||
        (o.salesOrder ?? '').toLowerCase().includes(q) ||
        (o.salesOrderItem ?? '').toLowerCase().includes(q) ||
        (o.customerPurchaseOrder ?? '').toLowerCase().includes(q) ||
        (o.client ?? '').toLowerCase().includes(q) ||
        (o.contact ?? '').toLowerCase().includes(q) ||
        (o.salesperson ?? '').toLowerCase().includes(q) ||
        (o.productCode ?? '').toLowerCase().includes(q) ||
        o.product.toLowerCase().includes(q) ||
        o.machine.toLowerCase().includes(q)
    );
  }, [archivedOrders, search]);

  const summary = useMemo(() => {
    let totalProduced = 0;
    const clients = new Set<string>();
    let lastCompleted = '';
    for (const o of archivedOrders) {
      totalProduced += producedMap.get(o.id) ?? 0;
      const c = (o.client ?? '').trim();
      if (c) clients.add(c.toLowerCase());
      const stamp = o.completedAt || o.updatedAt;
      if (stamp && stamp > lastCompleted) lastCompleted = stamp;
    }
    return {
      total: archivedOrders.length,
      totalProduced,
      clientsCount: clients.size,
      lastCompleted,
    };
  }, [archivedOrders, producedMap]);

  const handleExportCSV = () => {
    downloadCSV(
      `ordens_arquivadas_${formatDateISO()}.csv`,
      [
        'OP',
        'Pedido de venda',
        'Item PV',
        'Pedido de compra do cliente',
        'Cliente',
        'Código do produto',
        'Produto',
        'Unidade',
        'Programado',
        'Produzido',
        'Máquina',
        'Prazo',
        'Finalizada em',
        'Observações',
      ],
      filtered.map((o) => [
        o.op,
        o.salesOrder ?? '',
        o.salesOrderItem ?? '',
        o.customerPurchaseOrder ?? '',
        o.client ?? '',
        o.productCode ?? '',
        o.product,
        o.unit ?? '',
        o.quantity,
        producedMap.get(o.id) ?? 0,
        o.machine || '',
        o.dueDate ? formatDateBR(o.dueDate) : '',
        formatDateTimeBR(o.completedAt || o.updatedAt),
        o.notes,
      ])
    );
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-slate-900">
            Ordens arquivadas
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">
            Ordens concluídas ao atingir 100% da produção ou finalizadas manualmente, preservadas com data e hora de conclusão.
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportCSV}
          disabled={filtered.length === 0}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
        >
          <Download className="h-4 w-4" />
          Exportar CSV
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="surface-card rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Ordens arquivadas</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
            {formatNumber(summary.total)}
          </p>
        </div>
        <div className="surface-card rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Total produzido</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tracking-tight text-emerald-700 tabular-nums">
            {formatNumber(summary.totalProduced)}
          </p>
        </div>
        <div className="surface-card rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Clientes atendidos</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
            {formatNumber(summary.clientsCount)}
          </p>
        </div>
        <div className="surface-card rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Última conclusão</p>
          <p className="mt-2 font-mono text-sm font-semibold text-slate-800 tabular-nums">
            {summary.lastCompleted ? formatDateTimeBR(summary.lastCompleted) : '—'}
          </p>
        </div>
      </div>

      {/* Search & Table */}
      <section className="surface-card overflow-hidden rounded-xl">
        <div className="flex flex-col gap-3 border-b border-slate-200/80 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="relative flex-1 sm:max-w-sm">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar OP, pedido, cliente, produto..."
              aria-label="Buscar ordem arquivada"
              className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
            />
          </div>
          <span className="text-xs text-slate-500 tabular-nums">
            {formatNumber(filtered.length)} {filtered.length === 1 ? 'ordem exibida' : 'ordens exibidas'}
          </span>
        </div>

        {filtered.length === 0 ? (
          <div className="px-5 py-12 text-center">
            <Archive className="mx-auto mb-2 h-6 w-6 text-slate-300" />
            <p className="text-sm font-medium text-slate-700">
              {search ? 'Nenhuma ordem arquivada encontrada' : 'Nenhuma ordem arquivada ainda'}
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              {search
                ? 'Ajuste a busca para localizar outra ordem concluída.'
                : 'Assim que uma OP atingir 100% ou for finalizada, ela aparecerá aqui automaticamente.'}
            </p>
          </div>
        ) : (
          <div className="app-scroll max-h-[calc(100dvh-290px)] overflow-auto">
            <table className="table-sticky-frame w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500">
                  <th className="px-4 py-3">OP</th>
                  <th className="px-4 py-3">Pedido de venda</th>
                  <th className="px-4 py-3">Cliente</th>
                  <th className="px-4 py-3">Produto</th>
                  <th className="px-4 py-3">Conclusão</th>
                  <th className="px-4 py-3">Máquina</th>
                  <th className="px-4 py-3">Finalizada em</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((o) => {
                  const produced = producedMap.get(o.id) ?? 0;
                  const pct = o.quantity > 0 ? (produced / o.quantity) * 100 : 100;
                  const barPct = Math.min(100, pct);
                  const confirmingDelete = confirmDeleteId === o.id;
                  const unitLabel = o.unit || 'pçs';

                  return (
                    <tr key={o.id} className="transition-colors hover:bg-slate-50/80">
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
                          <div className="mt-0.5 text-[11px] text-slate-500">
                            OC: {o.customerPurchaseOrder}
                          </div>
                        )}
                      </td>
                      <td className="max-w-[200px] px-4 py-3 text-xs text-slate-700">
                        <div className="truncate font-medium" title={o.client || ''}>
                          {o.client || '—'}
                        </div>
                        {(o.contact || o.salesperson) && (
                          <div className="truncate text-[11px] text-slate-500">
                            {[o.contact, o.salesperson ? `Vend.: ${o.salesperson}` : '']
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                        )}
                      </td>
                      <td className="max-w-[250px] px-4 py-3">
                        <div className="truncate font-medium text-slate-900" title={o.product}>
                          {o.product}
                        </div>
                        {o.productCode && (
                          <div className="truncate font-mono text-[11px] text-slate-500">
                            Cód. {o.productCode}
                          </div>
                        )}
                      </td>
                      <td className="min-w-[160px] px-4 py-3 whitespace-nowrap">
                        <div className="flex items-baseline justify-between gap-2 font-mono text-[11px] tabular-nums">
                          <span className="font-semibold text-emerald-700">
                            {formatPercent(Math.min(999, pct))}
                          </span>
                          <span className="text-slate-500">
                            {formatNumber(produced)} / {formatNumber(o.quantity)} {unitLabel}
                          </span>
                        </div>
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-emerald-600"
                            style={{ width: `${barPct}%` }}
                          />
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-600 whitespace-nowrap">
                        {o.machine || '—'}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs font-medium text-emerald-700 whitespace-nowrap tabular-nums">
                        {formatDateTimeBR(o.completedAt || o.updatedAt)}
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
                              className="rounded bg-red-600 px-2 py-1 text-xs font-semibold text-white hover:bg-red-700"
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
                            <button
                              type="button"
                              onClick={() => onOpenNewEntryForOrder(o.id)}
                              title="Apontar produção nesta OP finalizada"
                              className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-emerald-50 hover:text-emerald-700"
                            >
                              <ClipboardPlus className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onReopenOrder(o)}
                              title="Reabrir ordem para produção"
                              className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-blue-50 hover:text-blue-700"
                            >
                              <RotateCcw className="h-4 w-4" />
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
        )}
      </section>
    </div>
  );
};
