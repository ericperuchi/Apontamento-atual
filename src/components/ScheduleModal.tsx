import React, { useEffect, useState } from 'react';
import { Modal } from './Modal';
import { DEFAULT_SCHEDULE, WorkSchedule } from '../types/production';
import { getScheduleDailyMetrics } from '../lib/calculations';
import { formatHours } from '../lib/format';

interface ScheduleModalProps {
  open: boolean;
  onClose: () => void;
  schedule: WorkSchedule;
  onSave: (next: WorkSchedule) => void;
}

export const ScheduleModal: React.FC<ScheduleModalProps> = ({
  open,
  onClose,
  schedule,
  onSave,
}) => {
  const [draft, setDraft] = useState<WorkSchedule>(schedule);

  useEffect(() => {
    if (open) setDraft(schedule);
  }, [open, schedule]);

  const metrics = getScheduleDailyMetrics(draft);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(draft);
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Horário de trabalho"
      subtitle="Define a jornada padrão usada nos apontamentos, desconto automático de almoço e cálculo de carga."
      maxWidth="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label htmlFor="sch-start" className="mb-1 block text-xs font-medium text-slate-700">
              Início do expediente
            </label>
            <input
              id="sch-start"
              type="time"
              value={draft.workStart}
              onChange={(e) => setDraft({ ...draft, workStart: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="sch-end" className="mb-1 block text-xs font-medium text-slate-700">
              Fim do expediente
            </label>
            <input
              id="sch-end"
              type="time"
              value={draft.workEnd}
              onChange={(e) => setDraft({ ...draft, workEnd: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="sch-lstart" className="mb-1 block text-xs font-medium text-slate-700">
              Início do almoço
            </label>
            <input
              id="sch-lstart"
              type="time"
              value={draft.lunchStart}
              onChange={(e) => setDraft({ ...draft, lunchStart: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="sch-lend" className="mb-1 block text-xs font-medium text-slate-700">
              Fim do almoço
            </label>
            <input
              id="sch-lend"
              type="time"
              value={draft.lunchEnd}
              onChange={(e) => setDraft({ ...draft, lunchEnd: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
            />
          </div>
        </div>

        <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={draft.weekdaysOnly}
            onChange={(e) => setDraft({ ...draft, weekdaysOnly: e.target.checked })}
            className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
          />
          <span>Considerar apenas segunda a sexta-feira</span>
        </label>

        <div className="flex items-center justify-between rounded-lg bg-slate-50 px-4 py-3 text-xs text-slate-600 tabular-nums">
          <span>Intervalo de almoço: <strong className="font-mono text-slate-900">{metrics.lunchMinutes} min</strong></span>
          <span>Carga líquida diária: <strong className="font-mono text-slate-900">{metrics.label} ({formatHours(metrics.netHours)})</strong></span>
        </div>

        <div className="flex items-center justify-between border-t border-slate-100 pt-4">
          <button
            type="button"
            onClick={() => setDraft({ ...DEFAULT_SCHEDULE })}
            className="text-xs font-medium text-slate-500 hover:text-slate-800"
          >
            Restaurar 06:30–15:54
          </button>
          <div className="flex items-center gap-2">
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
              Salvar horário
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
};
