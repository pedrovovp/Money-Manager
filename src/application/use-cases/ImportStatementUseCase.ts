import {
  Category,
  CategoryRule,
  DraftTransaction,
  Transaction
} from '@/domain/entities/Transaction';
import { CategoryMatcher } from '@/domain/services/CategoryMatcher';
import { PredictedMatcher } from '@/domain/services/PredictedMatcher';
import { ParsedStatementResult, StatementParser } from '../ports/StatementParser';

export class ImportStatementUseCase {
  constructor(private readonly parsers: StatementParser[]) {}

  detectAndParse(
    fileName: string,
    rawContent: unknown,
    categoryRules: CategoryRule[],
    existingPredicted: Transaction[],
    defaultCardPaymentMethodId: string | null,
    categories: Category[] = []
  ): ParsedStatementResult {
    const parser = this.parsers.find((p) => p.supports(fileName, rawContent));
    if (!parser) {
      for (const candidate of this.parsers) {
        const reason = candidate.checkUnreadableReason?.(fileName, rawContent);
        if (reason) throw reason;
      }
      throw new Error(
        `Formato não reconhecido para "${fileName}". Bancos suportados atualmente: ${this.parsers
          .map((p) => `${p.bankName} (${p.documentLabel})`)
          .join(', ')}.`
      );
    }

    const result = parser.parse(fileName, rawContent, defaultCardPaymentMethodId);
    const sortedRules = [...categoryRules].sort((a, b) => a.priority - b.priority);

    const enrichedItems: DraftTransaction[] = result.items.map((item) => {
      const resolved = CategoryMatcher.resolve(item, categories, sortedRules);
      const categorized: DraftTransaction = {
        ...item,
        categoryId: resolved.categoryId,
        type: resolved.type
      };

      const predictedMatch = PredictedMatcher.suggestMatch(categorized, existingPredicted);
      return {
        ...categorized,
        matchedPredictedId: predictedMatch?.id ?? null
      };
    });

    return {
      ...result,
      items: enrichedItems
    };
  }
}
