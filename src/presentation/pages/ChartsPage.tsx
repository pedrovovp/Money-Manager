import React, { useMemo, useState } from 'react';
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { Category, Transaction } from '@/domain/entities/Transaction';
import { TotalsCalculator } from '@/domain/services/TotalsCalculator';
import { Money } from '@/domain/value-objects/Money';
import { YearMonth } from '@/domain/value-objects/YearMonth';

interface ChartsPageProps {
  transactions: Transaction[];
  categories: Category[];
}

export const ChartsPage: React.FC<ChartsPageProps> = ({ transactions, categories }) => {
  const [selectedYm, setSelectedYm] = useState<string>(() => YearMonth.current().toString());
  const [includePredicted, setIncludePredicted] = useState(false);

  const breakdown = useMemo(
    () =>
      TotalsCalculator.expenseBreakdownByCategory(
        transactions,
        categories,
        selectedYm,
        includePredicted
      ),
    [transactions, categories, selectedYm, includePredicted]
  );

  const totalCents = useMemo(
    () => breakdown.reduce((acc, item) => acc + item.amountCents, 0),
    [breakdown]
  );

  const chartData = breakdown.map((item) => ({
    name: item.categoryName,
    value: Money.fromCents(item.amountCents).toDecimal(),
    cents: item.amountCents,
    percentage: item.percentage,
    color: item.color
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Gráficos</h2>
          <p className="text-sm text-slate-500">
            Distribuição de gastos por categoria no mês de referência
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 self-start">
          <div className="inline-flex rounded-xl bg-slate-200 p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setIncludePredicted(false)}
              className={`px-3 py-1.5 rounded-lg transition ${
                !includePredicted ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Realizado
            </button>
            <button
              type="button"
              onClick={() => setIncludePredicted(true)}
              className={`px-3 py-1.5 rounded-lg transition ${
                includePredicted ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Realizado + Previsto
            </button>
          </div>

          <input
            type="month"
            value={selectedYm}
            onChange={(e) => setSelectedYm(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white p-6 rounded-2xl border border-slate-200 shadow-xs h-96">
          {chartData.length === 0 ? (
            <div className="h-full flex items-center justify-center text-sm text-slate-400">
              Sem gastos registrados neste mês para o filtro selecionado.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={chartData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  outerRadius={120}
                  label={({ name, percentage }) => `${name} (${percentage.toFixed(1)}%)`}
                >
                  {chartData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(value: number) =>
                    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(
                      value
                    )
                  }
                />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <h3 className="text-sm font-semibold text-slate-800">Detalhamento por Categoria</h3>
            <span className="text-xs font-bold text-slate-900">
              {Money.fromCents(totalCents).formatBRL()}
            </span>
          </div>
          {breakdown.length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">Nenhum gasto no período.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {breakdown.map((item, idx) => (
                <li key={idx} className="py-2.5 flex items-center justify-between text-sm">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{ backgroundColor: item.color }}
                    />
                    <span className="text-slate-700">{item.categoryName}</span>
                  </div>
                  <div className="text-right">
                    <p className="font-semibold text-slate-900">
                      {Money.fromCents(item.amountCents).formatBRL()}
                    </p>
                    <p className="text-xs text-slate-400">{item.percentage.toFixed(1)}%</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};
