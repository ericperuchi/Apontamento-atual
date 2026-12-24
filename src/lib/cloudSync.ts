import {
  collection,
  doc,
  DocumentData,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  DEFAULT_SCHEDULE,
  HistoryEntry,
  MachineRecord,
  MachineStop,
  Order,
  OrderStatus,
  Priority,
  ProductionDatabase,
  ProductionEntry,
  WorkSchedule,
} from '../types/production';
import { compareOpAsc } from './format';
import { firestoreDb, handleFirestoreError, OperationType } from './firebase';

const MAX_LIST_LIMIT = 1500;
const MAX_BATCH_OPS = 420;

const VALID_PRIORITIES = new Set<Priority>(['Normal', 'Alta', 'Urgente']);
const VALID_STATUSES = new Set<OrderStatus>(['Em andamento', 'Finalizada']);

function clip(val: unknown, maxLen: number): string {
  const s = typeof val === 'string' ? val : val == null ? '' : String(val);
  return s.length > maxLen ? s.slice(0, maxLen) : s;
}

function safeNonNeg(val: unknown): number {
  const n = typeof val === 'number' ? val : Number(val);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function safeIntId(val: unknown): number {
  const n = Math.floor(Number(val));
  return Number.isFinite(n) && n >= 1 ? n : 1;
}

function safePriority(val: unknown): Priority {
  return typeof val === 'string' && VALID_PRIORITIES.has(val as Priority)
    ? (val as Priority)
    : 'Normal';
}

function safeStatus(val: unknown): OrderStatus {
  return typeof val === 'string' && VALID_STATUSES.has(val as OrderStatus)
    ? (val as OrderStatus)
    : 'Em andamento';
}

function sanitizeWorkspaceUpdate(db: ProductionDatabase): DocumentData {
  const sch: WorkSchedule = db.schedule ?? DEFAULT_SCHEDULE;
  return {
    workStart: clip(sch.workStart || DEFAULT_SCHEDULE.workStart, 5),
    lunchStart: clip(sch.lunchStart || DEFAULT_SCHEDULE.lunchStart, 5),
    lunchEnd: clip(sch.lunchEnd || DEFAULT_SCHEDULE.lunchEnd, 5),
    workEnd: clip(sch.workEnd || DEFAULT_SCHEDULE.workEnd, 5),
    weekdaysOnly: Boolean(sch.weekdaysOnly),
    lastImportedAt: clip(db.lastImportedAt || '', 40),
    serverUpdatedAt: serverTimestamp(),
  };
}

function sanitizeWorkspaceCreate(uid: string, db: ProductionDatabase): DocumentData {
  return {
    ownerId: uid,
    ...sanitizeWorkspaceUpdate(db),
    serverCreatedAt: serverTimestamp(),
  };
}

function sanitizeOrderUpdate(o: Order): DocumentData {
  const payload: DocumentData = {
    op: clip(o.op || 'OP', 120),
    salesOrder: clip(o.salesOrder ?? '', 120),
    salesOrderItem: clip(o.salesOrderItem ?? '', 60),
    customerPurchaseOrder: clip(o.customerPurchaseOrder ?? '', 120),
    contact: clip(o.contact ?? '', 200),
    salesperson: clip(o.salesperson ?? '', 200),
    salesOrderStatus: clip(o.salesOrderStatus ?? '', 120),
    client: clip(o.client ?? '', 300),
    productCode: clip(o.productCode ?? '', 120),
    product: clip(o.product ?? '', 500),
    quantity: safeNonNeg(o.quantity),
    unit: clip(o.unit ?? '', 40),
    issueDate: clip(o.issueDate ?? '', 20),
    priority: safePriority(o.priority),
    stage: clip(o.stage || 'Liberação de produção', 120),
    machine: clip(o.machine ?? '', 120),
    dueDate: clip(o.dueDate ?? '', 20),
    status: safeStatus(o.status),
    notes: clip(o.notes ?? '', 2000),
    updatedAt: clip(o.updatedAt ?? '', 40),
    completedAt: clip(o.completedAt ?? '', 40),
    archivedFromStage: clip(o.archivedFromStage ?? '', 120),
    serverUpdatedAt: serverTimestamp(),
  };
  if (typeof o.unitPrice === 'number' && Number.isFinite(o.unitPrice) && o.unitPrice >= 0) {
    payload.unitPrice = o.unitPrice;
  }
  if (typeof o.totalValue === 'number' && Number.isFinite(o.totalValue) && o.totalValue >= 0) {
    payload.totalValue = o.totalValue;
  }
  return payload;
}

function sanitizeOrderCreate(uid: string, o: Order): DocumentData {
  return {
    id: safeIntId(o.id),
    ownerId: uid,
    createdAt: clip(o.createdAt ?? '', 40),
    ...sanitizeOrderUpdate(o),
    serverCreatedAt: serverTimestamp(),
  };
}

function sanitizeEntryUpdate(e: ProductionEntry): DocumentData {
  const stops = Array.isArray(e.stops)
    ? e.stops.slice(0, 20).map((s) => ({
        id: clip(s.id || 's', 128),
        reason: clip(s.reason || 'Parada', 200),
        minutes: safeNonNeg(s.minutes),
        ...(s.notes ? { notes: clip(s.notes, 400) } : {}),
      }))
    : [];

  return {
    orderId: Math.max(0, Math.floor(Number(e.orderId) || 0)),
    machine: clip(e.machine ?? '', 120),
    operator: clip(e.operator ?? '', 120),
    shift: clip(e.shift || 'Turno único', 40),
    startAt: clip(e.startAt ?? '', 40),
    endAt: clip(e.endAt ?? '', 40),
    produced: safeNonNeg(e.produced),
    rejected: safeNonNeg(e.rejected),
    downtimeMin: safeNonNeg(e.downtimeMin),
    stopReason: clip(e.stopReason ?? '', 500),
    stops,
    lunchDeductedMin: safeNonNeg(e.lunchDeductedMin),
    overtimeMin: safeNonNeg(e.overtimeMin),
    overtimeOutsideRange: e.overtimeOutsideRange !== false,
    targetHour: safeNonNeg(e.targetHour),
    notes: clip(e.notes ?? '', 2000),
    serverUpdatedAt: serverTimestamp(),
  };
}

function sanitizeEntryCreate(uid: string, e: ProductionEntry): DocumentData {
  return {
    id: safeIntId(e.id),
    ownerId: uid,
    createdAt: clip(e.createdAt ?? '', 40),
    ...sanitizeEntryUpdate(e),
    serverCreatedAt: serverTimestamp(),
  };
}

function sanitizeHistoryUpdate(h: HistoryEntry): DocumentData {
  return {
    machine: clip(h.machine ?? '', 120),
    operator: clip(h.operator ?? '', 120),
    details: clip(h.details ?? '', 1000),
    serverUpdatedAt: serverTimestamp(),
  };
}

function sanitizeHistoryCreate(uid: string, h: HistoryEntry): DocumentData {
  return {
    id: safeIntId(h.id),
    ownerId: uid,
    orderId: Math.max(0, Math.floor(Number(h.orderId) || 0)),
    action: clip(h.action ?? '', 160),
    fromStage: clip(h.fromStage ?? '', 120),
    toStage: clip(h.toStage ?? '', 120),
    machine: clip(h.machine ?? '', 120),
    operator: clip(h.operator ?? '', 120),
    details: clip(h.details ?? '', 1000),
    createdAt: clip(h.createdAt ?? '', 40),
    serverCreatedAt: serverTimestamp(),
    serverUpdatedAt: serverTimestamp(),
  };
}

function sanitizeMachineUpdate(m: MachineRecord): DocumentData {
  return {
    name: clip(m.name || `Máquina ${m.id}`, 120),
    active: Boolean(m.active),
    serverUpdatedAt: serverTimestamp(),
  };
}

function sanitizeMachineCreate(uid: string, m: MachineRecord): DocumentData {
  return {
    id: safeIntId(m.id),
    ownerId: uid,
    ...sanitizeMachineUpdate(m),
    serverCreatedAt: serverTimestamp(),
  };
}

function sanitizeStopUpdate(s: MachineStop): DocumentData {
  return {
    machine: clip(s.machine ?? '', 120),
    orderId: typeof s.orderId === 'number' && s.orderId >= 0 ? Math.floor(s.orderId) : null,
    shift: clip(s.shift || 'Turno único', 40),
    operator: clip(s.operator ?? '', 120),
    startAt: clip(s.startAt ?? '', 40),
    durationMin: safeNonNeg(s.durationMin),
    reason: clip(s.reason ?? '', 200),
    notes: clip(s.notes ?? '', 2000),
    serverUpdatedAt: serverTimestamp(),
  };
}

function sanitizeStopCreate(uid: string, s: MachineStop): DocumentData {
  return {
    id: safeIntId(s.id),
    ownerId: uid,
    createdAt: clip(s.createdAt ?? '', 40),
    ...sanitizeStopUpdate(s),
    serverCreatedAt: serverTimestamp(),
  };
}

export interface CloudMetaMap {
  workspaceExists: boolean;
  ordersIds: Set<number>;
  entriesIds: Set<number>;
  historyIds: Set<number>;
  machinesIds: Set<number>;
  stopsIds: Set<number>;
}

export function createEmptyMetaMap(): CloudMetaMap {
  return {
    workspaceExists: false,
    ordersIds: new Set(),
    entriesIds: new Set(),
    historyIds: new Set(),
    machinesIds: new Set(),
    stopsIds: new Set(),
  };
}

interface BatchOp {
  type: 'set' | 'update' | 'delete';
  ref: ReturnType<typeof doc>;
  data?: DocumentData;
  onCommitted?: () => void;
}

async function commitOpsChunked(ops: BatchOp[], pathContext: string): Promise<void> {
  for (let i = 0; i < ops.length; i += MAX_BATCH_OPS) {
    const chunk = ops.slice(i, i + MAX_BATCH_OPS);
    const batch = writeBatch(firestoreDb);
    for (const op of chunk) {
      if (op.type === 'set' && op.data) {
        batch.set(op.ref, op.data);
      } else if (op.type === 'update' && op.data) {
        batch.update(op.ref, op.data);
      } else if (op.type === 'delete') {
        batch.delete(op.ref);
      }
    }
    try {
      await batch.commit();
      for (const op of chunk) {
        op.onCommitted?.();
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, pathContext);
    }
  }
}

function stableEqual(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export async function loadCloudDatabase(
  uid: string
): Promise<{ exists: boolean; db: ProductionDatabase | null; meta: CloudMetaMap }> {
  const meta = createEmptyMetaMap();
  const wsPath = `users/${uid}`;

  let wsSnap;
  try {
    wsSnap = await getDoc(doc(firestoreDb, 'users', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, wsPath);
  }

  if (!wsSnap.exists()) {
    return { exists: false, db: null, meta };
  }

  meta.workspaceExists = true;
  const wsData = wsSnap.data();

  const loadCol = async <T>(sub: string, idSet: Set<number>): Promise<T[]> => {
    const path = `users/${uid}/${sub}`;
    try {
      const q = query(
        collection(firestoreDb, 'users', uid, sub),
        where('ownerId', '==', uid),
        limit(MAX_LIST_LIMIT)
      );
      const snap = await getDocs(q);
      const out: T[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        idSet.add(safeIntId(d.id));
        const {
          ownerId: _o,
          serverCreatedAt: _sc,
          serverUpdatedAt: _su,
          ...rest
        } = d;
        void _o;
        void _sc;
        void _su;
        out.push(rest as T);
      });
      return out;
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  };

  const [orders, entries, history, machines, machineStops] = await Promise.all([
    loadCol<Order>('orders', meta.ordersIds),
    loadCol<ProductionEntry>('entries', meta.entriesIds),
    loadCol<HistoryEntry>('history', meta.historyIds),
    loadCol<MachineRecord>('machines', meta.machinesIds),
    loadCol<MachineStop>('machineStops', meta.stopsIds),
  ]);

  orders.sort((a, b) => compareOpAsc(a.op, b.op));
  machines.sort((a, b) => a.id - b.id);
  entries.sort((a, b) => a.id - b.id);
  history.sort((a, b) => a.id - b.id);
  machineStops.sort((a, b) => a.id - b.id);

  const db: ProductionDatabase = {
    orders,
    entries,
    history,
    machines,
    machineStops,
    schedule: {
      workStart: typeof wsData.workStart === 'string' ? wsData.workStart : DEFAULT_SCHEDULE.workStart,
      lunchStart: typeof wsData.lunchStart === 'string' ? wsData.lunchStart : DEFAULT_SCHEDULE.lunchStart,
      lunchEnd: typeof wsData.lunchEnd === 'string' ? wsData.lunchEnd : DEFAULT_SCHEDULE.lunchEnd,
      workEnd: typeof wsData.workEnd === 'string' ? wsData.workEnd : DEFAULT_SCHEDULE.workEnd,
      weekdaysOnly:
        typeof wsData.weekdaysOnly === 'boolean'
          ? wsData.weekdaysOnly
          : DEFAULT_SCHEDULE.weekdaysOnly,
    },
    isSampleData: false,
    lastImportedAt: typeof wsData.lastImportedAt === 'string' ? wsData.lastImportedAt : '',
  };

  return { exists: true, db, meta };
}

export async function initializeCloudWorkspace(
  uid: string,
  initialDb: ProductionDatabase,
  meta: CloudMetaMap
): Promise<CloudMetaMap> {
  const ops: BatchOp[] = [];
  ops.push({
    type: meta.workspaceExists ? 'update' : 'set',
    ref: doc(firestoreDb, 'users', uid),
    data: meta.workspaceExists
      ? sanitizeWorkspaceUpdate(initialDb)
      : sanitizeWorkspaceCreate(uid, initialDb),
    onCommitted: () => {
      meta.workspaceExists = true;
    },
  });

  for (const m of initialDb.machines) {
    const id = safeIntId(m.id);
    ops.push({
      type: 'set',
      ref: doc(firestoreDb, 'users', uid, 'machines', String(id)),
      data: sanitizeMachineCreate(uid, m),
      onCommitted: () => meta.machinesIds.add(id),
    });
  }
  for (const o of initialDb.orders) {
    const id = safeIntId(o.id);
    ops.push({
      type: 'set',
      ref: doc(firestoreDb, 'users', uid, 'orders', String(id)),
      data: sanitizeOrderCreate(uid, o),
      onCommitted: () => meta.ordersIds.add(id),
    });
  }
  for (const e of initialDb.entries) {
    const id = safeIntId(e.id);
    ops.push({
      type: 'set',
      ref: doc(firestoreDb, 'users', uid, 'entries', String(id)),
      data: sanitizeEntryCreate(uid, e),
      onCommitted: () => meta.entriesIds.add(id),
    });
  }
  for (const h of initialDb.history) {
    const id = safeIntId(h.id);
    ops.push({
      type: 'set',
      ref: doc(firestoreDb, 'users', uid, 'history', String(id)),
      data: sanitizeHistoryCreate(uid, h),
      onCommitted: () => meta.historyIds.add(id),
    });
  }
  for (const s of initialDb.machineStops) {
    const id = safeIntId(s.id);
    ops.push({
      type: 'set',
      ref: doc(firestoreDb, 'users', uid, 'machineStops', String(id)),
      data: sanitizeStopCreate(uid, s),
      onCommitted: () => meta.stopsIds.add(id),
    });
  }

  await commitOpsChunked(ops, `users/${uid}`);
  return meta;
}

export async function syncDatabaseDiff(
  uid: string,
  prev: ProductionDatabase,
  next: ProductionDatabase,
  meta: CloudMetaMap
): Promise<void> {
  const ops: BatchOp[] = [];

  if (
    !meta.workspaceExists ||
    !stableEqual(prev.schedule, next.schedule) ||
    (prev.lastImportedAt || '') !== (next.lastImportedAt || '')
  ) {
    ops.push({
      type: meta.workspaceExists ? 'update' : 'set',
      ref: doc(firestoreDb, 'users', uid),
      data: meta.workspaceExists
        ? sanitizeWorkspaceUpdate(next)
        : sanitizeWorkspaceCreate(uid, next),
      onCommitted: () => {
        meta.workspaceExists = true;
      },
    });
  }

  const diffCollection = <T extends { id: number }>(
    sub: string,
    prevItems: T[],
    nextItems: T[],
    idSet: Set<number>,
    sanitizeCreate: (item: T) => DocumentData,
    sanitizeUpdate: (item: T) => DocumentData
  ) => {
    const prevMap = new Map(prevItems.map((item) => [safeIntId(item.id), item]));
    const nextMap = new Map(nextItems.map((item) => [safeIntId(item.id), item]));

    for (const [id, item] of nextMap) {
      const oldItem = prevMap.get(id);
      const existsInCloud = idSet.has(id);
      if (!existsInCloud || !oldItem || !stableEqual(oldItem, item)) {
        ops.push({
          type: existsInCloud ? 'update' : 'set',
          ref: doc(firestoreDb, 'users', uid, sub, String(id)),
          data: existsInCloud ? sanitizeUpdate(item) : sanitizeCreate(item),
          onCommitted: () => idSet.add(id),
        });
      }
    }
    for (const id of prevMap.keys()) {
      if (!nextMap.has(id) && idSet.has(id)) {
        ops.push({
          type: 'delete',
          ref: doc(firestoreDb, 'users', uid, sub, String(id)),
          onCommitted: () => idSet.delete(id),
        });
      }
    }
  };

  diffCollection(
    'orders',
    prev.orders,
    next.orders,
    meta.ordersIds,
    (o) => sanitizeOrderCreate(uid, o),
    (o) => sanitizeOrderUpdate(o)
  );
  diffCollection(
    'entries',
    prev.entries,
    next.entries,
    meta.entriesIds,
    (e) => sanitizeEntryCreate(uid, e),
    (e) => sanitizeEntryUpdate(e)
  );
  diffCollection(
    'history',
    prev.history,
    next.history,
    meta.historyIds,
    (h) => sanitizeHistoryCreate(uid, h),
    (h) => sanitizeHistoryUpdate(h)
  );
  diffCollection(
    'machines',
    prev.machines,
    next.machines,
    meta.machinesIds,
    (m) => sanitizeMachineCreate(uid, m),
    (m) => sanitizeMachineUpdate(m)
  );
  diffCollection(
    'machineStops',
    prev.machineStops,
    next.machineStops,
    meta.stopsIds,
    (s) => sanitizeStopCreate(uid, s),
    (s) => sanitizeStopUpdate(s)
  );

  if (ops.length === 0) return;

  await commitOpsChunked(ops, `users/${uid}`);
}
