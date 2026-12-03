import * as XLSX from 'xlsx';
import { Category, PaymentMethod, Transaction } from '@/domain/entities/Transaction';
import { Money } from '@/domain/value-objects/Money';
import { getLocalTodayISO } from '@/domain/value-objects/LocalDate';

export function exportTransactionsBackup(
  transactions: Transaction[],
  categories: Category[],
  paymentMethods: PaymentMethod[],
  format: 'xlsx' | 'csv'
): void {
  const catMap = new Map(categories.map((c) => [c.id, c.name]));
  const pmMap = new Map(paymentMethods.map((p) => [p.id, p.name]));

  const rows = transactions.map((tx) => ({
    Data: tx.date,
    Mês: tx.date.slice(0, 7),
    Tipo: tx.type,
    Categoria: tx.categoryId ? catMap.get(tx.categoryId) ?? '' : '',
    Descrição: tx.description,
    'Forma de Pagamento': tx.paymentMethodId ? pmMap.get(tx.paymentMethodId) ?? '' : '',
    Valor: Money.fromCents(tx.amountCents).toDecimal(),
    Status: tx.status,
    Natureza: tx.kind === 'transfer' ? 'Transferência' : tx.isRefund ? 'Estorno' : 'Normal',
    Fatura: tx.statementRef ?? '',
    'Final Cartão': tx.cardFinal ?? '',
    Parcela:
      tx.installmentCurrent && tx.installmentTotal
        ? `${tx.installmentCurrent}/${tx.installmentTotal}`
        : '',
    'Data Original Compra': tx.originalPurchaseDate ?? ''
  }));

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Lançamentos');

  const stamp = getLocalTodayISO();
  if (format === 'csv') {
    XLSX.writeFile(wb, `backup-controle-financeiro-${stamp}.csv`, { bookType: 'csv' });
  } else {
    XLSX.writeFile(wb, `backup-controle-financeiro-${stamp}.xlsx`);
  }
}

export async function computeSha256Hex(buffer: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
