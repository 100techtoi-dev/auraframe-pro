import { AuraBus, sendTelemetryEvent } from './aura-bus.js';
import { getAuraWasm } from './aura-wasm.js';
import {
  analyzeImage,
  generatePsychologyProfile,
  renderProcessedCanvas,
  lastRenderStats,
  refineVisionWithNativeDetector,
  mountInstantLookStrip,
  highlightActiveLook
} from './engine.js';

import {
  PASSPORT_PRESETS,
  PASSPORT_BGS,
  PRODUCT_PRESETS,
  DOC_PRESETS,
  DSLR_MODES,
  NOCROP_PRESETS,
  NOCROP_FILLS,
  CUSTOM_PIXEL_PRESETS,
  clearAiImageCache,
  clearProductAiCache,
  getPersonMaskCanvas,
  detectPortraitGeometry,
  composePassportCanvas,
  renderSignatureCanvas,
  renderDocumentScanCanvas,
  buildExactKBPdfBlob,
  composeDslrStudioCanvas,
  renderNoCropCanvas,
  renderCustomCropCanvas,
  exportDecimalKBBlob,
  getProductCutoutMask,
  composeProductStageCanvas,
  drawCheckerboard,
  exportExactKBBlob,
  exportCanvasBlob,
  bakePreviewWatermark,
  createZipFromEntries
} from './ai-studio.js';

const API_BASE = 'https://auraframe-pro-api-production.up.railway.app';
const $ = (id) => document.getElementById(id);

let token = localStorage.getItem('af_token') || '';
let user = null;
let authMode = 'login';
let deferredInstall = null;

// Active studio state
let activeMode = 'passport'; // 'passport' | 'scanner' | 'custom' | 'product' | 'studio' | 'nocrop'
let selectedPassportId = 'in_passport';
let presetSearchTerm = '';
let selectedPassportBg = '#FFFFFF';
let makePrintSheet = false;
let stampEnabled = false;
let selectedProductId = 'amazon_white';
let selectedDocId = 'pdf_200';
let selectedDslrMode = 'bokeh';
let selectedNoCropId = 'wa_dp';
let selectedNoCropFill = 'blur';
let activeStudioSeed = 0;

// Custom Crop + Exact Pixel + Decimal KB state
const customState = {
  width: 1200,
  height: 700,
  targetKB: '',       // supports 0.1, 0.5, 1, 1.5, 15, 50, etc.
  minPossible: false,
  autoScale: false,
  format: 'jpeg',     // 'jpeg' | 'webp'
  zoom: 1.0,
  panX: 0,
  panY: 0,
  rotateDeg: 0,
  bgHex: '#FFFFFF',
  dpi: 300
};

let loadedImg = null;
let pdfPageImgs = [];
let batchFiles = [];
let imgStats = null;
let currentProfile = null;
let originalPreviewCanvas = null;
let enhancedPreviewCanvas = null;
let latestCleanCanvas = null;
let latestPreparedBlob = null;
let latestExportMeta = { filename: 'AuraFramePro.jpg', minKB: 0, maxKB: 0, format: 'jpeg', free: false, kb: 0 };
let renderJobSeq = 0;

const nowD = new Date();
const todayStr = `${String(nowD.getDate()).padStart(2, '0')}/${String(nowD.getMonth() + 1).padStart(2, '0')}/${nowD.getFullYear()}`;
if ($('stampDateInput')) $('stampDateInput').value = todayStr;

function toast(msg) {
  const el = $('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), 3600);
}

function setAiStatus(msg = '') {
  const el = $('aiStatusBar');
  if (!el) return;
  if (!msg) {
    el.style.display = 'none';
    el.textContent = '';
  } else {
    el.style.display = 'block';
    el.textContent = msg;
  }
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
      const myLink = `https://auraframe-pro.auraframepro.workers.dev/?ref=${encodeURIComponent(user.ref_code || '')}`;
      $('refLinkInput').value = myLink;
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

// ==========================================
// BUILD PRESET CONTROLS
// ==========================================
function syncCustomInputsFromState() {
  if (!$('customWInput')) return;
  $('customWInput').value = customState.width;
  $('customHInput').value = customState.height;
  $('customKBInput').value = customState.minPossible ? '' : customState.targetKB;
  $('customKBInput').disabled = customState.minPossible;
  $('customFormatSelect').value = customState.format;
  if ($('customDpiSelect')) $('customDpiSelect').value = String(customState.dpi || 0);
  $('customMinToggle').checked = customState.minPossible;
  $('customAutoScaleToggle').checked = customState.autoScale;
  $('cropZoomSlider').value = String(customState.zoom);
  $('cropPanXSlider').value = String(customState.panX);
  $('cropPanYSlider').value = String(customState.panY);
  $('cropRotSlider').value = String(customState.rotateDeg);
  $('cropZoomVal').textContent = `${Number(customState.zoom).toFixed(2)}×`;
  $('cropPanXVal').textContent = `${Math.round(customState.panX * 100)}%`;
  $('cropPanYVal').textContent = `${Math.round(customState.panY * 100)}%`;
  $('cropRotVal').textContent = `${customState.rotateDeg}°`;
}

function renderModeControls() {
  const q = presetSearchTerm.trim().toLowerCase();
  const visiblePassports = PASSPORT_PRESETS.filter((p) =>
    !q || p.id === selectedPassportId || p.name.toLowerCase().includes(q) || p.sub.toLowerCase().includes(q)
  );
  $('passportPresetGrid').innerHTML = visiblePassports.map((p) => `
    <button class="preset-btn ${p.id === selectedPassportId ? 'active' : ''}" data-pid="${p.id}" type="button">
      <strong>${p.name}</strong>
      <span>${p.sub}</span>
    </button>
  `).join('');

  $('passportBgPicks').innerHTML = PASSPORT_BGS.map((b) => `
    <button class="bg-chip ${b.hex === selectedPassportBg ? 'active' : ''}" data-hex="${b.hex}" type="button">
      <span class="bg-dot" style="background:${b.hex}"></span>${b.label}
    </button>
  `).join('');

  $('productPresetGrid').innerHTML = PRODUCT_PRESETS.map((p) => `
    <button class="preset-btn ${p.id === selectedProductId ? 'active' : ''}" data-prod="${p.id}" type="button">
      <strong>${p.name}</strong>
      <span>${p.sub}</span>
    </button>
  `).join('');

  $('docPresetGrid').innerHTML = DOC_PRESETS.map((p) => `
    <button class="preset-btn ${p.id === selectedDocId ? 'active' : ''}" data-did="${p.id}" type="button">
      <strong>${p.name}</strong>
      <span>${p.sub}</span>
    </button>
  `).join('');

  $('dslrModeGrid').innerHTML = DSLR_MODES.map((m) => `
    <button class="preset-btn ${m.id === selectedDslrMode ? 'active' : ''}" data-dslr="${m.id}" type="button">
      <strong>${m.name}</strong>
      <span>${m.tag}</span>
    </button>
  `).join('');

  $('nocropPresetGrid').innerHTML = NOCROP_PRESETS.map((p) => `
    <button class="preset-btn ${p.id === selectedNoCropId ? 'active' : ''}" data-nc="${p.id}" type="button">
      <strong>${p.name}</strong>
      <span>${p.sub}</span>
    </button>
  `).join('');

  $('nocropFillPicks').innerHTML = NOCROP_FILLS.map((f) => `
    <button class="bg-chip ${f.id === selectedNoCropFill ? 'active' : ''}" data-ncfill="${f.id}" type="button">
      ${f.label}
    </button>
  `).join('');

  if ($('customPixelPicks')) {
    $('customPixelPicks').innerHTML = CUSTOM_PIXEL_PRESETS.map((p) => `
      <button class="bg-chip ${p.w === customState.width && p.h === customState.height ? 'active' : ''}" data-cpw="${p.w}" data-cph="${p.h}" type="button">
        ${p.label}
      </button>
    `).join('');

    const kbChips = [
      { id: 'min', label: 'Min-to-Min' },
      { id: '0.5', label: '0.5 KB' },
      { id: '1',   label: '1 KB' },
      { id: '5',   label: '5 KB' },
      { id: '10',  label: '10 KB' },
      { id: '15',  label: '15 KB' },
      { id: '20',  label: '20 KB' },
      { id: '50',  label: '50 KB' },
      { id: '100', label: '100 KB' }
    ];
    $('customKBPicks').innerHTML = kbChips.map((k) => {
      const isAct = (k.id === 'min' && customState.minPossible) || (!customState.minPossible && String(customState.targetKB) === k.id);
      return `<button class="bg-chip ${isAct ? 'active' : ''}" data-ckb="${k.id}" type="button">${k.label}</button>`;
    }).join('');
    syncCustomInputsFromState();
  }

  const curPassport = PASSPORT_PRESETS.find((p) => p.id === selectedPassportId) || PASSPORT_PRESETS[0];
  const isSig = curPassport.type === 'signature';
  $('passportExtraRow').style.display = isSig ? 'none' : 'flex';
  $('stampRow').style.display = isSig ? 'none' : 'block';
  if (curPassport.sheetLabel) $('sheetToggleLabel').textContent = curPassport.sheetLabel;
  $('sheetToggle').checked = makePrintSheet;
  $('stampToggle').checked = stampEnabled;
  $('stampInputs').style.display = stampEnabled ? 'grid' : 'none';

  const curDoc = DOC_PRESETS.find((p) => p.id === selectedDocId) || DOC_PRESETS[0];
  $('pdfPagesBar').style.display = curDoc.isPdf ? 'flex' : 'none';
  $('pdfPagesCount').textContent = `${Math.max(1, pdfPageImgs.length)} Page${pdfPageImgs.length > 1 ? 's' : ''} in PDF`;
  $('clearPdfPagesBtn').style.display = pdfPageImgs.length > 1 ? 'inline-flex' : 'none';

  $('passportPresetGrid').querySelectorAll('.preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedPassportId = btn.dataset.pid;
      const picked = PASSPORT_PRESETS.find((p) => p.id === selectedPassportId);
      if (picked?.defaultBg) selectedPassportBg = picked.defaultBg;
      renderModeControls();
      if (loadedImg) runActiveMode();
    });
  });

  $('passportBgPicks').querySelectorAll('.bg-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedPassportBg = btn.dataset.hex;
      renderModeControls();
      if (loadedImg) runActiveMode();
    });
  });

  $('productPresetGrid').querySelectorAll('.preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedProductId = btn.dataset.prod;
      renderModeControls();
      if (loadedImg) runActiveMode();
    });
  });

  $('docPresetGrid').querySelectorAll('.preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedDocId = btn.dataset.did;
      renderModeControls();
      if (loadedImg) runActiveMode();
    });
  });

  $('dslrModeGrid').querySelectorAll('.preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedDslrMode = btn.dataset.dslr;
      renderModeControls();
      if (loadedImg) runActiveMode();
    });
  });

  $('nocropPresetGrid').querySelectorAll('.preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedNoCropId = btn.dataset.nc;
      renderModeControls();
      if (loadedImg) runActiveMode();
    });
  });

  $('nocropFillPicks').querySelectorAll('.bg-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedNoCropFill = btn.dataset.ncfill;
      renderModeControls();
      if (loadedImg) runActiveMode();
    });
  });

  if ($('customPixelPicks')) {
    $('customPixelPicks').querySelectorAll('.bg-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        const w = Number(btn.dataset.cpw);
        const h = Number(btn.dataset.cph);
        if (w === 0 && loadedImg) {
          customState.width = loadedImg.naturalWidth;
          customState.height = loadedImg.naturalHeight;
        } else if (w > 0) {
          customState.width = w;
          customState.height = h;
        }
        renderModeControls();
        if (loadedImg) runActiveMode();
      });
    });

    $('customKBPicks').querySelectorAll('.bg-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = btn.dataset.ckb;
        if (val === 'min') {
          customState.minPossible = true;
          customState.targetKB = '';
        } else {
          customState.minPossible = false;
          customState.targetKB = val;
          if (Number(val) <= 2) customState.format = 'webp';
        }
        renderModeControls();
        if (loadedImg) runActiveMode();
      });
    });
  }
}

function updateModeChrome() {
  document.querySelectorAll('.mode-tab').forEach((t) => {
    t.classList.toggle('active', t.dataset.mode === activeMode);
  });

  const copyMap = {
    passport: {
      title: 'Tap to Upload Selfie or Paper Signature',
      sub: 'Auto white background • Name & Date stamp • OJAS 15 KB / UPSC / PSC / Voter ID • 8-Photo Sheet',
      splitRight: 'Portal Ready'
    },
    scanner: {
      title: 'Tap to Upload Marksheet, Aadhaar or Certificate Photo',
      sub: 'Removes yellow shadows • Combines multiple pages into 1 crisp A4 PDF under 200 KB or 500 KB',
      splitRight: 'Flatbed Clean'
    },
    custom: {
      title: 'Tap to Upload Photo for Manual Crop, Exact Pixels & 0.1 KB Size',
      sub: 'Type any pixels (e.g. 1200×700) • Drag to crop • Hit 0.1 KB, 1 KB, 15 KB or Minimum-to-Minimum size',
      splitRight: 'Exact Crop'
    },
    product: {
      title: 'Tap to Upload Any Product (Saree, Jewelry, Shoe, Bottle)',
      sub: 'Universal AI Cutout • Pure Amazon/Meesho White, Marble & Transparent PNG • 100% On-Device',
      splitRight: 'Studio Stage'
    },
    studio: {
      title: 'Tap to Upload Any Portrait, Sunset or Night Photo',
      sub: 'True DSLR f/1.4 Bokeh • LinkedIn Studio Backdrops • 4-Pass GPU Local HDR',
      splitRight: 'Studio Enhanced'
    },
    nocrop: {
      title: 'Tap to Fit Any Photo for WhatsApp DP or Instagram (100% Free)',
      sub: 'Zero cropping • Soft blur or clean studio borders • Instant HD download with zero watermark',
      splitRight: 'No-Crop Fit'
    }
  };
  const c = copyMap[activeMode] || copyMap.passport;
  $('dropTitle').textContent = c.title;
  $('dropSub').textContent = c.sub;
  $('splitRightLabel').textContent = c.splitRight;

  $('passportBar').style.display = activeMode === 'passport' ? 'block' : 'none';
  $('scannerBar').style.display = activeMode === 'scanner' ? 'block' : 'none';
  if ($('customBar')) $('customBar').style.display = activeMode === 'custom' ? 'block' : 'none';
  $('productBar').style.display = activeMode === 'product' ? 'block' : 'none';
  $('studioBar').style.display = activeMode === 'studio' ? 'block' : 'none';
  $('nocropBar').style.display = activeMode === 'nocrop' ? 'block' : 'none';
  if ($('dragHint')) $('dragHint').style.display = activeMode === 'custom' ? 'block' : 'none';
  $('previewCanvas').style.touchAction = activeMode === 'custom' ? 'none' : 'auto';
  $('previewCanvas').style.cursor = activeMode === 'custom' ? 'grab' : 'default';

  $('autoBestBtn').style.display = activeMode === 'studio' ? 'inline-flex' : 'none';
  $('rerollBtn').style.display = activeMode === 'studio' ? 'inline-flex' : 'none';

  const lookStrip = document.getElementById('instantLookStrip');
  if (lookStrip) lookStrip.style.display = activeMode === 'studio' ? 'block' : 'none';
}

document.querySelectorAll('.mode-tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    activeMode = btn.dataset.mode;
    updateModeChrome();
    if (loadedImg) runActiveMode();
  });
});

$('sheetToggle').addEventListener('change', (e) => {
  makePrintSheet = e.target.checked;
  if (loadedImg && activeMode === 'passport') runActiveMode();
});

$('stampToggle').addEventListener('change', (e) => {
  stampEnabled = e.target.checked;
  $('stampInputs').style.display = stampEnabled ? 'grid' : 'none';
  if (loadedImg && activeMode === 'passport') runActiveMode();
});

let stampTimer = null;
const onStampType = () => {
  clearTimeout(stampTimer);
  stampTimer = setTimeout(() => {
    if (loadedImg && activeMode === 'passport' && stampEnabled) runActiveMode();
  }, 240);
};
$('stampNameInput').addEventListener('input', onStampType);
$('stampDateInput').addEventListener('input', onStampType);

$('addPdfPagesBtn').addEventListener('click', () => $('multiFileInput').click());
$('clearPdfPagesBtn').addEventListener('click', () => {
  if (!loadedImg) return;
  pdfPageImgs = [loadedImg];
  renderModeControls();
  runActiveMode();
});
$('multiFileInput').addEventListener('change', async (e) => {
  const files = Array.from(e.target.files || []).filter((f) => f.type.startsWith('image/'));
  e.target.value = '';
  if (!files.length) return;
  setAiStatus(`Loading ${files.length} extra page${files.length > 1 ? 's' : ''}...`);
  try {
    const imgs = await Promise.all(files.map(decodeImageFile));
    pdfPageImgs = [...pdfPageImgs, ...imgs].slice(0, 12);
    renderModeControls();
    runActiveMode();
    toast(`PDF now has ${pdfPageImgs.length} pages.`);
  } catch {
    setAiStatus('');
    toast('Could not decode one of the selected pages.');
  }
});

// ==========================================
// CUSTOM CROP, PIXELS & DECIMAL KB INPUT WIRING + DRAG-TO-PAN
// ==========================================
let customDebounce = null;
function scheduleCustomRun(fastPreviewOnly = false) {
  if (!loadedImg || activeMode !== 'custom') return;
  if (fastPreviewOnly) {
    const quick = renderCustomCropCanvas(loadedImg, customState);
    enhancedPreviewCanvas = makeDisplayCanvas(quick, 620, 'AURAFRAME PRO • EXACT CROP PREVIEW • ₹1 CLEAN');
    originalPreviewCanvas = null;
    drawSplitComparison();
  }
  clearTimeout(customDebounce);
  customDebounce = setTimeout(() => runActiveMode(), fastPreviewOnly ? 160 : 220);
}

if ($('customWInput')) {
  $('customWInput').addEventListener('input', (e) => {
    const v = Number(e.target.value);
    if (v >= 16 && v <= 4096) { customState.width = Math.round(v); scheduleCustomRun(true); }
  });
  $('customHInput').addEventListener('input', (e) => {
    const v = Number(e.target.value);
    if (v >= 16 && v <= 4096) { customState.height = Math.round(v); scheduleCustomRun(true); }
  });
  $('customKBInput').addEventListener('input', (e) => {
    customState.minPossible = false;
    $('customMinToggle').checked = false;
    customState.targetKB = e.target.value.trim();
    scheduleCustomRun(false);
  });
  if ($('passportSearchInput')) {
    $('passportSearchInput').addEventListener('input', (e) => {
      presetSearchTerm = e.target.value || '';
      renderModeControls();
    });
  }
  if ($('customDpiSelect')) {
    $('customDpiSelect').addEventListener('change', (e) => {
      customState.dpi = Number(e.target.value) || 0;
      if (loadedImg && activeMode === 'custom') runActiveMode();
    });
  }
  $('customFormatSelect').addEventListener('change', (e) => {
    customState.format = e.target.value;
    if (loadedImg && activeMode === 'custom') runActiveMode();
  });
  $('customMinToggle').addEventListener('change', (e) => {
    customState.minPossible = e.target.checked;
    $('customKBInput').disabled = customState.minPossible;
    if (customState.minPossible) $('customKBInput').value = '';
    renderModeControls();
    if (loadedImg && activeMode === 'custom') runActiveMode();
  });
  $('customAutoScaleToggle').addEventListener('change', (e) => {
    customState.autoScale = e.target.checked;
    if (loadedImg && activeMode === 'custom') runActiveMode();
  });
  $('cropZoomSlider').addEventListener('input', (e) => {
    customState.zoom = Number(e.target.value);
    $('cropZoomVal').textContent = `${customState.zoom.toFixed(2)}×`;
    scheduleCustomRun(true);
  });
  $('cropPanXSlider').addEventListener('input', (e) => {
    customState.panX = Number(e.target.value);
    $('cropPanXVal').textContent = `${Math.round(customState.panX * 100)}%`;
    scheduleCustomRun(true);
  });
  $('cropPanYSlider').addEventListener('input', (e) => {
    customState.panY = Number(e.target.value);
    $('cropPanYVal').textContent = `${Math.round(customState.panY * 100)}%`;
    scheduleCustomRun(true);
  });
  $('cropRotSlider').addEventListener('input', (e) => {
    customState.rotateDeg = Number(e.target.value);
    $('cropRotVal').textContent = `${customState.rotateDeg}°`;
    scheduleCustomRun(true);
  });
  $('resetCropBtn').addEventListener('click', () => {
    customState.zoom = 1.0;
    customState.panX = 0;
    customState.panY = 0;
    customState.rotateDeg = 0;
    syncCustomInputsFromState();
    if (loadedImg && activeMode === 'custom') runActiveMode();
  });
}

// Finger / Mouse Drag-to-Crop directly on preview canvas
let dragActive = false;
let dragStartX = 0, dragStartY = 0, dragBasePanX = 0, dragBasePanY = 0;
const pCanvas = $('previewCanvas');
pCanvas.addEventListener('pointerdown', (e) => {
  if (activeMode !== 'custom' || !loadedImg) return;
  dragActive = true;
  dragStartX = e.clientX;
  dragStartY = e.clientY;
  dragBasePanX = customState.panX;
  dragBasePanY = customState.panY;
  pCanvas.style.cursor = 'grabbing';
  try { pCanvas.setPointerCapture(e.pointerId); } catch {}
});
pCanvas.addEventListener('pointermove', (e) => {
  if (!dragActive || activeMode !== 'custom' || !loadedImg) return;
  const rect = pCanvas.getBoundingClientRect();
  const dx = (e.clientX - dragStartX) / Math.max(80, rect.width * 0.55);
  const dy = (e.clientY - dragStartY) / Math.max(80, rect.height * 0.55);
  customState.panX = Math.max(-1, Math.min(1, +(dragBasePanX + dx).toFixed(3)));
  customState.panY = Math.max(-1, Math.min(1, +(dragBasePanY + dy).toFixed(3)));
  if ($('cropPanXSlider')) {
    $('cropPanXSlider').value = String(customState.panX);
    $('cropPanYSlider').value = String(customState.panY);
    $('cropPanXVal').textContent = `${Math.round(customState.panX * 100)}%`;
    $('cropPanYVal').textContent = `${Math.round(customState.panY * 100)}%`;
  }
  scheduleCustomRun(true);
});
const endDrag = () => {
  if (!dragActive) return;
  dragActive = false;
  pCanvas.style.cursor = activeMode === 'custom' ? 'grab' : 'default';
};
pCanvas.addEventListener('pointerup', endDrag);
pCanvas.addEventListener('pointercancel', endDrag);

// ==========================================
// SPLIT COMPARISON RENDERER
// ==========================================
function drawSplitComparison() {
  if (!enhancedPreviewCanvas) return;
  const out = $('previewCanvas');
  const w = enhancedPreviewCanvas.width;
  const h = enhancedPreviewCanvas.height;
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d');

  if (!originalPreviewCanvas) {
    ctx.drawImage(enhancedPreviewCanvas, 0, 0);
    return;
  }

  const pct = Number($('splitSlider').value) / 100;
  const splitX = Math.round(w * pct);

  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(originalPreviewCanvas, 0, 0, w, h);
  if (splitX > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, splitX, h);
    ctx.clip();
    ctx.drawImage(enhancedPreviewCanvas, 0, 0);
    ctx.restore();
  }
  if (pct > 0.02 && pct < 0.98) {
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(splitX, 0);
    ctx.lineTo(splitX, h);
    ctx.stroke();
  }
}

function makeDisplayCanvas(cleanCanvas, minDisplayW = 540, wmText = '', showChecker = false) {
  const scale = cleanCanvas.width < minDisplayW
    ? Math.min(3.5, minDisplayW / Math.max(1, cleanCanvas.width))
    : Math.min(1, 860 / Math.max(cleanCanvas.width, cleanCanvas.height));
  const dw = Math.max(1, Math.round(cleanCanvas.width * scale));
  const dh = Math.max(1, Math.round(cleanCanvas.height * scale));
  const disp = document.createElement('canvas');
  disp.width = dw;
  disp.height = dh;
  const dctx = disp.getContext('2d');
  if (showChecker) drawCheckerboard(dctx, dw, dh, 18);
  dctx.imageSmoothingEnabled = true;
  dctx.drawImage(cleanCanvas, 0, 0, dw, dh);
  if (wmText) bakePreviewWatermark(dctx, dw, dh, wmText);
  return disp;
}

// ==========================================
// UNIFIED MODE RUNNERS
// ==========================================
async function runPassportMode(jobId) {
  const preset = PASSPORT_PRESETS.find((p) => p.id === selectedPassportId) || PASSPORT_PRESETS[0];
  const compEl = $('complianceRow');
  $('cuesRow').innerHTML = '';
  latestPreparedBlob = null;

  if (preset.type === 'signature') {
    setAiStatus('Cleaning paper shadow & extracting pure black ink...');
    const cleanSig = renderSignatureCanvas(loadedImg, preset);
    const packed = await exportExactKBBlob(cleanSig, { minKB: preset.minKB, maxKB: preset.maxKB, dpi: preset.dpi || 300 });
    if (jobId !== renderJobSeq) return;

    latestCleanCanvas = cleanSig;
    latestExportMeta = {
      filename: `AuraFramePro-${preset.id}-${preset.w}x${preset.h}.jpg`,
      minKB: preset.minKB,
      maxKB: preset.maxKB,
      dpi: preset.dpi || 300,
      format: 'jpeg',
      free: false,
      kb: packed.kb,
      dna: `SIG-${preset.id.toUpperCase()}`
    };

    originalPreviewCanvas = null;
    $('splitRow').style.display = 'none';
    enhancedPreviewCanvas = makeDisplayCanvas(cleanSig, 560, 'AURAFRAME PRO • SIGNATURE PREVIEW • ₹1 CLEAN');

    const checks = [
      'Pure White Paper ✓',
      'Crisp Black Ink ✓',
      `Exact ${preset.w}×${preset.h} px ✓`,
      `True ${preset.dpi || 300} DPI ✓`,
      `Size: ${packed.kb} KB (${preset.minKB}–${preset.maxKB} KB) ✓`
    ];
    compEl.style.display = 'flex';
    compEl.innerHTML = checks.map((c) => `<span class="ok-badge">${c}</span>`).join('');
    $('dnaInfo').textContent = `${preset.name} • Auto-Trimmed & Centered • ${packed.kb} KB JPEG`;
    $('downloadBtn').textContent = `Download ${preset.name} (${packed.kb} KB • 1 Credit)`;
    setAiStatus('');
    drawSplitComparison();
    return;
  }

  const [maskCanvas, geom] = await Promise.all([
    getPersonMaskCanvas(loadedImg, (s) => { if (jobId === renderJobSeq) setAiStatus(s); }),
    detectPortraitGeometry(loadedImg, imgStats?.vision, (s) => { if (jobId === renderJobSeq) setAiStatus(s); })
  ]);
  if (jobId !== renderJobSeq) return;

  setAiStatus('Applying studio lighting, official crop & exact-KB check...');
  geom.origW = loadedImg.naturalWidth;
  geom.origH = loadedImg.naturalHeight;

  const stamp = {
    enabled: stampEnabled,
    name: $('stampNameInput')?.value || '',
    date: $('stampDateInput')?.value || ''
  };

  const baseProf = generatePsychologyProfile(imgStats, 0);
  const studioPolished = renderProcessedCanvas(loadedImg, baseProf, { maxEdge: 1400, watermark: false });
  const cleanOut = composePassportCanvas(studioPolished, maskCanvas, geom, preset, selectedPassportBg, makePrintSheet, stamp);

  const sizeOpts = makePrintSheet
    ? { minKB: 0, maxKB: 0, quality: 0.96, dpi: 300 }
    : { minKB: preset.minKB, maxKB: preset.maxKB, dpi: preset.dpi || 300 };
  const packed = await exportExactKBBlob(cleanOut, sizeOpts);
  if (jobId !== renderJobSeq) return;

  latestCleanCanvas = cleanOut;
  latestExportMeta = {
    filename: makePrintSheet
      ? `AuraFramePro-${preset.id}-4x6-PrintSheet.jpg`
      : `AuraFramePro-${preset.id}-${preset.w}x${preset.h}.jpg`,
    minKB: sizeOpts.minKB,
    maxKB: sizeOpts.maxKB,
    dpi: sizeOpts.dpi || 300,
    format: 'jpeg',
    free: false,
    kb: packed.kb,
    dna: `${preset.id.toUpperCase()}-${makePrintSheet ? 'SHEET' : `${preset.w}X${preset.h}`}`
  };

  originalPreviewCanvas = null;
  $('splitRow').style.display = 'none';
  enhancedPreviewCanvas = makeDisplayCanvas(
    cleanOut,
    makePrintSheet ? 820 : 540,
    makePrintSheet ? 'AURAFRAME PRO • 4×6 PRINT SHEET • ₹1 UNLOCK' : 'AURAFRAME PRO • OFFICIAL PREVIEW • ₹1 CLEAN'
  );

  const bgName = (PASSPORT_BGS.find((b) => b.hex === selectedPassportBg) || PASSPORT_BGS[0]).label;
  const checks = [
    maskCanvas ? `${bgName} Cutout ✓` : 'Auto Studio Crop ✓',
    Math.abs(geom.rollRad) > 0.022 ? 'Head Straightened ✓' : 'Face Centered ✓',
    makePrintSheet
      ? `${(preset.sheetCols || 4) * (preset.sheetRows || 2)} Photos • 4×6" 300 DPI ✓`
      : `Exact ${preset.w}×${preset.h} px ✓`,
    `True ${sizeOpts.dpi || 300} DPI ✓`,
    makePrintSheet
      ? `Print-Ready ${packed.kb} KB ✓`
      : `Size: ${packed.kb} KB (${preset.minKB}–${preset.maxKB} KB) ✓`
  ];
  if (stamp.enabled && (stamp.name.trim() || stamp.date.trim())) checks.push('Name/Date Stamped ✓');

  compEl.style.display = 'flex';
  compEl.innerHTML = checks.map((c) => `<span class="ok-badge">${c}</span>`).join('');
  $('dnaInfo').textContent = `${preset.name} • ${geom.method} • ${maskCanvas ? 'Neural Cutout Active' : 'Smart Framing'} • 100% On-Device`;
  $('downloadBtn').textContent = makePrintSheet
    ? `Download 4×6" Print Sheet (1 Credit)`
    : `Download ${preset.name} (${packed.kb} KB • 1 Credit)`;
  setAiStatus('');
  drawSplitComparison();
}

async function runCustomCropMode(jobId) {
  $('cuesRow').innerHTML = '';
  latestPreparedBlob = null;

  const cleanCropped = renderCustomCropCanvas(loadedImg, customState);
  const packed = await exportDecimalKBBlob(cleanCropped, {
    targetKB: customState.targetKB,
    minPossible: customState.minPossible,
    autoScale: customState.autoScale,
    format: customState.format,
    dpi: customState.dpi
  });
  if (jobId !== renderJobSeq) return;

  latestCleanCanvas = cleanCropped;
  latestPreparedBlob = packed.blob;
  latestExportMeta = {
    filename: `AuraFramePro-${packed.width}x${packed.height}-${packed.kb}KB.${packed.ext}`,
    minKB: 0,
    maxKB: 0,
    format: 'prepared',
    free: false,
    kb: packed.kb,
    dna: `CUSTOM-${packed.width}X${packed.height}-${packed.kb}KB`
  };

  originalPreviewCanvas = null;
  $('splitRow').style.display = 'none';
  enhancedPreviewCanvas = makeDisplayCanvas(cleanCropped, 620, 'AURAFRAME PRO • EXACT CROP PREVIEW • ₹1 CLEAN');

  const sizeTag = customState.minPossible
    ? `Min-to-Min: ${packed.kb} KB (${packed.bytes.toLocaleString()} B) ✓`
    : customState.targetKB
      ? (packed.hitTarget
          ? `Exact Size: ${packed.kb} KB (≤${customState.targetKB} KB) ✓`
          : `Floor at ${packed.width}×${packed.height}: ${packed.kb} KB (Enable Auto-Scale or WebP)`)
      : `HD Size: ${packed.kb} KB ✓`;

  const badges = [
    { txt: packed.scaled ? `Auto-Scaled ${packed.width}×${packed.height} px ✓` : `Exact ${packed.width}×${packed.height} px ✓`, warn: false },
    { txt: sizeTag, warn: Boolean(customState.targetKB && !packed.hitTarget) },
    { txt: packed.dpi ? `True ${packed.dpi} DPI ${packed.ext.toUpperCase()} ✓` : `Format: ${packed.ext.toUpperCase()} ✓`, warn: false },
    { txt: '100% On-Device ✓', warn: false }
  ];
  $('complianceRow').style.display = 'flex';
  $('complianceRow').innerHTML = badges.map((b) => `<span class="ok-badge ${b.warn ? 'warn' : ''}">${b.txt}</span>`).join('');
  $('dnaInfo').textContent = `Manual Crop (${customState.zoom.toFixed(2)}× zoom, ${customState.rotateDeg}° rot) • Output: ${packed.width}×${packed.height} px • ${packed.kb} KB (${packed.bytes.toLocaleString()} bytes)`;
  $('downloadBtn').textContent = `Download ${packed.width}×${packed.height} (${packed.kb} KB • 1 Credit)`;
  setAiStatus('');
  drawSplitComparison();
}

async function runProductMode(jobId) {
  const preset = PRODUCT_PRESETS.find((p) => p.id === selectedProductId) || PRODUCT_PRESETS[0];
  const compEl = $('complianceRow');
  $('cuesRow').innerHTML = '';
  latestPreparedBlob = null;

  const cutout = await getProductCutoutMask(loadedImg, (s) => {
    if (jobId === renderJobSeq) setAiStatus(s);
  });
  if (jobId !== renderJobSeq) return;

  setAiStatus('Polishing product light & building marketplace studio stage...');
  await new Promise((r) => setTimeout(r, 15));
  if (jobId !== renderJobSeq) return;

  const prodProf = generatePsychologyProfile(imgStats, 0);
  const polishedSrc = renderProcessedCanvas(loadedImg, prodProf, { maxEdge: 1600, watermark: false });
  const cleanStage = composeProductStageCanvas(polishedSrc, cutout, preset);

  latestCleanCanvas = cleanStage;
  latestExportMeta = {
    filename: `AuraFramePro-${preset.id}-${preset.w}x${preset.h}.${preset.format === 'png' ? 'png' : 'jpg'}`,
    minKB: 0,
    maxKB: 0,
    format: preset.format,
    free: false,
    dna: `PROD-${preset.id.toUpperCase()}`
  };

  originalPreviewCanvas = null;
  $('splitRow').style.display = 'none';
  enhancedPreviewCanvas = makeDisplayCanvas(
    cleanStage,
    680,
    preset.format === 'png' ? 'AURAFRAME PRO • ALPHA PNG PREVIEW • ₹1 HD' : 'AURAFRAME PRO • PRODUCT STUDIO • ₹1 HD',
    preset.bg === 'transparent'
  );

  const checks = [
    'Universal AI Cutout ✓',
    preset.badge,
    preset.shadow ? 'Studio Contact Shadow ✓' : 'Clean Alpha Edges ✓',
    `${preset.w}×${preset.h} HD ${preset.format.toUpperCase()} ✓`
  ];
  compEl.style.display = 'flex';
  compEl.innerHTML = checks.map((c) => `<span class="ok-badge">${c}</span>`).join('');
  $('dnaInfo').textContent = `ORMBG On-Device AI (${cutout.ms}ms) • WebGL2 Light-Box Polish • 100% Private • ₹0 Cloud Upload`;
  $('downloadBtn').textContent = `Download ${preset.name} ${preset.format.toUpperCase()} (1 Credit)`;
  setAiStatus('');
  drawSplitComparison();
}

async function runScannerMode(jobId) {
  const preset = DOC_PRESETS.find((p) => p.id === selectedDocId) || DOC_PRESETS[0];
  $('cuesRow').innerHTML = '';
  latestPreparedBlob = null;

  if (preset.isPdf) {
    const pages = pdfPageImgs.length ? pdfPageImgs : [loadedImg];
    const pdfRes = await buildExactKBPdfBlob(pages, preset, (s) => {
      if (jobId === renderJobSeq) setAiStatus(s);
    });
    if (jobId !== renderJobSeq) return;

    latestCleanCanvas = pdfRes.previewCanvas;
    latestPreparedBlob = pdfRes.blob;
    latestExportMeta = {
      filename: `AuraFramePro-${preset.id}-${pdfRes.pages}pages.pdf`,
      minKB: 0,
      maxKB: preset.maxKB,
      format: 'prepared',
      free: false,
      kb: pdfRes.kb,
      dna: `PDF-${preset.id.toUpperCase()}-${pdfRes.pages}P`
    };

    enhancedPreviewCanvas = makeDisplayCanvas(pdfRes.previewCanvas, 680, `AURAFRAME PRO • ${pdfRes.pages}-PAGE PDF PREVIEW • ₹1 HD`);
    const orig = document.createElement('canvas');
    orig.width = enhancedPreviewCanvas.width;
    orig.height = enhancedPreviewCanvas.height;
    orig.getContext('2d').drawImage(pages[0], 0, 0, orig.width, orig.height);
    originalPreviewCanvas = orig;

    $('splitRow').style.display = 'flex';
    $('splitSlider').value = '100';

    const checks = [
      'Shadows & Yellow Cast Removed ✓',
      `${pdfRes.pages} A4 Page${pdfRes.pages > 1 ? 's' : ''} Compiled ✓`,
      `Exact PDF: ${pdfRes.kb} KB (≤${preset.maxKB} KB) ✓`,
      '100% Offline in Browser ✓'
    ];
    $('complianceRow').style.display = 'flex';
    $('complianceRow').innerHTML = checks.map((c) => `<span class="ok-badge">${c}</span>`).join('');
    $('dnaInfo').textContent = `Multi-Page A4 PDF Compiler • Tap "+ Add More Pages" to combine marksheets & IDs • ${pdfRes.kb} KB`;
    $('downloadBtn').textContent = `Download ${pdfRes.pages}-Page PDF (${pdfRes.kb} KB • 1 Credit)`;
    setAiStatus('');
    drawSplitComparison();
    return;
  }

  setAiStatus('Removing shadows & yellow lighting...');
  await new Promise((r) => setTimeout(r, 15));
  if (jobId !== renderJobSeq) return;

  const cleanDoc = renderDocumentScanCanvas(loadedImg, preset);
  const packed = await exportExactKBBlob(cleanDoc, { minKB: preset.minKB, maxKB: preset.maxKB });
  if (jobId !== renderJobSeq) return;

  latestCleanCanvas = cleanDoc;
  latestExportMeta = {
    filename: `AuraFramePro-Scan-${preset.id}.jpg`,
    minKB: preset.minKB,
    maxKB: preset.maxKB,
    format: 'jpeg',
    free: false,
    kb: packed.kb,
    dna: `SCAN-${preset.id.toUpperCase()}`
  };

  enhancedPreviewCanvas = makeDisplayCanvas(cleanDoc, 680, 'AURAFRAME PRO • CLEAN SCAN PREVIEW • ₹1 HD');
  const orig = document.createElement('canvas');
  orig.width = enhancedPreviewCanvas.width;
  orig.height = enhancedPreviewCanvas.height;
  orig.getContext('2d').drawImage(loadedImg, 0, 0, orig.width, orig.height);
  originalPreviewCanvas = orig;

  $('splitRow').style.display = 'flex';
  $('splitSlider').value = '100';

  const checks = [
    'Shadows & Yellow Cast Removed ✓',
    preset.bw ? 'Crisp B&W Ink ✓' : 'True Color Stamps Kept ✓',
    `${cleanDoc.width}×${cleanDoc.height} px ✓`,
    preset.maxKB ? `Exact Size: ${packed.kb} KB (≤${preset.maxKB} KB) ✓` : `HD Size: ${packed.kb} KB ✓`
  ];
  $('complianceRow').style.display = 'flex';
  $('complianceRow').innerHTML = checks.map((c) => `<span class="ok-badge">${c}</span>`).join('');
  $('dnaInfo').textContent = `Flatbed Illumination Recovery • Zero Cloud Upload • ${packed.kb} KB JPEG`;
  $('downloadBtn').textContent = `Download Clean Scan (${packed.kb} KB • 1 Credit)`;
  setAiStatus('');
  drawSplitComparison();
}

async function runStudioMode(jobId, seed = activeStudioSeed) {
  activeStudioSeed = seed;
  highlightActiveLook(seed);
  $('complianceRow').style.display = 'none';
  latestPreparedBlob = null;

  currentProfile = generatePsychologyProfile(imgStats, seed);
  let maskCanvas = null;
  if (selectedDslrMode !== 'original') {
    maskCanvas = await getPersonMaskCanvas(loadedImg, (s) => { if (jobId === renderJobSeq) setAiStatus(s); });
    if (jobId !== renderJobSeq) return;
  }

  const gradedPreview = renderProcessedCanvas(loadedImg, currentProfile, {
    maxEdge: 760,
    watermark: false
  });
  const composited = composeDslrStudioCanvas(gradedPreview, maskCanvas, selectedDslrMode);

  const previewWithWm = document.createElement('canvas');
  previewWithWm.width = composited.width;
  previewWithWm.height = composited.height;
  const pctx = previewWithWm.getContext('2d');
  pctx.drawImage(composited, 0, 0);
  bakePreviewWatermark(pctx, previewWithWm.width, previewWithWm.height);
  enhancedPreviewCanvas = previewWithWm;

  const orig = document.createElement('canvas');
  orig.width = enhancedPreviewCanvas.width;
  orig.height = enhancedPreviewCanvas.height;
  orig.getContext('2d').drawImage(loadedImg, 0, 0, orig.width, orig.height);
  originalPreviewCanvas = orig;

  latestCleanCanvas = null;
  latestExportMeta = {
    filename: `AuraFramePro-${currentProfile.scene.id}-${selectedDslrMode}-${currentProfile.dna}.jpg`,
    minKB: 0,
    maxKB: 0,
    format: 'jpeg',
    free: false,
    dna: `${currentProfile.dna}-${selectedDslrMode.toUpperCase()}`
  };

  $('splitRow').style.display = 'flex';
  const modeLabel = (DSLR_MODES.find((m) => m.id === selectedDslrMode) || DSLR_MODES[0]).name;
  const chips = [...currentProfile.cues];
  if (maskCanvas && selectedDslrMode !== 'original') chips.unshift(`AI ${modeLabel}`);

  $('cuesRow').innerHTML = chips.map((c) => `<span class="chip">${c}</span>`).join('');
  $('dnaInfo').textContent = `${currentProfile.scene.strategy} • ${lastRenderStats.backend} (${lastRenderStats.ms}ms) • HD: ${loadedImg.naturalWidth}×${loadedImg.naturalHeight}`;
  $('downloadBtn').textContent = 'Download Clean HD (1 Credit)';
  setAiStatus('');
  drawSplitComparison();
}

async function runNoCropMode(jobId) {
  const preset = NOCROP_PRESETS.find((p) => p.id === selectedNoCropId) || NOCROP_PRESETS[0];
  $('cuesRow').innerHTML = '';
  latestPreparedBlob = null;

  const cleanFit = renderNoCropCanvas(loadedImg, preset, selectedNoCropFill);
  if (jobId !== renderJobSeq) return;

  latestCleanCanvas = cleanFit;
  latestExportMeta = {
    filename: `AuraFramePro-${preset.id}-${selectedNoCropFill}.jpg`,
    minKB: 0,
    maxKB: 0,
    format: 'jpeg',
    free: true,
    dna: `FREE-NOCROP-${preset.id.toUpperCase()}`
  };

  originalPreviewCanvas = null;
  $('splitRow').style.display = 'none';
  enhancedPreviewCanvas = makeDisplayCanvas(cleanFit, 680, '');

  const checks = [
    '100% Free • Zero Watermark ✓',
    'Zero Cropping ✓',
    `${preset.w}×${preset.h} HD ✓`,
    'No Account Needed ✓'
  ];
  $('complianceRow').style.display = 'flex';
  $('complianceRow').innerHTML = checks.map((c) => `<span class="ok-badge">${c}</span>`).join('');
  $('dnaInfo').textContent = `${preset.name} • Processed locally in your browser • Need Passport, Exam 15–50 KB, or 200 KB PDF? Tap tabs above.`;
  $('downloadBtn').textContent = `Download Free HD (${preset.name})`;
  setAiStatus('');
  drawSplitComparison();
}

async function runActiveMode(seed = activeStudioSeed) {
  if (!loadedImg || !imgStats) return;
  const jobId = ++renderJobSeq;
  try {
    const modeDetail = activeMode === 'passport' ? `passport:${selectedPassportId}`
      : activeMode === 'custom' ? `custom:${customState.width}x${customState.height}`
      : activeMode === 'product' ? `product:${selectedProductId}`
      : activeMode === 'scanner' ? `scanner:${selectedDocId}`
      : activeMode === 'nocrop' ? `nocrop:${selectedNoCropId}`
      : `studio:${selectedDslrMode}`;
    trackVisitEvent('mode_run', modeDetail);

    if (activeMode === 'passport') await runPassportMode(jobId);
    else if (activeMode === 'custom') await runCustomCropMode(jobId);
    else if (activeMode === 'product') await runProductMode(jobId);
    else if (activeMode === 'scanner') await runScannerMode(jobId);
    else if (activeMode === 'nocrop') await runNoCropMode(jobId);
    else await runStudioMode(jobId, seed);
    syncBatchDownloadLabel();
  } catch (err) {
    console.error(err);
    setAiStatus('');
    toast(err?.message || 'Processing error — please try another photo.');
  }
}

function loadFile(file) {
  if (!file || !file.type.startsWith('image/')) {
    toast('Please pick a valid image file.');
    return;
  }
  decodeImageFile(file).then((img) => {
    clearAiImageCache();
    clearProductAiCache();
    loadedImg = img;
    pdfPageImgs = [img];
    if (!loadFile._keepBatch) { batchFiles = []; updateBatchUI(); }
    imgStats = analyzeImage(img);
    activeStudioSeed = 0;

    mountInstantLookStrip(img, imgStats, 0, (s) => runActiveMode(s));
    const lookStrip = document.getElementById('instantLookStrip');
    if (lookStrip) lookStrip.style.display = activeMode === 'studio' ? 'block' : 'none';

    trackVisitEvent('photo_loaded', activeMode);
    refineVisionWithNativeDetector(img, imgStats, () => {
      if (loadedImg === img && activeMode === 'studio') {
        mountInstantLookStrip(img, imgStats, activeStudioSeed, (s) => runActiveMode(s));
        runActiveMode(activeStudioSeed);
      }
    });

    $('dropzone').style.display = 'none';
    $('stageWrap').classList.add('active');
    $('splitSlider').value = '100';
    renderModeControls();
    runActiveMode(0);
  }).catch(() => toast('Could not decode this image.'));
}

// ==========================================
// EVENT WIRING (AUTH, DODO CHECKOUT, FREE & PAID DOWNLOAD)
// ==========================================
$('compareBox').addEventListener('contextmenu', (e) => e.preventDefault());
window.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && ['s', 'p'].includes(e.key.toLowerCase())) {
    e.preventDefault();
    toast('Use the Download button below for clean full-resolution export.');
  }
  if (e.key === 'PrintScreen' && !latestExportMeta.free) {
    $('compareBox').classList.add('blur-guard');
    setTimeout(() => $('compareBox').classList.remove('blur-guard'), 900);
  }
});

$('dropzone').addEventListener('click', () => $('fileInput').click());
$('newPhotoBtn').addEventListener('click', () => $('fileInput').click());
$('fileInput').addEventListener('change', (e) => {
  loadFile(e.target.files[0]);
  e.target.value = '';
});
$('dropzone').addEventListener('dragover', (e) => e.preventDefault());
$('dropzone').addEventListener('drop', (e) => {
  e.preventDefault();
  loadFile(e.dataTransfer.files[0]);
});
$('splitSlider').addEventListener('input', drawSplitComparison);
$('autoBestBtn').addEventListener('click', () => runActiveMode(0));
$('rerollBtn').addEventListener('click', () => {
  const seed = Math.floor(Math.random() * 0xfffffffe) + 1;
  runActiveMode(seed);
});

$('buyBtn').addEventListener('click', () => {
  $('packsSection').scrollIntoView({ behavior: 'smooth' });
});

function openAuth(mode = 'login') {
  authMode = mode;
  $('authTitle').textContent = mode === 'login' ? 'Sign In to Credit Wallet' : 'Create Credit Wallet';
  $('authSubmitBtn').textContent = mode === 'login' ? 'Sign In' : 'Create Account';
  $('authSwitchBtn').textContent = mode === 'login' ? 'Need an account? Create Wallet' : 'Already have an account? Sign In';
  $('authModal').classList.add('open');
}

$('authBtn').addEventListener('click', () => {
  if (user) {
    token = '';
    user = null;
    localStorage.removeItem('af_token');
    updateWalletUI();
    toast('Signed out.');
  } else {
    openAuth('login');
  }
});
$('authCloseBtn').addEventListener('click', () => $('authModal').classList.remove('open'));
$('authSwitchBtn').addEventListener('click', () => openAuth(authMode === 'login' ? 'register' : 'login'));
$('authSubmitBtn').addEventListener('click', async () => {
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
      trackVisitEvent('checkout_click', activeMode);
      const data = await api('/api/checkout', {
        method: 'POST',
        body: JSON.stringify({ packId: btn.dataset.pack })
      });
      if (data.checkout_url) window.location.href = data.checkout_url;
      else toast('Checkout URL not returned.');
    } catch (err) {
      toast(err.message);
    } finally {
      btn.disabled = false;
    }
  });
});

function triggerBlobDownload(blob, filename) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

function updateBatchUI() {
  const bar = $('batchBar');
  if (!bar) return;
  if (batchFiles.length > 1) {
    bar.style.display = 'flex';
    $('batchCountLabel').textContent = `${batchFiles.length} Photos Queued for Bulk ZIP`;
  } else {
    bar.style.display = 'none';
  }
  syncBatchDownloadLabel();
}

function syncBatchDownloadLabel() {
  if (batchFiles.length <= 1) return;
  const isPdfDoc = activeMode === 'scanner' && (DOC_PRESETS.find((d) => d.id === selectedDocId)?.isPdf);
  if (isPdfDoc) {
    $('downloadBtn').textContent = `Download ${batchFiles.length}-Page Clean PDF (1 Credit)`;
  } else if (activeMode === 'nocrop') {
    $('downloadBtn').textContent = `Download Free ${batchFiles.length}-Photo ZIP (0 Credits)`;
  } else {
    $('downloadBtn').textContent = `Download ${batchFiles.length}-Photo Clean ZIP (${batchFiles.length} Credits)`;
  }
}

async function processSingleImageForBatch(img, index) {
  const pad = String(index + 1).padStart(2, '0');
  const stats = analyzeImage(img);

  if (activeMode === 'nocrop') {
    const preset = NOCROP_PRESETS.find((p) => p.id === selectedNoCropId) || NOCROP_PRESETS[0];
    const c = renderNoCropCanvas(img, preset, selectedNoCropFill);
    const packed = await exportCanvasBlob(c, { format: 'jpeg', quality: 0.96 });
    return { name: `${pad}-${preset.id}-${selectedNoCropFill}.jpg`, blob: packed.blob };
  }

  if (activeMode === 'custom') {
    const c = renderCustomCropCanvas(img, customState);
    const packed = await exportDecimalKBBlob(c, {
      targetKB: customState.targetKB,
      minPossible: customState.minPossible,
      autoScale: customState.autoScale,
      format: customState.format
    });
    return { name: `${pad}-${packed.width}x${packed.height}-${packed.kb}KB.${packed.ext}`, blob: packed.blob };
  }

  if (activeMode === 'scanner') {
    const preset = DOC_PRESETS.find((p) => p.id === selectedDocId) || DOC_PRESETS[0];
    const c = renderDocumentScanCanvas(img, preset);
    const packed = await exportExactKBBlob(c, { minKB: preset.minKB, maxKB: preset.maxKB });
    return { name: `${pad}-scan-${preset.id}-${packed.kb}KB.jpg`, blob: packed.blob };
  }

  if (activeMode === 'product') {
    const preset = PRODUCT_PRESETS.find((p) => p.id === selectedProductId) || PRODUCT_PRESETS[0];
    const cutout = await getProductCutoutMask(img);
    const prof = generatePsychologyProfile(stats, 0);
    const polished = renderProcessedCanvas(img, prof, { maxEdge: 1600, watermark: false });
    const stage = composeProductStageCanvas(polished, cutout, preset);
    const packed = await exportCanvasBlob(stage, { format: preset.format, quality: 0.96 });
    return { name: `${pad}-${preset.id}.${packed.ext}`, blob: packed.blob };
  }

  if (activeMode === 'studio') {
    const prof = generatePsychologyProfile(stats, activeStudioSeed);
    const hd = renderProcessedCanvas(img, prof, { maxEdge: 0, watermark: false });
    const mask = selectedDslrMode !== 'original' ? await getPersonMaskCanvas(img) : null;
    const comp = composeDslrStudioCanvas(hd, mask, selectedDslrMode);
    const packed = await exportCanvasBlob(comp, { format: 'jpeg', quality: 0.96 });
    return { name: `${pad}-studio-${selectedDslrMode}.jpg`, blob: packed.blob };
  }

  // Passport / Exam / Signature
  const preset = PASSPORT_PRESETS.find((p) => p.id === selectedPassportId) || PASSPORT_PRESETS[0];
  if (preset.type === 'signature') {
    const sig = renderSignatureCanvas(img, preset);
    const packed = await exportExactKBBlob(sig, { minKB: preset.minKB, maxKB: preset.maxKB, dpi: preset.dpi || 300 });
    return { name: `${pad}-${preset.id}-${packed.kb}KB.jpg`, blob: packed.blob };
  }
  const [mask, geom] = await Promise.all([
    getPersonMaskCanvas(img),
    detectPortraitGeometry(img, stats?.vision)
  ]);
  geom.origW = img.naturalWidth;
  geom.origH = img.naturalHeight;
  const stamp = {
    enabled: stampEnabled,
    name: $('stampNameInput')?.value || '',
    date: $('stampDateInput')?.value || ''
  };
  const baseProf = generatePsychologyProfile(stats, 0);
  const polished = renderProcessedCanvas(img, baseProf, { maxEdge: 1400, watermark: false });
  const out = composePassportCanvas(polished, mask, geom, preset, selectedPassportBg, makePrintSheet, stamp);
  const sizeOpts = makePrintSheet ? { minKB: 0, maxKB: 0, quality: 0.96, dpi: 300 } : { minKB: preset.minKB, maxKB: preset.maxKB, dpi: preset.dpi || 300 };
  const packed = await exportExactKBBlob(out, sizeOpts);
  return { name: `${pad}-${preset.id}${makePrintSheet ? '-4x6sheet' : ''}-${packed.kb}KB.jpg`, blob: packed.blob };
}

async function handleBatchSelection(fileList) {
  const valid = Array.from(fileList || []).filter((f) => f.type.startsWith('image/')).slice(0, 25);
  if (!valid.length) { toast('Please pick at least 2 valid image files.'); return; }
  if (valid.length === 1) {
    batchFiles = [];
    updateBatchUI();
    loadFile(valid[0]);
    return;
  }
  batchFiles = valid;
  loadFile._keepBatch = true;
  loadFile(valid[0]);
  setTimeout(() => { loadFile._keepBatch = false; }, 100);
  updateBatchUI();
  toast(`Bulk Mode active: ${valid.length} photos queued!`);
}

if ($('batchUploadBtn')) {
  $('batchUploadBtn').addEventListener('click', (e) => {
    e.stopPropagation();
    $('batchFileInput').click();
  });
}
if ($('addBatchBtn')) $('addBatchBtn').addEventListener('click', () => $('batchFileInput').click());
if ($('switchBatchBtn')) $('switchBatchBtn').addEventListener('click', () => $('batchFileInput').click());
if ($('clearBatchBtn')) {
  $('clearBatchBtn').addEventListener('click', () => {
    batchFiles = [];
    updateBatchUI();
    if (loadedImg) runActiveMode();
    toast('Exited Bulk Mode.');
  });
}
if ($('batchFileInput')) {
  $('batchFileInput').addEventListener('change', (e) => {
    handleBatchSelection(e.target.files);
    e.target.value = '';
  });
}

// Referral UI wiring
if ($('refSignInBtn')) $('refSignInBtn').addEventListener('click', () => openAuth('register'));
if ($('copyRefBtn')) {
  $('copyRefBtn').addEventListener('click', async () => {
    const link = $('refLinkInput')?.value || '';
    if (!link) return;
    trackVisitEvent('referral_share', 'copy');
    try {
      await navigator.clipboard.writeText(link);
      toast('Referral link copied! Share it to earn +25 free credits.');
    } catch {
      $('refLinkInput').select();
      document.execCommand('copy');
      toast('Referral link copied!');
    }
  });
}
if ($('waRefBtn')) {
  $('waRefBtn').addEventListener('click', () => {
    const link = $('refLinkInput')?.value || '';
    if (!link) return;
    trackVisitEvent('referral_share', 'whatsapp');
    const msg = `Fix Passport 8-Photo Sheets, UPSC/OJAS 15KB photos, 200KB PDFs & Amazon/Meesho product cutouts right in your browser (100% private, zero upload). Use my link to get +25 FREE bonus credits on your first pack: ${link}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener');
  });
}

$('downloadBtn').addEventListener('click', async () => {
  if (!loadedImg) return;
  const btn = $('downloadBtn');
  const prevLabel = btn.textContent;

  // BULK BATCH MODE (2 to 25 Photos -> 1 ZIP, or 1 Multi-Page PDF)
  if (batchFiles.length > 1) {
    const isPdfDoc = activeMode === 'scanner' && (DOC_PRESETS.find((d) => d.id === selectedDocId)?.isPdf);
    const isFreeBatch = activeMode === 'nocrop';
    const creditsNeeded = isFreeBatch ? 0 : (isPdfDoc ? 1 : batchFiles.length);

    if (creditsNeeded > 0) {
      if (!user) { openAuth('login'); toast(`Sign in to export ${batchFiles.length} clean files.`); return; }
      if (user.credits < creditsNeeded) {
        $('packsSection').scrollIntoView({ behavior: 'smooth' });
        toast(`Need ${creditsNeeded} credits for this ${batchFiles.length}-photo batch (you have ${user.credits}).`);
        return;
      }
    }

    btn.disabled = true;
    try {
      if (isPdfDoc) {
        const preset = DOC_PRESETS.find((d) => d.id === selectedDocId) || DOC_PRESETS[0];
        setAiStatus(`Decoding ${batchFiles.length} pages for clean A4 PDF...`);
        const imgs = [];
        for (let i = 0; i < batchFiles.length; i++) {
          imgs.push(await decodeImageFile(batchFiles[i]));
        }
        const pdfRes = await buildExactKBPdfBlob(imgs, preset, (s) => setAiStatus(s));
        const res = await api('/api/credits/spend', {
          method: 'POST',
          body: JSON.stringify({ dna: `BATCH-PDF-${imgs.length}P`, count: 1 })
        });
        user.credits = res.credits;
        updateWalletUI();
        trackVisitEvent('batch_zip', `pdf:${imgs.length}`);
        triggerBlobDownload(pdfRes.blob, `AuraFramePro-${preset.id}-${imgs.length}pages.pdf`);
        toast(`Downloaded ${imgs.length}-page PDF (${pdfRes.kb} KB)! Credits left: ${user.credits}`);
        return;
      }

      // Process every file locally FIRST so failed decodes never waste a credit
      const entries = [];
      for (let i = 0; i < batchFiles.length; i++) {
        setAiStatus(`Processing photo ${i + 1} of ${batchFiles.length} locally on your device...`);
        btn.textContent = `Processing ${i + 1}/${batchFiles.length}...`;
        const im = await decodeImageFile(batchFiles[i]);
        const entry = await processSingleImageForBatch(im, i);
        entries.push(entry);
      }

      if (creditsNeeded > 0) {
        btn.textContent = `Unlocking ${entries.length} Clean Files...`;
        const res = await api('/api/credits/spend', {
          method: 'POST',
          body: JSON.stringify({ dna: `BATCH-${activeMode.toUpperCase()}-${entries.length}`, count: entries.length })
        });
        user.credits = res.credits;
        updateWalletUI();
      }

      const zipOut = await createZipFromEntries(entries, (s) => setAiStatus(s));
      trackVisitEvent('batch_zip', `${activeMode}:${entries.length}`);
      triggerBlobDownload(zipOut.blob, `AuraFramePro-Batch-${activeMode}-${entries.length}files.zip`);
      toast(
        creditsNeeded > 0
          ? `ZIP downloaded (${entries.length} files, ${zipOut.kb} KB)! Credits left: ${user.credits}`
          : `Free ZIP downloaded (${entries.length} files, ${zipOut.kb} KB)!`
      );
    } catch (err) {
      toast(err?.message || 'Batch export failed.');
    } finally {
      setAiStatus('');
      btn.disabled = false;
      btn.textContent = prevLabel;
      syncBatchDownloadLabel();
    }
    return;
  }

  // SINGLE FILE EXPORT
  if (latestExportMeta.free && latestCleanCanvas) {
    const packed = await exportCanvasBlob(latestCleanCanvas, { format: 'jpeg', quality: 0.96 });
    triggerBlobDownload(packed.blob, latestExportMeta.filename);
    toast('Free HD No-Crop downloaded! Try Passport, 200 KB PDF & Custom Crop above.');
    return;
  }

  if (!user) { openAuth('login'); toast('Sign in to unlock clean HD download.'); return; }
  if (user.credits < 1) {
    $('packsSection').scrollIntoView({ behavior: 'smooth' });
    toast('You need 1 credit (₹1) for watermark-free download.');
    return;
  }

  btn.disabled = true;
  btn.textContent = 'Unlocking Clean Export...';
  try {
    const res = await api('/api/credits/spend', {
      method: 'POST',
      body: JSON.stringify({ dna: latestExportMeta.dna || 'EXPORT', count: 1 })
    });
    user.credits = res.credits;
    updateWalletUI();

    btn.textContent = 'Generating Exact File...';
    await new Promise((r) => setTimeout(r, 25));

    if (latestExportMeta.format === 'prepared' && latestPreparedBlob) {
      triggerBlobDownload(latestPreparedBlob, latestExportMeta.filename);
      toast(`Downloaded (${latestExportMeta.kb} KB)! Credits left: ${user.credits}`);
      return;
    }

    let exportCanvas = latestCleanCanvas;
    if (!exportCanvas && activeMode === 'studio' && currentProfile) {
      const hdGraded = renderProcessedCanvas(loadedImg, currentProfile, { maxEdge: 0, watermark: false });
      const maskCanvas = selectedDslrMode !== 'original' ? await getPersonMaskCanvas(loadedImg) : null;
      exportCanvas = composeDslrStudioCanvas(hdGraded, maskCanvas, selectedDslrMode);
    }

    const packed = await exportCanvasBlob(exportCanvas, {
      format: latestExportMeta.format || 'jpeg',
      minKB: latestExportMeta.minKB || 0,
      maxKB: latestExportMeta.maxKB || 0,
      dpi: latestExportMeta.dpi || 300,
      quality: 0.96
    });

    triggerBlobDownload(packed.blob, latestExportMeta.filename);
    toast(`Downloaded (${packed.kb} KB)! Credits left: ${user.credits}`);
  } catch (err) {
    toast(err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = prevLabel;
  }
});

const shareBtn = $('sharePreviewBtn');
if (shareBtn) {
  shareBtn.addEventListener('click', async () => {
    const shareUrl = location.origin + location.pathname;
    const shareText = 'Made this in 1 tap right in my browser with AuraFrame Pro (100% private, zero upload). Try free:';
    trackVisitEvent('share_preview', activeMode);
    try {
      if (enhancedPreviewCanvas && navigator.share) {
        const blob = await new Promise((resolve) => enhancedPreviewCanvas.toBlob(resolve, 'image/jpeg', 0.9));
        const file = blob ? new File([blob], 'auraframe-pro-preview.jpg', { type: 'image/jpeg' }) : null;
        if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({ title: 'AuraFrame Pro', text: `${shareText} ${shareUrl}`, files: [file] });
          return;
        }
        await navigator.share({ title: 'AuraFrame Pro', text: shareText, url: shareUrl });
        return;
      }
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(`${shareText} ${shareUrl}`);
        toast('Share link copied! Paste in WhatsApp or Instagram.');
      } else {
        toast('Copy link: ' + shareUrl);
      }
    } catch (err) {
      if (err?.name !== 'AbortError') toast('Link ready to share: ' + shareUrl);
    }
  });
}

function applyModePresetDeepLink(mode, preset, sheetFlag, stampFlag, bgHex, dpiVal) {
  if (['passport', 'product', 'scanner', 'custom', 'studio', 'nocrop'].includes(mode)) activeMode = mode;
  if (mode === 'passport' && preset && PASSPORT_PRESETS.some((p) => p.id === preset)) selectedPassportId = preset;
  if (mode === 'product' && preset && PRODUCT_PRESETS.some((p) => p.id === preset)) selectedProductId = preset;
  if (mode === 'scanner' && preset && DOC_PRESETS.some((p) => p.id === preset)) selectedDocId = preset;
  if (mode === 'studio' && preset && DSLR_MODES.some((m) => m.id === preset)) selectedDslrMode = preset;
  if (mode === 'nocrop' && preset && NOCROP_PRESETS.some((n) => n.id === preset)) selectedNoCropId = preset;
  if (sheetFlag !== undefined) makePrintSheet = sheetFlag === '1' || sheetFlag === true;
  if (stampFlag !== undefined) stampEnabled = stampFlag === '1' || stampFlag === true;
  if (bgHex) selectedPassportBg = bgHex;
  else if (mode === 'passport' && preset) {
    const pp = PASSPORT_PRESETS.find((x) => x.id === preset);
    if (pp?.defaultBg) selectedPassportBg = pp.defaultBg;
  }
  if (dpiVal) customState.dpi = Number(dpiVal) || 300;
  renderModeControls();
  updateModeChrome();
  if (loadedImg) runActiveMode();
}

document.querySelectorAll('.seo-launch').forEach((card) => {
  card.addEventListener('click', () => {
    applyModePresetDeepLink(card.dataset.mode, card.dataset.preset, card.dataset.sheet, card.dataset.stamp);
    $('studioCard')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    toast('Ready! Upload your photo above.');
  });
});

// Apply static SEO page config first, then optional URL query overrides
const pageCfg = window.__AF_PAGE_CONFIG__ || null;
const params = new URLSearchParams(window.location.search);
const incomingRef = (params.get('ref') || '').trim().toUpperCase();
if (incomingRef && /^[A-Z0-9-]{4,24}$/.test(incomingRef)) {
  localStorage.setItem('af_ref_code', incomingRef);
}
async function pollCreditsAfterPayment() {
  const tk = localStorage.getItem('af_token');
  if (!tk) return;
  let startCredits = null;
  for (let i = 0; i < 8; i++) {
    try {
      const r = await fetch(`${API_BASE}/api/me`, { headers: { Authorization: `Bearer ${tk}` } });
      if (r.ok) {
        const u = await r.json();
        const cur = Number(u.credits ?? 0);
        if (startCredits === null) startCredits = cur;
        if (cur > startCredits || (i >= 1 && cur >= 100)) {
          toast(`Payment confirmed! Wallet synced: ${cur} credits ready.`);
          setTimeout(() => window.location.reload(), 900);
          return;
        }
      }
    } catch {}
    await new Promise(r => setTimeout(r, 2000));
  }
  window.location.reload();
}
if (params.get('payment') === 'success') {
  toast('Payment received! Syncing your credits...');
  window.history.replaceState({}, '', window.location.pathname);
  pollCreditsAfterPayment();
}
if (params.get('mode')) {
  applyModePresetDeepLink(params.get('mode'), params.get('preset'), params.get('sheet') || undefined, params.get('stamp') || undefined);
} else if (pageCfg?.mode) {
  applyModePresetDeepLink(pageCfg.mode, pageCfg.preset, pageCfg.sheet, pageCfg.stamp, pageCfg.bg, pageCfg.dpi);
} else {
  renderModeControls();
  updateModeChrome();
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstall = e;
  $('installBtn').style.display = 'inline-block';
});
$('installBtn').addEventListener('click', async () => {
  if (!deferredInstall) return;
  deferredInstall.prompt();
  await deferredInstall.userChoice;
  deferredInstall = null;
  $('installBtn').style.display = 'none';
});

refreshMe();

function trackVisitEvent(eventName = 'page_view', detail = '') {
  sendTelemetryEvent(API_BASE, eventName, detail);
}
if (!sessionStorage.getItem('af_visit_logged')) {
  sessionStorage.setItem('af_visit_logged', '1');
  trackVisitEvent('page_view');
}

// Sync open-gated feature flags from pure AuraKernel on boot
AuraBus.syncGates(API_BASE);

// Register proprietary zero-dependency core engines on AuraBus & pre-warm WASM kernel
AuraBus.registerAddon({ id: 'core-wasm-pixel-kernel', version: '2.0.0', gate: 'studio_webgl2_engine' });
AuraBus.registerAddon({ id: 'core-iso-pdf-writer', version: '2.0.0', gate: 'native_pdf_writer' });
AuraBus.registerAddon({ id: 'core-pkzip-packager', version: '2.0.0', gate: 'native_zip_packager' });
AuraBus.registerAddon({ id: 'core-cielab-vision', version: '2.0.0', gate: 'cielab_vision_matting' });
getAuraWasm().catch(() => {});
