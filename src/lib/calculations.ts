import {
  AlertItem,
  DEFAULT_SCHEDULE,
  EfficiencyRow,
  MachineLoadRow,
  MachineStop,
  Order,
  ProductionEntry,
  WorkSchedule,
} from '../types/production';
import { formatDateISO, parseStamp } from './format';

export function timeToMinutes(hhmm: string): number {
  const [h, m] = (hhmm || '00:00').split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return h * 60 + m;
}

export function formatMinutesAsHHMM(totalMin: number): string {
  const safe = Math.max(0, Math.round(totalMin));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${h}h${String(m).padStart(2, '0')}`;
}

export function getScheduleDailyMetrics(schedule: WorkSchedule = DEFAULT_SCHEDULE) {
  const start = timeToMinutes(schedule.workStart);
  const lStart = timeToMinutes(schedule.lunchStart);
  const lEnd = timeToMinutes(schedule.lunchEnd);
  const end = timeToMinutes(schedule.workEnd);

  const grossMin = Math.max(0, end - start);
  const lunchOverlapMin = Math.max(0, Math.min(end, lEnd) - Math.max(start, lStart));
  const netMin = Math.max(0, grossMin - lunchOverlapMin);

  return {
    grossMinutes: grossMin,
    lunchMinutes: lunchOverlapMin,
    netMinutes: netMin,
    netHours: netMin / 60,
    label: formatMinutesAsHHMM(netMin),
  };
}

/**
 * Calculates how many minutes of lunch break overlap a given entry period on Mon–Fri.
 */
export function computeLunchOverlapMinutes(
  startAt: string,
  endAt: string,
  schedule: WorkSchedule = DEFAULT_SCHEDULE
): number {
  if (!startAt || !endAt) return 0;
  const start = parseStamp(startAt);
  const end = parseStamp(endAt);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end <= start) return 0;

  const lStartMin = timeToMinutes(schedule.lunchStart);
  const lEndMin = timeToMinutes(schedule.lunchEnd);
  if (lEndMin <= lStartMin) return 0;

  let overlapMs = 0;
  const cursor = new Date(start);
  cursor.setHours(0, 0, 0, 0);
  const lastDay = new Date(end);
  lastDay.setHours(0, 0, 0, 0);

  let guard = 0;
  while (cursor <= lastDay && guard < 31) {
    const day = cursor.getDay();
    const validDay = !schedule.weekdaysOnly || (day >= 1 && day <= 5);
    if (validDay) {
      const ls = new Date(cursor);
      ls.setHours(Math.floor(lStartMin / 60), lStartMin % 60, 0, 0);
      const le = new Date(cursor);
      le.setHours(Math.floor(lEndMin / 60), lEndMin % 60, 0, 0);
      const overlapStart = Math.max(start.getTime(), ls.getTime());
      const overlapEnd = Math.min(end.getTime(), le.getTime());
      if (overlapEnd > overlapStart) {
        overlapMs += overlapEnd - overlapStart;
      }
    }
    cursor.setDate(cursor.getDate() + 1);
    guard += 1;
  }

  return Math.round(overlapMs / 60_000);
}

export function crossesLunchBreak(
  startAt: string,
  endAt: string,
  schedule: WorkSchedule = DEFAULT_SCHEDULE
): boolean {
  return computeLunchOverlapMinutes(startAt, endAt, schedule) > 0;
}

export function getEntryHours(
  entry: Pick<
    ProductionEntry,
    'startAt' | 'endAt' | 'downtimeMin' | 'lunchDeductedMin' | 'overtimeMin' | 'overtimeOutsideRange'
  >
): {
  grossHours: number;
  lunchHours: number;
  downtimeHours: number;
  overtimeHours: number;
  productiveHours: number;
} {
  const start = parseStamp(entry.startAt).getTime();
  const end = parseStamp(entry.endAt).getTime();
  const grossHours =
    Number.isFinite(start) && Number.isFinite(end) && end > start ? (end - start) / 3_600_000 : 0;
  const lunchHours = Math.max(0, (entry.lunchDeductedMin || 0) / 60);
  const downtimeHours = Math.max(0, (entry.downtimeMin || 0) / 60);
  const overtimeHours = Math.max(0, (entry.overtimeMin || 0) / 60);

  const extraAdded = entry.overtimeOutsideRange ? overtimeHours : 0;
  const productiveHours = Math.max(0, grossHours + extraAdded - lunchHours - downtimeHours);

  return { grossHours, lunchHours, downtimeHours, overtimeHours, productiveHours };
}

export function getEntryExpected(entry: ProductionEntry): number {
  const { productiveHours } = getEntryHours(entry);
  return entry.targetHour > 0 ? entry.targetHour * productiveHours : 0;
}

export function getEntryEfficiency(entry: ProductionEntry): number {
  const expected = getEntryExpected(entry);
  return expected > 0 ? (entry.produced / expected) * 100 : 0;
}

export function countBusinessDays(startISO: string, endISO: string, weekdaysOnly = true): number {
  if (!startISO || !endISO) return 0;
  const start = new Date(`${startISO}T00:00:00`);
  const end = new Date(`${endISO}T00:00:00`);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end < start) return 0;
  let count = 0;
  const cursor = new Date(start);
  while (cursor <= end) {
    const day = cursor.getDay();
    if (!weekdaysOnly || (day !== 0 && day !== 6)) count += 1;
    cursor.setDate(cursor.getDate() + 1);
  }
  return count;
}

export function computeAlerts(orders: Order[], now: Date = new Date()): AlertItem[] {
  const today = formatDateISO(now);
  const alerts: AlertItem[] = [];
  const active = orders.filter((o) => o.status !== 'Finalizada');

  for (const o of active) {
    if (o.dueDate && o.dueDate < today) {
      alerts.push({
        id: `overdue-${o.id}`,
        orderId: o.id,
        level: 'ATRASADA',
        op: o.op,
        stage: o.stage,
        message: `Prazo vencido — ${o.stage}`,
      });
    }
    const updated = parseStamp(o.updatedAt).getTime();
    if (Number.isFinite(updated)) {
      const hours = (now.getTime() - updated) / 3_600_000;
      if (hours > 24) {
        alerts.push({
          id: `stalled-${o.id}`,
          orderId: o.id,
          level: 'PARADA',
          op: o.op,
          stage: o.stage,
          message: `Sem atualização há ${Math.floor(hours)} h — ${o.stage}`,
        });
      }
    }
    if (o.priority === 'Urgente') {
      alerts.push({
        id: `urgent-${o.id}`,
        orderId: o.id,
        level: 'URGENTE',
        op: o.op,
        stage: o.stage,
        message: `Prioridade urgente — ${o.stage}`,
      });
    }
  }

  const weight: Record<AlertItem['level'], number> = {
    ATRASADA: 0,
    URGENTE: 1,
    PARADA: 2,
  };
  return alerts.sort((a, b) => weight[a.level] - weight[b.level]);
}

export function computeDashboardMetrics(
  orders: Order[],
  entries: ProductionEntry[],
  machineStops: MachineStop[] = [],
  now: Date = new Date()
) {
  const today = formatDateISO(now);
  const activeOrders = orders.filter((o) => o.status !== 'Finalizada');
  const urgentCount = activeOrders.filter((o) => o.priority === 'Urgente').length;
  const overdueCount = activeOrders.filter((o) => o.dueDate && o.dueDate < today).length;
  const doneCount = orders.filter((o) => o.status === 'Finalizada').length;

  const todayEntries = entries.filter((e) => e.startAt.slice(0, 10) === today);
  const producedToday = todayEntries.reduce((sum, e) => sum + e.produced, 0);
  const rejectedToday = todayEntries.reduce((sum, e) => sum + e.rejected, 0);

  let totalProduced = 0;
  let totalRejected = 0;
  let totalExpected = 0;
  let totalProductiveHours = 0;
  let totalDowntimeHours = 0;
  let totalOvertimeHours = 0;

  for (const e of entries) {
    const { productiveHours, downtimeHours, overtimeHours } = getEntryHours(e);
    totalProduced += e.produced;
    totalRejected += e.rejected;
    totalProductiveHours += productiveHours;
    totalDowntimeHours += downtimeHours;
    totalOvertimeHours += overtimeHours;
    if (e.targetHour > 0) {
      totalExpected += e.targetHour * productiveHours;
    }
  }

  const standaloneStopHours = machineStops.reduce((s, st) => s + Math.max(0, st.durationMin / 60), 0);
  totalDowntimeHours += standaloneStopHours;

  const efficiency = totalExpected > 0 ? (totalProduced / totalExpected) * 100 : 0;
  const scrapRate =
    totalProduced + totalRejected > 0 ? (totalRejected / (totalProduced + totalRejected)) * 100 : 0;

  return {
    activeCount: activeOrders.length,
    urgentCount,
    overdueCount,
    doneCount,
    totalOrders: orders.length,
    producedToday,
    rejectedToday,
    totalProduced,
    totalRejected,
    totalProductiveHours,
    totalDowntimeHours,
    totalOvertimeHours,
    totalExpected,
    efficiency,
    scrapRate,
  };
}

export type EfficiencyGroupBy = 'machine_shift' | 'machine' | 'shift' | 'operator';

export function computeEfficiencyReport(
  entries: ProductionEntry[],
  groupBy: EfficiencyGroupBy = 'machine_shift'
): EfficiencyRow[] {
  const map = new Map<string, EfficiencyRow>();

  for (const e of entries) {
    let key = '';
    let machine = e.machine || 'Sem máquina';
    let shift = e.shift as string;
    let operator = e.operator || '—';

    if (groupBy === 'machine_shift') {
      key = `${machine}||${e.shift}`;
      operator = '—';
    } else if (groupBy === 'machine') {
      key = machine;
      shift = 'Todos';
      operator = '—';
    } else if (groupBy === 'shift') {
      key = e.shift;
      machine = 'Todas';
      operator = '—';
    } else {
      key = e.operator || 'Sem operador';
      machine = 'Todas';
      shift = 'Todos';
      operator = key;
    }

    const { grossHours, lunchHours, downtimeHours, overtimeHours, productiveHours } = getEntryHours(e);
    const expected = e.targetHour > 0 ? e.targetHour * productiveHours : 0;

    const current = map.get(key) ?? {
      key,
      machine,
      shift,
      operator,
      records: 0,
      produced: 0,
      rejected: 0,
      grossHours: 0,
      lunchHours: 0,
      downtimeHours: 0,
      overtimeHours: 0,
      productiveHours: 0,
      expected: 0,
      efficiency: 0,
      scrapRate: 0,
    };

    current.records += 1;
    current.produced += e.produced;
    current.rejected += e.rejected;
    current.grossHours += grossHours;
    current.lunchHours += lunchHours;
    current.downtimeHours += downtimeHours;
    current.overtimeHours += overtimeHours;
    current.productiveHours += productiveHours;
    current.expected += expected;

    map.set(key, current);
  }

  return Array.from(map.values())
    .map((row) => ({
      ...row,
      efficiency: row.expected > 0 ? (row.produced / row.expected) * 100 : 0,
      scrapRate:
        row.produced + row.rejected > 0
          ? (row.rejected / (row.produced + row.rejected)) * 100
          : 0,
    }))
    .sort((a, b) => {
      const first = a.machine.localeCompare(b.machine, 'pt-BR');
      if (first !== 0) return first;
      const second = a.shift.localeCompare(b.shift, 'pt-BR');
      if (second !== 0) return second;
      return a.operator.localeCompare(b.operator, 'pt-BR');
    });
}

export function computeEstimatedLoadPct(
  entries: ProductionEntry[],
  schedule: WorkSchedule = DEFAULT_SCHEDULE
): number {
  if (entries.length === 0) return 0;
  const { netHours } = getScheduleDailyMetrics(schedule);
  if (netHours <= 0) return 0;
  let totalProductive = 0;
  let totalOvertime = 0;
  const uniqueSlots = new Set<string>();
  for (const e of entries) {
    const h = getEntryHours(e);
    totalProductive += h.productiveHours;
    totalOvertime += h.overtimeHours;
    uniqueSlots.add(`${e.machine}||${e.shift}||${e.startAt.slice(0, 10)}`);
  }
  const denom = netHours * uniqueSlots.size + totalOvertime;
  return denom > 0 ? (totalProductive / denom) * 100 : 0;
}

export function computeMachineLoad(
  entries: ProductionEntry[],
  machineStops: MachineStop[],
  machineNames: string[],
  startISO: string,
  endISO: string,
  includeEmpty = false,
  schedule: WorkSchedule = DEFAULT_SCHEDULE,
  extraHoursTotal = 0,
  extraHoursPerDay = 0
): {
  rows: MachineLoadRow[];
  businessDays: number;
  dailyNetHours: number;
  capacityPerMachine: number;
  activeMachinesWithEntries: number;
} {
  const { netHours: dailyNetHours } = getScheduleDailyMetrics(schedule);
  const businessDays = countBusinessDays(startISO, endISO, schedule.weekdaysOnly);
  const baseCapacity = businessDays * dailyNetHours;
  const capacityPerMachine = Math.max(
    0,
    baseCapacity + Math.max(0, extraHoursPerDay) * businessDays + Math.max(0, extraHoursTotal)
  );

  const grouped = new Map<
    string,
    {
      productiveHours: number;
      downtimeHours: number;
      overtimeHours: number;
      produced: number;
      records: number;
      stopRecords: number;
    }
  >();

  for (const e of entries) {
    if (!e.machine.trim()) continue;
    const day = e.startAt.slice(0, 10);
    if (day >= startISO && day <= endISO) {
      const { productiveHours, downtimeHours, overtimeHours } = getEntryHours(e);
      const curr = grouped.get(e.machine) ?? {
        productiveHours: 0,
        downtimeHours: 0,
        overtimeHours: 0,
        produced: 0,
        records: 0,
        stopRecords: 0,
      };
      curr.productiveHours += productiveHours;
      curr.downtimeHours += downtimeHours;
      curr.overtimeHours += overtimeHours;
      curr.produced += e.produced;
      curr.records += 1;
      if (e.downtimeMin > 0) curr.stopRecords += 1;
      grouped.set(e.machine, curr);
    }
  }

  for (const st of machineStops) {
    const day = st.startAt.slice(0, 10);
    if (day >= startISO && day <= endISO) {
      const curr = grouped.get(st.machine) ?? {
        productiveHours: 0,
        downtimeHours: 0,
        overtimeHours: 0,
        produced: 0,
        records: 0,
        stopRecords: 0,
      };
      curr.downtimeHours += Math.max(0, st.durationMin / 60);
      curr.stopRecords += 1;
      grouped.set(st.machine, curr);
    }
  }

  const allKeys = includeEmpty
    ? Array.from(new Set([...machineNames, ...grouped.keys()]))
    : Array.from(grouped.keys());

  const rows: MachineLoadRow[] = allKeys
    .map((machine) => {
      const stats = grouped.get(machine) ?? {
        productiveHours: 0,
        downtimeHours: 0,
        overtimeHours: 0,
        produced: 0,
        records: 0,
        stopRecords: 0,
      };
      // Include machine-specific recorded overtime hours in capacity if not overridden globally
      const machineCapacity = capacityPerMachine + stats.overtimeHours;
      return {
        machine,
        productiveHours: stats.productiveHours,
        downtimeHours: stats.downtimeHours,
        overtimeHours: stats.overtimeHours,
        capacityHours: machineCapacity,
        loadPct: machineCapacity > 0 ? (stats.productiveHours / machineCapacity) * 100 : 0,
        businessDays,
        produced: stats.produced,
        records: stats.records,
        stopRecords: stats.stopRecords,
      };
    })
    .sort((a, b) => b.loadPct - a.loadPct || a.machine.localeCompare(b.machine, 'pt-BR'));

  return {
    rows,
    businessDays,
    dailyNetHours,
    capacityPerMachine,
    activeMachinesWithEntries: grouped.size,
  };
}

export interface DowntimeReasonItem {
  reason: string;
  minutes: number;
  hours: number;
  count: number;
}

export function computeDowntimeSummary(
  entries: ProductionEntry[],
  machineStops: MachineStop[]
): {
  totalMinutes: number;
  totalHours: number;
  totalCount: number;
  byReason: DowntimeReasonItem[];
  byMachine: { machine: string; minutes: number; hours: number; count: number }[];
} {
  const reasonMap = new Map<string, { minutes: number; count: number }>();
  const machineMap = new Map<string, { minutes: number; count: number }>();
  let totalMinutes = 0;
  let totalCount = 0;

  const push = (machine: string, reason: string, minutes: number) => {
    if (minutes <= 0) return;
    const cleanReason = reason.trim() || 'Não informado';
    totalMinutes += minutes;
    totalCount += 1;
    const r = reasonMap.get(cleanReason) ?? { minutes: 0, count: 0 };
    r.minutes += minutes;
    r.count += 1;
    reasonMap.set(cleanReason, r);

    const m = machineMap.get(machine) ?? { minutes: 0, count: 0 };
    m.minutes += minutes;
    m.count += 1;
    machineMap.set(machine, m);
  };

  for (const e of entries) {
    if (e.stops && e.stops.length > 0) {
      for (const s of e.stops) {
        push(e.machine, s.reason, s.minutes);
      }
    } else if (e.downtimeMin > 0) {
      push(e.machine, e.stopReason || 'Parada apontada', e.downtimeMin);
    }
  }

  for (const st of machineStops) {
    push(st.machine, st.reason, st.durationMin);
  }

  const byReason = Array.from(reasonMap.entries())
    .map(([reason, v]) => ({
      reason,
      minutes: v.minutes,
      hours: v.minutes / 60,
      count: v.count,
    }))
    .sort((a, b) => b.minutes - a.minutes);

  const byMachine = Array.from(machineMap.entries())
    .map(([machine, v]) => ({
      machine,
      minutes: v.minutes,
      hours: v.minutes / 60,
      count: v.count,
    }))
    .sort((a, b) => b.minutes - a.minutes);

  return {
    totalMinutes,
    totalHours: totalMinutes / 60,
    totalCount,
    byReason,
    byMachine,
  };
}

export function getOrderProducedTotal(orderId: number, entries: ProductionEntry[]): number {
  return entries.reduce((sum, e) => (e.orderId === orderId ? sum + e.produced : sum), 0);
}

export function getDailyProductionSeries(entries: ProductionEntry[], days = 10) {
  const result: { dateISO: string; label: string; produced: number; rejected: number; hours: number }[] = [];
  const today = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const iso = formatDateISO(d);
    const label = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
    result.push({ dateISO: iso, label, produced: 0, rejected: 0, hours: 0 });
  }
  const byDate = new Map(result.map((r) => [r.dateISO, r]));
  for (const e of entries) {
    const bucket = byDate.get(e.startAt.slice(0, 10));
    if (bucket) {
      bucket.produced += e.produced;
      bucket.rejected += e.rejected;
      bucket.hours += getEntryHours(e).productiveHours;
    }
  }
  return result.map((r) => ({ ...r, hours: Number(r.hours.toFixed(2)) }));
}
