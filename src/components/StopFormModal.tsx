import React, { useEffect, useState } from 'react';
import { Modal } from './Modal';
import { DEFAULT_SCHEDULE, MachineStop, Order, Shift, STOP_REASONS, WorkSchedule } from '../types/production';
import { compareOpAsc, formatDateISO, fromDatetimeLocalValue, parseLocaleNumber, toDatetimeLocalValue } from '../lib/format';
import { formatMinutesAsHHMM } from '../lib/calculations';

interface StopFormModalProps {
  open: boolean;
  onClose: () => void;
  orders: Order[];
  machines: string[];
  schedule?: WorkSchedule;
  editingStop: MachineStop | null;
  onSave: (payload: Omit<MachineStop, 'id' | 'createdAt'>) => void;
}

export const StopFormModal: React.FC<StopFormModalProps> = ({
  open,
  onClose,
  orders,
  machines,
  schedule = DEFAULT_SCHEDULE,
  editingStop,
  onSave,
}) => {
  const [machine, setMachine] = useState('');
  const [orderId, setOrderId] = useState('');
  const [shift, setShift] = useState<Shift>('Turno único');
  const [startLocal, setStartLocal] = useState('');
  const [durationHours, setDurationHours] = useState('0');
  const [durationMinutes, setDurationMinutes] = useState('30');
  const [reason, setReason] = useState<string>(STOP_REASONS[0]);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    if (editingStop) {
      setMachine(editingStop.machine);
      setOrderId(editingStop.orderId ? String(editingStop.orderId) : '');
      setShift('Turno único');
      setStartLocal(toDatetimeLocalValue(editingStop.startAt));
      const safeMin = Math.max(0, Math.round(editingStop.durationMin));
      setDurationHours(String(Math.floor(safeMin / 60)));
      setDurationMinutes(String(safeMin % 60));
      setReason(editingStop.reason);
      setNotes(editingStop.notes);
    } else {
      const now = new Date();
      const hh = String(now.getHours()).padStart(2, '0');
      const mm = String(now.getMinutes()).padStart(2, '0');
      setMachine(machines[0] || '');
      setOrderId('');
      setShift('Turno único');
      setStartLocal(`${formatDateISO(now)}T${hh}:${mm}`);
      setDurationHours('0');
      setDurationMinutes('30');
      setReason(STOP_REASONS[0]);
      setNotes('');
    }
    setError('');
  }, [open, editingStop, machines]);

  const parsedH = parseLocaleNumber(durationHours || '0');
  const parsedM = parseLocaleNumber(durationMinutes || '0');
  const parsedDur =
    Number.isFinite(parsedH) && Number.isFinite(parsedM) && parsedH >= 0 && parsedM >= 0
      ? parsedH * 60 + parsedM
      : NaN;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!machine) {
      setError('Selecione a máquina.');
      return;
    }
    if (!startLocal) {
      setError('Informe a data e hora da parada.');
      return;
    }
    if (!Number.isFinite(parsedDur) || parsedDur <= 0) {
      setError('Informe uma duração em horas e minutos maior que zero.');
      return;
    }
    onSave({
      machine,
      orderId: orderId ? Number(orderId) : null,
      shift,
      operator: editingStop?.operator ?? '',
      startAt: fromDatetimeLocalValue(startLocal),
      durationMin: parsedDur,
      reason,
      notes: notes.trim(),
    });
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingStop ? 'Editar parada de máquina' : 'Registrar parada de máquina'}
      subtitle="Anote paradas avulsas de manutenção, setup, falta de material ou ajuste."
      maxWidth="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="stop-machine" className="mb-1 block text-xs font-medium text-slate-700">
              Máquina *
            </label>
            <select
              id="stop-machine"
              value={machine}
              onChange={(e) => setMachine(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
            >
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
                {schedule.workStart}–{schedule.workEnd}
              </span>
            </div>
          </div>

          <div>
            <label htmlFor="stop-start" className="mb-1 block text-xs font-medium text-slate-700">
              Data e hora *
            </label>
            <input
              id="stop-start"
              type="datetime-local"
              value={startLocal}
              onChange={(e) => setStartLocal(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
            />
          </div>

          <div>
            <span className="mb-1 block text-xs font-medium text-slate-700">
              Duração (horas e minutos) *{' '}
              {Number.isFinite(parsedDur) && parsedDur > 0 && (
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  = {formatMinutesAsHHMM(parsedDur)}
                </span>
              )}
            </span>
            <div className="grid grid-cols-2 gap-2">
              <div className="relative">
                <input
                  id="stop-duration-h"
                  type="text"
                  inputMode="numeric"
                  aria-label="Horas de parada"
                  value={durationHours}
                  onChange={(e) => setDurationHours(e.target.value)}
                  placeholder="0"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 pr-8 font-mono text-sm text-slate-900 tabular-nums focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
                />
                <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs text-slate-400">
                  h
                </span>
              </div>
              <div className="relative">
                <input
                  id="stop-duration-m"
                  type="text"
                  inputMode="numeric"
                  aria-label="Minutos de parada"
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(e.target.value)}
                  placeholder="30"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 pr-10 font-mono text-sm text-slate-900 tabular-nums focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
                />
                <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs text-slate-400">
                  min
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {[15, 30, 45, 60, 90, 120].map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                setDurationHours(String(Math.floor(m / 60)));
                setDurationMinutes(String(m % 60));
              }}
              className="rounded border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-xs font-medium text-slate-700 hover:bg-slate-100 tabular-nums"
            >
              {formatMinutesAsHHMM(m)}
            </button>
          ))}
        </div>

        <div>
          <label htmlFor="stop-reason" className="mb-1 block text-xs font-medium text-slate-700">
            Motivo da parada *
          </label>
          <select
            id="stop-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
          >
            {STOP_REASONS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="stop-order" className="mb-1 block text-xs font-medium text-slate-700">
            OP relacionada (opcional)
          </label>
          <select
            id="stop-order"
            value={orderId}
            onChange={(e) => setOrderId(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
          >
            <option value="">Sem OP vinculada</option>
            {[...orders].sort((a, b) => compareOpAsc(a.op, b.op)).map((o) => (
              <option key={o.id} value={o.id}>
                {o.op} — {o.product}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="stop-notes" className="mb-1 block text-xs font-medium text-slate-700">
            Observações
          </label>
          <textarea
            id="stop-notes"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Detalhes do problema ou ação tomada..."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
          />
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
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
            {editingStop ? 'Salvar alterações' : 'Salvar parada'}
          </button>
        </div>
      </form>
    </Modal>
  );
};
