import { Category, Transaction } from '../entities/Transaction';

export interface MonthlySummaryKPIs {
  realizedExpensesCents: number;
  realizedIncomeCents: number;
  realizedInvestmentsCents: number;
  projectedExpensesCents: number;
  projectedIncomeCents: number;
  projectedInvestmentsCents: number;
  realizedBalanceCents: number;
  projectedBalanceCents: number;
}

export interface CategoryBreakdownItem {
  categoryId: string | null;
  categoryName: string;
  color: string;
  amountCents: number;
  percentage: number;
}

export class TotalsCalculator {
  static calculateMonth(transactions: Transaction[], yearMonth: string): MonthlySummaryKPIs {
    let realizedExpenses = 0;
    let realizedIncome = 0;
    let realizedInvestments = 0;
    let pendingExpenses = 0;
    let pendingIncome = 0;
    let pendingInvestments = 0;

    for (const tx of transactions) {
      if (!tx.date.startsWith(yearMonth)) continue;
      if (tx.kind === 'transfer') continue;
      if (tx.status === 'ignorado') continue;

      const signed = tx.isRefund ? -tx.amountCents : tx.amountCents;

      if (tx.type === 'Entrada') {
        if (tx.status === 'realizado') realizedIncome += signed;
        else if (tx.status === 'previsto') pendingIncome += signed;
      } else if (tx.type === 'Despesa Fixa' || tx.type === 'Despesa Variável') {
        if (tx.status === 'realizado') realizedExpenses += signed;
        else if (tx.status === 'previsto') pendingExpenses += signed;
      } else if (tx.type === 'Investimento / Aporte') {
        if (tx.status === 'realizado') realizedInvestments += signed;
        else if (tx.status === 'previsto') pendingInvestments += signed;
      }
    }

    const projectedExpenses = realizedExpenses + pendingExpenses;
    const projectedIncome = realizedIncome + pendingIncome;
    const projectedInvestments = realizedInvestments + pendingInvestments;

    return {
      realizedExpensesCents: realizedExpenses,
      realizedIncomeCents: realizedIncome,
      realizedInvestmentsCents: realizedInvestments,
      projectedExpensesCents: projectedExpenses,
      projectedIncomeCents: projectedIncome,
      projectedInvestmentsCents: projectedInvestments,
      realizedBalanceCents: realizedIncome - realizedExpenses,
      projectedBalanceCents: projectedIncome - projectedExpenses
    };
  }

  static expenseBreakdownByCategory(
    transactions: Transaction[],
    categories: Category[],
    yearMonth: string,
    includePredicted = false
  ): CategoryBreakdownItem[] {
    const catMap = new Map(categories.map((c) => [c.id, c]));
    const totals = new Map<string, number>();

    for (const tx of transactions) {
      if (!tx.date.startsWith(yearMonth)) continue;
      if (tx.kind === 'transfer' || tx.status === 'ignorado') continue;
      if (!includePredicted && tx.status !== 'realizado') continue;
      if (tx.type !== 'Despesa Fixa' && tx.type !== 'Despesa Variável') continue;

      const key = tx.categoryId ?? 'uncategorized';
      const delta = tx.isRefund ? -tx.amountCents : tx.amountCents;
      totals.set(key, (totals.get(key) ?? 0) + delta);
    }

    const items: CategoryBreakdownItem[] = [];
    let grandTotal = 0;

    for (const [key, cents] of totals.entries()) {
      if (cents <= 0) continue;
      grandTotal += cents;
      const cat = key === 'uncategorized' ? undefined : catMap.get(key);
      items.push({
        categoryId: key === 'uncategorized' ? null : key,
        categoryName: cat?.name ?? 'Sem categoria',
        color: cat?.color ?? '#94a3b8',
        amountCents: cents,
        percentage: 0
      });
    }

    items.sort((a, b) => b.amountCents - a.amountCents);
    for (const item of items) {
      item.percentage = grandTotal > 0 ? (item.amountCents / grandTotal) * 100 : 0;
    }

    return items;
  }
}
