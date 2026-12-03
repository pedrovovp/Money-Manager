import { DraftTransaction } from '@/domain/entities/Transaction';

export interface ParsedStatementResult {
  bank: string;
  documentType: string;
  statementRef: string | null;
  declaredTotalCents: number;
  parsedTotalCents: number;
  items: DraftTransaction[];
  warnings: string[];
}

export interface StatementParser {
  readonly id: string;
  readonly bankName: string;
  readonly documentLabel: string;
  supports(fileName: string, rawContent: unknown): boolean;
  checkUnreadableReason?(fileName: string, rawContent: unknown): Error | null;
  parse(fileName: string, rawContent: unknown, defaultCardPaymentMethodId: string | null): ParsedStatementResult;
}
