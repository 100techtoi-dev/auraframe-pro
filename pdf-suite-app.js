import {
  inspectPdfFile,
  mergePdfFiles,
  extractPdfPages,
  splitAllPdfPagesToZip,
  rotatePdfPages,
  addPdfPageNumbers,
  stripPdfMetadata,
  watermarkPdfFile,
  renderPdfPageToCanvas,
  compressPdfToExactKB,
  pdfToImagesZip,
  exportFlattenedRedactedPdf,
  stripImageExif,
  renderKycWatermarkImage,
  renderRedactedImageCanvas,
  renderAadhaarFrontBackA4,
  bakePreviewWatermark
} from './pdf-privacy-engine.js';

const API_BASE = 'https://auraframe-pro-api-production.up.railway.app';
const CFG = window.__AF_WAVE2_CONFIG__ || { tool: 'pdf_merge', free: true };
const $ = (id) => document.getElementById(id);

let token = localStorage.getItem('af_token') || '';
let user = null;
let authMode = 'login';

let selectedFiles = [];
let frontImg = null;
let backImg = null;
let loadedImg = null;
let pdfMeta = null;

// Interactive redaction state
let redactPageNum = 1;
let redactTotalPages = 1;
let redactBaseCanvas = null;
let redactionsByPage = {}; // { [pageNum]: [{ x, y, w, h }] }
let imgRedactions = [];

// Latest prepared result
let preparedBlob = null;
let preparedFilename = 'AuraFramePro-Output';
let preparedPaid = !CFG.free;
let preparedDna = `W2-${String(CFG.tool || 'TOOL').toUpperCase()}`;

function toast(msg) {
  const el = $('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), 3600);
}

function setStatus(msg = '') {
  const el = $('aiStatusBar');
  if (!el) return;
  el.style.display = msg ? 'block' : 'none';
  el.textContent = msg;
}

function setBadges(items = []) {
  const el = $('complianceRow');
  if (!el) return;
  if (!items.length) { el.style.display = 'none'; el.innerHTML = ''; return; }
  el.style.display = 'flex';
  el.innerHTML = items.map((x) => {
    const txt = typeof x === 'string' ? x : x.txt;
    const cls = typeof x === 'object' && x.warn ? 'ok-badge warn' : 'ok-badge';
    return `<span class="${cls}">${txt}</span>`;
  }).join('');
}

async function api(path, opts = {}) {
  const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_BASE}${path}`, { ...opts, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

function updateWalletUI() {
  if (user) {
    $('creditPill').textContent = `Credits: ${user.credits}`;
    $('authBtn').textContent = `${user.email.split('@')[0]} (Sign Out)`;
    if ($('refLoggedOut') && $('refLoggedIn')) {
      $('refLoggedOut').style.display = 'none';
      $('refLoggedIn').style.display = 'block';
      $('refLinkInput').value = `https://auraframe-pro.auraframepro.workers.dev/?ref=${encodeURIComponent(user.ref_code || '')}`;
      $('refFriendsStat').textContent = `Friends Joined: ${user.referral_count || 0}`;
      $('refBonusStat').textContent = `Bonus Credits Earned: ${user.referral_bonus_credits || 0}`;
    }
  } else {
    $('creditPill').textContent = 'Credits: 0';
    $('authBtn').textContent = 'Sign In';
    if ($('refLoggedOut') && $('refLoggedIn')) {
      $('refLoggedOut').style.display = 'block';
      $('refLoggedIn').style.display = 'none';
    }
  }
}

async function refreshMe() {
  if (!token) { user = null; updateWalletUI(); return; }
  try {
    user = await api('/api/me');
    updateWalletUI();
  } catch {
    token = '';
    localStorage.removeItem('af_token');
    user = null;
    updateWalletUI();
  }
}

function decodeImageFile(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not decode image')); };
    img.src = url;
  });
}

function triggerDownload(blob, filename) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

function drawPreviewCanvas(srcCanvas, watermark = false) {
  const box = $('previewWrap');
  const out = $('previewCanvas');
  if (!box || !out || !srcCanvas) return;
  box.style.display = 'block';
  const maxW = 780;
  const scale = Math.min(1, maxW / Math.max(srcCanvas.width, srcCanvas.height));
  out.width = Math.max(1, Math.round(srcCanvas.width * scale));
  out.height = Math.max(1, Math.round(srcCanvas.height * scale));
  const ctx = out.getContext('2d');
  ctx.drawImage(srcCanvas, 0, 0, out.width, out.height);
  if (watermark) bakePreviewWatermark(ctx, out.width, out.height);
}

// ==========================================
// RENDER TOOL-SPECIFIC WORKSPACE CONTROLS
// ==========================================
function renderFileQueueList() {
  const el = $('fileListBox');
  if (!el) return;
  if (!selectedFiles.length) { el.innerHTML = ''; return; }
  el.innerHTML = selectedFiles.map((f, idx) => `
    <div class="w2-file-row">
      <span><strong>${idx + 1}.</strong> ${f.name.replace(/[<>&]/g, '')} <em class="sub">(${(f.size / 1024).toFixed(1)} KB)</em></span>
      <div style="display:flex; gap:5px">
        ${CFG.tool === 'pdf_merge' && idx > 0 ? `<button class="btn w2-mini" data-move="${idx}:-1" type="button">↑</button>` : ''}
        ${CFG.tool === 'pdf_merge' && idx < selectedFiles.length - 1 ? `<button class="btn w2-mini" data-move="${idx}:1" type="button">↓</button>` : ''}
        <button class="btn w2-mini" data-rm="${idx}" type="button">✕</button>
      </div>
    </div>
  `).join('');

  el.querySelectorAll('[data-move]').forEach((b) => {
    b.addEventListener('click', () => {
      const [iStr, dStr] = b.dataset.move.split(':');
      const i = Number(iStr), j = i + Number(dStr);
      const tmp = selectedFiles[i];
      selectedFiles[i] = selectedFiles[j];
      selectedFiles[j] = tmp;
      renderFileQueueList();
    });
  });
  el.querySelectorAll('[data-rm]').forEach((b) => {
    b.addEventListener('click', () => {
      selectedFiles.splice(Number(b.dataset.rm), 1);
      renderFileQueueList();
      if (!selectedFiles.length) $('workArea').style.display = 'none';
    });
  });
}

function redrawInteractiveRedactCanvas() {
  const out = $('previewCanvas');
  if (!out || !redactBaseCanvas) return;
  const maxW = 780;
  const scale = Math.min(1, maxW / Math.max(redactBaseCanvas.width, redactBaseCanvas.height));
  out.width = Math.max(1, Math.round(redactBaseCanvas.width * scale));
  out.height = Math.max(1, Math.round(redactBaseCanvas.height * scale));
  const ctx = out.getContext('2d');
  ctx.drawImage(redactBaseCanvas, 0, 0, out.width, out.height);

  const boxes = CFG.tool === 'redact_pdf' ? (redactionsByPage[redactPageNum] || []) : imgRedactions;
  const fillCol = $('maskColorSelect')?.value || '#000000';
  ctx.fillStyle = fillCol;
  boxes.forEach((b) => {
    ctx.fillRect(b.x * out.width, b.y * out.height, b.w * out.width, b.h * out.height);
    ctx.strokeStyle = '#a78bfa';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(b.x * out.width, b.y * out.height, b.w * out.width, b.h * out.height);
  });

  if (dragRect) {
    ctx.fillStyle = 'rgba(167,139,250,0.32)';
    ctx.strokeStyle = '#a78bfa';
    ctx.lineWidth = 2;
    ctx.fillRect(dragRect.x * out.width, dragRect.y * out.height, dragRect.w * out.width, dragRect.h * out.height);
    ctx.strokeRect(dragRect.x * out.width, dragRect.y * out.height, dragRect.w * out.width, dragRect.h * out.height);
  }
}

let dragStart = null;
let dragRect = null;
function initInteractiveRedactCanvas() {
  const c = $('previewCanvas');
  if (!c) return;
  c.style.touchAction = 'none';
  c.style.cursor = 'crosshair';

  const getNorm = (e) => {
    const r = c.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width))),
      y: Math.max(0, Math.min(1, (e.clientY - r.top) / Math.max(1, r.height)))
    };
  };

  c.addEventListener('pointerdown', (e) => {
    if (!redactBaseCanvas) return;
    dragStart = getNorm(e);
    dragRect = { x: dragStart.x, y: dragStart.y, w: 0, h: 0 };
    try { c.setPointerCapture(e.pointerId); } catch {}
  });
  c.addEventListener('pointermove', (e) => {
    if (!dragStart) return;
    const cur = getNorm(e);
    dragRect = {
      x: Math.min(dragStart.x, cur.x),
      y: Math.min(dragStart.y, cur.y),
      w: Math.abs(cur.x - dragStart.x),
      h: Math.abs(cur.y - dragStart.y)
    };
    redrawInteractiveRedactCanvas();
  });
  const finish = () => {
    if (!dragStart) return;
    if (dragRect && dragRect.w > 0.012 && dragRect.h > 0.012) {
      if (CFG.tool === 'redact_pdf') {
        redactionsByPage[redactPageNum] = redactionsByPage[redactPageNum] || [];
        redactionsByPage[redactPageNum].push({ ...dragRect });
      } else {
        imgRedactions.push({ ...dragRect });
      }
      preparedBlob = null;
    }
    dragStart = null;
    dragRect = null;
    redrawInteractiveRedactCanvas();
  };
  c.addEventListener('pointerup', finish);
  c.addEventListener('pointercancel', finish);
}

async function loadRedactPdfPage(num) {
  if (!selectedFiles[0]) return;
  setStatus(`Loading page ${num} for visual redaction...`);
  try {
    const res = await renderPdfPageToCanvas(selectedFiles[0], num, 1.4, setStatus);
    redactPageNum = res.pageNum;
    redactTotalPages = res.numPages;
    redactBaseCanvas = res.canvas;
    $('previewWrap').style.display = 'block';
    if ($('redactPageLabel')) $('redactPageLabel').textContent = `Page ${redactPageNum} of ${redactTotalPages}`;
    redrawInteractiveRedactCanvas();
    setStatus('');
  } catch (err) {
    setStatus('');
    toast(err.message);
  }
}

async function runLiveImagePreview() {
  if (CFG.tool === 'kyc_watermark' && loadedImg) {
    const c = renderKycWatermarkImage(loadedImg, {
      text: $('kycTextInput')?.value || 'FOR KYC VERIFICATION ONLY',
      dateStr: $('kycDateInput')?.value || '',
      opacity: Number($('kycOpacityInput')?.value || 0.34),
      colorHex: $('kycColorInput')?.value || '#dc2626',
      cleanScan: Boolean($('kycCleanToggle')?.checked)
    });
    drawPreviewCanvas(c, false);
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.94));
    preparedBlob = blob;
    preparedFilename = 'AuraFramePro-KYC-Watermarked.jpg';
    preparedPaid = false;
    setBadges(['100% Free • Zero Upload ✓', `${c.width}×${c.height} px ✓`, `${(blob.size / 1024).toFixed(1)} KB ✓`]);
    $('actionBtn').textContent = 'Download Free Watermarked ID';
  } else if (CFG.tool === 'exif_strip' && loadedImg) {
    const fmt = $('exifFormatSelect')?.value || 'jpeg';
    const res = await stripImageExif(loadedImg, { format: fmt });
    drawPreviewCanvas(res.canvas, false);
    preparedBlob = res.blob;
    preparedFilename = `AuraFramePro-Clean-NoEXIF.${res.ext}`;
    preparedPaid = false;
    setBadges([
      'GPS & Camera EXIF Wiped ✓',
      '100% Free • Zero Upload ✓',
      `${res.width}×${res.height} px ✓`,
      `${res.kb} KB ${res.ext.toUpperCase()} ✓`
    ]);
    $('actionBtn').textContent = `Download Clean ${res.ext.toUpperCase()} (Free)`;
  } else if (CFG.tool === 'aadhaar_a4' && (frontImg || backImg)) {
    setStatus('Building shadow-free A4 front & back sheet...');
    const res = await renderAadhaarFrontBackA4(frontImg, backImg, {
      cleanScan: Boolean($('a4CleanToggle')?.checked),
      kycText: $('a4KycInput')?.value || '',
      targetKB: Number($('a4TargetKBInput')?.value || 195),
      outputType: $('a4OutputType')?.value || 'pdf'
    }, setStatus);
    drawPreviewCanvas(res.canvas, true);
    preparedBlob = res.blob;
    preparedFilename = `AuraFramePro-ID-Front-Back-A4.${res.ext}`;
    preparedPaid = true;
    setBadges([
      `${frontImg && backImg ? 'Front + Back Aligned ✓' : '1 Side Loaded (Add Back Side) ✓'}`,
      'Clean A4 Layout ✓',
      `Exact Size: ${res.kb} KB ${res.ext.toUpperCase()} ✓`
    ]);
    $('actionBtn').textContent = `Download Clean A4 ${res.ext.toUpperCase()} (${res.kb} KB • 1 Credit)`;
    setStatus('');
  } else if (CFG.tool === 'mask_id' && loadedImg) {
    const clean = Boolean($('maskCleanToggle')?.checked);
    redactBaseCanvas = renderRedactedImageCanvas(loadedImg, [], { cleanScan: clean });
    $('previewWrap').style.display = 'block';
    redrawInteractiveRedactCanvas();
    setBadges(['Drag Over Sensitive Digits to Blackout ✓', '100% Offline • Zero Upload ✓']);
    $('actionBtn').textContent = 'Download Permanently Masked ID (1 Credit)';
  }
}

async function handleUploadedFiles(fileList) {
  const files = Array.from(fileList || []);
  if (!files.length) return;
  trackVisitEvent('photo_loaded', `w2:${CFG.tool}`);
  preparedBlob = null;
  setBadges([]);

  if (['exif_strip', 'kyc_watermark', 'mask_id'].includes(CFG.tool)) {
    const imgFile = files.find((f) => f.type.startsWith('image/'));
    if (!imgFile) { toast('Please select an image file (JPG/PNG/WebP).'); return; }
    loadedImg = await decodeImageFile(imgFile);
    imgRedactions = [];
    $('dropzone').style.display = 'none';
    $('workArea').style.display = 'block';
    await runLiveImagePreview();
    return;
  }

  const pdfs = files.filter((f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'));
  if (!pdfs.length) { toast('Please select a valid PDF file.'); return; }

  if (CFG.tool === 'pdf_merge') {
    selectedFiles = [...selectedFiles, ...pdfs].slice(0, 20);
  } else {
    selectedFiles = [pdfs[0]];
  }
  $('dropzone').style.display = 'none';
  $('workArea').style.display = 'block';
  renderFileQueueList();

  if (CFG.tool !== 'pdf_merge') {
    try {
      setStatus('Inspecting PDF locally...');
      pdfMeta = await inspectPdfFile(selectedFiles[0], setStatus);
      setStatus('');
      if ($('pdfMetaSummary')) {
        $('pdfMetaSummary').innerHTML = `
          <strong>${pdfMeta.pageCount} Page${pdfMeta.pageCount > 1 ? 's' : ''}</strong> • Original Size: <strong>${pdfMeta.sizeKB} KB</strong>
          ${CFG.tool === 'pdf_clean_meta' ? `<div class="sub" style="margin-top:4px">Detected Metadata — Title: "${pdfMeta.title || 'None'}" | Author: "${pdfMeta.author || 'None'}" | Creator: "${pdfMeta.creator || 'None'}" | Producer: "${pdfMeta.producer || 'None'}"</div>` : ''}
        `;
      }
      if (CFG.tool === 'redact_pdf') {
        redactionsByPage = {};
        await loadRedactPdfPage(1);
      }
    } catch (err) {
      setStatus('');
      toast(err.message || 'Could not read PDF.');
    }
  }
}

// ==========================================
// PROCESS & UNLOCK ACTION HANDLER
// ==========================================
async function chargeCreditIfNeeded(dna) {
  if (!preparedPaid) return true;
  if (!user) { openAuth('login'); toast('Sign in to unlock clean watermark-free export (1 Credit).'); return false; }
  if (user.credits < 1) {
    $('packsSection').scrollIntoView({ behavior: 'smooth' });
    toast('You need 1 credit (₹1) for this Pro export.');
    return false;
  }
  const res = await api('/api/credits/spend', {
    method: 'POST',
    body: JSON.stringify({ dna, count: 1 })
  });
  user.credits = res.credits;
  updateWalletUI();
  return true;
}

$('actionBtn')?.addEventListener('click', async () => {
  const btn = $('actionBtn');
  const prev = btn.textContent;
  btn.disabled = true;

  try {
    trackVisitEvent('mode_run', `w2:${CFG.tool}`);

    if (CFG.tool === 'pdf_merge') {
      if (selectedFiles.length < 2) { toast('Add at least 2 PDF files to merge.'); return; }
      const res = await mergePdfFiles(selectedFiles, setStatus);
      setBadges(['Merged Offline ✓', `${res.pages} Total Pages ✓`, `${res.kb} KB PDF ✓`]);
      triggerDownload(res.blob, `AuraFramePro-Merged-${res.pages}pages.pdf`);
      toast(`Merged ${res.pages} pages (${res.kb} KB) — 100% Free!`);
      return;
    }

    if (CFG.tool === 'pdf_split') {
      if (!selectedFiles[0]) return;
      const mode = $('splitModeSelect')?.value || 'range';
      if (mode === 'all_zip') {
        preparedPaid = true;
        const res = await splitAllPdfPagesToZip(selectedFiles[0], setStatus);
        if (!(await chargeCreditIfNeeded(`SPLIT-ZIP-${res.pages}P`))) return;
        setBadges([`${res.pages} Separate PDFs ✓`, `${res.kb} KB ZIP ✓`]);
        triggerDownload(res.blob, `AuraFramePro-Split-${res.pages}pages.zip`);
        toast(`Split into ${res.pages} PDFs (${res.kb} KB ZIP)! Credits left: ${user.credits}`);
      } else {
        preparedPaid = false;
        const res = await extractPdfPages(selectedFiles[0], $('splitRangeInput')?.value || '1', setStatus);
        setBadges(['Extracted Offline ✓', `${res.pages} Pages ✓`, `${res.kb} KB PDF ✓`]);
        triggerDownload(res.blob, `AuraFramePro-Extracted-${res.pages}pages.pdf`);
        toast(`Extracted ${res.pages} pages (${res.kb} KB) — 100% Free!`);
      }
      return;
    }

    if (CFG.tool === 'pdf_rotate') {
      if (!selectedFiles[0]) return;
      const angle = Number($('rotateAngleSelect')?.value || 90);
      const res = await rotatePdfPages(selectedFiles[0], angle, $('rotateRangeInput')?.value || '', setStatus);
      setBadges([`Rotated ${angle}° ✓`, `${res.pages} Pages Updated ✓`, `${res.kb} KB ✓`]);
      triggerDownload(res.blob, `AuraFramePro-Rotated-${angle}deg.pdf`);
      toast(`Rotated cleanly (${res.kb} KB) — 100% Free!`);
      return;
    }

    if (CFG.tool === 'pdf_numbers') {
      if (!selectedFiles[0]) return;
      const res = await addPdfPageNumbers(selectedFiles[0], {
        position: $('numPosSelect')?.value || 'bottom-center',
        format: $('numFmtSelect')?.value || 'page_of',
        fontSize: Number($('numSizeInput')?.value || 11)
      }, setStatus);
      setBadges(['Page Numbers Stamped ✓', `${res.pages} Pages ✓`, `${res.kb} KB ✓`]);
      triggerDownload(res.blob, `AuraFramePro-Numbered-${res.pages}pages.pdf`);
      toast(`Numbered ${res.pages} pages (${res.kb} KB) — 100% Free!`);
      return;
    }

    if (CFG.tool === 'pdf_clean_meta') {
      if (!selectedFiles[0]) return;
      const res = await stripPdfMetadata(selectedFiles[0], setStatus);
      setBadges(['Author & Hidden Metadata Wiped ✓', `${res.pages} Pages ✓`, `${res.kb} KB ✓`]);
      triggerDownload(res.blob, 'AuraFramePro-Clean-Metadata.pdf');
      toast(`Metadata wiped cleanly (${res.kb} KB) — 100% Free!`);
      return;
    }

    if (CFG.tool === 'pdf_watermark') {
      if (!selectedFiles[0]) return;
      preparedPaid = true;
      const res = await watermarkPdfFile(selectedFiles[0], {
        text: $('pdfWmText')?.value || 'CONFIDENTIAL',
        opacity: Number($('pdfWmOpacity')?.value || 0.24),
        fontSize: Number($('pdfWmSize')?.value || 38),
        colorHex: $('pdfWmColor')?.value || '#dc2626'
      }, setStatus);
      if (!(await chargeCreditIfNeeded(`PDF-WM-${res.pages}P`))) return;
      setBadges(['Diagonal Watermark Applied ✓', `${res.pages} Pages ✓`, `${res.kb} KB ✓`]);
      triggerDownload(res.blob, 'AuraFramePro-Watermarked.pdf');
      toast(`Watermarked PDF downloaded (${res.kb} KB)! Credits left: ${user.credits}`);
      return;
    }

    if (CFG.tool === 'pdf_compress') {
      if (!selectedFiles[0]) return;
      const targetKB = Number($('compressTargetKB')?.value || CFG.defaultKB || 200);
      const grayscale = Boolean($('compressGrayToggle')?.checked);
      if (!preparedBlob) {
        const res = await compressPdfToExactKB(selectedFiles[0], { targetKB, grayscale }, setStatus);
        drawPreviewCanvas(res.previewCanvas, true);
        preparedBlob = res.blob;
        preparedFilename = `AuraFramePro-Compressed-${res.kb}KB.pdf`;
        preparedPaid = true;
        setBadges([
          `Original: ${res.origKB} KB → New: ${res.kb} KB ✓`,
          { txt: res.hitTarget ? `Under ${targetKB} KB ✓` : `Smallest Floor: ${res.kb} KB (Try Grayscale)`, warn: !res.hitTarget },
          `${res.pages} Pages Verified ✓`
        ]);
        btn.textContent = `Download Clean ${res.kb} KB PDF (1 Credit)`;
        setStatus('');
        toast(`Ready! Compressed to ${res.kb} KB. Tap Download again to unlock clean PDF.`);
        return;
      }
      if (!(await chargeCreditIfNeeded(`PDF-COMP-${targetKB}KB`))) return;
      triggerDownload(preparedBlob, preparedFilename);
      toast(`Clean compressed PDF downloaded! Credits left: ${user.credits}`);
      return;
    }

    if (CFG.tool === 'pdf_to_img') {
      if (!selectedFiles[0]) return;
      const format = $('p2iFormatSelect')?.value || 'jpeg';
      const scale = Number($('p2iDpiSelect')?.value || 2.0);
      if (!preparedBlob) {
        const res = await pdfToImagesZip(selectedFiles[0], { format, scale }, setStatus);
        drawPreviewCanvas(res.previewCanvas, true);
        preparedBlob = res.blob;
        preparedFilename = `AuraFramePro-PDF-Pages-${res.pages}x.${format === 'png' ? 'png' : 'jpg'}.zip`;
        preparedPaid = true;
        setBadges([`${res.pages} HD Images Ready ✓`, `${res.kb} KB ZIP ✓`, '100% Offline ✓']);
        btn.textContent = `Download ${res.pages}-Image ZIP (${res.kb} KB • 1 Credit)`;
        setStatus('');
        toast(`Converted ${res.pages} pages! Tap Download again to unlock ZIP.`);
        return;
      }
      if (!(await chargeCreditIfNeeded(`PDF2IMG-${format.toUpperCase()}`))) return;
      triggerDownload(preparedBlob, preparedFilename);
      toast(`ZIP downloaded! Credits left: ${user.credits}`);
      return;
    }

    if (CFG.tool === 'redact_pdf') {
      if (!selectedFiles[0]) return;
      const totalBoxes = Object.values(redactionsByPage).reduce((s, a) => s + a.length, 0);
      if (!totalBoxes) { toast('Drag across any text on the preview page to draw at least one blackout box first.'); return; }
      preparedPaid = true;
      const res = await exportFlattenedRedactedPdf(selectedFiles[0], redactionsByPage, setStatus);
      if (!(await chargeCreditIfNeeded(`REDACT-PDF-${totalBoxes}B`))) return;
      setBadges([`${totalBoxes} Areas Permanently Destroyed ✓`, 'Text Flattened (Non-Copyable) ✓', `${res.kb} KB PDF ✓`]);
      triggerDownload(res.blob, 'AuraFramePro-Redacted-Flattened.pdf');
      toast(`Permanently redacted PDF downloaded! Credits left: ${user.credits}`);
      return;
    }

    if (CFG.tool === 'mask_id') {
      if (!loadedImg) return;
      if (!imgRedactions.length) { toast('Drag across the first 8 digits or sensitive area on the preview to mask it first.'); return; }
      preparedPaid = true;
      const cleanCanvas = renderRedactedImageCanvas(loadedImg, imgRedactions, {
        cleanScan: Boolean($('maskCleanToggle')?.checked),
        fillColor: $('maskColorSelect')?.value || '#000000',
        kycText: $('maskKycInput')?.value || ''
      });
      const blob = await new Promise((r) => cleanCanvas.toBlob(r, 'image/jpeg', 0.94));
      if (!(await chargeCreditIfNeeded(`MASK-ID-${imgRedactions.length}B`))) return;
      triggerDownload(blob, 'AuraFramePro-Masked-ID.jpg');
      toast(`Masked ID downloaded (${(blob.size / 1024).toFixed(1)} KB)! Credits left: ${user.credits}`);
      return;
    }

    if (['exif_strip', 'kyc_watermark', 'aadhaar_a4'].includes(CFG.tool)) {
      if (!preparedBlob) await runLiveImagePreview();
      if (!preparedBlob) return;
      if (!(await chargeCreditIfNeeded(preparedDna))) return;
      triggerDownload(preparedBlob, preparedFilename);
      toast(preparedPaid ? `Downloaded! Credits left: ${user.credits}` : 'Downloaded cleanly — 100% Free!');
    }
  } catch (err) {
    toast(err?.message || 'Processing error.');
  } finally {
    setStatus('');
    btn.disabled = false;
    if (btn.textContent === prev || btn.textContent.includes('...')) {
      if (!preparedBlob || !['pdf_compress', 'pdf_to_img'].includes(CFG.tool)) btn.textContent = prev;
    }
  }
});

// ==========================================
// FILE INPUTS, CONTROLS & LIVE RE-RENDER WIRING
// ==========================================
$('dropzone')?.addEventListener('click', () => $('fileInput')?.click());
$('addMoreBtn')?.addEventListener('click', () => $('fileInput')?.click());
$('fileInput')?.addEventListener('change', (e) => {
  handleUploadedFiles(e.target.files);
  e.target.value = '';
});
$('dropzone')?.addEventListener('dragover', (e) => e.preventDefault());
$('dropzone')?.addEventListener('drop', (e) => {
  e.preventDefault();
  handleUploadedFiles(e.dataTransfer.files);
});

// Aadhaar Front + Back Dual Inputs
$('frontInput')?.addEventListener('change', async (e) => {
  const f = e.target.files?.[0];
  if (!f) return;
  frontImg = await decodeImageFile(f);
  $('frontStatus').textContent = `Front loaded: ${f.name}`;
  $('workArea').style.display = 'block';
  runLiveImagePreview();
});
$('backInput')?.addEventListener('change', async (e) => {
  const f = e.target.files?.[0];
  if (!f) return;
  backImg = await decodeImageFile(f);
  $('backStatus').textContent = `Back loaded: ${f.name}`;
  $('workArea').style.display = 'block';
  runLiveImagePreview();
});

// Live preview re-triggers
['kycTextInput', 'kycDateInput', 'kycOpacityInput', 'kycColorInput', 'kycCleanToggle', 'exifFormatSelect', 'a4CleanToggle', 'a4KycInput', 'a4TargetKBInput', 'a4OutputType', 'maskCleanToggle', 'maskColorSelect'].forEach((id) => {
  $(id)?.addEventListener('input', () => runLiveImagePreview());
  $(id)?.addEventListener('change', () => runLiveImagePreview());
});
['compressTargetKB', 'compressGrayToggle', 'p2iFormatSelect', 'p2iDpiSelect'].forEach((id) => {
  $(id)?.addEventListener('change', () => { preparedBlob = null; });
});
$('splitModeSelect')?.addEventListener('change', (e) => {
  const isZip = e.target.value === 'all_zip';
  if ($('splitRangeWrap')) $('splitRangeWrap').style.display = isZip ? 'none' : 'block';
  $('actionBtn').textContent = isZip ? 'Split Every Page into ZIP (1 Credit)' : 'Extract Selected Pages (100% Free)';
});

// Redact controls
if (['redact_pdf', 'mask_id'].includes(CFG.tool)) {
  initInteractiveRedactCanvas();
  $('redactUndoBtn')?.addEventListener('click', () => {
    if (CFG.tool === 'redact_pdf') (redactionsByPage[redactPageNum] || []).pop();
    else imgRedactions.pop();
    redrawInteractiveRedactCanvas();
  });
  $('redactClearBtn')?.addEventListener('click', () => {
    if (CFG.tool === 'redact_pdf') redactionsByPage[redactPageNum] = [];
    else imgRedactions = [];
    redrawInteractiveRedactCanvas();
  });
  $('redactPrevBtn')?.addEventListener('click', () => {
    if (redactPageNum > 1) loadRedactPdfPage(redactPageNum - 1);
  });
  $('redactNextBtn')?.addEventListener('click', () => {
    if (redactPageNum < redactTotalPages) loadRedactPdfPage(redactPageNum + 1);
  });
}

// Default today's date in KYC watermark
if ($('kycDateInput')) {
  const d = new Date();
  $('kycDateInput').value = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

// ==========================================
// AUTH, WALLET, DODO CHECKOUT & REFERRAL WIRING
// ==========================================
const params = new URLSearchParams(window.location.search);
const incomingRef = (params.get('ref') || '').trim().toUpperCase();
if (incomingRef && /^[A-Z0-9-]{4,24}$/.test(incomingRef)) localStorage.setItem('af_ref_code', incomingRef);

function openAuth(mode = 'login') {
  authMode = mode;
  $('authTitle').textContent = mode === 'login' ? 'Sign In to Credit Wallet' : 'Create Credit Wallet';
  $('authSubmitBtn').textContent = mode === 'login' ? 'Sign In' : 'Create Account';
  $('authSwitchBtn').textContent = mode === 'login' ? 'Need an account? Create Wallet' : 'Already have an account? Sign In';
  $('authModal').classList.add('open');
}

$('buyBtn')?.addEventListener('click', () => $('packsSection')?.scrollIntoView({ behavior: 'smooth' }));
$('authBtn')?.addEventListener('click', () => {
  if (user) {
    token = ''; user = null; localStorage.removeItem('af_token'); updateWalletUI(); toast('Signed out.');
  } else openAuth('login');
});
$('authCloseBtn')?.addEventListener('click', () => $('authModal').classList.remove('open'));
$('authSwitchBtn')?.addEventListener('click', () => openAuth(authMode === 'login' ? 'register' : 'login'));
$('authSubmitBtn')?.addEventListener('click', async () => {
  const email = $('emailInput').value.trim();
  const password = $('passInput').value;
  try {
    const endpoint = authMode === 'login' ? '/api/auth/login' : '/api/auth/register';
    const refCode = localStorage.getItem('af_ref_code') || '';
    const data = await api(endpoint, { method: 'POST', body: JSON.stringify({ email, password, refCode }) });
    token = data.token;
    localStorage.setItem('af_token', token);
    user = data.user;
    updateWalletUI();
    $('authModal').classList.remove('open');
    toast(authMode === 'login' ? 'Signed in!' : 'Wallet created!');
  } catch (err) {
    toast(err.message);
  }
});

document.querySelectorAll('.pack-buy').forEach((btn) => {
  btn.addEventListener('click', async () => {
    if (!user) { openAuth('register'); toast('Sign in first so credits go to your wallet.'); return; }
    btn.disabled = true;
    try {
      trackVisitEvent('checkout_click', `w2:${CFG.tool}`);
      const data = await api('/api/checkout', { method: 'POST', body: JSON.stringify({ packId: btn.dataset.pack }) });
      if (data.checkout_url) window.location.href = data.checkout_url;
      else toast('Checkout URL not returned.');
    } catch (err) {
      toast(err.message);
    } finally {
      btn.disabled = false;
    }
  });
});

$('refSignInBtn')?.addEventListener('click', () => openAuth('register'));
$('copyRefBtn')?.addEventListener('click', async () => {
  const link = $('refLinkInput')?.value || '';
  if (!link) return;
  trackVisitEvent('referral_share', 'copy');
  try { await navigator.clipboard.writeText(link); toast('Referral link copied!'); } catch { toast(link); }
});
$('waRefBtn')?.addEventListener('click', () => {
  const link = $('refLinkInput')?.value || '';
  if (!link) return;
  trackVisitEvent('referral_share', 'whatsapp');
  window.open(`https://wa.me/?text=${encodeURIComponent(`Try AuraFrame Pro offline PDF, Passport & Privacy tools in your browser (+25 free bonus credits): ${link}`)}`, '_blank', 'noopener');
});

refreshMe();

function trackVisitEvent(eventName = 'page_view', detail = '') {
  try {
    const payload = JSON.stringify({
      event: eventName,
      detail,
      path: location.pathname || '/',
      referrer: document.referrer || '',
      screen: `${window.screen?.width || 0}x${window.screen?.height || 0}`,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || ''
    });
    const url = `${API_BASE}/api/track`;
    if (navigator.sendBeacon) navigator.sendBeacon(url, new Blob([payload], { type: 'application/json' }));
    else fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload, keepalive: true }).catch(() => {});
  } catch {}
}
if (!sessionStorage.getItem('af_visit_logged')) {
  sessionStorage.setItem('af_visit_logged', '1');
  trackVisitEvent('page_view', `w2:${CFG.tool}`);
}

/* afPaymentSyncV22 */
(async () => {
  const p = new URLSearchParams(window.location.search);
  if (p.get('payment') !== 'success') return;
  window.history.replaceState({}, '', window.location.pathname);
  const bar = document.createElement('div');
  bar.style.cssText = 'position:fixed;bottom:18px;left:50%;transform:translateX(-50%);background:#16a34a;color:#fff;padding:12px 18px;border-radius:10px;font:600 14px system-ui;z-index:99999;box-shadow:0 8px 24px rgba(0,0,0,.35)';
  bar.textContent = 'Payment received! Syncing your credits...';
  document.body.appendChild(bar);
  const tk = localStorage.getItem('af_token');
  if (!tk) { setTimeout(() => bar.remove(), 4000); return; }
  let start = null;
  for (let i = 0; i < 8; i++) {
    try {
      const r = await fetch('https://auraframe-pro-api-production.up.railway.app/api/me', { headers: { Authorization: `Bearer ${tk}` } });
      if (r.ok) {
        const u = await r.json();
        const cur = Number(u.credits ?? 0);
        if (start === null) start = cur;
        if (cur > start || (i >= 1 && cur >= 100)) {
          bar.textContent = `Credits added! Balance: ${cur} credits ready.`;
          setTimeout(() => window.location.reload(), 900);
          return;
        }
      }
    } catch {}
    await new Promise(r => setTimeout(r, 2000));
  }
  window.location.reload();
})();
