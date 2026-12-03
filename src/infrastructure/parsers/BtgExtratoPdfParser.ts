import { StatementParser, ParsedStatementResult } from '@/application/ports/StatementParser';
import { DraftTransaction } from '@/domain/entities/Transaction';
import { Money } from '@/domain/value-objects/Money';

function parseBrDateToISO(ddmmyyyy: string): string {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(ddmmyyyy.trim());
  if (!m) throw new Error(`Data inválida no extrato BTG: "${ddmmyyyy}"`);
  return `${m[3]}-${m[2]}-${m[1]}`;
}

export class BtgExtratoPdfParser implements StatementParser {
  readonly id = 'btg-extrato-pdf';
  readonly bankName = 'BTG Pactual';
  readonly documentLabel = 'Extrato Conta Corrente (PDF)';

  supports(fileName: string, rawContent: unknown): boolean {
    const text = typeof rawContent === 'string' ? rawContent : '';
    const isPdf = /\.pdf$/i.test(fileName) || text.length > 0;
    return (
      isPdf &&
      text.includes('Extrato de conta corrente') &&
      (text.includes('Saldo Diário') || text.includes('btg pactual') || text.includes('BTG Pactual'))
    );
  }

  parse(
    _fileName: string,
    rawContent: unknown,
    defaultPaymentMethodId: string | null
  ): ParsedStatementResult {
    if (typeof rawContent !== 'string') {
      throw new Error('Conteúdo textual do PDF do extrato BTG não fornecido.');
    }

    const lines = rawContent
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const items: DraftTransaction[] = [];
    const warnings: string[] = [];

    // Padrão de linha de lançamento: DD/MM/YYYY HH:MM <Descrição> <Valor com sinal>
    const txLineRegex =
      /^(\d{2}\/\d{2}\/\d{4})\s+(\d{2}:\d{2})\s+(.+?)\s+([+-]?\d{1,3}(?:\.\d{3})*,\d{2})$/;

    let seq = 0;
    for (const line of lines) {
      if (line.includes('Saldo Diário')) continue;
      if (
        line.startsWith('Ouvidoria:') ||
        line.startsWith('BTG Pactual CNPJ') ||
        line.startsWith('Extrato de conta corrente') ||
        line.startsWith('Cliente:') ||
        line.startsWith('CPF:') ||
        line.startsWith('Agência:') ||
        line.startsWith('Conta:') ||
        line.startsWith('Período do') ||
        line.startsWith('Lançamentos') ||
        line.startsWith('Data e hora')
      ) {
        continue;
      }

      const match = txLineRegex.exec(line);
      if (!match) continue;

      seq += 1;
      const isoDate = parseBrDateToISO(match[1]!);
      const timeStr = match[2]!;
      const desc = match[3]!.replace(/\s+/g, ' ').trim();
      const rawVal = match[4]!;
      const isNegative = rawVal.startsWith('-');
      const amountCents = Money.parseBRL(rawVal.replace(/^[+-]/, '')).cents;

      const descLower = desc.toLowerCase();
      const isCardBillPayment =
        descLower.includes('pagamento de fatura do cartão') ||
        descLower.includes('fatura do cartão btg');

      const isInvestment =
        descLower.includes('fundo de investimento') ||
        descLower.includes('equilíbrio entre contas');

      const isIncome = !isNegative && !isCardBillPayment;

      items.push({
        tempId: crypto.randomUUID(),
        date: isoDate,
        type: isCardBillPayment
          ? 'Despesa Variável'
          : isInvestment
            ? 'Investimento / Aporte'
            : isIncome
              ? 'Entrada'
              : 'Despesa Variável',
        categoryId: null,
        description: desc,
        paymentMethodId: defaultPaymentMethodId,
        amountCents,
        status: 'realizado',
        kind: isCardBillPayment ? 'transfer' : 'transaction',
        isRefund: false,
        cardFinal: null,
        statementRef: null,
        installmentCurrent: null,
        installmentTotal: null,
        originalPurchaseDate: isoDate,
        authorizationCode: null,
        externalKey: `btg-ext-${isoDate}-${timeStr}-${seq}-${amountCents}`
      });
    }

    const parsedTotalCents = items
      .filter((i) => i.kind === 'transaction')
      .reduce((acc, i) => acc + (i.type === 'Entrada' ? i.amountCents : -i.amountCents), 0);

    return {
      bank: this.bankName,
      documentType: this.documentLabel,
      statementRef: null,
      declaredTotalCents: parsedTotalCents,
      parsedTotalCents,
      items,
      warnings
    };
  }
}
