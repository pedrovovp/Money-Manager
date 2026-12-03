import { DraftTransaction, Transaction } from '../entities/Transaction';

function daysBetween(isoA: string, isoB: string): number {
  const a = Date.parse(`${isoA}T00:00:00Z`);
  const b = Date.parse(`${isoB}T00:00:00Z`);
  return Math.abs(Math.round((a - b) / 86_400_000));
}

function normalizeText(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export class PredictedMatcher {
  static suggestMatch(
    draft: DraftTransaction,
    predictedList: Transaction[]
  ): Transaction | null {
    if (draft.kind === 'transfer') return null;

    const draftWords = normalizeText(draft.description)
      .split(/\W+/)
      .filter((w) => w.length >= 4);

    let bestScore = 0;
    let bestTx: Transaction | null = null;

    for (const pred of predictedList) {
      if (pred.status !== 'previsto') continue;
      if (pred.type !== draft.type) continue;

      const diffDays = daysBetween(draft.date, pred.date);
      if (diffDays > 5) continue;

      const amountDiffRatio =
        Math.abs(draft.amountCents - pred.amountCents) / Math.max(pred.amountCents, 1);
      if (amountDiffRatio > 0.25) continue;

      let score = 0;
      if (draft.amountCents === pred.amountCents) score += 50;
      else score += Math.round((1 - amountDiffRatio) * 30);

      score += (5 - diffDays) * 5;

      const predNorm = normalizeText(pred.description);
      const hasKeywordOverlap = draftWords.some((w) => predNorm.includes(w));
      if (hasKeywordOverlap) score += 25;

      if (score > bestScore && score >= 55) {
        bestScore = score;
        bestTx = pred;
      }
    }

    return bestTx;
  }
}
