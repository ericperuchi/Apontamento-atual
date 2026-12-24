import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import {
  Activity,
  Archive,
  BarChart3,
  ClipboardList,
  Clock,
  Cog,
  Database,
  Gauge,
  LayoutDashboard,
  LogOut,
  Menu,
  MonitorDown,
  Plus,
  X,
} from 'lucide-react';
import {
  AppView,
  MachineStop,
  Order,
  Priority,
  ProductionDatabase,
  ProductionEntry,
  STAGES,
  WorkSchedule,
} from './types/production';
import {
  createEmptyDatabase,
  createSampleDatabase,
  nextId,
  OWNER_STORAGE_KEY,
  peekLocalDatabase,
  saveDatabase,
} from './lib/storage';
import { compareOpAsc, formatDateTimeBR, formatNumber, formatStamp } from './lib/format';
import { auth, testConnection } from './lib/firebase';
import {
  CloudMetaMap,
  createEmptyMetaMap,
  initializeCloudWorkspace,
  loadCloudDatabase,
  syncDatabaseDiff,
} from './lib/cloudSync';
import { CloudAuthGate } from './components/CloudAuthGate';
import { DashboardView } from './components/DashboardView';
import { OrderQuickFilter, OrdersView } from './components/OrdersView';
import { ArchivedOrdersView } from './components/ArchivedOrdersView';
import { EntriesView } from './components/EntriesView';
import { ReportsView } from './components/ReportsView';
import { LoadView } from './components/LoadView';
import { MachinesView } from './components/MachinesView';
import { OrderFormModal } from './components/OrderFormModal';
import { TransferModal } from './components/TransferModal';
import { HistoryModal } from './components/HistoryModal';
import { EntryFormModal } from './components/EntryFormModal';
import { EditOrderEntriesModal } from './components/EditOrderEntriesModal';
import { StopFormModal } from './components/StopFormModal';
import { ScheduleModal } from './components/ScheduleModal';
import { BackupModal } from './components/BackupModal';
import { Modal } from './components/Modal';
import { ToastContainer, ToastMessage } from './components/Toast';
import { usePWAInstall } from './hooks/usePWAInstall';

const NAV_ITEMS: { id: AppView; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'orders', label: 'Ordens de produção', icon: ClipboardList },
  { id: 'archived', label: 'Ordens arquivadas', icon: Archive },
  { id: 'entries', label: 'Apontamentos', icon: Activity },
  { id: 'reports', label: 'Eficiência e turno', icon: BarChart3 },
  { id: 'load', label: 'Carga das máquinas', icon: Gauge },
  { id: 'machines', label: 'Cadastro de máquinas', icon: Cog },
];

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [cloudReady, setCloudReady] = useState(false);
  const [cloudError, setCloudError] = useState('');
  const [cloudErrorCode, setCloudErrorCode] = useState('');
  const [cloudReloadKey, setCloudReloadKey] = useState(0);

  const [db, setDb] = useState<ProductionDatabase>(() => createEmptyDatabase());
  const [view, setView] = useState<AppView>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarHoverOpen, setSidebarHoverOpen] = useState(false);

  // Filters synced when drilling down from Dashboard
  const [ordersQuickFilter, setOrdersQuickFilter] = useState<OrderQuickFilter>('active');
  const [ordersStageFilter, setOrdersStageFilter] = useState('');

  // Modals state
  const [orderModalOpen, setOrderModalOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState<Order | null>(null);
  const [transferOrder, setTransferOrder] = useState<Order | null>(null);
  const [historyOrder, setHistoryOrder] = useState<Order | null>(null);
  const [entryModalOpen, setEntryModalOpen] = useState(false);
  const [entryInitialOrderId, setEntryInitialOrderId] = useState<number | undefined>(undefined);
  const [editingEntry, setEditingEntry] = useState<ProductionEntry | null>(null);
  const [editEntriesOrder, setEditEntriesOrder] = useState<Order | null>(null);
  const [stopModalOpen, setStopModalOpen] = useState(false);
  const [editingStop, setEditingStop] = useState<MachineStop | null>(null);
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
  const [backupModalOpen, setBackupModalOpen] = useState(false);
  const [installGuideOpen, setInstallGuideOpen] = useState(false);

  // Toasts
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const toastSeq = useRef(1);

  const { canPrompt, isInstalled, promptInstall } = usePWAInstall();

  const notify = useCallback((text: string, type: 'success' | 'error' = 'success') => {
    const id = toastSeq.current++;
    setToasts((prev) => [...prev.slice(-3), { id, type, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const latestDbRef = useRef(db);
  latestDbRef.current = db;
  const latestUserRef = useRef(user);
  latestUserRef.current = user;
  const cloudReadyRef = useRef(cloudReady);
  cloudReadyRef.current = cloudReady;

  const cloudMetaRef = useRef<CloudMetaMap>(createEmptyMetaMap());
  const lastSyncedDbRef = useRef<ProductionDatabase | null>(null);
  const syncTimerRef = useRef<number | null>(null);
  const syncChainRef = useRef<Promise<void>>(Promise.resolve());
  const pendingSyncRef = useRef(false);
  const lastSyncErrorAtRef = useRef(0);

  const parseCloudError = (err: unknown): { text: string; code: string } => {
    const raw = err instanceof Error ? err.message : String(err);
    let inner = raw;
    let path = '';
    let op = '';
    try {
      const parsed = JSON.parse(raw) as {
        error?: string;
        path?: string | null;
        operationType?: string;
      };
      if (parsed && typeof parsed.error === 'string') {
        inner = parsed.error;
        path = parsed.path ?? '';
        op = parsed.operationType ?? '';
      }
    } catch {
      // raw string error
    }
    const lower = inner.toLowerCase();
    const detail = [op, path].filter(Boolean).join(' ');
    if (lower.includes('permission-denied') || lower.includes('insufficient permissions')) {
      return {
        text: 'Sem permissão para acessar seu banco na nuvem. Verifique se sua conta Google tem e-mail verificado.',
        code: `permission-denied${detail ? ` (${detail})` : ''}`,
      };
    }
    if (lower.includes('resource-exhausted') || lower.includes('quota')) {
      return {
        text: 'Limite diário do banco na nuvem atingido. Tente novamente mais tarde.',
        code: 'resource-exhausted',
      };
    }
    if (lower.includes('failed-precondition') || lower.includes('index')) {
      return {
        text: 'O banco na nuvem precisa concluir uma configuração de índice.',
        code: `failed-precondition${detail ? ` (${detail})` : ''}`,
      };
    }
    if (lower.includes('offline') || lower.includes('unavailable') || lower.includes('network')) {
      return {
        text: 'Não foi possível conectar à nuvem. Verifique sua internet e tente novamente.',
        code: 'unavailable',
      };
    }
    return {
      text: 'Não foi possível concluir a comunicação com a nuvem. Tente novamente.',
      code: inner.slice(0, 80),
    };
  };

  const flushCloudSync = useCallback((): Promise<void> => {
    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }
    const activeUser = latestUserRef.current;
    if (!activeUser || !cloudReadyRef.current || !lastSyncedDbRef.current) {
      return syncChainRef.current;
    }
    const snapshot = latestDbRef.current;
    const uid = activeUser.uid;
    pendingSyncRef.current = true;
    syncChainRef.current = syncChainRef.current.then(async () => {
      const currentUser = latestUserRef.current;
      const prevSynced = lastSyncedDbRef.current;
      if (!currentUser || currentUser.uid !== uid || !cloudReadyRef.current || !prevSynced) {
        pendingSyncRef.current = false;
        return;
      }
      if (prevSynced === snapshot) {
        pendingSyncRef.current = false;
        return;
      }
      try {
        await syncDatabaseDiff(uid, prevSynced, snapshot, cloudMetaRef.current);
        lastSyncedDbRef.current = snapshot;
        if (latestDbRef.current === snapshot) {
          pendingSyncRef.current = false;
        }
      } catch (err) {
        pendingSyncRef.current = false;
        const { text, code } = parseCloudError(err);
        const now = Date.now();
        if (now - lastSyncErrorAtRef.current > 6000) {
          lastSyncErrorAtRef.current = now;
          notify(`${text} [${code}]`, 'error');
        }
      }
    });
    return syncChainRef.current;
  }, [notify]);

  useEffect(() => {
    void testConnection();
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
      pendingSyncRef.current = false;
      if (!nextUser) {
        setUser(null);
        setCloudReady(false);
        setCloudError('');
        setCloudErrorCode('');
        lastSyncedDbRef.current = null;
        cloudMetaRef.current = createEmptyMetaMap();
        setDb(createEmptyDatabase());
        setAuthReady(true);
        return;
      }
      setUser(nextUser);
      setCloudReady(false);
      setCloudError('');
      setCloudErrorCode('');
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    setCloudReady(false);
    setCloudError('');
    setCloudErrorCode('');

    const hydrate = async () => {
      try {
        const localDb = peekLocalDatabase();
        let savedOwner: string | null = null;
        try {
          savedOwner = localStorage.getItem(OWNER_STORAGE_KEY);
        } catch {
          savedOwner = null;
        }
        const canUseLocal = !savedOwner || savedOwner === user.uid;
        const localHasRealData = Boolean(
          canUseLocal &&
            localDb &&
            !localDb.isSampleData &&
            (localDb.orders.length > 0 ||
              localDb.entries.length > 0 ||
              localDb.machineStops.length > 0)
        );

        const result = await loadCloudDatabase(user.uid);
        if (cancelled) return;

        const cloudHasRealData = Boolean(
          result.exists &&
            result.db &&
            (result.db.orders.length > 0 ||
              result.db.entries.length > 0 ||
              result.db.machineStops.length > 0)
        );

        const persistOwner = () => {
          try {
            localStorage.setItem(OWNER_STORAGE_KEY, user.uid);
          } catch {
            // Ignore storage errors
          }
        };

        if (cloudHasRealData && result.db) {
          cloudMetaRef.current = result.meta;
          lastSyncedDbRef.current = result.db;
          saveDatabase(result.db);
          persistOwner();
          setDb(result.db);
          setCloudReady(true);
          return;
        }

        if (localHasRealData && localDb) {
          if (result.exists && result.db) {
            await syncDatabaseDiff(user.uid, result.db, localDb, result.meta);
            if (cancelled) return;
            cloudMetaRef.current = result.meta;
          } else {
            const initializedMeta = await initializeCloudWorkspace(user.uid, localDb, result.meta);
            if (cancelled) return;
            cloudMetaRef.current = initializedMeta;
          }
          lastSyncedDbRef.current = localDb;
          saveDatabase(localDb);
          persistOwner();
          setDb(localDb);
          setCloudReady(true);
          notify('Seus dados locais foram recuperados e salvos na nuvem.');
          return;
        }

        if (result.exists && result.db) {
          cloudMetaRef.current = result.meta;
          lastSyncedDbRef.current = result.db;
          saveDatabase(result.db);
          persistOwner();
          setDb(result.db);
          setCloudReady(true);
          return;
        }

        const initialDb = createEmptyDatabase();
        const initializedMeta = await initializeCloudWorkspace(user.uid, initialDb, result.meta);
        if (cancelled) return;

        cloudMetaRef.current = initializedMeta;
        lastSyncedDbRef.current = initialDb;
        saveDatabase(initialDb);
        persistOwner();
        setDb(initialDb);
        setCloudReady(true);
      } catch (err) {
        if (cancelled) return;
        const { text, code } = parseCloudError(err);
        setCloudError(text);
        setCloudErrorCode(code);
      }
    };

    void hydrate();
    return () => {
      cancelled = true;
    };
  }, [user, cloudReloadKey, notify]);

  useEffect(() => {
    if (!cloudReady || !user) return;
    saveDatabase(db);
    if (lastSyncedDbRef.current === db) return;
    pendingSyncRef.current = true;
    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
    }
    syncTimerRef.current = window.setTimeout(() => {
      syncTimerRef.current = null;
      void flushCloudSync();
    }, 120);
  }, [db, cloudReady, user, flushCloudSync]);

  useEffect(() => {
    const flush = () => {
      if (!cloudReadyRef.current || !latestUserRef.current) return;
      saveDatabase(latestDbRef.current);
      void flushCloudSync();
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (pendingSyncRef.current && cloudReadyRef.current && latestUserRef.current) {
        flush();
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', handleBeforeUnload);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
    };
  }, [flushCloudSync]);

  const handleSignOut = async () => {
    setMobileMenuOpen(false);
    setSidebarHoverOpen(false);
    if (cloudReadyRef.current && latestUserRef.current) {
      try {
        await flushCloudSync();
      } catch {
        // Proceed with sign out even if offline
      }
    }
    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }
    pendingSyncRef.current = false;
    await signOut(auth);
  };

  const activeMachineNames = useMemo(
    () => db.machines.filter((m) => m.active).map((m) => m.name),
    [db.machines]
  );

  const existingClients = useMemo(() => {
    const map = new Map<string, string>();
    for (const o of db.orders) {
      const c = (o.client ?? '').trim();
      if (c && !map.has(c.toLowerCase())) {
        map.set(c.toLowerCase(), c);
      }
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [db.orders]);

  // Handlers: Orders
  const handleSaveOrder = (payload: {
    op: string;
    salesOrder: string;
    client: string;
    product: string;
    quantity: number;
    priority: Priority;
    machine: string;
    dueDate: string;
    notes: string;
  }) => {
    const t = formatStamp();
    if (editingOrder) {
      setDb((prev) => ({
        ...prev,
        orders: prev.orders.map((o) =>
          o.id === editingOrder.id
            ? {
                ...o,
                op: payload.op,
                salesOrder: payload.salesOrder,
                client: payload.client,
                product: payload.product,
                quantity: payload.quantity,
                priority: payload.priority,
                machine: payload.machine,
                dueDate: payload.dueDate,
                notes: payload.notes,
                updatedAt: t,
              }
            : o
        ).sort((a, b) => compareOpAsc(a.op, b.op)),
        history: [
          ...prev.history,
          {
            id: nextId(prev.history),
            orderId: editingOrder.id,
            action: 'OP editada',
            fromStage: editingOrder.stage,
            toStage: editingOrder.stage,
            machine: payload.machine,
            operator: '',
            details: 'Dados cadastrais atualizados',
            createdAt: t,
          },
        ],
      }));
      notify(`${payload.op} atualizada com sucesso.`);
    } else {
      setDb((prev) => {
        const orderId = nextId(prev.orders);
        return {
          ...prev,
          isSampleData: false,
          orders: [
            ...prev.orders,
            {
              id: orderId,
              op: payload.op,
              salesOrder: payload.salesOrder,
              client: payload.client,
              product: payload.product,
              quantity: payload.quantity,
              priority: payload.priority,
              stage: STAGES[0],
              machine: payload.machine,
              dueDate: payload.dueDate,
              status: 'Em andamento' as const,
              notes: payload.notes,
              createdAt: t,
              updatedAt: t,
            },
          ].sort((a, b) => compareOpAsc(a.op, b.op)),
          history: [
            ...prev.history,
            {
              id: nextId(prev.history),
              orderId,
              action: 'OP cadastrada',
              fromStage: '',
              toStage: STAGES[0],
              machine: payload.machine,
              operator: '',
              details: 'Cadastro inicial',
              createdAt: t,
            },
          ],
        };
      });
      notify(`${payload.op} cadastrada em ${STAGES[0]}.`);
    }
    setEditingOrder(null);
  };

  const handleDeleteOrder = (order: Order) => {
    setDb((prev) => ({
      ...prev,
      orders: prev.orders.filter((o) => o.id !== order.id),
      history: prev.history.filter((h) => h.orderId !== order.id),
      entries: prev.entries.filter((e) => e.orderId !== order.id),
    }));
    notify(`${order.op} excluída.`);
  };

  const handleTransferOrder = (
    orderId: number,
    stage: string,
    machine: string,
    operator: string,
    details: string
  ) => {
    const t = formatStamp();
    setDb((prev) => {
      const target = prev.orders.find((o) => o.id === orderId);
      if (!target) return prev;
      const newStatus = stage === 'Finalizada' ? 'Finalizada' : 'Em andamento';
      const isFinishing = newStatus === 'Finalizada';
      const detailParts = [
        details,
        isFinishing ? `Finalizada em ${formatDateTimeBR(t)}` : '',
      ].filter(Boolean);
      return {
        ...prev,
        orders: prev.orders.map((o) =>
          o.id === orderId
            ? {
                ...o,
                stage,
                machine,
                status: newStatus,
                updatedAt: t,
                completedAt: isFinishing ? t : '',
                archivedFromStage: isFinishing ? target.stage : o.archivedFromStage,
              }
            : o
        ),
        history: [
          ...prev.history,
          {
            id: nextId(prev.history),
            orderId,
            action: isFinishing ? 'OP finalizada' : 'Transferência confirmada',
            fromStage: target.stage,
            toStage: stage,
            machine,
            operator,
            details: detailParts.join(' · '),
            createdAt: t,
          },
        ],
      };
    });
    notify(
      stage === 'Finalizada'
        ? `Ordem finalizada em ${formatDateTimeBR(t)}.`
        : `Ordem transferida para ${stage}.`
    );
  };

  const handleReopenOrder = (order: Order) => {
    const t = formatStamp();
    const targetStage =
      order.archivedFromStage && order.archivedFromStage !== 'Finalizada'
        ? order.archivedFromStage
        : STAGES[0];
    setDb((prev) => ({
      ...prev,
      orders: prev.orders.map((o) =>
        o.id === order.id
          ? {
              ...o,
              stage: targetStage,
              status: 'Em andamento',
              completedAt: '',
              updatedAt: t,
            }
          : o
      ),
      history: [
        ...prev.history,
        {
          id: nextId(prev.history),
          orderId: order.id,
          action: 'OP reaberta',
          fromStage: 'Finalizada',
          toStage: targetStage,
          machine: order.machine,
          operator: '',
          details: `Retornou de Ordens arquivadas para ${targetStage}`,
          createdAt: t,
        },
      ],
    }));
    notify(`${order.op} reaberta e devolvida para ${targetStage}.`);
  };

  // Handlers: Entries
  const handleSaveEntry = (payload: Omit<ProductionEntry, 'id' | 'createdAt'>) => {
    const t = formatStamp();
    const targetOrder = db.orders.find((o) => o.id === payload.orderId);
    const nextEntriesPreview = editingEntry
      ? db.entries.map((e) => (e.id === editingEntry.id ? { ...e, ...payload } : e))
      : [...db.entries, { id: nextId(db.entries), ...payload, createdAt: t }];
    const newTotal = nextEntriesPreview.reduce(
      (sum, e) => (e.orderId === payload.orderId ? sum + e.produced : sum),
      0
    );
    const shouldAutoArchive = Boolean(
      targetOrder &&
        targetOrder.status !== 'Finalizada' &&
        targetOrder.quantity > 0 &&
        newTotal >= targetOrder.quantity
    );

    if (editingEntry) {
      setDb((prev) => ({
        ...prev,
        entries: prev.entries.map((e) =>
          e.id === editingEntry.id ? { ...e, ...payload } : e
        ),
        orders: prev.orders.map((o) =>
          o.id === payload.orderId
            ? shouldAutoArchive
              ? {
                  ...o,
                  machine: payload.machine,
                  archivedFromStage: o.archivedFromStage || o.stage,
                  stage: 'Finalizada',
                  status: 'Finalizada',
                  updatedAt: t,
                  completedAt: t,
                }
              : { ...o, machine: payload.machine, updatedAt: t }
            : o
        ),
        history:
          shouldAutoArchive && targetOrder
            ? [
                ...prev.history,
                {
                  id: nextId(prev.history),
                  orderId: targetOrder.id,
                  action: 'OP arquivada automaticamente (100%)',
                  fromStage: targetOrder.stage,
                  toStage: 'Finalizada',
                  machine: payload.machine,
                  operator: payload.operator,
                  details: `Atingiu ${formatNumber(newTotal)} / ${formatNumber(targetOrder.quantity)} pçs em ${formatDateTimeBR(t)}`,
                  createdAt: t,
                },
              ]
            : prev.history,
      }));
      notify(
        shouldAutoArchive && targetOrder
          ? `${targetOrder.op} atingiu 100% e foi movida para Ordens arquivadas!`
          : 'Apontamento atualizado.'
      );
    } else {
      setDb((prev) => ({
        ...prev,
        isSampleData: false,
        entries: [
          ...prev.entries,
          {
            id: nextId(prev.entries),
            ...payload,
            createdAt: t,
          },
        ],
        orders: prev.orders.map((o) =>
          o.id === payload.orderId
            ? shouldAutoArchive
              ? {
                  ...o,
                  machine: payload.machine,
                  archivedFromStage: o.archivedFromStage || o.stage,
                  stage: 'Finalizada',
                  status: 'Finalizada',
                  updatedAt: t,
                  completedAt: t,
                }
              : { ...o, machine: payload.machine, updatedAt: t }
            : o
        ),
        history:
          shouldAutoArchive && targetOrder
            ? [
                ...prev.history,
                {
                  id: nextId(prev.history),
                  orderId: targetOrder.id,
                  action: 'OP arquivada automaticamente (100%)',
                  fromStage: targetOrder.stage,
                  toStage: 'Finalizada',
                  machine: payload.machine,
                  operator: payload.operator,
                  details: `Atingiu ${formatNumber(newTotal)} / ${formatNumber(targetOrder.quantity)} pçs em ${formatDateTimeBR(t)}`,
                  createdAt: t,
                },
              ]
            : targetOrder && targetOrder.status === 'Finalizada'
              ? [
                  ...prev.history,
                  {
                    id: nextId(prev.history),
                    orderId: targetOrder.id,
                    action: 'Apontamento em OP finalizada',
                    fromStage: 'Finalizada',
                    toStage: 'Finalizada',
                    machine: payload.machine,
                    operator: payload.operator,
                    details: `+${formatNumber(payload.produced)} pçs registradas (total: ${formatNumber(newTotal)} / ${formatNumber(targetOrder.quantity)} pçs)`,
                    createdAt: t,
                  },
                ]
              : prev.history,
      }));
      notify(
        shouldAutoArchive && targetOrder
          ? `${targetOrder.op} atingiu 100% e foi movida para Ordens arquivadas!`
          : targetOrder && targetOrder.status === 'Finalizada'
            ? `Apontamento salvo na OP finalizada ${targetOrder.op}.`
            : 'Apontamento salvo com sucesso.'
      );
    }
    setEditingEntry(null);
    setEntryInitialOrderId(undefined);
  };

  const handleDeleteEntry = (entry: ProductionEntry) => {
    setDb((prev) => {
      const nextEntries = prev.entries.filter((e) => e.id !== entry.id);
      const latestForOrder = [...nextEntries]
        .reverse()
        .find((e) => e.orderId === entry.orderId && e.machine.trim() !== '');
      return {
        ...prev,
        entries: nextEntries,
        orders: prev.orders.map((o) =>
          o.id === entry.orderId
            ? { ...o, machine: latestForOrder?.machine ?? '' }
            : o
        ),
      };
    });
    notify('Apontamento excluído.');
  };

  const handleBatchUpdateEntryQuantities = (
    orderId: number,
    updates: { id: number; produced: number; rejected: number }[]
  ) => {
    const t = formatStamp();
    const targetOrder = db.orders.find((o) => o.id === orderId);
    if (!targetOrder || updates.length === 0) return;

    const updateMap = new Map(updates.map((u) => [u.id, u]));
    const nextEntries = db.entries.map((e) => {
      const upd = updateMap.get(e.id);
      return upd ? { ...e, produced: upd.produced, rejected: upd.rejected } : e;
    });
    const newTotal = nextEntries.reduce(
      (sum, e) => (e.orderId === orderId ? sum + e.produced : sum),
      0
    );

    const shouldAutoArchive =
      targetOrder.status !== 'Finalizada' &&
      targetOrder.quantity > 0 &&
      newTotal >= targetOrder.quantity;

    setDb((prev) => ({
      ...prev,
      entries: prev.entries.map((e) => {
        const upd = updateMap.get(e.id);
        return upd ? { ...e, produced: upd.produced, rejected: upd.rejected } : e;
      }),
      orders: prev.orders.map((o) =>
        o.id === orderId
          ? shouldAutoArchive
            ? {
                ...o,
                archivedFromStage: o.archivedFromStage || o.stage,
                stage: 'Finalizada',
                status: 'Finalizada',
                updatedAt: t,
                completedAt: t,
              }
            : { ...o, updatedAt: t }
          : o
      ),
      history: [
        ...prev.history,
        {
          id: nextId(prev.history),
          orderId,
          action: shouldAutoArchive ? 'OP arquivada automaticamente (100%)' : 'Quantidade editada',
          fromStage: targetOrder.stage,
          toStage: shouldAutoArchive ? 'Finalizada' : targetOrder.stage,
          machine: targetOrder.machine,
          operator: '',
          details: shouldAutoArchive
            ? `Ajustado para ${formatNumber(newTotal)} / ${formatNumber(targetOrder.quantity)} pçs (100%) — arquivada em ${formatDateTimeBR(t)}`
            : `${updates.length} apontamento${updates.length > 1 ? 's' : ''} ajustado${updates.length > 1 ? 's' : ''} (total produzido: ${formatNumber(newTotal)} / ${formatNumber(targetOrder.quantity)} pçs)`,
          createdAt: t,
        },
      ],
    }));

    notify(
      shouldAutoArchive
        ? `${targetOrder.op} atingiu 100% e foi movida para Ordens arquivadas!`
        : `Quantidades da ${targetOrder.op} atualizadas (total: ${formatNumber(newTotal)} / ${formatNumber(targetOrder.quantity)} pçs).`
    );
  };

  const handleFinalizeTask = (payload: {
    orderId: number;
    entryPayload: Omit<ProductionEntry, 'id' | 'createdAt'>;
    addedRemaining: number;
    previousTotal: number;
    finalTotal: number;
  }) => {
    const t = formatStamp();
    const targetOrder = db.orders.find((o) => o.id === payload.orderId);
    if (!targetOrder) return;

    setDb((prev) => {
      const normalizedEntryPayload: Omit<ProductionEntry, 'id' | 'createdAt'> = {
        ...payload.entryPayload,
        startAt: payload.entryPayload.startAt > t ? t : payload.entryPayload.startAt,
        endAt: t,
      };
      const nextEntries = editingEntry
        ? prev.entries.map((e) =>
            e.id === editingEntry.id ? { ...e, ...normalizedEntryPayload } : e
          )
        : payload.addedRemaining > 0 || !prev.entries.some((e) => e.orderId === payload.orderId)
          ? [
              ...prev.entries,
              { id: nextId(prev.entries), ...normalizedEntryPayload, createdAt: t },
            ]
          : prev.entries;

      const orderBefore = prev.orders.find((o) => o.id === payload.orderId);
      const fromStage = orderBefore?.stage ?? targetOrder.stage;

      return {
        ...prev,
        isSampleData: false,
        entries: nextEntries,
        orders: prev.orders.map((o) =>
          o.id === payload.orderId
            ? {
                ...o,
                stage: 'Finalizada',
                status: 'Finalizada',
                archivedFromStage: fromStage,
                machine: normalizedEntryPayload.machine || o.machine,
                updatedAt: t,
                completedAt: t,
              }
            : o
        ),
        history: [
          ...prev.history,
          {
            id: nextId(prev.history),
            orderId: payload.orderId,
            action: 'Tarefa finalizada',
            fromStage,
            toStage: 'Finalizada',
            machine: normalizedEntryPayload.machine,
            operator: normalizedEntryPayload.operator,
            details:
              payload.addedRemaining > 0
                ? `Finalizada em ${formatDateTimeBR(t)} · Saldo restante de ${formatNumber(payload.addedRemaining)} pçs somado automaticamente aos apontamentos anteriores (total: ${formatNumber(payload.finalTotal)} / ${formatNumber(targetOrder.quantity)} pçs)`
                : `Finalizada em ${formatDateTimeBR(t)} (total acumulado: ${formatNumber(payload.finalTotal)} / ${formatNumber(targetOrder.quantity)} pçs)`,
            createdAt: t,
          },
        ],
      };
    });

    setEditingEntry(null);
    setEntryInitialOrderId(undefined);
    notify(
      payload.addedRemaining > 0
        ? `${targetOrder.op} finalizada em ${formatDateTimeBR(t)}! +${formatNumber(payload.addedRemaining)} pçs restantes somadas (Total: ${formatNumber(payload.finalTotal)} / ${formatNumber(targetOrder.quantity)} pçs).`
        : `${targetOrder.op} finalizada em ${formatDateTimeBR(t)}!`
    );
  };

  const handleQuickFinalizeOrder = (refEntry: ProductionEntry) => {
    const targetOrder = db.orders.find((o) => o.id === refEntry.orderId);
    if (!targetOrder || targetOrder.status === 'Finalizada') return;
    const t = formatStamp();
    const previousTotal = db.entries.reduce(
      (sum, item) => (item.orderId === targetOrder.id ? sum + item.produced : sum),
      0
    );
    const remaining = Math.max(0, targetOrder.quantity - previousTotal);
    const finalTotal = previousTotal + remaining;

    setDb((prev) => {
      const nextEntries =
        remaining > 0
          ? [
              ...prev.entries,
              {
                id: nextId(prev.entries),
                orderId: targetOrder.id,
                machine: refEntry.machine,
                operator: refEntry.operator,
                shift: refEntry.shift,
                startAt: t,
                endAt: t,
                produced: remaining,
                rejected: 0,
                downtimeMin: 0,
                stopReason: '',
                stops: [],
                lunchDeductedMin: 0,
                overtimeMin: 0,
                overtimeOutsideRange: true,
                targetHour: 0,
                notes: 'Conclusão automática da tarefa (saldo restante somado)',
                createdAt: t,
              },
            ]
          : prev.entries;

      return {
        ...prev,
        isSampleData: false,
        entries: nextEntries,
        orders: prev.orders.map((o) =>
          o.id === targetOrder.id
            ? {
                ...o,
                stage: 'Finalizada',
                status: 'Finalizada',
                archivedFromStage: targetOrder.stage,
                updatedAt: t,
                completedAt: t,
              }
            : o
        ),
        history: [
          ...prev.history,
          {
            id: nextId(prev.history),
            orderId: targetOrder.id,
            action: 'Tarefa finalizada',
            fromStage: targetOrder.stage,
            toStage: 'Finalizada',
            machine: refEntry.machine,
            operator: refEntry.operator,
            details:
              remaining > 0
                ? `Finalizada em ${formatDateTimeBR(t)} · Saldo restante de ${formatNumber(remaining)} pçs somado automaticamente aos apontamentos anteriores (total: ${formatNumber(finalTotal)} / ${formatNumber(targetOrder.quantity)} pçs)`
                : `Finalizada em ${formatDateTimeBR(t)} (total acumulado: ${formatNumber(finalTotal)} / ${formatNumber(targetOrder.quantity)} pçs)`,
            createdAt: t,
          },
        ],
      };
    });

    notify(
      remaining > 0
        ? `${targetOrder.op} finalizada em ${formatDateTimeBR(t)}! +${formatNumber(remaining)} pçs restantes somadas (Total: ${formatNumber(finalTotal)} / ${formatNumber(targetOrder.quantity)} pçs).`
        : `${targetOrder.op} finalizada em ${formatDateTimeBR(t)}!`
    );
  };

  const handleQuickFinalizeFromOrder = (order: Order) => {
    const lastEntry = [...db.entries]
      .reverse()
      .find((e) => e.orderId === order.id);
    if (lastEntry) {
      handleQuickFinalizeOrder(lastEntry);
      return;
    }
    const t = formatStamp();
    const remaining = Math.max(0, order.quantity);
    setDb((prev) => ({
      ...prev,
      isSampleData: false,
      entries:
        remaining > 0
          ? [
              ...prev.entries,
              {
                id: nextId(prev.entries),
                orderId: order.id,
                machine: order.machine || '',
                operator: '',
                shift: 'Turno único',
                startAt: t,
                endAt: t,
                produced: remaining,
                rejected: 0,
                downtimeMin: 0,
                stopReason: '',
                stops: [],
                lunchDeductedMin: 0,
                overtimeMin: 0,
                overtimeOutsideRange: true,
                targetHour: 0,
                notes: 'Conclusão automática da tarefa (saldo total lançado)',
                createdAt: t,
              },
            ]
          : prev.entries,
      orders: prev.orders.map((o) =>
        o.id === order.id
          ? {
              ...o,
              stage: 'Finalizada',
              status: 'Finalizada',
              archivedFromStage: order.stage,
              updatedAt: t,
              completedAt: t,
            }
          : o
      ),
      history: [
        ...prev.history,
        {
          id: nextId(prev.history),
          orderId: order.id,
          action: 'Tarefa finalizada',
          fromStage: order.stage,
          toStage: 'Finalizada',
          machine: order.machine || '',
          operator: '',
          details: `Finalizada em ${formatDateTimeBR(t)} · Saldo de ${formatNumber(remaining)} pçs concluído automaticamente`,
          createdAt: t,
        },
      ],
    }));
    notify(`${order.op} finalizada em ${formatDateTimeBR(t)}! ${formatNumber(remaining)} pçs concluídas.`);
  };

  // Handlers: Machine Stops
  const handleSaveStop = (payload: Omit<MachineStop, 'id' | 'createdAt'>) => {
    const t = formatStamp();
    if (editingStop) {
      setDb((prev) => ({
        ...prev,
        machineStops: prev.machineStops.map((s) =>
          s.id === editingStop.id ? { ...s, ...payload } : s
        ),
      }));
      notify('Parada de máquina atualizada.');
    } else {
      setDb((prev) => ({
        ...prev,
        isSampleData: false,
        machineStops: [
          ...prev.machineStops,
          { id: nextId(prev.machineStops), ...payload, createdAt: t },
        ],
      }));
      notify('Parada de máquina registrada.');
    }
    setEditingStop(null);
  };

  const handleDeleteStop = (stop: MachineStop) => {
    setDb((prev) => ({
      ...prev,
      machineStops: prev.machineStops.filter((s) => s.id !== stop.id),
    }));
    notify('Parada excluída.');
  };

  // Handlers: Work Schedule
  const handleSaveSchedule = (nextSchedule: WorkSchedule) => {
    setDb((prev) => ({ ...prev, schedule: nextSchedule }));
    notify(`Horário atualizado (${nextSchedule.workStart}–${nextSchedule.workEnd}).`);
  };

  // Handlers: Machines
  const handleAddMachine = (name: string): boolean => {
    const exists = db.machines.some((m) => m.name.toLowerCase() === name.toLowerCase());
    if (exists) return false;
    setDb((prev) => ({
      ...prev,
      machines: [...prev.machines, { id: nextId(prev.machines), name, active: true }],
    }));
    notify(`Máquina "${name}" adicionada.`);
    return true;
  };

  const handleRenameMachine = (id: number, newName: string): boolean => {
    const clean = newName.trim();
    if (!clean) return false;
    const target = db.machines.find((m) => m.id === id);
    if (!target) return false;
    const duplicate = db.machines.some(
      (m) => m.id !== id && m.name.toLowerCase() === clean.toLowerCase()
    );
    if (duplicate) return false;
    const oldLower = target.name.toLowerCase();
    setDb((prev) => ({
      ...prev,
      machines: prev.machines.map((m) => (m.id === id ? { ...m, name: clean } : m)),
      orders: prev.orders.map((o) =>
        o.machine.trim().toLowerCase() === oldLower ? { ...o, machine: clean } : o
      ),
      entries: prev.entries.map((e) =>
        e.machine.trim().toLowerCase() === oldLower ? { ...e, machine: clean } : e
      ),
      history: prev.history.map((h) =>
        h.machine.trim().toLowerCase() === oldLower ? { ...h, machine: clean } : h
      ),
      machineStops: prev.machineStops.map((s) =>
        s.machine.trim().toLowerCase() === oldLower ? { ...s, machine: clean } : s
      ),
    }));
    notify(`Máquina renomeada para "${clean}".`);
    return true;
  };

  const handleToggleMachine = (id: number) => {
    const target = db.machines.find((m) => m.id === id);
    setDb((prev) => ({
      ...prev,
      machines: prev.machines.map((m) => (m.id === id ? { ...m, active: !m.active } : m)),
    }));
    if (target) {
      notify(
        target.active
          ? `Máquina "${target.name}" desativada.`
          : `Máquina "${target.name}" ativada.`
      );
    }
  };

  const handleDeleteMachine = (id: number) => {
    const target = db.machines.find((m) => m.id === id);
    setDb((prev) => ({
      ...prev,
      machines: prev.machines.filter((m) => m.id !== id),
    }));
    if (target) {
      notify(`Máquina "${target.name}" removida do cadastro.`);
    }
  };

  // Install handler
  const handleInstallClick = async () => {
    if (canPrompt) {
      const accepted = await promptInstall();
      if (accepted) notify('Aplicativo instalado no dispositivo.');
    } else {
      setInstallGuideOpen(true);
    }
  };

  const openNewOrder = () => {
    setEditingOrder(null);
    setOrderModalOpen(true);
  };

  const openNewEntry = (orderId?: number) => {
    if (db.orders.length === 0) {
      notify('Cadastre uma OP antes de lançar apontamentos.', 'error');
      setEditingOrder(null);
      setOrderModalOpen(true);
      return;
    }
    setEditingEntry(null);
    setEntryInitialOrderId(orderId);
    setEntryModalOpen(true);
  };

  const activeNav = NAV_ITEMS.find((n) => n.id === view) ?? NAV_ITEMS[0];

  const SidebarContent = (
    <div className="flex h-full flex-col overflow-hidden bg-[#0f172a] text-slate-100">
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-white/[0.08] px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-blue-500 to-blue-700 shadow-sm ring-1 ring-white/15">
            <Activity className="h-4 w-4 text-white" />
          </div>
          <span className="truncate text-[14px] font-semibold tracking-tight text-white whitespace-nowrap">
            Apontamento PCP
          </span>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Fechar menu"
          className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="app-scroll min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2.5 py-3" aria-label="Navegação principal">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = view === item.id;
          const archivedCount =
            item.id === 'archived'
              ? db.orders.filter((o) => o.status === 'Finalizada').length
              : 0;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setView(item.id);
                setMobileMenuOpen(false);
                setSidebarHoverOpen(false);
              }}
              className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all duration-150 whitespace-nowrap ${
                active
                  ? 'bg-gradient-to-r from-blue-600 to-blue-600/90 text-white shadow-sm shadow-blue-950/50'
                  : 'text-slate-300/90 hover:bg-white/[0.06] hover:text-white'
              }`}
            >
              <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-white' : 'text-slate-400'}`} />
              <span className="min-w-0 flex-1 truncate text-left">{item.label}</span>
              {archivedCount > 0 && (
                <span
                  className={`font-mono text-[11px] tabular-nums ${
                    active ? 'text-blue-100' : 'text-slate-400'
                  }`}
                >
                  {archivedCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="space-y-1 border-t border-white/[0.08] p-3">
        <button
          type="button"
          onClick={() => {
            setScheduleModalOpen(true);
            setMobileMenuOpen(false);
            setSidebarHoverOpen(false);
          }}
          className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-300 transition-colors hover:bg-slate-800 hover:text-white whitespace-nowrap"
        >
          <Clock className="h-4 w-4 shrink-0" />
          <span>Horário ({db.schedule.workStart}–{db.schedule.workEnd})</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setBackupModalOpen(true);
            setMobileMenuOpen(false);
            setSidebarHoverOpen(false);
          }}
          className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-300 transition-colors hover:bg-slate-800 hover:text-white whitespace-nowrap"
        >
          <Database className="h-4 w-4 shrink-0" />
          <span>Backup e dados</span>
        </button>

        {!isInstalled && (
          <button
            type="button"
            onClick={() => {
              handleInstallClick();
              setMobileMenuOpen(false);
              setSidebarHoverOpen(false);
            }}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-300 transition-colors hover:bg-slate-800 hover:text-white whitespace-nowrap"
          >
            <MonitorDown className="h-4 w-4 shrink-0" />
            <span>Instalar aplicativo</span>
          </button>
        )}

        {user && (
          <div className="mt-1 border-t border-white/[0.08] pt-2">
            <div className="truncate px-3 pb-1 text-[11px] text-slate-400">
              {user.displayName || user.email}
            </div>
            <button
              type="button"
              onClick={() => {
                void handleSignOut();
              }}
              className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-300 transition-colors hover:bg-slate-800 hover:text-white whitespace-nowrap"
            >
              <LogOut className="h-4 w-4 shrink-0" />
              <span>Sair</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );

  if (!authReady) {
    return <CloudAuthGate loading loadingLabel="Verificando sua conta..." />;
  }

  if (!user) {
    return <CloudAuthGate />;
  }

  if (!cloudReady) {
    return (
      <CloudAuthGate
        loading={!cloudError}
        loadingLabel="Carregando seus dados da nuvem..."
        errorMessage={cloudError}
        errorCode={cloudErrorCode}
        onRetry={() => setCloudReloadKey((k) => k + 1)}
        onSignOut={() => {
          void handleSignOut();
        }}
      />
    );
  }

  return (
    <div className="relative flex h-dvh w-screen overflow-hidden bg-[#f4f6f9] text-slate-900">
      {/* Invisible left-edge hover region to reveal desktop sidebar */}
      <div
        aria-hidden="true"
        onMouseEnter={() => setSidebarHoverOpen(true)}
        className="fixed inset-y-0 left-0 z-40 hidden w-4 lg:block"
      />

      {/* Desktop auto-hide overlay sidebar */}
      <aside
        onMouseEnter={() => setSidebarHoverOpen(true)}
        onMouseLeave={() => setSidebarHoverOpen(false)}
        className={`fixed inset-y-0 left-0 z-50 hidden h-full w-56 shadow-2xl shadow-slate-950/30 transition-all duration-200 ease-out lg:block ${
          sidebarHoverOpen
            ? 'translate-x-0 opacity-100 pointer-events-auto'
            : '-translate-x-full opacity-0 pointer-events-none'
        }`}
      >
        {SidebarContent}
      </aside>

      {/* Mobile sidebar drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 h-full w-60 max-w-[82vw]">{SidebarContent}</aside>
        </div>
      )}

      {/* Main area */}
      <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <header className="z-30 flex h-14 shrink-0 items-center justify-between gap-4 border-b border-slate-200/80 bg-white/95 px-4 backdrop-blur-md sm:px-5">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => {
                if (window.innerWidth >= 1024) {
                  setSidebarHoverOpen((prev) => !prev);
                } else {
                  setMobileMenuOpen(true);
                }
              }}
              onMouseEnter={() => {
                if (window.innerWidth >= 1024) setSidebarHoverOpen(true);
              }}
              aria-label="Abrir menu"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="truncate text-base font-semibold tracking-tight text-slate-900 whitespace-nowrap">
              {activeNav.label}
            </h1>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={openNewOrder}
              className="hidden items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-colors hover:border-slate-300 hover:bg-slate-50 sm:inline-flex whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4 text-slate-500" />
              Nova OP
            </button>
            <button
              type="button"
              onClick={() => openNewEntry()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-b from-blue-600 to-blue-700 px-3 py-1.5 text-sm font-medium text-white shadow-sm shadow-blue-900/15 transition-all hover:from-blue-500 hover:to-blue-600 whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              Apontar produção
            </button>
          </div>
        </header>

        <main className="app-scroll min-h-0 min-w-0 w-full flex-1 overflow-x-hidden overflow-y-auto px-3 py-3 sm:px-5 sm:py-4">
          {view === 'dashboard' && (
            <DashboardView
              orders={db.orders}
              entries={db.entries}
              machineStops={db.machineStops}
              machines={activeMachineNames}
              schedule={db.schedule}
              onFilterOrdersByStage={(stage) => {
                setOrdersQuickFilter('active');
                setOrdersStageFilter(stage);
                setView('orders');
              }}
              onJumpToOrdersFilter={(filter) => {
                if (filter === 'done') {
                  setView('archived');
                  return;
                }
                setOrdersQuickFilter(filter);
                setOrdersStageFilter('');
                setView('orders');
              }}
              onOpenTransfer={(order) => setTransferOrder(order)}
              onOpenNewOrder={openNewOrder}
              onOpenNewEntry={openNewEntry}
              onEditOrderEntries={(order) => setEditEntriesOrder(order)}
              onQuickFinalizeOrder={handleQuickFinalizeFromOrder}
              onOpenImport={() => setBackupModalOpen(true)}
              onRefresh={() => {
                void (async () => {
                  await flushCloudSync();
                  setCloudReloadKey((k) => k + 1);
                  notify('Dados sincronizados com a nuvem.');
                })();
              }}
            />
          )}

          {view === 'orders' && (
            <OrdersView
              orders={db.orders}
              entries={db.entries}
              quickFilter={ordersQuickFilter}
              onQuickFilterChange={setOrdersQuickFilter}
              stageFilter={ordersStageFilter}
              onStageFilterChange={setOrdersStageFilter}
              onOpenNewOrder={openNewOrder}
              onEditOrder={(order) => {
                setEditingOrder(order);
                setOrderModalOpen(true);
              }}
              onDeleteOrder={handleDeleteOrder}
              onOpenTransfer={(order) => setTransferOrder(order)}
              onOpenHistory={(order) => setHistoryOrder(order)}
              onOpenNewEntryForOrder={(orderId) => openNewEntry(orderId)}
              onEditOrderEntries={(order) => setEditEntriesOrder(order)}
              onQuickFinalizeOrder={handleQuickFinalizeFromOrder}
              onOpenArchived={() => setView('archived')}
              onOpenImport={() => setBackupModalOpen(true)}
            />
          )}

          {view === 'archived' && (
            <ArchivedOrdersView
              orders={db.orders}
              entries={db.entries}
              onReopenOrder={handleReopenOrder}
              onOpenNewEntryForOrder={(orderId) => openNewEntry(orderId)}
              onEditOrderEntries={(order) => setEditEntriesOrder(order)}
              onOpenHistory={(order) => setHistoryOrder(order)}
              onDeleteOrder={handleDeleteOrder}
            />
          )}

          {view === 'entries' && (
            <EntriesView
              orders={db.orders}
              entries={db.entries}
              machineStops={db.machineStops}
              machines={db.machines.map((m) => m.name)}
              schedule={db.schedule}
              onOpenNewEntry={() => openNewEntry()}
              onOpenNewEntryForOrder={(orderId) => openNewEntry(orderId)}
              onEditEntry={(entry) => {
                setEditingEntry(entry);
                setEntryModalOpen(true);
              }}
              onDeleteEntry={handleDeleteEntry}
              onQuickFinalizeOrder={handleQuickFinalizeOrder}
              onOpenNewStop={() => {
                setEditingStop(null);
                setStopModalOpen(true);
              }}
              onEditStop={(stop) => {
                setEditingStop(stop);
                setStopModalOpen(true);
              }}
              onDeleteStop={handleDeleteStop}
            />
          )}

          {view === 'reports' && <ReportsView entries={db.entries} schedule={db.schedule} />}

          {view === 'load' && (
            <LoadView
              entries={db.entries}
              machineStops={db.machineStops}
              machines={activeMachineNames}
              schedule={db.schedule}
              onOpenMachinesModal={() => setView('machines')}
              onOpenScheduleModal={() => setScheduleModalOpen(true)}
            />
          )}

          {view === 'machines' && (
            <MachinesView
              machines={db.machines}
              orders={db.orders}
              entries={db.entries}
              machineStops={db.machineStops}
              onAddMachine={handleAddMachine}
              onRenameMachine={handleRenameMachine}
              onToggleMachine={handleToggleMachine}
              onDeleteMachine={handleDeleteMachine}
            />
          )}
        </main>
      </div>

      {/* Modals */}
      <OrderFormModal
        open={orderModalOpen}
        onClose={() => {
          setOrderModalOpen(false);
          setEditingOrder(null);
        }}
        editingOrder={editingOrder}
        existingOps={db.orders.map((o) => o.op)}
        existingClients={existingClients}
        machines={activeMachineNames}
        onSave={handleSaveOrder}
      />

      <TransferModal
        order={transferOrder}
        machines={activeMachineNames}
        onClose={() => setTransferOrder(null)}
        onConfirm={handleTransferOrder}
      />

      <HistoryModal
        order={historyOrder}
        history={db.history}
        onClose={() => setHistoryOrder(null)}
      />

      <EntryFormModal
        open={entryModalOpen}
        onClose={() => {
          setEntryModalOpen(false);
          setEditingEntry(null);
          setEntryInitialOrderId(undefined);
        }}
        orders={db.orders}
        entries={db.entries}
        machines={activeMachineNames}
        schedule={db.schedule}
        initialOrderId={entryInitialOrderId}
        editingEntry={editingEntry}
        onSave={handleSaveEntry}
        onFinalizeTask={handleFinalizeTask}
        onEditOrderEntries={(order) => setEditEntriesOrder(order)}
      />

      <EditOrderEntriesModal
        order={editEntriesOrder}
        entries={db.entries}
        onClose={() => setEditEntriesOrder(null)}
        onSaveQuantities={handleBatchUpdateEntryQuantities}
        onOpenFullEditEntry={(entry) => {
          setEditingEntry(entry);
          setEntryModalOpen(true);
        }}
        onOpenNewEntry={(orderId) => openNewEntry(orderId)}
        onDeleteEntry={handleDeleteEntry}
      />

      <StopFormModal
        open={stopModalOpen}
        onClose={() => {
          setStopModalOpen(false);
          setEditingStop(null);
        }}
        orders={db.orders}
        machines={activeMachineNames}
        schedule={db.schedule}
        editingStop={editingStop}
        onSave={handleSaveStop}
      />

      <ScheduleModal
        open={scheduleModalOpen}
        onClose={() => setScheduleModalOpen(false)}
        schedule={db.schedule}
        onSave={handleSaveSchedule}
      />

      <BackupModal
        open={backupModalOpen}
        onClose={() => setBackupModalOpen(false)}
        db={db}
        onImport={(imported, summaryMessage) => {
          latestDbRef.current = imported;
          saveDatabase(imported);
          setDb(imported);
          void flushCloudSync();
          notify(summaryMessage || 'Dados importados e salvos na nuvem.');
        }}
        onRestoreSample={() => {
          const sample = createSampleDatabase();
          latestDbRef.current = sample;
          saveDatabase(sample);
          setDb(sample);
          void flushCloudSync();
          notify('Dados de demonstração restaurados e salvos na nuvem.');
        }}
        onClearAll={() => {
          const empty = createEmptyDatabase();
          latestDbRef.current = empty;
          saveDatabase(empty);
          setDb(empty);
          void flushCloudSync();
          notify('Banco de dados limpo.');
        }}
      />

      <Modal
        open={installGuideOpen}
        onClose={() => setInstallGuideOpen(false)}
        title="Instalar como aplicativo"
        subtitle="Execute o painel em janela própria no computador ou celular."
        maxWidth="sm"
      >
        <div className="space-y-3 text-sm text-slate-700 leading-relaxed">
          <p>
            <strong>No computador (Chrome ou Edge):</strong> clique no ícone de instalação na barra de endereços ou acesse o menu do navegador e escolha <em>Instalar Apontamento de Produção</em>.
          </p>
          <p>
            <strong>No celular ou tablet:</strong> abra o menu de compartilhamento do navegador e selecione <em>Adicionar à tela inicial</em>.
          </p>
          <p className="text-xs text-slate-500">
            Os dados são salvos automaticamente na nuvem (vinculados à sua conta Google) e podem ser exportados em Backup (.json) ou CSV para Excel a qualquer momento.
          </p>
          <div className="flex justify-end pt-2">
            <button
              type="button"
              onClick={() => setInstallGuideOpen(false)}
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
            >
              Entendi
            </button>
          </div>
        </div>
      </Modal>

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}
