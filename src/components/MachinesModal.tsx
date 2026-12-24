import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { Modal } from './Modal';
import { MachineRecord } from '../types/production';

interface MachinesModalProps {
  open: boolean;
  onClose: () => void;
  machines: MachineRecord[];
  onAddMachine: (name: string) => boolean;
  onToggleMachine: (id: number) => void;
}

export const MachinesModal: React.FC<MachinesModalProps> = ({
  open,
  onClose,
  machines,
  onAddMachine,
  onToggleMachine,
}) => {
  const [name, setName] = useState('');
  const [error, setError] = useState('');

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = name.trim();
    if (!clean) {
      setError('Informe o nome da máquina.');
      return;
    }
    const ok = onAddMachine(clean);
    if (!ok) {
      setError('Já existe uma máquina cadastrada com esse nome.');
      return;
    }
    setName('');
    setError('');
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Cadastro de máquinas"
      subtitle="Ative, desative ou adicione máquinas disponíveis nos formulários e análises de carga."
      maxWidth="md"
    >
      <form onSubmit={handleAdd} className="mb-4 flex gap-2">
        <input
          type="text"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setError('');
          }}
          placeholder="Ex.: Paralelo 13 ou Prensa 80T"
          className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
        />
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800 whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          Adicionar
        </button>
      </form>
      {error && <p className="mb-3 text-xs text-red-700">{error}</p>}

      <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
        {machines.map((m) => (
          <label
            key={m.id}
            className="flex cursor-pointer items-center justify-between px-3.5 py-2.5 text-sm transition-colors hover:bg-slate-50"
          >
            <span className={m.active ? 'font-medium text-slate-900' : 'text-slate-400 line-through'}>
              {m.name}
            </span>
            <input
              type="checkbox"
              checked={m.active}
              onChange={() => onToggleMachine(m.id)}
              className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
            />
          </label>
        ))}
      </div>
    </Modal>
  );
};
