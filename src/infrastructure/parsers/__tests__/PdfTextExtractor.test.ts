import { describe, it, expect, vi } from 'vitest';
import { extractPdfText, PdfPasswordError } from '../PdfTextExtractor';

vi.mock('pdfjs-dist', () => {
  const PasswordResponses = {
    NEED_PASSWORD: 1,
    INCORRECT_PASSWORD: 2
  };

  return {
    PasswordResponses,
    getDocument: ({ data, password }: { data: Uint8Array; password?: string }) => {
      if (data.byteLength === 0) {
        return { promise: Promise.reject(new Error('Detached or empty buffer')) };
      }
      if (!password) {
        return {
          promise: Promise.reject({ name: 'PasswordException', code: PasswordResponses.NEED_PASSWORD })
        };
      }
      if (password !== 'segredo123') {
        return {
          promise: Promise.reject({
            name: 'PasswordException',
            code: PasswordResponses.INCORRECT_PASSWORD
          })
        };
      }
      return {
        promise: Promise.resolve({
          numPages: 1,
          getPage: async () => ({
            getTextContent: async () => ({
              items: [
                { str: 'Extrato de conta corrente', transform: [1, 0, 0, 1, 0, 700] },
                { str: '15/10/2026 00:04', transform: [1, 0, 0, 1, 0, 680] }
              ]
            })
          })
        })
      };
    }
  };
});

describe('PdfTextExtractor', () => {
  it('lança PdfPasswordError quando PDF exige senha, rejeita senha errada e mantém buffer íntegro para nova tentativa', async () => {
    const rawBuffer = new Uint8Array([0x25, 0x50, 0x44, 0x46]).buffer;

    await expect(extractPdfText(rawBuffer)).rejects.toThrow(PdfPasswordError);
    expect(rawBuffer.byteLength).toBe(4);

    await expect(extractPdfText(rawBuffer, 'errada')).rejects.toMatchObject({
      name: 'PdfPasswordError',
      reasonCode: 2
    });
    expect(rawBuffer.byteLength).toBe(4);

    const text = await extractPdfText(rawBuffer, 'segredo123');
    expect(text).toContain('Extrato de conta corrente');
    expect(text).toContain('15/10/2026 00:04');
  });
});
