import { CategoryRule, DraftTransaction, Transaction } from '@/domain/entities/Transaction';
import { PredictedMatcher } from '@/domain/services/PredictedMatcher';
import { ParsedStatementResult, StatementParser } from '../ports/StatementParser';

export class ImportStatementUseCase {
  constructor(private readonly parsers: StatementParser[]) {}

  detectAndParse(
    fileName: string,
    rawContent: unknown,
    categoryRules: CategoryRule[],
    existingPredicted: Transaction[],
    defaultCardPaymentMethodId: string | null
  ): ParsedStatementResult {
    const parser = this.parsers.find((p) => p.supports(fileName, rawContent));
    if (!parser) {
      throw new Error(
        `Formato não reconhecido para "${fileName}". Bancos suportados atualmente: ${this.parsers
          .map((p) => `${p.bankName} (${p.documentLabel})`)
          .join(', ')}.`
      );
    }

    const result = parser.parse(fileName, rawContent, defaultCardPaymentMethodId);
    const sortedRules = [...categoryRules].sort((a, b) => a.priority - b.priority);

    const enrichedItems: DraftTransaction[] = result.items.map((item) => {
      const descLower = item.description.toLowerCase();
      const matchedRule = sortedRules.find((r) => descLower.includes(r.keyword.toLowerCase()));
      const categorized: DraftTransaction = {
        ...item,
        categoryId: matchedRule ? matchedRule.categoryId : item.categoryId,
        type: matchedRule?.overrideType ?? item.type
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
