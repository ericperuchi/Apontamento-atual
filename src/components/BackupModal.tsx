import React, { useMemo, useRef, useState } from 'react';
import { Download, FileSpreadsheet, RotateCcw, Trash2, Upload } from 'lucide-react';
import { Modal } from './Modal';
import { ProductionDatabase } from '../types/production';
import {
  CSVImportResult,
  exportDatabaseJSON,
  importFromJSONFile,
  importOrdersFromSpreadsheet,
} from '../lib/storage';
import { formatDateTimeBR } from '../lib/format';

interface BackupModalProps {
  open: boolean;
  onClose: () => void;
  db: ProductionDatabase;
  onImport: (newDb: ProductionDatabase, summaryMessage?: string) => void;
  onRestoreSample: () => void;
  onClearAll: () => void;
}

export const BackupModal: React.FC<BackupModalProps> = ({
  open,
  onClose,
  db,
  onImport,
  onRestoreSample,
  onClearAll,
}) => {
  const jsonFileRef = useRef<HTMLInputElement | null>(null);
  const csvFileRef = useRef<HTMLInputElement | null>(null);
  const [csvMode, setCsvMode] = useState<'merge' | 'replace'>('merge');
  const [error, setError] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

  const clientCount = useMemo(() => {
    const set = new Set<string>();
    for (const o of db.orders) {
      const c = (o.client ?? '').trim();
      if (c) set.add(c.toLowerCase());
    }
    return set.size;
  }, [db.orders]);

  const handleJsonChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const result = importFromJSONFile(text, db, csvMode);
      onImport(result.db, result.summaryMessage);
      setError('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível ler o arquivo JSON.');
    } finally {
      if (jsonFileRef.current) jsonFileRef.current.value = '';
    }
  };

  const handleCsvChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const lowerName = file.name.toLowerCase();
      if (lowerName.endsWith('.json')) {
        const text = await file.text();
        const jsonResult = importFromJSONFile(text, db, csvMode);
        onImport(jsonResult.db, jsonResult.summaryMessage);
        setError('');
        onClose();
        return;
      }
      const isExcelBinary = lowerName.endsWith('.xlsx') || lowerName.endsWith('.xls');
      const payload: string | ArrayBuffer = isExcelBinary
        ? await file.arrayBuffer()
        : await file.text();
      const result: CSVImportResult = importOrdersFromSpreadsheet(payload, db, csvMode);
      const parts = [
        result.addedCount > 0 ? `${result.addedCount} nova(s)` : '',
        result.updatedCount > 0 ? `${result.updatedCount} atualizada(s)` : '',
        result.entriesAdded > 0 ? `${result.entriesAdded} saldo(s) atualizado(s)` : '',
        result.matchedColumns > 0 ? `${result.matchedColumns} coluna(s) lida(s)` : '',
      ].filter(Boolean);
      onImport(result.db, `Planilha importada: ${parts.join(', ')}.`);
      setError('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível ler a planilha Excel/CSV/JSON.');
    } finally {
      if (csvFileRef.current) csvFileRef.current.value = '';
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        setConfirmClear(false);
        setError('');
        onClose();
      }}
      title="Backup e importação de dados"
      subtitle="Salve cópias de segurança ou importe pedidos e ordens direto de arquivos Excel (.xlsx/.xls), CSV ou JSON."
      maxWidth="lg"
    >
      <div className="space-y-5">
        <div className="space-y-1.5 rounded-lg bg-slate-50 px-4 py-3 text-xs text-slate-600 tabular-nums">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{db.orders.length} OPs</span>
            <span aria-hidden="true">·</span>
            <span>{clientCount} clientes</span>
            <span aria-hidden="true">·</span>
            <span>{db.entries.length} apontamentos</span>
            <span aria-hidden="true">·</span>
            <span>{db.machineStops.length} paradas</span>
            <span aria-hidden="true">·</span>
            <span>{db.machines.length} máquinas</span>
          </div>
          {db.lastImportedAt && (
            <div className="text-[11px] text-slate-500">
              Última importação: <span className="font-mono">{formatDateTimeBR(db.lastImportedAt)}</span>
            </div>
          )}
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
            {error}
          </div>
        )}

        {/* JSON backup */}
        <div className="space-y-2.5">
          <div className="text-xs font-semibold text-slate-800">Backup completo (.json)</div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => exportDatabaseJSON(db)}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-800"
            >
              <Download className="h-4 w-4" />
              Exportar backup (.json)
            </button>
            <button
              type="button"
              onClick={() => jsonFileRef.current?.click()}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50"
            >
              <Upload className="h-4 w-4" />
              Importar backup (.json)
            </button>
            <input
              ref={jsonFileRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={handleJsonChange}
            />
          </div>
        </div>

        {/* Excel / CSV / JSON spreadsheet import */}
        <div className="space-y-3 border-t border-slate-200 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-slate-800">Importar planilha Excel (.xlsx, .xls, .csv ou .json)</div>
              <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
                Ao reimportar, as ordens e os saldos produzidos são atualizados automaticamente conforme o arquivo mais recente.
              </p>
            </div>
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setCsvMode('merge')}
                className={`rounded-md px-2.5 py-1 font-medium transition-colors whitespace-nowrap ${
                  csvMode === 'merge' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Atualizar
              </button>
              <button
                type="button"
                onClick={() => setCsvMode('replace')}
                className={`rounded-md px-2.5 py-1 font-medium transition-colors whitespace-nowrap ${
                  csvMode === 'replace' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Substituir
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => csvFileRef.current?.click()}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm font-medium text-blue-800 transition-colors hover:bg-blue-100"
          >
            <FileSpreadsheet className="h-4 w-4" />
            Selecionar arquivo Excel (.xlsx, .xls, .csv, .tsv ou .json)
          </button>
          <input
            ref={csvFileRef}
            type="file"
            accept=".xlsx,.xls,.csv,.tsv,.txt,.json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv,text/tab-separated-values,application/json"
            className="hidden"
            onChange={handleCsvChange}
          />
        </div>

        <div className="border-t border-slate-200 pt-4">
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => {
                onRestoreSample();
                setConfirmClear(false);
                onClose();
              }}
              className="flex w-full items-center justify-between rounded-lg border border-slate-200 px-4 py-2.5 text-left text-sm text-slate-700 transition-colors hover:bg-slate-50"
            >
              <span>Restaurar dados de demonstração</span>
              <RotateCcw className="h-4 w-4 text-slate-400" />
            </button>

            {confirmClear ? (
              <div className="flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5">
                <span className="text-xs font-medium text-red-800">
                  Apagar todas as OPs e apontamentos?
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onClearAll();
                      setConfirmClear(false);
                      onClose();
                    }}
                    className="rounded bg-red-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-700"
                  >
                    Confirmar
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="rounded px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-white"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="flex w-full items-center justify-between rounded-lg border border-slate-200 px-4 py-2.5 text-left text-sm text-red-700 transition-colors hover:border-red-200 hover:bg-red-50"
              >
                <span>Limpar banco e começar do zero</span>
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
};
