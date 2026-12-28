// AuraFrame Pro — Wave 3 Offline Multi-Language Browser OCR Engine (v19)
// 100% Client-Side: Tesseract.js v5 (Apache-2.0) + PDF.js v4 (Apache-2.0)

const TESSERACT_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
const PDFJS_URL     = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.0.269/build/pdf.min.mjs';
const PDFJS_WKR     = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.0.269/build/pdf.worker.min.mjs';

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

let tessPromise = null;
let pdfJsPromise = null;

export const OCR_LANGUAGES = [
  { code: 'eng',     label: 'English' },
  { code: 'hin+eng', label: 'Hindi + English (हिन्दी)' },
  { code: 'ben+eng', label: 'Bengali + English (বাংলা)' },
  { code: 'tam+eng', label: 'Tamil + English (தமிழ்)' },
  { code: 'tel+eng', label: 'Telugu + English (తెలుగు)' },
  { code: 'mar+eng', label: 'Marathi + English (मराठी)' },
  { code: 'guj+eng', label: 'Gujarati + English (ગુજરાતી)' },
  { code: 'ara+eng', label: 'Arabic + English (العربية)' },
  { code: 'spa',     label: 'Spanish (Español)' },
  { code: 'fra',     label: 'French (Français)' },
  { code: 'deu',     label: 'German (Deutsch)' },
  { code: 'jpn+eng', label: 'Japanese + English (日本語)' },
  { code: 'kor+eng', label: 'Korean + English (한국어)' }
];

function getTesseract(onStatus) {
  if (window.Tesseract) return Promise.resolve(window.Tesseract);
  if (!tessPromise) {
    tessPromise = new Promise((resolve, reject) => {
      if (onStatus) onStatus('Loading on-device OCR engine (Apache-2.0, cached once)...');
      const s = document.createElement('script');
      s.src = TESSERACT_URL;
      s.async = true;
      s.onload = () => (window.Tesseract ? resolve(window.Tesseract) : reject(new Error('Tesseract failed to initialize')));
      s.onerror = () => { tessPromise = null; reject(new Error('Could not load OCR engine')); };
      document.head.appendChild(s);
    });
  }
  return tessPromise;
}

function getPdfJs(onStatus) {
  if (!pdfJsPromise) {
    pdfJsPromise = (async () => {
      if (onStatus) onStatus('Loading offline PDF renderer...');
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

export function decodeImageFile(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not decode image')); };
    img.src = url;
  });
}

// Local shadow-flattening & contrast boost for sharper regional/receipt OCR
export function preprocessForOcrCanvas(sourceCanvasOrImg, enhance = true) {
  const sw = sourceCanvasOrImg.naturalWidth || sourceCanvasOrImg.width;
  const sh = sourceCanvasOrImg.naturalHeight || sourceCanvasOrImg.height;
  const scale = Math.min(1, 2000 / Math.max(sw, sh));
  const w = Math.max(64, Math.round(sw * scale));
  const h = Math.max(64, Math.round(sh * scale));

  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(sourceCanvasOrImg, 0, 0, w, h);
  if (!enhance) return out;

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
    const lum = 0.299 * sd[i] + 0.587 * sd[i + 1] + 0.114 * sd[i + 2];
    const bg  = Math.max(40, 0.299 * id[i] + 0.587 * id[i + 1] + 0.114 * id[i + 2]);
    const norm = clamp((lum / bg) * 246 / 255, 0, 1);
    const stretched = clamp((norm - 0.16) / 0.72, 0, 1);
    const v = Math.round((stretched * stretched * (3 - 2 * stretched)) * 255);
    sd[i] = v; sd[i + 1] = v; sd[i + 2] = v; sd[i + 3] = 255;
  }
  ctx.putImageData(src, 0, 0);
  return out;
}

export async function renderPdfPagesForOcr(file, maxPages = 10, onStatus) {
  const pdfjs = await getPdfJs(onStatus);
  const data = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjs.getDocument({ data }).promise;
  const count = Math.min(pdf.numPages, maxPages);
  const canvases = [];
  for (let i = 1; i <= count; i++) {
    if (onStatus) onStatus(`Rendering PDF page ${i} of ${count} for OCR...`);
    const page = await pdf.getPage(i);
    const vp = page.getViewport({ scale: 2.0 });
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(vp.width));
    c.height = Math.max(1, Math.round(vp.height));
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    canvases.push(c);
  }
  const totalInDoc = pdf.numPages;
  await pdf.destroy();
  return { canvases, totalInDoc, processedCount: count };
}

export async function runBatchOcr(canvases, { lang = 'eng', enhance = true } = {}, onStatus) {
  const Tesseract = await getTesseract(onStatus);
  if (onStatus) onStatus(`Initializing ${lang} language model (cached locally after first run)...`);

  const worker = await Tesseract.createWorker(lang, 1, {
    logger: (m) => {
      if (!onStatus || !m?.status) return;
      const pct = typeof m.progress === 'number' ? ` (${Math.round(m.progress * 100)}%)` : '';
      onStatus(`${m.status}${pct}`);
    }
  });

  const pages = [];
  try {
    for (let i = 0; i < canvases.length; i++) {
      if (onStatus) onStatus(`Reading page ${i + 1} of ${canvases.length} locally...`);
      const prepped = preprocessForOcrCanvas(canvases[i], enhance);
      const res = await worker.recognize(prepped);
      const text = (res?.data?.text || '').trim();
      const conf = Math.round(res?.data?.confidence || 0);
      pages.push({ page: i + 1, text, confidence: conf });
    }
  } finally {
    await worker.terminate();
  }

  const combinedText = pages.length === 1
    ? pages[0].text
    : pages.map((p) => `--- Page ${p.page} ---\n${p.text}`).join('\n\n');
  const avgConfidence = pages.length
    ? Math.round(pages.reduce((s, p) => s + p.confidence, 0) / pages.length)
    : 0;
  const wordCount = combinedText ? combinedText.split(/\s+/).filter(Boolean).length : 0;

  return { pages, combinedText, avgConfidence, wordCount };
}

// Unicode-safe RTF Word Document (opens natively in MS Word, Google Docs & LibreOffice)
export function buildWordRtfBlob(text, title = 'AuraFrame Pro OCR Export') {
  const esc = (str) => {
    let out = '';
    for (const ch of String(str || '')) {
      const code = ch.charCodeAt(0);
      if (ch === '\\' || ch === '{' || ch === '}') out += '\\' + ch;
      else if (ch === '\n') out += '\\par\n';
      else if (ch === '\r') continue;
      else if (code < 128) out += ch;
      else {
        const signed = code > 32767 ? code - 65536 : code;
        out += `\\u${signed}?`;
      }
    }
    return out;
  };
  const body = `{\\rtf1\\ansi\\deff0{\\fonttbl{\\f0 Arial;}}\\uc1\\fs22\n{\\b ${esc(title)}}\\par\\par\n${esc(text)}\n}`;
  return new Blob([body], { type: 'application/rtf;charset=utf-8' });
}

// Structured Receipt & GST Invoice Parser -> Excel UTF-8 BOM CSV
export function parseReceiptToRows(rawText) {
  const lines = String(rawText || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const rows = [];

  const dateMatch = rawText.match(/\b(\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}|\d{4}[\/\-.]\d{1,2}[\/\-.]\d{1,2})\b/);
  const gstMatch  = rawText.match(/\b([0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z])\b/i);
  const invMatch  = rawText.match(/(?:inv(?:oice)?|bill|receipt)\s*(?:no\.?|#|number)?\s*[:\-]?\s*([A-Z0-9\/\-]{3,24})/i);

  if (lines[0]) rows.push(['Merchant / Header', lines[0], '']);
  if (invMatch) rows.push(['Invoice / Bill No', invMatch[1], '']);
  if (dateMatch) rows.push(['Date', dateMatch[1], '']);
  if (gstMatch) rows.push(['GSTIN', gstMatch[1].toUpperCase(), '']);

  const amountRe = /^(.*?)\s+(?:Rs\.?|INR|USD|\$|€|£|₹)?\s*([0-9]{1,3}(?:,[0-9]{2,3})*(?:\.[0-9]{1,2})|[0-9]+\.[0-9]{2}|[0-9]{2,6})\s*$/i;
  for (const line of lines) {
    const m = line.match(amountRe);
    if (m && m[1].trim().length >= 2) {
      const label = m[1].replace(/[:\-]+$/, '').trim();
      const val = m[2].replace(/,/g, '');
      const isTotal = /\b(grand\s*total|net\s*total|total|amount\s*due|payable|subtotal|cgst|sgst|igst|gst|tax)\b/i.test(label);
      rows.push([isTotal ? 'Summary / Tax' : 'Line Item', label, val]);
    }
  }
  if (!rows.length) {
    lines.forEach((l, idx) => rows.push([`Line ${idx + 1}`, l, '']));
  }
  return rows;
}

export function buildCsvBlobFromRows(rows) {
  const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [
    ['Category', 'Description', 'Amount / Value'].map(cell).join(','),
    ...rows.map((r) => r.map(cell).join(','))
  ].join('\r\n');
  // UTF-8 BOM ensures Excel displays Hindi/Bengali/Tamil/Unicode cleanly
  return new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
}
