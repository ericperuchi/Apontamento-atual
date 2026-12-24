import React, { useMemo, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  ReferenceLine,
  Cell,
} from 'recharts';
import { Clock, Download, Settings2 } from 'lucide-react';
import {
  DEFAULT_SCHEDULE,
  MachineStop,
  ProductionEntry,
  WorkSchedule,
} from '../types/production';
import { computeMachineLoad, getScheduleDailyMetrics } from '../lib/calculations';
import {
  downloadCSV,
  formatDateBR,
  formatDateISO,
  formatHours,
  formatNumber,
  formatPercent,
  parseLocaleNumber,
} from '../lib/format';

interface LoadViewProps {
  entries: ProductionEntry[];
  machineStops: MachineStop[];
  machines: string[];
  schedule?: WorkSchedule;
  onOpenMachinesModal: () => void;
  onOpenScheduleModal: () => void;
}

function monthStartISO(date: Date = new Date()): string {
  return formatDateISO(new Date(date.getFullYear(), date.getMonth(), 1));
}

export const LoadView: React.FC<LoadViewProps> = ({
  entries,
  machineStops,
  machines,
  schedule = DEFAULT_SCHEDULE,
  onOpenMachinesModal,
  onOpenScheduleModal,
}) => {
  const todayISO = formatDateISO();
  const [startISO, setStartISO] = useState(monthStartISO());
  const [endISO, setEndISO] = useState(todayISO);
  const [includeEmpty, setIncludeEmpty] = useState(false);
  const [extraHoursTotalRaw, setExtraHoursTotalRaw] = useState('0');
  const [extraHoursPerDayRaw, setExtraHoursPerDayRaw] = useState('0');

  const schMetrics = useMemo(() => getScheduleDailyMetrics(schedule), [schedule]);
  const invalidRange = startISO && endISO && endISO < startISO;

  const extraHoursTotal = useMemo(() => {
    const v = parseLocaleNumber(extraHoursTotalRaw || '0');
    return Number.isFinite(v) && v > 0 ? v : 0;
  }, [extraHoursTotalRaw]);

  const extraHoursPerDay = useMemo(() => {
    const v = parseLocaleNumber(extraHoursPerDayRaw || '0');
    return Number.isFinite(v) && v > 0 ? v : 0;
  }, [extraHoursPerDayRaw]);

  const analysis = useMemo(() => {
    if (invalidRange) {
      return {
        rows: [],
        businessDays: 0,
        dailyNetHours: schMetrics.netHours,
        capacityPerMachine: 0,
        activeMachinesWithEntries: 0,
      };
    }
    return computeMachineLoad(
      entries,
      machineStops,
      machines,
      startISO,
      endISO,
      includeEmpty,
      schedule,
      extraHoursTotal,
      extraHoursPerDay
    );
  }, [
    entries,
    machineStops,
    machines,
    startISO,
    endISO,
    includeEmpty,
    schedule,
    extraHoursTotal,
    extraHoursPerDay,
    invalidRange,
    schMetrics.netHours,
  ]);

  const applyPreset = (preset: 'today' | '7d' | 'month' | 'prevMonth') => {
    const now = new Date();
    if (preset === 'today') {
      const t = formatDateISO(now);
      setStartISO(t);
      setEndISO(t);
    } else if (preset === '7d') {
      const s = new Date(now);
      s.setDate(now.getDate() - 6);
      setStartISO(formatDateISO(s));
      setEndISO(formatDateISO(now));
    } else if (preset === 'month') {
      setStartISO(monthStartISO(now));
      setEndISO(formatDateISO(now));
    } else {
      const firstPrev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const lastPrev = new Date(now.getFullYear(), now.getMonth(), 0);
      setStartISO(formatDateISO(firstPrev));
      setEndISO(formatDateISO(lastPrev));
    }
  };

  const chartData = useMemo(() => {
    return analysis.rows.slice(0, 14).map((r) => ({
      machine: r.machine,
      loadPct: Number(r.loadPct.toFixed(1)),
      hours: Number(r.productiveHours.toFixed(2)),
    }));
  }, [analysis.rows]);

  const maxChartDomain = useMemo(() => {
    const maxVal = chartData.reduce((m, r) => (r.loadPct > m ? r.loadPct : m), 100);
    return Math.ceil(maxVal / 20) * 20;
  }, [chartData]);

  const handleExportCSV = () => {
    downloadCSV(
      `carga_maquinas_${startISO}_a_${endISO}.csv`,
      [
        'Máquina',
        'Horas produtivas',
        'Paradas (h)',
        'Hora extra apontada (h)',
        'Capacidade disponível (h)',
        'Carga (%)',
        'Dias úteis',
        'Peças produzidas',
      ],
      analysis.rows.map((r) => [
        r.machine,
        r.productiveHours.toFixed(2).replace('.', ','),
        r.downtimeHours.toFixed(2).replace('.', ','),
        r.overtimeHours.toFixed(2).replace('.', ','),
        r.capacityHours.toFixed(2).replace('.', ','),
        r.loadPct.toFixed(1).replace('.', ','),
        r.businessDays,
        r.produced,
      ])
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-slate-900">Carga das máquinas</h2>
          <p className="mt-0.5 text-sm text-slate-500">
            Ocupação proporcional aos dias úteis ({schedule.workStart}–{schedule.workEnd}, almoço {schedule.lunchStart}–{schedule.lunchEnd}, {schMetrics.label}/dia).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenScheduleModal}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
          >
            <Clock className="h-4 w-4" />
            Horário ({schedule.workStart}–{schedule.workEnd})
          </button>
          <button
            type="button"
            onClick={onOpenMachinesModal}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
          >
            <Settings2 className="h-4 w-4" />
            Máquinas ({machines.length})
          </button>
          <button
            type="button"
            onClick={handleExportCSV}
            disabled={analysis.rows.length === 0}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            Exportar CSV
          </button>
        </div>
      </div>

      {/* Date & Overtime Filter Bar */}
      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <label htmlFor="load-start" className="text-xs font-medium text-slate-600">
                De
              </label>
              <input
                id="load-start"
                type="date"
                value={startISO}
                onChange={(e) => setStartISO(e.target.value)}
                className="rounded-lg border border-slate-200 px-3 py-1.5 font-mono text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
              />
            </div>
            <div className="flex items-center gap-2">
              <label htmlFor="load-end" className="text-xs font-medium text-slate-600">
                Até
              </label>
              <input
                id="load-end"
                type="date"
                value={endISO}
                onChange={(e) => setEndISO(e.target.value)}
                className="rounded-lg border border-slate-200 px-3 py-1.5 font-mono text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
              />
            </div>
            <label className="ml-1 inline-flex cursor-pointer items-center gap-2 text-xs text-slate-600">
              <input
                type="checkbox"
                checked={includeEmpty}
                onChange={(e) => setIncludeEmpty(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
              />
              Exibir máquinas sem apontamento
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => applyPreset('today')}
              className="rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-white hover:text-slate-900"
            >
              Hoje
            </button>
            <button
              type="button"
              onClick={() => applyPreset('7d')}
              className="rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-white hover:text-slate-900"
            >
              7 dias
            </button>
            <button
              type="button"
              onClick={() => applyPreset('month')}
              className="rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-white hover:text-slate-900"
            >
              Mês atual
            </button>
            <button
              type="button"
              onClick={() => applyPreset('prevMonth')}
              className="rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-white hover:text-slate-900"
            >
              Mês anterior
            </button>
          </div>
        </div>

        {/* Editable overtime capacity controls */}
        <div className="flex flex-wrap items-center gap-4 border-t border-slate-100 pt-3">
          <span className="text-xs font-semibold text-slate-700">Hora extra editável na capacidade:</span>
          <div className="flex items-center gap-2">
            <label htmlFor="load-ot-day" className="text-xs text-slate-600">
              Por dia útil (h)
            </label>
            <input
              id="load-ot-day"
              type="text"
              inputMode="decimal"
              value={extraHoursPerDayRaw}
              onChange={(e) => setExtraHoursPerDayRaw(e.target.value)}
              className="w-20 rounded-lg border border-slate-200 px-2.5 py-1 font-mono text-sm text-slate-900 tabular-nums focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="load-ot-total" className="text-xs text-slate-600">
              Total no período (h)
            </label>
            <input
              id="load-ot-total"
              type="text"
              inputMode="decimal"
              value={extraHoursTotalRaw}
              onChange={(e) => setExtraHoursTotalRaw(e.target.value)}
              className="w-20 rounded-lg border border-slate-200 px-2.5 py-1 font-mono text-sm text-slate-900 tabular-nums focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
            />
          </div>
          {(extraHoursPerDay > 0 || extraHoursTotal > 0) && (
            <button
              type="button"
              onClick={() => {
                setExtraHoursPerDayRaw('0');
                setExtraHoursTotalRaw('0');
              }}
              className="text-xs font-medium text-blue-700 hover:text-blue-900"
            >
              Zerar extras
            </button>
          )}
        </div>
      </div>

      {invalidRange ? (
        <div className="rounded-xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-700">
          Período inválido: a data final deve ser igual ou posterior à data inicial.
        </div>
      ) : (
        <>
          <div className="text-xs text-slate-600 tabular-nums">
            Período: <strong className="text-slate-900">{formatDateBR(startISO)} a {formatDateBR(endISO)}</strong>
            {' · '}Dias úteis: <strong className="font-mono text-slate-900">{analysis.businessDays}</strong>
            {' · '}Capacidade base/máquina: <strong className="font-mono text-slate-900">{formatHours(analysis.capacityPerMachine)}</strong>
            {' · '}Máquinas com registro: <strong className="font-mono text-slate-900">{analysis.activeMachinesWithEntries}</strong>
          </div>

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
            <section className="overflow-hidden rounded-xl border border-slate-200 bg-white xl:col-span-7">
              <div className="border-b border-slate-200 px-5 py-3.5">
                <h3 className="text-sm font-semibold text-slate-900">Horas, paradas e ocupação por máquina</h3>
              </div>
              {analysis.rows.length === 0 ? (
                <div className="px-5 py-12 text-center text-sm text-slate-500">
                  Sem apontamentos ou paradas no período selecionado.
                </div>
              ) : (
                <div className="app-scroll max-h-[calc(100dvh-280px)] overflow-auto">
                  <table className="table-sticky-frame w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500">
                        <th className="px-4 py-2.5">Máquina</th>
                        <th className="px-3 py-2.5 text-right">Hrs prod.</th>
                        <th className="px-3 py-2.5 text-right">Paradas</th>
                        <th className="px-3 py-2.5 text-right">Extra</th>
                        <th className="px-3 py-2.5 text-right">Capac.</th>
                        <th className="px-3 py-2.5 text-right">Carga %</th>
                        <th className="px-4 py-2.5 text-right">Peças</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {analysis.rows.map((r) => (
                        <tr key={r.machine} className="transition-colors hover:bg-slate-50">
                          <td className="px-4 py-2.5 font-medium text-slate-900 whitespace-nowrap">
                            {r.machine}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-xs text-slate-800 tabular-nums whitespace-nowrap">
                            {formatHours(r.productiveHours)}
                          </td>
                          <td
                            className={`px-3 py-2.5 text-right font-mono text-xs tabular-nums whitespace-nowrap ${
                              r.downtimeHours > 0 ? 'text-red-700' : 'text-slate-400'
                            }`}
                          >
                            {r.downtimeHours > 0 ? formatHours(r.downtimeHours) : '—'}
                          </td>
                          <td
                            className={`px-3 py-2.5 text-right font-mono text-xs tabular-nums whitespace-nowrap ${
                              r.overtimeHours > 0 ? 'text-blue-700' : 'text-slate-400'
                            }`}
                          >
                            {r.overtimeHours > 0 ? formatHours(r.overtimeHours) : '—'}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                            {formatHours(r.capacityHours)}
                          </td>
                          <td
                            className={`px-3 py-2.5 text-right font-mono text-xs font-semibold tabular-nums whitespace-nowrap ${
                              r.loadPct >= 100
                                ? 'text-red-700'
                                : r.loadPct >= 75
                                  ? 'text-amber-700'
                                  : r.loadPct > 0
                                    ? 'text-blue-700'
                                    : 'text-slate-400 font-normal'
                            }`}
                          >
                            {formatPercent(r.loadPct)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                            {formatNumber(r.produced)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-5 xl:col-span-5">
              <div className="mb-3">
                <h3 className="text-sm font-semibold text-slate-900">Comparativo visual de carga</h3>
                <p className="mt-0.5 text-xs text-slate-500">Linha tracejada indica 100% da capacidade disponível</p>
              </div>
              {chartData.length === 0 ? (
                <div className="flex h-72 items-center justify-center text-sm text-slate-400">
                  Sem apontamentos no período selecionado
                </div>
              ) : (
                <div className="h-[380px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={chartData}
                      layout="vertical"
                      margin={{ top: 8, right: 20, left: 4, bottom: 8 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                      <XAxis
                        type="number"
                        domain={[0, maxChartDomain]}
                        tickFormatter={(v) => `${v}%`}
                        tick={{ fontSize: 12, fill: '#64748b' }}
                        axisLine={{ stroke: '#e2e8f0' }}
                        tickLine={false}
                      />
                      <YAxis
                        type="category"
                        dataKey="machine"
                        width={106}
                        tick={{ fontSize: 12, fill: '#334155' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        cursor={{ fill: '#f1f5f9' }}
                        contentStyle={{
                          borderRadius: 8,
                          border: '1px solid #e2e8f0',
                          boxShadow: '0 4px 12px rgba(15,23,42,0.08)',
                          fontSize: 12,
                        }}
                        formatter={(value, _, item) => [
                          `${formatPercent(Number(value))} (${formatHours(Number(item?.payload?.hours ?? 0))})`,
                          'Carga',
                        ]}
                      />
                      <ReferenceLine x={100} stroke="#dc2626" strokeDasharray="4 4" strokeWidth={1.5} />
                      <Bar dataKey="loadPct" radius={[0, 4, 4, 0]} maxBarSize={22}>
                        {chartData.map((item) => (
                          <Cell
                            key={item.machine}
                            fill={
                              item.loadPct >= 100
                                ? '#dc2626'
                                : item.loadPct >= 75
                                  ? '#d97706'
                                  : '#2563eb'
                            }
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>
          </div>
        </>
      )}

      <p className="text-xs text-slate-500">
        Critério: capacidade disponível = {schedule.weekdaysOnly ? 'dias úteis (segunda a sexta)' : 'dias no período'} ×{' '}
        {schMetrics.label} ({formatHours(schMetrics.netHours)}, {schedule.workStart}–{schedule.workEnd} menos almoço{' '}
        {schedule.lunchStart}–{schedule.lunchEnd}) + horas extras editáveis e horas extras apontadas. Paradas de máquina e almoço são descontados das horas produtivas.
      </p>
    </div>
  );
};
