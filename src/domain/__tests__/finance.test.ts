import { describe, it, expect } from 'vitest';
import * as XLSX from 'xlsx';
import { TotalsCalculator } from '../services/TotalsCalculator';
import { RecurrenceEngine } from '../services/RecurrenceEngine';
import { YearMonth } from '../value-objects/YearMonth';
import { RecurringRule, Transaction } from '../entities/Transaction';
import { BtgFaturaXlsxParser } from '@/infrastructure/parsers/BtgFaturaXlsxParser';

describe('TotalsCalculator', () => {
  it('exclui transferências e investimentos dos gastos do mês e abate estornos', () => {
    const txs: Transaction[] = [
      {
        id: '1',
        date: '2026-12-05',
        type: 'Entrada',
        categoryId: null,
        description: 'Salário',
        paymentMethodId: null,
        amountCents: 1000000,
        status: 'realizado',
        kind: 'transaction',
        isRefund: false,
        source: 'manual',
        isModified: false
      },
      {
        id: '2',
        date: '2026-12-10',
        type: 'Despesa Fixa',
        categoryId: null,
        description: 'Aluguel',
        paymentMethodId: null,
        amountCents: 180000,
        status: 'realizado',
        kind: 'transaction',
        isRefund: false,
        source: 'recurrence',
        isModified: false
      },
      {
        id: '3',
        date: '2026-12-12',
        type: 'Despesa Variável',
        categoryId: null,
        description: 'Estorno Shopee',
        paymentMethodId: null,
        amountCents: 6091,
        status: 'realizado',
        kind: 'transaction',
        isRefund: true,
        source: 'import',
        isModified: false
      },
      {
        id: '4',
        date: '2026-12-15',
        type: 'Investimento / Aporte',
        categoryId: null,
        description: 'Tesouro Selic',
        paymentMethodId: null,
        amountCents: 250000,
        status: 'realizado',
        kind: 'transaction',
        isRefund: false,
        source: 'manual',
        isModified: false
      },
      {
        id: '5',
        date: '2026-12-03',
        type: 'Despesa Variável',
        categoryId: null,
        description: 'Pagamento de fatura',
        paymentMethodId: null,
        amountCents: 1167031,
        status: 'realizado',
        kind: 'transfer',
        isRefund: false,
        source: 'import',
        isModified: false
      }
    ];

    const summary = TotalsCalculator.calculateMonth(txs, '2026-12');
    expect(summary.realizedIncomeCents).toBe(1000000);
    expect(summary.realizedExpensesCents).toBe(180000 - 6091);
    expect(summary.realizedInvestmentsCents).toBe(250000);
  });
});

describe('RecurrenceEngine', () => {
  it('ajusta dia 31 para 28/29 em fevereiro e é idempotente ao rodar duas vezes', () => {
    const rule: RecurringRule = {
      id: 'rule-31',
      description: 'Fechamento mensal',
      type: 'Despesa Fixa',
      categoryId: null,
      paymentMethodId: null,
      amountCents: 50000,
      isEstimate: false,
      frequency: 'mensal',
      dayOfMonth: 31,
      startDate: '2026-01-01',
      active: true
    };

    const base = YearMonth.fromString('2026-01');
    const firstRun = RecurrenceEngine.generateOccurrences([rule], [], base, 2);

    expect(firstRun.map((o) => o.date)).toEqual(['2026-01-31', '2026-02-28', '2026-03-31']);

    // Segunda execução com as ocorrências já persistidas não deve gerar duplicatas
    const persisted: Transaction[] = firstRun.map((o, idx) => ({
      ...o,
      id: `tx-${idx}`
    }));
    const secondRun = RecurrenceEngine.generateOccurrences([rule], persisted, base, 2);
    expect(secondRun).toHaveLength(0);
  });
});

describe('BtgFaturaXlsxParser', () => {
  it('parseia fatura BTG aplicando 1º dia do mês de fechamento para parcelas e data original para à vista', () => {
    const aoa = [
      [null, 'Fatura Cartão de Crédito', null, null, null, null, 'Dezembro/2026'],
      [null, 'Total da Fatura', 11539.81],
      [null, 'Pagamentos feitos pelo cliente', null, null, -11670.31],
      [null, 'Data', 'Descrição', null, 'Valor'],
      [null, '2026-11-03', 'Pagamento de fatura', null, -11670.31],
      [null, 'Total de créditos recebidos', null, null, -60.91],
      [null, 'Data', 'Descrição', null, 'Valor', 'Código de autorização', 'Final Cartão'],
      [null, '2026-11-26', 'Cancelamento - Shopee', null, -60.91, 'B1GCKP', '5835'],
      [null, 'Total de compras e despesas', null, null, 11600.72],
      [null, 'Data', 'Descrição', null, 'Valor', 'Tipo de compra', 'Código de autorização', 'Final Cartão'],
      [null, '2026-04-06', 'Loja Móveis (8/10)', null, 479.9, 'Parcela sem juros', 'U9PVVB', '1111'],
      [null, '2026-10-28', 'Relojoaria', null, 20.0, 'Compra à vista', 'GG268N', '1111']
    ];

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    XLSX.utils.book_append_sheet(wb, ws, 'Planilha1');
    const arrayBuf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;

    const parser = new BtgFaturaXlsxParser();
    expect(parser.supports('fatura.xlsx', arrayBuf)).toBe(true);

    const parsed = parser.parse('fatura.xlsx', arrayBuf, 'pm-card');
    expect(parsed.statementRef).toBe('2026-12');

    const payment = parsed.items.find((i) => i.description === 'Pagamento de fatura');
    expect(payment?.kind).toBe('transfer');

    const refund = parsed.items.find((i) => i.description === 'Cancelamento - Shopee');
    expect(refund?.isRefund).toBe(true);
    expect(refund?.amountCents).toBe(6091);

    const installment = parsed.items.find((i) => i.description.includes('(8/10)'));
    expect(installment?.date).toBe('2026-12-01');
    expect(installment?.originalPurchaseDate).toBe('2026-04-06');
    expect(installment?.installmentCurrent).toBe(8);
    expect(installment?.installmentTotal).toBe(10);

    const spot = parsed.items.find((i) => i.description === 'Relojoaria');
    expect(spot?.date).toBe('2026-10-28');
  });
});
