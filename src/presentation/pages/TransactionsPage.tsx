import React, { useMemo, useState } from 'react';
import { Plus, Trash2, Check, Filter, Pencil, X, RotateCcw, AlertCircle } from 'lucide-react';
import {
  Category,
  PaymentMethod,
  Transaction,
  TransactionKind,
  TransactionStatus,
  TransactionType
} from '@/domain/entities/Transaction';
import { Money } from '@/domain/value-objects/Money';
import { formatDateBR, getLocalTodayISO } from '@/domain/value-objects/LocalDate';
import { TransactionUpdatePayload } from '@/App';

interface TransactionsPageProps {
  transactions: Transaction[];
  categories: Category[];
  paymentMethods: PaymentMethod[];
  onCreate: (payload: Omit<Transaction, 'id' | 'isModified'>) => Promise<void>;
  onUpdate: (id: string, payload: TransactionUpdatePayload) => Promise<void>;
  onToggleStatus: (tx: Transaction) => Promise<void>;
  onBulkDelete: (ids: string[]) => Promise<void>;
}

type NatureOption = 'normal' | 'refund' | 'transfer';

function getNatureFromTx(tx: Transaction): NatureOption {
  if (tx.kind === 'transfer') return 'transfer';
  if (tx.isRefund) return 'refund';
  return 'normal';
}

function getKindAndRefund(nature: NatureOption): { kind: TransactionKind; isRefund: boolean } {
  if (nature === 'transfer') return { kind: 'transfer', isRefund: false };
  if (nature === 'refund') return { kind: 'transaction', isRefund: true };
  return { kind: 'transaction', isRefund: false };
}

export const TransactionsPage: React.FC<TransactionsPageProps> = ({
  transactions,
  categories,
  paymentMethods,
  onCreate,
  onUpdate,
  onToggleStatus,
  onBulkDelete
}) => {
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [monthFilter, setMonthFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [paymentFilter, setPaymentFilter] = useState('');
  const [minVal, setMinVal] = useState('');
  const [maxVal, setMaxVal] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [pageError, setPageError] = useState<string | null>(null);

  // Formulário de novo lançamento
  const todayISO = getLocalTodayISO();
  const [date, setDate] = useState(todayISO);
  const [categoryId, setCategoryId] = useState('');
  const [type, setType] = useState<TransactionType>('Despesa Variável');
  const [description, setDescription] = useState('');
  const [paymentMethodId, setPaymentMethodId] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [status, setStatus] = useState<TransactionStatus>('realizado');
  const [creating, setCreating] = useState(false);

  // Estado do modal de edição de lançamento
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [editDate, setEditDate] = useState('');
  const [editType, setEditType] = useState<TransactionType>('Despesa Variável');
  const [editCategoryId, setEditCategoryId] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editPaymentMethodId, setEditPaymentMethodId] = useState('');
  const [editAmountInput, setEditAmountInput] = useState('');
  const [editStatus, setEditStatus] = useState<TransactionStatus>('realizado');
  const [editNature, setEditNature] = useState<NatureOption>('normal');
  const [editError, setEditError] = useState<string | null>(null);
  const [updating, setUpdating] = useState(false);

  // Confirmação de exclusão individual
  const [confirmDeleteTx, setConfirmDeleteTx] = useState<Transaction | null>(null);
  const [deletingSingle, setDeletingSingle] = useState(false);

  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const pmMap = useMemo(() => new Map(paymentMethods.map((p) => [p.id, p.name])), [paymentMethods]);
  const activeCategories = useMemo(() => categories.filter((c) => c.active), [categories]);
  const activePaymentMethods = useMemo(
    () => paymentMethods.filter((p) => p.active),
    [paymentMethods]
  );

  const handleDateChange = (newDate: string) => {
    setDate(newDate);
    setStatus(newDate > getLocalTodayISO() ? 'previsto' : 'realizado');
  };

  const handleCategoryChange = (newCatId: string) => {
    setCategoryId(newCatId);
    const found = catMap.get(newCatId);
    if (found) setType(found.defaultType);
  };

  const hasActiveFilters = Boolean(
    dateFrom ||
      dateTo ||
      monthFilter ||
      typeFilter ||
      categoryFilter ||
      paymentFilter ||
      minVal ||
      maxVal
  );

  const clearFilters = () => {
    setDateFrom('');
    setDateTo('');
    setMonthFilter('');
    setTypeFilter('');
    setCategoryFilter('');
    setPaymentFilter('');
    setMinVal('');
    setMaxVal('');
  };

  const filtered = useMemo(() => {
    const minMoney = minVal ? Money.tryParseBRL(minVal) : null;
    const maxMoney = maxVal ? Money.tryParseBRL(maxVal) : null;
    const minCents = minMoney ? minMoney.abs().cents : null;
    const maxCents = maxMoney ? maxMoney.abs().cents : null;

    return transactions
      .filter((tx) => {
        if (dateFrom && tx.date < dateFrom) return false;
        if (dateTo && tx.date > dateTo) return false;
        if (monthFilter && !tx.date.startsWith(monthFilter)) return false;
        if (typeFilter && tx.type !== typeFilter) return false;
        if (categoryFilter === '__none__' && tx.categoryId !== null) return false;
        if (categoryFilter && categoryFilter !== '__none__' && tx.categoryId !== categoryFilter) {
          return false;
        }
        if (paymentFilter && tx.paymentMethodId !== paymentFilter) return false;
        if (minCents !== null && tx.amountCents < minCents) return false;
        if (maxCents !== null && tx.amountCents > maxCents) return false;
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [
    transactions,
    dateFrom,
    dateTo,
    monthFilter,
    typeFilter,
    categoryFilter,
    paymentFilter,
    minVal,
    maxVal
  ]);

  const filteredSummary = useMemo(() => {
    let totalExpenses = 0;
    let totalIncome = 0;
    for (const tx of filtered) {
      if (tx.kind === 'transfer' || tx.status === 'ignorado') continue;
      const signed = tx.isRefund ? -tx.amountCents : tx.amountCents;
      if (tx.type === 'Entrada') totalIncome += signed;
      else if (tx.type === 'Despesa Fixa' || tx.type === 'Despesa Variável') {
        totalExpenses += signed;
      }
    }
    return { totalExpenses, totalIncome };
  }, [filtered]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPageError(null);
    if (!description.trim() || !amountInput) return;

    const parsed = Money.tryParseBRL(amountInput);
    if (!parsed || parsed.abs().cents <= 0) {
      setPageError('Informe um valor monetário válido maior que zero.');
      return;
    }

    setCreating(true);
    try {
      await onCreate({
        date,
        type,
        categoryId: categoryId || null,
        description: description.trim(),
        paymentMethodId: paymentMethodId || null,
        amountCents: parsed.abs().cents,
        status,
        kind: 'transaction',
        isRefund: false,
        source: 'manual'
      });

      setDescription('');
      setAmountInput('');
    } catch (err) {
      setPageError(err instanceof Error ? err.message : 'Erro ao criar lançamento.');
    } finally {
      setCreating(false);
    }
  };

  const openEditModal = (tx: Transaction) => {
    setEditingTx(tx);
    setEditDate(tx.date);
    setEditType(tx.type);
    setEditCategoryId(tx.categoryId ?? '');
    setEditDescription(tx.description);
    setEditPaymentMethodId(tx.paymentMethodId ?? '');
    setEditAmountInput(Money.fromCents(tx.amountCents).formatInputBRL());
    setEditStatus(tx.status);
    setEditNature(getNatureFromTx(tx));
    setEditError(null);
  };

  const handleEditCategoryChange = (newCatId: string) => {
    setEditCategoryId(newCatId);
    const found = catMap.get(newCatId);
    if (found) {
      setEditType(found.defaultType);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTx) return;
    setEditError(null);

    if (!editDescription.trim()) {
      setEditError('A descrição não pode ficar em branco.');
      return;
    }
    const parsed = Money.tryParseBRL(editAmountInput);
    if (!parsed || parsed.abs().cents <= 0) {
      setEditError('Informe um valor válido maior que zero (ex.: 150,00).');
      return;
    }

    const { kind, isRefund } = getKindAndRefund(editNature);
    setUpdating(true);
    try {
      await onUpdate(editingTx.id, {
        date: editDate,
        type: editType,
        categoryId: editCategoryId || null,
        description: editDescription.trim(),
        paymentMethodId: editPaymentMethodId || null,
        amountCents: parsed.abs().cents,
        status: editStatus,
        kind,
        isRefund
      });
      setEditingTx(null);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Erro ao salvar alterações.');
    } finally {
      setUpdating(false);
    }
  };

  const handleConfirmSingleDelete = async () => {
    if (!confirmDeleteTx) return;
    setDeletingSingle(true);
    setPageError(null);
    try {
      await onBulkDelete([confirmDeleteTx.id]);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(confirmDeleteTx.id);
        return next;
      });
      setConfirmDeleteTx(null);
    } catch (err) {
      setPageError(err instanceof Error ? err.message : 'Erro ao excluir lançamento.');
    } finally {
      setDeletingSingle(false);
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allFilteredSelected =
    filtered.length > 0 && filtered.every((tx) => selectedIds.has(tx.id));

  const toggleSelectAllFiltered = () => {
    if (allFilteredSelected) {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        for (const tx of filtered) next.delete(tx.id);
        return next;
      });
    } else {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        for (const tx of filtered) next.add(tx.id);
        return next;
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Lançamentos</h2>
          <p className="text-sm text-slate-500">
            Entradas, despesas, aportes e lançamentos futuros previstos
          </p>
        </div>
        {selectedIds.size > 0 && (
          <button
            type="button"
            onClick={async () => {
              setPageError(null);
              try {
                await onBulkDelete(Array.from(selectedIds));
                setSelectedIds(new Set());
              } catch (err) {
                setPageError(err instanceof Error ? err.message : 'Erro ao excluir selecionados.');
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700"
          >
            <Trash2 className="w-4 h-4" />
            Excluir ({selectedIds.size})
          </button>
        )}
      </div>

      {pageError && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{pageError}</span>
          </div>
          <button type="button" onClick={() => setPageError(null)} className="text-rose-600">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Formulário rápido */}
      <form
        onSubmit={handleSubmit}
        className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3 items-end"
      >
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Data</label>
          <input
            type="date"
            value={date}
            onChange={(e) => handleDateChange(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
            required
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Categoria</label>
          <select
            value={categoryId}
            onChange={(e) => handleCategoryChange(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
          >
            <option value="">Selecione...</option>
            {activeCategories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Tipo</label>
          <select
            value={type}
            onChange={(e) => setType(e.target.value as TransactionType)}
            className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
          >
            <option value="Entrada">Entrada</option>
            <option value="Despesa Fixa">Despesa Fixa</option>
            <option value="Despesa Variável">Despesa Variável</option>
            <option value="Investimento / Aporte">Investimento / Aporte</option>
          </select>
        </div>
        <div className="lg:col-span-2">
          <label className="block text-xs font-medium text-slate-600 mb-1">Descrição</label>
          <input
            type="text"
            placeholder="Ex.: Supermercado, Salário..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
            required
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Pagamento</label>
          <select
            value={paymentMethodId}
            onChange={(e) => setPaymentMethodId(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
          >
            <option value="">Selecione...</option>
            {activePaymentMethods.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
        <div className="flex gap-2">
          <div className="flex-1">
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Valor ({status === 'previsto' ? 'Prev.' : 'Real.'})
            </label>
            <input
              type="text"
              placeholder="0,00"
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
              required
            />
          </div>
          <button
            type="submit"
            disabled={creating}
            className="self-end p-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50"
            title="Adicionar lançamento"
          >
            <Plus className="w-5 h-5" />
          </button>
        </div>
      </form>

      {/* Filtros completos */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 uppercase">
            <Filter className="w-3.5 h-3.5" />
            Filtros ({filtered.length} {filtered.length === 1 ? 'registro' : 'registros'})
          </div>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800"
            >
              <RotateCcw className="w-3 h-3" />
              Limpar filtros
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            aria-label="Data inicial"
            className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs"
          />
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            aria-label="Data final"
            className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs"
          />
          <input
            type="month"
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            aria-label="Mês"
            className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs"
          />
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs"
          >
            <option value="">Todos os tipos</option>
            <option value="Entrada">Entrada</option>
            <option value="Despesa Fixa">Despesa Fixa</option>
            <option value="Despesa Variável">Despesa Variável</option>
            <option value="Investimento / Aporte">Investimento / Aporte</option>
          </select>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs"
          >
            <option value="">Todas categorias</option>
            <option value="__none__">Sem categoria</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <select
            value={paymentFilter}
            onChange={(e) => setPaymentFilter(e.target.value)}
            className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs"
          >
            <option value="">Todas formas</option>
            {paymentMethods.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <input
            type="text"
            placeholder="Valor mín."
            value={minVal}
            onChange={(e) => setMinVal(e.target.value)}
            className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs"
          />
          <input
            type="text"
            placeholder="Valor máx."
            value={maxVal}
            onChange={(e) => setMaxVal(e.target.value)}
            className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs"
          />
        </div>
        {filtered.length > 0 && (
          <div className="pt-2 border-t border-slate-100 flex flex-wrap gap-4 text-xs text-slate-600">
            <span>
              Entradas filtradas:{' '}
              <strong className="text-emerald-700">
                {Money.fromCents(filteredSummary.totalIncome).formatBRL()}
              </strong>
            </span>
            <span>
              Despesas filtradas:{' '}
              <strong className="text-slate-900">
                {Money.fromCents(filteredSummary.totalExpenses).formatBRL()}
              </strong>
            </span>
          </div>
        )}
      </div>

      {/* Tabela Desktop */}
      <div className="hidden md:block bg-white rounded-2xl border border-slate-200 shadow-xs overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <th className="p-3 w-8">
                <input
                  type="checkbox"
                  checked={allFilteredSelected}
                  onChange={toggleSelectAllFiltered}
                  aria-label="Selecionar todos"
                />
              </th>
              <th className="p-3">Data</th>
              <th className="p-3">Tipo</th>
              <th className="p-3">Categoria</th>
              <th className="p-3">Descrição</th>
              <th className="p-3">Pagamento</th>
              <th className="p-3">Status</th>
              <th className="p-3 text-right">Valor</th>
              <th className="p-3 text-right">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={9} className="p-8 text-center text-sm text-slate-400">
                  Nenhum lançamento encontrado para os filtros atuais.
                </td>
              </tr>
            ) : (
              filtered.map((tx) => {
                const cat = tx.categoryId ? catMap.get(tx.categoryId) : undefined;
                return (
                  <tr key={tx.id} className="hover:bg-slate-50">
                    <td className="p-3">
                      <input
                        type="checkbox"
                        checked={selectedIds.has(tx.id)}
                        onChange={() => toggleSelect(tx.id)}
                      />
                    </td>
                    <td className="p-3 whitespace-nowrap text-slate-600">
                      {formatDateBR(tx.date)}
                    </td>
                    <td className="p-3 whitespace-nowrap text-xs font-medium">{tx.type}</td>
                    <td className="p-3 whitespace-nowrap text-slate-700">
                      {cat ? (
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: cat.color }}
                          />
                          {cat.name}
                        </span>
                      ) : (
                        <span className="text-slate-400">Sem categoria</span>
                      )}
                    </td>
                    <td className="p-3 text-slate-900">
                      {tx.description}
                      {tx.kind === 'transfer' && (
                        <span className="ml-2 px-1.5 py-0.5 text-[10px] rounded bg-slate-200 text-slate-700">
                          Transferência
                        </span>
                      )}
                      {tx.isRefund && (
                        <span className="ml-2 px-1.5 py-0.5 text-[10px] rounded bg-emerald-100 text-emerald-700">
                          Estorno
                        </span>
                      )}
                    </td>
                    <td className="p-3 whitespace-nowrap text-slate-600">
                      {tx.paymentMethodId ? pmMap.get(tx.paymentMethodId) : '—'}
                    </td>
                    <td className="p-3 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onToggleStatus(tx)}
                        title="Alternar entre realizado e previsto"
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${
                          tx.status === 'realizado'
                            ? 'bg-emerald-100 text-emerald-800'
                            : tx.status === 'ignorado'
                              ? 'bg-slate-200 text-slate-700'
                              : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {tx.status === 'realizado' && <Check className="w-3 h-3" />}
                        {tx.status}
                      </button>
                    </td>
                    <td className="p-3 whitespace-nowrap text-right font-semibold text-slate-900">
                      {Money.fromCents(tx.amountCents).formatBRL()}
                    </td>
                    <td className="p-3 whitespace-nowrap text-right">
                      <div className="inline-flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(tx)}
                          title="Editar lançamento"
                          aria-label={`Editar ${tx.description}`}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 transition"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteTx(tx)}
                          title="Excluir lançamento"
                          aria-label={`Excluir ${tx.description}`}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-rose-700 hover:bg-rose-50 transition"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Cards Mobile */}
      <div className="md:hidden space-y-2.5">
        {filtered.length === 0 ? (
          <div className="bg-white p-8 rounded-xl border border-slate-200 text-center text-sm text-slate-400">
            Nenhum lançamento encontrado para os filtros atuais.
          </div>
        ) : (
          filtered.map((tx) => {
            const cat = tx.categoryId ? catMap.get(tx.categoryId) : undefined;
            return (
              <div key={tx.id} className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
                <div className="flex justify-between items-start gap-2">
                  <div className="flex items-start gap-2.5">
                    <input
                      type="checkbox"
                      checked={selectedIds.has(tx.id)}
                      onChange={() => toggleSelect(tx.id)}
                      className="mt-1"
                    />
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {tx.description}
                        {tx.kind === 'transfer' && (
                          <span className="ml-1.5 px-1.5 py-0.5 text-[10px] rounded bg-slate-200 text-slate-700">
                            Transferência
                          </span>
                        )}
                        {tx.isRefund && (
                          <span className="ml-1.5 px-1.5 py-0.5 text-[10px] rounded bg-emerald-100 text-emerald-700">
                            Estorno
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {formatDateBR(tx.date)} · {cat ? cat.name : tx.type}
                      </p>
                    </div>
                  </div>
                  <span className="text-sm font-bold text-slate-900 shrink-0">
                    {Money.fromCents(tx.amountCents).formatBRL()}
                  </span>
                </div>
                <div className="flex items-center justify-between mt-3 pt-2 border-t border-slate-100">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onToggleStatus(tx)}
                      className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${
                        tx.status === 'realizado'
                          ? 'bg-emerald-100 text-emerald-800'
                          : tx.status === 'ignorado'
                            ? 'bg-slate-200 text-slate-700'
                            : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {tx.status}
                    </button>
                    <span className="text-xs text-slate-500">
                      {tx.paymentMethodId ? pmMap.get(tx.paymentMethodId) : ''}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditModal(tx)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteTx(tx)}
                      className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50"
                      aria-label={`Excluir ${tx.description}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Modal de Edição de Lançamento */}
      {editingTx && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-tx-title"
        >
          <div className="bg-white w-full max-w-lg rounded-2xl border border-slate-200 shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 id="edit-tx-title" className="text-base font-bold text-slate-900">
                  Editar lançamento
                </h3>
                <p className="text-xs text-slate-500">
                  Origem: {editingTx.source === 'import' ? 'Importação' : editingTx.source === 'recurrence' ? 'Recorrência' : 'Manual'}
                  {editingTx.statementRef ? ` · Fatura ${editingTx.statementRef}` : ''}
                  {editingTx.installmentCurrent && editingTx.installmentTotal
                    ? ` · Parcela ${editingTx.installmentCurrent}/${editingTx.installmentTotal}`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingTx(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="p-5 space-y-4">
              {editError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
                  {editError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Data</label>
                  <input
                    type="date"
                    required
                    value={editDate}
                    onChange={(e) => setEditDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Valor (R$)</label>
                  <input
                    type="text"
                    required
                    value={editAmountInput}
                    onChange={(e) => setEditAmountInput(e.target.value)}
                    placeholder="0,00"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Descrição</label>
                <input
                  type="text"
                  required
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Categoria</label>
                  <select
                    value={editCategoryId}
                    onChange={(e) => handleEditCategoryChange(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="">Sem categoria</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Tipo</label>
                  <select
                    value={editType}
                    onChange={(e) => setEditType(e.target.value as TransactionType)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="Entrada">Entrada</option>
                    <option value="Despesa Fixa">Despesa Fixa</option>
                    <option value="Despesa Variável">Despesa Variável</option>
                    <option value="Investimento / Aporte">Investimento / Aporte</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Forma de Pagamento
                  </label>
                  <select
                    value={editPaymentMethodId}
                    onChange={(e) => setEditPaymentMethodId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
                  >
                    <option value="">Nenhuma</option>
                    {paymentMethods.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as TransactionStatus)}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
                  >
                    <option value="realizado">Realizado</option>
                    <option value="previsto">Previsto</option>
                    <option value="ignorado">Ignorado</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Natureza</label>
                  <select
                    value={editNature}
                    onChange={(e) => setEditNature(e.target.value as NatureOption)}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
                  >
                    <option value="normal">Normal</option>
                    <option value="refund">Estorno (abate gasto)</option>
                    <option value="transfer">Transferência (fora totais)</option>
                  </select>
                </div>
              </div>

              {editingTx.source === 'recurrence' && (
                <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  Este lançamento veio de uma recorrência. Ao salvar, ele será marcado como editado
                  manualmente para não ser sobrescrito pela regra.
                </p>
              )}

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingTx(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-50 text-sm font-medium"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={updating}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold disabled:opacity-50"
                >
                  {updating ? 'Salvando...' : 'Salvar alterações'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Confirmação de Exclusão */}
      {confirmDeleteTx && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white w-full max-w-md rounded-2xl border border-slate-200 shadow-xl p-5 space-y-4">
            <h3 className="text-base font-bold text-slate-900">Excluir lançamento?</h3>
            <p className="text-sm text-slate-600">
              Tem certeza que deseja excluir{' '}
              <strong>{confirmDeleteTx.description}</strong> (
              {Money.fromCents(confirmDeleteTx.amountCents).formatBRL()} em{' '}
              {formatDateBR(confirmDeleteTx.date)})? Esta ação não pode ser desfeita.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteTx(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-50 text-sm font-medium"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deletingSingle}
                onClick={handleConfirmSingleDelete}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold disabled:opacity-50"
              >
                {deletingSingle ? 'Excluindo...' : 'Excluir'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
