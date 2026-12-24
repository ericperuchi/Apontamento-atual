import {
  DEFAULT_MACHINES,
  DEFAULT_SCHEDULE,
  HistoryEntry,
  MachineRecord,
  MachineStop,
  Order,
  OrderStatus,
  Priority,
  ProductionDatabase,
  ProductionEntry,
  Shift,
  STAGES,
} from '../types/production';
import * as XLSX from 'xlsx';
import { compareOpAsc, formatDateISO, formatStamp, parseLocaleNumber } from './format';
import { createEmptyDatabase, createSampleDatabase } from './seedData';

export const STORAGE_KEY = 'apontamento_producao_v8_3_db';
export const OWNER_STORAGE_KEY = 'apontamento_producao_owner_uid';

function pickString(obj: Record<string, unknown>, keys: string[], fallback = ''): string {
  for (const k of keys) {
    const val = obj[k];
    if (typeof val === 'string' && val.trim() !== '') return val.trim();
    if (typeof val === 'number' && Number.isFinite(val)) return String(val);
  }
  return fallback;
}

function pickNumber(obj: Record<string, unknown>, keys: string[], fallback = 0): number {
  for (const k of keys) {
    const val = obj[k];
    if (typeof val === 'number' && Number.isFinite(val)) return val;
    if (typeof val === 'string' && val.trim() !== '') {
      const parsed = parseLocaleNumber(val);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return fallback;
}

function normalizePriority(raw: string): Priority {
  const v = raw.trim().toLowerCase();
  if (v.startsWith('urg')) return 'Urgente';
  if (v.startsWith('alt')) return 'Alta';
  return 'Normal';
}

function normalizeStatus(raw: string, stage: string): OrderStatus {
  const v = raw.trim().toLowerCase();
  if (v.includes('finaliz') || v.includes('conclu') || stage === 'Finalizada') {
    return 'Finalizada';
  }
  return 'Em andamento';
}

function normalizeShift(_raw: string): Shift {
  return 'Turno único';
}

function parseFlexibleNumber(raw: unknown): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : NaN;
  if (typeof raw !== 'string') return NaN;
  let s = raw.trim().replace(/^R\$\s*/i, '').replace(/\s+/g, '');
  if (!s) return NaN;
  const hasComma = s.includes(',');
  const hasDot = s.includes('.');
  if (hasComma && hasDot) {
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      s = s.replace(/,/g, '');
    }
  } else if (hasComma) {
    s = s.replace(',', '.');
  } else if (hasDot && /^\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, '');
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

function normalizeDateISO(raw: unknown): string {
  if (raw instanceof Date && Number.isFinite(raw.getTime())) {
    return formatDateISO(raw);
  }
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 20000 && raw < 90000) {
    // Excel serial date (epoch 1899-12-30)
    const ms = Math.round((raw - 25569) * 86400 * 1000);
    const d = new Date(ms);
    if (Number.isFinite(d.getTime())) {
      const y = d.getUTCFullYear();
      const m = String(d.getUTCMonth() + 1).padStart(2, '0');
      const day = String(d.getUTCDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    }
  }
  const s = String(raw ?? '').trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const br = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (br) {
    const year = br[3].length === 2 ? `20${br[3]}` : br[3];
    return `${year}-${br[2].padStart(2, '0')}-${br[1].padStart(2, '0')}`;
  }
  return '';
}

function cellToString(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (val instanceof Date && Number.isFinite(val.getTime())) return formatDateISO(val);
  return String(val).trim();
}

function normalizeOrder(raw: Record<string, unknown>, fallbackId: number): Order {
  const now = formatStamp();
  const stage = pickString(raw, ['stage', 'setor', 'etapa', 'sector'], STAGES[0]);
  const status = normalizeStatus(pickString(raw, ['status', 'situacao', 'situação']), stage);
  const unitPriceRaw = pickNumber(raw, ['unitPrice', 'unit_price', 'preco_unitario'], NaN);
  const totalValueRaw = pickNumber(raw, ['totalValue', 'total_value', 'valor_total'], NaN);
  return {
    id: pickNumber(raw, ['id'], fallbackId),
    op: pickString(raw, ['op', 'OP', 'numero_op', 'ordem', 'order', 'ordens_relacionadas'], ''),
    salesOrder: pickString(
      raw,
      ['salesOrder', 'sales_order', 'pedido_de_venda', 'pedido_venda', 'pedido', 'pv', 'ped', 'order_number'],
      ''
    ),
    salesOrderItem: pickString(
      raw,
      ['salesOrderItem', 'sales_order_item', 'item_do_pedido_de_venda', 'item_pedido'],
      ''
    ),
    customerPurchaseOrder: pickString(
      raw,
      ['customerPurchaseOrder', 'customer_purchase_order', 'pedido_de_compra_do_cliente', 'ordem_compra'],
      ''
    ),
    contact: pickString(raw, ['contact', 'contato', 'contato_do_pedido_de_venda'], ''),
    salesperson: pickString(raw, ['salesperson', 'vendedor', 'vendedor_do_pedido_de_venda'], ''),
    salesOrderStatus: pickString(
      raw,
      ['salesOrderStatus', 'sales_order_status', 'status_do_pedido_de_venda'],
      ''
    ),
    client: pickString(
      raw,
      ['client', 'cliente', 'customer', 'nome_cliente', 'razao_social', 'razão social', 'empresa'],
      ''
    ),
    productCode: pickString(raw, ['productCode', 'product_code', 'codigo_produto', 'codigo'], ''),
    product: pickString(raw, ['product', 'produto', 'descricao', 'descrição', 'item'], ''),
    quantity: Math.max(0, pickNumber(raw, ['quantity', 'quantidade', 'qty', 'qtd', 'programado'], 0)),
    unit: pickString(raw, ['unit', 'unidade', 'unidade_medida', 'un'], ''),
    issueDate: normalizeDateISO(raw.issueDate ?? raw.issue_date ?? raw.data_emissao ?? ''),
    unitPrice: Number.isFinite(unitPriceRaw) ? unitPriceRaw : undefined,
    totalValue: Number.isFinite(totalValueRaw) ? totalValueRaw : undefined,
    priority: normalizePriority(pickString(raw, ['priority', 'prioridade', 'urgencia', 'urgência'], 'Normal')),
    stage,
    machine: pickString(raw, ['machine', 'maquina', 'máquina'], ''),
    dueDate: normalizeDateISO(raw.dueDate ?? raw.due_date ?? raw.prazo ?? raw.entrega ?? ''),
    status,
    notes: pickString(raw, ['notes', 'observacoes', 'observações', 'obs'], ''),
    createdAt: pickString(raw, ['createdAt', 'created_at'], now),
    updatedAt: pickString(raw, ['updatedAt', 'updated_at'], now),
    completedAt: pickString(
      raw,
      ['completedAt', 'completed_at', 'finishedAt', 'finished_at', 'finalizada_em', 'data_finalizacao'],
      status === 'Finalizada' ? pickString(raw, ['updatedAt', 'updated_at'], now) : ''
    ),
    archivedFromStage: pickString(raw, ['archivedFromStage', 'archived_from_stage'], ''),
  };
}

function normalizeEntry(raw: Record<string, unknown>, fallbackId: number): ProductionEntry {
  const now = formatStamp();
  return {
    id: pickNumber(raw, ['id'], fallbackId),
    orderId: pickNumber(raw, ['orderId', 'order_id'], 0),
    machine: pickString(raw, ['machine', 'maquina', 'máquina'], ''),
    operator: pickString(raw, ['operator', 'operador'], ''),
    shift: normalizeShift(pickString(raw, ['shift', 'turno'], 'Turno único')),
    startAt: pickString(raw, ['startAt', 'start_at', 'inicio', 'início'], now),
    endAt: pickString(raw, ['endAt', 'end_at', 'fim'], now),
    produced: Math.max(0, pickNumber(raw, ['produced', 'produzido', 'quantidade_produzida'], 0)),
    rejected: Math.max(0, pickNumber(raw, ['rejected', 'rejeitado', 'refugo'], 0)),
    downtimeMin: Math.max(0, pickNumber(raw, ['downtimeMin', 'downtime_min', 'parada_min', 'parada'], 0)),
    stopReason: pickString(raw, ['stopReason', 'stop_reason', 'motivo_parada'], ''),
    stops: Array.isArray(raw.stops) ? (raw.stops as ProductionEntry['stops']) : [],
    lunchDeductedMin: Math.max(0, pickNumber(raw, ['lunchDeductedMin', 'lunch_deducted_min'], 0)),
    overtimeMin: Math.max(0, pickNumber(raw, ['overtimeMin', 'overtime_min', 'hora_extra_min'], 0)),
    overtimeOutsideRange:
      typeof raw.overtimeOutsideRange === 'boolean' ? raw.overtimeOutsideRange : true,
    targetHour: Math.max(0, pickNumber(raw, ['targetHour', 'target_hour', 'meta_hora'], 0)),
    notes: pickString(raw, ['notes', 'observacoes', 'observações', 'obs'], ''),
    createdAt: pickString(raw, ['createdAt', 'created_at'], now),
  };
}

function normalizeHistory(raw: Record<string, unknown>, fallbackId: number): HistoryEntry {
  const now = formatStamp();
  return {
    id: pickNumber(raw, ['id'], fallbackId),
    orderId: pickNumber(raw, ['orderId', 'order_id'], 0),
    action: pickString(raw, ['action', 'acao', 'ação'], 'Registro'),
    fromStage: pickString(raw, ['fromStage', 'from_stage'], ''),
    toStage: pickString(raw, ['toStage', 'to_stage'], ''),
    machine: pickString(raw, ['machine', 'maquina', 'máquina'], ''),
    operator: pickString(raw, ['operator', 'operador'], ''),
    details: pickString(raw, ['details', 'detalhes'], ''),
    createdAt: pickString(raw, ['createdAt', 'created_at'], now),
  };
}

function normalizeStop(raw: Record<string, unknown>, fallbackId: number): MachineStop {
  const now = formatStamp();
  const oid = pickNumber(raw, ['orderId', 'order_id'], 0);
  return {
    id: pickNumber(raw, ['id'], fallbackId),
    machine: pickString(raw, ['machine', 'maquina', 'máquina'], ''),
    orderId: oid > 0 ? oid : null,
    shift: normalizeShift(pickString(raw, ['shift', 'turno'], 'Turno único')),
    operator: pickString(raw, ['operator', 'operador'], ''),
    startAt: pickString(raw, ['startAt', 'start_at', 'data_hora'], now),
    durationMin: Math.max(0, pickNumber(raw, ['durationMin', 'duration_min', 'duracao_min'], 0)),
    reason: pickString(raw, ['reason', 'motivo'], 'Outro motivo'),
    notes: pickString(raw, ['notes', 'observacoes', 'observações'], ''),
    createdAt: pickString(raw, ['createdAt', 'created_at'], now),
  };
}

function normalizeDatabase(parsed: Record<string, unknown>): ProductionDatabase {
  const rawOrders = Array.isArray(parsed.orders) ? parsed.orders : [];
  const rawEntries = Array.isArray(parsed.entries ?? parsed.production_entries)
    ? ((parsed.entries ?? parsed.production_entries) as unknown[])
    : [];
  const rawHistory = Array.isArray(parsed.history) ? parsed.history : [];
  const rawStops = Array.isArray(parsed.machineStops ?? parsed.machine_stops)
    ? ((parsed.machineStops ?? parsed.machine_stops) as unknown[])
    : [];
  const rawMachines = Array.isArray(parsed.machines) ? parsed.machines : [];

  const orders = rawOrders
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item, idx) => normalizeOrder(item, idx + 1))
    .filter((o) => Boolean(o.op));

  const entries = rawEntries
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item, idx) => normalizeEntry(item, idx + 1));

  const history = rawHistory
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item, idx) => normalizeHistory(item, idx + 1));

  const machineStops = rawStops
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item, idx) => normalizeStop(item, idx + 1));

  const machines: MachineRecord[] =
    rawMachines.length > 0
      ? rawMachines.map((m, idx) => {
          if (typeof m === 'string') return { id: idx + 1, name: m, active: true };
          const obj = m as Record<string, unknown>;
          return {
            id: pickNumber(obj, ['id'], idx + 1),
            name: pickString(obj, ['name', 'nome'], `Máquina ${idx + 1}`),
            active: obj.active === 0 || obj.active === false ? false : true,
          };
        })
      : DEFAULT_MACHINES.map((name, i) => ({ id: i + 1, name, active: true }));

  // Pull any machine names referenced in orders/entries/stops that aren't in machines yet
  const knownMachines = new Set(machines.map((m) => m.name.toLowerCase()));
  let nextMachineId = nextId(machines);
  for (const name of [
    ...orders.map((o) => o.machine),
    ...entries.map((e) => e.machine),
    ...machineStops.map((s) => s.machine),
  ]) {
    const clean = name.trim();
    if (clean && !knownMachines.has(clean.toLowerCase())) {
      knownMachines.add(clean.toLowerCase());
      machines.push({ id: nextMachineId++, name: clean, active: true });
    }
  }

  // Auto-archive any order that has already reached 100% production
  const producedByOrder = new Map<number, number>();
  for (const e of entries) {
    producedByOrder.set(e.orderId, (producedByOrder.get(e.orderId) ?? 0) + e.produced);
  }
  const normalizedOrders = orders.map((o) => {
    const produced = producedByOrder.get(o.id) ?? 0;
    if (o.status !== 'Finalizada' && o.quantity > 0 && produced >= o.quantity) {
      const doneStamp = o.completedAt || o.updatedAt || formatStamp();
      return {
        ...o,
        archivedFromStage: o.archivedFromStage || o.stage,
        stage: 'Finalizada',
        status: 'Finalizada' as OrderStatus,
        completedAt: doneStamp,
      };
    }
    return o;
  }).sort((a, b) => compareOpAsc(a.op, b.op));

  const rawSchedule =
    parsed.schedule && typeof parsed.schedule === 'object'
      ? (parsed.schedule as Record<string, unknown>)
      : null;

  return {
    orders: normalizedOrders,
    history,
    machines,
    entries,
    machineStops,
    schedule: rawSchedule
      ? {
          workStart: pickString(rawSchedule, ['workStart'], DEFAULT_SCHEDULE.workStart),
          lunchStart: pickString(rawSchedule, ['lunchStart'], DEFAULT_SCHEDULE.lunchStart),
          lunchEnd: pickString(rawSchedule, ['lunchEnd'], DEFAULT_SCHEDULE.lunchEnd),
          workEnd: pickString(rawSchedule, ['workEnd'], DEFAULT_SCHEDULE.workEnd),
          weekdaysOnly:
            typeof rawSchedule.weekdaysOnly === 'boolean'
              ? rawSchedule.weekdaysOnly
              : DEFAULT_SCHEDULE.weekdaysOnly,
        }
      : { ...DEFAULT_SCHEDULE },
    isSampleData: Boolean(parsed.isSampleData),
    lastImportedAt: pickString(parsed, ['lastImportedAt', 'last_imported_at'], ''),
  };
}

export function peekLocalDatabase(): ProductionDatabase | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!Array.isArray(parsed.orders) || !Array.isArray(parsed.entries)) {
      return null;
    }
    return normalizeDatabase(parsed);
  } catch {
    return null;
  }
}

export function loadDatabase(): ProductionDatabase {
  const existing = peekLocalDatabase();
  if (existing) return existing;
  const sample = createSampleDatabase();
  saveDatabase(sample);
  return sample;
}

export function saveDatabase(db: ProductionDatabase): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch {
    // Ignore quota errors gracefully
  }
}

export function nextId(items: { id: number }[]): number {
  return items.reduce((max, item) => (item.id > max ? item.id : max), 0) + 1;
}

export function exportDatabaseJSON(db: ProductionDatabase): void {
  const payload = {
    app: 'Apontamento de Produção',
    version: '8.5',
    exportedAt: new Date().toISOString(),
    data: {
      orders: db.orders,
      history: db.history,
      machines: db.machines,
      entries: db.entries,
      machineStops: db.machineStops,
      schedule: db.schedule,
      lastImportedAt: db.lastImportedAt || '',
    },
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const dateStr = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.download = `backup_apontamento_producao_${dateStr}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function parseImportedDatabaseJSON(rawText: string): ProductionDatabase {
  const parsed = JSON.parse(rawText);
  const data = (parsed?.data ?? parsed) as Record<string, unknown>;
  if (!Array.isArray(data?.orders)) {
    throw new Error('Arquivo JSON inválido. Esperado backup contendo a lista de ordens (orders) ou lista de linhas do Excel.');
  }
  return { ...normalizeDatabase(data), isSampleData: false, lastImportedAt: formatStamp() };
}

function splitDelimitedLine(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function normalizeHeaderKey(h: string): string {
  return h
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_');
}

export interface CSVImportResult {
  db: ProductionDatabase;
  addedCount: number;
  updatedCount: number;
  entriesAdded: number;
  matchedColumns: number;
}

function findColumnIndex(headers: string[], exactAliases: string[], partialAliases: string[] = []): number {
  for (const alias of exactAliases) {
    const idx = headers.findIndex((h) => h === alias);
    if (idx >= 0) return idx;
  }
  const sortedPartials = [...partialAliases].sort((a, b) => b.length - a.length);
  for (const alias of sortedPartials) {
    const idx = headers.findIndex((h) => h.includes(alias));
    if (idx >= 0) return idx;
  }
  return -1;
}

function parseDelimitedTextToMatrix(rawText: string): unknown[][] {
  const clean = rawText.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = clean.split('\n').filter((l) => l.trim() !== '');
  if (lines.length === 0) return [];
  const first = lines[0];
  const semiCount = (first.match(/;/g) ?? []).length;
  const tabCount = (first.match(/\t/g) ?? []).length;
  const commaCount = (first.match(/,/g) ?? []).length;
  const delimiter =
    tabCount >= semiCount && tabCount >= commaCount && tabCount > 0
      ? '\t'
      : semiCount >= commaCount
        ? ';'
        : ',';
  return lines.map((l) => splitDelimitedLine(l, delimiter));
}

function parseSpreadsheetMatrix(input: string | ArrayBuffer): unknown[][] {
  if (typeof input === 'string') {
    return parseDelimitedTextToMatrix(input);
  }
  const workbook = XLSX.read(input, { type: 'array', cellDates: true });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error('Planilha Excel vazia (nenhuma aba encontrada).');
  }
  const sheet = workbook.Sheets[firstSheetName];
  return XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    raw: true,
  });
}

function mapSpreadsheetColumns(headers: string[]) {
  return {
    opCol: findColumnIndex(
      headers,
      ['op', 'numero_op', 'ordem', 'order', 'ordens_relacionadas_ao_item_do_pedido_de_venda'],
      ['ordens_relacionadas', 'ordem_relacionada', 'numero_op', 'ordem_de_producao']
    ),
    salesOrderCol: findColumnIndex(
      headers,
      ['pedido_de_venda', 'pedido_venda', 'sales_order', 'salesorder', 'pv', 'pedido'],
      ['numero_do_pedido_de_venda', 'num_pedido_venda']
    ),
    salesOrderItemCol: findColumnIndex(
      headers,
      ['item_do_pedido_de_venda', 'item_pedido_de_venda', 'item_pedido', 'item_pv', 'item'],
      ['item_do_pedido']
    ),
    customerPoCol: findColumnIndex(
      headers,
      ['pedido_de_compra_do_cliente_do_item_do_pedido_de_venda', 'pedido_de_compra_do_cliente', 'pedido_compra_cliente', 'ordem_compra', 'oc', 'po'],
      ['pedido_de_compra_do_cliente', 'pedido_compra']
    ),
    contactCol: findColumnIndex(
      headers,
      ['contato_do_pedido_de_venda', 'contato_pedido', 'contato', 'contact'],
      ['contato_do_pedido']
    ),
    salespersonCol: findColumnIndex(
      headers,
      ['vendedor_do_pedido_de_venda', 'vendedor_pedido', 'vendedor', 'salesperson', 'representante'],
      ['vendedor_do_pedido']
    ),
    clientCol: findColumnIndex(
      headers,
      ['razao_social_do_cliente_do_pedido_de_venda', 'razao_social_do_cliente', 'razao_social', 'cliente', 'client', 'customer', 'empresa'],
      ['razao_social_do_cliente', 'nome_cliente', 'razao_social']
    ),
    productCodeCol: findColumnIndex(
      headers,
      ['codigo_do_produto_do_item_do_pedido_de_venda', 'codigo_do_produto', 'codigo_produto', 'cod_produto', 'codigo', 'sku'],
      ['codigo_do_produto', 'cod_produto']
    ),
    productCol: findColumnIndex(
      headers,
      ['descricao_do_produto_do_item_do_pedido_de_venda', 'descricao_do_produto', 'descricao_produto', 'produto', 'product', 'descricao'],
      ['descricao_do_produto', 'descricao_produto']
    ),
    qtyCol: findColumnIndex(
      headers,
      [
        'quantidade_pedida_na_unidade_de_medida_do_produto',
        'quantidade_programada',
        'quantidade_pedida',
        'quantidade',
        'quantity',
        'qtd',
        'qty',
        'programado',
      ],
      ['quantidade_pedida', 'quantidade_programada']
    ),
    producedCol: findColumnIndex(
      headers,
      [
        'quantidade_produzida_do_item_do_pedido_de_venda',
        'quantidade_produzida',
        'qtd_produzida',
        'produzido',
        'produced',
      ],
      ['quantidade_produzida', 'qtd_produzida']
    ),
    unitCol: findColumnIndex(
      headers,
      ['unidade_de_medida_do_produto_do_item_do_pedido_de_venda', 'unidade_de_medida', 'unidade_medida', 'unidade', 'un', 'um', 'unit'],
      ['unidade_de_medida']
    ),
    issueDateCol: findColumnIndex(
      headers,
      ['data_de_emissao_do_pedido_de_venda', 'data_de_emissao', 'data_emissao', 'emissao', 'issue_date'],
      ['data_de_emissao', 'data_emissao']
    ),
    dueCol: findColumnIndex(
      headers,
      ['data_de_entrega_do_item_do_pedido_de_venda', 'data_de_entrega', 'data_entrega', 'prazo', 'entrega', 'due_date', 'duedate'],
      ['data_de_entrega', 'data_entrega']
    ),
    unitPriceCol: findColumnIndex(
      headers,
      ['preco_unitario_do_pedido_de_venda', 'preco_unitario', 'valor_unitario', 'unit_price'],
      ['preco_unitario', 'valor_unitario']
    ),
    totalValueCol: findColumnIndex(
      headers,
      ['valor_total_do_item_do_pedido_de_venda', 'valor_total_do_item', 'valor_total', 'total_item', 'total_value'],
      ['valor_total_do_item', 'valor_total']
    ),
    salesOrderStatusCol: findColumnIndex(
      headers,
      ['status_do_pedido_de_venda', 'status_pedido', 'situacao_pedido'],
      ['status_do_pedido']
    ),
    statusCol: findColumnIndex(
      headers,
      ['status', 'situacao'],
      []
    ),
    priorityCol: findColumnIndex(
      headers,
      ['prioridade', 'priority', 'urgencia'],
      ['prioridade', 'urgencia']
    ),
    stageCol: findColumnIndex(
      headers,
      ['setor_atual', 'setor', 'etapa', 'stage', 'sector'],
      ['setor_atual']
    ),
    machineCol: findColumnIndex(
      headers,
      ['maquina', 'machine'],
      ['maquina']
    ),
    notesCol: findColumnIndex(
      headers,
      ['observacoes', 'observacao', 'notes', 'obs'],
      ['observac']
    ),
  };
}

function isRowObjectArray(val: unknown): val is Record<string, unknown>[] {
  return (
    Array.isArray(val) &&
    val.length > 0 &&
    val.every((item) => item !== null && typeof item === 'object' && !Array.isArray(item))
  );
}

function extractRowsFromSpreadsheetJSON(parsed: unknown): Record<string, unknown>[] | null {
  if (isRowObjectArray(parsed)) return parsed;
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    const obj = parsed as Record<string, unknown>;
    const preferredKeys = ['rows', 'items', 'dados', 'data', 'planilha', 'registros', 'records', 'orders', 'sheet1'];
    for (const key of preferredKeys) {
      if (isRowObjectArray(obj[key])) return obj[key] as Record<string, unknown>[];
    }
    for (const value of Object.values(obj)) {
      if (isRowObjectArray(value)) return value;
    }
  }
  return null;
}

function rowsObjectsToMatrix(rows: Record<string, unknown>[]): unknown[][] {
  const headerSet = new Set<string>();
  for (const row of rows) {
    for (const key of Object.keys(row)) {
      if (key.trim() !== '') headerSet.add(key);
    }
  }
  const headers = Array.from(headerSet);
  if (headers.length === 0) return [];
  const dataRows = rows.map((row) => headers.map((h) => row[h] ?? ''));
  return [headers, ...dataRows];
}

function isFullAppBackupJSON(parsed: unknown): parsed is Record<string, unknown> {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return false;
  const obj = parsed as Record<string, unknown>;
  const data = (obj.data && typeof obj.data === 'object' && !Array.isArray(obj.data)
    ? obj.data
    : obj) as Record<string, unknown>;
  if (!Array.isArray(data.orders)) return false;
  const hasAppCollections =
    Array.isArray(data.entries) ||
    Array.isArray(data.history) ||
    Array.isArray(data.machines) ||
    Array.isArray(data.machineStops) ||
    Boolean(data.schedule);
  if (hasAppCollections) return true;
  if (data.orders.length === 0) return true;
  const firstOrder = data.orders[0];
  if (firstOrder && typeof firstOrder === 'object' && !Array.isArray(firstOrder)) {
    const fo = firstOrder as Record<string, unknown>;
    return 'op' in fo && 'product' in fo && 'quantity' in fo;
  }
  return false;
}

function importOrdersFromMatrix(
  matrix: unknown[][],
  currentDb: ProductionDatabase,
  mode: 'merge' | 'replace'
): CSVImportResult {
  if (matrix.length < 2) {
    throw new Error('Planilha inválida. Inclua a linha de cabeçalho e ao menos um registro.');
  }

  // Locate header row within the first 10 rows (handles ERP exports with title rows)
  let headerRowIdx = 0;
  let bestScore = -1;
  let bestCols = mapSpreadsheetColumns([]);
  let bestHeaders: string[] = [];

  for (let r = 0; r < Math.min(10, matrix.length); r += 1) {
    const candidateHeaders = (matrix[r] ?? []).map((cell) => normalizeHeaderKey(cellToString(cell)));
    const candidateCols = mapSpreadsheetColumns(candidateHeaders);
    const score = Object.values(candidateCols).filter((idx) => idx >= 0).length;
    if (score > bestScore) {
      bestScore = score;
      headerRowIdx = r;
      bestCols = candidateCols;
      bestHeaders = candidateHeaders;
    }
  }

  void bestHeaders;
  const colsMap = bestCols;
  const hasIdentifier = colsMap.opCol >= 0 || colsMap.salesOrderCol >= 0;
  if (!hasIdentifier || bestScore === 0) {
    throw new Error(
      'Nenhuma coluna reconhecida. Certifique-se de incluir "Ordens relacionadas ao item do pedido de venda", "OP" ou "Pedido de venda".'
    );
  }

  const now = formatStamp();
  const baseOrders = mode === 'replace' ? [] : currentDb.orders.map((o) => ({ ...o }));
  const baseEntries = mode === 'replace' ? [] : [...currentDb.entries];
  const baseHistory = mode === 'replace' ? [] : [...currentDb.history];
  const baseMachines = [...currentDb.machines];

  let nextOrderId = nextId(baseOrders);
  let nextEntryId = nextId(baseEntries);
  let nextHistId = nextId(baseHistory);
  let addedCount = 0;
  let updatedCount = 0;
  let entriesAdded = 0;

  const getRaw = (row: unknown[], idx: number): unknown => (idx >= 0 ? row[idx] : '');
  const getStr = (row: unknown[], idx: number): string => cellToString(getRaw(row, idx));

  for (let i = headerRowIdx + 1; i < matrix.length; i += 1) {
    const row = matrix[i];
    if (!row || row.every((c) => cellToString(c) === '')) continue;

    const salesOrder = getStr(row, colsMap.salesOrderCol);
    const salesOrderItem = getStr(row, colsMap.salesOrderItemCol);
    const opRaw = getStr(row, colsMap.opCol);
    const op =
      opRaw ||
      (salesOrder ? `PV-${salesOrder}${salesOrderItem ? `-${salesOrderItem}` : ''}` : '');
    if (!op) continue;

    const customerPurchaseOrder = getStr(row, colsMap.customerPoCol);
    const contact = getStr(row, colsMap.contactCol);
    const salesperson = getStr(row, colsMap.salespersonCol);
    const client = getStr(row, colsMap.clientCol);
    const productCode = getStr(row, colsMap.productCodeCol);
    const productDesc = getStr(row, colsMap.productCol);
    const product = productDesc || productCode || op;
    const unit = getStr(row, colsMap.unitCol);
    const qtyRaw = colsMap.qtyCol >= 0 ? parseFlexibleNumber(getRaw(row, colsMap.qtyCol)) : NaN;
    const producedRaw = colsMap.producedCol >= 0 ? parseFlexibleNumber(getRaw(row, colsMap.producedCol)) : NaN;
    const unitPriceRaw = colsMap.unitPriceCol >= 0 ? parseFlexibleNumber(getRaw(row, colsMap.unitPriceCol)) : NaN;
    const totalValueRaw = colsMap.totalValueCol >= 0 ? parseFlexibleNumber(getRaw(row, colsMap.totalValueCol)) : NaN;
    const issueDate = colsMap.issueDateCol >= 0 ? normalizeDateISO(getRaw(row, colsMap.issueDateCol)) : '';
    const dueDate = colsMap.dueCol >= 0 ? normalizeDateISO(getRaw(row, colsMap.dueCol)) : '';
    const salesOrderStatus = getStr(row, colsMap.salesOrderStatusCol);
    const statusRaw = getStr(row, colsMap.statusCol) || salesOrderStatus;
    const stageRaw = getStr(row, colsMap.stageCol);
    const stage = stageRaw || (normalizeStatus(statusRaw, '') === 'Finalizada' ? 'Finalizada' : STAGES[0]);
    const priority = colsMap.priorityCol >= 0 ? normalizePriority(getStr(row, colsMap.priorityCol)) : 'Normal';
    const status = statusRaw ? normalizeStatus(statusRaw, stage) : normalizeStatus('', stage);
    const notes = getStr(row, colsMap.notesCol);

    const existingIdx = baseOrders.findIndex((o) => {
      if (o.op.toLowerCase() === op.toLowerCase()) return true;
      if (
        salesOrder &&
        salesOrderItem &&
        (o.salesOrder ?? '').toLowerCase() === salesOrder.toLowerCase() &&
        (o.salesOrderItem ?? '').toLowerCase() === salesOrderItem.toLowerCase()
      ) {
        return true;
      }
      return false;
    });

    if (existingIdx >= 0) {
      const prev = baseOrders[existingIdx];
      const nextStatus = statusRaw ? status : prev.status;
      baseOrders[existingIdx] = {
        ...prev,
        op: opRaw || prev.op,
        salesOrder: salesOrder || prev.salesOrder || '',
        salesOrderItem: salesOrderItem || prev.salesOrderItem || '',
        customerPurchaseOrder: customerPurchaseOrder || prev.customerPurchaseOrder || '',
        contact: contact || prev.contact || '',
        salesperson: salesperson || prev.salesperson || '',
        salesOrderStatus: salesOrderStatus || prev.salesOrderStatus || '',
        client: client || prev.client || '',
        productCode: productCode || prev.productCode || '',
        product: productDesc || prev.product,
        quantity: Number.isFinite(qtyRaw) && qtyRaw > 0 ? qtyRaw : prev.quantity,
        unit: unit || prev.unit || '',
        issueDate: issueDate || prev.issueDate || '',
        unitPrice: Number.isFinite(unitPriceRaw) ? unitPriceRaw : prev.unitPrice,
        totalValue: Number.isFinite(totalValueRaw) ? totalValueRaw : prev.totalValue,
        priority: colsMap.priorityCol >= 0 && getStr(row, colsMap.priorityCol) ? priority : prev.priority,
        stage: stageRaw || (nextStatus === 'Finalizada' ? 'Finalizada' : prev.stage),
        machine: prev.machine,
        dueDate: dueDate || prev.dueDate,
        status: nextStatus,
        notes: notes || prev.notes,
        updatedAt: now,
        completedAt: nextStatus === 'Finalizada' ? prev.completedAt || now : '',
      };

      const orderEntries = baseEntries.filter((e) => e.orderId === prev.id);
      const importedEntryIdx = baseEntries.findIndex(
        (e) =>
          e.orderId === prev.id &&
          e.notes.toLowerCase().includes('importad')
      );
      if (colsMap.producedCol >= 0 && Number.isFinite(producedRaw) && producedRaw >= 0) {
        if (importedEntryIdx >= 0) {
          const manualTotal = orderEntries
            .filter((e) => e.id !== baseEntries[importedEntryIdx].id)
            .reduce((sum, e) => sum + e.produced, 0);
          const nextImportedProduced =
            manualTotal === 0 ? producedRaw : Math.max(0, producedRaw - manualTotal);
          if (baseEntries[importedEntryIdx].produced !== nextImportedProduced) {
            baseEntries[importedEntryIdx] = {
              ...baseEntries[importedEntryIdx],
              produced: nextImportedProduced,
              endAt: now,
              notes: 'Saldo produzido atualizado conforme a última importação',
            };
            entriesAdded += 1;
          }
        } else if (orderEntries.length === 0 && producedRaw > 0) {
          baseEntries.push({
            id: nextEntryId++,
            orderId: prev.id,
            machine: prev.machine || '',
            operator: '',
            shift: 'Turno único',
            startAt: now,
            endAt: now,
            produced: producedRaw,
            rejected: 0,
            downtimeMin: 0,
            stopReason: '',
            stops: [],
            lunchDeductedMin: 0,
            overtimeMin: 0,
            overtimeOutsideRange: true,
            targetHour: 0,
            notes: 'Saldo produzido importado da planilha Excel',
            createdAt: now,
          });
          entriesAdded += 1;
        } else if (orderEntries.length > 0) {
          const manualTotal = orderEntries.reduce((sum, e) => sum + e.produced, 0);
          if (producedRaw > manualTotal) {
            baseEntries.push({
              id: nextEntryId++,
              orderId: prev.id,
              machine: prev.machine || '',
              operator: '',
              shift: 'Turno único',
              startAt: now,
              endAt: now,
              produced: producedRaw - manualTotal,
              rejected: 0,
              downtimeMin: 0,
              stopReason: '',
              stops: [],
              lunchDeductedMin: 0,
              overtimeMin: 0,
              overtimeOutsideRange: true,
              targetHour: 0,
              notes: 'Saldo atualizado conforme a última importação',
              createdAt: now,
            });
            entriesAdded += 1;
          }
        }
      }

      baseHistory.push({
        id: nextHistId++,
        orderId: prev.id,
        action: 'OP atualizada (importação)',
        fromStage: prev.stage,
        toStage: baseOrders[existingIdx].stage,
        machine: prev.machine || '',
        operator: '',
        details:
          [
            salesOrder ? `PV: ${salesOrder}${salesOrderItem ? ` (item ${salesOrderItem})` : ''}` : '',
            Number.isFinite(qtyRaw) && qtyRaw > 0 ? `Qtd: ${qtyRaw}` : '',
            Number.isFinite(producedRaw) && producedRaw >= 0 ? `Prod.: ${producedRaw}` : '',
          ]
            .filter(Boolean)
            .join(' · ') || 'Dados atualizados pela última importação',
        createdAt: now,
      });

      updatedCount += 1;
    } else {
      const newOrder: Order = {
        id: nextOrderId++,
        op,
        salesOrder,
        salesOrderItem,
        customerPurchaseOrder,
        contact,
        salesperson,
        salesOrderStatus,
        client,
        productCode,
        product,
        quantity: Number.isFinite(qtyRaw) && qtyRaw > 0 ? qtyRaw : 0,
        unit,
        issueDate,
        unitPrice: Number.isFinite(unitPriceRaw) ? unitPriceRaw : undefined,
        totalValue: Number.isFinite(totalValueRaw) ? totalValueRaw : undefined,
        priority,
        stage,
        machine: '',
        dueDate,
        status,
        notes,
        createdAt: now,
        updatedAt: now,
        completedAt: status === 'Finalizada' ? now : '',
      };
      baseOrders.push(newOrder);
      baseHistory.push({
        id: nextHistId++,
        orderId: newOrder.id,
        action: 'OP importada',
        fromStage: '',
        toStage: newOrder.stage,
        machine: '',
        operator: '',
        details:
          [
            salesOrder ? `PV: ${salesOrder}${salesOrderItem ? ` (item ${salesOrderItem})` : ''}` : '',
            client ? `Cliente: ${client}` : '',
            customerPurchaseOrder ? `OC cliente: ${customerPurchaseOrder}` : '',
          ]
            .filter(Boolean)
            .join(' · ') || 'Importada via planilha Excel',
        createdAt: now,
      });
      addedCount += 1;

      if (Number.isFinite(producedRaw) && producedRaw > 0) {
        baseEntries.push({
          id: nextEntryId++,
          orderId: newOrder.id,
          machine: '',
          operator: '',
          shift: 'Turno único',
          startAt: now,
          endAt: now,
          produced: producedRaw,
          rejected: 0,
          downtimeMin: 0,
          stopReason: '',
          stops: [],
          lunchDeductedMin: 0,
          overtimeMin: 0,
          overtimeOutsideRange: true,
          targetHour: 0,
          notes: 'Saldo inicial importado da planilha Excel',
          createdAt: now,
        });
        entriesAdded += 1;
      }
    }
  }

  // Auto-archive any imported/merged order that reached >= 100%
  const producedTotals = new Map<number, number>();
  for (const e of baseEntries) {
    producedTotals.set(e.orderId, (producedTotals.get(e.orderId) ?? 0) + e.produced);
  }
  for (let i = 0; i < baseOrders.length; i += 1) {
    const o = baseOrders[i];
    const totalProd = producedTotals.get(o.id) ?? 0;
    if (o.status !== 'Finalizada' && o.quantity > 0 && totalProd >= o.quantity) {
      baseOrders[i] = {
        ...o,
        archivedFromStage: o.archivedFromStage || o.stage,
        stage: 'Finalizada',
        status: 'Finalizada',
        updatedAt: now,
        completedAt: o.completedAt || now,
      };
    }
  }

  baseOrders.sort((a, b) => compareOpAsc(a.op, b.op));

  if (addedCount === 0 && updatedCount === 0) {
    throw new Error('Nenhuma ordem válida encontrada nas linhas da planilha.');
  }

  return {
    db: {
      ...currentDb,
      orders: baseOrders,
      entries: baseEntries,
      history: baseHistory,
      machines: baseMachines,
      machineStops: mode === 'replace' ? [] : currentDb.machineStops,
      isSampleData: false,
      lastImportedAt: now,
    },
    addedCount,
    updatedCount,
    entriesAdded,
    matchedColumns: bestScore,
  };
}

export function importOrdersFromSpreadsheet(
  input: string | ArrayBuffer,
  currentDb: ProductionDatabase,
  mode: 'merge' | 'replace'
): CSVImportResult {
  const matrix = parseSpreadsheetMatrix(input);
  return importOrdersFromMatrix(matrix, currentDb, mode);
}

export interface JSONImportResult {
  db: ProductionDatabase;
  summaryMessage: string;
  kind: 'backup' | 'spreadsheet';
}

export function importFromJSONFile(
  rawText: string,
  currentDb: ProductionDatabase,
  mode: 'merge' | 'replace' = 'merge'
): JSONImportResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Arquivo JSON inválido. Verifique a formatação do arquivo.');
  }

  // Case 1: Full app backup snapshot (.json)
  if (isFullAppBackupJSON(parsed)) {
    const obj = parsed as Record<string, unknown>;
    const data = (obj.data && typeof obj.data === 'object' && !Array.isArray(obj.data)
      ? obj.data
      : obj) as Record<string, unknown>;
    const normalized = {
      ...normalizeDatabase(data),
      isSampleData: false,
      lastImportedAt: formatStamp(),
    };
    const uniqueClients = new Set(
      normalized.orders.map((o) => (o.client ?? '').trim().toLowerCase()).filter(Boolean)
    ).size;
    return {
      kind: 'backup',
      db: normalized,
      summaryMessage: `Backup atualizado: ${normalized.orders.length} OP(s), ${uniqueClients} cliente(s), ${normalized.entries.length} apontamento(s) e ${normalized.machineStops.length} parada(s).`,
    };
  }

  // Case 2: Excel spreadsheet converted to JSON (array of row objects or wrapped sheet)
  const rows = extractRowsFromSpreadsheetJSON(parsed);
  if (!rows) {
    throw new Error(
      'JSON não reconhecido. Use um backup (.json) do programa ou um JSON exportado do Excel contendo uma lista de pedidos/ordens.'
    );
  }
  const matrix = rowsObjectsToMatrix(rows);
  const result = importOrdersFromMatrix(matrix, currentDb, mode);
  const parts = [
    result.addedCount > 0 ? `${result.addedCount} nova(s)` : '',
    result.updatedCount > 0 ? `${result.updatedCount} atualizada(s)` : '',
    result.entriesAdded > 0 ? `${result.entriesAdded} saldo(s) atualizado(s)` : '',
    result.matchedColumns > 0 ? `${result.matchedColumns} coluna(s) lida(s)` : '',
  ].filter(Boolean);
  return {
    kind: 'spreadsheet',
    db: result.db,
    summaryMessage: `JSON do Excel importado: ${parts.join(', ')}.`,
  };
}

export function importOrdersFromCSV(
  rawText: string,
  currentDb: ProductionDatabase,
  mode: 'merge' | 'replace'
): CSVImportResult {
  return importOrdersFromSpreadsheet(rawText, currentDb, mode);
}

export { createEmptyDatabase, createSampleDatabase };
