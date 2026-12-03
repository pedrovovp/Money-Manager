import * as pdfjsLib from 'pdfjs-dist';

export class PdfPasswordError extends Error {
  constructor(
    message: string,
    public readonly reasonCode: number
  ) {
    super(message);
    this.name = 'PdfPasswordError';
  }
}

function isPasswordException(err: unknown): err is { name?: string; code?: number } {
  if (!err || typeof err !== 'object') return false;
  const candidate = err as { name?: string; code?: number };
  return (
    candidate.name === 'PasswordException' ||
    candidate.code === pdfjsLib.PasswordResponses.NEED_PASSWORD ||
    candidate.code === pdfjsLib.PasswordResponses.INCORRECT_PASSWORD
  );
}

/**
 * Extracts line-grouped text from a PDF buffer (100% client-side).
 * Copies the input buffer before passing to pdf.js so a worker transfer never detaches the caller's buffer.
 * Throws PdfPasswordError when the PDF requires a password or the provided password is wrong.
 */
export async function extractPdfText(
  buffer: ArrayBuffer,
  password?: string
): Promise<string> {
  const dataCopy = new Uint8Array(buffer.slice(0));
  const loadingTask = pdfjsLib.getDocument({
    data: dataCopy,
    ...(password !== undefined ? { password } : {})
  });

  let pdf: pdfjsLib.PDFDocumentProxy;
  try {
    pdf = await loadingTask.promise;
  } catch (err) {
    if (isPasswordException(err)) {
      const code = err.code ?? pdfjsLib.PasswordResponses.NEED_PASSWORD;
      const msg =
        code === pdfjsLib.PasswordResponses.INCORRECT_PASSWORD
          ? 'Senha incorreta para abrir o PDF. Verifique e tente novamente.'
          : 'Este PDF está protegido por senha. Informe a senha para desbloqueá-lo.';
      throw new PdfPasswordError(msg, code);
    }
    throw err;
  }

  const pageTexts: string[] = [];

  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    const items = content.items as Array<{ str?: string; transform?: number[] }>;
    let lastY: number | null = null;
    let line = '';
    const lines: string[] = [];

    for (const item of items) {
      const text = item.str ?? '';
      const y = item.transform?.[5] ?? null;
      if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
        if (line.trim()) lines.push(line.trim());
        line = text;
      } else {
        line += (line && text ? ' ' : '') + text;
      }
      if (y !== null) lastY = y;
    }
    if (line.trim()) lines.push(line.trim());
    pageTexts.push(lines.join('\n'));
  }

  return pageTexts.join('\n');
}
