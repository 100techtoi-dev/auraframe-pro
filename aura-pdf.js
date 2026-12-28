/**
 * AuraFrame Pro — Pure ISO 32000-1 PDF 1.7 Binary Engine (v2.0)
 * Generates clean, zero-metadata, portal-compliant PDF documents natively.
 */
const enc = new TextEncoder();

export function parseJpegHeader(bytes) {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    throw new Error('Invalid JPEG stream for PDF embedding');
  }
  let pos = 2;
  while (pos + 4 < bytes.length) {
    if (bytes[pos] !== 0xff) { pos++; continue; }
    while (pos < bytes.length && bytes[pos] === 0xff) pos++;
    const marker = bytes[pos++];
    if (marker === 0xd9 || marker === 0xda) break;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (pos + 2 > bytes.length) break;
    const segLen = (bytes[pos] << 8) | bytes[pos + 1];
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      const height = (bytes[pos + 3] << 8) | bytes[pos + 4];
      const width = (bytes[pos + 5] << 8) | bytes[pos + 6];
      const components = bytes[pos + 7];
      return { width, height, components };
    }
    pos += segLen;
  }
  throw new Error('JPEG SOF frame dimensions not found');
}

function escapePdfText(str) {
  return String(str || '').replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function concatBytes(chunks) {
  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Uint8Array(total);
  let p = 0;
  for (const c of chunks) { out.set(c, p); p += c.length; }
  return out;
}

/**
 * Builds a valid ISO 32000-1 PDF 1.7 binary from an array of JPEG pages.
 * Each page: { bytes: Uint8Array, pageWidthPt?: 595.28, pageHeightPt?: 841.89, marginPt?: 18, footerText?: '' }
 */
export function buildPdfBytesFromJpegs(pages, options = {}) {
  const defaultW = options.pageWidthPt || 595.28;   // A4 width (pt)
  const defaultH = options.pageHeightPt || 841.89;  // A4 height (pt)
  const defaultMargin = options.marginPt ?? 16;

  // Object map: 1 = Catalog, 2 = Pages, 3 = Type1 Helvetica Font
  // Per page i (0-based): imgObj = 4 + 3*i, contentObj = 5 + 3*i, pageObj = 6 + 3*i
  const objects = [];
  const pageObjIds = [];

  for (let i = 0; i < pages.length; i++) {
    const p = pages[i];
    const jpeg = p.bytes instanceof Uint8Array ? p.bytes : new Uint8Array(p.bytes);
    const info = parseJpegHeader(jpeg);
    const pw = p.pageWidthPt || defaultW;
    const ph = p.pageHeightPt || defaultH;
    const margin = p.marginPt ?? defaultMargin;
    const imgId = 4 + i * 3;
    const contentId = 5 + i * 3;
    const pageId = 6 + i * 3;
    pageObjIds.push(pageId);

    const maxW = Math.max(20, pw - margin * 2);
    const maxH = Math.max(20, ph - margin * 2);
    const scale = Math.min(maxW / info.width, maxH / info.height);
    const drawW = +(info.width * scale).toFixed(2);
    const drawH = +(info.height * scale).toFixed(2);
    const drawX = +((pw - drawW) / 2).toFixed(2);
    const drawY = +((ph - drawH) / 2).toFixed(2);

    const csName = info.components === 1 ? '/DeviceGray' : '/DeviceRGB';
    const imgHeader = enc.encode(
      `<< /Type /XObject /Subtype /Image /Width ${info.width} /Height ${info.height} ` +
      `/ColorSpace ${csName} /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`
    );
    const imgFooter = enc.encode('\nendstream');
    objects.push({ id: imgId, raw: concatBytes([imgHeader, jpeg, imgFooter]) });

    let streamStr = `q\n${drawW} 0 0 ${drawH} ${drawX} ${drawY} cm\n/Im0 Do\nQ\n`;
    if (p.footerText) {
      const txt = escapePdfText(p.footerText);
      streamStr += `BT /F1 9 Tf 0.35 0.35 0.35 rg ${(pw / 2 - txt.length * 2.3).toFixed(1)} 10 Td (${txt}) Tj ET\n`;
    }
    const contentBytes = enc.encode(streamStr);
    const contentObj = concatBytes([
      enc.encode(`<< /Length ${contentBytes.length} >>\nstream\n`),
      contentBytes,
      enc.encode('endstream')
    ]);
    objects.push({ id: contentId, raw: contentObj });

    const pageDict = enc.encode(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw.toFixed(2)} ${ph.toFixed(2)}] ` +
      `/Resources << /XObject << /Im0 ${imgId} 0 R >> /Font << /F1 3 0 R >> >> ` +
      `/Contents ${contentId} 0 R >>`
    );
    objects.push({ id: pageId, raw: pageDict });
  }

  const allObjects = [
    { id: 1, raw: enc.encode('<< /Type /Catalog /Pages 2 0 R >>') },
    { id: 2, raw: enc.encode(`<< /Type /Pages /Count ${pageObjIds.length} /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] >>`) },
    { id: 3, raw: enc.encode('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>') },
    ...objects
  ].sort((a, b) => a.id - b.id);

  // Header + 4 high-bit binary comment bytes per ISO 32000-1 Section 7.5.2
  const chunks = [new Uint8Array([...enc.encode('%PDF-1.7\n%'), 0xe2, 0xe3, 0xcf, 0xd3, 0x0a])];
  let byteOffset = chunks[0].length;
  const offsets = new Map();

  for (const obj of allObjects) {
    offsets.set(obj.id, byteOffset);
    const head = enc.encode(`${obj.id} 0 obj\n`);
    const tail = enc.encode('\nendobj\n');
    chunks.push(head, obj.raw, tail);
    byteOffset += head.length + obj.raw.length + tail.length;
  }

  const xrefOffset = byteOffset;
  const totalEntries = allObjects.length + 1;
  let xref = `xref\n0 ${totalEntries}\n0000000000 65535 f \r\n`;
  for (let id = 1; id <= allObjects.length; id++) {
    xref += `${String(offsets.get(id)).padStart(10, '0')} 00000 n \r\n`;
  }
  const trailer = `trailer\n<< /Size ${totalEntries} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  chunks.push(enc.encode(xref + trailer));
  return concatBytes(chunks);
}

export function buildPdfBlobFromJpegs(pages, options = {}) {
  return new Blob([buildPdfBytesFromJpegs(pages, options)], { type: 'application/pdf' });
}

function canvasToJpegBytes(canvas, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(async (blob) => {
      if (!blob) return reject(new Error('Canvas JPEG encode failed'));
      resolve(new Uint8Array(await blob.arrayBuffer()));
    }, 'image/jpeg', quality);
  });
}

function resizeCanvas(src, maxEdge) {
  const ratio = Math.min(1, maxEdge / Math.max(src.width, src.height));
  const w = Math.max(120, Math.round(src.width * ratio));
  const h = Math.max(120, Math.round(src.height * ratio));
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, w, h);
  return out;
}

/**
 * Deterministic binary-search Exact-KB PDF generator from browser canvases.
 */
export async function buildExactKBPdfBlobFromCanvases(canvases, { targetKB = 200, maxEdgeStart = 1400, pageNumbers = false } = {}, onStatus) {
  const maxBytes = Math.max(25, targetKB) * 1024;
  const edges = [maxEdgeStart, 1180, 960, 780, 620, 480];
  let bestBytes = null;

  for (const edge of edges) {
    const scaled = canvases.map((c) => resizeCanvas(c, edge));
    let lo = 0.24, hi = 0.90;
    let edgeBest = null;

    for (let step = 0; step < 6; step++) {
      const q = (lo + hi) / 2;
      if (onStatus) onStatus(`Compiling native PDF (${edge}px, Q${Math.round(q * 100)}%)...`);
      const pages = [];
      for (let i = 0; i < scaled.length; i++) {
        const bytes = await canvasToJpegBytes(scaled[i], q);
        pages.push({
          bytes,
          footerText: pageNumbers ? `Page ${i + 1} of ${scaled.length}` : ''
        });
      }
      const pdfBytes = buildPdfBytesFromJpegs(pages);
      if (pdfBytes.length <= maxBytes) {
        edgeBest = pdfBytes;
        lo = q;
      } else {
        hi = q;
      }
      bestBytes = edgeBest || pdfBytes;
    }
    if (edgeBest && edgeBest.length <= maxBytes) {
      return new Blob([edgeBest], { type: 'application/pdf' });
    }
  }
  return new Blob([bestBytes], { type: 'application/pdf' });
}
