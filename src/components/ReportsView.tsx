import React, { useMemo, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  Legend,
} from 'recharts';
import { Download } from 'lucide-react';
import { DEFAULT_SCHEDULE, ProductionEntry, WorkSchedule } from '../types/production';
import {
  computeEfficiencyReport,
  computeEstimatedLoadPct,
  EfficiencyGroupBy,
  getScheduleDailyMetrics,
} from '../lib/calculations';
import {
  downloadCSV,
  formatDateISO,
  formatHours,
  formatNumber,
  formatPercent,
} from '../lib/format';

interface ReportsViewProps {
  entries: ProductionEntry[];
  schedule?: WorkSchedule;
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  entries,
  schedule = DEFAULT_SCHEDULE,
}) => {
  const [groupBy, setGroupBy] = useState<EfficiencyGroupBy>('machine');

  const schMetrics = useMemo(() => getScheduleDailyMetrics(schedule), [schedule]);
  const rows = useMemo(() => computeEfficiencyReport(entries, groupBy), [entries, groupBy]);

  const summary = useMemo(() => {
    let produced = 0;
    let rejected = 0;
    let productive = 0;
    let expected = 0;
    let downtime = 0;
    let overtime = 0;
    for (const r of rows) {
      produced += r.produced;
      rejected += r.rejected;
      productive += r.productiveHours;
      expected += r.expected;
      downtime += r.downtimeHours;
      overtime += r.overtimeHours;
    }
    const efficiency = expected > 0 ? (produced / expected) * 100 : 0;
    const load = computeEstimatedLoadPct(entries, schedule);
    return { produced, rejected, productive, expected, downtime, overtime, efficiency, load };
  }, [rows, entries, schedule]);

  const chartData = useMemo(() => {
    return rows.slice(0, 14).map((r) => ({
      name:
        groupBy === 'machine_shift'
          ? r.machine
          : groupBy === 'machine'
            ? r.machine
            : groupBy === 'shift'
              ? r.shift
              : r.operator,
      produced: Math.round(r.produced),
      expected: Math.round(r.expected),
      efficiency: Number(r.efficiency.toFixed(1)),
    }));
  }, [rows, groupBy]);

  const handleExportCSV = () => {
    downloadCSV(
      `eficiencia_turnos_${formatDateISO()}.csv`,
      [
        'Máquina',
        'Turno',
        'Operador',
        'Registros',
        'Produzido',
        'Refugo',
        'Horas totais',
        'Almoço (h)',
        'Paradas (h)',
        'Hora extra (h)',
        'Horas produtivas',
        'Meta prevista',
        'Eficiência (%)',
      ],
      rows.map((r) => [
        r.machine,
        r.shift,
        r.operator,
        r.records,
        r.produced,
        r.rejected,
        r.grossHours.toFixed(2).replace('.', ','),
        r.lunchHours.toFixed(2).replace('.', ','),
        r.downtimeHours.toFixed(2).replace('.', ','),
        r.overtimeHours.toFixed(2).replace('.', ','),
        r.productiveHours.toFixed(2).replace('.', ','),
        r.expected > 0 ? r.expected.toFixed(1).replace('.', ',') : '',
        r.expected > 0 ? r.efficiency.toFixed(1).replace('.', ',') : 'Sem meta',
      ])
    );
  };

  const groupTabs: { id: EfficiencyGroupBy; label: string }[] = [
    { id: 'machine', label: 'Por máquina' },
    { id: 'shift', label: 'Turno único' },
    { id: 'operator', label: 'Por operador' },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-slate-900">Eficiência e turno</h2>
          <p className="mt-0.5 text-sm text-slate-500">
            Turno único ({schedule.weekdaysOnly ? 'segunda a sexta' : 'todos os dias'}, {schedule.workStart}–{schedule.workEnd}, almoço {schedule.lunchStart}–{schedule.lunchEnd}) · comparativo entre realizado, meta, horas extras e paradas.
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportCSV}
          disabled={rows.length === 0}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
        >
          <Download className="h-4 w-4" />
          Exportar CSV
        </button>
      </div>

      {/* Summary strip */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Produção registrada</div>
          <div className="mt-1.5 font-mono text-xl font-semibold text-slate-900 tabular-nums">
            {formatNumber(summary.produced)} pçs
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Refugo total</div>
          <div className="mt-1.5 font-mono text-xl font-semibold text-red-700 tabular-nums">
            {formatNumber(summary.rejected)} pçs
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Horas produtivas</div>
          <div className="mt-1.5 font-mono text-xl font-semibold text-slate-900 tabular-nums">
            {formatHours(summary.productive)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Horas extras</div>
          <div className="mt-1.5 font-mono text-xl font-semibold text-blue-700 tabular-nums">
            {formatHours(summary.overtime)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Eficiência geral</div>
          <div
            className={`mt-1.5 font-mono text-xl font-semibold tabular-nums ${
              summary.expected === 0
                ? 'text-slate-400'
                : summary.efficiency >= 95
                  ? 'text-emerald-700'
                  : summary.efficiency >= 80
                    ? 'text-amber-700'
                    : 'text-red-700'
            }`}
          >
            {summary.expected > 0 ? formatPercent(summary.efficiency) : '—'}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Carga estimada</div>
          <div className="mt-1.5 font-mono text-xl font-semibold text-slate-900 tabular-nums">
            {entries.length > 0 ? formatPercent(summary.load) : '—'}
          </div>
        </div>
      </div>

      {/* Group selector */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-200/70 p-1">
          {groupTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setGroupBy(tab.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                groupBy === tab.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-14 text-center text-sm text-slate-500">
          Nenhum apontamento registrado para gerar o relatório de eficiência.
        </div>
      ) : (
        <>
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="text-sm font-semibold text-slate-900">Produzido vs. meta prevista</h3>
            <p className="mt-0.5 text-xs text-slate-500">Comparativo visual das peças realizadas sobre a meta proporcional às horas produtivas</p>
            <div className="mt-4 h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 8, right: 16, left: -8, bottom: 28 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="name"
                    angle={-20}
                    textAnchor="end"
                    height={54}
                    tick={{ fontSize: 11, fill: '#475569' }}
                    axisLine={{ stroke: '#e2e8f0' }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 12, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      borderRadius: 8,
                      border: '1px solid #e2e8f0',
                      boxShadow: '0 4px 12px rgba(15,23,42,0.08)',
                      fontSize: 12,
                    }}
                    formatter={(val, name) => [
                      formatNumber(Number(val)),
                      name === 'produced' ? 'Produzido' : 'Meta prevista',
                    ]}
                  />
                  <Legend
                    verticalAlign="top"
                    align="right"
                    height={28}
                    formatter={(v) => (v === 'produced' ? 'Produzido' : 'Meta prevista')}
                  />
                  <Bar dataKey="produced" fill="#1d4ed8" radius={[4, 4, 0, 0]} maxBarSize={32} />
                  <Bar dataKey="expected" fill="#cbd5e1" radius={[4, 4, 0, 0]} maxBarSize={32} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="app-scroll max-h-[calc(100dvh-280px)] overflow-auto">
              <table className="table-sticky-frame w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500">
                    {groupBy !== 'operator' && groupBy !== 'shift' && <th className="px-4 py-3">Máquina</th>}
                    {(groupBy === 'machine_shift' || groupBy === 'shift') && <th className="px-4 py-3">Turno</th>}
                    {groupBy === 'operator' && <th className="px-4 py-3">Operador</th>}
                    <th className="px-3 py-3 text-right">Reg.</th>
                    <th className="px-3 py-3 text-right">Produzido</th>
                    <th className="px-3 py-3 text-right">Refugo</th>
                    <th className="px-3 py-3 text-right">Paradas</th>
                    <th className="px-3 py-3 text-right">Extras</th>
                    <th className="px-3 py-3 text-right">Hrs prod.</th>
                    <th className="px-3 py-3 text-right">Meta</th>
                    <th className="px-4 py-3 text-right">Eficiência</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((r) => (
                    <tr key={r.key} className="transition-colors hover:bg-slate-50/90">
                      {groupBy !== 'operator' && groupBy !== 'shift' && (
                        <td className="px-4 py-3 font-medium text-slate-900 whitespace-nowrap">{r.machine}</td>
                      )}
                      {(groupBy === 'machine_shift' || groupBy === 'shift') && (
                        <td className="px-4 py-3 text-slate-700 whitespace-nowrap">{r.shift}</td>
                      )}
                      {groupBy === 'operator' && (
                        <td className="px-4 py-3 font-medium text-slate-900 whitespace-nowrap">{r.operator}</td>
                      )}
                      <td className="px-3 py-3 text-right font-mono text-xs text-slate-600 tabular-nums">
                        {r.records}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums">
                        {formatNumber(r.produced)}
                      </td>
                      <td
                        className={`px-3 py-3 text-right font-mono text-xs tabular-nums ${
                          r.rejected > 0 ? 'text-red-700' : 'text-slate-400'
                        }`}
                      >
                        {formatNumber(r.rejected)}
                      </td>
                      <td
                        className={`px-3 py-3 text-right font-mono text-xs tabular-nums ${
                          r.downtimeHours > 0 ? 'text-red-700' : 'text-slate-400'
                        }`}
                      >
                        {r.downtimeHours > 0 ? formatHours(r.downtimeHours) : '—'}
                      </td>
                      <td
                        className={`px-3 py-3 text-right font-mono text-xs tabular-nums ${
                          r.overtimeHours > 0 ? 'text-blue-700' : 'text-slate-400'
                        }`}
                      >
                        {r.overtimeHours > 0 ? formatHours(r.overtimeHours) : '—'}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-xs text-slate-800 tabular-nums">
                        {formatHours(r.productiveHours)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-xs text-slate-600 tabular-nums">
                        {r.expected > 0 ? formatNumber(r.expected, 1) : '—'}
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums ${
                          r.expected === 0
                            ? 'text-slate-400 font-normal'
                            : r.efficiency >= 95
                              ? 'text-emerald-700'
                              : r.efficiency >= 80
                                ? 'text-amber-700'
                                : 'text-red-700'
                        }`}
                      >
                        {r.expected > 0 ? formatPercent(r.efficiency) : 'Sem meta'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      <p className="text-xs text-slate-500">
        Eficiência = quantidade produzida ÷ (meta por hora × horas produtivas). Carga estimada usa jornada de{' '}
        {schMetrics.label}/dia ({schedule.workStart}–{schedule.workEnd}, almoço {schedule.lunchStart}–{schedule.lunchEnd}) mais horas extras apontadas.
      </p>
    </div>
  );
};
