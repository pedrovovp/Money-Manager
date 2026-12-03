export type TransactionType =
  | 'Entrada'
  | 'Despesa Fixa'
  | 'Despesa Variável'
  | 'Investimento / Aporte';

export type TransactionStatus = 'realizado' | 'previsto' | 'ignorado';
export type TransactionKind = 'transaction' | 'transfer';
export type TransactionSource = 'manual' | 'import' | 'recurrence';

export interface Transaction {
  id: string;
  date: string; // YYYY-MM-DD
  type: TransactionType;
  categoryId: string | null;
  description: string;
  paymentMethodId: string | null;
  amountCents: number; // sempre positivo
  status: TransactionStatus;
  kind: TransactionKind;
  isRefund: boolean;
  source: TransactionSource;
  cardFinal?: string | null;
  statementRef?: string | null;
  installmentCurrent?: number | null;
  installmentTotal?: number | null;
  originalPurchaseDate?: string | null;
  authorizationCode?: string | null;
  externalKey?: string | null;
  importBatchId?: string | null;
  recurringRuleId?: string | null;
  recurrenceMonth?: string | null;
  isModified: boolean;
}

export interface Category {
  id: string;
  name: string;
  defaultType: TransactionType;
  color: string;
  active: boolean;
}

export interface PaymentMethod {
  id: string;
  name: string;
  active: boolean;
}

export interface Card {
  id: string;
  label: string;
  bank: string;
  last4: string;
  closingDay: number;
  dueDay: number;
  active: boolean;
}

export interface CategoryRule {
  id: string;
  keyword: string;
  categoryId: string;
  overrideType?: TransactionType | null;
  priority: number;
}

export interface RecurringRule {
  id: string;
  description: string;
  type: TransactionType;
  categoryId: string | null;
  paymentMethodId: string | null;
  amountCents: number;
  isEstimate: boolean;
  frequency: 'mensal' | 'anual';
  dayOfMonth: number;
  monthOfYear?: number | null;
  startDate: string;
  endDate?: string | null;
  active: boolean;
}

export interface DraftTransaction {
  tempId: string;
  date: string; // competência (1º dia do fechamento p/ parcelas; data da compra p/ à vista)
  type: TransactionType;
  categoryId: string | null;
  description: string;
  paymentMethodId: string | null;
  amountCents: number;
  status: TransactionStatus;
  kind: TransactionKind;
  isRefund: boolean;
  cardFinal: string | null;
  statementRef: string | null;
  installmentCurrent: number | null;
  installmentTotal: number | null;
  originalPurchaseDate: string | null;
  authorizationCode: string | null;
  externalKey: string;
  suggestedCategoryName?: string | null;
  matchedPredictedId?: string | null;
}
