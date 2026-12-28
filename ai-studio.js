// AuraFrame Pro — On-Device Browser AI Studio (MediaPipe Vision + Exact-KB Packer + Flatbed Scanner + DSLR Bokeh)
// 100% Client-Side • Zero Cloud Uploads • Lazy-Loaded & Cached Locally

const MP_VISION_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs';
const MP_WASM_ROOT = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm';
const MODEL_SEG = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite';
const MODEL_FACE = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/latest/face_landmarker.task';

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export const PASSPORT_PRESETS = [
  { id: 'in_passport', name: 'Indian Passport', sub: '35×45 mm • White BG', type: 'photo', w: 630, h: 810, minKB: 30, maxKB: 300, headRatio: 0.68, eyeLine: 0.42, sheetCols: 4, sheetRows: 2, sheetCellW: 413, sheetCellH: 531, sheetLabel: '8 Photos (4×6" Sheet)' },
  { id: 'us_oci',      name: 'US / OCI Visa',   sub: '2×2 inch • 600×600',  type: 'photo', w: 600, h: 600, minKB: 25, maxKB: 240, headRatio: 0.62, eyeLine: 0.43, sheetCols: 3, sheetRows: 2, sheetCellW: 560, sheetCellH: 560, sheetLabel: '6 Photos (4×6" Sheet)' },
  { id: 'ibps_sbi',    name: 'IBPS / SBI / RBI', sub: '200×230 • 20–50 KB', type: 'photo', w: 200, h: 230, minKB: 20, maxKB: 50,  headRatio: 0.70, eyeLine: 0.42, sheetCols: 4, sheetRows: 2, sheetCellW: 413, sheetCellH: 475, sheetLabel: '8 Photos (4×6" Sheet)' },
  { id: 'upsc',        name: 'UPSC Exam',       sub: '350×450 • 20–300 KB', type: 'photo', w: 350, h: 450, minKB: 20, maxKB: 300, headRatio: 0.74, eyeLine: 0.42, sheetCols: 4, sheetRows: 2, sheetCellW: 413, sheetCellH: 531, sheetLabel: '8 Photos (4×6" Sheet)' },
  { id: 'neet_nta',    name: 'NEET UG / NTA',   sub: '35×45 mm • 10–200 KB', type: 'photo', w: 413, h: 531, minKB: 10, maxKB: 200, headRatio: 0.76, eyeLine: 0.42, sheetCols: 4, sheetRows: 2, sheetCellW: 413, sheetCellH: 531, sheetLabel: '8 Photos (4×6" Sheet)' },
  { id: 'gate',        name: 'GATE Exam',       sub: '480×640 • 5–200 KB',  type: 'photo', w: 480, h: 640, minKB: 15, maxKB: 200, headRatio: 0.70, eyeLine: 0.42, sheetCols: 4, sheetRows: 2, sheetCellW: 400, sheetCellH: 533, sheetLabel: '8 Photos (4×6" Sheet)' },
  { id: 'pan_card',    name: 'PAN Card',        sub: '213×213 • 10–50 KB',  type: 'photo', w: 213, h: 213, minKB: 12, maxKB: 50,  headRatio: 0.68, eyeLine: 0.43, sheetCols: 3, sheetRows: 2, sheetCellW: 540, sheetCellH: 540, sheetLabel: '6 Photos (4×6" Sheet)' },
  { id: 'signature',   name: 'Exam Signature',  sub: '140×60 • 10–20 KB Ink', type: 'signature', w: 140, h: 60, minKB: 10, maxKB: 20 }
];

export const PASSPORT_BGS = [
  { id: 'white', label: 'Pure White', hex: '#FFFFFF' },
  { id: 'blue',  label: 'Passport Blue', hex: '#DBEAFE' },
  { id: 'gray',  label: 'Studio Gray', hex: '#E5E7EB' }
];

export const DOC_PRESETS = [
  { id: 'flatbed_200', name: 'Flatbed White Scan', sub: 'Under 200 KB • Crisp Text', maxEdge: 1600, minKB: 20, maxKB: 195, bw: false },
  { id: 'portal_100',  name: 'Portal Tight Scan',  sub: 'Under 100 KB • Forms/KYC',  maxEdge: 1280, minKB: 15, maxKB: 98,  bw: false },
  { id: 'ultra_50',    name: 'Ultra-Light ID',     sub: 'Under 50 KB • Strict Limit', maxEdge: 960, minKB: 10, maxKB: 48,  bw: true },
  { id: 'hd_color',    name: 'HD Color Document',  sub: 'Shadow-Free • Full Color',  maxEdge: 2048, minKB: 0,  maxKB: 0,   bw: false }
];

export const DSLR_MODES = [
  { id: 'bokeh',         name: 'DSLR f/1.4 Bokeh',  tag: 'Optical Depth Blur' },
  { id: 'dark_studio',   name: 'LinkedIn Dark',     tag: 'Executive Backdrop' },
  { id: 'clean_white',   name: 'Studio White',      tag: 'Clean Corporate' },
  { id: 'golden_studio', name: 'Warm Studio',       tag: 'Golden Bokeh' },
  { id: 'original',      name: 'Original BG',       tag: '4-Pass HDR Only' }
];

// ==========================================
// LAZY-LOADED MEDIAPIPE VISION SINGLETONS
// ==========================================
let visionLibPromise = null;
let segmenterPromise = null;
let landmarkerPromise = null;
let cachedMaskImg = null;
let cachedMaskCanvas = null;
let cachedGeomImg = null;
let cachedGeomData = null;

async function getVisionFileset(onStatus) {
  if (!visionLibPromise) {
    visionLibPromise = (async () => {
      if (onStatus) onStatus('Loading on-device AI engine (cached once)...');
      const mod = await import(MP_VISION_URL);
      const fileset = await mod.FilesetResolver.forVisionTasks(MP_WASM_ROOT);
      return { mod, fileset };
    })();
  }
  return visionLibPromise;
}

async function getSegmenter(onStatus) {
  if (!segmenterPromise) {
    segmenterPromise = (async () => {
      const { mod, fileset } = await getVisionFileset(onStatus);
      if (onStatus) onStatus('Loading neural cutout model (~250 KB)...');
      try {
        return await mod.ImageSegmenter.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: MODEL_SEG, delegate: 'GPU' },
          runningMode: 'IMAGE',
          outputCategoryMask: false,
          outputConfidenceMasks: true
        });
      } catch {
        return await mod.ImageSegmenter.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: MODEL_SEG, delegate: 'CPU' },
          runningMode: 'IMAGE',
          outputCategoryMask: false,
          outputConfidenceMasks: true
        });
      }
    })();
  }
  return segmenterPromise;
}

async function getLandmarker(onStatus) {
  if (!landmarkerPromise) {
    landmarkerPromise = (async () => {
      const { mod, fileset } = await getVisionFileset(onStatus);
      if (onStatus) onStatus('Loading 478-point face alignment model...');
      try {
        return await mod.FaceLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: MODEL_FACE, delegate: 'GPU' },
          runningMode: 'IMAGE',
          numFaces: 1
        });
      } catch {
        return await mod.FaceLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: MODEL_FACE, delegate: 'CPU' },
          runningMode: 'IMAGE',
          numFaces: 1
        });
      }
    })();
  }
  return landmarkerPromise;
}

export function clearAiImageCache() {
  cachedMaskImg = null;
  cachedMaskCanvas = null;
  cachedGeomImg = null;
  cachedGeomData = null;
}

// Returns an alpha-channel canvas (white with smooth alpha = foreground person)
export async function getPersonMaskCanvas(img, onStatus) {
  if (cachedMaskImg === img && cachedMaskCanvas) return cachedMaskCanvas;
  try {
    const seg = await getSegmenter(onStatus);
    if (onStatus) onStatus('Running neural subject cutout on your device...');
    const maxW = 768;
    const scale = Math.min(1, maxW / Math.max(img.naturalWidth, img.naturalHeight));
    const sw = Math.max(32, Math.round(img.naturalWidth * scale));
    const sh = Math.max(32, Math.round(img.naturalHeight * scale));
    const srcC = document.createElement('canvas');
    srcC.width = sw;
    srcC.height = sh;
    srcC.getContext('2d').drawImage(img, 0, 0, sw, sh);

    const res = seg.segment(srcC);
    const masks = res.confidenceMasks || [];
    if (!masks.length) {
      res.close?.();
      return null;
    }
    const fgMask = masks.length >= 2 ? masks[1] : masks[0];
    const mw = fgMask.width;
    const mh = fgMask.height;
    const arr = fgMask.getAsFloat32Array();

    const maskC = document.createElement('canvas');
    maskC.width = mw;
    maskC.height = mh;
    const mctx = maskC.getContext('2d');
    const imgData = mctx.createImageData(mw, mh);
    const d = imgData.data;

    for (let i = 0, p = 0; p < arr.length; p++, i += 4) {
      // Smooth anti-aliased edge ramp removes background fringe cleanly
      const raw = arr[p];
      const t = clamp((raw - 0.34) / 0.38, 0, 1);
      const alpha = t * t * (3 - 2 * t);
      d[i] = 255;
      d[i + 1] = 255;
      d[i + 2] = 255;
      d[i + 3] = Math.round(alpha * 255);
    }
    mctx.putImageData(imgData, 0, 0);
    masks.forEach((m) => m.close?.());
    res.close?.();

    cachedMaskImg = img;
    cachedMaskCanvas = maskC;
    return maskC;
  } catch (err) {
    console.warn('MediaPipe Segmenter unavailable:', err);
    return null;
  }
}

export async function detectPortraitGeometry(img, fallbackVision, onStatus) {
  if (cachedGeomImg === img && cachedGeomData) return cachedGeomData;
  const iw = img.naturalWidth;
  const ih = img.naturalHeight;

  try {
    const lm = await getLandmarker(onStatus);
    if (onStatus) onStatus('Measuring eye angle & official head ratio...');
    const maxW = 768;
    const scale = Math.min(1, maxW / Math.max(iw, ih));
    const sw = Math.max(32, Math.round(iw * scale));
    const sh = Math.max(32, Math.round(ih * scale));
    const srcC = document.createElement('canvas');
    srcC.width = sw;
    srcC.height = sh;
    srcC.getContext('2d').drawImage(img, 0, 0, sw, sh);

    const res = lm.detect(srcC);
    if (res.faceLandmarks && res.faceLandmarks.length > 0) {
      const pts = res.faceLandmarks[0];
      const eyeL = pts[33];
      const eyeR = pts[263];
      const top = pts[10];
      const chin = pts[152];
      const nose = pts[1];

      const dx = (eyeR.x - eyeL.x) * iw;
      const dy = (eyeR.y - eyeL.y) * ih;
      const rollRad = Math.atan2(dy, dx);
      const faceH = Math.hypot((chin.x - top.x) * iw, (chin.y - top.y) * ih);
      const headH = faceH * 1.48;
      const eyeMidX = ((eyeL.x + eyeR.x) * 0.5) * iw;
      const eyeMidY = ((eyeL.y + eyeR.y) * 0.5) * ih;

      const geom = {
        detected: true,
        method: '478-pt 3D Face Mesh',
        eyeMidX,
        eyeMidY,
        noseX: nose.x * iw,
        headH: Math.max(ih * 0.14, headH),
        rollRad: clamp(rollRad, -0.32, 0.32)
      };
      cachedGeomImg = img;
      cachedGeomData = geom;
      return geom;
    }
  } catch (err) {
    console.warn('MediaPipe FaceLandmarker fallback:', err);
  }

  // Fallback to local on-device vision detector
  const f = fallbackVision?.faces?.[0];
  if (f) {
    const geom = {
      detected: true,
      method: 'On-Device Vision',
      eyeMidX: f.cx * iw,
      eyeMidY: (f.cy - f.ry * 0.14) * ih,
      noseX: f.cx * iw,
      headH: Math.max(ih * 0.18, f.ry * 2.25 * ih),
      rollRad: 0
    };
    cachedGeomImg = img;
    cachedGeomData = geom;
    return geom;
  }

  return {
    detected: false,
    method: 'Auto Center Crop',
    eyeMidX: iw * 0.5,
    eyeMidY: ih * 0.38,
    noseX: iw * 0.5,
    headH: ih * 0.55,
    rollRad: 0
  };
}

// ==========================================
// EXACT-KB BINARY-SEARCH JPEG PACKER + STANDARD JPEG COM PADDING
// ==========================================
function canvasToJpegBlob(canvas, quality) {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/jpeg', quality);
  });
}

async function padJpegToMinBytes(blob, targetBytes) {
  const buf = new Uint8Array(await blob.arrayBuffer());
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8 || buf.length >= targetBytes) {
    return blob;
  }
  let needed = targetBytes - buf.length;
  const segments = [];
  while (needed > 0) {
    const chunkTotal = Math.min(needed, 65530);
    const payloadLen = Math.max(1, chunkTotal - 4);
    const segLen = payloadLen + 2;
    const seg = new Uint8Array(4 + payloadLen);
    seg[0] = 0xff;
    seg[1] = 0xfe; // Standard JPEG COM marker
    seg[2] = (segLen >> 8) & 0xff;
    seg[3] = segLen & 0xff;
    seg.fill(0x20, 4);
    segments.push(seg);
    needed -= seg.length;
  }
  const extraLen = segments.reduce((a, s) => a + s.length, 0);
  const out = new Uint8Array(buf.length + extraLen);
  out.set(buf.subarray(0, 2), 0);
  let offset = 2;
  for (const s of segments) {
    out.set(s, offset);
    offset += s.length;
  }
  out.set(buf.subarray(2), offset);
  return new Blob([out], { type: 'image/jpeg' });
}

export async function exportExactKBBlob(canvas, { minKB = 0, maxKB = 0, quality = 0.95 } = {}) {
  if (!maxKB && !minKB) {
    const blob = await canvasToJpegBlob(canvas, quality);
    return { blob, kb: +(blob.size / 1024).toFixed(1), quality, padded: false };
  }

  const maxBytes = maxKB ? maxKB * 1024 : Infinity;
  const minBytes = minKB ? minKB * 1024 : 0;

  let bestBlob = await canvasToJpegBlob(canvas, 0.96);
  let bestQ = 0.96;

  if (bestBlob.size > maxBytes) {
    let lo = 0.16;
    let hi = 0.95;
    bestBlob = null;
    for (let step = 0; step < 7; step++) {
      const mid = (lo + hi) * 0.5;
      const b = await canvasToJpegBlob(canvas, mid);
      if (b.size <= maxBytes) {
        bestBlob = b;
        bestQ = mid;
        lo = mid;
      } else {
        hi = mid;
      }
    }
    if (!bestBlob) {
      bestQ = 0.12;
      bestBlob = await canvasToJpegBlob(canvas, bestQ);
    }
  }

  let padded = false;
  if (minBytes > 0 && bestBlob.size < minBytes) {
    const targetBytes = maxKB
      ? Math.min(maxBytes - 512, Math.max(minBytes + 512, Math.round(minBytes + (maxBytes - minBytes) * 0.35)))
      : minBytes + 1024;
    if (targetBytes > bestBlob.size) {
      bestBlob = await padJpegToMinBytes(bestBlob, targetBytes);
      padded = true;
    }
  }

  return {
    blob: bestBlob,
    kb: +(bestBlob.size / 1024).toFixed(1),
    quality: +bestQ.toFixed(2),
    padded
  };
}

// ==========================================
// WATERMARK HELPER
// ==========================================
export function bakePreviewWatermark(ctx, w, h, label = 'AURAFRAME PRO • FREE PREVIEW • ₹1 HD UNLOCK') {
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.rotate(-Math.PI / 6);
  const fontSize = Math.max(13, Math.round(Math.min(w, h) * 0.044));
  ctx.font = `700 ${fontSize}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = 'center';
  const stepX = fontSize * 20;
  const stepY = fontSize * 3.8;
  for (let y = -h * 1.2; y <= h * 1.2; y += stepY) {
    for (let x = -w * 1.4; x <= w * 1.4; x += stepX) {
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillText(label, x + 1, y + 1);
      ctx.fillStyle = 'rgba(255,255,255,0.40)';
      ctx.fillText(label, x, y);
    }
  }
  ctx.restore();
}

// ==========================================
// MODE 1A: OFFICIAL PASSPORT / EXAM PHOTO + 8-PHOTO 4×6" PRINT SHEET
// ==========================================
export function composePassportCanvas(polishedSrcCanvas, maskCanvas, geom, preset, bgHex = '#FFFFFF', makeSheet = false) {
  const outW = makeSheet ? preset.sheetCellW : preset.w;
  const outH = makeSheet ? preset.sheetCellH : preset.h;

  const single = document.createElement('canvas');
  single.width = outW;
  single.height = outH;
  const ctx = single.getContext('2d');

  // Fill pure compliant background
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, outW, outH);

  // Map source coordinates from original image dimensions to polishedSrcCanvas dimensions
  const srcW = polishedSrcCanvas.width;
  const srcH = polishedSrcCanvas.height;
  const sxRatio = srcW / Math.max(1, geom.origW || srcW);
  const syRatio = srcH / Math.max(1, geom.origH || srcH);

  const eyeX = geom.eyeMidX * sxRatio;
  const eyeY = geom.eyeMidY * syRatio;
  const headH = geom.headH * syRatio;

  const targetHeadH = outH * preset.headRatio;
  let drawScale = targetHeadH / Math.max(20, headH);
  // Prevent zooming so far out that empty side margins show when mask is absent
  if (!maskCanvas) {
    drawScale = Math.max(drawScale, outW / srcW, outH / srcH);
  }

  const destEyeX = outW * 0.5;
  const destEyeY = outH * preset.eyeLine;
  const fixAngle = Math.abs(geom.rollRad) > 0.022 ? -geom.rollRad : 0;

  if (maskCanvas) {
    const fg = document.createElement('canvas');
    fg.width = outW;
    fg.height = outH;
    const fctx = fg.getContext('2d');

    fctx.save();
    fctx.translate(destEyeX, destEyeY);
    fctx.rotate(fixAngle);
    fctx.scale(drawScale, drawScale);
    fctx.drawImage(polishedSrcCanvas, -eyeX, -eyeY, srcW, srcH);

    // Clip subject cleanly using neural alpha mask
    fctx.globalCompositeOperation = 'destination-in';
    fctx.drawImage(maskCanvas, -eyeX, -eyeY, srcW, srcH);
    fctx.restore();

    ctx.drawImage(fg, 0, 0);
  } else {
    ctx.save();
    ctx.translate(destEyeX, destEyeY);
    ctx.rotate(fixAngle);
    ctx.scale(drawScale, drawScale);
    ctx.drawImage(polishedSrcCanvas, -eyeX, -eyeY, srcW, srcH);
    ctx.restore();
  }

  if (!makeSheet) return single;

  // Build 4×6 inch (1800×1200 px @ 300 DPI) Print-Ready Sheet with Scissor Guides
  const sheet = document.createElement('canvas');
  sheet.width = 1800;
  sheet.height = 1200;
  const sctx = sheet.getContext('2d');
  sctx.fillStyle = '#FFFFFF';
  sctx.fillRect(0, 0, 1800, 1200);

  const cols = preset.sheetCols || 4;
  const rows = preset.sheetRows || 2;
  const gap = 22;
  const gridW = cols * outW + (cols - 1) * gap;
  const gridH = rows * outH + (rows - 1) * gap;
  const startX = Math.round((1800 - gridW) * 0.5);
  const startY = Math.round((1200 - gridH) * 0.5);

  sctx.strokeStyle = '#cbd5e1';
  sctx.lineWidth = 1.5;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = startX + c * (outW + gap);
      const y = startY + r * (outH + gap);
      sctx.drawImage(single, x, y, outW, outH);
      sctx.strokeRect(x, y, outW, outH);
    }
  }

  sctx.fillStyle = '#64748b';
  sctx.font = '600 20px system-ui, -apple-system, sans-serif';
  sctx.textAlign = 'center';
  sctx.fillText(`4×6" (300 DPI) Print Sheet • ${cols * rows} × ${preset.name} • Print at any shop`, 900, 1178);
  return sheet;
}

// ==========================================
// MODE 1B: CLEAN PURE BLACK-INK EXAM SIGNATURE (140×60, 10–20 KB)
// ==========================================
export function renderSignatureCanvas(img, preset) {
  const maxW = 900;
  const scale = Math.min(1, maxW / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(40, Math.round(img.naturalWidth * scale));
  const h = Math.max(20, Math.round(img.naturalHeight * scale));

  const work = document.createElement('canvas');
  work.width = w;
  work.height = h;
  const wctx = work.getContext('2d', { willReadFrequently: true });
  wctx.drawImage(img, 0, 0, w, h);

  // Estimate smooth local paper brightness (removes shadows & yellow paper tint)
  const bw = Math.max(12, Math.round(w / 18));
  const bh = Math.max(8, Math.round(h / 18));
  const small = document.createElement('canvas');
  small.width = bw;
  small.height = bh;
  small.getContext('2d').drawImage(work, 0, 0, bw, bh);

  const bgCanvas = document.createElement('canvas');
  bgCanvas.width = w;
  bgCanvas.height = h;
  const bgCtx = bgCanvas.getContext('2d', { willReadFrequently: true });
  bgCtx.imageSmoothingEnabled = true;
  bgCtx.drawImage(small, 0, 0, w, h);

  const src = wctx.getImageData(0, 0, w, h);
  const bg = bgCtx.getImageData(0, 0, w, h);
  const sd = src.data;
  const bd = bg.data;

  let minX = w, maxX = 0, minY = h, maxY = 0;
  let inkPixels = 0;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const lum = 0.299 * sd[i] + 0.587 * sd[i + 1] + 0.114 * sd[i + 2];
      const bgLum = Math.max(35, 0.299 * bd[i] + 0.587 * bd[i + 1] + 0.114 * bd[i + 2]);
      const ratio = lum / bgLum;

      // Soft threshold: anything noticeably darker than local paper becomes crisp dark ink
      const ink = clamp((0.83 - ratio) / 0.24, 0, 1);
      const val = Math.round((1 - ink) * 255);
      sd[i] = val;
      sd[i + 1] = val;
      sd[i + 2] = Math.min(255, val + Math.round(ink * 12)); // subtle deep black-navy richness
      sd[i + 3] = 255;

      if (ink > 0.35) {
        inkPixels++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  wctx.putImageData(src, 0, 0);

  const out = document.createElement('canvas');
  out.width = preset.w;
  out.height = preset.h;
  const octx = out.getContext('2d');
  octx.fillStyle = '#FFFFFF';
  octx.fillRect(0, 0, out.width, out.height);

  if (inkPixels < 15 || maxX <= minX || maxY <= minY) {
    octx.drawImage(work, 0, 0, out.width, out.height);
    return out;
  }

  const pad = Math.round(Math.max(maxX - minX, maxY - minY) * 0.08);
  const cx0 = Math.max(0, minX - pad);
  const cy0 = Math.max(0, minY - pad);
  const cw = Math.min(w - cx0, (maxX - minX) + pad * 2);
  const ch = Math.min(h - cy0, (maxY - minY) + pad * 2);

  const marginX = out.width * 0.08;
  const marginY = out.height * 0.12;
  const fitScale = Math.min((out.width - marginX * 2) / cw, (out.height - marginY * 2) / ch);
  const dw = cw * fitScale;
  const dh = ch * fitScale;
  const dx = (out.width - dw) * 0.5;
  const dy = (out.height - dh) * 0.5;

  octx.imageSmoothingEnabled = true;
  octx.imageSmoothingQuality = 'high';
  octx.drawImage(work, cx0, cy0, cw, ch, dx, dy, dw, dh);
  return out;
}

// ==========================================
// MODE 2: FLATBED DOCUMENT & ID SCANNER (ZERO SHADOW / ZERO YELLOW CAST)
// ==========================================
export function renderDocumentScanCanvas(img, preset) {
  const scale = preset.maxEdge ? Math.min(1, preset.maxEdge / Math.max(img.naturalWidth, img.naturalHeight)) : 1;
  const w = Math.max(64, Math.round(img.naturalWidth * scale));
  const h = Math.max(64, Math.round(img.naturalHeight * scale));

  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);

  // Smooth illumination field (downscale to ~36px, upscale smoothly)
  const iw = clamp(Math.round(w / 28), 16, 48);
  const ih = clamp(Math.round(h / 28), 16, 48);
  const small = document.createElement('canvas');
  small.width = iw;
  small.height = ih;
  small.getContext('2d').drawImage(out, 0, 0, iw, ih);

  const illumC = document.createElement('canvas');
  illumC.width = w;
  illumC.height = h;
  const ictx = illumC.getContext('2d', { willReadFrequently: true });
  ictx.imageSmoothingEnabled = true;
  ictx.drawImage(small, 0, 0, w, h);

  const src = ctx.getImageData(0, 0, w, h);
  const ill = ictx.getImageData(0, 0, w, h);
  const sd = src.data;
  const id = ill.data;

  for (let i = 0; i < sd.length; i += 4) {
    // Divide pixel by local ambient illumination -> neutralizes yellow lamps & camera shadows
    const nr = (sd[i] / Math.max(42, id[i])) * 246;
    const ng = (sd[i + 1] / Math.max(42, id[i + 1])) * 246;
    const nb = (sd[i + 2] / Math.max(42, id[i + 2])) * 246;

    if (preset.bw) {
      const l = clamp((0.299 * nr + 0.587 * ng + 0.114 * nb) / 255, 0, 1);
      // High-clarity document curve: crisp dark text, pure clean paper
      const c = clamp((l - 0.14) / 0.74, 0, 1);
      const s = c * c * (3 - 2 * c);
      const v = Math.round(s * 255);
      sd[i] = v; sd[i + 1] = v; sd[i + 2] = v;
    } else {
      // Preserve colored stamps, photos & logos while whitening background paper
      const whiteSnap = (v) => {
        const t = clamp(v / 255, 0, 1);
        const stretched = clamp((t - 0.06) / 0.89, 0, 1);
        return Math.round((stretched * stretched * (3 - 2 * stretched) * 0.42 + stretched * 0.58) * 255);
      };
      sd[i] = whiteSnap(nr);
      sd[i + 1] = whiteSnap(ng);
      sd[i + 2] = whiteSnap(nb);
    }
  }
  ctx.putImageData(src, 0, 0);
  return out;
}

// ==========================================
// MODE 3: TRUE DSLR f/1.4 OPTICAL BOKEH & STUDIO BACKDROP COMPOSITOR
// ==========================================
function makeSoftBlurCanvas(srcCanvas, strength = 14) {
  const w = srcCanvas.width;
  const h = srcCanvas.height;
  // Cross-browser optical blur (works on both Android Chrome AND iOS Safari)
  const factor = Math.max(4, Math.min(18, Math.round(strength * 0.9)));
  const sw = Math.max(24, Math.round(w / factor));
  const sh = Math.max(24, Math.round(h / factor));

  const tiny = document.createElement('canvas');
  tiny.width = sw;
  tiny.height = sh;
  const tctx = tiny.getContext('2d');
  tctx.imageSmoothingEnabled = true;
  tctx.drawImage(srcCanvas, 0, 0, sw, sh);

  const mid = document.createElement('canvas');
  mid.width = Math.round(sw * 1.6);
  mid.height = Math.round(sh * 1.6);
  const mctx = mid.getContext('2d');
  mctx.imageSmoothingEnabled = true;
  mctx.drawImage(tiny, 0, 0, mid.width, mid.height);

  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const octx = out.getContext('2d');
  octx.imageSmoothingEnabled = true;
  if (typeof octx.filter === 'string') {
    octx.filter = `blur(${Math.max(4, Math.round(Math.min(w, h) * 0.012))}px) brightness(0.92)`;
  }
  octx.drawImage(mid, 0, 0, w, h);
  octx.filter = 'none';
  return out;
}

export function composeDslrStudioCanvas(enhancedCanvas, maskCanvas, modeId) {
  if (!maskCanvas || modeId === 'original') return enhancedCanvas;
  const w = enhancedCanvas.width;
  const h = enhancedCanvas.height;

  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d');

  if (modeId === 'bokeh') {
    const blurredBg = makeSoftBlurCanvas(enhancedCanvas, 13);
    ctx.drawImage(blurredBg, 0, 0, w, h);
  } else if (modeId === 'dark_studio') {
    const g = ctx.createRadialGradient(w * 0.5, h * 0.36, w * 0.06, w * 0.5, h * 0.5, Math.max(w, h) * 0.78);
    g.addColorStop(0, '#334155');
    g.addColorStop(0.55, '#111827');
    g.addColorStop(1, '#050810');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  } else if (modeId === 'clean_white') {
    const g = ctx.createRadialGradient(w * 0.5, h * 0.35, w * 0.08, w * 0.5, h * 0.5, Math.max(w, h) * 0.82);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.7, '#f1f5f9');
    g.addColorStop(1, '#cbd5e1');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  } else if (modeId === 'golden_studio') {
    const g = ctx.createRadialGradient(w * 0.52, h * 0.34, w * 0.05, w * 0.5, h * 0.5, Math.max(w, h) * 0.8);
    g.addColorStop(0, '#92400e');
    g.addColorStop(0.45, '#3b1d12');
    g.addColorStop(1, '#0f0907');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    // Soft warm bokeh orbs
    const orbs = [[0.18, 0.25, 0.14], [0.84, 0.22, 0.11], [0.78, 0.65, 0.16], [0.16, 0.72, 0.12]];
    orbs.forEach(([ox, oy, or]) => {
      const og = ctx.createRadialGradient(w * ox, h * oy, 1, w * ox, h * oy, w * or);
      og.addColorStop(0, 'rgba(251,191,36,0.22)');
      og.addColorStop(1, 'rgba(251,191,36,0)');
      ctx.fillStyle = og;
      ctx.fillRect(0, 0, w, h);
    });
  }

  // Cut out sharp subject foreground and place seamlessly over the new lens/studio background
  const fg = document.createElement('canvas');
  fg.width = w;
  fg.height = h;
  const fctx = fg.getContext('2d');
  fctx.drawImage(enhancedCanvas, 0, 0, w, h);
  fctx.globalCompositeOperation = 'destination-in';
  fctx.drawImage(maskCanvas, 0, 0, w, h);

  ctx.drawImage(fg, 0, 0, w, h);
  return out;
}

// ==========================================
// STAGE 2: UNIVERSAL PRODUCT STUDIO (ORMBG APACHE-2.0 WORKER + MARKETPLACE STAGES)
// ==========================================
export const PRODUCT_PRESETS = [
  { id: 'amazon_white',   name: 'Amazon / Flipkart', sub: '1600×1600 • Pure White',   w: 1600, h: 1600, fill: 0.84, bg: 'pure_white',   shadow: true,  format: 'jpeg', badge: 'Amazon/Flipkart 85% Fill ✓' },
  { id: 'meesho_square',  name: 'Meesho Catalog',    sub: '1200×1200 • Studio Light', w: 1200, h: 1200, fill: 0.82, bg: 'warm_white',   shadow: true,  format: 'jpeg', badge: 'Meesho 1:1 Catalog Ready ✓' },
  { id: 'luxury_marble',  name: 'White Marble',      sub: '1400×1400 • Soft Stage',   w: 1400, h: 1400, fill: 0.78, bg: 'marble',       shadow: true,  format: 'jpeg', badge: 'Studio Marble Stage ✓' },
  { id: 'insta_boutique', name: 'Insta Shop (4:5)',  sub: '1200×1500 • Soft Cream',   w: 1200, h: 1500, fill: 0.78, bg: 'cream_peach',  shadow: true,  format: 'jpeg', badge: 'Instagram 4:5 Feed Ready ✓' },
  { id: 'dark_luxury',    name: 'Dark Luxury',       sub: '1400×1400 • Spotlight',    w: 1400, h: 1400, fill: 0.78, bg: 'dark_luxury',  shadow: true,  format: 'jpeg', badge: 'Dark Studio Spotlight ✓' },
  { id: 'transparent',    name: 'Transparent PNG',   sub: 'Alpha Cutout • Canva',     w: 1400, h: 1400, fill: 0.88, bg: 'transparent',  shadow: false, format: 'png',  badge: 'Lossless Alpha PNG ✓' }
];

let productWorker = null;
let productWorkerJobSeq = 0;
let cachedProductImg = null;
let cachedProductCutout = null; // { maskCanvas, bbox, ms }

export function clearProductAiCache() {
  cachedProductImg = null;
  cachedProductCutout = null;
}

function getProductWorker() {
  if (!productWorker) {
    productWorker = new Worker('./product-worker.js', { type: 'module' });
  }
  return productWorker;
}

export async function getProductCutoutMask(img, onStatus) {
  if (cachedProductImg === img && cachedProductCutout) return cachedProductCutout;

  // Prepare crisp <=1024px RGB JPEG blob for fast off-thread inference
  const maxEdge = 1024;
  const scale = Math.min(1, maxEdge / Math.max(img.naturalWidth, img.naturalHeight));
  const sw = Math.max(32, Math.round(img.naturalWidth * scale));
  const sh = Math.max(32, Math.round(img.naturalHeight * scale));
  const prep = document.createElement('canvas');
  prep.width = sw;
  prep.height = sh;
  const pctx = prep.getContext('2d');
  pctx.fillStyle = '#FFFFFF';
  pctx.fillRect(0, 0, sw, sh);
  pctx.drawImage(img, 0, 0, sw, sh);

  const blob = await new Promise((resolve) => prep.toBlob(resolve, 'image/jpeg', 0.94));
  const worker = getProductWorker();
  const jobId = ++productWorkerJobSeq;

  const result = await new Promise((resolve, reject) => {
    const onMsg = (ev) => {
      const msg = ev.data || {};
      if (msg.jobId !== jobId) return;
      if (msg.type === 'status') {
        if (onStatus) onStatus(msg.text);
      } else if (msg.type === 'result') {
        worker.removeEventListener('message', onMsg);
        worker.removeEventListener('error', onErr);
        resolve(msg);
      } else if (msg.type === 'error') {
        worker.removeEventListener('message', onMsg);
        worker.removeEventListener('error', onErr);
        reject(new Error(msg.message));
      }
    };
    const onErr = (err) => {
      worker.removeEventListener('message', onMsg);
      worker.removeEventListener('error', onErr);
      reject(new Error(err?.message || 'Product AI worker error'));
    };
    worker.addEventListener('message', onMsg);
    worker.addEventListener('error', onErr);
    worker.postMessage({ jobId, blob });
  });

  const mw = result.width;
  const mh = result.height;
  const alpha = new Uint8ClampedArray(result.alphaBuffer);

  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = mw;
  maskCanvas.height = mh;
  const mctx = maskCanvas.getContext('2d');
  const imgData = mctx.createImageData(mw, mh);
  const d = imgData.data;

  let minX = mw, maxX = 0, minY = mh, maxY = 0, solidPx = 0;
  for (let y = 0; y < mh; y++) {
    const row = y * mw;
    for (let x = 0; x < mw; x++) {
      const p = row + x;
      const aRaw = alpha[p];
      // Clean faint background haze while keeping soft anti-aliased edges
      const aClean = aRaw < 16 ? 0 : (aRaw > 240 ? 255 : Math.round(((aRaw - 16) / 224) * 255));
      const o = p * 4;
      d[o] = 255;
      d[o + 1] = 255;
      d[o + 2] = 255;
      d[o + 3] = aClean;

      if (aClean >= 36) {
        solidPx++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  mctx.putImageData(imgData, 0, 0);

  const bbox = (solidPx > 40 && maxX > minX && maxY > minY)
    ? {
        x: minX / mw,
        y: minY / mh,
        w: (maxX - minX + 1) / mw,
        h: (maxY - minY + 1) / mh
      }
    : { x: 0, y: 0, w: 1, h: 1 };

  cachedProductImg = img;
  cachedProductCutout = { maskCanvas, bbox, ms: result.ms };
  return cachedProductCutout;
}

function drawProductBackdrop(ctx, w, h, bgType) {
  if (bgType === 'transparent') {
    ctx.clearRect(0, 0, w, h);
    return;
  }
  if (bgType === 'pure_white') {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);
    return;
  }
  if (bgType === 'warm_white') {
    const g = ctx.createRadialGradient(w * 0.5, h * 0.44, w * 0.08, w * 0.5, h * 0.5, Math.max(w, h) * 0.78);
    g.addColorStop(0, '#FFFFFF');
    g.addColorStop(0.7, '#FAF9F6');
    g.addColorStop(1, '#EFECE6');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    return;
  }
  if (bgType === 'cream_peach') {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#FFF8F1');
    g.addColorStop(0.62, '#FDEEE0');
    g.addColorStop(1, '#F3DFCE');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    // Subtle studio horizon floor
    const fg = ctx.createLinearGradient(0, h * 0.74, 0, h);
    fg.addColorStop(0, 'rgba(255,255,255,0.28)');
    fg.addColorStop(1, 'rgba(180,140,110,0.12)');
    ctx.fillStyle = fg;
    ctx.fillRect(0, h * 0.74, w, h * 0.26);
    return;
  }
  if (bgType === 'dark_luxury') {
    const g = ctx.createRadialGradient(w * 0.5, h * 0.42, w * 0.05, w * 0.5, h * 0.5, Math.max(w, h) * 0.75);
    g.addColorStop(0, '#334155');
    g.addColorStop(0.5, '#111827');
    g.addColorStop(1, '#05070D');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    const floor = ctx.createLinearGradient(0, h * 0.72, 0, h);
    floor.addColorStop(0, 'rgba(255,255,255,0.03)');
    floor.addColorStop(1, 'rgba(0,0,0,0.45)');
    ctx.fillStyle = floor;
    ctx.fillRect(0, h * 0.72, w, h * 0.28);
    return;
  }
  if (bgType === 'marble') {
    // Clean sunlit marble studio wall + veined marble plinth tabletop
    const wall = ctx.createLinearGradient(0, 0, 0, h * 0.72);
    wall.addColorStop(0, '#F8FAFC');
    wall.addColorStop(1, '#E2E8F0');
    ctx.fillStyle = wall;
    ctx.fillRect(0, 0, w, h * 0.72);

    const table = ctx.createLinearGradient(0, h * 0.70, 0, h);
    table.addColorStop(0, '#FFFFFF');
    table.addColorStop(0.4, '#F1F5F9');
    table.addColorStop(1, '#CBD5E1');
    ctx.fillStyle = table;
    ctx.fillRect(0, h * 0.70, w, h * 0.30);

    // Subtle organic marble veins on tabletop
    ctx.save();
    ctx.strokeStyle = 'rgba(148,163,184,0.22)';
    ctx.lineWidth = Math.max(2, w * 0.003);
    for (let k = 0; k < 5; k++) {
      ctx.beginPath();
      const y0 = h * (0.74 + k * 0.052);
      ctx.moveTo(0, y0);
      ctx.bezierCurveTo(w * 0.28, y0 - h * 0.025, w * 0.62, y0 + h * 0.03, w, y0 - h * 0.01);
      ctx.stroke();
    }
    ctx.restore();
  }
}

export function drawCheckerboard(ctx, w, h, size = 18) {
  for (let y = 0; y < h; y += size) {
    for (let x = 0; x < w; x += size) {
      ctx.fillStyle = ((Math.floor(x / size) + Math.floor(y / size)) % 2 === 0) ? '#1e293b' : '#0f172a';
      ctx.fillRect(x, y, size, size);
    }
  }
}

export function composeProductStageCanvas(polishedSrcCanvas, cutout, preset) {
  const { maskCanvas, bbox } = cutout;
  const outW = preset.w;
  const outH = preset.h;

  // Build isolated RGBA cutout of the polished source image
  const srcW = polishedSrcCanvas.width;
  const srcH = polishedSrcCanvas.height;
  const iso = document.createElement('canvas');
  iso.width = srcW;
  iso.height = srcH;
  const ictx = iso.getContext('2d');
  ictx.drawImage(polishedSrcCanvas, 0, 0, srcW, srcH);
  ictx.globalCompositeOperation = 'destination-in';
  ictx.drawImage(maskCanvas, 0, 0, srcW, srcH);

  // Crop tightly to subject bounding box
  const sx = Math.max(0, Math.floor(bbox.x * srcW));
  const sy = Math.max(0, Math.floor(bbox.y * srcH));
  const sw = Math.max(1, Math.min(srcW - sx, Math.ceil(bbox.w * srcW)));
  const sh = Math.max(1, Math.min(srcH - sy, Math.ceil(bbox.h * srcH)));

  const out = document.createElement('canvas');
  out.width = outW;
  out.height = outH;
  const ctx = out.getContext('2d');

  drawProductBackdrop(ctx, outW, outH, preset.bg);

  // Fit product cleanly at official fill percentage (e.g., 84% for Amazon/Flipkart)
  const maxDrawW = outW * preset.fill;
  const maxDrawH = outH * (preset.shadow ? preset.fill * 0.94 : preset.fill);
  const fit = Math.min(maxDrawW / sw, maxDrawH / sh);
  const dw = Math.round(sw * fit);
  const dh = Math.round(sh * fit);
  const dx = Math.round((outW - dw) * 0.5);
  const dy = Math.round((outH - dh) * (preset.shadow ? 0.47 : 0.5));

  // Realistic grounded studio contact shadow right beneath product base
  if (preset.shadow) {
    const shCx = outW * 0.5;
    const shCy = dy + dh - Math.max(4, dh * 0.018);
    const shRx = Math.max(24, dw * 0.42);
    const shRy = Math.max(8, dh * 0.055);
    const isDark = preset.bg === 'dark_luxury';

    ctx.save();
    ctx.translate(shCx, shCy);
    ctx.scale(1, shRy / shRx);

    // Wide soft ambient studio shadow
    const amb = ctx.createRadialGradient(0, 0, shRx * 0.08, 0, 0, shRx);
    amb.addColorStop(0, isDark ? 'rgba(0,0,0,0.72)' : 'rgba(15,23,42,0.28)');
    amb.addColorStop(0.55, isDark ? 'rgba(0,0,0,0.34)' : 'rgba(15,23,42,0.11)');
    amb.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = amb;
    ctx.beginPath();
    ctx.arc(0, 0, shRx, 0, Math.PI * 2);
    ctx.fill();

    // Tight crisp contact core directly under base
    const core = ctx.createRadialGradient(0, 0, 1, 0, 0, shRx * 0.58);
    core.addColorStop(0, isDark ? 'rgba(0,0,0,0.85)' : 'rgba(15,23,42,0.34)');
    core.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(0, 0, shRx * 0.58, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(iso, sx, sy, sw, sh, dx, dy, dw, dh);
  return out;
}

export async function exportCanvasBlob(canvas, { format = 'jpeg', minKB = 0, maxKB = 0, quality = 0.96 } = {}) {
  if (format === 'png') {
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    return { blob, kb: +(blob.size / 1024).toFixed(1), ext: 'png' };
  }
  const packed = await exportExactKBBlob(canvas, { minKB, maxKB, quality });
  return { ...packed, ext: 'jpg' };
}
