import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Plus, Trash2 } from 'lucide-react';
import { Modal } from './Modal';
import {
  DEFAULT_SCHEDULE,
  EntryStopItem,
  Order,
  ProductionEntry,
  Shift,
  STOP_REASONS,
  WorkSchedule,
} from '../types/production';
import {
  computeLunchOverlapMinutes,
  formatMinutesAsHHMM,
  getEntryHours,
} from '../lib/calculations';
import {
  compareOpAsc,
  formatDateISO,
  formatDateTimeBR,
  formatHours,
  formatNumber,
  formatPercent,
  formatStamp,
  fromDatetimeLocalValue,
  parseLocaleNumber,
  toDatetimeLocalValue,
} from '../lib/format';

interface EntryFormModalProps {
  open: boolean;
  onClose: () => void;
  orders: Order[];
  entries: ProductionEntry[];
  machines: string[];
  schedule?: WorkSchedule;
  initialOrderId?: number;
  editingEntry: ProductionEntry | null;
  onSave: (payload: Omit<ProductionEntry, 'id' | 'createdAt'>) => void;
  onFinalizeTask: (payload: {
    orderId: number;
    entryPayload: Omit<ProductionEntry, 'id' | 'createdAt'>;
    addedRemaining: number;
    previousTotal: number;
    finalTotal: number;
  }) => void;
  onEditOrderEntries?: (order: Order) => void;
}

export const EntryFormModal: React.FC<EntryFormModalProps> = ({
  open,
  onClose,
  orders,
  entries,
  machines,
  schedule = DEFAULT_SCHEDULE,
  initialOrderId,
  editingEntry,
  onSave,
  onFinalizeTask,
  onEditOrderEntries,
}) => {
  const [orderId, setOrderId] = useState<string>('');
  const [machine, setMachine] = useState('');
  const [shift, setShift] = useState<Shift>('Turno único');
  const [startLocal, setStartLocal] = useState('');
  const [endLocal, setEndLocal] = useState('');
  const [produced, setProduced] = useState('');
  const [rejected, setRejected] = useState('0');
  const [deductLunch, setDeductLunch] = useState(true);
  const [overtimeMin, setOvertimeMin] = useState('0');
  const [overtimeOutsideRange, setOvertimeOutsideRange] = useState(true);
  const [stops, setStops] = useState<EntryStopItem[]>([]);
  const [newStopReason, setNewStopReason] = useState<string>(STOP_REASONS[0]);
  const [newStopHours, setNewStopHours] = useState('');
  const [newStopMinutes, setNewStopMinutes] = useState('');
  const [targetHour, setTargetHour] = useState('');
  const [notes, setNotes] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<'all' | 'open' | 'done'>('all');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    if (editingEntry) {
      setOrderId(String(editingEntry.orderId));
      setMachine(editingEntry.machine);
      setShift('Turno único');
      setStartLocal(toDatetimeLocalValue(editingEntry.startAt));
      setEndLocal(toDatetimeLocalValue(editingEntry.endAt));
      setProduced(String(editingEntry.produced));
      setRejected(String(editingEntry.rejected));
      const overlap = computeLunchOverlapMinutes(editingEntry.startAt, editingEntry.endAt, schedule);
      setDeductLunch(
        typeof editingEntry.lunchDeductedMin === 'number'
          ? editingEntry.lunchDeductedMin > 0 || overlap === 0
          : overlap > 0
      );
      setOvertimeMin(String(editingEntry.overtimeMin ?? 0));
      setOvertimeOutsideRange(editingEntry.overtimeOutsideRange !== false);
      if (editingEntry.stops && editingEntry.stops.length > 0) {
        setStops(editingEntry.stops);
      } else if (editingEntry.downtimeMin > 0) {
        setStops([
          {
            id: `legacy-${editingEntry.id}`,
            reason: editingEntry.stopReason || 'Parada apontada',
            minutes: editingEntry.downtimeMin,
          },
        ]);
      } else {
        setStops([]);
      }
      setTargetHour(editingEntry.targetHour ? String(editingEntry.targetHour) : '');
      setNotes(editingEntry.notes);
    } else {
      const selectedOrder =
        orders.find((o) => o.id === initialOrderId) ??
        orders.find((o) => o.status !== 'Finalizada') ??
        orders[0];
      setOrderId(selectedOrder ? String(selectedOrder.id) : '');
      setMachine(selectedOrder?.machine || '');
      setShift('Turno único');
      const todayISO = formatDateISO();
      setStartLocal(`${todayISO}T${schedule.workStart}`);
      setEndLocal(`${todayISO}T${schedule.workEnd}`);
      setProduced('');
      setRejected('0');
      setDeductLunch(true);
      setOvertimeMin('0');
      setOvertimeOutsideRange(true);
      setStops([]);
      setTargetHour('');
      setNotes('');
    }
    setOrderStatusFilter('all');
    setNewStopReason(STOP_REASONS[0]);
    setNewStopHours('');
    setNewStopMinutes('');
    setError('');
  }, [open, editingEntry, initialOrderId, orders, machines, schedule]);

  const applyPeriodPreset = (startHHMM: string, endHHMM: string) => {
    const baseDate = (startLocal || formatDateISO()).slice(0, 10);
    setStartLocal(`${baseDate}T${startHHMM}`);
    setEndLocal(`${baseDate}T${endHHMM}`);
  };

  const addStop = () => {
    const hrs = newStopHours.trim() === '' ? 0 : parseLocaleNumber(newStopHours);
    const mins = newStopMinutes.trim() === '' ? 0 : parseLocaleNumber(newStopMinutes);
    const total = Number.isFinite(hrs) && Number.isFinite(mins) && hrs >= 0 && mins >= 0 ? hrs * 60 + mins : NaN;
    if (!Number.isFinite(total) || total <= 0) {
      setError('Informe a duração da parada em horas e minutos maior que zero.');
      return;
    }
    setStops((prev) => [
      ...prev,
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        reason: newStopReason,
        minutes: total,
      },
    ]);
    setNewStopHours('');
    setNewStopMinutes('');
    setError('');
  };

  const removeStop = (id: string) => {
    setStops((prev) => prev.filter((s) => s.id !== id));
  };

  const adjustOvertime = (delta: number) => {
    const current = parseLocaleNumber(overtimeMin || '0');
    const safeCurrent = Number.isFinite(current) ? current : 0;
    const nextVal = delta === 0 ? 0 : Math.max(0, safeCurrent + delta);
    setOvertimeMin(String(nextVal));
  };

  const preview = useMemo(() => {
    const startAt = fromDatetimeLocalValue(startLocal);
    const endAt = fromDatetimeLocalValue(endLocal);
    const lunchOverlap = computeLunchOverlapMinutes(startAt, endAt, schedule);
    const lunchDeductedMin = deductLunch ? lunchOverlap : 0;
    const totalStopsMin = stops.reduce((s, item) => s + item.minutes, 0);
    const pendingH = newStopHours.trim() === '' ? 0 : parseLocaleNumber(newStopHours);
    const pendingM = newStopMinutes.trim() === '' ? 0 : parseLocaleNumber(newStopMinutes);
    const pendingStopMin =
      Number.isFinite(pendingH) && Number.isFinite(pendingM) && pendingH >= 0 && pendingM >= 0
        ? pendingH * 60 + pendingM
        : 0;
    const downtimeMin = totalStopsMin + (pendingStopMin > 0 ? pendingStopMin : 0);
    const ot = parseLocaleNumber(overtimeMin || '0');
    const safeOt = Number.isFinite(ot) && ot > 0 ? ot : 0;
    const prod = parseLocaleNumber(produced || '0');
    const target = parseLocaleNumber(targetHour || '0');

    const hours = getEntryHours({
      startAt,
      endAt,
      downtimeMin,
      lunchDeductedMin,
      overtimeMin: safeOt,
      overtimeOutsideRange,
    });
    const expected = Number.isFinite(target) && target > 0 ? target * hours.productiveHours : 0;
    const eff = expected > 0 && Number.isFinite(prod) && prod >= 0 ? (prod / expected) * 100 : 0;

    return {
      ...hours,
      lunchOverlap,
      lunchDeductedMin,
      downtimeMin,
      safeOt,
      expected,
      eff,
    };
  }, [
    startLocal,
    endLocal,
    deductLunch,
    stops,
    newStopHours,
    newStopMinutes,
    overtimeMin,
    overtimeOutsideRange,
    produced,
    targetHour,
    schedule,
  ]);

  const { openOrders, doneOrders } = useMemo(() => {
    const sorted = [...orders].sort((a, b) => compareOpAsc(a.op, b.op));
    return {
      openOrders: sorted.filter((o) => o.status !== 'Finalizada'),
      doneOrders: sorted.filter((o) => o.status === 'Finalizada'),
    };
  }, [orders]);

  const handleOrderStatusFilterChange = (nextFilter: 'all' | 'open' | 'done') => {
    setOrderStatusFilter(nextFilter);
    const pool =
      nextFilter === 'open'
        ? openOrders
        : nextFilter === 'done'
          ? doneOrders
          : [...openOrders, ...doneOrders].sort((a, b) => compareOpAsc(a.op, b.op));
    if (pool.length > 0 && !pool.some((o) => o.id === Number(orderId))) {
      setOrderId(String(pool[0].id));
      if (!editingEntry) setMachine(pool[0].machine || '');
    }
  };

  const selectedOrder = useMemo(
    () => orders.find((o) => o.id === Number(orderId)) ?? null,
    [orders, orderId]
  );

  const orderProgress = useMemo(() => {
    if (!selectedOrder) return null;
    const previousTotal = entries.reduce((sum, item) => {
      if (item.orderId !== selectedOrder.id) return sum;
      if (editingEntry && item.id === editingEntry.id) return sum;
      return sum + item.produced;
    }, 0);
    const parsedProd = parseLocaleNumber(produced || '0');
    const currentTyped = Number.isFinite(parsedProd) && parsedProd > 0 ? parsedProd : 0;
    const projectedTotal = previousTotal + currentTyped;
    const programmed = selectedOrder.quantity;
    const remaining = Math.max(0, programmed - projectedTotal);
    const remainingBeforeThis = Math.max(0, programmed - previousTotal);
    const prevPct = programmed > 0 ? Math.min(100, (previousTotal / programmed) * 100) : 0;
    const totalPct = programmed > 0 ? (projectedTotal / programmed) * 100 : 0;
    const barTotalPct = Math.min(100, totalPct);
    const currBarPct = Math.max(0, barTotalPct - prevPct);
    const exceededBy = projectedTotal > programmed ? projectedTotal - programmed : 0;
    return {
      programmed,
      previousTotal,
      currentTyped,
      projectedTotal,
      remaining,
      remainingBeforeThis,
      prevPct,
      currBarPct,
      totalPct,
      barTotalPct,
      exceededBy,
    };
  }, [selectedOrder, entries, editingEntry, produced]);

  const buildValidatedPayload = (
    overrideProduced?: number
  ): Omit<ProductionEntry, 'id' | 'createdAt'> | null => {
    if (!orderId) {
      setError('Cadastre ou selecione uma OP antes de apontar.');
      return null;
    }
    if (!machine.trim()) {
      setError('Selecione a máquina antes de salvar o apontamento.');
      return null;
    }
    const startAt = fromDatetimeLocalValue(startLocal);
    const endAt = fromDatetimeLocalValue(endLocal);
    const prod =
      typeof overrideProduced === 'number' ? overrideProduced : parseLocaleNumber(produced);
    const rej = parseLocaleNumber(rejected || '0');
    const ot = parseLocaleNumber(overtimeMin || '0');
    const target = parseLocaleNumber(targetHour || '0');

    // Include stop typed in inputs even if user forgot to click "+ Parada"
    const finalStops = [...stops];
    if (newStopHours.trim() !== '' || newStopMinutes.trim() !== '') {
      const pendingH = newStopHours.trim() === '' ? 0 : parseLocaleNumber(newStopHours);
      const pendingM = newStopMinutes.trim() === '' ? 0 : parseLocaleNumber(newStopMinutes);
      const pendingStopMin =
        Number.isFinite(pendingH) && Number.isFinite(pendingM) && pendingH >= 0 && pendingM >= 0
          ? pendingH * 60 + pendingM
          : NaN;
      if (!Number.isFinite(pendingStopMin) || pendingStopMin <= 0) {
        setError('Duração da parada inválida.');
        return null;
      }
      finalStops.push({
        id: `${Date.now()}-pending`,
        reason: newStopReason,
        minutes: pendingStopMin,
      });
    }

    const totalStopsMin = finalStops.reduce((s, item) => s + item.minutes, 0);
    const lunchOverlap = computeLunchOverlapMinutes(startAt, endAt, schedule);
    const lunchDeductedMin = deductLunch ? lunchOverlap : 0;

    const grossMin = getEntryHours({ startAt, endAt, downtimeMin: 0 }).grossHours * 60;
    const totalAvailableMin = grossMin + (overtimeOutsideRange && Number.isFinite(ot) ? ot : 0);

    if (!startAt || !endAt || grossMin <= 0) {
      setError('A data/hora final deve ser posterior à inicial.');
      return null;
    }
    if (!Number.isFinite(prod) || prod < 0 || !Number.isFinite(rej) || rej < 0) {
      setError('Informe quantidades produzida e rejeitada válidas.');
      return null;
    }
    if (!Number.isFinite(ot) || ot < 0) {
      setError('A hora extra não pode ser negativa.');
      return null;
    }
    if (lunchDeductedMin + totalStopsMin >= totalAvailableMin) {
      setError('A soma de almoço e paradas deve ser menor que o total de horas do registro.');
      return null;
    }
    if (!Number.isFinite(target) || target < 0) {
      setError('A meta por hora não pode ser negativa.');
      return null;
    }

    const stopReasonSummary = finalStops
      .map((s) => `${s.reason} (${formatMinutesAsHHMM(s.minutes)})`)
      .join(', ');

    return {
      orderId: Number(orderId),
      machine,
      operator: editingEntry?.operator ?? '',
      shift,
      startAt,
      endAt,
      produced: prod,
      rejected: rej,
      downtimeMin: totalStopsMin,
      stopReason: stopReasonSummary,
      stops: finalStops,
      lunchDeductedMin,
      overtimeMin: ot,
      overtimeOutsideRange,
      targetHour: target,
      notes: notes.trim(),
    };
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const payload = buildValidatedPayload();
    if (!payload) return;
    onSave(payload);
    onClose();
  };

  const handleFinalizeClick = () => {
    if (!selectedOrder || !orderProgress) return;
    const autoRemaining = orderProgress.remainingBeforeThis;
    const payload = buildValidatedPayload(autoRemaining);
    if (!payload) return;
    const nowStamp = formatStamp();
    const safeStart = payload.startAt > nowStamp ? nowStamp : payload.startAt;
    const recalculatedLunch = deductLunch
      ? computeLunchOverlapMinutes(safeStart, nowStamp, schedule)
      : 0;
    onFinalizeTask({
      orderId: selectedOrder.id,
      entryPayload: {
        ...payload,
        startAt: safeStart,
        endAt: nowStamp,
        lunchDeductedMin: recalculatedLunch,
        notes: payload.notes
          ? `${payload.notes} · Tarefa finalizada`
          : autoRemaining > 0
            ? 'Tarefa finalizada (saldo restante somado automaticamente)'
            : 'Tarefa finalizada',
      },
      addedRemaining: autoRemaining,
      previousTotal: orderProgress.previousTotal,
      finalTotal: orderProgress.previousTotal + autoRemaining,
    });
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingEntry ? 'Editar apontamento' : 'Novo apontamento de produção'}
      subtitle={`Jornada padrão seg–sex: ${schedule.workStart}–${schedule.workEnd} · Almoço ${schedule.lunchStart}–${schedule.lunchEnd}`}
      maxWidth="2xl"
    >
      {orders.length === 0 ? (
        <div className="py-8 text-center text-sm text-slate-600">
          Nenhuma OP cadastrada ainda. Cadastre uma Ordem de Produção antes de lançar apontamentos.
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="entry-order" className="text-xs font-medium text-slate-700">
                  Ordem de produção *
                </label>
                <div
                  className="inline-flex items-center gap-0.5 rounded-lg bg-slate-100 p-0.5"
                  role="group"
                  aria-label="Filtrar ordens por situação"
                >
                  {(
                    [
                      ['all', `Todas (${orders.length})`],
                      ['open', `Em aberto (${openOrders.length})`],
                      ['done', `Finalizadas (${doneOrders.length})`],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => handleOrderStatusFilterChange(key)}
                      className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors whitespace-nowrap tabular-nums ${
                        orderStatusFilter === key
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <select
                id="entry-order"
                value={orderId}
                onChange={(e) => {
                  const id = e.target.value;
                  setOrderId(id);
                  const found = orders.find((o) => o.id === Number(id));
                  if (!editingEntry) setMachine(found?.machine || '');
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
              >
                {(orderStatusFilter === 'all' || orderStatusFilter === 'open') && openOrders.length > 0 && (
                  <optgroup label={`Em aberto (${openOrders.length})`}>
                    {openOrders.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.op}
                        {o.salesOrder ? ` · ${o.salesOrder}` : ''}
                        {o.client ? ` · ${o.client}` : ''} — {o.product}
                      </option>
                    ))}
                  </optgroup>
                )}
                {(orderStatusFilter === 'all' || orderStatusFilter === 'done') && doneOrders.length > 0 && (
                  <optgroup label={`Finalizadas (${doneOrders.length})`}>
                    {doneOrders.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.op}
                        {o.salesOrder ? ` · ${o.salesOrder}` : ''}
                        {o.client ? ` · ${o.client}` : ''} — {o.product} [Finalizada]
                      </option>
                    ))}
                  </optgroup>
                )}
                {((orderStatusFilter === 'open' && openOrders.length === 0) ||
                  (orderStatusFilter === 'done' && doneOrders.length === 0)) && (
                  <option value="" disabled>
                    {orderStatusFilter === 'open'
                      ? 'Nenhuma ordem em aberto'
                      : 'Nenhuma ordem finalizada'}
                  </option>
                )}
              </select>

              {selectedOrder && orderProgress && (
                <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                    <div className="font-medium text-slate-700">
                      Progresso da {selectedOrder.op}
                      <span className="ml-2 font-mono font-semibold text-slate-900 tabular-nums">
                        {formatPercent(Math.min(999, orderProgress.totalPct))}
                      </span>
                      <span
                        className={`ml-2 text-[11px] font-medium ${
                          selectedOrder.status === 'Finalizada' ? 'text-emerald-700' : 'text-blue-700'
                        }`}
                      >
                        {selectedOrder.status === 'Finalizada'
                          ? '· Finalizada'
                          : `· Em aberto (${selectedOrder.stage})`}
                      </span>
                    </div>
                    <div className="font-mono text-xs tabular-nums">
                      {orderProgress.remaining > 0 ? (
                        <span className="font-semibold text-amber-700">
                          Restam {formatNumber(orderProgress.remaining)} pçs
                        </span>
                      ) : orderProgress.exceededBy > 0 ? (
                        <span className="font-semibold text-emerald-700">
                          Meta atingida (+{formatNumber(orderProgress.exceededBy)} pçs)
                        </span>
                      ) : (
                        <span className="font-semibold text-emerald-700">
                          100% concluído
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-2 flex h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
                    <div
                      className="h-full bg-slate-500 transition-all"
                      style={{ width: `${orderProgress.prevPct}%` }}
                      title={`Já apontado: ${formatNumber(orderProgress.previousTotal)} pçs`}
                    />
                    <div
                      className={`h-full transition-all ${
                        orderProgress.totalPct >= 100 ? 'bg-emerald-600' : 'bg-blue-600'
                      }`}
                      style={{ width: `${orderProgress.currBarPct}%` }}
                      title={`Neste apontamento: ${formatNumber(orderProgress.currentTyped)} pçs`}
                    />
                  </div>

                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 tabular-nums">
                    <div>
                      Anterior: <strong className="font-mono text-slate-800">{formatNumber(orderProgress.previousTotal)}</strong>
                      {' · '}Neste: <strong className="font-mono text-blue-700">{formatNumber(orderProgress.currentTyped)}</strong>
                      {' · '}Total: <strong className="font-mono text-slate-900">{formatNumber(orderProgress.projectedTotal)} / {formatNumber(orderProgress.programmed)}</strong> pçs
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      {!editingEntry &&
                        onEditOrderEntries &&
                        entries.some((item) => item.orderId === selectedOrder.id) && (
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onEditOrderEntries(selectedOrder);
                            }}
                            className="font-medium text-slate-700 underline decoration-slate-300 underline-offset-2 hover:text-blue-800 hover:decoration-blue-400"
                          >
                            Editar anteriores
                          </button>
                        )}
                      {orderProgress.remainingBeforeThis > 0 && (
                        <button
                          type="button"
                          onClick={() => setProduced(String(orderProgress.remainingBeforeThis))}
                          className="font-medium text-blue-700 hover:text-blue-900"
                        >
                          Preencher saldo ({formatNumber(orderProgress.remainingBeforeThis)} pçs)
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div>
              <label htmlFor="entry-machine" className="mb-1 block text-xs font-medium text-slate-700">
                Máquina *
              </label>
              <select
                id="entry-machine"
                value={machine}
                onChange={(e) => setMachine(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
              >
                <option value="">Selecione a máquina...</option>
                {machines.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <span className="mb-1 block text-xs font-medium text-slate-700">
                Turno
              </span>
              <div className="flex h-[38px] items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-800">
                <span className="font-medium whitespace-nowrap">Turno único</span>
                <span className="truncate font-mono text-[11px] text-slate-500 tabular-nums">
                  {schedule.workStart}–{schedule.workEnd} · almoço {schedule.lunchStart}–{schedule.lunchEnd}
                </span>
              </div>
            </div>

            {/* Horários + atalhos */}
            <div className="sm:col-span-2">
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-700">Período trabalhado *</span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => applyPeriodPreset(schedule.workStart, schedule.lunchStart)}
                    className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  >
                    Manhã ({schedule.workStart}–{schedule.lunchStart})
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPeriodPreset(schedule.lunchEnd, schedule.workEnd)}
                    className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  >
                    Tarde ({schedule.lunchEnd}–{schedule.workEnd})
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPeriodPreset(schedule.workStart, schedule.workEnd)}
                    className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  >
                    Dia todo ({schedule.workStart}–{schedule.workEnd})
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <input
                  id="entry-start"
                  type="datetime-local"
                  aria-label="Início"
                  value={startLocal}
                  onChange={(e) => setStartLocal(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
                />
                <input
                  id="entry-end"
                  type="datetime-local"
                  aria-label="Fim"
                  value={endLocal}
                  onChange={(e) => setEndLocal(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
                />
              </div>

              {preview.lunchOverlap > 0 && (
                <label className="mt-2 inline-flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={deductLunch}
                    onChange={(e) => setDeductLunch(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                  />
                  <span>
                    Descontar almoço seg–sex ({schedule.lunchStart}–{schedule.lunchEnd}):{' '}
                    <strong className="font-mono tabular-nums">{preview.lunchOverlap} min</strong>
                  </span>
                </label>
              )}
            </div>

            {/* Hora extra editável */}
            <div className="sm:col-span-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="entry-overtime" className="text-xs font-semibold text-slate-800">
                  Hora extra (minutos){' '}
                  {preview.safeOt > 0 && (
                    <span className="ml-1 font-mono font-normal text-blue-700 tabular-nums">
                      = {formatMinutesAsHHMM(preview.safeOt)}
                    </span>
                  )}
                </label>
                <div className="flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    onClick={() => adjustOvertime(30)}
                    className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                  >
                    +30 min
                  </button>
                  <button
                    type="button"
                    onClick={() => adjustOvertime(60)}
                    className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                  >
                    +1 h
                  </button>
                  <button
                    type="button"
                    onClick={() => adjustOvertime(120)}
                    className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                  >
                    +2 h
                  </button>
                  <button
                    type="button"
                    onClick={() => adjustOvertime(0)}
                    className="rounded px-2 py-0.5 text-[11px] text-slate-500 hover:bg-slate-200/70 hover:text-slate-800"
                  >
                    Zerar
                  </button>
                </div>
              </div>
              <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
                <input
                  id="entry-overtime"
                  type="text"
                  inputMode="decimal"
                  value={overtimeMin}
                  onChange={(e) => setOvertimeMin(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-sm text-slate-900 tabular-nums sm:w-32 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
                />
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-600">
                  <input
                    type="checkbox"
                    checked={overtimeOutsideRange}
                    onChange={(e) => setOvertimeOutsideRange(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                  />
                  <span>Somar às horas produtivas (fora do horário início/fim)</span>
                </label>
              </div>
            </div>

            <div>
              <label htmlFor="entry-produced" className="mb-1 block text-xs font-medium text-slate-700">
                Quantidade produzida *
              </label>
              <input
                id="entry-produced"
                type="text"
                inputMode="decimal"
                value={produced}
                onChange={(e) => setProduced(e.target.value)}
                placeholder="Ex.: 120"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="entry-rejected" className="mb-1 block text-xs font-medium text-slate-700">
                Quantidade rejeitada / refugo
              </label>
              <input
                id="entry-rejected"
                type="text"
                inputMode="decimal"
                value={rejected}
                onChange={(e) => setRejected(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
              />
            </div>

            {/* Paradas de máquina inline */}
            <div className="sm:col-span-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-800">
                  Paradas de máquina
                </span>
                <span className="font-mono text-xs font-semibold text-slate-700 tabular-nums">
                  Total: {formatMinutesAsHHMM(preview.downtimeMin)}
                </span>
              </div>

              {stops.length > 0 && (
                <ul className="mb-2.5 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
                  {stops.map((s) => (
                    <li key={s.id} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                      <span className="text-slate-800">{s.reason}</span>
                      <div className="flex items-center gap-3">
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          {formatMinutesAsHHMM(s.minutes)}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeStop(s.id)}
                          aria-label="Remover parada"
                          className="text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              <div className="flex flex-col gap-2 sm:flex-row">
                <select
                  value={newStopReason}
                  onChange={(e) => setNewStopReason(e.target.value)}
                  aria-label="Motivo da parada"
                  className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
                >
                  {STOP_REASONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
                <div className="flex gap-2">
                  <div className="relative">
                    <input
                      type="text"
                      inputMode="numeric"
                      value={newStopHours}
                      onChange={(e) => setNewStopHours(e.target.value)}
                      placeholder="0"
                      aria-label="Horas de parada"
                      className="w-[74px] rounded-lg border border-slate-300 bg-white py-1.5 pr-6 pl-2.5 font-mono text-sm text-slate-900 tabular-nums focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
                    />
                    <span className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-[11px] text-slate-400">
                      h
                    </span>
                  </div>
                  <div className="relative">
                    <input
                      type="text"
                      inputMode="numeric"
                      value={newStopMinutes}
                      onChange={(e) => setNewStopMinutes(e.target.value)}
                      placeholder="00"
                      aria-label="Minutos de parada"
                      className="w-[82px] rounded-lg border border-slate-300 bg-white py-1.5 pr-8 pl-2.5 font-mono text-sm text-slate-900 tabular-nums focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
                    />
                    <span className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-[11px] text-slate-400">
                      min
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={addStop}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Parada
                  </button>
                </div>
              </div>
            </div>

            <div>
              <label htmlFor="entry-target" className="mb-1 block text-xs font-medium text-slate-700">
                Meta da máquina (peças/hora)
              </label>
              <input
                id="entry-target"
                type="text"
                inputMode="decimal"
                value={targetHour}
                onChange={(e) => setTargetHour(e.target.value)}
                placeholder="Ex.: 40"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="entry-notes" className="mb-1 block text-xs font-medium text-slate-700">
                Observações
              </label>
              <input
                id="entry-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Anotações opcionais sobre o lote"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
              />
            </div>
          </div>

          {/* Live calculation strip */}
          <div className="grid grid-cols-3 gap-3 rounded-lg bg-slate-100/80 px-4 py-3 text-xs sm:grid-cols-6">
            <div>
              <div className="text-slate-500">Período</div>
              <div className="mt-0.5 font-mono font-semibold text-slate-900 tabular-nums">
                {formatHours(preview.grossHours)}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Almoço</div>
              <div className="mt-0.5 font-mono font-semibold text-slate-700 tabular-nums">
                -{formatHours(preview.lunchHours)}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Paradas</div>
              <div className="mt-0.5 font-mono font-semibold text-red-700 tabular-nums">
                -{formatHours(preview.downtimeHours)}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Hora extra</div>
              <div className="mt-0.5 font-mono font-semibold text-blue-700 tabular-nums">
                +{formatHours(preview.overtimeHours)}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Hrs produtivas</div>
              <div className="mt-0.5 font-mono font-semibold text-slate-900 tabular-nums">
                {formatHours(preview.productiveHours)}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Eficiência</div>
              <div
                className={`mt-0.5 font-mono font-semibold tabular-nums ${
                  preview.expected === 0
                    ? 'text-slate-400'
                    : preview.eff >= 95
                      ? 'text-emerald-700'
                      : preview.eff >= 80
                        ? 'text-amber-700'
                        : 'text-red-700'
                }`}
              >
                {preview.expected > 0 ? formatPercent(preview.eff) : 'Sem meta'}
              </div>
            </div>
          </div>

          <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              {selectedOrder && selectedOrder.status !== 'Finalizada' && orderProgress && (
                <button
                  type="button"
                  onClick={handleFinalizeClick}
                  title="Conclui a ordem com a data e hora atual"
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-emerald-800 sm:w-auto whitespace-nowrap"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Finalizar tarefa
                  {orderProgress.remainingBeforeThis > 0
                    ? ` (+${formatNumber(orderProgress.remainingBeforeThis)} pçs)`
                    : ''}
                </button>
              )}
              {selectedOrder && selectedOrder.status === 'Finalizada' && (
                <span className="text-xs font-medium text-emerald-700">
                  Finalizada em {formatDateTimeBR(selectedOrder.completedAt || selectedOrder.updatedAt)} · apontamento permitido
                </span>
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
              <button
                type="submit"
                className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
              >
                {editingEntry ? 'Salvar alterações' : 'Salvar apontamento'}
              </button>
            </div>
          </div>
        </form>
      )}
    </Modal>
  );
};
