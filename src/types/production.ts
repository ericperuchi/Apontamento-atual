export const STAGES = [
  'Liberação de produção',
  'Ferramentaria',
  'Guilhotina',
  'Puncionadeira paralelo',
  'Puncionadeira cônico',
  'Corte a laser',
  'Máquina Amada',
  'Dobradeira',
  'Calandra',
  'Solda',
  'Expedição',
  'Finalizada',
] as const;

export type Stage = (typeof STAGES)[number];

export const DEFAULT_MACHINES: string[] = [
  ...Array.from({ length: 12 }, (_, i) => `Paralelo ${i + 1}`),
  ...Array.from({ length: 9 }, (_, i) => `Cônico ${i + 1}`),
  'Guilhotina',
  'Corte a laser',
  'Máquina Amada',
  'Dobradeira',
  'Calandra',
  'Solda',
];

export const SHIFTS = ['Turno único'] as const;
export type Shift = (typeof SHIFTS)[number];

export const PRIORITIES = ['Normal', 'Alta', 'Urgente'] as const;
export type Priority = (typeof PRIORITIES)[number];

export type OrderStatus = 'Em andamento' | 'Finalizada';

export const STOP_REASONS = [
  'Setup / troca de ferramenta',
  'Troca de punção / matriz',
  'Manutenção corretiva',
  'Manutenção preventiva',
  'Falta de material',
  'Ajuste de máquina',
  'Inspeção de qualidade',
  'Limpeza / lubrificação',
  'Falta de energia / ar',
  'Outro motivo',
] as const;

export interface WorkSchedule {
  workStart: string; // HH:MM
  lunchStart: string; // HH:MM
  lunchEnd: string; // HH:MM
  workEnd: string; // HH:MM
  weekdaysOnly: boolean; // seg a sexta
}

export const DEFAULT_SCHEDULE: WorkSchedule = {
  workStart: '06:30',
  lunchStart: '11:00',
  lunchEnd: '12:00',
  workEnd: '15:54',
  weekdaysOnly: true,
};

// 06:30–11:00 (4h30) + 12:00–15:54 (3h54) = 8h24 = 8.4h
export const SHIFT_REFERENCE_HOURS = 8.4;

export interface EntryStopItem {
  id: string;
  reason: string;
  minutes: number;
  notes?: string;
}

export interface Order {
  id: number;
  op: string;
  salesOrder?: string;
  salesOrderItem?: string;
  customerPurchaseOrder?: string;
  contact?: string;
  salesperson?: string;
  salesOrderStatus?: string;
  client?: string;
  productCode?: string;
  product: string;
  quantity: number;
  unit?: string;
  issueDate?: string; // YYYY-MM-DD or ''
  unitPrice?: number;
  totalValue?: number;
  priority: Priority;
  stage: string;
  machine: string;
  dueDate: string; // YYYY-MM-DD or ''
  status: OrderStatus;
  notes: string;
  createdAt: string; // YYYY-MM-DD HH:mm:ss
  updatedAt: string; // YYYY-MM-DD HH:mm:ss
  completedAt?: string; // YYYY-MM-DD HH:mm:ss
  archivedFromStage?: string;
}

export interface HistoryEntry {
  id: number;
  orderId: number;
  action: string;
  fromStage: string;
  toStage: string;
  machine: string;
  operator: string;
  details: string;
  createdAt: string; // YYYY-MM-DD HH:mm:ss
}

export interface MachineRecord {
  id: number;
  name: string;
  active: boolean;
}

export interface ProductionEntry {
  id: number;
  orderId: number;
  machine: string;
  operator: string;
  shift: Shift;
  startAt: string; // YYYY-MM-DD HH:mm:ss
  endAt: string; // YYYY-MM-DD HH:mm:ss
  produced: number;
  rejected: number;
  downtimeMin: number; // total parada de máquina (min)
  stopReason: string;
  stops?: EntryStopItem[]; // lista detalhada de paradas
  lunchDeductedMin?: number; // almoço descontado (seg–sex 11:00–12:00)
  overtimeMin?: number; // hora extra editável (min)
  overtimeOutsideRange?: boolean; // se true, soma ao período bruto; se false, já está dentro de startAt–endAt
  targetHour: number;
  notes: string;
  createdAt: string; // YYYY-MM-DD HH:mm:ss
}

export interface MachineStop {
  id: number;
  machine: string;
  orderId?: number | null;
  shift: Shift;
  operator: string;
  startAt: string; // YYYY-MM-DD HH:mm:ss
  durationMin: number;
  reason: string;
  notes: string;
  createdAt: string; // YYYY-MM-DD HH:mm:ss
}

export interface ProductionDatabase {
  orders: Order[];
  history: HistoryEntry[];
  machines: MachineRecord[];
  entries: ProductionEntry[];
  machineStops: MachineStop[];
  schedule: WorkSchedule;
  isSampleData: boolean;
  lastImportedAt?: string;
}

export type AlertLevel = 'ATRASADA' | 'PARADA' | 'URGENTE';

export interface AlertItem {
  id: string;
  orderId: number;
  level: AlertLevel;
  op: string;
  stage: string;
  message: string;
}

export type AppView =
  | 'dashboard'
  | 'orders'
  | 'archived'
  | 'entries'
  | 'reports'
  | 'load'
  | 'machines';

export interface EfficiencyRow {
  key: string;
  machine: string;
  shift: string;
  operator: string;
  records: number;
  produced: number;
  rejected: number;
  grossHours: number;
  lunchHours: number;
  downtimeHours: number;
  overtimeHours: number;
  productiveHours: number;
  expected: number;
  efficiency: number; // %
  scrapRate: number; // %
}

export interface MachineLoadRow {
  machine: string;
  productiveHours: number;
  downtimeHours: number;
  overtimeHours: number;
  capacityHours: number;
  loadPct: number;
  businessDays: number;
  produced: number;
  records: number;
  stopRecords: number;
}
