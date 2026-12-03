import { StatementParser, ParsedStatementResult } from '@/application/ports/StatementParser';
import { DraftTransaction } from '@/domain/entities/Transaction';
import { Money } from '@/domain/value-objects/Money';
import { YearMonth } from '@/domain/value-objects/YearMonth';

function parseShortBrDate(ddmmyy: string, fallbackYear: number): string {
  const m = /^(\d{2})\/(\d{2})\/(\d{2,4})$/.exec(ddmmyy.trim());
  if (!m) throw new Error(`Data inválida na fatura Sofisa: "${ddmmyy}"`);
  const day = m[1]!;
  const month = m[2]!;
  const year = m[3]!.length === 2 ? `20${m[3]!}` : m[3] || String(fallbackYear);
  return `${year}-${month}-${day}`;
}

function extractParc(desc: string): { current: number | null; total: number | null } {
  const m = /Parc\.(\d{1,2})\/(\d{1,2})/i.exec(desc);
  if (!m) return { current: null, total: null };
  return { current: Number(m[1]), total: Number(m[2]) };
}

export class SofisaFaturaPdfParser implements StatementParser {
  readonly id = 'sofisa-fatura-pdf';
  readonly bankName = 'Sofisa Direto';
  readonly documentLabel = 'Fatura Cartão Visa (PDF)';

  supports(fileName: string, rawContent: unknown): boolean {
    const text = typeof rawContent === 'string' ? rawContent : '';
    return (
      (/\.pdf$/i.test(fileName) || text.length > 0) &&
      (text.includes('SOFISA direto') || text.includes('SOFISA DIRETO VISA'))
    );
  }

  parse(
    _fileName: string,
    rawContent: unknown,
    defaultCardPaymentMethodId: string | null
  ): ParsedStatementResult {
    if (typeof rawContent !== 'string') {
      throw new Error('Conteúdo textual do PDF da fatura Sofisa não fornecido.');
    }

    // Extrair vencimento (ex.: Vencimento: 01/11/2026 ou 01/12/2026) como referência da fatura
    const dueMatch = /Vencimento[:\s]+(\d{2}\/\d{2}\/\d{4})/i.exec(rawContent);
    let statementYm: YearMonth | null = null;
    if (dueMatch) {
      const [, , mm, yyyy] = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(dueMatch[1]!)!;
      statementYm = YearMonth.fromString(`${yyyy}-${mm}`);
    }

    const totalMatch = /VALOR TOTAL DA FATURA[\s\S]{0,80}?(\d{1,3}(?:[.,]\d{3})*[.,]\d{2})/i.exec(
      rawContent
    );
    const declaredTotalCents = totalMatch ? Money.parseBRL(totalMatch[1]!).cents : 0;

    const statementRef = statementYm ? statementYm.toString() : null;
    const statementFirstDay = statementYm ? statementYm.firstDayISO() : null;
    const fallbackYear = statementYm ? statementYm.year : new Date().getFullYear();

    const items: DraftTransaction[] = [];
    const warnings: string[] = [];

    const lines = rawContent
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    // Captura linhas com data DD/MM/YY e valor final em BRL (ex.: 20/04/26 ... 50,30 ou 03/11/26 Pagamento de Fatura ... -1.406,35)
    const entryRegex =
      /^(\d{2}\/\d{2}\/\d{2,4})\s+(.+?)\s+(-?\d{1,3}(?:[.,]\d{3})*[.,]\d{2})$/;

    let idx = 0;
    for (const line of lines) {
      const m = entryRegex.exec(line);
      if (!m) continue;

      idx += 1;
      const origDate = parseShortBrDate(m[1]!, fallbackYear);
      const desc = m[2]!.replace(/\s+/g, ' ').trim();
      const rawAmount = m[3]!;
      const isNegative = rawAmount.trim().startsWith('-');
      const amountCents = Money.parseBRL(rawAmount.replace(/^-/, '')).cents;

      const isBillPayment =
        desc.toLowerCase().includes('pagamento de fatura') ||
        desc.toLowerCase().includes('baixa pagamento fatura');

      if (isBillPayment || isNegative) {
        items.push({
          tempId: crypto.randomUUID(),
          date: origDate,
          type: 'Despesa Variável',
          categoryId: null,
          description: desc,
          paymentMethodId: defaultCardPaymentMethodId,
          amountCents,
          status: 'realizado',
          kind: isBillPayment ? 'transfer' : 'transaction',
          isRefund: !isBillPayment && isNegative,
          cardFinal: null,
          statementRef,
          installmentCurrent: null,
          installmentTotal: null,
          originalPurchaseDate: origDate,
          authorizationCode: null,
          externalKey: `sofisa-${statementRef ?? 'sem-ref'}-${origDate}-${idx}-${amountCents}`
        });
        continue;
      }

      const parc = extractParc(desc);
      const isInstallment = parc.total !== null;
      const competenceDate =
        isInstallment && statementFirstDay ? statementFirstDay : origDate;

      items.push({
        tempId: crypto.randomUUID(),
        date: competenceDate,
        type: 'Despesa Variável',
        categoryId: null,
        description: desc,
        paymentMethodId: defaultCardPaymentMethodId,
        amountCents,
        status: 'realizado',
        kind: 'transaction',
        isRefund: false,
        cardFinal: null,
        statementRef,
        installmentCurrent: parc.current,
        installmentTotal: parc.total,
        originalPurchaseDate: origDate,
        authorizationCode: null,
        externalKey: `sofisa-${statementRef ?? 'sem-ref'}-${origDate}-${idx}-${amountCents}`
      });
    }

    const parsedTotalCents = items
      .filter((i) => i.kind === 'transaction')
      .reduce((acc, i) => acc + (i.isRefund ? -i.amountCents : i.amountCents), 0);

    if (declaredTotalCents > 0 && parsedTotalCents !== declaredTotalCents) {
      warnings.push(
        `Total lido (${Money.fromCents(parsedTotalCents).formatBRL()}) difere do declarado (${Money.fromCents(declaredTotalCents).formatBRL()}).`
      );
    }

    return {
      bank: this.bankName,
      documentType: this.documentLabel,
      statementRef,
      declaredTotalCents,
      parsedTotalCents,
      items,
      warnings
    };
  }
}
