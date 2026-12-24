import React, { useMemo, useState } from 'react';
import {
  Check,
  Cog,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  MachineRecord,
  MachineStop,
  Order,
  ProductionEntry,
} from '../types/production';
import { formatMinutesAsHHMM } from '../lib/calculations';
import { formatNumber } from '../lib/format';

interface MachinesViewProps {
  machines: MachineRecord[];
  orders: Order[];
  entries: ProductionEntry[];
  machineStops: MachineStop[];
  onAddMachine: (name: string) => boolean;
  onRenameMachine: (id: number, newName: string) => boolean;
  onToggleMachine: (id: number) => void;
  onDeleteMachine: (id: number) => void;
}

type StatusFilter = 'all' | 'active' | 'inactive';

interface MachineStats {
  activeOrders: number;
  totalOrders: number;
  remainingPieces: number;
  entryCount: number;
  stopCount: number;
  stopMinutes: number;
}

export const MachinesView: React.FC<MachinesViewProps> = ({
  machines,
  orders,
  entries,
  machineStops,
  onAddMachine,
  onRenameMachine,
  onToggleMachine,
  onDeleteMachine,
}) => {
  const [newName, setNewName] = useState('');
  const [addError, setAddError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingName, setEditingName] = useState('');
  const [editError, setEditError] = useState('');

  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  const producedByOrder = useMemo(() => {
    const map = new Map<number, number>();
    for (const e of entries) {
      map.set(e.orderId, (map.get(e.orderId) ?? 0) + e.produced);
    }
    return map;
  }, [entries]);

  const statsByMachine = useMemo(() => {
    const map = new Map<string, MachineStats>();
    const ensure = (key: string): MachineStats => {
      let s = map.get(key);
      if (!s) {
        s = {
          activeOrders: 0,
          totalOrders: 0,
          remainingPieces: 0,
          entryCount: 0,
          stopCount: 0,
          stopMinutes: 0,
        };
        map.set(key, s);
      }
      return s;
    };

    for (const o of orders) {
      const key = (o.machine ?? '').trim().toLowerCase();
      if (!key) continue;
      const s = ensure(key);
      s.totalOrders += 1;
      if (o.status !== 'Finalizada') {
        s.activeOrders += 1;
        const produced = producedByOrder.get(o.id) ?? 0;
        s.remainingPieces += Math.max(0, o.quantity - produced);
      }
    }

    for (const e of entries) {
      const key = (e.machine ?? '').trim().toLowerCase();
      if (!key) continue;
      const s = ensure(key);
      s.entryCount += 1;
      if (e.downtimeMin > 0) {
        s.stopMinutes += e.downtimeMin;
      }
    }

    for (const st of machineStops) {
      const key = (st.machine ?? '').trim().toLowerCase();
      if (!key) continue;
      const s = ensure(key);
      s.stopCount += 1;
      s.stopMinutes += st.durationMin;
    }

    return map;
  }, [orders, entries, machineStops, producedByOrder]);

  const summary = useMemo(() => {
    let active = 0;
    let inactive = 0;
    let withActiveOrders = 0;
    for (const m of machines) {
      if (m.active) active += 1;
      else inactive += 1;
      const st = statsByMachine.get(m.name.trim().toLowerCase());
      if (st && st.activeOrders > 0) withActiveOrders += 1;
    }
    return { total: machines.length, active, inactive, withActiveOrders };
  }, [machines, statsByMachine]);

  const filteredMachines = useMemo(() => {
    const q = search.trim().toLowerCase();
    return machines.filter((m) => {
      if (statusFilter === 'active' && !m.active) return false;
      if (statusFilter === 'inactive' && m.active) return false;
      if (q && !m.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [machines, search, statusFilter]);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newName.trim();
    if (!clean) {
      setAddError('Informe o nome da máquina.');
      return;
    }
    const ok = onAddMachine(clean);
    if (!ok) {
      setAddError('Já existe uma máquina cadastrada com esse nome.');
      return;
    }
    setNewName('');
    setAddError('');
  };

  const startEdit = (m: MachineRecord) => {
    setConfirmDeleteId(null);
    setEditingId(m.id);
    setEditingName(m.name);
    setEditError('');
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditingName('');
    setEditError('');
  };

  const submitEdit = (m: MachineRecord) => {
    const clean = editingName.trim();
    if (!clean) {
      setEditError('Informe um nome válido.');
      return;
    }
    if (clean === m.name) {
      cancelEdit();
      return;
    }
    const ok = onRenameMachine(m.id, clean);
    if (!ok) {
      setEditError('Já existe outra máquina com esse nome.');
      return;
    }
    cancelEdit();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-slate-900">
            Cadastro de máquinas
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">
            Adicione, renomeie, ative ou desative máquinas usadas nas OPs, apontamentos, paradas e relatórios de carga.
          </p>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="surface-card rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Total cadastradas</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
            {formatNumber(summary.total)}
          </p>
        </div>
        <div className="surface-card rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Ativas</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tracking-tight text-emerald-700 tabular-nums">
            {formatNumber(summary.active)}
          </p>
        </div>
        <div className="surface-card rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Inativas</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tracking-tight text-slate-500 tabular-nums">
            {formatNumber(summary.inactive)}
          </p>
        </div>
        <div className="surface-card rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Com OPs ativas</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tracking-tight text-blue-700 tabular-nums">
            {formatNumber(summary.withActiveOrders)}
          </p>
        </div>
      </div>

      {/* Add Machine Card */}
      <section className="surface-card rounded-xl p-4 sm:p-5">
        <form onSubmit={handleAdd} className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <label
              htmlFor="new-machine-name"
              className="mb-1.5 block text-xs font-medium text-slate-700"
            >
              Nova máquina
            </label>
            <input
              id="new-machine-name"
              type="text"
              value={newName}
              onChange={(e) => {
                setNewName(e.target.value);
                if (addError) setAddError('');
              }}
              placeholder="Ex.: Paralelo 13, Prensa 80T, Torno CNC 2"
              className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-gradient-to-b from-blue-600 to-blue-700 px-4 py-2 text-sm font-medium text-white shadow-sm shadow-blue-900/15 transition-all hover:from-blue-500 hover:to-blue-600 whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            Adicionar máquina
          </button>
        </form>
        {addError && <p className="mt-2 text-xs text-red-700">{addError}</p>}
      </section>

      {/* Search, Filter & Table */}
      <section className="surface-card overflow-hidden rounded-xl">
        <div className="flex flex-col gap-3 border-b border-slate-200/80 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="relative flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar máquina..."
              aria-label="Buscar máquina"
              className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            {(
              [
                { id: 'all', label: `Todas (${summary.total})` },
                { id: 'active', label: `Ativas (${summary.active})` },
                { id: 'inactive', label: `Inativas (${summary.inactive})` },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setStatusFilter(opt.id)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  statusFilter === opt.id
                    ? 'bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.06)]'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {filteredMachines.length === 0 ? (
          <div className="px-5 py-12 text-center">
            <Cog className="mx-auto mb-2 h-6 w-6 text-slate-300" />
            <p className="text-sm font-medium text-slate-700">
              Nenhuma máquina encontrada
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              {search || statusFilter !== 'all'
                ? 'Ajuste a busca ou o filtro de status para ver outras máquinas.'
                : 'Use o campo acima para cadastrar a primeira máquina.'}
            </p>
          </div>
        ) : (
          <div className="app-scroll max-h-[calc(100dvh-290px)] overflow-auto">
            <table className="table-sticky-frame w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500">
                  <th className="px-5 py-2.5">Máquina</th>
                  <th className="px-3 py-2.5 text-right">OPs ativas</th>
                  <th className="px-3 py-2.5 text-right">Peças faltantes</th>
                  <th className="px-3 py-2.5 text-right">Apontamentos</th>
                  <th className="px-3 py-2.5 text-right">Paradas</th>
                  <th className="px-4 py-2.5 text-center">Status</th>
                  <th className="px-5 py-2.5 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredMachines.map((m) => {
                  const st = statsByMachine.get(m.name.trim().toLowerCase()) ?? {
                    activeOrders: 0,
                    totalOrders: 0,
                    remainingPieces: 0,
                    entryCount: 0,
                    stopCount: 0,
                    stopMinutes: 0,
                  };
                  const isEditing = editingId === m.id;
                  const isConfirmingDelete = confirmDeleteId === m.id;
                  const hasHistory =
                    st.totalOrders > 0 || st.entryCount > 0 || st.stopCount > 0;

                  return (
                    <React.Fragment key={m.id}>
                      <tr className="transition-colors hover:bg-slate-50/80">
                        <td className="px-5 py-2.5">
                          {isEditing ? (
                            <div className="flex flex-col gap-1">
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="text"
                                  value={editingName}
                                  autoFocus
                                  onChange={(e) => {
                                    setEditingName(e.target.value);
                                    if (editError) setEditError('');
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      submitEdit(m);
                                    } else if (e.key === 'Escape') {
                                      cancelEdit();
                                    }
                                  }}
                                  aria-label={`Novo nome para ${m.name}`}
                                  className="w-full max-w-[260px] rounded-md border border-blue-500 bg-white px-2.5 py-1 text-sm text-slate-900 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() => submitEdit(m)}
                                  aria-label="Salvar nome"
                                  className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-blue-600 text-white hover:bg-blue-700"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={cancelEdit}
                                  aria-label="Cancelar edição"
                                  className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </div>
                              {editError && (
                                <span className="text-xs text-red-700">{editError}</span>
                              )}
                            </div>
                          ) : (
                            <span
                              className={`font-medium whitespace-nowrap ${
                                m.active ? 'text-slate-900' : 'text-slate-400 line-through'
                              }`}
                            >
                              {m.name}
                            </span>
                          )}
                        </td>

                        <td
                          className={`px-3 py-2.5 text-right font-mono text-xs tabular-nums whitespace-nowrap ${
                            st.activeOrders > 0
                              ? 'font-semibold text-blue-700'
                              : 'text-slate-400'
                          }`}
                        >
                          {st.activeOrders > 0 ? formatNumber(st.activeOrders) : '—'}
                        </td>

                        <td
                          className={`px-3 py-2.5 text-right font-mono text-xs tabular-nums whitespace-nowrap ${
                            st.remainingPieces > 0
                              ? 'text-slate-800'
                              : 'text-slate-400'
                          }`}
                        >
                          {st.remainingPieces > 0
                            ? `${formatNumber(st.remainingPieces)} pçs`
                            : '—'}
                        </td>

                        <td className="px-3 py-2.5 text-right font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                          {st.entryCount > 0 ? formatNumber(st.entryCount) : '—'}
                        </td>

                        <td
                          className={`px-3 py-2.5 text-right font-mono text-xs tabular-nums whitespace-nowrap ${
                            st.stopMinutes > 0 ? 'text-red-700' : 'text-slate-400'
                          }`}
                        >
                          {st.stopMinutes > 0
                            ? formatMinutesAsHHMM(st.stopMinutes)
                            : '—'}
                        </td>

                        <td className="px-4 py-2.5 text-center whitespace-nowrap">
                          <button
                            type="button"
                            role="switch"
                            aria-checked={m.active}
                            aria-label={`${m.active ? 'Desativar' : 'Ativar'} ${m.name}`}
                            onClick={() => onToggleMachine(m.id)}
                            className={`inline-flex items-center gap-2 text-xs font-medium transition-colors ${
                              m.active ? 'text-emerald-700' : 'text-slate-500'
                            }`}
                          >
                            <span
                              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                                m.active ? 'bg-emerald-600' : 'bg-slate-300'
                              }`}
                            >
                              <span
                                className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-transform ${
                                  m.active ? 'translate-x-[18px]' : 'translate-x-1'
                                }`}
                              />
                            </span>
                            <span>{m.active ? 'Ativa' : 'Inativa'}</span>
                          </button>
                        </td>

                        <td className="px-5 py-2.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => startEdit(m)}
                              title="Renomear máquina"
                              aria-label={`Renomear ${m.name}`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(null);
                                setConfirmDeleteId(isConfirmingDelete ? null : m.id);
                              }}
                              title="Excluir máquina"
                              aria-label={`Excluir ${m.name}`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-red-50 hover:text-red-700"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>

                      {isConfirmingDelete && (
                        <tr className="bg-red-50/70">
                          <td colSpan={7} className="px-5 py-3">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <p className="text-xs text-red-900">
                                {hasHistory ? (
                                  <>
                                    <strong>{m.name}</strong> possui registros vinculados ({formatNumber(st.totalOrders)} OPs, {formatNumber(st.entryCount)} apontamentos). Desativá-la preserva o histórico nos formulários. Deseja remover mesmo assim da lista de cadastro?
                                  </>
                                ) : (
                                  <>
                                    Confirmar exclusão de <strong>{m.name}</strong>?
                                  </>
                                )}
                              </p>
                              <div className="flex items-center gap-2">
                                {hasHistory && m.active && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onToggleMachine(m.id);
                                      setConfirmDeleteId(null);
                                    }}
                                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                                  >
                                    Apenas desativar
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    onDeleteMachine(m.id);
                                    setConfirmDeleteId(null);
                                  }}
                                  className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700 whitespace-nowrap"
                                >
                                  Excluir
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 whitespace-nowrap"
                                >
                                  Cancelar
                                </button>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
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
