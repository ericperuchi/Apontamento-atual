import React from 'react';
import { Modal } from './Modal';
import { HistoryEntry, Order } from '../types/production';
import { formatDateTimeBR } from '../lib/format';

interface HistoryModalProps {
  order: Order | null;
  history: HistoryEntry[];
  onClose: () => void;
}

export const HistoryModal: React.FC<HistoryModalProps> = ({ order, history, onClose }) => {
  if (!order) return null;

  const items = history
    .filter((h) => h.orderId === order.id)
    .sort((a, b) => b.id - a.id);

  return (
    <Modal
      open={Boolean(order)}
      onClose={onClose}
      title={`Histórico da ${order.op}`}
      subtitle={order.product}
      maxWidth="2xl"
    >
      {items.length === 0 ? (
        <div className="py-10 text-center text-sm text-slate-500">
          Nenhum evento registrado no histórico desta ordem.
        </div>
      ) : (
        <div className="divide-y divide-slate-100">
          {items.map((h) => (
            <div key={h.id} className="flex flex-col gap-1 py-3.5 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-900">{h.action}</div>
                <div className="mt-0.5 text-xs text-slate-600">
                  {h.fromStage ? `${h.fromStage} → ${h.toStage}` : `Início em ${h.toStage}`}
                  {h.machine ? ` · Máquina: ${h.machine}` : ''}
                  {h.operator ? ` · Operador: ${h.operator}` : ''}
                </div>
                {h.details && <div className="mt-1 text-xs text-slate-500">{h.details}</div>}
              </div>
              <div className="shrink-0 font-mono text-xs text-slate-500 tabular-nums">
                {formatDateTimeBR(h.createdAt)}
              </div>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
};
