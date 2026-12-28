// AuraFrame Pro — Wave 2 Offline PDF, Document & Privacy Engine (v18)
// 100% Client-Side: pdf-lib 1.17.1 (MIT) + pdfjs-dist 4.0.269 (Apache-2.0) + JSZip 3.10.2 (MIT)

const PDFLIB_URL = 'https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js';
const JSZIP_URL  = 'https://cdn.jsdelivr.net/npm/jszip@3.10.2/dist/jszip.min.js';
const PDFJS_URL  = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.0.269/build/pdf.min.mjs';
const PDFJS_WKR  = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.0.269/build/pdf.worker.min.mjs';

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

let pdfLibPromise = null;
let jsZipPromise = null;
let pdfJsPromise = null;

function loadScript(src, globalName, label, onStatus) {
  if (window[globalName]) return Promise.resolve(window[globalName]);
  return new Promise((resolve, reject) => {
    if (onStatus) onStatus(`Loading ${label} (cached once on your device)...`);
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.onload = () => (window[globalName] ? resolve(window[globalName]) : reject(new Error(`${label} failed to initialize`)));
    s.onerror = () => reject(new Error(`Could not load ${label}`));
    document.head.appendChild(s);
  });
}

export function getPdfLib(onStatus) {
  if (!pdfLibPromise) {
    pdfLibPromise = loadScript(PDFLIB_URL, 'PDFLib', 'offline PDF engine', onStatus).catch((e) => {
      pdfLibPromise = null;
      throw e;
    });
  }
  return pdfLibPromise;
}

export function getJSZip(onStatus) {
  if (!jsZipPromise) {
    jsZipPromise = loadScript(JSZIP_URL, 'JSZip', 'offline ZIP engine', onStatus).catch((e) => {
      jsZipPromise = null;
      throw e;
    });
  }
  return jsZipPromise;
}

export function getPdfJs(onStatus) {
  if (!pdfJsPromise) {
    pdfJsPromise = (async () => {
      if (onStatus) onStatus('Loading PDF renderer (Apache-2.0, cached once)...');
      const mod = await import(PDFJS_URL);
      mod.GlobalWorkerOptions.workerSrc = PDFJS_WKR;
      return mod;
    })().catch((e) => {
      pdfJsPromise = null;
      throw e;
    });
  }
  return pdfJsPromise;
}

export function hexToPdfRgb(PDFLib, hex = '#dc2626') {
  const clean = String(hex).replace('#', '');
  const n = parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16);
  if (Number.isNaN(n)) return PDFLib.rgb(0.86, 0.15, 0.15);
  return PDFLib.rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

export function parsePageRanges(rangeStr, totalPages) {
  const txt = String(rangeStr || '').trim();
  if (!txt) return Array.from({ length: totalPages }, (_, i) => i);
  const picked = new Set();
  for (const part of txt.split(',')) {
    const p = part.trim();
    if (!p) continue;
    if (p.includes('-')) {
      const [aRaw, bRaw] = p.split('-');
      const a = clamp(parseInt(aRaw, 10) || 1, 1, totalPages);
      const b = clamp(parseInt(bRaw, 10) || totalPages, 1, totalPages);
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      for (let i = lo; i <= hi; i++) picked.add(i - 1);
    } else {
      const n = parseInt(p, 10);
      if (n >= 1 && n <= totalPages) picked.add(n - 1);
    }
  }
  return [...picked].sort((a, b) => a - b);
}

export async function inspectPdfFile(file, onStatus) {
  const PDFLib = await getPdfLib(onStatus);
  const bytes = await file.arrayBuffer();
  const doc = await PDFLib.PDFDocument.load(bytes, { ignoreEncryption: true });
  return {
    pageCount: doc.getPageCount(),
    sizeKB: +(file.size / 1024).toFixed(1),
    title: doc.getTitle() || '',
    author: doc.getAuthor() || '',
    subject: doc.getSubject() || '',
    creator: doc.getCreator() || '',
    producer: doc.getProducer() || '',
    keywords: doc.getKeywords() || ''
  };
}

export async function mergePdfFiles(files, onStatus) {
  const PDFLib = await getPdfLib(onStatus);
  const outDoc = await PDFLib.PDFDocument.create();
  let totalPages = 0;
  for (let i = 0; i < files.length; i++) {
    if (onStatus) onStatus(`Merging PDF ${i + 1} of ${files.length}...`);
    const bytes = await files[i].arrayBuffer();
    const src = await PDFLib.PDFDocument.load(bytes, { ignoreEncryption: true });
    const pages = await outDoc.copyPages(src, src.getPageIndices());
    pages.forEach((p) => outDoc.addPage(p));
    totalPages += pages.length;
  }
  const saved = await outDoc.save({ useObjectStreams: true });
  const blob = new Blob([saved], { type: 'application/pdf' });
  return { blob, kb: +(blob.size / 1024).toFixed(1), pages: totalPages };
}

export async function extractPdfPages(file, rangeStr, onStatus) {
  const PDFLib = await getPdfLib(onStatus);
  if (onStatus) onStatus('Extracting selected pages locally...');
  const src = await PDFLib.PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
  const indices = parsePageRanges(rangeStr, src.getPageCount());
  if (!indices.length) throw new Error(`Enter valid page numbers between 1 and ${src.getPageCount()}.`);
  const outDoc = await PDFLib.PDFDocument.create();
  const copied = await outDoc.copyPages(src, indices);
  copied.forEach((p) => outDoc.addPage(p));
  const saved = await outDoc.save({ useObjectStreams: true });
  const blob = new Blob([saved], { type: 'application/pdf' });
  return { blob, kb: +(blob.size / 1024).toFixed(1), pages: indices.length };
}

export async function splitAllPdfPagesToZip(file, onStatus) {
  const [PDFLib, JSZip] = await Promise.all([getPdfLib(onStatus), getJSZip(onStatus)]);
  const src = await PDFLib.PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
  const total = src.getPageCount();
  const zip = new JSZip();
  for (let i = 0; i < total; i++) {
    if (onStatus) onStatus(`Splitting page ${i + 1} of ${total}...`);
    const single = await PDFLib.PDFDocument.create();
    const [copied] = await single.copyPages(src, [i]);
    single.addPage(copied);
    const bytes = await single.save({ useObjectStreams: true });
    zip.file(`page-${String(i + 1).padStart(3, '0')}.pdf`, bytes);
  }
  if (onStatus) onStatus('Packing individual PDFs into ZIP...');
  const blob = await zip.generateAsync({ type: 'blob' });
  return { blob, kb: +(blob.size / 1024).toFixed(1), pages: total };
}

export async function rotatePdfPages(file, angleDeg = 90, rangeStr = '', onStatus) {
  const PDFLib = await getPdfLib(onStatus);
  if (onStatus) onStatus('Rotating PDF pages locally...');
  const doc = await PDFLib.PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
  const indices = parsePageRanges(rangeStr, doc.getPageCount());
  const pages = doc.getPages();
  indices.forEach((idx) => {
    const p = pages[idx];
    const cur = p.getRotation().angle || 0;
    p.setRotation(PDFLib.degrees((cur + angleDeg + 360) % 360));
  });
  const saved = await doc.save({ useObjectStreams: true });
  const blob = new Blob([saved], { type: 'application/pdf' });
  return { blob, kb: +(blob.size / 1024).toFixed(1), pages: indices.length };
}

export async function addPdfPageNumbers(file, { position = 'bottom-center', format = 'page_of', fontSize = 11 } = {}, onStatus) {
  const PDFLib = await getPdfLib(onStatus);
  if (onStatus) onStatus('Stamping page numbers locally...');
  const doc = await PDFLib.PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
  const font = await doc.embedFont(PDFLib.StandardFonts.Helvetica);
  const pages = doc.getPages();
  const total = pages.length;
  const fs = clamp(Number(fontSize) || 11, 8, 24);

  pages.forEach((page, i) => {
    const { width, height } = page.getSize();
    const num = i + 1;
    const label = format === 'slash' ? `${num} / ${total}` : format === 'plain' ? `${num}` : `Page ${num} of ${total}`;
    const textW = font.widthOfTextAtSize(label, fs);
    let x = (width - textW) * 0.5;
    let y = 18;
    if (position === 'bottom-right') { x = width - textW - 26; y = 18; }
    else if (position === 'top-right') { x = width - textW - 26; y = height - 26; }
    else if (position === 'top-center') { x = (width - textW) * 0.5; y = height - 26; }

    page.drawText(label, { x, y, size: fs, font, color: PDFLib.rgb(0.18, 0.22, 0.30) });
  });

  const saved = await doc.save({ useObjectStreams: true });
  const blob = new Blob([saved], { type: 'application/pdf' });
  return { blob, kb: +(blob.size / 1024).toFixed(1), pages: total };
}

export async function stripPdfMetadata(file, onStatus) {
  const PDFLib = await getPdfLib(onStatus);
  if (onStatus) onStatus('Wiping hidden PDF metadata & author history...');
  const src = await PDFLib.PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
  // Copy pages into a fresh document to drop stale XMP/Info streams completely
  const clean = await PDFLib.PDFDocument.create();
  const copied = await clean.copyPages(src, src.getPageIndices());
  copied.forEach((p) => clean.addPage(p));
  clean.setTitle('');
  clean.setAuthor('');
  clean.setSubject('');
  clean.setKeywords([]);
  clean.setCreator('');
  clean.setProducer('');
  const saved = await clean.save({ useObjectStreams: true });
  const blob = new Blob([saved], { type: 'application/pdf' });
  return { blob, kb: +(blob.size / 1024).toFixed(1), pages: copied.length };
}

export async function watermarkPdfFile(file, { text = 'CONFIDENTIAL', opacity = 0.24, fontSize = 38, colorHex = '#dc2626' } = {}, onStatus) {
  const PDFLib = await getPdfLib(onStatus);
  if (onStatus) onStatus('Stamping diagonal watermark across all pages...');
  const doc = await PDFLib.PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
  const font = await doc.embedFont(PDFLib.StandardFonts.HelveticaBold);
  const label = String(text || 'CONFIDENTIAL').trim().slice(0, 60);
  const color = hexToPdfRgb(PDFLib, colorHex);
  const alpha = clamp(Number(opacity) || 0.24, 0.06, 0.75);
  const pages = doc.getPages();

  pages.forEach((page) => {
    const { width, height } = page.getSize();
    let fs = clamp(Number(fontSize) || 38, 12, 84);
    while (font.widthOfTextAtSize(label, fs) > width * 0.88 && fs > 12) fs -= 2;
    const tw = font.widthOfTextAtSize(label, fs);
    const angle = Math.PI / 4;
    const cx = width * 0.5;
    const cy = height * 0.5;
    const x = cx - (tw * 0.5) * Math.cos(angle);
    const y = cy - (tw * 0.5) * Math.sin(angle);
    page.drawText(label, {
      x, y, size: fs, font, color, opacity: alpha, rotate: PDFLib.degrees(45)
    });
  });

  const saved = await doc.save({ useObjectStreams: true });
  const blob = new Blob([saved], { type: 'application/pdf' });
  return { blob, kb: +(blob.size / 1024).toFixed(1), pages: pages.length };
}

export async function renderPdfPageToCanvas(file, pageNum = 1, scale = 1.5, onStatus) {
  const pdfjs = await getPdfJs(onStatus);
  const data = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjs.getDocument({ data }).promise;
  const clampedPage = clamp(pageNum, 1, pdf.numPages);
  const page = await pdf.getPage(clampedPage);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport }).promise;
  const numPages = pdf.numPages;
  await pdf.destroy();
  return { canvas, numPages, pageNum: clampedPage };
}

function canvasToBlob(canvas, mime = 'image/jpeg', q = 0.85) {
  return new Promise((resolve) => canvas.toBlob(resolve, mime, q));
}

function applyGrayscaleToCanvas(canvas) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const l = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
    d[i] = l; d[i + 1] = l; d[i + 2] = l;
  }
  ctx.putImageData(img, 0, 0);
}

export async function compressPdfToExactKB(file, { targetKB = 200, grayscale = false } = {}, onStatus) {
  const [pdfjs, PDFLib] = await Promise.all([getPdfJs(onStatus), getPdfLib(onStatus)]);
  const maxBytes = Math.max(20, Number(targetKB) || 200) * 1024;
  const data = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjs.getDocument({ data }).promise;
  const total = pdf.numPages;

  async function renderAll(renderScale) {
    const list = [];
    for (let i = 1; i <= total; i++) {
      if (onStatus) onStatus(`Rendering page ${i} of ${total} (${Math.round(renderScale * 72)} DPI)...`);
      const page = await pdf.getPage(i);
      const origVp = page.getViewport({ scale: 1.0 });
      const vp = page.getViewport({ scale: renderScale });
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(vp.width));
      c.height = Math.max(1, Math.round(vp.height));
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, c.width, c.height);
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      if (grayscale) applyGrayscaleToCanvas(c);
      list.push({ canvas: c, ptW: origVp.width, ptH: origVp.height });
    }
    return list;
  }

  async function packPages(rendered, q) {
    const outDoc = await PDFLib.PDFDocument.create();
    for (const r of rendered) {
      const jpgBlob = await canvasToBlob(r.canvas, 'image/jpeg', q);
      const emb = await outDoc.embedJpg(new Uint8Array(await jpgBlob.arrayBuffer()));
      const p = outDoc.addPage([r.ptW, r.ptH]);
      p.drawImage(emb, { x: 0, y: 0, width: r.ptW, height: r.ptH });
    }
    const bytes = await outDoc.save({ useObjectStreams: true });
    return new Blob([bytes], { type: 'application/pdf' });
  }

  let scale = total <= 2 ? 1.55 : total <= 5 ? 1.25 : 0.95;
  let rendered = await renderAll(scale);

  if (onStatus) onStatus(`Binary-searching optimal quality under ${targetKB} KB...`);
  let bestBlob = await packPages(rendered, 0.82);

  if (bestBlob.size > maxBytes) {
    let lowProbe = await packPages(rendered, 0.20);
    // Step down DPI up to twice if multi-page doc still exceeds tight target (e.g. 100 KB)
    let rounds = 0;
    while (lowProbe.size > maxBytes && scale > 0.52 && rounds < 2) {
      rounds++;
      scale = Math.max(0.50, +(scale * 0.68).toFixed(2));
      rendered = await renderAll(scale);
      lowProbe = await packPages(rendered, 0.20);
    }

    let lo = 0.14;
    let hi = 0.85;
    bestBlob = null;
    for (let step = 0; step < 6; step++) {
      const mid = (lo + hi) * 0.5;
      const probe = await packPages(rendered, mid);
      if (probe.size <= maxBytes) {
        bestBlob = probe;
        lo = mid;
      } else {
        hi = mid;
      }
    }
    if (!bestBlob) bestBlob = await packPages(rendered, 0.12);
  }

  await pdf.destroy();
  return {
    blob: bestBlob,
    kb: +(bestBlob.size / 1024).toFixed(1),
    origKB: +(file.size / 1024).toFixed(1),
    pages: total,
    hitTarget: bestBlob.size <= maxBytes,
    previewCanvas: rendered[0].canvas
  };
}

export async function pdfToImagesZip(file, { format = 'jpeg', scale = 2.0 } = {}, onStatus) {
  const [pdfjs, JSZip] = await Promise.all([getPdfJs(onStatus), getJSZip(onStatus)]);
  const data = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjs.getDocument({ data }).promise;
  const total = pdf.numPages;
  const zip = new JSZip();
  const mime = format === 'png' ? 'image/png' : 'image/jpeg';
  const ext = format === 'png' ? 'png' : 'jpg';
  let firstCanvas = null;

  for (let i = 1; i <= total; i++) {
    if (onStatus) onStatus(`Converting page ${i} of ${total} to ${ext.toUpperCase()}...`);
    const page = await pdf.getPage(i);
    const vp = page.getViewport({ scale });
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(vp.width));
    c.height = Math.max(1, Math.round(vp.height));
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    if (i === 1) firstCanvas = c;
    const blob = await canvasToBlob(c, mime, 0.94);
    zip.file(`page-${String(i).padStart(3, '0')}.${ext}`, blob);
  }
  await pdf.destroy();

  if (onStatus) onStatus(`Packing ${total} ${ext.toUpperCase()} images into ZIP...`);
  const zipBlob = await zip.generateAsync({ type: 'blob' });
  return {
    blob: zipBlob,
    kb: +(zipBlob.size / 1024).toFixed(1),
    pages: total,
    previewCanvas: firstCanvas
  };
}

export async function exportFlattenedRedactedPdf(file, redactionsByPage, onStatus) {
  const [pdfjs, PDFLib] = await Promise.all([getPdfJs(onStatus), getPdfLib(onStatus)]);
  const data = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjs.getDocument({ data }).promise;
  const total = pdf.numPages;
  const outDoc = await PDFLib.PDFDocument.create();

  for (let i = 1; i <= total; i++) {
    if (onStatus) onStatus(`Flattening & permanently redacting page ${i} of ${total}...`);
    const page = await pdf.getPage(i);
    const origVp = page.getViewport({ scale: 1.0 });
    const vp = page.getViewport({ scale: 2.0 });
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(vp.width));
    c.height = Math.max(1, Math.round(vp.height));
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;

    const boxes = redactionsByPage[i] || [];
    ctx.fillStyle = '#000000';
    for (const b of boxes) {
      ctx.fillRect(b.x * c.width, b.y * c.height, b.w * c.width, b.h * c.height);
    }

    const jpgBlob = await canvasToBlob(c, 'image/jpeg', 0.91);
    const emb = await outDoc.embedJpg(new Uint8Array(await jpgBlob.arrayBuffer()));
    const outPage = outDoc.addPage([origVp.width, origVp.height]);
    outPage.drawImage(emb, { x: 0, y: 0, width: origVp.width, height: origVp.height });
  }
  await pdf.destroy();

  const saved = await outDoc.save({ useObjectStreams: true });
  const blob = new Blob([saved], { type: 'application/pdf' });
  return { blob, kb: +(blob.size / 1024).toFixed(1), pages: total };
}

// ==========================================
// PRIVACY & INDIAN KYC IMAGE UTILITIES (ZERO UPLOAD)
// ==========================================
export function cleanShadowDocument(img, maxEdge = 1600) {
  const scale = Math.min(1, maxEdge / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(64, Math.round(img.naturalWidth * scale));
  const h = Math.max(64, Math.round(img.naturalHeight * scale));
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);

  const iw = clamp(Math.round(w / 28), 16, 48);
  const ih = clamp(Math.round(h / 28), 16, 48);
  const small = document.createElement('canvas');
  small.width = iw; small.height = ih;
  small.getContext('2d').drawImage(out, 0, 0, iw, ih);

  const illC = document.createElement('canvas');
  illC.width = w; illC.height = h;
  const ictx = illC.getContext('2d', { willReadFrequently: true });
  ictx.imageSmoothingEnabled = true;
  ictx.drawImage(small, 0, 0, w, h);

  const src = ctx.getImageData(0, 0, w, h);
  const ill = ictx.getImageData(0, 0, w, h);
  const sd = src.data;
  const id = ill.data;
  for (let i = 0; i < sd.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      const n = (sd[i + c] / Math.max(44, id[i + c])) * 246;
      const t = clamp((n / 255 - 0.05) / 0.90, 0, 1);
      sd[i + c] = Math.round((t * t * (3 - 2 * t) * 0.36 + t * 0.64) * 255);
    }
  }
  ctx.putImageData(src, 0, 0);
  return out;
}

export async function stripImageExif(img, { format = 'jpeg', quality = 0.95 } = {}) {
  const c = document.createElement('canvas');
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const ctx = c.getContext('2d');
  if (format !== 'png') {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, c.width, c.height);
  }
  ctx.drawImage(img, 0, 0);
  const mime = format === 'png' ? 'image/png' : format === 'webp' ? 'image/webp' : 'image/jpeg';
  const ext = format === 'png' ? 'png' : format === 'webp' ? 'webp' : 'jpg';
  const blob = await canvasToBlob(c, mime, quality);
  return { blob, canvas: c, kb: +(blob.size / 1024).toFixed(1), width: c.width, height: c.height, ext };
}

export function renderKycWatermarkImage(img, { text = 'FOR KYC VERIFICATION ONLY', dateStr = '', opacity = 0.34, colorHex = '#dc2626', cleanScan = false } = {}) {
  const base = cleanScan ? cleanShadowDocument(img, 1800) : (() => {
    const scale = Math.min(1, 1800 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(64, Math.round(img.naturalWidth * scale));
    c.height = Math.max(64, Math.round(img.naturalHeight * scale));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c;
  })();

  const ctx = base.getContext('2d');
  const w = base.width;
  const h = base.height;
  const fullLabel = [String(text || 'FOR KYC ONLY').trim(), String(dateStr || '').trim()].filter(Boolean).join(' • ');

  ctx.save();
  ctx.globalAlpha = clamp(Number(opacity) || 0.34, 0.1, 0.8);
  ctx.fillStyle = colorHex || '#dc2626';
  ctx.translate(w * 0.5, h * 0.5);
  ctx.rotate(-Math.PI / 6);
  const fs = Math.max(16, Math.round(Math.min(w, h) * 0.042));
  ctx.font = `700 ${fs}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = 'center';
  const stepX = Math.max(fs * 14, ctx.measureText(fullLabel).width + fs * 3);
  const stepY = fs * 4.2;
  for (let y = -h * 1.2; y <= h * 1.2; y += stepY) {
    for (let x = -w * 1.2; x <= w * 1.2; x += stepX) {
      ctx.fillText(fullLabel, x, y);
    }
  }
  ctx.restore();
  return base;
}

export function renderRedactedImageCanvas(img, boxes = [], { cleanScan = false, fillColor = '#000000', kycText = '' } = {}) {
  const base = cleanScan ? cleanShadowDocument(img, 1600) : (() => {
    const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(64, Math.round(img.naturalWidth * scale));
    c.height = Math.max(64, Math.round(img.naturalHeight * scale));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c;
  })();

  const ctx = base.getContext('2d');
  ctx.fillStyle = fillColor;
  for (const b of boxes) {
    ctx.fillRect(b.x * base.width, b.y * base.height, b.w * base.width, b.h * base.height);
  }
  if (kycText && kycText.trim()) {
    ctx.save();
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = '#dc2626';
    ctx.translate(base.width * 0.5, base.height * 0.5);
    ctx.rotate(-Math.PI / 6);
    const fs = Math.max(16, Math.round(Math.min(base.width, base.height) * 0.045));
    ctx.font = `700 ${fs}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(kycText.trim(), 0, 0);
    ctx.restore();
  }
  return base;
}

export async function renderAadhaarFrontBackA4(frontImg, backImg, { cleanScan = true, kycText = '', targetKB = 195, outputType = 'pdf' } = {}, onStatus) {
  // Crisp A4 portrait canvas (1240×1754 px @ 150 DPI)
  const a4 = document.createElement('canvas');
  a4.width = 1240;
  a4.height = 1754;
  const ctx = a4.getContext('2d');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, a4.width, a4.height);

  const cards = [frontImg, backImg].filter(Boolean);
  const slotW = 1040;
  const slotH = 680;
  const ys = [130, 930];

  cards.forEach((im, idx) => {
    const src = cleanScan ? cleanShadowDocument(im, 1400) : im;
    const sw = src.width || src.naturalWidth;
    const sh = src.height || src.naturalHeight;
    const fit = Math.min(slotW / sw, slotH / sh);
    const dw = Math.round(sw * fit);
    const dh = Math.round(sh * fit);
    const dx = Math.round((a4.width - dw) * 0.5);
    const dy = Math.round(ys[idx] + (slotH - dh) * 0.5);

    ctx.drawImage(src, dx, dy, dw, dh);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.strokeRect(dx, dy, dw, dh);
  });

  if (kycText && kycText.trim()) {
    ctx.save();
    ctx.globalAlpha = 0.25;
    ctx.fillStyle = '#dc2626';
    ctx.translate(a4.width * 0.5, a4.height * 0.5);
    ctx.rotate(-Math.PI / 5);
    ctx.font = '700 44px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(kycText.trim(), 0, -240);
    ctx.fillText(kycText.trim(), 0, 260);
    ctx.restore();
  }

  const maxBytes = Math.max(30, Number(targetKB) || 195) * 1024;
  if (outputType === 'jpg') {
    let lo = 0.14, hi = 0.94, best = await canvasToBlob(a4, 'image/jpeg', 0.94);
    if (best.size > maxBytes) {
      best = null;
      for (let s = 0; s < 7; s++) {
        const mid = (lo + hi) * 0.5;
        const b = await canvasToBlob(a4, 'image/jpeg', mid);
        if (b.size <= maxBytes) { best = b; lo = mid; } else { hi = mid; }
      }
      if (!best) best = await canvasToBlob(a4, 'image/jpeg', 0.12);
    }
    return { blob: best, kb: +(best.size / 1024).toFixed(1), canvas: a4, ext: 'jpg' };
  }

  const PDFLib = await getPdfLib(onStatus);
  async function makeA4Pdf(q) {
    const doc = await PDFLib.PDFDocument.create();
    const jpg = await canvasToBlob(a4, 'image/jpeg', q);
    const emb = await doc.embedJpg(new Uint8Array(await jpg.arrayBuffer()));
    const p = doc.addPage([595.28, 841.89]);
    p.drawImage(emb, { x: 0, y: 0, width: 595.28, height: 841.89 });
    const bytes = await doc.save({ useObjectStreams: true });
    return new Blob([bytes], { type: 'application/pdf' });
  }

  let best = await makeA4Pdf(0.88);
  if (best.size > maxBytes) {
    let lo = 0.14, hi = 0.86;
    best = null;
    for (let s = 0; s < 6; s++) {
      const mid = (lo + hi) * 0.5;
      const b = await makeA4Pdf(mid);
      if (b.size <= maxBytes) { best = b; lo = mid; } else { hi = mid; }
    }
    if (!best) best = await makeA4Pdf(0.12);
  }
  return { blob: best, kb: +(best.size / 1024).toFixed(1), canvas: a4, ext: 'pdf' };
}

export function bakePreviewWatermark(ctx, w, h, label = 'AURAFRAME PRO • PREVIEW • ₹1 CLEAN UNLOCK') {
  ctx.save();
  ctx.translate(w * 0.5, h * 0.5);
  ctx.rotate(-Math.PI / 6);
  const fs = Math.max(13, Math.round(Math.min(w, h) * 0.04));
  ctx.font = `700 ${fs}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  const stepX = fs * 19;
  const stepY = fs * 4;
  for (let y = -h * 1.2; y <= h * 1.2; y += stepY) {
    for (let x = -w * 1.3; x <= w * 1.3; x += stepX) {
      ctx.fillStyle = 'rgba(0,0,0,0.20)';
      ctx.fillText(label, x + 1, y + 1);
      ctx.fillStyle = 'rgba(255,255,255,0.36)';
      ctx.fillText(label, x, y);
    }
  }
  ctx.restore();
}
