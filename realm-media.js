/**
 * AuraFrame Universe — Realm 4: Pure Offline Archive, File & Media Lab
 * Unzip/Extract, ZIP Creator (DEFLATE), Image Converter (JPG/PNG/WebP/BMP/ICO),
 * Video Frame Grabber, and Binary Hex/Base64 Inspector. Zero third-party libraries.
 */
import { AuraBus, sendTelemetryEvent } from './aura-bus.js';
import { parseZipArchive, extractZipEntry, buildZipArchive } from './aura-unzip.js';

const API_BASE = 'https://auraframe-pro-api-production.up.railway.app';
const CFG = window.__AF_REALM4_CONFIG__ || { tab: 'unzip' };
const $ = (id) => document.getElementById(id);

AuraBus.registerAddon({ id: 'realm-media-lab', version: '1.0.0', gate: 'native_zip_packer' });
AuraBus.syncGates(API_BASE);
sendTelemetryEvent(API_BASE, 'page_view', `r4:${CFG.tab}`);

function esc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function toast(msg) {
  const el = $('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), 3200);
}

function downloadBlob(blob, filename) {
  const safe = String(filename || 'download.bin').split(/[\\/]/).pop() || 'download.bin';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = safe;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

function fmtSize(b) {
  if (b < 1024) return `${b} B`;
  if (b < 1048576) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / 1048576).toFixed(2)} MB`;
}

// ============================================================================
// TABS
// ============================================================================
function activateTab(tabId) {
  document.querySelectorAll('[data-med-tab]').forEach((b) => b.classList.toggle('active', b.dataset.medTab === tabId));
  document.querySelectorAll('[data-med-panel]').forEach((p) => { p.style.display = p.dataset.medPanel === tabId ? 'block' : 'none'; });
}
document.querySelectorAll('[data-med-tab]').forEach((b) => b.addEventListener('click', () => activateTab(b.dataset.medTab)));

// ============================================================================
// 1. PURE OFFLINE ZIP INSPECTOR & EXTRACTOR
// ============================================================================
let loadedZip = null;

$('unzipFileInput')?.addEventListener('change', async (e) => {
  const f = e.target.files?.[0];
  if (!f) return;
  const out = $('unzipOut');
  try {
    const bytes = new Uint8Array(await f.arrayBuffer());
    loadedZip = parseZipArchive(bytes);
    const fileEntries = loadedZip.entries.filter((x) => !x.isDir);
    const totalUncomp = fileEntries.reduce((s, x) => s + x.uncompSize, 0);
    out.innerHTML = `
      <div class="med-meta-bar">
        <span><strong>${esc(f.name)}</strong> | ${fileEntries.length} file${fileEntries.length === 1 ? '' : 's'} | Compressed ${fmtSize(f.size)} -> Uncompressed ${fmtSize(totalUncomp)}</span>
        <span class="med-ok">CRC-32 VERIFIED ENGINE</span>
      </div>
      <div class="med-scroll">
        <table class="med-table">
          <thead><tr><th>File Path</th><th>Method</th><th>Size</th><th>CRC-32</th><th>Action</th></tr></thead>
          <tbody>
            ${fileEntries.map((ent) => `
              <tr>
                <td><code>${esc(ent.name)}</code></td>
                <td><span class="med-badge">${esc(ent.methodName)}</span></td>
                <td>${fmtSize(ent.uncompSize)}</td>
                <td><code>${ent.crc32.toString(16).padStart(8, '0')}</code></td>
                <td><button class="btn med-mini" data-extract-idx="${ent.index}" type="button" ${ent.encrypted ? 'disabled' : ''}>${ent.encrypted ? 'Encrypted' : 'Extract'}</button></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
    out.querySelectorAll('[data-extract-idx]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const idx = Number(btn.dataset.extractIdx);
        const entry = loadedZip.entries[idx];
        try {
          const plain = await extractZipEntry(loadedZip, entry);
          downloadBlob(new Blob([plain]), entry.name);
          toast(`Extracted ${entry.name} (${fmtSize(plain.length)})`);
          sendTelemetryEvent(API_BASE, 'mode_run', 'r4:unzip');
        } catch (err) {
          toast(err.message || 'Extraction failed');
        }
      });
    });
  } catch (err) {
    out.innerHTML = `<div class="med-err">${esc(err.message)}</div>`;
  }
  e.target.value = '';
});

// ============================================================================
// 2. PURE OFFLINE ZIP CREATOR (DEFLATE / STORE)
// ============================================================================
let zipPackQueue = [];

function renderZipQueue() {
  const list = $('zipPackList');
  const sum = $('zipPackSummary');
  if (!list) return;
  if (!zipPackQueue.length) {
    list.innerHTML = '<div class="sub">No files queued yet. Select any local files to compress into a standards-compliant .zip archive.</div>';
    if (sum) sum.textContent = '0 files queued';
    return;
  }
  const totalBytes = zipPackQueue.reduce((s, f) => s + f.bytes.length, 0);
  if (sum) sum.textContent = `${zipPackQueue.length} files | ${fmtSize(totalBytes)} raw`;
  list.innerHTML = zipPackQueue.map((item, i) => `
    <div class="med-qrow">
      <span><strong>${esc(item.name)}</strong> <span class="sub">(${fmtSize(item.bytes.length)})</span></span>
      <button class="btn med-mini" data-zp-rm="${i}" type="button">Remove</button>
    </div>
  `).join('');
  list.querySelectorAll('[data-zp-rm]').forEach((b) => b.addEventListener('click', () => {
    zipPackQueue.splice(Number(b.dataset.zpRm), 1);
    renderZipQueue();
  }));
}

$('zipPackInput')?.addEventListener('change', async (e) => {
  for (const f of Array.from(e.target.files || [])) {
    zipPackQueue.push({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) });
  }
  e.target.value = '';
  renderZipQueue();
});
$('zipPackClearBtn')?.addEventListener('click', () => { zipPackQueue = []; renderZipQueue(); });
$('zipPackRunBtn')?.addEventListener('click', async () => {
  if (!zipPackQueue.length) return toast('Add at least 1 file first.');
  const compress = $('zipCompressMode')?.value !== 'store';
  const outName = (($('zipOutName')?.value || 'AuraFrame-Archive').trim().replace(/\.zip$/i, '')) + '.zip';
  try {
    const zipBytes = await buildZipArchive(zipPackQueue, { compress });
    downloadBlob(new Blob([zipBytes], { type: 'application/zip' }), outName);
    toast(`Created ${outName} (${fmtSize(zipBytes.length)})`);
    sendTelemetryEvent(API_BASE, 'mode_run', 'r4:zip_pack');
  } catch (err) {
    toast(err.message || 'ZIP creation failed');
  }
});

// ============================================================================
// 3. PURE IMAGE FORMAT CONVERTER (JPG, PNG, WEBP, SCRATCH BMP & WINDOWS ICO)
// ============================================================================
let loadedImg = null;
let loadedImgName = 'image';

function encodeBmp24(imgData) {
  const { width: w, height: h, data } = imgData;
  const rowStride = Math.ceil((w * 3) / 4) * 4;
  const pixelSize = rowStride * h;
  const out = new Uint8Array(54 + pixelSize);
  const dv = new DataView(out.buffer);
  out[0] = 0x42; out[1] = 0x4d; // BM
  dv.setUint32(2, out.length, true);
  dv.setUint32(10, 54, true);
  dv.setUint32(14, 40, true);
  dv.setInt32(18, w, true);
  dv.setInt32(22, h, true);
  dv.setUint16(26, 1, true);
  dv.setUint16(28, 24, true);
  dv.setUint32(34, pixelSize, true);
  dv.setInt32(38, 2835, true);
  dv.setInt32(42, 2835, true);

  for (let y = 0; y < h; y++) {
    const dstRow = 54 + (h - 1 - y) * rowStride;
    for (let x = 0; x < w; x++) {
      const s = (y * w + x) * 4;
      const d = dstRow + x * 3;
      out[d] = data[s + 2];     // B
      out[d + 1] = data[s + 1]; // G
      out[d + 2] = data[s];     // R
    }
  }
  return out;
}

function encodeIcoFromPng(pngBytes, size) {
  const out = new Uint8Array(22 + pngBytes.length);
  const dv = new DataView(out.buffer);
  dv.setUint16(0, 0, true);
  dv.setUint16(2, 1, true); // ICO type
  dv.setUint16(4, 1, true); // 1 image
  out[6] = size >= 256 ? 0 : size;
  out[7] = size >= 256 ? 0 : size;
  out[8] = 0; out[9] = 0;
  dv.setUint16(10, 1, true);
  dv.setUint16(12, 32, true);
  dv.setUint32(14, pngBytes.length, true);
  dv.setUint32(18, 22, true);
  out.set(pngBytes, 22);
  return out;
}

$('imgConvInput')?.addEventListener('change', async (e) => {
  const f = e.target.files?.[0];
  if (!f) return;
  loadedImgName = f.name.replace(/\.[^.]+$/, '') || 'image';
  try {
    const bmp = await createImageBitmap(f);
    loadedImg = bmp;
    const prev = $('imgConvPreview');
    if (prev) {
      prev.width = bmp.width;
      prev.height = bmp.height;
      prev.getContext('2d').drawImage(bmp, 0, 0);
      prev.style.display = 'block';
    }
    if ($('imgConvMeta')) $('imgConvMeta').textContent = `${f.name} | ${bmp.width}x${bmp.height}px | ${fmtSize(f.size)}`;
  } catch {
    toast('Could not decode image file.');
  }
  e.target.value = '';
});

$('imgConvQual')?.addEventListener('input', () => {
  if ($('imgConvQualVal')) $('imgConvQualVal').textContent = `${Math.round(Number($('imgConvQual').value) * 100)}%`;
});

$('imgConvRunBtn')?.addEventListener('click', async () => {
  if (!loadedImg) return toast('Select an image file first.');
  const fmt = $('imgConvFmt')?.value || 'image/webp';
  const qual = Number($('imgConvQual')?.value || 0.9);
  const maxDim = Number($('imgConvMaxDim')?.value || 0);

  let w = loadedImg.width;
  let h = loadedImg.height;
  if (fmt === 'image/x-icon') {
    const iconSz = Math.min(256, maxDim > 0 ? maxDim : 64);
    w = iconSz; h = iconSz;
  } else if (maxDim > 0 && Math.max(w, h) > maxDim) {
    const scale = maxDim / Math.max(w, h);
    w = Math.max(1, Math.round(w * scale));
    h = Math.max(1, Math.round(h * scale));
  }

  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  if (fmt === 'image/jpeg' || fmt === 'image/bmp') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
  }
  ctx.drawImage(loadedImg, 0, 0, w, h);

  if (fmt === 'image/bmp') {
    const bmpBytes = encodeBmp24(ctx.getImageData(0, 0, w, h));
    downloadBlob(new Blob([bmpBytes], { type: 'image/bmp' }), `${loadedImgName}.bmp`);
    toast(`Exported 24-bit BMP (${fmtSize(bmpBytes.length)})`);
  } else if (fmt === 'image/x-icon') {
    const pngBlob = await new Promise((r) => c.toBlob(r, 'image/png'));
    const icoBytes = encodeIcoFromPng(new Uint8Array(await pngBlob.arrayBuffer()), w);
    downloadBlob(new Blob([icoBytes], { type: 'image/x-icon' }), `${loadedImgName}.ico`);
    toast(`Exported ${w}x${h} Windows ICO (${fmtSize(icoBytes.length)})`);
  } else {
    const ext = fmt === 'image/jpeg' ? 'jpg' : (fmt === 'image/png' ? 'png' : 'webp');
    const blob = await new Promise((r) => c.toBlob(r, fmt, qual));
    downloadBlob(blob, `${loadedImgName}.${ext}`);
    toast(`Exported ${ext.toUpperCase()} (${fmtSize(blob.size)})`);
  }
  sendTelemetryEvent(API_BASE, 'mode_run', `r4:img_${fmt.split('/')[1]}`);
});

// ============================================================================
// 4. VIDEO FRAME GRABBER (NATIVE <video> + <canvas>)
// ============================================================================
let vidUrl = null;
let vidFileName = 'video';

$('vidFileInput')?.addEventListener('change', (e) => {
  const f = e.target.files?.[0];
  if (!f) return;
  if (vidUrl) URL.revokeObjectURL(vidUrl);
  vidUrl = URL.createObjectURL(f);
  vidFileName = f.name.replace(/\.[^.]+$/, '') || 'frame';
  const v = $('vidPlayer');
  if (v) {
    v.src = vidUrl;
    v.style.display = 'block';
    v.onloadedmetadata = () => {
      if ($('vidMeta')) $('vidMeta').textContent = `${f.name} | ${v.videoWidth}x${v.videoHeight}px | ${v.duration.toFixed(1)}s`;
    };
  }
});

$('vidGrabBtn')?.addEventListener('click', () => {
  const v = $('vidPlayer');
  if (!v || !v.videoWidth) return toast('Load a local video file first.');
  const fmt = $('vidOutFmt')?.value || 'image/png';
  const ext = fmt === 'image/jpeg' ? 'jpg' : 'png';
  const c = document.createElement('canvas');
  c.width = v.videoWidth;
  c.height = v.videoHeight;
  c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
  c.toBlob((blob) => {
    if (!blob) return;
    downloadBlob(blob, `${vidFileName}_${v.currentTime.toFixed(2)}s.${ext}`);
    toast(`Captured ${c.width}x${c.height} frame at ${v.currentTime.toFixed(2)}s`);
    sendTelemetryEvent(API_BASE, 'mode_run', 'r4:vid_frame');
  }, fmt, 0.94);
});

// ============================================================================
// 5. BINARY HEX DUMP, MAGIC-BYTE SIGNATURE & BASE64 DATA-URI INSPECTOR
// ============================================================================
function detectMagicSignature(b) {
  const hex = Array.from(b.subarray(0, 12)).map((x) => x.toString(16).padStart(2, '0')).join('').toUpperCase();
  if (hex.startsWith('25504446')) return 'PDF Document (%PDF)';
  if (hex.startsWith('504B0304')) return 'ZIP / DOCX / XLSX / APK Archive (PK..)';
  if (hex.startsWith('89504E470D0A1A0A')) return 'PNG Image';
  if (hex.startsWith('FFD8FF')) return 'JPEG Image';
  if (hex.startsWith('52494646') && hex.slice(16, 24) === '57454250') return 'WebP Image';
  if (hex.startsWith('47494638')) return 'GIF Image';
  if (hex.startsWith('0061736D')) return 'WebAssembly Binary (.wasm)';
  if (hex.startsWith('7F454C46')) return 'ELF Executable / Linux Binary';
  if (hex.startsWith('4D5A')) return 'Windows PE / EXE / DLL (MZ)';
  if (hex.startsWith('53514C697465')) return 'SQLite 3 Database';
  return 'Plain Text / Custom Binary';
}

function formatHexDump(bytes, limit = 512) {
  const n = Math.min(bytes.length, limit);
  const lines = [];
  for (let i = 0; i < n; i += 16) {
    const addr = i.toString(16).padStart(8, '0');
    let hexCol = '', ascCol = '';
    for (let j = 0; j < 16; j++) {
      if (i + j < n) {
        const v = bytes[i + j];
        hexCol += v.toString(16).padStart(2, '0') + ' ';
        ascCol += (v >= 32 && v <= 126) ? String.fromCharCode(v) : '.';
      } else {
        hexCol += '   ';
      }
    }
    lines.push(`${addr}  ${hexCol} |${ascCol}|`);
  }
  return lines.join('\n');
}

let lastDataUri = '';

$('hexFileInput')?.addEventListener('change', async (e) => {
  const f = e.target.files?.[0];
  if (!f) return;
  const bytes = new Uint8Array(await f.arrayBuffer());
  const magic = detectMagicSignature(bytes);
  const dump = formatHexDump(bytes, 512);
  let b64Note = 'File exceeds 1.5 MB — Base64 Data URI skipped to keep UI snappy.';
  lastDataUri = '';
  if (bytes.length <= 1_500_000) {
    let bin = '';
    const CHUNK = 0x8000;
    for (let i = 0; i < bytes.length; i += CHUNK) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
    }
    lastDataUri = `data:${f.type || 'application/octet-stream'};base64,${btoa(bin)}`;
    b64Note = `${lastDataUri.slice(0, 220)}... (${lastDataUri.length.toLocaleString()} chars)`;
  }

  $('hexOut').innerHTML = `
    <div class="med-meta-bar">
      <span><strong>${esc(f.name)}</strong> | ${fmtSize(bytes.length)} | Detected: <strong>${esc(magic)}</strong></span>
      ${lastDataUri ? '<button class="btn med-mini" id="copyDataUriBtn" type="button">Copy Base64 Data URI</button>' : ''}
    </div>
    <div class="sub" style="margin-bottom:8px">First ${Math.min(512, bytes.length)} bytes (Hex + ASCII):</div>
    <pre class="med-pre">${esc(dump)}</pre>
    <div class="sub" style="margin-top:10px">Base64 Data URI Preview:</div>
    <pre class="med-pre" style="max-height:90px">${esc(b64Note)}</pre>
  `;
  $('copyDataUriBtn')?.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(lastDataUri); toast('Base64 Data URI copied'); }
    catch { toast('Copy failed'); }
  });
  sendTelemetryEvent(API_BASE, 'mode_run', 'r4:hex_inspect');
  e.target.value = '';
});

renderZipQueue();
activateTab(CFG.tab || 'unzip');
