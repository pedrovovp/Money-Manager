import { RecurringRule, Transaction } from '../entities/Transaction';
import { YearMonth } from '../value-objects/YearMonth';

export interface GeneratedOccurrence {
  date: string;
  type: RecurringRule['type'];
  categoryId: string | null;
  description: string;
  paymentMethodId: string | null;
  amountCents: number;
  status: 'previsto';
  kind: 'transaction';
  isRefund: false;
  source: 'recurrence';
  recurringRuleId: string;
  recurrenceMonth: string;
  isModified: false;
}

export class RecurrenceEngine {
  static generateOccurrences(
    rules: RecurringRule[],
    existingTransactions: Transaction[],
    baseMonth: YearMonth,
    monthsAhead = 12
  ): GeneratedOccurrence[] {
    const existingKeys = new Set(
      existingTransactions
        .filter((t) => t.recurringRuleId && t.recurrenceMonth)
        .map((t) => `${t.recurringRuleId}:${t.recurrenceMonth}`)
    );

    const output: GeneratedOccurrence[] = [];

    for (const rule of rules) {
      if (!rule.active) continue;

      for (let offset = 0; offset <= monthsAhead; offset++) {
        const targetYm = baseMonth.addMonths(offset);
        if (rule.frequency === 'anual' && rule.monthOfYear !== targetYm.month) {
          continue;
        }

        const occDate = targetYm.dateWithClampedDay(rule.dayOfMonth);
        if (occDate < rule.startDate) continue;
        if (rule.endDate && occDate > rule.endDate) continue;

        const recMonth = targetYm.toString();
        const compositeKey = `${rule.id}:${recMonth}`;
        if (existingKeys.has(compositeKey)) continue;

        existingKeys.add(compositeKey);
        output.push({
          date: occDate,
          type: rule.type,
          categoryId: rule.categoryId,
          description: rule.description,
          paymentMethodId: rule.paymentMethodId,
          amountCents: rule.amountCents,
          status: 'previsto',
          kind: 'transaction',
          isRefund: false,
          source: 'recurrence',
          recurringRuleId: rule.id,
          recurrenceMonth: recMonth,
          isModified: false
        });
      }
    }

    return output;
  }

  /**
   * Filtra transações que podem ser atualizadas ao editar uma regra de recorrência:
   * apenas ocorrências futuras, ainda previstas e nunca editadas manualmente (isModified === false).
   */
  static findSafeFutureOccurrencesToUpdate(
    ruleId: string,
    transactions: Transaction[],
    todayISO: string
  ): Transaction[] {
    return transactions.filter(
      (tx) =>
        tx.recurringRuleId === ruleId &&
        tx.status === 'previsto' &&
        !tx.isModified &&
        tx.date >= todayISO
    );
  }
}
