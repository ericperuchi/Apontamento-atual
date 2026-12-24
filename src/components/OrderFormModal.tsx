import React, { useEffect, useState } from 'react';
import { Modal } from './Modal';
import { Order, PRIORITIES, Priority } from '../types/production';
import { formatDateBR, parseLocaleNumber } from '../lib/format';

interface OrderFormModalProps {
  open: boolean;
  onClose: () => void;
  editingOrder: Order | null;
  existingOps: string[];
  existingClients?: string[];
  machines: string[];
  onSave: (payload: {
    op: string;
    salesOrder: string;
    client: string;
    product: string;
    quantity: number;
    priority: Priority;
    machine: string;
    dueDate: string;
    notes: string;
  }) => void;
}

export const OrderFormModal: React.FC<OrderFormModalProps> = ({
  open,
  onClose,
  editingOrder,
  existingOps,
  existingClients = [],
  machines,
  onSave,
}) => {
  const [op, setOp] = useState('');
  const [salesOrder, setSalesOrder] = useState('');
  const [client, setClient] = useState('');
  const [product, setProduct] = useState('');
  const [qty, setQty] = useState('');
  const [priority, setPriority] = useState<Priority>('Normal');
  const [machine, setMachine] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    if (editingOrder) {
      setOp(editingOrder.op);
      setSalesOrder(editingOrder.salesOrder ?? '');
      setClient(editingOrder.client ?? '');
      setProduct(editingOrder.product);
      setQty(String(editingOrder.quantity));
      setPriority(editingOrder.priority);
      setMachine(editingOrder.machine ?? '');
      setDueDate(editingOrder.dueDate);
      setNotes(editingOrder.notes);
    } else {
      setOp('');
      setSalesOrder('');
      setClient('');
      setProduct('');
      setQty('');
      setPriority('Normal');
      setMachine('');
      setDueDate('');
      setNotes('');
    }
    setError('');
  }, [open, editingOrder]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanOp = op.trim();
    const cleanClient = client.trim();
    const cleanProduct = product.trim();
    const parsedQty = parseLocaleNumber(qty);

    if (!cleanOp || !cleanProduct || !Number.isFinite(parsedQty) || parsedQty <= 0) {
      setError('Informe OP, produto e quantidade maior que zero.');
      return;
    }

    const duplicate = existingOps.some(
      (existing) =>
        existing.toLowerCase() === cleanOp.toLowerCase() &&
        (!editingOrder || existing.toLowerCase() !== editingOrder.op.toLowerCase())
    );
    if (duplicate) {
      setError('Já existe uma OP cadastrada com esse número.');
      return;
    }

    onSave({
      op: cleanOp,
      salesOrder: salesOrder.trim(),
      client: cleanClient,
      product: cleanProduct,
      quantity: parsedQty,
      priority,
      machine: machine.trim(),
      dueDate,
      notes: notes.trim(),
    });
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingOrder ? `Editar ${editingOrder.op}` : 'Nova ordem de produção'}
      subtitle={
        editingOrder
          ? 'Atualize os dados principais da ordem.'
          : 'A OP será iniciada automaticamente no setor Liberação de produção.'
      }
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
            <label htmlFor="op-code" className="mb-1 block text-xs font-medium text-slate-700">
              Número da OP *
            </label>
            <input
              id="op-code"
              type="text"
              value={op}
              onChange={(e) => setOp(e.target.value)}
              placeholder="Ex.: OP-2050"
              autoFocus
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="op-priority" className="mb-1 block text-xs font-medium text-slate-700">
              Prioridade
            </label>
            <select
              id="op-priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value as Priority)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
            >
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="op-sales-order" className="mb-1 block text-xs font-medium text-slate-700">
              Pedido de venda
            </label>
            <input
              id="op-sales-order"
              type="text"
              value={salesOrder}
              onChange={(e) => setSalesOrder(e.target.value)}
              placeholder="Ex.: PV-8840"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="op-client" className="mb-1 block text-xs font-medium text-slate-700">
              Cliente
            </label>
            <input
              id="op-client"
              type="text"
              list="op-clients-list"
              value={client}
              onChange={(e) => setClient(e.target.value)}
              placeholder="Nome do cliente ou empresa"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
            />
            {existingClients.length > 0 && (
              <datalist id="op-clients-list">
                {existingClients.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            )}
          </div>
        </div>

        <div>
          <label htmlFor="op-product" className="mb-1 block text-xs font-medium text-slate-700">
            Produto / descrição *
          </label>
          <input
            id="op-product"
            type="text"
            value={product}
            onChange={(e) => setProduct(e.target.value)}
            placeholder="Ex.: Chapa perfurada inox 304 1200x2000"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="op-qty" className="mb-1 block text-xs font-medium text-slate-700">
              Quantidade programada *
            </label>
            <input
              id="op-qty"
              type="text"
              inputMode="decimal"
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              placeholder="Ex.: 250"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="op-due" className="mb-1 block text-xs font-medium text-slate-700">
              Prazo de entrega (opcional)
            </label>
            <input
              id="op-due"
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label htmlFor="op-machine" className="mb-1 block text-xs font-medium text-slate-700">
            Máquina (opcional)
          </label>
          <select
            id="op-machine"
            value={machine}
            onChange={(e) => setMachine(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
          >
            <option value="">Sem máquina definida</option>
            {machine && !machines.includes(machine) && (
              <option value={machine}>{machine}</option>
            )}
            {machines.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="op-notes" className="mb-1 block text-xs font-medium text-slate-700">
            Observações
          </label>
          <textarea
            id="op-notes"
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Instruções técnicas, material ou observações de embarque..."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
          />
        </div>

        {editingOrder &&
          (editingOrder.salesOrderItem ||
            editingOrder.customerPurchaseOrder ||
            editingOrder.contact ||
            editingOrder.salesperson ||
            editingOrder.salesOrderStatus ||
            editingOrder.productCode ||
            editingOrder.unit ||
            editingOrder.issueDate ||
            typeof editingOrder.unitPrice === 'number' ||
            typeof editingOrder.totalValue === 'number') && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3">
              <div className="mb-2 text-[11px] font-semibold text-slate-600">
                Dados importados do pedido de venda
              </div>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                {editingOrder.salesOrderItem && (
                  <div>
                    <dt className="text-[11px] text-slate-500">Item do PV</dt>
                    <dd className="font-mono text-slate-800">{editingOrder.salesOrderItem}</dd>
                  </div>
                )}
                {editingOrder.customerPurchaseOrder && (
                  <div>
                    <dt className="text-[11px] text-slate-500">Pedido de compra (cliente)</dt>
                    <dd className="font-mono text-slate-800">{editingOrder.customerPurchaseOrder}</dd>
                  </div>
                )}
                {editingOrder.productCode && (
                  <div>
                    <dt className="text-[11px] text-slate-500">Código do produto</dt>
                    <dd className="font-mono text-slate-800">{editingOrder.productCode}</dd>
                  </div>
                )}
                {editingOrder.unit && (
                  <div>
                    <dt className="text-[11px] text-slate-500">Unidade de medida</dt>
                    <dd className="text-slate-800">{editingOrder.unit}</dd>
                  </div>
                )}
                {editingOrder.contact && (
                  <div>
                    <dt className="text-[11px] text-slate-500">Contato</dt>
                    <dd className="text-slate-800">{editingOrder.contact}</dd>
                  </div>
                )}
                {editingOrder.salesperson && (
                  <div>
                    <dt className="text-[11px] text-slate-500">Vendedor</dt>
                    <dd className="text-slate-800">{editingOrder.salesperson}</dd>
                  </div>
                )}
                {editingOrder.salesOrderStatus && (
                  <div>
                    <dt className="text-[11px] text-slate-500">Status do pedido</dt>
                    <dd className="text-slate-800">{editingOrder.salesOrderStatus}</dd>
                  </div>
                )}
                {editingOrder.issueDate && (
                  <div>
                    <dt className="text-[11px] text-slate-500">Data de emissão</dt>
                    <dd className="font-mono text-slate-800 tabular-nums">
                      {formatDateBR(editingOrder.issueDate)}
                    </dd>
                  </div>
                )}
                {typeof editingOrder.unitPrice === 'number' && (
                  <div>
                    <dt className="text-[11px] text-slate-500">Preço unitário</dt>
                    <dd className="font-mono text-slate-800 tabular-nums">
                      {editingOrder.unitPrice.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                    </dd>
                  </div>
                )}
                {typeof editingOrder.totalValue === 'number' && (
                  <div>
                    <dt className="text-[11px] text-slate-500">Valor total do item</dt>
                    <dd className="font-mono font-semibold text-slate-900 tabular-nums">
                      {editingOrder.totalValue.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                    </dd>
                  </div>
                )}
              </dl>
            </div>
          )}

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
            {editingOrder ? 'Salvar alterações' : 'Salvar OP'}
          </button>
        </div>
      </form>
    </Modal>
  );
};
