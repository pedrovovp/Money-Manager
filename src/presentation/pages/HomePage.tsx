import React, { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  ArrowUpRight,
  ArrowDownRight,
  CalendarClock,
  Pencil,
  X,
  AlertCircle
} from 'lucide-react';
import { Category, RecurringRule, Transaction } from '@/domain/entities/Transaction';
import { TotalsCalculator } from '@/domain/services/TotalsCalculator';
import { Money } from '@/domain/value-objects/Money';
import { YearMonth } from '@/domain/value-objects/YearMonth';
import { formatDateBR, getLocalTodayISO } from '@/domain/value-objects/LocalDate';

interface HomePageProps {
  transactions: Transaction[];
  categories: Category[];
  recurringRules?: RecurringRule[];
  onConfirmPredicted: (id: string, adjustedAmountCents?: number) => Promise<void>;
}

export const HomePage: React.FC<HomePageProps> = ({
  transactions,
  categories,
  recurringRules = [],
  onConfirmPredicted
}) => {
  const [selectedYm, setSelectedYm] = useState<YearMonth>(() => YearMonth.current());
  const [editingAmountId, setEditingAmountId] = useState<string | null>(null);
  const [adjustedInput, setAdjustedInput] = useState('');
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const ymStr = selectedYm.toString();
  const kpis = TotalsCalculator.calculateMonth(transactions, ymStr);
  const todayISO = getLocalTodayISO();
  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);
  const estimateRuleIds = useMemo(
    () => new Set(recurringRules.filter((r) => r.isEstimate).map((r) => r.id)),
    [recurringRules]
  );

  // Previstos com data vencida (até hoje) para confirmação em 1 toque (ou com ajuste de valor)
  const duePredicted = useMemo(
    () =>
      transactions
        .filter((tx) => tx.status === 'previsto' && tx.date <= todayISO)
        .sort((a, b) => a.date.localeCompare(b.date)),
    [transactions, todayISO]
  );

  const startAdjustAmount = (tx: Transaction) => {
    setErrorMsg(null);
    setEditingAmountId(tx.id);
    setAdjustedInput(Money.fromCents(tx.amountCents).formatInputBRL());
  };

  const handleConfirm = async (tx: Transaction) => {
    setErrorMsg(null);
    let adjustedCents: number | undefined;

    if (editingAmountId === tx.id) {
      const parsed = Money.tryParseBRL(adjustedInput);
      if (!parsed || parsed.abs().cents <= 0) {
        setErrorMsg('Informe um valor válido maior que zero antes de confirmar.');
        return;
      }
      if (parsed.abs().cents !== tx.amountCents) {
        adjustedCents = parsed.abs().cents;
      }
    }

    setConfirmingId(tx.id);
    try {
      await onConfirmPredicted(tx.id, adjustedCents);
      if (editingAmountId === tx.id) {
        setEditingAmountId(null);
        setAdjustedInput('');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao confirmar lançamento.');
    } finally {
      setConfirmingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Cabeçalho e Seletor de Mês */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Visão Geral</h2>
          <p className="text-sm text-slate-500">
            Competência mensal · Investimentos e transferências isolados dos gastos
          </p>
        </div>

        <div className="inline-flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-2 py-1.5 shadow-xs self-start">
          <button
            type="button"
            onClick={() => setSelectedYm((prev) => prev.addMonths(-1))}
            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600"
            aria-label="Mês anterior"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="min-w-36 text-center text-sm font-semibold text-slate-800">
            {selectedYm.labelPT()}
          </span>
          <button
            type="button"
            onClick={() => setSelectedYm((prev) => prev.addMonths(1))}
            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600"
            aria-label="Próximo mês"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 4 Cards Principais */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>GASTOS DO MÊS (REALIZADO)</span>
            <ArrowDownRight className="w-4 h-4 text-rose-500" />
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-2">
            {Money.fromCents(kpis.realizedExpensesCents).formatBRL()}
          </p>
          <p className="text-xs text-slate-400 mt-1">Fixas + Variáveis − Estornos</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>ENTRADAS DO MÊS (REALIZADO)</span>
            <ArrowUpRight className="w-4 h-4 text-emerald-500" />
          </div>
          <p className="text-2xl font-bold text-emerald-600 mt-2">
            {Money.fromCents(kpis.realizedIncomeCents).formatBRL()}
          </p>
          <p className="text-xs text-slate-400 mt-1">
            Saldo realizado: {Money.fromCents(kpis.realizedBalanceCents).formatBRL()}
          </p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>PREVISÃO DE GASTOS</span>
            <CalendarClock className="w-4 h-4 text-amber-500" />
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-2">
            {Money.fromCents(kpis.projectedExpensesCents).formatBRL()}
          </p>
          <p className="text-xs text-slate-400 mt-1">Realizado + Previstos do mês</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>PREVISÃO DE ENTRADAS</span>
            <CalendarClock className="w-4 h-4 text-sky-500" />
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-2">
            {Money.fromCents(kpis.projectedIncomeCents).formatBRL()}
          </p>
          <p className="text-xs text-slate-400 mt-1">
            Aportes separados: {Money.fromCents(kpis.projectedInvestmentsCents).formatBRL()}
          </p>
        </div>
      </div>

      {/* Bloco A Confirmar */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold text-slate-900">A confirmar</h3>
            <p className="text-xs text-slate-500">
              Lançamentos previstos com data vencida (confirme em um toque ou ajuste o valor real)
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-800">
            {duePredicted.length}
          </span>
        </div>

        {errorMsg && (
          <div className="mx-5 mt-3 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
            <button type="button" onClick={() => setErrorMsg(null)}>
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {duePredicted.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">
            Nenhum lançamento previsto vencido aguardando confirmação.
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {duePredicted.map((tx) => {
              const isAdjusting = editingAmountId === tx.id;
              const isEstimate =
                Boolean(tx.recurringRuleId && estimateRuleIds.has(tx.recurringRuleId)) ||
                tx.description.toLowerCase().includes('estimado');

              return (
                <li
                  key={tx.id}
                  className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50"
                >
                  <div>
                    <p className="text-sm font-medium text-slate-900">
                      {tx.description}
                      {isEstimate && (
                        <span className="ml-2 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px]">
                          Estimado
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-slate-500">
                      {formatDateBR(tx.date)} ·{' '}
                      {tx.categoryId ? catMap.get(tx.categoryId) : tx.type}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 self-end sm:self-center">
                    {isAdjusting ? (
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs text-slate-500">R$</span>
                        <input
                          type="text"
                          value={adjustedInput}
                          onChange={(e) => setAdjustedInput(e.target.value)}
                          aria-label="Valor ajustado"
                          className="w-28 rounded-lg border border-slate-300 px-2.5 py-1 text-sm font-semibold text-right"
                          autoFocus
                        />
                        <button
                          type="button"
                          onClick={() => setEditingAmountId(null)}
                          title="Cancelar ajuste"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <span className="text-sm font-semibold text-slate-800">
                          {Money.fromCents(tx.amountCents).formatBRL()}
                        </span>
                        <button
                          type="button"
                          onClick={() => startAdjustAmount(tx)}
                          title="Ajustar valor antes de confirmar"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 text-xs font-medium transition"
                        >
                          <Pencil className="w-3 h-3" />
                          Ajustar
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      disabled={confirmingId === tx.id}
                      onClick={() => handleConfirm(tx)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium transition disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {confirmingId === tx.id ? 'Confirmando...' : 'Confirmar'}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
};
