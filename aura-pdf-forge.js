/**
 * AuraFrame Universe — Pure ISO 32000-1 Binary PDF Parser, Merger & Transformer (v1.0)
 * Supports classic xref tables, PDF 1.5+ /XRef streams (Flate + PNG predictors), /ObjStm,
 * Merge, Split/Extract/Reorder, Rotate, Diagonal Watermark, Page Numbers & Metadata Wipe.
 * Zero third-party libraries. Works natively in modern browsers and Node 24+.
 */

// ============================================================================
// BYTE <-> LATIN-1 HELPERS (PRESERVES BINARY STREAMS EXACTLY)
// ============================================================================
function bytesToLatin1(bytes, start = 0, end = bytes.length) {
  let out = '';
  const CHUNK = 0x8000;
  for (let i = start; i < end; i += CHUNK) {
    const slice = bytes.subarray(i, Math.min(end, i + CHUNK));
    out += String.fromCharCode.apply(null, slice);
  }
  return out;
}

function latin1ToBytes(str) {
  const out = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) out[i] = str.charCodeAt(i) & 0xff;
  return out;
}

function concatBytes(chunks) {
  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const c of chunks) { out.set(c, pos); pos += c.length; }
  return out;
}

function pdfEscapeText(str) {
  return String(str || '')
    .replace(/[^\x20-\x7e]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

async function inflateZlib(rawBytes) {
  const tryFormat = async (fmt) => {
    const ds = new DecompressionStream(fmt);
    const w = ds.writable.getWriter();
    w.write(rawBytes);
    w.close();
    const reader = ds.readable.getReader();
    const parts = [];
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      parts.push(value);
    }
    return concatBytes(parts);
  };
  try {
    return await tryFormat('deflate');
  } catch {
    return await tryFormat('deflate-raw');
  }
}

function undoPngPredictor(data, columns, predictor) {
  if (!predictor || predictor < 10 || columns <= 0) return data;
  const rowSize = columns + 1;
  const rowCount = Math.floor(data.length / rowSize);
  const out = new Uint8Array(rowCount * columns);
  for (let r = 0; r < rowCount; r++) {
    const filter = data[r * rowSize];
    const srcOff = r * rowSize + 1;
    const dstOff = r * columns;
    for (let c = 0; c < columns; c++) {
      const raw = data[srcOff + c];
      const left = c > 0 ? out[dstOff + c - 1] : 0;
      const up = r > 0 ? out[dstOff - columns + c] : 0;
      const upLeft = (r > 0 && c > 0) ? out[dstOff - columns + c - 1] : 0;
      let val = raw;
      if (filter === 1) val = (raw + left) & 0xff;
      else if (filter === 2) val = (raw + up) & 0xff;
      else if (filter === 3) val = (raw + ((left + up) >>> 1)) & 0xff;
      else if (filter === 4) {
        const p = left + up - upLeft;
        const pa = Math.abs(p - left), pb = Math.abs(p - up), pc = Math.abs(p - upLeft);
        const pr = (pa <= pb && pa <= pc) ? left : (pb <= pc ? up : upLeft);
        val = (raw + pr) & 0xff;
      }
      out[dstOff + c] = val;
    }
  }
  return out;
}

// ============================================================================
// PDF LEXING & DICTIONARY PARSING HELPERS
// ============================================================================
function skipWsAndComments(str, pos) {
  const n = str.length;
  while (pos < n) {
    const c = str.charCodeAt(pos);
    if (c === 32 || c === 9 || c === 10 || c === 13 || c === 12 || c === 0) { pos++; continue; }
    if (c === 37) { // % comment
      while (pos < n && str.charCodeAt(pos) !== 10 && str.charCodeAt(pos) !== 13) pos++;
      continue;
    }
    break;
  }
  return pos;
}

function readBalancedToken(str, start) {
  let i = skipWsAndComments(str, start);
  const n = str.length;
  if (i >= n) return { token: '', end: n };
  const ch = str[i];

  if (ch === '<' && str[i + 1] === '<') {
    let depth = 0;
    const s0 = i;
    while (i < n) {
      if (str[i] === '(') { i = readBalancedToken(str, i).end; continue; }
      if (str[i] === '<' && str[i + 1] === '<') { depth++; i += 2; continue; }
      if (str[i] === '>' && str[i + 1] === '>') { depth--; i += 2; if (depth === 0) return { token: str.slice(s0, i), end: i }; continue; }
      i++;
    }
    return { token: str.slice(s0, n), end: n };
  }

  if (ch === '[') {
    let depth = 0;
    const s0 = i;
    while (i < n) {
      if (str[i] === '(') { i = readBalancedToken(str, i).end; continue; }
      if (str[i] === '[') depth++;
      else if (str[i] === ']') { depth--; if (depth === 0) return { token: str.slice(s0, i + 1), end: i + 1 }; }
      i++;
    }
    return { token: str.slice(s0, n), end: n };
  }

  if (ch === '(') {
    let depth = 0;
    const s0 = i;
    while (i < n) {
      if (str[i] === '\\') { i += 2; continue; }
      if (str[i] === '(') depth++;
      else if (str[i] === ')') { depth--; if (depth === 0) return { token: str.slice(s0, i + 1), end: i + 1 }; }
      i++;
    }
    return { token: str.slice(s0, n), end: n };
  }

  if (ch === '<') {
    const end = str.indexOf('>', i + 1);
    return end === -1 ? { token: str.slice(i), end: n } : { token: str.slice(i, end + 1), end: end + 1 };
  }

  // Name, number, keyword, or indirect ref (N G R)
  const s0 = i;
  while (i < n && !/[\s<>\[\]()/%]/.test(str[i])) i++;
  if (i === s0 && ch === '/') {
    i++;
    while (i < n && !/[\s<>\[\]()/%]/.test(str[i])) i++;
  }
  const first = str.slice(s0, i);

  // Check if followed by "G R" (indirect reference)
  if (/^\d+$/.test(first)) {
    const p1 = skipWsAndComments(str, i);
    const m = /^(\d+)\s+R(?=$|[\s<>\[\]()/%])/.exec(str.slice(p1, p1 + 24));
    if (m) {
      const end = p1 + m[0].length;
      return { token: `${first} ${m[1]} R`, end };
    }
  }
  return { token: first, end: i };
}

function parseDictEntries(dictStr) {
  const map = new Map();
  const s = String(dictStr || '').trim();
  if (!s.startsWith('<<') || !s.endsWith('>>')) return map;
  let pos = 2;
  const limit = s.length - 2;
  while (pos < limit) {
    pos = skipWsAndComments(s, pos);
    if (pos >= limit) break;
    if (s[pos] !== '/') break;
    const keyTok = readBalancedToken(s, pos);
    pos = keyTok.end;
    const valTok = readBalancedToken(s, pos);
    pos = valTok.end;
    map.set(keyTok.token, valTok.token);
  }
  return map;
}

function serializeDict(map) {
  const parts = ['<<'];
  for (const [k, v] of map.entries()) {
    if (v !== undefined && v !== null && v !== '') parts.push(`${k} ${v}`);
  }
  parts.push('>>');
  return parts.join(' ');
}

function parseRef(tok) {
  const m = /^\s*(\d+)\s+(\d+)\s+R\s*$/.exec(String(tok || ''));
  return m ? Number(m[1]) : null;
}

function parseArrayTokens(arrStr) {
  const s = String(arrStr || '').trim();
  if (!s.startsWith('[') || !s.endsWith(']')) return [];
  const items = [];
  let pos = 1;
  const limit = s.length - 1;
  while (pos < limit) {
    pos = skipWsAndComments(s, pos);
    if (pos >= limit) break;
    const t = readBalancedToken(s, pos);
    if (!t.token) break;
    items.push(t.token);
    pos = t.end;
  }
  return items;
}

function decodePdfString(tok) {
  const s = String(tok || '').trim();
  if (s.startsWith('(') && s.endsWith(')')) {
    return s.slice(1, -1).replace(/\\([()\\])/g, '$1').replace(/\\n/g, '\n').replace(/\\r/g, '\r');
  }
  if (s.startsWith('<') && s.endsWith('>')) {
    const hex = s.slice(1, -1).replace(/\s+/g, '');
    const bytes = new Uint8Array(Math.floor(hex.length / 2));
    for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
      let out = '';
      for (let i = 2; i + 1 < bytes.length; i += 2) out += String.fromCharCode((bytes[i] << 8) | bytes[i + 1]);
      return out;
    }
    return bytesToLatin1(bytes);
  }
  return s;
}

// ============================================================================
// PDF DOCUMENT LOADER (CLASSIC XREF + PDF 1.5+ XREF STREAMS + OBJSTM)
// ============================================================================
function splitObjectStream(rawObjBytes) {
  // Check if rawObjBytes contains a top-level dictionary followed by stream...endstream
  const headLimit = Math.min(rawObjBytes.length, 4096);
  const headStr = bytesToLatin1(rawObjBytes, 0, headLimit);
  const trimmedStart = skipWsAndComments(headStr, 0);
  if (headStr.slice(trimmedStart, trimmedStart + 2) !== '<<') {
    return { isStream: false, headerStr: bytesToLatin1(rawObjBytes).trim(), streamBytes: null };
  }
  const dictTok = readBalancedToken(headStr, trimmedStart);
  const afterDict = skipWsAndComments(headStr, dictTok.end);
  if (headStr.slice(afterDict, afterDict + 6) !== 'stream') {
    return { isStream: false, headerStr: bytesToLatin1(rawObjBytes).trim(), streamBytes: null };
  }
  let sStart = afterDict + 6;
  if (rawObjBytes[sStart] === 13 && rawObjBytes[sStart + 1] === 10) sStart += 2;
  else if (rawObjBytes[sStart] === 10 || rawObjBytes[sStart] === 13) sStart += 1;

  // Locate endstream from the end of the object bytes
  const tailSearchStart = Math.max(sStart, rawObjBytes.length - 64);
  const tailStr = bytesToLatin1(rawObjBytes, tailSearchStart, rawObjBytes.length);
  const esRel = tailStr.lastIndexOf('endstream');
  if (esRel === -1) {
    return { isStream: false, headerStr: bytesToLatin1(rawObjBytes).trim(), streamBytes: null };
  }
  let sEnd = tailSearchStart + esRel;
  if (sEnd > sStart && rawObjBytes[sEnd - 1] === 10) sEnd--;
  if (sEnd > sStart && rawObjBytes[sEnd - 1] === 13) sEnd--;

  return {
    isStream: true,
    headerStr: dictTok.token,
    streamBytes: rawObjBytes.subarray(sStart, sEnd)
  };
}

class PurePdfDoc {
  constructor(bytes) {
    this.bytes = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    this.text = bytesToLatin1(this.bytes);
    this.xref = new Map();       // objNum -> { type: 1|2, offsetOrStm, genOrIdx }
    this.objCache = new Map();   // objNum -> { isStream, headerStr, streamBytes }
    this.objStmCache = new Map();
    this.trailer = new Map();
    this.version = '1.7';
  }

  async init() {
    const hdr = this.text.slice(0, 16);
    const vm = /%PDF-(\d+\.\d+)/.exec(hdr);
    if (!vm) throw new Error('File does not start with a valid %PDF- header.');
    this.version = vm[1];

    // Find last startxref
    const sxIdx = this.text.lastIndexOf('startxref');
    if (sxIdx !== -1) {
      const m = /startxref\s+(\d+)/.exec(this.text.slice(sxIdx, sxIdx + 64));
      if (m) {
        await this.loadXrefAt(Number(m[1]), new Set());
      }
    }

    // Fallback scan if xref table was missing or damaged
    if (this.xref.size === 0 || !this.trailer.has('/Root')) {
      this.fallbackScanObjects();
    }

    if (this.trailer.has('/Encrypt')) {
      throw new Error('This PDF is password-encrypted. Remove password protection before editing.');
    }
    if (!this.trailer.has('/Root')) {
      throw new Error('Invalid PDF structure: missing /Root catalog.');
    }
    return this;
  }

  extractRawObjAt(offset) {
    const sliceHead = this.text.slice(offset, Math.min(this.text.length, offset + 64));
    const m = /^(\d+)\s+(\d+)\s+obj\b/.exec(sliceHead);
    if (!m) return null;
    const bodyStart = offset + m[0].length;
    // Check if stream object with direct numeric /Length to skip binary stream accurately
    const probe = this.text.slice(bodyStart, Math.min(this.text.length, bodyStart + 4096));
    const ws = skipWsAndComments(probe, 0);
    let endObjPos = -1;
    if (probe.slice(ws, ws + 2) === '<<') {
      const dTok = readBalancedToken(probe, ws);
      const afterD = skipWsAndComments(probe, dTok.end);
      if (probe.slice(afterD, afterD + 6) === 'stream') {
        const dMap = parseDictEntries(dTok.token);
        const lenTok = dMap.get('/Length');
        let sStart = bodyStart + afterD + 6;
        if (this.bytes[sStart] === 13 && this.bytes[sStart + 1] === 10) sStart += 2;
        else if (this.bytes[sStart] === 10 || this.bytes[sStart] === 13) sStart += 1;
        if (lenTok && /^\d+$/.test(lenTok.trim())) {
          const searchFrom = sStart + Number(lenTok.trim());
          endObjPos = this.text.indexOf('endobj', searchFrom);
        } else {
          const es = this.text.indexOf('endstream', sStart);
          if (es !== -1) endObjPos = this.text.indexOf('endobj', es + 9);
        }
      }
    }
    if (endObjPos === -1) endObjPos = this.text.indexOf('endobj', bodyStart);
    if (endObjPos === -1) return null;
    return splitObjectStream(this.bytes.subarray(bodyStart, endObjPos));
  }

  async loadXrefAt(offset, visited) {
    if (!Number.isFinite(offset) || offset < 0 || offset >= this.bytes.length || visited.has(offset)) return;
    visited.add(offset);
    let pos = skipWsAndComments(this.text, offset);

    if (this.text.slice(pos, pos + 4) === 'xref') {
      pos += 4;
      while (pos < this.text.length) {
        pos = skipWsAndComments(this.text, pos);
        if (this.text.slice(pos, pos + 7) === 'trailer') {
          pos += 7;
          const tDict = readBalancedToken(this.text, pos);
          const entries = parseDictEntries(tDict.token);
          for (const [k, v] of entries) if (!this.trailer.has(k)) this.trailer.set(k, v);
          const prev = entries.get('/Prev');
          const xrefStm = entries.get('/XRefStm');
          if (xrefStm && /^\d+$/.test(xrefStm)) await this.loadXrefAt(Number(xrefStm), visited);
          if (prev && /^\d+$/.test(prev)) await this.loadXrefAt(Number(prev), visited);
          return;
        }
        const subM = /^(\d+)\s+(\d+)/.exec(this.text.slice(pos, pos + 40));
        if (!subM) break;
        const first = Number(subM[1]);
        const count = Number(subM[2]);
        pos += subM[0].length;
        for (let i = 0; i < count; i++) {
          pos = skipWsAndComments(this.text, pos);
          const entM = /^(\d{10})\s+(\d{5})\s+([nf])/.exec(this.text.slice(pos, pos + 24));
          if (!entM) break;
          const objNum = first + i;
          if (!this.xref.has(objNum) && entM[3] === 'n') {
            this.xref.set(objNum, { type: 1, offset: Number(entM[1]), gen: Number(entM[2]) });
          }
          pos += entM[0].length;
        }
      }
      return;
    }

    // PDF 1.5+ Cross-Reference Stream
    const obj = this.extractRawObjAt(pos);
    if (!obj || !obj.isStream) return;
    const dict = parseDictEntries(obj.headerStr);
    if (dict.get('/Type') !== '/XRef') return;
    for (const [k, v] of dict) {
      if (['/Root', '/Info', '/Encrypt', '/Size'].includes(k) && !this.trailer.has(k)) {
        this.trailer.set(k, v);
      }
    }

    let raw = obj.streamBytes;
    const filter = dict.get('/Filter') || '';
    if (filter.includes('/FlateDecode')) {
      raw = await inflateZlib(raw);
      const dpStr = dict.get('/DecodeParms');
      if (dpStr && dpStr.startsWith('<<')) {
        const dp = parseDictEntries(dpStr);
        const pred = Number(dp.get('/Predictor') || 1);
        const cols = Number(dp.get('/Columns') || 1);
        if (pred >= 10) raw = undoPngPredictor(raw, cols, pred);
      }
    }

    const W = parseArrayTokens(dict.get('/W')).map(Number);
    if (W.length !== 3) return;
    const entryLen = W[0] + W[1] + W[2];
    const size = Number(dict.get('/Size') || 0);
    const idxToks = dict.has('/Index') ? parseArrayTokens(dict.get('/Index')).map(Number) : [0, size];

    const readUint = (buf, off, len) => {
      let v = 0;
      for (let i = 0; i < len; i++) v = v * 256 + buf[off + i];
      return v;
    };

    let cursor = 0;
    for (let s = 0; s + 1 < idxToks.length; s += 2) {
      const startNum = idxToks[s];
      const count = idxToks[s + 1];
      for (let i = 0; i < count; i++) {
        if (cursor + entryLen > raw.length) break;
        const type = W[0] === 0 ? 1 : readUint(raw, cursor, W[0]);
        const f1 = readUint(raw, cursor + W[0], W[1]);
        const f2 = W[2] === 0 ? 0 : readUint(raw, cursor + W[0] + W[1], W[2]);
        cursor += entryLen;
        const objNum = startNum + i;
        if (!this.xref.has(objNum)) {
          if (type === 1) this.xref.set(objNum, { type: 1, offset: f1, gen: f2 });
          else if (type === 2) this.xref.set(objNum, { type: 2, stmObj: f1, index: f2 });
        }
      }
    }

    const prev = dict.get('/Prev');
    if (prev && /^\d+$/.test(prev)) await this.loadXrefAt(Number(prev), visited);
  }

  fallbackScanObjects() {
    const re = /(?:^|[\r\n])(\d+)\s+(\d+)\s+obj\b/g;
    let m;
    while ((m = re.exec(this.text)) !== null) {
      const start = m.index + (m[0][0] === '\r' || m[0][0] === '\n' ? 1 : 0);
      const objNum = Number(m[1]);
      if (!this.xref.has(objNum)) this.xref.set(objNum, { type: 1, offset: start, gen: Number(m[2]) });
    }
    const trIdx = this.text.lastIndexOf('trailer');
    if (trIdx !== -1) {
      const tDict = readBalancedToken(this.text, trIdx + 7);
      for (const [k, v] of parseDictEntries(tDict.token)) if (!this.trailer.has(k)) this.trailer.set(k, v);
    }
  }

  async getObject(objNum) {
    if (this.objCache.has(objNum)) return this.objCache.get(objNum);
    const entry = this.xref.get(objNum);
    if (!entry) return null;

    if (entry.type === 1) {
      const parsed = this.extractRawObjAt(entry.offset);
      this.objCache.set(objNum, parsed);
      return parsed;
    }

    if (entry.type === 2) {
      let stmMap = this.objStmCache.get(entry.stmObj);
      if (!stmMap) {
        stmMap = new Map();
        const parent = await this.getObject(entry.stmObj);
        if (parent && parent.isStream) {
          const pd = parseDictEntries(parent.headerStr);
          let raw = parent.streamBytes;
          if ((pd.get('/Filter') || '').includes('/FlateDecode')) raw = await inflateZlib(raw);
          const N = Number(pd.get('/N') || 0);
          const first = Number(pd.get('/First') || 0);
          const headerText = bytesToLatin1(raw, 0, Math.min(raw.length, first));
          const nums = headerText.trim().split(/\s+/).map(Number);
          const pairs = [];
          for (let i = 0; i < N && (i * 2 + 1) < nums.length; i++) {
            pairs.push({ num: nums[i * 2], off: first + nums[i * 2 + 1] });
          }
          for (let i = 0; i < pairs.length; i++) {
            const a = pairs[i].off;
            const b = i + 1 < pairs.length ? pairs[i + 1].off : raw.length;
            stmMap.set(pairs[i].num, { isStream: false, headerStr: bytesToLatin1(raw, a, b).trim(), streamBytes: null });
          }
        }
        this.objStmCache.set(entry.stmObj, stmMap);
      }
      const parsed = stmMap.get(objNum) || null;
      this.objCache.set(objNum, parsed);
      return parsed;
    }
    return null;
  }

  async collectPages() {
    const rootNum = parseRef(this.trailer.get('/Root'));
    const rootObj = await this.getObject(rootNum);
    if (!rootObj) throw new Error('Could not read PDF /Root catalog.');
    const rootDict = parseDictEntries(rootObj.headerStr);
    const pagesNum = parseRef(rootDict.get('/Pages'));
    const pages = [];

    const walk = async (nodeNum, inherited) => {
      const obj = await this.getObject(nodeNum);
      if (!obj) return;
      const d = parseDictEntries(obj.headerStr);
      const nextInh = {
        mediaBox: d.get('/MediaBox') || inherited.mediaBox,
        cropBox: d.get('/CropBox') || inherited.cropBox,
        resources: d.get('/Resources') || inherited.resources,
        rotate: d.get('/Rotate') || inherited.rotate
      };
      const type = d.get('/Type');
      if (type === '/Pages' || d.has('/Kids')) {
        const kidsRaw = d.get('/Kids');
        let kidsStr = kidsRaw;
        const kidsRef = parseRef(kidsRaw);
        if (kidsRef) {
          const ko = await this.getObject(kidsRef);
          kidsStr = ko?.headerStr || '[]';
        }
        for (const tok of parseArrayTokens(kidsStr)) {
          const kNum = parseRef(tok);
          if (kNum) await walk(kNum, nextInh);
        }
      } else if (type === '/Page') {
        pages.push({ objNum: nodeNum, dict: d, inherited: nextInh });
      }
    };

    await walk(pagesNum, { mediaBox: '[0 0 595.28 841.89]', cropBox: null, resources: '<< >>', rotate: '0' });
    return { rootNum, rootDict, pages };
  }
}

// ============================================================================
// SAFE INDIRECT REFERENCE SCANNER & RENUMBERER (IGNORES STRINGS & STREAMS)
// ============================================================================
function rewriteRefsInHeader(headerStr, mapRef) {
  const n = headerStr.length;
  let i = 0;
  let out = '';
  while (i < n) {
    const ch = headerStr[i];
    if (ch === '(') {
      const t = readBalancedToken(headerStr, i);
      out += t.token;
      i = t.end;
      continue;
    }
    if (ch === '<' && headerStr[i + 1] !== '<') {
      const end = headerStr.indexOf('>', i + 1);
      if (end === -1) { out += headerStr.slice(i); break; }
      out += headerStr.slice(i, end + 1);
      i = end + 1;
      continue;
    }
    if (ch === '%') {
      let e = i;
      while (e < n && headerStr[e] !== '\n' && headerStr[e] !== '\r') e++;
      out += headerStr.slice(i, e);
      i = e;
      continue;
    }
    // Check boundary before digit
    const prev = i === 0 ? ' ' : headerStr[i - 1];
    if (/\d/.test(ch) && /[\s<>\[\]()/%]/.test(prev)) {
      const m = /^(\d+)\s+(\d+)\s+R(?=$|[\s<>\[\]()/%])/.exec(headerStr.slice(i, i + 32));
      if (m) {
        const mapped = mapRef(Number(m[1]));
        out += `${mapped} 0 R`;
        i += m[0].length;
        continue;
      }
    }
    out += ch;
    i++;
  }
  return out;
}

function collectRefsInHeader(headerStr) {
  const refs = new Set();
  rewriteRefsInHeader(headerStr, (oldNum) => { refs.add(oldNum); return oldNum; });
  return refs;
}

// ============================================================================
// PDF WRITER (COMPILES CLEAN ISO 32000-1 PDF 1.7 WITH XREF TABLE)
// ============================================================================
function serializePdfObjects(objects, rootObjNum, infoObjNum = null) {
  const chunks = [];
  let offset = 0;
  const pushStr = (s) => { const b = latin1ToBytes(s); chunks.push(b); offset += b.length; };
  const pushBytes = (b) => { chunks.push(b); offset += b.length; };

  pushStr('%PDF-1.7\n%\xE2\xE3\xCF\xD3\n');

  const offsets = new Array(objects.length + 1).fill(0);
  for (let i = 0; i < objects.length; i++) {
    const objNum = i + 1;
    const obj = objects[i];
    offsets[objNum] = offset;
    pushStr(`${objNum} 0 obj\n`);
    if (obj.streamBytes) {
      pushStr(obj.headerStr);
      pushStr('\nstream\n');
      pushBytes(obj.streamBytes);
      pushStr('\nendstream\nendobj\n');
    } else {
      pushStr(obj.headerStr);
      pushStr('\nendobj\n');
    }
  }

  const xrefOffset = offset;
  pushStr(`xref\n0 ${objects.length + 1}\n`);
  pushStr('0000000000 65535 f \n');
  for (let i = 1; i <= objects.length; i++) {
    pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  const infoPart = infoObjNum ? ` /Info ${infoObjNum} 0 R` : '';
  pushStr(`trailer\n<< /Size ${objects.length + 1} /Root ${rootObjNum} 0 R${infoPart} >>\nstartxref\n${xrefOffset}\n%%EOF\n`);
  return concatBytes(chunks);
}

// ============================================================================
// PUBLIC API: INSPECT, MERGE & TRANSFORM
// ============================================================================
export async function inspectPdfBytes(bytes) {
  const doc = await new PurePdfDoc(bytes).init();
  const { pages } = await doc.collectPages();
  const meta = { title: '', author: '', subject: '', creator: '', producer: '' };
  const infoRef = parseRef(doc.trailer.get('/Info'));
  if (infoRef) {
    const infoObj = await doc.getObject(infoRef);
    if (infoObj) {
      const id = parseDictEntries(infoObj.headerStr);
      meta.title = decodePdfString(id.get('/Title') || '');
      meta.author = decodePdfString(id.get('/Author') || '');
      meta.subject = decodePdfString(id.get('/Subject') || '');
      meta.creator = decodePdfString(id.get('/Creator') || '');
      meta.producer = decodePdfString(id.get('/Producer') || '');
    }
  }

  const pageSummaries = pages.map((p, idx) => {
    const boxNums = parseArrayTokens(p.inherited.mediaBox).map(Number);
    const width = boxNums.length >= 4 ? Math.abs(boxNums[2] - boxNums[0]) : 595.28;
    const height = boxNums.length >= 4 ? Math.abs(boxNums[3] - boxNums[1]) : 841.89;
    const rotation = ((Number(p.inherited.rotate || 0) % 360) + 360) % 360;
    return { page: idx + 1, width: Math.round(width), height: Math.round(height), rotation };
  });

  return {
    version: doc.version,
    pageCount: pages.length,
    sizeKB: +(doc.bytes.length / 1024).toFixed(1),
    metadata: meta,
    pages: pageSummaries
  };
}

async function compilePageSpecs(specs, { watermark = null, pageNumbers = null, stripMetadata = false, sourceInfo = null } = {}) {
  // Reserve 1 = Catalog, 2 = Pages tree
  const outObjs = [
    { headerStr: '', streamBytes: null }, // #1 Catalog
    { headerStr: '', streamBytes: null }  // #2 Pages
  ];
  const addObj = (headerStr, streamBytes = null) => {
    outObjs.push({ headerStr, streamBytes });
    return outObjs.length;
  };

  // Optional shared overlay resources (Helvetica, Helvetica-Bold, GraphicsState, Prefix "q")
  const needOverlay = Boolean(watermark?.text || pageNumbers);
  let fRegRef = null, fBoldRef = null, gsRef = null, prefixQRef = null;
  if (needOverlay) {
    fRegRef = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
    fBoldRef = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');
    const op = Math.max(0.05, Math.min(0.95, Number(watermark?.opacity ?? 0.24)));
    gsRef = addObj(`<< /Type /ExtGState /ca ${op.toFixed(2)} /CA ${op.toFixed(2)} >>`);
    const qBytes = latin1ToBytes('q\n');
    prefixQRef = addObj(`<< /Length ${qBytes.length} >>`, qBytes);
  }

  const docObjMaps = new Map(); // PurePdfDoc -> Map<oldNum, newNum>

  async function cloneDep(doc, oldNum) {
    let map = docObjMaps.get(doc);
    if (!map) { map = new Map(); docObjMaps.set(doc, map); }
    if (map.has(oldNum)) return map.get(oldNum);

    const obj = await doc.getObject(oldNum);
    if (!obj) {
      const nullRef = addObj('null');
      map.set(oldNum, nullRef);
      return nullRef;
    }

    // Reserve slot before recursing to support cyclic graphs safely
    const newNum = addObj('null');
    map.set(oldNum, newNum);

    // Strip /Parent links if any referenced object happens to contain one
    let headerStr = obj.headerStr;
    if (!obj.isStream && headerStr.startsWith('<<')) {
      const dm = parseDictEntries(headerStr);
      if (dm.has('/Parent')) {
        dm.delete('/Parent');
        headerStr = serializeDict(dm);
      }
    }

    const refs = collectRefsInHeader(headerStr);
    for (const r of refs) await cloneDep(doc, r);

    let rewritten = rewriteRefsInHeader(headerStr, (oldR) => map.get(oldR) || oldR);
    if (obj.isStream) {
      // Ensure /Length is exact numeric byte length (avoids broken indirect lengths)
      const sd = parseDictEntries(rewritten);
      sd.set('/Length', String(obj.streamBytes.length));
      rewritten = serializeDict(sd);
    }

    outObjs[newNum - 1] = { headerStr: rewritten, streamBytes: obj.streamBytes || null };
    return newNum;
  }

  const totalOutPages = specs.length;
  const pageRefs = [];

  for (let pIdx = 0; pIdx < specs.length; pIdx++) {
    const { doc, page, addRotate = 0 } = specs[pIdx];
    const pd = new Map(page.dict);
    pd.set('/Type', '/Page');
    pd.set('/Parent', '2 0 R');
    pd.set('/MediaBox', page.inherited.mediaBox || '[0 0 595.28 841.89]');
    if (page.inherited.cropBox) pd.set('/CropBox', page.inherited.cropBox);
    if (!pd.has('/Resources')) pd.set('/Resources', page.inherited.resources || '<< >>');

    const baseRot = Number(page.inherited.rotate || 0);
    const finalRot = (((baseRot + addRotate) % 360) + 360) % 360;
    if (finalRot !== 0) pd.set('/Rotate', String(finalRot));
    else pd.delete('/Rotate');

    // Clone every dependency of this page (excluding /Parent)
    let map = docObjMaps.get(doc);
    if (!map) { map = new Map(); docObjMaps.set(doc, map); }

    const tempHeader = serializeDict(pd);
    for (const r of collectRefsInHeader(tempHeader)) {
      if (r === 2 && pd.get('/Parent') === '2 0 R') continue;
      await cloneDep(doc, r);
    }

    // Rewrite every entry value except /Parent
    const outPd = new Map();
    for (const [k, v] of pd.entries()) {
      if (k === '/Parent') outPd.set(k, '2 0 R');
      else outPd.set(k, rewriteRefsInHeader(v, (oldR) => map.get(oldR) || oldR));
    }

    if (needOverlay) {
      // Inject Aura fonts & ExtGState into page /Resources
      let resTok = outPd.get('/Resources') || '<< >>';
      let resDict;
      const resRef = parseRef(resTok);
      if (resRef) {
        resDict = parseDictEntries(outObjs[resRef - 1].headerStr);
      } else {
        resDict = parseDictEntries(resTok);
      }

      const mergeSubDict = (key, additions) => {
        const curTok = resDict.get(key);
        let subMap;
        const subRef = parseRef(curTok);
        if (subRef) subMap = parseDictEntries(outObjs[subRef - 1].headerStr);
        else if (curTok && curTok.startsWith('<<')) subMap = parseDictEntries(curTok);
        else subMap = new Map();
        for (const [ak, av] of Object.entries(additions)) subMap.set(ak, av);
        resDict.set(key, serializeDict(subMap));
      };

      mergeSubDict('/Font', { '/AuraF1': `${fRegRef} 0 R`, '/AuraF2': `${fBoldRef} 0 R` });
      mergeSubDict('/ExtGState', { '/AuraGS': `${gsRef} 0 R` });
      outPd.set('/Resources', serializeDict(resDict));

      // Build overlay content stream in upright page coordinates
      const mb = parseArrayTokens(outPd.get('/MediaBox')).map(Number);
      const x0 = mb[0] || 0, y0 = mb[1] || 0;
      const w = Math.abs((mb[2] ?? 595.28) - x0) || 595.28;
      const h = Math.abs((mb[3] ?? 841.89) - y0) || 841.89;

      const ops = ['Q\n']; // close prefix "q" so we start from a clean identity matrix
      if (watermark?.text) {
        const txt = pdfEscapeText(watermark.text);
        const fs = Math.max(14, Math.min(96, Number(watermark.fontSize || 44)));
        const cx = x0 + w * 0.5;
        const cy = y0 + h * 0.5;
        const estW = txt.length * fs * 0.52;
        const rad = Math.PI / 4; // 45 deg diagonal
        const cos = Math.cos(rad).toFixed(4);
        const sin = Math.sin(rad).toFixed(4);
        const tx = (cx - (estW * 0.5) * Math.cos(rad)).toFixed(2);
        const ty = (cy - (estW * 0.5) * Math.sin(rad)).toFixed(2);
        ops.push(
          `q\n/AuraGS gs\n0.82 0.14 0.14 rg\nBT\n/AuraF2 ${fs} Tf\n${cos} ${sin} ${(-Math.sin(rad)).toFixed(4)} ${cos} ${tx} ${ty} Tm\n(${txt}) Tj\nET\nQ\n`
        );
      }

      if (pageNumbers) {
        const nStr = String((Number(pageNumbers.startAt) || 1) + pIdx);
        const label = pdfEscapeText(
          String(pageNumbers.format || 'Page {n} of {total}')
            .replace(/\{n\}/g, nStr)
            .replace(/\{total\}/g, String(totalOutPages))
        );
        const fs = Math.max(8, Math.min(20, Number(pageNumbers.fontSize || 10)));
        const estW = label.length * fs * 0.5;
        const pos = pageNumbers.position || 'bottom-center';
        const px = pos === 'bottom-right' || pos === 'top-right' ? (x0 + w - estW - 28) : (x0 + (w - estW) * 0.5);
        const py = pos === 'top-right' ? (y0 + h - 28) : (y0 + 22);
        ops.push(
          `q\n0.25 0.28 0.34 rg\nBT\n/AuraF1 ${fs} Tf\n1 0 0 1 ${px.toFixed(2)} ${py.toFixed(2)} Tm\n(${label}) Tj\nET\nQ\n`
        );
      }

      const ovBytes = latin1ToBytes(ops.join(''));
      const ovRef = addObj(`<< /Length ${ovBytes.length} >>`, ovBytes);

      const curCont = outPd.get('/Contents');
      let contRefs = [];
      if (curCont) {
        if (curCont.trim().startsWith('[')) contRefs = parseArrayTokens(curCont);
        else contRefs = [curCont.trim()];
      }
      outPd.set('/Contents', `[ ${prefixQRef} 0 R ${contRefs.join(' ')} ${ovRef} 0 R ]`);
    }

    const pageRef = addObj(serializeDict(outPd));
    pageRefs.push(`${pageRef} 0 R`);
  }

  outObjs[1] = {
    headerStr: `<< /Type /Pages /Kids [ ${pageRefs.join(' ')} ] /Count ${pageRefs.length} >>`,
    streamBytes: null
  };
  outObjs[0] = {
    headerStr: '<< /Type /Catalog /Pages 2 0 R >>',
    streamBytes: null
  };

  let infoRef = null;
  if (!stripMetadata && sourceInfo) {
    const infoMap = new Map();
    if (sourceInfo.title) infoMap.set('/Title', `(${pdfEscapeText(sourceInfo.title)})`);
    if (sourceInfo.author) infoMap.set('/Author', `(${pdfEscapeText(sourceInfo.author)})`);
    infoMap.set('/Producer', '(AuraFrame Universe Pure PDF Forge v1.0)');
    if (infoMap.size) infoRef = addObj(serializeDict(infoMap));
  }

  return serializePdfObjects(outObjs, 1, infoRef);
}

export async function mergePdfBytes(pdfByteList) {
  if (!pdfByteList?.length) throw new Error('Select at least 2 PDF files to merge.');
  const specs = [];
  for (const bytes of pdfByteList) {
    const doc = await new PurePdfDoc(bytes).init();
    const { pages } = await doc.collectPages();
    for (const page of pages) specs.push({ doc, page, addRotate: 0 });
  }
  if (!specs.length) throw new Error('No pages found in the uploaded PDFs.');
  return compilePageSpecs(specs, { stripMetadata: true });
}

export async function transformPdfBytes(bytes, {
  pageIndices = null,
  rotations = null,
  watermark = null,
  pageNumbers = null,
  stripMetadata = false
} = {}) {
  const doc = await new PurePdfDoc(bytes).init();
  const { pages } = await doc.collectPages();
  if (!pages.length) throw new Error('PDF contains 0 pages.');

  const selected = (pageIndices && pageIndices.length)
    ? pageIndices.filter((i) => i >= 0 && i < pages.length)
    : pages.map((_, i) => i);
  if (!selected.length) throw new Error('No valid pages selected.');

  const specs = selected.map((srcIdx, outIdx) => {
    let addRotate = 0;
    if (typeof rotations === 'number') addRotate = rotations;
    else if (Array.isArray(rotations)) addRotate = Number(rotations[outIdx] || 0);
    else if (rotations && typeof rotations === 'object') addRotate = Number(rotations[srcIdx] || 0);
    return { doc, page: pages[srcIdx], addRotate };
  });

  return compilePageSpecs(specs, { watermark, pageNumbers, stripMetadata });
}

export function parsePageRangeExpression(expr, maxPages) {
  const raw = String(expr || '').trim();
  if (!raw) return Array.from({ length: maxPages }, (_, i) => i);
  const out = [];
  for (const part of raw.split(',')) {
    const p = part.trim();
    if (!p) continue;
    if (p.includes('-')) {
      const [aStr, bStr] = p.split('-');
      const a = Math.max(1, Math.min(maxPages, Number(aStr) || 1));
      const b = Math.max(1, Math.min(maxPages, Number(bStr) || maxPages));
      const step = a <= b ? 1 : -1;
      for (let n = a; step > 0 ? n <= b : n >= b; n += step) out.push(n - 1);
    } else {
      const n = Number(p);
      if (Number.isInteger(n) && n >= 1 && n <= maxPages) out.push(n - 1);
    }
  }
  return out;
}
