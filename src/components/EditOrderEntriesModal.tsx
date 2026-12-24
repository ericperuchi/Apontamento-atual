import React, { useEffect, useMemo, useState } from 'react';
import { ClipboardPlus, SlidersHorizontal, Trash2 } from 'lucide-react';
import { Modal } from './Modal';
import { Order, ProductionEntry } from '../types/production';
import {
  formatDateTimeBR,
  formatNumber,
  formatPercent,
  parseLocaleNumber,
} from '../lib/format';

interface EntryQtyDraft {
  produced: string;
  rejected: string;
}

interface EditOrderEntriesModalProps {
  order: Order | null;
  entries: ProductionEntry[];
  onClose: () => void;
  onSaveQuantities: (
    orderId: number,
    updates: { id: number; produced: number; rejected: number }[]
  ) => void;
  onOpenFullEditEntry: (entry: ProductionEntry) => void;
  onOpenNewEntry: (orderId: number) => void;
  onDeleteEntry: (entry: ProductionEntry) => void;
}

export const EditOrderEntriesModal: React.FC<EditOrderEntriesModalProps> = ({
  order,
  entries,
  onClose,
  onSaveQuantities,
  onOpenFullEditEntry,
  onOpenNewEntry,
  onDeleteEntry,
}) => {
  const [drafts, setDrafts] = useState<Record<number, EntryQtyDraft>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [error, setError] = useState('');

  const orderEntries = useMemo(() => {
    if (!order) return [];
    return entries
      .filter((e) => e.orderId === order.id)
      .sort((a, b) => b.startAt.localeCompare(a.startAt) || b.id - a.id);
  }, [order, entries]);

  useEffect(() => {
    if (!order) return;
    const initial: Record<number, EntryQtyDraft> = {};
    for (const e of orderEntries) {
      initial[e.id] = {
        produced: String(e.produced),
        rejected: String(e.rejected),
      };
    }
    setDrafts(initial);
    setConfirmDeleteId(null);
    setError('');
  }, [order, orderEntries]);

  const summary = useMemo(() => {
    if (!order) {
      return {
        originalTotal: 0,
        newTotal: 0,
        delta: 0,
        remaining: 0,
        pct: 0,
        barPct: 0,
        changedCount: 0,
        hasInvalid: false,
      };
    }

    let originalTotal = 0;
    let newTotal = 0;
    let changedCount = 0;
    let hasInvalid = false;

    for (const e of orderEntries) {
      originalTotal += e.produced;
      const d = drafts[e.id];
      const p = parseLocaleNumber(d ? d.produced : String(e.produced));
      const r = parseLocaleNumber(d ? d.rejected : String(e.rejected));

      if (!Number.isFinite(p) || p < 0 || !Number.isFinite(r) || r < 0) {
        hasInvalid = true;
        newTotal += e.produced;
      } else {
        newTotal += p;
        if (p !== e.produced || r !== e.rejected) changedCount += 1;
      }
    }

    const delta = newTotal - originalTotal;
    const remaining = Math.max(0, order.quantity - newTotal);
    const pct = order.quantity > 0 ? (newTotal / order.quantity) * 100 : 0;
    const barPct = Math.min(100, pct);

    return { originalTotal, newTotal, delta, remaining, pct, barPct, changedCount, hasInvalid };
  }, [order, orderEntries, drafts]);

  if (!order) return null;

  const updateDraft = (entryId: number, field: keyof EntryQtyDraft, value: string) => {
    setDrafts((prev) => ({
      ...prev,
      [entryId]: {
        produced: prev[entryId]?.produced ?? '0',
        rejected: prev[entryId]?.rejected ?? '0',
        [field]: value,
      },
    }));
    setError('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const updates: { id: number; produced: number; rejected: number }[] = [];

    for (const entry of orderEntries) {
      const d = drafts[entry.id];
      const p = parseLocaleNumber(d ? d.produced : String(entry.produced));
      const r = parseLocaleNumber(d ? d.rejected : String(entry.rejected));
      if (!Number.isFinite(p) || p < 0 || !Number.isFinite(r) || r < 0) {
        setError('Informe quantidades válidas (maiores ou iguais a zero) em todos os apontamentos.');
        return;
      }
      if (p !== entry.produced || r !== entry.rejected) {
        updates.push({ id: entry.id, produced: p, rejected: r });
      }
    }

    if (updates.length === 0) {
      onClose();
      return;
    }

    onSaveQuantities(order.id, updates);
    onClose();
  };

  return (
    <Modal
      open={Boolean(order)}
      onClose={onClose}
      title={`Editar quantidades · ${order.op}`}
      subtitle={[order.salesOrder, order.client, order.product, order.stage].filter(Boolean).join(' · ')}
      maxWidth="2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
            {error}
          </div>
        )}

        {/* Live OP Progress Summary */}
        <div className="rounded-xl bg-slate-50 px-4 py-3.5 ring-1 ring-slate-200/80">
          <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
            <div className="font-medium text-slate-700">
              Total acumulado na OP
              <span className="ml-2 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                {formatPercent(Math.min(999, summary.pct))}
              </span>
              {summary.delta !== 0 && (
                <span
                  className={`ml-2 font-mono font-semibold tabular-nums ${
                    summary.delta > 0 ? 'text-blue-700' : 'text-amber-700'
                  }`}
                >
                  ({summary.delta > 0 ? '+' : ''}
                  {formatNumber(summary.delta)} pçs)
                </span>
              )}
            </div>
            <div
              className={`font-mono text-xs font-semibold tabular-nums ${
                summary.remaining > 0 ? 'text-amber-700' : 'text-emerald-700'
              }`}
            >
              {summary.remaining > 0
                ? `Faltam ${formatNumber(summary.remaining)} pçs`
                : 'Meta atingida'}
            </div>
          </div>

          <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
            <div
              className="h-full rounded-full transition-all"
              style={{
                width: `${summary.barPct}%`,
                backgroundColor: summary.pct >= 100 ? '#15803d' : '#2563eb',
              }}
            />
          </div>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 tabular-nums">
            <span>
              Produzido:{' '}
              <strong className="font-mono text-slate-900">
                {formatNumber(summary.newTotal)}
              </strong>{' '}
              / {formatNumber(order.quantity)} pçs programadas
            </span>
            {summary.changedCount > 0 && (
              <span className="font-medium text-blue-700">
                {summary.changedCount} apontamento{summary.changedCount > 1 ? 's' : ''} alterado
                {summary.changedCount > 1 ? 's' : ''}
              </span>
            )}
          </div>
        </div>

        {/* Entries list */}
        {orderEntries.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 px-6 py-10 text-center">
            <p className="text-sm font-medium text-slate-900">
              Esta ordem ainda não possui apontamentos registrados
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Lance o primeiro apontamento para começar a controlar a quantidade produzida.
            </p>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenNewEntry(order.id);
              }}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
            >
              <ClipboardPlus className="h-4 w-4" />
              Lançar apontamento
            </button>
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500">
                    <th className="px-4 py-2.5">Data / Período</th>
                    <th className="px-3 py-2.5">Máquina / Turno</th>
                    <th className="px-3 py-2.5 text-right">Produzido (pçs)</th>
                    <th className="px-3 py-2.5 text-right">Refugo</th>
                    <th className="px-4 py-2.5 text-right">Opções</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {orderEntries.map((entry) => {
                    const draft = drafts[entry.id] ?? {
                      produced: String(entry.produced),
                      rejected: String(entry.rejected),
                    };
                    const pNum = parseLocaleNumber(draft.produced);
                    const rNum = parseLocaleNumber(draft.rejected);
                    const isChanged =
                      Number.isFinite(pNum) &&
                      Number.isFinite(rNum) &&
                      (pNum !== entry.produced || rNum !== entry.rejected);
                    const confirming = confirmDeleteId === entry.id;

                    return (
                      <tr
                        key={entry.id}
                        className={`transition-colors ${
                          isChanged ? 'bg-blue-50/40' : 'hover:bg-slate-50/70'
                        }`}
                      >
                        <td className="px-4 py-3 font-mono text-xs text-slate-700 whitespace-nowrap tabular-nums">
                          <div>{formatDateTimeBR(entry.startAt)}</div>
                          <div className="text-[11px] text-slate-400">
                            até {formatDateTimeBR(entry.endAt)}
                          </div>
                        </td>
                        <td className="px-3 py-3 text-xs whitespace-nowrap">
                          <div className="font-medium text-slate-800">{entry.machine}</div>
                          <div className="text-[11px] text-slate-500">{entry.shift}</div>
                        </td>
                        <td className="px-3 py-3 text-right">
                          <input
                            type="text"
                            inputMode="decimal"
                            aria-label={`Quantidade produzida em ${formatDateTimeBR(entry.startAt)}`}
                            value={draft.produced}
                            onChange={(e) => updateDraft(entry.id, 'produced', e.target.value)}
                            className={`w-24 rounded-lg border px-2.5 py-1.5 text-right font-mono text-sm font-semibold tabular-nums focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none ${
                              isChanged
                                ? 'border-blue-400 bg-white text-blue-900'
                                : 'border-slate-300 bg-white text-slate-900'
                            }`}
                          />
                        </td>
                        <td className="px-3 py-3 text-right">
                          <input
                            type="text"
                            inputMode="decimal"
                            aria-label={`Quantidade refugada em ${formatDateTimeBR(entry.startAt)}`}
                            value={draft.rejected}
                            onChange={(e) => updateDraft(entry.id, 'rejected', e.target.value)}
                            className="w-20 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-right font-mono text-sm text-slate-700 tabular-nums focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
                          />
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          {confirming ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteEntry(entry);
                                  setConfirmDeleteId(null);
                                }}
                                className="rounded bg-red-600 px-2 py-1 text-xs font-semibold text-white hover:bg-red-700"
                              >
                                Excluir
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
                                onClick={() => {
                                  onClose();
                                  onOpenFullEditEntry(entry);
                                }}
                                title="Editar horários, paradas e hora extra"
                                className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-blue-700"
                              >
                                <SlidersHorizontal className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(entry.id)}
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
        )}

        <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            {orderEntries.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenNewEntry(order.id);
                }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 hover:text-blue-900 whitespace-nowrap"
              >
                <ClipboardPlus className="h-3.5 w-3.5" />
                Novo apontamento nesta OP
              </button>
            )}
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            {orderEntries.length > 0 && (
              <button
                type="submit"
                disabled={summary.hasInvalid}
                className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Salvar quantidades
                {summary.changedCount > 0 ? ` (${summary.changedCount})` : ''}
              </button>
            )}
          </div>
        </div>
      </form>
    </Modal>
  );
};
