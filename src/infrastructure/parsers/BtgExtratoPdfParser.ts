import { StatementParser, ParsedStatementResult } from '@/application/ports/StatementParser';
import { DraftTransaction } from '@/domain/entities/Transaction';
import { Money } from '@/domain/value-objects/Money';

function parseBrDateToISO(ddmmyyyy: string): string {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(ddmmyyyy.trim());
  if (!m) throw new Error(`Data inválida no extrato BTG: "${ddmmyyyy}"`);
  return `${m[3]}-${m[2]}-${m[1]}`;
}

const BTG_BANK_CATEGORIES = [
  'Crédito e Financiamento',
  'Lazer e Entretenimento',
  'Impostos e Tributos',
  'Outra Categoria',
  'Transferência',
  'Investimentos',
  'Supermercado',
  'Alimentação',
  'Transporte',
  'Benefícios',
  'Reembolso',
  'Doações',
  'Tarifas',
  'Salário',
  'Contas',
  'Seguro',
  'Saúde',
  'Casa'
] as const;

const TX_START_REGEX = /^\d{2}\/\d{2}\/\d{4}\s+\d{2}:\d{2}\b/;
const TX_END_AMOUNT_REGEX = /[+-]?\d{1,3}(?:\.\d{3})*,\d{2}$/;
const TX_FULL_REGEX =
  /^(\d{2}\/\d{2}\/\d{4})\s+(\d{2}:\d{2})\s+(.+?)\s+([+-]?\d{1,3}(?:\.\d{3})*,\d{2})$/;

function isHeaderOrFooterLine(line: string): boolean {
  return (
    line.startsWith('Ouvidoria:') ||
    line.startsWith('©BTG Pactual') ||
    line.startsWith('BTG Pactual CNPJ') ||
    line.startsWith('Extrato de conta corrente') ||
    line.startsWith('Cliente:') ||
    line.startsWith('CPF:') ||
    line.startsWith('Agência:') ||
    line.startsWith('Conta:') ||
    line.startsWith('Período do') ||
    line.startsWith('Lançamentos') ||
    line.startsWith('Data e hora')
  );
}

function mergeMultilineRecords(rawLines: string[]): string[] {
  const records: string[] = [];
  let buffer: string[] = [];

  const flush = () => {
    if (buffer.length > 0) {
      records.push(buffer.join(' '));
      buffer = [];
    }
  };

  for (const line of rawLines) {
    if (isHeaderOrFooterLine(line)) continue;

    if (TX_START_REGEX.test(line)) {
      flush();
      buffer.push(line);
      if (line.includes('Saldo Diário') || TX_END_AMOUNT_REGEX.test(line)) {
        flush();
      }
      continue;
    }

    if (buffer.length > 0) {
      buffer.push(line);
      if (TX_END_AMOUNT_REGEX.test(line)) {
        flush();
      }
    }
  }
  flush();
  return records;
}

function extractColumns(middle: string): {
  bankCategory: string | null;
  description: string;
} {
  const trimmed = middle.trim();
  const matchedCategory = BTG_BANK_CATEGORIES.find((cat) =>
    trimmed.toLowerCase().startsWith(cat.toLowerCase())
  );

  let bankCategory: string | null = null;
  let rest = trimmed;

  if (matchedCategory) {
    bankCategory = matchedCategory;
    rest = trimmed.slice(matchedCategory.length).trim();
  } else {
    const parts = trimmed.split(/\s{2,}/).filter(Boolean);
    if (parts.length >= 2) {
      bankCategory = parts[0]!;
      rest = parts.slice(1).join('   ');
    }
  }

  const restCols = rest.split(/\s{2,}/).filter(Boolean);
  let description: string;
  if (restCols.length >= 2) {
    const txType = restCols[0]!.replace(/\s+/g, ' ').trim();
    const detail = restCols.slice(1).join(' ').replace(/\s+/g, ' ').trim();
    description = detail.toLowerCase().includes(txType.toLowerCase())
      ? detail
      : `${txType} - ${detail}`;
  } else {
    description = rest.replace(/\s+/g, ' ').trim();
  }

  return { bankCategory, description };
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

    const records = mergeMultilineRecords(lines);
    const items: DraftTransaction[] = [];
    const warnings: string[] = [];

    let seq = 0;
    for (const record of records) {
      if (record.includes('Saldo Diário')) continue;

      const match = TX_FULL_REGEX.exec(record);
      if (!match) continue;

      seq += 1;
      const isoDate = parseBrDateToISO(match[1]!);
      const timeStr = match[2]!;
      const { bankCategory, description } = extractColumns(match[3]!);
      const rawVal = match[4]!;
      const isNegative = rawVal.startsWith('-');
      const amountCents = Money.parseBRL(rawVal.replace(/^[+-]/, '')).cents;

      const descLower = description.toLowerCase();
      const isCardBillPayment =
        descLower.includes('pagamento de fatura do cartão') ||
        descLower.includes('fatura do cartão btg');

      const isInvestment =
        descLower.includes('fundo de investimento') ||
        descLower.includes('equilíbrio entre contas') ||
        (bankCategory?.toLowerCase() === 'investimentos' && isNegative);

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
        description,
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
        externalKey: `btg-ext-${isoDate}-${timeStr}-${seq}-${amountCents}`,
        suggestedCategoryName: bankCategory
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
