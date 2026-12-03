import React, { useMemo, useState } from 'react';
import { Plus, Trash2, Check, Filter } from 'lucide-react';
import {
  Category,
  PaymentMethod,
  Transaction,
  TransactionStatus,
  TransactionType
} from '@/domain/entities/Transaction';
import { Money } from '@/domain/value-objects/Money';

interface TransactionsPageProps {
  transactions: Transaction[];
  categories: Category[];
  paymentMethods: PaymentMethod[];
  onCreate: (payload: Omit<Transaction, 'id' | 'isModified'>) => Promise<void>;
  onToggleStatus: (tx: Transaction) => Promise<void>;
  onBulkDelete: (ids: string[]) => Promise<void>;
}

export const TransactionsPage: React.FC<TransactionsPageProps> = ({
  transactions,
  categories,
  paymentMethods,
  onCreate,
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

  // Formulário de novo lançamento
  const todayISO = new Date().toISOString().slice(0, 10);
  const [date, setDate] = useState(todayISO);
  const [categoryId, setCategoryId] = useState('');
  const [type, setType] = useState<TransactionType>('Despesa Variável');
  const [description, setDescription] = useState('');
  const [paymentMethodId, setPaymentMethodId] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [status, setStatus] = useState<TransactionStatus>('realizado');

  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const pmMap = useMemo(() => new Map(paymentMethods.map((p) => [p.id, p.name])), [paymentMethods]);

  const handleDateChange = (newDate: string) => {
    setDate(newDate);
    // Regra: data futura nasce previsto; hoje ou anterior nasce realizado
    setStatus(newDate > todayISO ? 'previsto' : 'realizado');
  };

  const handleCategoryChange = (newCatId: string) => {
    setCategoryId(newCatId);
    const found = catMap.get(newCatId);
    if (found) setType(found.defaultType);
  };

  const filtered = useMemo(() => {
    const minCents = minVal ? Money.parseBRL(minVal).cents : null;
    const maxCents = maxVal ? Money.parseBRL(maxVal).cents : null;

    return transactions
      .filter((tx) => {
        if (dateFrom && tx.date < dateFrom) return false;
        if (dateTo && tx.date > dateTo) return false;
        if (monthFilter && !tx.date.startsWith(monthFilter)) return false;
        if (typeFilter && tx.type !== typeFilter) return false;
        if (categoryFilter && tx.categoryId !== categoryFilter) return false;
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim() || !amountInput) return;
    const money = Money.parseBRL(amountInput).abs();
    if (money.cents <= 0) return;

    await onCreate({
      date,
      type,
      categoryId: categoryId || null,
      description: description.trim(),
      paymentMethodId: paymentMethodId || null,
      amountCents: money.cents,
      status,
      kind: 'transaction',
      isRefund: false,
      source: 'manual'
    });

    setDescription('');
    setAmountInput('');
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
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
              await onBulkDelete(Array.from(selectedIds));
              setSelectedIds(new Set());
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700"
          >
            <Trash2 className="w-4 h-4" />
            Excluir ({selectedIds.size})
          </button>
        )}
      </div>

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
            {categories.map((c) => (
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
            {paymentMethods.map((p) => (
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
            className="self-end p-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white"
            title="Adicionar lançamento"
          >
            <Plus className="w-5 h-5" />
          </button>
        </div>
      </form>

      {/* Filtros completos */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 uppercase">
          <Filter className="w-3.5 h-3.5" />
          Filtros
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
      </div>

      {/* Tabela Desktop */}
      <div className="hidden md:block bg-white rounded-2xl border border-slate-200 shadow-xs overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <th className="p-3 w-8"></th>
              <th className="p-3">Data</th>
              <th className="p-3">Tipo</th>
              <th className="p-3">Categoria</th>
              <th className="p-3">Descrição</th>
              <th className="p-3">Pagamento</th>
              <th className="p-3">Status</th>
              <th className="p-3 text-right">Valor</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {filtered.map((tx) => (
              <tr key={tx.id} className="hover:bg-slate-50">
                <td className="p-3">
                  <input
                    type="checkbox"
                    checked={selectedIds.has(tx.id)}
                    onChange={() => toggleSelect(tx.id)}
                  />
                </td>
                <td className="p-3 whitespace-nowrap text-slate-600">{tx.date}</td>
                <td className="p-3 whitespace-nowrap text-xs font-medium">{tx.type}</td>
                <td className="p-3 whitespace-nowrap text-slate-700">
                  {tx.categoryId ? catMap.get(tx.categoryId)?.name : '—'}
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
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${
                      tx.status === 'realizado'
                        ? 'bg-emerald-100 text-emerald-800'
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
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Cards Mobile */}
      <div className="md:hidden space-y-2.5">
        {filtered.map((tx) => (
          <div key={tx.id} className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
            <div className="flex justify-between items-start gap-2">
              <div>
                <p className="text-sm font-semibold text-slate-900">{tx.description}</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  {tx.date} · {tx.categoryId ? catMap.get(tx.categoryId)?.name : tx.type}
                </p>
              </div>
              <span className="text-sm font-bold text-slate-900">
                {Money.fromCents(tx.amountCents).formatBRL()}
              </span>
            </div>
            <div className="flex items-center justify-between mt-3 pt-2 border-t border-slate-100">
              <span className="text-xs text-slate-500">
                {tx.paymentMethodId ? pmMap.get(tx.paymentMethodId) : ''}
              </span>
              <button
                type="button"
                onClick={() => onToggleStatus(tx)}
                className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${
                  tx.status === 'realizado'
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                {tx.status}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
