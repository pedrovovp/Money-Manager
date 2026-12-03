import CFB from 'cfb';

export class XlsxPasswordError extends Error {
  constructor(message = 'Planilha protegida por senha ou senha incorreta.') {
    super(message);
    this.name = 'XlsxPasswordError';
  }
}

const OLE2_MAGIC = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const SEGMENT_SIZE = 4096;

const BLOCK_KEY_VERIFIER_HASH_INPUT = new Uint8Array([0xfe, 0xa7, 0xd2, 0x76, 0x3b, 0x4b, 0x9e, 0x79]);
const BLOCK_KEY_VERIFIER_HASH_VALUE = new Uint8Array([0xd7, 0xaa, 0x0f, 0x6d, 0x30, 0x61, 0x34, 0x4e]);
const BLOCK_KEY_KEY_VALUE = new Uint8Array([0x14, 0x6e, 0x0b, 0xe7, 0xab, 0xac, 0xd0, 0xd6]);

function hasOle2Magic(bytes: Uint8Array): boolean {
  if (bytes.length < OLE2_MAGIC.length) return false;
  return OLE2_MAGIC.every((b, idx) => bytes[idx] === b);
}

function concatBytes(...chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((acc, c) => acc + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

function uint32LE(value: number): Uint8Array {
  const buf = new Uint8Array(4);
  new DataView(buf.buffer).setUint32(0, value, true);
  return buf;
}

function fitBytes(bytes: Uint8Array, length: number, fillByte = 0x36): Uint8Array {
  if (bytes.length === length) return bytes;
  const out = new Uint8Array(length);
  if (bytes.length > length) {
    out.set(bytes.subarray(0, length));
  } else {
    out.set(bytes);
    out.fill(fillByte, bytes.length);
  }
  return out;
}

function bytesEqual(a: Uint8Array, b: Uint8Array, length: number): boolean {
  if (a.length < length || b.length < length) return false;
  for (let i = 0; i < length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function utf16leBytes(str: string): Uint8Array {
  const out = new Uint8Array(str.length * 2);
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    out[i * 2] = code & 0xff;
    out[i * 2 + 1] = (code >> 8) & 0xff;
  }
  return out;
}

/**
 * Synchronous pure-JS SHA-1 so 50k-100k ECMA-376 spinCount iterations finish in ~20ms
 * in both browser and Node without async WebCrypto IPC round-trips.
 */
function sha1Sync(data: Uint8Array): Uint8Array {
  const ml = data.length * 8;
  const padLen = ((56 - ((data.length + 1) % 64)) + 64) % 64;
  const padded = new Uint8Array(data.length + 1 + padLen + 8);
  padded.set(data);
  padded[data.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, Math.floor(ml / 0x100000000), false);
  view.setUint32(padded.length - 4, ml >>> 0, false);

  let h0 = 0x67452301;
  let h1 = 0xefcdab89;
  let h2 = 0x98badcfe;
  let h3 = 0x10325476;
  let h4 = 0xc3d2e1f0;

  const w = new Int32Array(80);
  for (let offset = 0; offset < padded.length; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getInt32(offset + i * 4, false);
    }
    for (let i = 16; i < 80; i++) {
      const x = w[i - 3]! ^ w[i - 8]! ^ w[i - 14]! ^ w[i - 16]!;
      w[i] = (x << 1) | (x >>> 31);
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;

    for (let i = 0; i < 80; i++) {
      let f = 0;
      let k = 0;
      if (i < 20) {
        f = (b & c) | (~b & d);
        k = 0x5a827999;
      } else if (i < 40) {
        f = b ^ c ^ d;
        k = 0x6ed9eba1;
      } else if (i < 60) {
        f = (b & c) | (b & d) | (c & d);
        k = 0x8f1bbcdc;
      } else {
        f = b ^ c ^ d;
        k = 0xca62c1d6;
      }
      const temp = (((a << 5) | (a >>> 27)) + f + e + k + w[i]!) | 0;
      e = d;
      d = c;
      c = (b << 30) | (b >>> 2);
      b = a;
      a = temp;
    }

    h0 = (h0 + a) | 0;
    h1 = (h1 + b) | 0;
    h2 = (h2 + c) | 0;
    h3 = (h3 + d) | 0;
    h4 = (h4 + e) | 0;
  }

  const out = new Uint8Array(20);
  const outView = new DataView(out.buffer);
  outView.setInt32(0, h0, false);
  outView.setInt32(4, h1, false);
  outView.setInt32(8, h2, false);
  outView.setInt32(12, h3, false);
  outView.setInt32(16, h4, false);
  return out;
}

async function digestHash(algorithm: string, data: Uint8Array): Promise<Uint8Array> {
  const norm = algorithm.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (norm === 'SHA1') {
    return sha1Sync(data);
  }
  const webAlg =
    norm === 'SHA256'
      ? 'SHA-256'
      : norm === 'SHA384'
        ? 'SHA-384'
        : norm === 'SHA512'
          ? 'SHA-512'
          : null;
  if (!webAlg) {
    throw new Error(`Algoritmo de hash não suportado na planilha protegida: ${algorithm}`);
  }
  const copy = new Uint8Array(data);
  const digest = await globalThis.crypto.subtle.digest(webAlg, copy);
  return new Uint8Array(digest);
}

/**
 * Decrypts raw AES-CBC blocks without padding via WebCrypto by appending a
 * synthetic 16-byte PKCS#7 padding block encrypted under the last ciphertext block.
 */
async function aesCbcDecryptNoPad(
  keyBytes: Uint8Array,
  ivBytes: Uint8Array,
  ciphertext: Uint8Array
): Promise<Uint8Array> {
  if (ciphertext.length === 0) return new Uint8Array(0);
  if (ciphertext.length % 16 !== 0) {
    throw new Error('Bloco criptografado inválido (não múltiplo de 16 bytes).');
  }

  const keyCopy = new Uint8Array(keyBytes);
  const ivCopy = new Uint8Array(ivBytes);
  const cryptoKey = await globalThis.crypto.subtle.importKey(
    'raw',
    keyCopy,
    { name: 'AES-CBC' },
    false,
    ['encrypt', 'decrypt']
  );

  const lastCipherBlock = new Uint8Array(ciphertext.subarray(ciphertext.length - 16));
  const fullPadPlain = new Uint8Array(16).fill(16);
  const encryptedPadBlock = new Uint8Array(
    await globalThis.crypto.subtle.encrypt(
      { name: 'AES-CBC', iv: lastCipherBlock },
      cryptoKey,
      fullPadPlain
    )
  ).subarray(0, 16);

  const paddedCipher = concatBytes(ciphertext, encryptedPadBlock);
  const decrypted = await globalThis.crypto.subtle.decrypt(
    { name: 'AES-CBC', iv: ivCopy },
    cryptoKey,
    new Uint8Array(paddedCipher)
  );
  return new Uint8Array(decrypted).subarray(0, ciphertext.length);
}

/**
 * AES-ECB decryption without padding built on top of WebCrypto AES-CBC (IV = 0 per 16-byte block),
 * required by ECMA-376 Standard Encryption (versions 2.2, 3.2, 4.2).
 */
async function aesEcbDecryptNoPad(
  keyBytes: Uint8Array,
  ciphertext: Uint8Array
): Promise<Uint8Array> {
  if (ciphertext.length === 0) return new Uint8Array(0);
  if (ciphertext.length % 16 !== 0) {
    throw new Error('Bloco criptografado AES-ECB inválido (não múltiplo de 16 bytes).');
  }

  const keyCopy = new Uint8Array(keyBytes);
  const cryptoKey = await globalThis.crypto.subtle.importKey(
    'raw',
    keyCopy,
    { name: 'AES-CBC' },
    false,
    ['encrypt', 'decrypt']
  );

  const zeroIv = new Uint8Array(16);
  const fullPadPlain = new Uint8Array(16).fill(16);
  const out = new Uint8Array(ciphertext.length);

  for (let offset = 0; offset < ciphertext.length; offset += 16) {
    const block = ciphertext.subarray(offset, offset + 16);
    const encPad = new Uint8Array(
      await globalThis.crypto.subtle.encrypt(
        { name: 'AES-CBC', iv: new Uint8Array(block) },
        cryptoKey,
        fullPadPlain
      )
    ).subarray(0, 16);

    const paddedBlock = concatBytes(block, encPad);
    const dec = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-CBC', iv: zeroIv },
      cryptoKey,
      new Uint8Array(paddedBlock)
    );
    out.set(new Uint8Array(dec).subarray(0, 16), offset);
  }

  return out;
}

/**
 * ECMA-376 Standard Encryption (versions 2.2, 3.2, 4.2 — used by BTG Pactual XLSX statements).
 */
async function decryptStandardXlsx(
  encInfoBytes: Uint8Array,
  pkgBytes: Uint8Array,
  password: string
): Promise<ArrayBuffer> {
  const view = new DataView(
    encInfoBytes.buffer,
    encInfoBytes.byteOffset,
    encInfoBytes.byteLength
  );

  // Offset 0..3: versionMajor/versionMinor, 4..7: flags, 8..11: headerSize
  const headerSize = view.getUint32(8, true);
  const headerStart = 12;
  const headerEnd = headerStart + headerSize;
  if (headerEnd > encInfoBytes.length) {
    throw new Error('Cabeçalho EncryptionInfo inválido na planilha Standard Encryption.');
  }

  const algId = view.getUint32(headerStart + 8, true); // 0x660E=AES-128, 0x660F=AES-192, 0x6610=AES-256
  const algIdHash = view.getUint32(headerStart + 12, true); // 0x8004=SHA-1
  const keySizeBits = view.getUint32(headerStart + 16, true) || 128;

  if (algId !== 0 && algId !== 0x660e && algId !== 0x660f && algId !== 0x6610) {
    throw new Error(`Algoritmo de cifra Standard Encryption não suportado: 0x${algId.toString(16)}.`);
  }
  if (algIdHash !== 0 && algIdHash !== 0x8004) {
    throw new Error(`Algoritmo de hash Standard Encryption não suportado: 0x${algIdHash.toString(16)}.`);
  }

  // EncryptionVerifier inicia imediatamente após EncryptionHeader
  const verOffset = headerEnd;
  const saltSize = view.getUint32(verOffset, true);
  const salt = encInfoBytes.subarray(verOffset + 4, verOffset + 4 + saltSize);
  const encryptedVerifier = encInfoBytes.subarray(
    verOffset + 4 + saltSize,
    verOffset + 4 + saltSize + 16
  );
  const verifierHashSize = view.getUint32(verOffset + 4 + saltSize + 16, true);
  const encVerifierHashOffset = verOffset + 4 + saltSize + 20;
  // AES block size is 16 bytes; SHA-1 verifier hash is padded to 32 bytes
  const encVerifierHashLen = Math.ceil((verifierHashSize || 20) / 16) * 16;
  const encryptedVerifierHash = encInfoBytes.subarray(
    encVerifierHashOffset,
    encVerifierHashOffset + encVerifierHashLen
  );

  // Key derivation per ECMA-376 Section 2.3.4.7
  const pwBytes = utf16leBytes(password);
  let h = sha1Sync(concatBytes(salt, pwBytes));

  const iterBuf = new Uint8Array(4 + h.length);
  const iterView = new DataView(iterBuf.buffer);
  for (let i = 0; i < 50000; i++) {
    iterView.setUint32(0, i, true);
    iterBuf.set(h, 4);
    h = sha1Sync(iterBuf);
  }

  // Block 0 key derivation
  const block0Hash = sha1Sync(concatBytes(h, uint32LE(0)));
  const buf1 = new Uint8Array(64).fill(0x36);
  const buf2 = new Uint8Array(64).fill(0x5c);
  for (let i = 0; i < block0Hash.length; i++) {
    const hashByte = block0Hash[i] ?? 0;
    buf1[i] = (buf1[i] ?? 0) ^ hashByte;
    buf2[i] = (buf2[i] ?? 0) ^ hashByte;
  }
  const x1 = sha1Sync(buf1);
  const x2 = sha1Sync(buf2);
  const x3 = concatBytes(x1, x2);
  const keyLen = keySizeBits / 8;
  const derivedKey = x3.subarray(0, keyLen);

  // Verify password
  const decryptedVerifier = await aesEcbDecryptNoPad(derivedKey, encryptedVerifier);
  const decryptedVerifierHash = await aesEcbDecryptNoPad(derivedKey, encryptedVerifierHash);
  const expectedHash = sha1Sync(decryptedVerifier);

  if (!bytesEqual(expectedHash, decryptedVerifierHash, verifierHashSize || 20)) {
    throw new XlsxPasswordError('Senha incorreta para abrir a planilha.');
  }

  // Decrypt EncryptedPackage stream (8-byte LE size prefix + AES-ECB blocks)
  const pkgView = new DataView(pkgBytes.buffer, pkgBytes.byteOffset, pkgBytes.byteLength);
  const lowSize = pkgView.getUint32(0, true);
  const highSize = pkgView.getUint32(4, true);
  const totalSize = lowSize + highSize * 0x100000000;

  const encryptedStream = pkgBytes.subarray(8);
  const decryptedStream = await aesEcbDecryptNoPad(derivedKey, encryptedStream);
  return decryptedStream.slice(0, totalSize).buffer;
}

function getXmlTagAttrs(xml: string, tagName: string): Record<string, string> {
  const escaped = tagName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const tagMatch = new RegExp(`<${escaped}\\b([^>]*)/?>`).exec(xml);
  if (!tagMatch?.[1]) {
    throw new Error(`Metadados de criptografia ausentes (<${tagName}>).`);
  }
  const attrs: Record<string, string> = {};
  const attrRegex = /(\w+)="([^"]*)"/g;
  let m: RegExpExecArray | null;
  while ((m = attrRegex.exec(tagMatch[1])) !== null) {
    attrs[m[1]!] = m[2]!;
  }
  return attrs;
}

function extractAgileMetadata(xmlText: string) {
  const keyData = getXmlTagAttrs(xmlText, 'keyData');
  const encryptedKey = getXmlTagAttrs(xmlText, 'p:encryptedKey');

  return {
    keyData: {
      blockSize: Number(keyData['blockSize'] ?? '16'),
      keyBits: Number(keyData['keyBits'] ?? '128'),
      hashSize: Number(keyData['hashSize'] ?? '20'),
      cipherAlgorithm: keyData['cipherAlgorithm'] ?? 'AES',
      cipherChaining: keyData['cipherChaining'] ?? 'ChainingModeCBC',
      hashAlgorithm: keyData['hashAlgorithm'] ?? 'SHA1',
      saltValue: base64ToBytes(keyData['saltValue'] ?? '')
    },
    encryptedKey: {
      spinCount: Number(encryptedKey['spinCount'] ?? '100000'),
      blockSize: Number(encryptedKey['blockSize'] ?? '16'),
      keyBits: Number(encryptedKey['keyBits'] ?? '128'),
      hashSize: Number(encryptedKey['hashSize'] ?? '20'),
      cipherAlgorithm: encryptedKey['cipherAlgorithm'] ?? 'AES',
      cipherChaining: encryptedKey['cipherChaining'] ?? 'ChainingModeCBC',
      hashAlgorithm: encryptedKey['hashAlgorithm'] ?? 'SHA1',
      saltValue: base64ToBytes(encryptedKey['saltValue'] ?? ''),
      encryptedVerifierHashInput: base64ToBytes(encryptedKey['encryptedVerifierHashInput'] ?? ''),
      encryptedVerifierHashValue: base64ToBytes(encryptedKey['encryptedVerifierHashValue'] ?? ''),
      encryptedKeyValue: base64ToBytes(encryptedKey['encryptedKeyValue'] ?? '')
    }
  };
}

/**
 * Checks quickly whether an ArrayBuffer is an OLE2-wrapped encrypted OOXML workbook.
 */
export function isEncryptedXlsx(buffer: ArrayBuffer): boolean {
  const bytes = new Uint8Array(buffer);
  if (!hasOle2Magic(bytes)) return false;
  try {
    const cfb = CFB.read(bytes, { type: 'array' });
    const encInfo = CFB.find(cfb, '/EncryptionInfo');
    const encPkg = CFB.find(cfb, '/EncryptedPackage');
    return Boolean(encInfo?.content && encPkg?.content);
  } catch {
    return false;
  }
}

/**
 * Decrypts ECMA-376 Standard (2.2/3.2/4.2) and Agile (4.4) encrypted XLSX files 100% client-side.
 * Throws XlsxPasswordError when the password does not match.
 */
export async function decryptXlsx(buffer: ArrayBuffer, password: string): Promise<ArrayBuffer> {
  const bytes = new Uint8Array(buffer);
  const cfb = CFB.read(bytes, { type: 'array' });
  const encInfoEntry = CFB.find(cfb, '/EncryptionInfo');
  const encPkgEntry = CFB.find(cfb, '/EncryptedPackage');

  if (!encInfoEntry?.content || !encPkgEntry?.content) {
    throw new Error('Arquivo OLE2 não contém metadados de criptografia OOXML.');
  }

  const encInfoBytes = new Uint8Array(encInfoEntry.content);
  const pkgBytes = new Uint8Array(encPkgEntry.content);
  const encInfoView = new DataView(encInfoBytes.buffer, encInfoBytes.byteOffset, encInfoBytes.byteLength);
  const versionMajor = encInfoView.getUint16(0, true);
  const versionMinor = encInfoView.getUint16(2, true);

  // Standard Encryption (versions 2.2, 3.2, 4.2 — used by BTG Pactual XLSX statements)
  if ((versionMajor === 2 || versionMajor === 3 || versionMajor === 4) && versionMinor === 2) {
    return decryptStandardXlsx(encInfoBytes, pkgBytes, password);
  }

  // Agile Encryption (version 4.4)
  if (versionMajor !== 4 || versionMinor !== 4) {
    throw new Error(
      `Modo de criptografia da planilha (versão ${versionMajor}.${versionMinor}) não é suportado no navegador.`
    );
  }

  const xmlText = new TextDecoder('utf-8').decode(encInfoBytes.subarray(8));
  const { keyData, encryptedKey } = extractAgileMetadata(xmlText);

  if (
    encryptedKey.cipherAlgorithm !== 'AES' ||
    encryptedKey.cipherChaining !== 'ChainingModeCBC' ||
    keyData.cipherAlgorithm !== 'AES' ||
    keyData.cipherChaining !== 'ChainingModeCBC'
  ) {
    throw new Error(
      `Cifra não suportada na planilha protegida: ${encryptedKey.cipherAlgorithm}/${encryptedKey.cipherChaining}.`
    );
  }

  const pwBytes = utf16leBytes(password);
  let h = await digestHash(encryptedKey.hashAlgorithm, concatBytes(encryptedKey.saltValue, pwBytes));

  const normHash = encryptedKey.hashAlgorithm.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (normHash === 'SHA1') {
    const iterWithHash = new Uint8Array(4 + h.length);
    const iterView = new DataView(iterWithHash.buffer);
    for (let i = 0; i < encryptedKey.spinCount; i++) {
      iterView.setUint32(0, i, true);
      iterWithHash.set(h, 4);
      h = sha1Sync(iterWithHash);
    }
  } else {
    for (let i = 0; i < encryptedKey.spinCount; i++) {
      h = await digestHash(encryptedKey.hashAlgorithm, concatBytes(uint32LE(i), h));
    }
  }

  const keyLen = encryptedKey.keyBits / 8;
  const iv = fitBytes(encryptedKey.saltValue, encryptedKey.blockSize);

  const deriveKey = async (blockKey: Uint8Array) =>
    fitBytes(await digestHash(encryptedKey.hashAlgorithm, concatBytes(h, blockKey)), keyLen);

  const verifierKey = await deriveKey(BLOCK_KEY_VERIFIER_HASH_INPUT);
  const verifierValueKey = await deriveKey(BLOCK_KEY_VERIFIER_HASH_VALUE);
  const keyValueKey = await deriveKey(BLOCK_KEY_KEY_VALUE);

  const verifierHashInput = await aesCbcDecryptNoPad(
    verifierKey,
    iv,
    encryptedKey.encryptedVerifierHashInput
  );
  const verifierHashValue = await aesCbcDecryptNoPad(
    verifierValueKey,
    iv,
    encryptedKey.encryptedVerifierHashValue
  );
  const expectedVerifierHash = await digestHash(encryptedKey.hashAlgorithm, verifierHashInput);

  if (!bytesEqual(expectedVerifierHash, verifierHashValue, encryptedKey.hashSize)) {
    throw new XlsxPasswordError('Senha incorreta para abrir a planilha.');
  }

  const secretKey = (
    await aesCbcDecryptNoPad(keyValueKey, iv, encryptedKey.encryptedKeyValue)
  ).subarray(0, keyData.keyBits / 8);

  const pkgView = new DataView(pkgBytes.buffer, pkgBytes.byteOffset, pkgBytes.byteLength);
  const lowSize = pkgView.getUint32(0, true);
  const highSize = pkgView.getUint32(4, true);
  const totalSize = lowSize + highSize * 0x100000000;

  const encryptedStream = pkgBytes.subarray(8);
  const output = new Uint8Array(totalSize);
  let outOffset = 0;
  let segIndex = 0;

  for (let inOffset = 0; inOffset < encryptedStream.length && outOffset < totalSize; inOffset += SEGMENT_SIZE) {
    const segEnd = Math.min(inOffset + SEGMENT_SIZE, encryptedStream.length);
    const segCipher = encryptedStream.subarray(inOffset, segEnd);
    const segIv = fitBytes(
      await digestHash(keyData.hashAlgorithm, concatBytes(keyData.saltValue, uint32LE(segIndex))),
      keyData.blockSize
    );
    const segPlain = await aesCbcDecryptNoPad(secretKey, segIv, segCipher);
    const bytesToCopy = Math.min(segPlain.length, totalSize - outOffset);
    output.set(segPlain.subarray(0, bytesToCopy), outOffset);
    outOffset += bytesToCopy;
    segIndex += 1;
  }

  return output.buffer;
}
