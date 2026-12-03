import React, { useMemo, useState } from 'react';
import { Category, Transaction, TransactionType } from '@/domain/entities/Transaction';
import { Money } from '@/domain/value-objects/Money';
import { YearMonth } from '@/domain/value-objects/YearMonth';

interface SummaryMatrixPageProps {
  transactions: Transaction[];
  categories: Category[];
}

const GROUPS: TransactionType[] = [
  'Entrada',
  'Despesa Fixa',
  'Despesa Variável',
  'Investimento / Aporte'
];

export const SummaryMatrixPage: React.FC<SummaryMatrixPageProps> = ({
  transactions,
  categories
}) => {
  const currentYear = new Date().getFullYear();
  const [year, setYear] = useState<number>(currentYear);
  const [includePredicted, setIncludePredicted] = useState(true);

  const availableYears = useMemo(() => {
    const yearSet = new Set<number>([currentYear - 1, currentYear, currentYear + 1]);
    for (const tx of transactions) {
      const y = Number(tx.date.slice(0, 4));
      if (Number.isFinite(y) && y > 2000 && y < 2100) {
        yearSet.add(y);
      }
    }
    return Array.from(yearSet).sort((a, b) => a - b);
  }, [transactions, currentYear]);

  const months = useMemo(
    () =>
      Array.from({ length: 12 }, (_, idx) =>
        YearMonth.fromString(`${year}-${String(idx + 1).padStart(2, '0')}`)
      ),
    [year]
  );

  const validTxs = useMemo(
    () =>
      transactions.filter((tx) => {
        if (!tx.date.startsWith(String(year))) return false;
        if (tx.kind === 'transfer' || tx.status === 'ignorado') return false;
        if (!includePredicted && tx.status !== 'realizado') return false;
        return true;
      }),
    [transactions, year, includePredicted]
  );

  const getCellCents = (catId: string | null, groupType: TransactionType, ymStr: string): number => {
    return validTxs
      .filter(
        (tx) =>
          tx.categoryId === catId && tx.type === groupType && tx.date.startsWith(ymStr)
      )
      .reduce((acc, tx) => acc + (tx.isRefund ? -tx.amountCents : tx.amountCents), 0);
  };

  const monthlyNetBalance = months.map((ym) => {
    const ymStr = ym.toString();
    let inc = 0;
    let exp = 0;
    for (const tx of validTxs) {
      if (!tx.date.startsWith(ymStr)) continue;
      const val = tx.isRefund ? -tx.amountCents : tx.amountCents;
      if (tx.type === 'Entrada') inc += val;
      if (tx.type === 'Despesa Fixa' || tx.type === 'Despesa Variável') exp += val;
    }
    return inc - exp;
  });

  const accumulatedBalance = monthlyNetBalance.reduce<number[]>((acc, curr, idx) => {
    acc.push((acc[idx - 1] ?? 0) + curr);
    return acc;
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Resumo Anual ({year})</h2>
          <p className="text-sm text-slate-500">Matriz Categoria × Mês com saldo mensal e acumulado</p>
        </div>

        <div className="flex items-center gap-3">
          <select
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium"
          >
            {availableYears.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>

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
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="bg-slate-900 text-white">
              <th className="p-2.5 text-left sticky left-0 bg-slate-900 min-w-44">Categoria</th>
              {months.map((m) => (
                <th key={m.toString()} className="p-2.5 text-right min-w-24">
                  {m.shortLabelPT()}
                </th>
              ))}
              <th className="p-2.5 text-right min-w-28 bg-slate-800">Total</th>
              <th className="p-2.5 text-right min-w-24 bg-slate-800">Média</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {GROUPS.map((group) => {
              const groupCats = categories.filter((c) => c.defaultType === group);
              const uncategorizedValues = months.map((m) =>
                getCellCents(null, group, m.toString())
              );
              const hasUncategorized = uncategorizedValues.some((v) => v !== 0);

              return (
                <React.Fragment key={group}>
                  <tr className="bg-slate-100 font-bold text-slate-800">
                    <td colSpan={15} className="p-2 uppercase tracking-wider text-[11px]">
                      {group}
                    </td>
                  </tr>
                  {groupCats.map((cat) => {
                    const rowValues = months.map((m) => getCellCents(cat.id, group, m.toString()));
                    const rowTotal = rowValues.reduce((a, b) => a + b, 0);
                    const rowAvg = Math.round(rowTotal / 12);

                    return (
                      <tr key={cat.id} className="hover:bg-slate-50">
                        <td className="p-2.5 font-medium text-slate-800 sticky left-0 bg-white">
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: cat.color }}
                            />
                            {cat.name}
                          </span>
                        </td>
                        {rowValues.map((cents, i) => (
                          <td key={i} className="p-2.5 text-right text-slate-600">
                            {cents !== 0 ? Money.fromCents(cents).formatBRL() : '—'}
                          </td>
                        ))}
                        <td className="p-2.5 text-right font-semibold text-slate-900 bg-slate-50">
                          {Money.fromCents(rowTotal).formatBRL()}
                        </td>
                        <td className="p-2.5 text-right text-slate-600 bg-slate-50">
                          {Money.fromCents(rowAvg).formatBRL()}
                        </td>
                      </tr>
                    );
                  })}
                  {hasUncategorized && (() => {
                    const rowTotal = uncategorizedValues.reduce((a, b) => a + b, 0);
                    const rowAvg = Math.round(rowTotal / 12);
                    return (
                      <tr className="hover:bg-slate-50">
                        <td className="p-2.5 font-medium text-slate-500 italic sticky left-0 bg-white">
                          Sem categoria
                        </td>
                        {uncategorizedValues.map((cents, i) => (
                          <td key={i} className="p-2.5 text-right text-slate-500">
                            {cents !== 0 ? Money.fromCents(cents).formatBRL() : '—'}
                          </td>
                        ))}
                        <td className="p-2.5 text-right font-semibold text-slate-700 bg-slate-50">
                          {Money.fromCents(rowTotal).formatBRL()}
                        </td>
                        <td className="p-2.5 text-right text-slate-500 bg-slate-50">
                          {Money.fromCents(rowAvg).formatBRL()}
                        </td>
                      </tr>
                    );
                  })()}
                </React.Fragment>
              );
            })}

            {/* Saldo Mensal e Acumulado */}
            <tr className="bg-emerald-50 font-bold text-emerald-950 border-t-2 border-emerald-200">
              <td className="p-2.5 sticky left-0 bg-emerald-50">Saldo Mensal</td>
              {monthlyNetBalance.map((bal, idx) => (
                <td key={idx} className="p-2.5 text-right">
                  {Money.fromCents(bal).formatBRL()}
                </td>
              ))}
              <td className="p-2.5 text-right">
                {Money.fromCents(monthlyNetBalance.reduce((a, b) => a + b, 0)).formatBRL()}
              </td>
              <td className="p-2.5 text-right">
                {Money.fromCents(
                  Math.round(monthlyNetBalance.reduce((a, b) => a + b, 0) / 12)
                ).formatBRL()}
              </td>
            </tr>
            <tr className="bg-slate-900 text-white font-bold">
              <td className="p-2.5 sticky left-0 bg-slate-900">Saldo Acumulado</td>
              {accumulatedBalance.map((acc, idx) => (
                <td key={idx} className="p-2.5 text-right">
                  {Money.fromCents(acc).formatBRL()}
                </td>
              ))}
              <td colSpan={2} className="p-2.5 text-right text-slate-400">
                —
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
};
