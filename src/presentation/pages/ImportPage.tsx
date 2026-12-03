import React, { useState } from 'react';
import { UploadCloud, CheckCircle2, AlertTriangle } from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { Category, CategoryRule, DraftTransaction, Transaction } from '@/domain/entities/Transaction';
import { ImportStatementUseCase } from '@/application/use-cases/ImportStatementUseCase';
import { ParsedStatementResult } from '@/application/ports/StatementParser';
import { BtgFaturaXlsxParser } from '@/infrastructure/parsers/BtgFaturaXlsxParser';
import { BtgExtratoPdfParser } from '@/infrastructure/parsers/BtgExtratoPdfParser';
import { SofisaFaturaPdfParser } from '@/infrastructure/parsers/SofisaFaturaPdfParser';
import { computeSha256Hex } from '@/infrastructure/export/BackupExporter';
import { Money } from '@/domain/value-objects/Money';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface ImportPageProps {
  categories: Category[];
  categoryRules: CategoryRule[];
  existingTransactions: Transaction[];
  defaultCardPaymentMethodId: string | null;
  onConfirmImport: (
    fileName: string,
    fileHash: string,
    parsed: ParsedStatementResult,
    editedItems: DraftTransaction[]
  ) => Promise<void>;
}

const useCase = new ImportStatementUseCase([
  new BtgFaturaXlsxParser(),
  new BtgExtratoPdfParser(),
  new SofisaFaturaPdfParser()
]);

async function extractPdfText(buffer: ArrayBuffer): Promise<string> {
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;
  const pageTexts: string[] = [];

  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    const items = content.items as Array<{ str?: string; transform?: number[] }>;
    let lastY: number | null = null;
    let line = '';
    const lines: string[] = [];

    for (const item of items) {
      const text = item.str ?? '';
      const y = item.transform?.[5] ?? null;
      if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
        if (line.trim()) lines.push(line.trim());
        line = text;
      } else {
        line += (line && text ? ' ' : '') + text;
      }
      if (y !== null) lastY = y;
    }
    if (line.trim()) lines.push(line.trim());
    pageTexts.push(lines.join('\n'));
  }

  return pageTexts.join('\n');
}

export const ImportPage: React.FC<ImportPageProps> = ({
  categories,
  categoryRules,
  existingTransactions,
  defaultCardPaymentMethodId,
  onConfirmImport
}) => {
  const [fileName, setFileName] = useState('');
  const [fileHash, setFileHash] = useState('');
  const [parsedResult, setParsedResult] = useState<ParsedStatementResult | null>(null);
  const [draftItems, setDraftItems] = useState<DraftTransaction[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);

    try {
      const buffer = await file.arrayBuffer();
      const hash = await computeSha256Hex(buffer);
      const predicted = existingTransactions.filter((t) => t.status === 'previsto');
      const rawContent: unknown = /\.pdf$/i.test(file.name)
        ? await extractPdfText(buffer)
        : buffer;

      const result = useCase.detectAndParse(
        file.name,
        rawContent,
        categoryRules,
        predicted,
        defaultCardPaymentMethodId
      );

      setFileName(file.name);
      setFileHash(hash);
      setParsedResult(result);
      setDraftItems(result.items);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao processar arquivo.');
      setParsedResult(null);
      setDraftItems([]);
    }
  };

  const updateDraftCategory = (tempId: string, categoryId: string) => {
    const cat = categories.find((c) => c.id === categoryId);
    setDraftItems((prev) =>
      prev.map((item) =>
        item.tempId === tempId
          ? {
              ...item,
              categoryId: categoryId || null,
              type: cat ? cat.defaultType : item.type
            }
          : item
      )
    );
  };

  const handleConfirm = async () => {
    if (!parsedResult || draftItems.length === 0) return;
    setSaving(true);
    try {
      await onConfirmImport(fileName, fileHash, parsedResult, draftItems);
      setParsedResult(null);
      setDraftItems([]);
      setFileName('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Falha ao gravar lote importado.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-900">Importar Extrato / Fatura</h2>
        <p className="text-sm text-slate-500">
          Leitura local 100% no navegador · Nada é gravado sem sua revisão e confirmação
        </p>
      </div>

      <label className="flex flex-col items-center justify-center p-8 border-2 border-dashed border-slate-300 rounded-2xl bg-white hover:border-emerald-500 cursor-pointer transition">
        <UploadCloud className="w-10 h-10 text-emerald-600 mb-2" />
        <span className="text-sm font-semibold text-slate-800">
          Selecione o arquivo (.xlsx, .csv ou .pdf)
        </span>
        <span className="text-xs text-slate-400 mt-1">
          Parsers ativos: Fatura BTG (.xlsx), Extrato BTG (.pdf) e Fatura Sofisa (.pdf)
        </span>
        <input type="file" accept=".xlsx,.xls,.csv,.pdf" onChange={handleFileUpload} className="hidden" />
      </label>

      {errorMsg && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {parsedResult && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-2xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-sm font-bold text-slate-900">
                {parsedResult.bank} — {parsedResult.documentType}{' '}
                {parsedResult.statementRef ? `(${parsedResult.statementRef})` : ''}
              </p>
              <p className="text-xs text-slate-500">
                Total lido:{' '}
                <strong>{Money.fromCents(parsedResult.parsedTotalCents).formatBRL()}</strong> · Total
                declarado:{' '}
                <strong>{Money.fromCents(parsedResult.declaredTotalCents).formatBRL()}</strong> ·{' '}
                {draftItems.length} itens
              </p>
            </div>

            <button
              type="button"
              disabled={saving}
              onClick={handleConfirm}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4" />
              {saving ? 'Gravando...' : 'Confirmar importação'}
            </button>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="p-3">Competência</th>
                  <th className="p-3">Compra Orig.</th>
                  <th className="p-3">Descrição</th>
                  <th className="p-3">Categoria</th>
                  <th className="p-3">Vínculo Previsto</th>
                  <th className="p-3 text-right">Valor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {draftItems.map((item) => (
                  <tr key={item.tempId} className="hover:bg-slate-50">
                    <td className="p-3 whitespace-nowrap font-medium">{item.date}</td>
                    <td className="p-3 whitespace-nowrap text-slate-500">
                      {item.originalPurchaseDate ?? '—'}
                    </td>
                    <td className="p-3">
                      {item.description}
                      {item.kind === 'transfer' && (
                        <span className="ml-1.5 px-1.5 py-0.5 rounded bg-slate-200 text-[10px]">
                          Transferência
                        </span>
                      )}
                      {item.isRefund && (
                        <span className="ml-1.5 px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px]">
                          Estorno
                        </span>
                      )}
                    </td>
                    <td className="p-3">
                      <select
                        value={item.categoryId ?? ''}
                        onChange={(e) => updateDraftCategory(item.tempId, e.target.value)}
                        className="rounded border border-slate-300 px-2 py-1 text-xs"
                      >
                        <option value="">Sem categoria</option>
                        {categories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="p-3">
                      {item.matchedPredictedId ? (
                        <span className="px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 font-medium">
                          Conciliar previsto
                        </span>
                      ) : (
                        <span className="text-slate-400">Novo</span>
                      )}
                    </td>
                    <td className="p-3 text-right font-semibold">
                      {Money.fromCents(item.amountCents).formatBRL()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
