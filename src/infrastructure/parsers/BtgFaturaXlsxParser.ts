import * as XLSX from 'xlsx';
import { StatementParser, ParsedStatementResult } from '@/application/ports/StatementParser';
import { DraftTransaction } from '@/domain/entities/Transaction';
import { Money } from '@/domain/value-objects/Money';
import { YearMonth } from '@/domain/value-objects/YearMonth';
import { isEncryptedXlsx, XlsxPasswordError } from './XlsxDecryptor';

function normalizeCell(val: unknown): string {
  if (val === null || val === undefined) return '';
  return String(val).trim();
}

function formatLocalDateISO(date: Date): string {
  // Round to nearest second to neutralize SheetJS floating-point 1ms underflow.
  const rounded = new Date(Math.round(date.getTime() / 1000) * 1000);
  const year = rounded.getFullYear();
  const month = String(rounded.getMonth() + 1).padStart(2, '0');
  const day = String(rounded.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function parseExcelDate(val: unknown): string {
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return formatLocalDateISO(val);
  }
  if (typeof val === 'number' && Number.isFinite(val) && val > 59) {
    const utcMs = Date.UTC(1899, 11, 30) + Math.floor(val) * 86400000;
    return new Date(utcMs).toISOString().slice(0, 10);
  }
  const str = normalizeCell(val);
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    return str.slice(0, 10);
  }
  const brMatch = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(str);
  if (brMatch) {
    return `${brMatch[3]}-${brMatch[2]}-${brMatch[1]}`;
  }
  throw new Error(`Data inválida na fatura BTG: "${str}"`);
}

function isBtgStatementSheet(rows: unknown[][]): boolean {
  const flatText = rows.flat().map(normalizeCell).join(' | ');
  return (
    flatText.includes('Fatura Cartão de Crédito') &&
    (flatText.includes('Total de compras e despesas') ||
      flatText.includes('Total da Fatura') ||
      flatText.includes('Pagamentos feitos pelo cliente'))
  );
}

function extractInstallmentInfo(description: string): {
  current: number | null;
  total: number | null;
} {
  const match = /\((\d{1,2})\/(\d{1,2})\)\s*$/.exec(description.trim());
  if (!match) return { current: null, total: null };
  return {
    current: Number(match[1]),
    total: Number(match[2])
  };
}

export class BtgFaturaXlsxParser implements StatementParser {
  readonly id = 'btg-fatura-xlsx';
  readonly bankName = 'BTG Pactual';
  readonly documentLabel = 'Fatura Cartão (XLSX)';

  supports(fileName: string, rawContent: unknown): boolean {
    if (!/\.xlsx?$/i.test(fileName)) return false;
    if (!(rawContent instanceof ArrayBuffer)) return false;
    try {
      const wb = XLSX.read(rawContent, { type: 'array' });
      return wb.SheetNames.some((sheetName) => {
        const sheet = wb.Sheets[sheetName];
        if (!sheet) return false;
        const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1 });
        return isBtgStatementSheet(rows);
      });
    } catch {
      return false;
    }
  }

  checkUnreadableReason(fileName: string, rawContent: unknown): Error | null {
    if (!/\.xlsx?$/i.test(fileName)) return null;
    if (!(rawContent instanceof ArrayBuffer)) return null;
    if (isEncryptedXlsx(rawContent)) {
      return new XlsxPasswordError(
        `A planilha "${fileName}" está protegida por senha. Informe a senha para desbloqueá-la antes da importação.`
      );
    }
    return null;
  }

  parse(
    fileName: string,
    rawContent: unknown,
    defaultCardPaymentMethodId: string | null
  ): ParsedStatementResult {
    if (!(rawContent instanceof ArrayBuffer)) {
      throw new Error('Conteúdo binário inválido para planilha XLSX.');
    }

    const wb = XLSX.read(rawContent, { type: 'array', cellDates: true });
    let sheetRows: unknown[][] | null = null;
    for (const sheetName of wb.SheetNames) {
      const candidateSheet = wb.Sheets[sheetName];
      if (!candidateSheet) continue;
      const rows = XLSX.utils.sheet_to_json<unknown[]>(candidateSheet, { header: 1 });
      if (isBtgStatementSheet(rows)) {
        sheetRows = rows;
        break;
      }
      if (!sheetRows) {
        sheetRows = rows;
      }
    }

    if (!sheetRows) {
      throw new Error(`Planilha vazia em "${fileName}".`);
    }

    const rows = sheetRows;

    // 1. Extrair competência ("Dezembro/2026") e "Total da Fatura" pelos rótulos
    let statementYm: YearMonth | null = null;
    let declaredTotalCents = 0;

    for (const row of rows) {
      for (let c = 0; c < row.length; c++) {
        const cell = normalizeCell(row[c]);
        if (cell === 'Fatura Cartão de Crédito') {
          for (let k = c + 1; k < row.length; k++) {
            const rawVal = row[k];
            if (rawVal instanceof Date && !Number.isNaN(rawVal.getTime())) {
              statementYm = YearMonth.fromISODate(formatLocalDateISO(rawVal));
              break;
            }
            const candidate = normalizeCell(rawVal);
            if (candidate.includes('/')) {
              statementYm = YearMonth.fromPortugueseHeader(candidate);
              break;
            }
          }
        }
        if (cell === 'Total da Fatura') {
          for (let k = c + 1; k < row.length; k++) {
            const rawVal = row[k];
            if (rawVal !== null && rawVal !== undefined && normalizeCell(rawVal) !== '') {
              declaredTotalCents = Money.parseBRL(rawVal as string | number).cents;
              break;
            }
          }
        }
      }
    }

    if (!statementYm) {
      throw new Error('Não foi possível identificar o mês da fatura (ex.: Dezembro/2026).');
    }

    const statementRef = statementYm.toString();
    const statementFirstDay = statementYm.firstDayISO();
    const items: DraftTransaction[] = [];
    const warnings: string[] = [];

    type SectionMode = 'none' | 'payments' | 'credits' | 'purchases';
    let mode: SectionMode = 'none';
    let colIndex: Record<string, number> = {};

    for (let r = 0; r < rows.length; r++) {
      const row = rows[r]!;
      const nonEmpty = row.map(normalizeCell).filter(Boolean);
      if (nonEmpty.length === 0) continue;

      const joined = nonEmpty.join(' ');
      if (joined.startsWith('Pagamentos feitos pelo cliente')) {
        mode = 'payments';
        colIndex = {};
        continue;
      }
      if (joined.startsWith('Total de créditos recebidos')) {
        mode = 'credits';
        colIndex = {};
        continue;
      }
      if (joined.startsWith('Total de compras e despesas')) {
        mode = 'purchases';
        colIndex = {};
        continue;
      }

      // Cabeçalho da seção atual
      if (nonEmpty.includes('Data') && nonEmpty.includes('Descrição') && nonEmpty.includes('Valor')) {
        colIndex = {};
        row.forEach((cellVal, idx) => {
          const label = normalizeCell(cellVal);
          if (label) colIndex[label] = idx;
        });
        continue;
      }

      if (mode === 'none' || colIndex['Data'] === undefined || colIndex['Valor'] === undefined) {
        continue;
      }

      const rawDate = row[colIndex['Data']];
      const rawDesc = normalizeCell(row[colIndex['Descrição']!]);
      const rawAmount = row[colIndex['Valor']];

      if (!rawDate || !rawDesc || rawAmount === null || rawAmount === undefined || normalizeCell(rawAmount) === '') {
        continue;
      }

      const originalDate = parseExcelDate(rawDate);
      const money = Money.parseBRL(rawAmount as string | number);
      const authCode =
        colIndex['Código de autorização'] !== undefined
          ? normalizeCell(row[colIndex['Código de autorização']]) || null
          : null;
      const cardFinal =
        colIndex['Final Cartão'] !== undefined
          ? normalizeCell(row[colIndex['Final Cartão']]) || null
          : null;
      const purchaseType =
        colIndex['Tipo de compra'] !== undefined
          ? normalizeCell(row[colIndex['Tipo de compra']])
          : '';

      if (mode === 'payments') {
        // Pagamento de fatura -> Transferência (fora de todos os totais)
        const externalKey = `btg-pay-${statementRef}-${originalDate}-${money.abs().cents}`;
        items.push({
          tempId: crypto.randomUUID(),
          date: originalDate,
          type: 'Despesa Variável',
          categoryId: null,
          description: rawDesc,
          paymentMethodId: defaultCardPaymentMethodId,
          amountCents: money.abs().cents,
          status: 'realizado',
          kind: 'transfer',
          isRefund: false,
          cardFinal,
          statementRef,
          installmentCurrent: null,
          installmentTotal: null,
          originalPurchaseDate: originalDate,
          authorizationCode: authCode,
          externalKey
        });
      } else if (mode === 'credits') {
        // Estorno / crédito recebido -> abate gasto
        const externalKey = `btg-cred-${statementRef}-${authCode ?? originalDate}-${money.abs().cents}`;
        items.push({
          tempId: crypto.randomUUID(),
          date: originalDate,
          type: 'Despesa Variável',
          categoryId: null,
          description: rawDesc,
          paymentMethodId: defaultCardPaymentMethodId,
          amountCents: money.abs().cents,
          status: 'realizado',
          kind: 'transaction',
          isRefund: true,
          cardFinal,
          statementRef,
          installmentCurrent: null,
          installmentTotal: null,
          originalPurchaseDate: originalDate,
          authorizationCode: authCode,
          externalKey
        });
      } else if (mode === 'purchases') {
        const inst = extractInstallmentInfo(rawDesc);
        const isInstallment =
          purchaseType.toLowerCase().includes('parcela') || inst.total !== null;

        // Regra fechada:
        // Parcelas: data = 1º dia do mês de fechamento da fatura, original_purchase_date guarda compra original
        // Compras à vista: mantêm a data da compra
        const competenceDate = isInstallment ? statementFirstDay : originalDate;
        const externalKey = `btg-buy-${statementRef}-${authCode ?? `${originalDate}-${rawDesc}`}-${inst.current ?? 1}-${money.abs().cents}`;

        items.push({
          tempId: crypto.randomUUID(),
          date: competenceDate,
          type: 'Despesa Variável',
          categoryId: null,
          description: rawDesc,
          paymentMethodId: defaultCardPaymentMethodId,
          amountCents: money.abs().cents,
          status: 'realizado',
          kind: 'transaction',
          isRefund: false,
          cardFinal,
          statementRef,
          installmentCurrent: inst.current,
          installmentTotal: inst.total,
          originalPurchaseDate: originalDate,
          authorizationCode: authCode,
          externalKey
        });
      }
    }

    // Total líquido lido da fatura (compras - estornos, excluindo transferência de pagamento anterior)
    const parsedTotalCents = items
      .filter((i) => i.kind === 'transaction')
      .reduce((acc, i) => acc + (i.isRefund ? -i.amountCents : i.amountCents), 0);

    if (declaredTotalCents > 0 && parsedTotalCents !== declaredTotalCents) {
      warnings.push(
        `Diferença de centavos: total lido (${Money.fromCents(parsedTotalCents).formatBRL()}) ≠ total declarado na fatura (${Money.fromCents(declaredTotalCents).formatBRL()}).`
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
