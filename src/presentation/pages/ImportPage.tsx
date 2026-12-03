import React, { useState } from 'react';
import {
  UploadCloud,
  CheckCircle2,
  AlertTriangle,
  Lock,
  Eye,
  EyeOff,
  Trash2,
  Link2Off
} from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  Category,
  CategoryRule,
  DraftTransaction,
  Transaction,
  TransactionType
} from '@/domain/entities/Transaction';
import { ImportStatementUseCase } from '@/application/use-cases/ImportStatementUseCase';
import { ParsedStatementResult } from '@/application/ports/StatementParser';
import { BtgFaturaXlsxParser } from '@/infrastructure/parsers/BtgFaturaXlsxParser';
import { BtgExtratoPdfParser } from '@/infrastructure/parsers/BtgExtratoPdfParser';
import { SofisaFaturaPdfParser } from '@/infrastructure/parsers/SofisaFaturaPdfParser';
import {
  decryptXlsx,
  isEncryptedXlsx,
  XlsxPasswordError
} from '@/infrastructure/parsers/XlsxDecryptor';
import { extractPdfText, PdfPasswordError } from '@/infrastructure/parsers/PdfTextExtractor';
import { computeSha256Hex } from '@/infrastructure/export/BackupExporter';
import { Money } from '@/domain/value-objects/Money';
import { formatDateBR } from '@/domain/value-objects/LocalDate';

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
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [pendingEncrypted, setPendingEncrypted] = useState<{
    fileName: string;
    fileHash: string;
    buffer: ArrayBuffer;
    kind: 'xlsx' | 'pdf';
  } | null>(null);
  const [uploadPassword, setUploadPassword] = useState('');
  const [showUploadPassword, setShowUploadPassword] = useState(false);
  const [unlockPassword, setUnlockPassword] = useState('');
  const [showUnlockPassword, setShowUnlockPassword] = useState(false);
  const [unlocking, setUnlocking] = useState(false);

  const parseAndPreview = (name: string, hash: string, rawContent: unknown) => {
    const predicted = existingTransactions.filter((t) => t.status === 'previsto');
    const result = useCase.detectAndParse(
      name,
      rawContent,
      categoryRules,
      predicted,
      defaultCardPaymentMethodId,
      categories
    );
    setFileName(name);
    setFileHash(hash);
    setParsedResult(result);
    setDraftItems(result.items);
  };

  const processDocument = async (
    name: string,
    hash: string,
    buffer: ArrayBuffer,
    kind: 'xlsx' | 'pdf',
    password?: string
  ): Promise<boolean> => {
    try {
      if (kind === 'pdf') {
        const pdfText = await extractPdfText(
          buffer,
          password && password.length > 0 ? password : undefined
        );
        parseAndPreview(name, hash, pdfText);
        return true;
      }

      if (isEncryptedXlsx(buffer)) {
        const decrypted = await decryptXlsx(buffer, password ?? '');
        parseAndPreview(name, hash, decrypted);
        return true;
      }

      parseAndPreview(name, hash, buffer);
      return true;
    } catch (err) {
      if (err instanceof PdfPasswordError || err instanceof XlsxPasswordError) {
        setParsedResult(null);
        setDraftItems([]);
        setPendingEncrypted({ fileName: name, fileHash: hash, buffer, kind });
        if (password && password.length > 0) {
          setErrorMsg(err.message);
        }
        return false;
      }
      throw err;
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setPendingEncrypted(null);
    setUnlockPassword('');

    try {
      const buffer = await file.arrayBuffer();
      const hash = await computeSha256Hex(buffer);
      const kind: 'xlsx' | 'pdf' = /\.pdf$/i.test(file.name) ? 'pdf' : 'xlsx';
      await processDocument(file.name, hash, buffer, kind, uploadPassword);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao processar arquivo.');
      setParsedResult(null);
      setDraftItems([]);
    }
  };

  const handleUnlockDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingEncrypted) return;
    setErrorMsg(null);
    setUnlocking(true);
    try {
      const unlocked = await processDocument(
        pendingEncrypted.fileName,
        pendingEncrypted.fileHash,
        pendingEncrypted.buffer,
        pendingEncrypted.kind,
        unlockPassword
      );
      if (unlocked) {
        setPendingEncrypted(null);
        setUnlockPassword('');
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Não foi possível desbloquear o documento.'
      );
    } finally {
      setUnlocking(false);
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

  const updateDraftType = (tempId: string, nextType: TransactionType) => {
    setDraftItems((prev) =>
      prev.map((item) => (item.tempId === tempId ? { ...item, type: nextType } : item))
    );
  };

  const updateDraftDescription = (tempId: string, nextDesc: string) => {
    setDraftItems((prev) =>
      prev.map((item) => (item.tempId === tempId ? { ...item, description: nextDesc } : item))
    );
  };

  const clearPredictedMatch = (tempId: string) => {
    setDraftItems((prev) =>
      prev.map((item) =>
        item.tempId === tempId ? { ...item, matchedPredictedId: null } : item
      )
    );
  };

  const removeDraftItem = (tempId: string) => {
    setDraftItems((prev) => prev.filter((item) => item.tempId !== tempId));
  };

  const handleConfirm = async () => {
    if (!parsedResult || draftItems.length === 0) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const importedCount = draftItems.length;
      await onConfirmImport(fileName, fileHash, parsedResult, draftItems);
      setParsedResult(null);
      setDraftItems([]);
      setFileName('');
      setSuccessMsg(
        `Importação concluída: ${importedCount} ${importedCount === 1 ? 'item gravado' : 'itens gravados'} com sucesso.`
      );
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
          Selecione o arquivo (.xlsx, .xls, .csv ou .pdf)
        </span>
        <span className="text-xs text-slate-400 mt-1">
          Parsers ativos: Fatura BTG (.xlsx), Extrato BTG (.pdf) e Fatura Sofisa (.pdf)
        </span>
        <input
          type="file"
          accept=".xlsx,.xls,.csv,.pdf"
          onChange={handleFileUpload}
          className="hidden"
        />
      </label>

      <div className="bg-white p-4 rounded-2xl border border-slate-200 flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="flex items-center gap-2 text-slate-700 shrink-0">
          <Lock className="w-4 h-4 text-slate-500" />
          <label htmlFor="doc-password-optional" className="text-xs font-semibold">
            Senha do documento (opcional, se houver):
          </label>
        </div>
        <div className="relative flex-1 max-w-sm">
          <input
            id="doc-password-optional"
            type={showUploadPassword ? 'text' : 'password'}
            value={uploadPassword}
            onChange={(e) => setUploadPassword(e.target.value)}
            placeholder="Deixe vazio se não tiver senha..."
            autoComplete="off"
            className="w-full rounded-xl border border-slate-300 px-3 py-1.5 pr-9 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
          <button
            type="button"
            onClick={() => setShowUploadPassword((prev) => !prev)}
            aria-label={showUploadPassword ? 'Ocultar senha' : 'Mostrar senha'}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
          >
            {showUploadPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
          </button>
        </div>
        <span className="text-[11px] text-slate-400">
          Caso não informe agora e o .xlsx ou .pdf exija senha, ela será solicitada em seguida.
        </span>
      </div>

      {pendingEncrypted && (
        <form
          onSubmit={handleUnlockDocument}
          className="p-5 rounded-2xl bg-amber-50 border border-amber-200 space-y-3"
        >
          <div className="flex items-start gap-2.5 text-amber-900">
            <Lock className="w-5 h-5 shrink-0 mt-0.5 text-amber-700" />
            <div className="space-y-0.5">
              <p className="text-sm font-semibold">
                Documento protegido por senha: {pendingEncrypted.fileName}
              </p>
              <p className="text-xs text-amber-800">
                Arquivos {pendingEncrypted.kind === 'pdf' ? 'PDF' : 'XLSX'} criptografados exigem
                senha para leitura (em bancos como BTG/Sofisa, costuma ser os primeiros dígitos do
                CPF). O desbloqueio ocorre 100% no seu navegador.
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <input
                type={showUnlockPassword ? 'text' : 'password'}
                value={unlockPassword}
                onChange={(e) => setUnlockPassword(e.target.value)}
                placeholder="Digite a senha do documento..."
                autoFocus
                className="w-full rounded-xl border border-amber-300 bg-white px-3 py-2 pr-10 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
              <button
                type="button"
                onClick={() => setShowUnlockPassword((prev) => !prev)}
                aria-label={showUnlockPassword ? 'Ocultar senha' : 'Mostrar senha'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                {showUnlockPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <button
              type="submit"
              disabled={unlocking || !unlockPassword}
              className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold disabled:opacity-50"
            >
              {unlocking ? 'Desbloqueando...' : 'Desbloquear e ler documento'}
            </button>
            <button
              type="button"
              onClick={() => {
                setPendingEncrypted(null);
                setUnlockPassword('');
                setErrorMsg(null);
              }}
              className="px-3 py-2 rounded-xl border border-amber-300 text-amber-900 hover:bg-amber-100 text-sm font-medium"
            >
              Cancelar
            </button>
          </div>
        </form>
      )}

      {successMsg && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {parsedResult && (
        <div className="space-y-4">
          {parsedResult.warnings.length > 0 && (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs space-y-1">
              {parsedResult.warnings.map((w, idx) => (
                <p key={idx} className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
                  <span>{w}</span>
                </p>
              ))}
            </div>
          )}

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
              disabled={saving || draftItems.length === 0}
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
                  <th className="p-3">Tipo</th>
                  <th className="p-3">Categoria</th>
                  <th className="p-3">Vínculo Previsto</th>
                  <th className="p-3 text-right">Valor</th>
                  <th className="p-3 text-right">Remover</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {draftItems.map((item) => (
                  <tr key={item.tempId} className="hover:bg-slate-50">
                    <td className="p-3 whitespace-nowrap font-medium">
                      {formatDateBR(item.date)}
                    </td>
                    <td className="p-3 whitespace-nowrap text-slate-500">
                      {item.originalPurchaseDate ? formatDateBR(item.originalPurchaseDate) : '—'}
                    </td>
                    <td className="p-3 min-w-52">
                      <div className="flex flex-col gap-1">
                        <input
                          type="text"
                          value={item.description}
                          onChange={(e) => updateDraftDescription(item.tempId, e.target.value)}
                          className="w-full rounded border border-slate-200 px-2 py-1 text-xs text-slate-900"
                        />
                        <div className="flex gap-1">
                          {item.kind === 'transfer' && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-200 text-[10px]">
                              Transferência
                            </span>
                          )}
                          {item.isRefund && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px]">
                              Estorno
                            </span>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="p-3 whitespace-nowrap">
                      <select
                        value={item.type}
                        onChange={(e) =>
                          updateDraftType(item.tempId, e.target.value as TransactionType)
                        }
                        className="rounded border border-slate-300 px-2 py-1 text-xs"
                      >
                        <option value="Entrada">Entrada</option>
                        <option value="Despesa Fixa">Despesa Fixa</option>
                        <option value="Despesa Variável">Despesa Variável</option>
                        <option value="Investimento / Aporte">Investimento / Aporte</option>
                      </select>
                    </td>
                    <td className="p-3 whitespace-nowrap">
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
                    <td className="p-3 whitespace-nowrap">
                      {item.matchedPredictedId ? (
                        <div className="inline-flex items-center gap-1">
                          <span className="px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 font-medium">
                            Conciliar previsto
                          </span>
                          <button
                            type="button"
                            onClick={() => clearPredictedMatch(item.tempId)}
                            title="Desvincular previsto e importar como novo"
                            className="p-1 rounded text-slate-400 hover:text-slate-700"
                          >
                            <Link2Off className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <span className="text-slate-400">Novo</span>
                      )}
                    </td>
                    <td className="p-3 whitespace-nowrap text-right font-semibold">
                      {Money.fromCents(item.amountCents).formatBRL()}
                    </td>
                    <td className="p-3 whitespace-nowrap text-right">
                      <button
                        type="button"
                        onClick={() => removeDraftItem(item.tempId)}
                        title="Remover da prévia"
                        className="p-1 rounded text-slate-400 hover:text-rose-700 hover:bg-rose-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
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
