import React, { useEffect, useState } from 'react';
import { Modal } from './Modal';
import { Order, STAGES } from '../types/production';

interface TransferModalProps {
  order: Order | null;
  machines: string[];
  onClose: () => void;
  onConfirm: (orderId: number, stage: string, machine: string, operator: string, details: string) => void;
}

export const TransferModal: React.FC<TransferModalProps> = ({
  order,
  machines,
  onClose,
  onConfirm,
}) => {
  const [stage, setStage] = useState<string>(STAGES[0]);
  const [machine, setMachine] = useState('');
  const [details, setDetails] = useState('');

  useEffect(() => {
    if (!order) return;
    const idx = STAGES.indexOf(order.stage as (typeof STAGES)[number]);
    const nextIdx = idx >= 0 ? Math.min(idx + 1, STAGES.length - 1) : 0;
    setStage(STAGES[nextIdx]);
    setMachine(order.machine || '');
    setDetails('');
  }, [order]);

  if (!order) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onConfirm(order.id, stage, machine, '', details.trim());
    onClose();
  };

  return (
    <Modal
      open={Boolean(order)}
      onClose={onClose}
      title={`Transferir ${order.op}`}
      subtitle={[order.salesOrder, order.client, `Setor atual: ${order.stage}`, order.product].filter(Boolean).join(' · ')}
      maxWidth="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">

        <div>
          <label htmlFor="transfer-stage" className="mb-1 block text-xs font-medium text-slate-700">
            Próximo setor *
          </label>
          <select
            id="transfer-stage"
            value={stage}
            onChange={(e) => setStage(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
          >
            {STAGES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          {stage === 'Finalizada' && (
            <p className="mt-1.5 text-xs text-emerald-700">
              A OP será marcada como Finalizada com a data e hora atual e sairá da fila ativa.
            </p>
          )}
        </div>

        <div>
          <label htmlFor="transfer-machine" className="mb-1 block text-xs font-medium text-slate-700">
            Máquina de destino
          </label>
          <select
            id="transfer-machine"
            value={machine}
            onChange={(e) => setMachine(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
          >
            <option value="">Sem máquina definida</option>
            {machines.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="transfer-details" className="mb-1 block text-xs font-medium text-slate-700">
            Observação (opcional)
          </label>
          <input
            id="transfer-details"
            type="text"
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            placeholder="Ex.: Liberado após inspeção de qualidade"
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
            Confirmar transferência
          </button>
        </div>
      </form>
    </Modal>
  );
};
