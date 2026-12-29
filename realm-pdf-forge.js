/**
 * AuraFrame Universe — Realm 2: Pure Offline Binary PDF Forge UI Controller
 * Powered by web/aura-pdf-forge.js (ISO 32000-1). Zero third-party libraries.
 */
import { AuraBus, sendTelemetryEvent } from './aura-bus.js';
import {
  inspectPdfBytes,
  mergePdfBytes,
  transformPdfBytes,
  parsePageRangeExpression
} from './aura-pdf-forge.js';

const API_BASE = 'https://auraframe-pro-api-production.up.railway.app';
const CFG = window.__AF_REALM2_CONFIG__ || { tab: 'merge' };
const $ = (id) => document.getElementById(id);

AuraBus.registerAddon({ id: 'realm-pdf-forge', version: '1.0.0', gate: 'native_pdf_writer' });
AuraBus.syncGates(API_BASE);
sendTelemetryEvent(API_BASE, 'page_view', `r2:${CFG.tab}`);

function esc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function toast(msg) {
  const el = $('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), 3400);
}

function downloadPdf(bytes, filename) {
  const blob = new Blob([bytes], { type: 'application/pdf' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

// ============================================================================
// STATE
// ============================================================================
let mergeQueue = [];          // [{ name, bytes, pageCount, sizeKB }]
let singleName = '';
let singleBytes = null;
let singleInfo = null;
let pageRotations = {};       // { pageIndexZeroBased: degrees }

// ============================================================================
// TABS
// ============================================================================
function activateTab(tabId) {
  document.querySelectorAll('[data-pdf-tab]').forEach((b) => b.classList.toggle('active', b.dataset.pdfTab === tabId));
  document.querySelectorAll('[data-pdf-panel]').forEach((p) => { p.style.display = p.dataset.pdfPanel === tabId ? 'block' : 'none'; });
  if (tabId !== 'merge' && singleInfo) syncSingleUi();
}

document.querySelectorAll('[data-pdf-tab]').forEach((b) => b.addEventListener('click', () => activateTab(b.dataset.pdfTab)));

// ============================================================================
// 1. MERGE PDF QUEUE
// ============================================================================
function renderMergeQueue() {
  const list = $('mergeList');
  const summary = $('mergeSummary');
  if (!list) return;
  if (!mergeQueue.length) {
    list.innerHTML = '<div class="sub">No PDFs added yet. Select 2 or more PDF files above to combine them in exact order.</div>';
    if (summary) summary.textContent = '0 files queued';
    return;
  }
  const totalPages = mergeQueue.reduce((s, f) => s + f.pageCount, 0);
  const totalKB = mergeQueue.reduce((s, f) => s + f.sizeKB, 0).toFixed(1);
  if (summary) summary.textContent = `${mergeQueue.length} files | ${totalPages} total pages | ${totalKB} KB`;

  list.innerHTML = mergeQueue.map((item, idx) => `
    <div class="pf-qrow">
      <div>
        <span class="pf-badge">#${idx + 1}</span>
        <strong>${esc(item.name)}</strong>
        <span class="sub" style="margin-left:8px">${item.pageCount}p | ${item.sizeKB} KB</span>
      </div>
      <div class="pf-qacts">
        <button class="btn pf-mini" data-m-up="${idx}" type="button" ${idx === 0 ? 'disabled' : ''}>Up</button>
        <button class="btn pf-mini" data-m-dn="${idx}" type="button" ${idx === mergeQueue.length - 1 ? 'disabled' : ''}>Down</button>
        <button class="btn pf-mini" data-m-rm="${idx}" type="button">Remove</button>
      </div>
    </div>
  `).join('');

  list.querySelectorAll('[data-m-up]').forEach((b) => b.addEventListener('click', () => {
    const i = Number(b.dataset.mUp);
    if (i > 0) { [mergeQueue[i - 1], mergeQueue[i]] = [mergeQueue[i], mergeQueue[i - 1]]; renderMergeQueue(); }
  }));
  list.querySelectorAll('[data-m-dn]').forEach((b) => b.addEventListener('click', () => {
    const i = Number(b.dataset.mDn);
    if (i < mergeQueue.length - 1) { [mergeQueue[i + 1], mergeQueue[i]] = [mergeQueue[i], mergeQueue[i + 1]]; renderMergeQueue(); }
  }));
  list.querySelectorAll('[data-m-rm]').forEach((b) => b.addEventListener('click', () => {
    mergeQueue.splice(Number(b.dataset.mRm), 1);
    renderMergeQueue();
  }));
}

$('mergeFileInput')?.addEventListener('change', async (e) => {
  const files = Array.from(e.target.files || []);
  for (const f of files) {
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      const info = await inspectPdfBytes(bytes);
      mergeQueue.push({ name: f.name, bytes, pageCount: info.pageCount, sizeKB: info.sizeKB });
    } catch (err) {
      toast(`${f.name}: ${err.message}`);
    }
  }
  e.target.value = '';
  renderMergeQueue();
});

$('mergeClearBtn')?.addEventListener('click', () => { mergeQueue = []; renderMergeQueue(); });

$('mergeRunBtn')?.addEventListener('click', async () => {
  if (mergeQueue.length < 2) return toast('Add at least 2 PDF files to merge.');
  const btn = $('mergeRunBtn');
  btn.disabled = true;
  try {
    const out = await mergePdfBytes(mergeQueue.map((x) => x.bytes));
    downloadPdf(out, 'AuraFrame-Merged.pdf');
    toast(`Merged ${mergeQueue.length} PDFs cleanly (${(out.length / 1024).toFixed(1)} KB)`);
    sendTelemetryEvent(API_BASE, 'mode_run', 'r2:merge');
  } catch (err) {
    toast(err.message || 'Merge failed');
  } finally {
    btn.disabled = false;
  }
});

// ============================================================================
// SHARED SINGLE-PDF LOADER (FOR SPLIT, ROTATE, NUMBERS, WATERMARK & METADATA)
// ============================================================================
async function loadSinglePdfFile(file) {
  if (!file) return;
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const info = await inspectPdfBytes(bytes);
    singleName = file.name;
    singleBytes = bytes;
    singleInfo = info;
    pageRotations = {};
    syncSingleUi();
    toast(`Loaded ${file.name} (${info.pageCount} pages, ${info.sizeKB} KB)`);
  } catch (err) {
    toast(err.message || 'Could not parse PDF');
  }
}

function renderRotateGrid() {
  const grid = $('rotPageGrid');
  if (!grid || !singleInfo) return;
  grid.innerHTML = singleInfo.pages.map((p, idx) => {
    const added = pageRotations[idx] || 0;
    const total = (p.rotation + added) % 360;
    return `<button class="pf-pg-chip ${added ? 'pf-pg-mod' : ''}" data-rot-idx="${idx}" type="button"><strong>P${p.page}</strong><span>${total} deg</span></button>`;
  }).join('');
  grid.querySelectorAll('[data-rot-idx]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.rotIdx);
      pageRotations[idx] = ((pageRotations[idx] || 0) + 90) % 360;
      renderRotateGrid();
    });
  });
}

function syncSingleUi() {
  if (!singleInfo) return;
  const badgeHtml = `<strong>${esc(singleName)}</strong> | PDF v${esc(singleInfo.version)} | <strong>${singleInfo.pageCount} Page${singleInfo.pageCount > 1 ? 's' : ''}</strong> | ${singleInfo.sizeKB} KB`;
  document.querySelectorAll('.pf-loaded-bar').forEach((el) => {
    el.style.display = 'flex';
    el.innerHTML = `<span>${badgeHtml}</span><span class="pf-ok-pill">100% LOCAL IN MEMORY</span>`;
  });

  if ($('splitRangeInput') && !$('splitRangeInput').value) {
    $('splitRangeInput').value = singleInfo.pageCount > 1 ? `1-${singleInfo.pageCount}` : '1';
  }
  renderRotateGrid();

  const metaBox = $('metaInspectOut');
  if (metaBox) {
    const m = singleInfo.metadata || {};
    metaBox.innerHTML = `
      <table class="pf-table">
        <tr><td class="pf-k">File / Version</td><td class="pf-v">${esc(singleName)} (PDF ${esc(singleInfo.version)}, ${singleInfo.pageCount} pages)</td></tr>
        <tr><td class="pf-k">Title</td><td class="pf-v">${esc(m.title || '(Empty)')}</td></tr>
        <tr><td class="pf-k">Author</td><td class="pf-v">${esc(m.author || '(Empty)')}</td></tr>
        <tr><td class="pf-k">Subject</td><td class="pf-v">${esc(m.subject || '(Empty)')}</td></tr>
        <tr><td class="pf-k">Creator App</td><td class="pf-v">${esc(m.creator || '(Empty)')}</td></tr>
        <tr><td class="pf-k">PDF Producer</td><td class="pf-v">${esc(m.producer || '(Empty)')}</td></tr>
      </table>
    `;
  }
}

document.querySelectorAll('.pf-single-input').forEach((inp) => {
  inp.addEventListener('change', (e) => {
    const f = e.target.files?.[0];
    if (f) loadSinglePdfFile(f);
    e.target.value = '';
  });
});

// ============================================================================
// 2. SPLIT / EXTRACT / REORDER PAGES
// ============================================================================
$('splitAllBtn')?.addEventListener('click', () => { if (singleInfo) $('splitRangeInput').value = `1-${singleInfo.pageCount}`; });
$('splitRevBtn')?.addEventListener('click', () => { if (singleInfo) $('splitRangeInput').value = `${singleInfo.pageCount}-1`; });
$('splitOddBtn')?.addEventListener('click', () => {
  if (!singleInfo) return;
  const arr = [];
  for (let i = 1; i <= singleInfo.pageCount; i += 2) arr.push(i);
  $('splitRangeInput').value = arr.join(', ');
});
$('splitEvenBtn')?.addEventListener('click', () => {
  if (!singleInfo) return;
  const arr = [];
  for (let i = 2; i <= singleInfo.pageCount; i += 2) arr.push(i);
  $('splitRangeInput').value = arr.length ? arr.join(', ') : '1';
});

$('splitRunBtn')?.addEventListener('click', async () => {
  if (!singleBytes || !singleInfo) return toast('Load a PDF file first.');
  const indices = parsePageRangeExpression($('splitRangeInput')?.value, singleInfo.pageCount);
  if (!indices.length) return toast('Enter valid page numbers like 1-3, 5');
  try {
    const out = await transformPdfBytes(singleBytes, { pageIndices: indices });
    downloadPdf(out, `Extracted-${singleName || 'document.pdf'}`);
    toast(`Extracted ${indices.length} page${indices.length > 1 ? 's' : ''} (${(out.length / 1024).toFixed(1)} KB)`);
    sendTelemetryEvent(API_BASE, 'mode_run', 'r2:split');
  } catch (err) {
    toast(err.message || 'Split failed');
  }
});

// ============================================================================
// 3. ROTATE PAGES
// ============================================================================
$('rotAll90Btn')?.addEventListener('click', () => {
  if (!singleInfo) return toast('Load a PDF file first.');
  for (let i = 0; i < singleInfo.pageCount; i++) pageRotations[i] = ((pageRotations[i] || 0) + 90) % 360;
  renderRotateGrid();
});
$('rotAll180Btn')?.addEventListener('click', () => {
  if (!singleInfo) return toast('Load a PDF file first.');
  for (let i = 0; i < singleInfo.pageCount; i++) pageRotations[i] = ((pageRotations[i] || 0) + 180) % 360;
  renderRotateGrid();
});
$('rotResetBtn')?.addEventListener('click', () => { pageRotations = {}; renderRotateGrid(); });

$('rotRunBtn')?.addEventListener('click', async () => {
  if (!singleBytes || !singleInfo) return toast('Load a PDF file first.');
  try {
    const out = await transformPdfBytes(singleBytes, { rotations: pageRotations });
    downloadPdf(out, `Rotated-${singleName || 'document.pdf'}`);
    toast(`Saved rotated PDF (${(out.length / 1024).toFixed(1)} KB)`);
    sendTelemetryEvent(API_BASE, 'mode_run', 'r2:rotate');
  } catch (err) {
    toast(err.message || 'Rotation failed');
  }
});

// ============================================================================
// 4. ADD PAGE NUMBERS
// ============================================================================
$('numRunBtn')?.addEventListener('click', async () => {
  if (!singleBytes || !singleInfo) return toast('Load a PDF file first.');
  try {
    const out = await transformPdfBytes(singleBytes, {
      pageNumbers: {
        position: $('numPosSelect')?.value || 'bottom-center',
        startAt: Number($('numStartInput')?.value || 1),
        format: $('numFmtSelect')?.value || 'Page {n} of {total}',
        fontSize: Number($('numSizeInput')?.value || 10)
      }
    });
    downloadPdf(out, `Numbered-${singleName || 'document.pdf'}`);
    toast(`Stamped page numbers on ${singleInfo.pageCount} pages (${(out.length / 1024).toFixed(1)} KB)`);
    sendTelemetryEvent(API_BASE, 'mode_run', 'r2:numbers');
  } catch (err) {
    toast(err.message || 'Page numbering failed');
  }
});

// ============================================================================
// 5. DIAGONAL WATERMARK
// ============================================================================
$('wmOpacityInput')?.addEventListener('input', () => {
  if ($('wmOpacityVal')) $('wmOpacityVal').textContent = Number($('wmOpacityInput').value).toFixed(2);
});
$('wmSizeInput')?.addEventListener('input', () => {
  if ($('wmSizeVal')) $('wmSizeVal').textContent = `${$('wmSizeInput').value} pt`;
});

$('wmRunBtn')?.addEventListener('click', async () => {
  if (!singleBytes || !singleInfo) return toast('Load a PDF file first.');
  const text = ($('wmTextInput')?.value || '').trim();
  if (!text) return toast('Enter watermark text first.');
  try {
    const out = await transformPdfBytes(singleBytes, {
      watermark: {
        text,
        opacity: Number($('wmOpacityInput')?.value || 0.24),
        fontSize: Number($('wmSizeInput')?.value || 46)
      }
    });
    downloadPdf(out, `Watermarked-${singleName || 'document.pdf'}`);
    toast(`Applied vector watermark across ${singleInfo.pageCount} pages (${(out.length / 1024).toFixed(1)} KB)`);
    sendTelemetryEvent(API_BASE, 'mode_run', 'r2:watermark');
  } catch (err) {
    toast(err.message || 'Watermark failed');
  }
});

// ============================================================================
// 6. METADATA WIPE
// ============================================================================
$('metaWipeBtn')?.addEventListener('click', async () => {
  if (!singleBytes || !singleInfo) return toast('Load a PDF file first.');
  try {
    const out = await transformPdfBytes(singleBytes, { stripMetadata: true });
    downloadPdf(out, `Clean-NoMeta-${singleName || 'document.pdf'}`);
    toast(`Wiped Title/Author/Creator/Producer metadata (${(out.length / 1024).toFixed(1)} KB)`);
    sendTelemetryEvent(API_BASE, 'mode_run', 'r2:meta_wipe');
  } catch (err) {
    toast(err.message || 'Metadata strip failed');
  }
});

renderMergeQueue();
activateTab(CFG.tab || 'merge');
