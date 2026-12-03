import { Money } from '../value-objects/Money';
import { formatDateBR, getLocalTodayISO } from '../value-objects/LocalDate';
import { describe, it, expect } from 'vitest';
import * as XLSX from 'xlsx';
import CFB from 'cfb';
import { TotalsCalculator } from '../services/TotalsCalculator';
import { RecurrenceEngine } from '../services/RecurrenceEngine';
import { YearMonth } from '../value-objects/YearMonth';
import { RecurringRule, Transaction, Category } from '../entities/Transaction';
import { BtgFaturaXlsxParser } from '@/infrastructure/parsers/BtgFaturaXlsxParser';
import { BtgExtratoPdfParser } from '@/infrastructure/parsers/BtgExtratoPdfParser';
import { ImportStatementUseCase } from '@/application/use-cases/ImportStatementUseCase';
import {
  decryptXlsx,
  isEncryptedXlsx,
  XlsxPasswordError
} from '@/infrastructure/parsers/XlsxDecryptor';

describe('TotalsCalculator', () => {
  it('exclui transferências e investimentos dos gastos do mês e abate estornos', () => {
    const txs: Transaction[] = [
      {
        id: '1',
        date: '2026-12-05',
        type: 'Entrada',
        categoryId: null,
        description: 'Salário',
        paymentMethodId: null,
        amountCents: 1000000,
        status: 'realizado',
        kind: 'transaction',
        isRefund: false,
        source: 'manual',
        isModified: false
      },
      {
        id: '2',
        date: '2026-12-10',
        type: 'Despesa Fixa',
        categoryId: null,
        description: 'Aluguel',
        paymentMethodId: null,
        amountCents: 180000,
        status: 'realizado',
        kind: 'transaction',
        isRefund: false,
        source: 'recurrence',
        isModified: false
      },
      {
        id: '3',
        date: '2026-12-12',
        type: 'Despesa Variável',
        categoryId: null,
        description: 'Estorno Loja Exemplo',
        paymentMethodId: null,
        amountCents: 5000,
        status: 'realizado',
        kind: 'transaction',
        isRefund: true,
        source: 'import',
        isModified: false
      },
      {
        id: '4',
        date: '2026-12-15',
        type: 'Investimento / Aporte',
        categoryId: null,
        description: 'Tesouro Selic',
        paymentMethodId: null,
        amountCents: 250000,
        status: 'realizado',
        kind: 'transaction',
        isRefund: false,
        source: 'manual',
        isModified: false
      },
      {
        id: '5',
        date: '2026-12-03',
        type: 'Despesa Variável',
        categoryId: null,
        description: 'Pagamento de fatura',
        paymentMethodId: null,
        amountCents: 350000,
        status: 'realizado',
        kind: 'transfer',
        isRefund: false,
        source: 'import',
        isModified: false
      }
    ];

    const summary = TotalsCalculator.calculateMonth(txs, '2026-12');
    expect(summary.realizedIncomeCents).toBe(1000000);
    expect(summary.realizedExpensesCents).toBe(180000 - 5000);
    expect(summary.realizedInvestmentsCents).toBe(250000);
  });
});

describe('RecurrenceEngine', () => {
  it('ajusta dia 31 para 28/29 em fevereiro e é idempotente ao rodar duas vezes', () => {
    const rule: RecurringRule = {
      id: 'rule-31',
      description: 'Fechamento mensal',
      type: 'Despesa Fixa',
      categoryId: null,
      paymentMethodId: null,
      amountCents: 50000,
      isEstimate: false,
      frequency: 'mensal',
      dayOfMonth: 31,
      startDate: '2026-01-01',
      active: true
    };

    const base = YearMonth.fromString('2026-01');
    const firstRun = RecurrenceEngine.generateOccurrences([rule], [], base, 2);

    expect(firstRun.map((o) => o.date)).toEqual(['2026-01-31', '2026-02-28', '2026-03-31']);

    // Segunda execução com as ocorrências já persistidas não deve gerar duplicatas
    const persisted: Transaction[] = firstRun.map((o, idx) => ({
      ...o,
      id: `tx-${idx}`
    }));
    const secondRun = RecurrenceEngine.generateOccurrences([rule], persisted, base, 2);
    expect(secondRun).toHaveLength(0);
  });
});

describe('BtgFaturaXlsxParser', () => {
  it('parseia fatura BTG aplicando 1º dia do mês de fechamento para parcelas e data original para à vista', () => {
    const aoa = [
      [null, 'Fatura Cartão de Crédito', null, null, null, null, 'Dezembro/2026'],
      [null, 'Total da Fatura', 449.9],
      [null, 'Pagamentos feitos pelo cliente', null, null, -1200.0],
      [null, 'Data', 'Descrição', null, 'Valor'],
      [null, '2026-11-03', 'Pagamento de fatura', null, -1200.0],
      [null, 'Total de créditos recebidos', null, null, -50.0],
      [null, 'Data', 'Descrição', null, 'Valor', 'Código de autorização', 'Final Cartão'],
      [null, '2026-11-26', 'Cancelamento - Loja Exemplo', null, -50.0, 'AUTH01', '9999'],
      [null, 'Total de compras e despesas', null, null, 499.9],
      [null, 'Data', 'Descrição', null, 'Valor', 'Tipo de compra', 'Código de autorização', 'Final Cartão'],
      [null, '2026-04-06', 'Loja Móveis (8/10)', null, 479.9, 'Parcela sem juros', 'AUTH02', '1111'],
      [null, '2026-10-28', 'Livraria Central', null, 20.0, 'Compra à vista', 'AUTH03', '1111']
    ];

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    XLSX.utils.book_append_sheet(wb, ws, 'Planilha1');
    const arrayBuf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;

    const parser = new BtgFaturaXlsxParser();
    expect(parser.supports('fatura.xlsx', arrayBuf)).toBe(true);

    const parsed = parser.parse('fatura.xlsx', arrayBuf, 'pm-card');
    expect(parsed.statementRef).toBe('2026-12');

    const payment = parsed.items.find((i) => i.description === 'Pagamento de fatura');
    expect(payment?.kind).toBe('transfer');

    const refund = parsed.items.find((i) => i.description === 'Cancelamento - Loja Exemplo');
    expect(refund?.isRefund).toBe(true);
    expect(refund?.amountCents).toBe(5000);

    const installment = parsed.items.find((i) => i.description.includes('(8/10)'));
    expect(installment?.date).toBe('2026-12-01');
    expect(installment?.originalPurchaseDate).toBe('2026-04-06');
    expect(installment?.installmentCurrent).toBe(8);
    expect(installment?.installmentTotal).toBe(10);

    const spot = parsed.items.find((i) => i.description === 'Livraria Central');
    expect(spot?.date).toBe('2026-10-28');
  });

  it('suporta seção de compras após linha 35 e competência em célula Date', () => {
    const paddingRows = Array.from({ length: 36 }, (_, idx) => [
      null,
      `2026-11-${String((idx % 28) + 1).padStart(2, '0')}`,
      `Item ${idx + 1}`,
      null,
      10.0
    ]);
    const aoa: unknown[][] = [
      [null, 'Fatura Cartão de Crédito', new Date(2026, 10, 1)],
      [null, 'Total da Fatura', 360.0],
      [null, 'Pagamentos feitos pelo cliente', null, null, -500.0],
      [null, 'Data', 'Descrição', null, 'Valor'],
      ...paddingRows,
      [null, 'Total de compras e despesas', null, null, 360.0],
      [null, 'Data', 'Descrição', null, 'Valor', 'Tipo de compra'],
      [null, '2026-11-10', 'Mercado', null, 360.0, 'Compra à vista']
    ];

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    XLSX.utils.book_append_sheet(wb, ws, 'Fatura');
    const arrayBuf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;

    const parser = new BtgFaturaXlsxParser();
    expect(parser.supports('fatura-longa.xlsx', arrayBuf)).toBe(true);
    const parsed = parser.parse('fatura-longa.xlsx', arrayBuf, 'pm-card');
    expect(parsed.statementRef).toBe('2026-11');
    expect(parsed.items.some((i) => i.description === 'Mercado')).toBe(true);
  });
});

function concatU8(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((acc, p) => acc + p.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

function toBase64(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

async function sha1(data: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await globalThis.crypto.subtle.digest('SHA-1', new Uint8Array(data)));
}

async function encryptAesCbcNoPad(keyBytes: Uint8Array, ivBytes: Uint8Array, plain: Uint8Array): Promise<Uint8Array> {
  const key = await globalThis.crypto.subtle.importKey('raw', new Uint8Array(keyBytes), { name: 'AES-CBC' }, false, ['encrypt']);
  const enc = new Uint8Array(await globalThis.crypto.subtle.encrypt({ name: 'AES-CBC', iv: new Uint8Array(ivBytes) }, key, new Uint8Array(plain)));
  return enc.subarray(0, plain.length);
}

async function encryptXlsxAgileForTest(plainXlsx: Uint8Array, password: string): Promise<ArrayBuffer> {
  const spinCount = 200;
  const keySalt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const pkgSalt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const secretKey = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const vhiPlain = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const vhiHash = await sha1(vhiPlain);
  const vhvPlain = concatU8(vhiHash, new Uint8Array(12));

  const pwBytes = new Uint8Array(password.length * 2);
  for (let i = 0; i < password.length; i++) {
    const code = password.charCodeAt(i);
    pwBytes[i * 2] = code & 0xff;
    pwBytes[i * 2 + 1] = (code >> 8) & 0xff;
  }

  let h = await sha1(concatU8(keySalt, pwBytes));
  const iter = new Uint8Array(4);
  const iterView = new DataView(iter.buffer);
  for (let i = 0; i < spinCount; i++) {
    iterView.setUint32(0, i, true);
    h = await sha1(concatU8(iter, h));
  }

  const derive = async (bk: number[]) => (await sha1(concatU8(h, new Uint8Array(bk)))).subarray(0, 16);
  const encVHI = await encryptAesCbcNoPad(await derive([0xfe, 0xa7, 0xd2, 0x76, 0x3b, 0x4b, 0x9e, 0x79]), keySalt, vhiPlain);
  const encVHV = await encryptAesCbcNoPad(await derive([0xd7, 0xaa, 0x0f, 0x6d, 0x30, 0x61, 0x34, 0x4e]), keySalt, vhvPlain);
  const encKey = await encryptAesCbcNoPad(await derive([0x14, 0x6e, 0x0b, 0xe7, 0xab, 0xac, 0xd0, 0xd6]), keySalt, secretKey);

  const xml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<encryption xmlns="http://schemas.microsoft.com/office/2006/encryption" xmlns:p="http://schemas.microsoft.com/office/2006/keyEncryptor/password">` +
    `<keyData saltSize="16" blockSize="16" keyBits="128" hashSize="20" cipherAlgorithm="AES" cipherChaining="ChainingModeCBC" hashAlgorithm="SHA1" saltValue="${toBase64(pkgSalt)}"/>` +
    `<keyEncryptors><keyEncryptor uri="http://schemas.microsoft.com/office/2006/keyEncryptor/password">` +
    `<p:encryptedKey spinCount="${spinCount}" saltSize="16" blockSize="16" keyBits="128" hashSize="20" cipherAlgorithm="AES" cipherChaining="ChainingModeCBC" hashAlgorithm="SHA1" saltValue="${toBase64(keySalt)}" encryptedVerifierHashInput="${toBase64(encVHI)}" encryptedVerifierHashValue="${toBase64(encVHV)}" encryptedKeyValue="${toBase64(encKey)}"/>` +
    `</keyEncryptor></keyEncryptors></encryption>`;

  const versionHdr = new Uint8Array([0x04, 0x00, 0x04, 0x00, 0x40, 0x00, 0x00, 0x00]);
  const encInfoBuf = concatU8(versionHdr, new TextEncoder().encode(xml));

  const sizeHdr = new Uint8Array(8);
  new DataView(sizeHdr.buffer).setUint32(0, plainXlsx.length, true);
  const segChunks: Uint8Array[] = [sizeHdr];
  let segIdx = 0;
  for (let off = 0; off < plainXlsx.length; off += 4096) {
    let chunk = plainXlsx.subarray(off, Math.min(off + 4096, plainXlsx.length));
    const rem = chunk.length % 16;
    if (rem !== 0) {
      chunk = concatU8(chunk, new Uint8Array(16 - rem));
    }
    const segIdxBuf = new Uint8Array(4);
    new DataView(segIdxBuf.buffer).setUint32(0, segIdx, true);
    const segIv = (await sha1(concatU8(pkgSalt, segIdxBuf))).subarray(0, 16);
    segChunks.push(await encryptAesCbcNoPad(secretKey, segIv, chunk));
    segIdx += 1;
  }

  const cfb = CFB.utils.cfb_new();
  CFB.utils.cfb_add(cfb, '/EncryptionInfo', encInfoBuf);
  CFB.utils.cfb_add(cfb, '/EncryptedPackage', concatU8(...segChunks));
  const out = CFB.write(cfb, { type: 'array' }) as Uint8Array;
  return new Uint8Array(out).buffer;
}

describe('XlsxDecryptor', () => {
  it('detecta planilha protegida por senha e descriptografa fatura BTG corretamente', async () => {
    const aoa = [
      [null, 'Fatura Cartão de Crédito', 'Novembro/2026'],
      [null, 'Total da Fatura', 150.0],
      [null, 'Total de compras e despesas', null, null, 150.0],
      [null, 'Data', 'Descrição', null, 'Valor', 'Tipo de compra'],
      [null, '2026-10-20', 'Padaria Central', null, 150.0, 'Compra à vista']
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Fatura');
    const plainAb = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    const encryptedAb = await encryptXlsxAgileForTest(new Uint8Array(plainAb), '123456');

    expect(isEncryptedXlsx(encryptedAb)).toBe(true);
    expect(isEncryptedXlsx(plainAb)).toBe(false);

    const useCase = new ImportStatementUseCase([new BtgFaturaXlsxParser()]);
    expect(() => useCase.detectAndParse('2026-11-01_Fatura_BTG.xlsx', encryptedAb, [], [], 'pm-card')).toThrow(
      XlsxPasswordError
    );

    await expect(decryptXlsx(encryptedAb, '000000')).rejects.toThrow(XlsxPasswordError);

    const decryptedAb = await decryptXlsx(encryptedAb, '123456');
    const parsed = useCase.detectAndParse('2026-11-01_Fatura_BTG.xlsx', decryptedAb, [], [], 'pm-card');
    expect(parsed.statementRef).toBe('2026-11');
    expect(parsed.items).toHaveLength(1);
    expect(parsed.items[0]?.description).toBe('Padaria Central');
    expect(parsed.items[0]?.amountCents).toBe(15000);
  });
});

describe('BtgExtratoPdfParser & CategoryMatcher', () => {
  const seededCategories: Category[] = [
    { id: 'cat-sal', name: 'Salário', defaultType: 'Entrada', color: '#10b981', active: true },
    { id: 'cat-extra', name: 'Renda Extra / Bônus', defaultType: 'Entrada', color: '#059669', active: true },
    { id: 'cat-energia', name: 'Energia / Água / Gás', defaultType: 'Despesa Fixa', color: '#0ea5e9', active: true },
    { id: 'cat-net', name: 'Internet / Celular', defaultType: 'Despesa Fixa', color: '#6366f1', active: true },
    { id: 'cat-seguro', name: 'Seguro / Impostos', defaultType: 'Despesa Fixa', color: '#64748b', active: true },
    { id: 'cat-edu', name: 'Educação', defaultType: 'Despesa Fixa', color: '#0284c7', active: true },
    { id: 'cat-super', name: 'Supermercado', defaultType: 'Despesa Variável', color: '#f59e0b', active: true },
    { id: 'cat-alim', name: 'Alimentação / Delivery', defaultType: 'Despesa Variável', color: '#f97316', active: true },
    { id: 'cat-transp', name: 'Transporte / Combustível', defaultType: 'Despesa Variável', color: '#eab308', active: true },
    { id: 'cat-saude', name: 'Saúde / Farmácia', defaultType: 'Despesa Variável', color: '#ef4444', active: true },
    { id: 'cat-lazer', name: 'Lazer / Viagens', defaultType: 'Despesa Variável', color: '#14b8a6', active: true },
    { id: 'cat-outros', name: 'Outros', defaultType: 'Despesa Variável', color: '#94a3b8', active: true },
    { id: 'cat-aporte', name: 'Aporte / Reserva', defaultType: 'Investimento / Aporte', color: '#0f766e', active: true }
  ];

  it('captura linhas multi-linha e preenche categorias automaticamente do extrato BTG', () => {
    const samplePdfText = [
      'Extrato de conta corrente   30/11/2026',
      'Data e hora   Categoria   Transação   Descrição   Valor',
      '01/10/2026 08:11   Impostos e',
      'Tributos',
      'IOF limite da conta   BTG Pactual   -12,50',
      '05/10/2026 07:51   Investimentos   Pagamento de boleto   Fundo de Investimento Exemplo   -100,00',
      '13/10/2026 08:00   Contas   Pagamento de boleto   Fibra Internet Exemplo   -99,90',
      '15/10/2026 00:04   Salário   Pagamento de salário   Empresa Exemplo S.A.   3.500,00',
      '17/10/2026 08:17   Supermercado   Pix enviado   Supermercado Modelo   -250,00',
      '20/10/2026 06:01   Crédito e',
      'Financiamento',
      'Débito Automático   Pagamento para Saneago   -180,00',
      '02/11/2026 10:35   Crédito e',
      'Financiamento',
      'Pix enviado   Universidade Exemplo   -320,00',
      '02/11/2026 15:01   Lazer e',
      'Entretenimento',
      'Pix enviado   Ingresso.com   -80,00',
      '03/11/2026 08:59   Contas   Pagamento de fatura do cartão   Fatura do cartão BTG Pactual   -1.500,00',
      '03/11/2026 19:41   Alimentação   Pix enviado   iFood   -95,00',
      '03/11/2026 22:37   Investimentos   Transferência recebida via',
      'equilíbrio entre contas',
      'Titular Conta Exemplo   10,00',
      '03/11/2026 23:59   Saldo Diário   1.000,00'
    ].join('\n');

    const useCase = new ImportStatementUseCase([new BtgExtratoPdfParser()]);
    const result = useCase.detectAndParse(
      'Extrato.pdf',
      samplePdfText,
      [],
      [],
      null,
      seededCategories
    );

    expect(result.items).toHaveLength(11);

    const byDesc = (needle: string) =>
      result.items.find((i) => i.description.toLowerCase().includes(needle.toLowerCase()));

    expect(byDesc('IOF limite da conta')?.categoryId).toBe('cat-seguro');
    expect(byDesc('Fundo de Investimento Exemplo')?.categoryId).toBe('cat-aporte');
    expect(byDesc('Fundo de Investimento Exemplo')?.type).toBe('Investimento / Aporte');
    expect(byDesc('Fibra Internet Exemplo')?.categoryId).toBe('cat-net');
    expect(byDesc('Fibra Internet Exemplo')?.type).toBe('Despesa Fixa');
    expect(byDesc('Pagamento de salário')?.categoryId).toBe('cat-sal');
    expect(byDesc('Pagamento de salário')?.type).toBe('Entrada');
    expect(byDesc('Supermercado Modelo')?.categoryId).toBe('cat-super');
    expect(byDesc('Saneago')?.categoryId).toBe('cat-energia');
    expect(byDesc('Saneago')?.type).toBe('Despesa Fixa');
    expect(byDesc('Universidade Exemplo')?.categoryId).toBe('cat-edu');
    expect(byDesc('Ingresso.com')?.categoryId).toBe('cat-lazer');
    expect(byDesc('iFood')?.categoryId).toBe('cat-alim');
    expect(byDesc('equilíbrio entre contas')?.categoryId).toBe('cat-aporte');
    expect(byDesc('Fatura do cartão BTG Pactual')?.kind).toBe('transfer');
    expect(byDesc('Fatura do cartão BTG Pactual')?.categoryId).toBeNull();
  });
});

async function encryptAesEcbNoPad(keyBytes: Uint8Array, plain: Uint8Array): Promise<Uint8Array> {
  const key = await globalThis.crypto.subtle.importKey('raw', new Uint8Array(keyBytes), { name: 'AES-CBC' }, false, ['encrypt']);
  const zeroIv = new Uint8Array(16);
  const out = new Uint8Array(plain.length);
  for (let off = 0; off < plain.length; off += 16) {
    const enc = new Uint8Array(
      await globalThis.crypto.subtle.encrypt({ name: 'AES-CBC', iv: zeroIv }, key, new Uint8Array(plain.subarray(off, off + 16)))
    );
    out.set(enc.subarray(0, 16), off);
  }
  return out;
}

async function encryptXlsxStandard42ForTest(plainXlsx: Uint8Array, password: string): Promise<ArrayBuffer> {
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const verifier = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const verifierHash = await sha1(verifier);
  const paddedVerifierHash = concatU8(verifierHash, new Uint8Array(12)); // 32 bytes

  const pwBytes = new Uint8Array(password.length * 2);
  for (let i = 0; i < password.length; i++) {
    const code = password.charCodeAt(i);
    pwBytes[i * 2] = code & 0xff;
    pwBytes[i * 2 + 1] = (code >> 8) & 0xff;
  }

  let h = await sha1(concatU8(salt, pwBytes));
  const iter = new Uint8Array(4);
  const iterView = new DataView(iter.buffer);
  for (let i = 0; i < 50000; i++) {
    iterView.setUint32(0, i, true);
    h = await sha1(concatU8(iter, h));
  }

  const block0 = await sha1(concatU8(h, new Uint8Array(4)));
  const b1 = new Uint8Array(64).fill(0x36);
  const b2 = new Uint8Array(64).fill(0x5c);
  for (let i = 0; i < block0.length; i++) {
    b1[i] = (b1[i] ?? 0) ^ (block0[i] ?? 0);
    b2[i] = (b2[i] ?? 0) ^ (block0[i] ?? 0);
  }
  const derivedKey = concatU8(await sha1(b1), await sha1(b2)).subarray(0, 16);

  const encVerifier = await encryptAesEcbNoPad(derivedKey, verifier);
  const encVerifierHash = await encryptAesEcbNoPad(derivedKey, paddedVerifierHash);

  // Header: 32 bytes fixed EncryptionHeader + 2 bytes UTF-16LE null terminator = 34 bytes
  const header = new Uint8Array(34);
  const hView = new DataView(header.buffer);
  hView.setUint32(0, 0x24, true); // fCryptoAPI | fAES
  hView.setUint32(8, 0x660e, true); // CALG_AES_128
  hView.setUint32(12, 0x8004, true); // CALG_SHA1
  hView.setUint32(16, 128, true); // keySize = 128 bits
  hView.setUint32(20, 0x18, true); // PROV_RSA_AES

  const verMeta = new Uint8Array(4);
  new DataView(verMeta.buffer).setUint32(0, 16, true);
  const verHashLen = new Uint8Array(4);
  new DataView(verHashLen.buffer).setUint32(0, 20, true);

  const prefix = new Uint8Array(12);
  const pView = new DataView(prefix.buffer);
  pView.setUint16(0, 4, true); // versionMajor = 4
  pView.setUint16(2, 2, true); // versionMinor = 2 (Standard Encryption)
  pView.setUint32(4, 0x24, true); // flags
  pView.setUint32(8, header.length, true); // headerSize

  const encInfoBuf = concatU8(prefix, header, verMeta, salt, encVerifier, verHashLen, encVerifierHash);

  const sizeHdr = new Uint8Array(8);
  new DataView(sizeHdr.buffer).setUint32(0, plainXlsx.length, true);
  const rem = plainXlsx.length % 16;
  const paddedPlain = rem === 0 ? plainXlsx : concatU8(plainXlsx, new Uint8Array(16 - rem));
  const encPkgBuf = concatU8(sizeHdr, await encryptAesEcbNoPad(derivedKey, paddedPlain));

  const cfb = CFB.utils.cfb_new();
  CFB.utils.cfb_add(cfb, '/EncryptionInfo', encInfoBuf);
  CFB.utils.cfb_add(cfb, '/EncryptedPackage', encPkgBuf);
  const out = CFB.write(cfb, { type: 'array' }) as Uint8Array;
  return new Uint8Array(out).buffer;
}

describe('XlsxDecryptor Standard Encryption (4.2 - BTG)', () => {
  it('descriptografa planilha protegida com criptografia Standard 4.2 (BTG Pactual)', async () => {
    const aoa = [
      [null, 'Fatura Cartão de Crédito', 'Dezembro/2026'],
      [null, 'Total da Fatura', 220.0],
      [null, 'Total de compras e despesas', null, null, 220.0],
      [null, 'Data', 'Descrição', null, 'Valor', 'Tipo de compra'],
      [null, '2026-11-12', 'Restaurante BTG', null, 220.0, 'Compra à vista']
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Fatura');
    const plainAb = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    const encryptedAb = await encryptXlsxStandard42ForTest(new Uint8Array(plainAb), '123456');

    expect(isEncryptedXlsx(encryptedAb)).toBe(true);
    await expect(decryptXlsx(encryptedAb, '999999')).rejects.toThrow(XlsxPasswordError);

    const decryptedAb = await decryptXlsx(encryptedAb, '123456');
    const useCase = new ImportStatementUseCase([new BtgFaturaXlsxParser()]);
    const parsed = useCase.detectAndParse('Fatura_BTG.xlsx', decryptedAb, [], [], 'pm-card');
    expect(parsed.statementRef).toBe('2026-12');
    expect(parsed.items).toHaveLength(1);
    expect(parsed.items[0]?.description).toBe('Restaurante BTG');
    expect(parsed.items[0]?.amountCents).toBe(22000);
  });
});

describe('Money & LocalDate', () => {
  it('interpreta valores monetários em formato brasileiro e ponto decimal sem multiplicar por 100', () => {
    expect(Money.parseBRL('R$ 1.250,50').cents).toBe(125050);
    expect(Money.parseBRL('150.50').cents).toBe(15050);
    expect(Money.parseBRL('1.500').cents).toBe(150000);
    expect(Money.parseBRL('-89,90').cents).toBe(-8990);
    expect(Money.tryParseBRL('abc')).toBeNull();
    expect(Money.fromCents(125050).formatInputBRL()).toBe('1.250,50');
  });

  it('formata datas ISO locais e padrão brasileiro DD/MM/YYYY corretamente', () => {
    const sampleDate = new Date(2026, 11, 3, 23, 30, 0); // 03/12/2026 23:30 local
    expect(getLocalTodayISO(sampleDate)).toBe('2026-12-03');
    expect(formatDateBR('2026-12-03')).toBe('03/12/2026');
  });
});
