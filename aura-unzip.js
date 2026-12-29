/**
 * AuraFrame Universe — Pure PKZIP Binary Reader, Extractor & Archiver (v1.0)
 * Supports STORE (0) and DEFLATE (8) via native Web Streams (deflate-raw) + IEEE CRC-32.
 * Zero third-party libraries. Works natively in modern browsers and Node 24+.
 */

const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  CRC_TABLE[i] = c >>> 0;
}

export function crc32Bytes(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function concatBytes(chunks) {
  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const c of chunks) { out.set(c, pos); pos += c.length; }
  return out;
}

async function runStreamCodec(stream, inputBytes) {
  const writer = stream.writable.getWriter();
  writer.write(inputBytes);
  writer.close();
  const reader = stream.readable.getReader();
  const parts = [];
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    parts.push(value);
  }
  return concatBytes(parts);
}

export async function deflateRawBytes(bytes) {
  return runStreamCodec(new CompressionStream('deflate-raw'), bytes);
}

export async function inflateRawBytes(bytes) {
  return runStreamCodec(new DecompressionStream('deflate-raw'), bytes);
}

function dosDateTime(date = new Date()) {
  const yr = Math.max(1980, date.getFullYear()) - 1980;
  const dosDate = ((yr & 0x7f) << 9) | (((date.getMonth() + 1) & 0x0f) << 5) | (date.getDate() & 0x1f);
  const dosTime = ((date.getHours() & 0x1f) << 11) | ((date.getMinutes() & 0x3f) << 5) | ((date.getSeconds() >>> 1) & 0x1f);
  return { dosDate, dosTime };
}

/**
 * Parse a PKZIP archive buffer and return structured central-directory entries.
 */
export function parseZipArchive(inputBytes) {
  const bytes = inputBytes instanceof Uint8Array ? inputBytes : new Uint8Array(inputBytes);
  if (bytes.length < 22) throw new Error('File is too small to be a valid ZIP archive.');
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  // Locate End of Central Directory (EOCD: 0x06054b50)
  let eocd = -1;
  const minPos = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= minPos; i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd === -1) throw new Error('Invalid ZIP file: End of Central Directory header not found.');

  const totalEntries = dv.getUint16(eocd + 10, true);
  const cdSize = dv.getUint32(eocd + 12, true);
  const cdOffset = dv.getUint32(eocd + 16, true);
  if (cdOffset + cdSize > bytes.length) throw new Error('Corrupt or truncated ZIP central directory.');

  const utf8 = new TextDecoder('utf-8', { fatal: false });
  const entries = [];
  let pos = cdOffset;

  for (let i = 0; i < totalEntries && pos + 46 <= bytes.length; i++) {
    if (dv.getUint32(pos, true) !== 0x02014b50) break;
    const flags = dv.getUint16(pos + 8, true);
    const method = dv.getUint16(pos + 10, true);
    const crc32 = dv.getUint32(pos + 16, true);
    const compSize = dv.getUint32(pos + 20, true);
    const uncompSize = dv.getUint32(pos + 24, true);
    const nameLen = dv.getUint16(pos + 28, true);
    const extraLen = dv.getUint16(pos + 30, true);
    const commentLen = dv.getUint16(pos + 32, true);
    const localOffset = dv.getUint32(pos + 42, true);
    const name = utf8.decode(bytes.subarray(pos + 46, pos + 46 + nameLen));

    entries.push({
      index: i,
      name,
      isDir: name.endsWith('/'),
      encrypted: Boolean(flags & 1),
      method,
      methodName: method === 0 ? 'STORE' : (method === 8 ? 'DEFLATE' : `METHOD-${method}`),
      crc32,
      compSize,
      uncompSize,
      localOffset
    });
    pos += 46 + nameLen + extraLen + commentLen;
  }

  return { bytes, entries };
}

/**
 * Extract a single entry from a parsed archive with CRC-32 integrity verification.
 */
export async function extractZipEntry(archive, entry) {
  if (entry.isDir) return new Uint8Array(0);
  if (entry.encrypted) throw new Error(`Entry "${entry.name}" is password-encrypted.`);
  const { bytes } = archive;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const off = entry.localOffset;
  if (off + 30 > bytes.length || dv.getUint32(off, true) !== 0x04034b50) {
    throw new Error(`Invalid local file header for "${entry.name}".`);
  }
  const lhNameLen = dv.getUint16(off + 26, true);
  const lhExtraLen = dv.getUint16(off + 28, true);
  const dataStart = off + 30 + lhNameLen + lhExtraLen;
  const dataEnd = dataStart + entry.compSize;
  if (dataEnd > bytes.length) throw new Error(`Truncated data stream for "${entry.name}".`);

  const compSlice = bytes.subarray(dataStart, dataEnd);
  let plain;
  if (entry.method === 0) {
    plain = new Uint8Array(compSlice);
  } else if (entry.method === 8) {
    plain = await inflateRawBytes(compSlice);
  } else {
    throw new Error(`Unsupported ZIP compression method ${entry.method} on "${entry.name}".`);
  }

  const actualCrc = crc32Bytes(plain);
  if (actualCrc !== entry.crc32) {
    throw new Error(`CRC-32 mismatch on "${entry.name}" (expected ${entry.crc32.toString(16)}, got ${actualCrc.toString(16)}).`);
  }
  return plain;
}

/**
 * Build a standards-compliant PKZIP archive (supports DEFLATE or STORE).
 */
export async function buildZipArchive(files, { compress = true } = {}) {
  const enc = new TextEncoder();
  const { dosDate, dosTime } = dosDateTime();
  const localParts = [];
  const cdParts = [];
  let offset = 0;

  for (const f of files) {
    const nameBytes = enc.encode(String(f.name || 'file.bin').replace(/^[/\\]+/, ''));
    const raw = f.bytes instanceof Uint8Array ? f.bytes : new Uint8Array(f.bytes);
    const crc = crc32Bytes(raw);

    let method = 0;
    let payload = raw;
    if (compress && raw.length >= 64) {
      const deflated = await deflateRawBytes(raw);
      if (deflated.length < raw.length) {
        method = 8;
        payload = deflated;
      }
    }

    const lh = new Uint8Array(30 + nameBytes.length);
    const ldv = new DataView(lh.buffer);
    ldv.setUint32(0, 0x04034b50, true);
    ldv.setUint16(4, 20, true);
    ldv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    ldv.setUint16(8, method, true);
    ldv.setUint16(10, dosTime, true);
    ldv.setUint16(12, dosDate, true);
    ldv.setUint32(14, crc, true);
    ldv.setUint32(18, payload.length, true);
    ldv.setUint32(22, raw.length, true);
    ldv.setUint16(26, nameBytes.length, true);
    ldv.setUint16(28, 0, true);
    lh.set(nameBytes, 30);

    const cd = new Uint8Array(46 + nameBytes.length);
    const cdv = new DataView(cd.buffer);
    cdv.setUint32(0, 0x02014b50, true);
    cdv.setUint16(4, 20, true);
    cdv.setUint16(6, 20, true);
    cdv.setUint16(8, 0x0800, true);
    cdv.setUint16(10, method, true);
    cdv.setUint16(12, dosTime, true);
    cdv.setUint16(14, dosDate, true);
    cdv.setUint32(16, crc, true);
    cdv.setUint32(20, payload.length, true);
    cdv.setUint32(24, raw.length, true);
    cdv.setUint16(28, nameBytes.length, true);
    cdv.setUint16(30, 0, true);
    cdv.setUint16(32, 0, true);
    cdv.setUint16(34, 0, true);
    cdv.setUint16(36, 0, true);
    cdv.setUint32(38, 0, true);
    cdv.setUint32(42, offset, true);
    cd.set(nameBytes, 46);

    localParts.push(lh, payload);
    cdParts.push(cd);
    offset += lh.length + payload.length;
  }

  const cdBytes = concatBytes(cdParts);
  const eocd = new Uint8Array(22);
  const edv = new DataView(eocd.buffer);
  edv.setUint32(0, 0x06054b50, true);
  edv.setUint16(4, 0, true);
  edv.setUint16(6, 0, true);
  edv.setUint16(8, files.length, true);
  edv.setUint16(10, files.length, true);
  edv.setUint32(12, cdBytes.length, true);
  edv.setUint32(16, offset, true);
  edv.setUint16(20, 0, true);

  return concatBytes([...localParts, cdBytes, eocd]);
}
