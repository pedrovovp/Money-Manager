import React, { useState } from 'react';
import { ChevronLeft, ChevronRight, CheckCircle2, ArrowUpRight, ArrowDownRight, CalendarClock } from 'lucide-react';
import { Category, Transaction } from '@/domain/entities/Transaction';
import { TotalsCalculator } from '@/domain/services/TotalsCalculator';
import { Money } from '@/domain/value-objects/Money';
import { YearMonth } from '@/domain/value-objects/YearMonth';

interface HomePageProps {
  transactions: Transaction[];
  categories: Category[];
  onConfirmPredicted: (id: string, adjustedAmountCents?: number) => Promise<void>;
}

export const HomePage: React.FC<HomePageProps> = ({
  transactions,
  categories,
  onConfirmPredicted
}) => {
  const [selectedYm, setSelectedYm] = useState<YearMonth>(() => YearMonth.current());
  const ymStr = selectedYm.toString();
  const kpis = TotalsCalculator.calculateMonth(transactions, ymStr);
  const todayISO = new Date().toISOString().slice(0, 10);
  const catMap = new Map(categories.map((c) => [c.id, c.name]));

  // Previstos com data vencida (até hoje) para confirmação em 1 toque
  const duePredicted = transactions
    .filter((tx) => tx.status === 'previsto' && tx.date <= todayISO)
    .sort((a, b) => a.date.localeCompare(b.date));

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
              Lançamentos previstos com data vencida (confirmação em um toque)
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-800">
            {duePredicted.length}
          </span>
        </div>

        {duePredicted.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">
            Nenhum lançamento previsto vencido aguardando confirmação.
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {duePredicted.map((tx) => (
              <li
                key={tx.id}
                className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50"
              >
                <div>
                  <p className="text-sm font-medium text-slate-900">{tx.description}</p>
                  <p className="text-xs text-slate-500">
                    {tx.date} · {tx.categoryId ? catMap.get(tx.categoryId) : tx.type}
                  </p>
                </div>
                <div className="flex items-center gap-3 self-end sm:self-center">
                  <span className="text-sm font-semibold text-slate-800">
                    {Money.fromCents(tx.amountCents).formatBRL()}
                  </span>
                  <button
                    type="button"
                    onClick={() => onConfirmPredicted(tx.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium transition"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Confirmar
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};
