import { GLOBAL_EXTRA_PRESETS } from './global-presets.mjs';
// AuraFrame Pro — On-Device Browser AI Studio (v14)
// MediaPipe Vision + ORMBG Product Worker + Exact-KB JPEG/PDF Packer + Flatbed Scanner + Free No-Crop

const MP_VISION_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs';
const MP_WASM_ROOT = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm';
const MODEL_SEG = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite';
const MODEL_FACE = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/latest/face_landmarker.task';
const PDFLIB_URL = 'https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js';

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export const PASSPORT_PRESETS = [
  { id: 'in_passport', name: 'Indian Passport', sub: '35×45 mm • White BG',     type: 'photo', w: 630, h: 810, minKB: 30, maxKB: 300, headRatio: 0.68, eyeLine: 0.42, sheetCols: 4, sheetRows: 2, sheetCellW: 413, sheetCellH: 531, sheetLabel: '8 Photos (4×6" Sheet)' },
  { id: 'upsc',        name: 'UPSC Exam',       sub: '350×450 • 20–300 KB',     type: 'photo', w: 350, h: 450, minKB: 20, maxKB: 300, headRatio: 0.74, eyeLine: 0.42, sheetCols: 4, sheetRows: 2, sheetCellW: 413, sheetCellH: 531, sheetLabel: '8 Photos (4×6" Sheet)' },
  { id: 'state_psc',   name: 'State PSC / WBPSC', sub: '350×450 • 20–50 KB',    type: 'photo', w: 350, h: 450, minKB: 20, maxKB: 50,  headRatio: 0.72, eyeLine: 0.42, sheetCols: 4, sheetRows: 2, sheetCellW: 413, sheetCellH: 531, sheetLabel: '8 Photos (4×6" Sheet)' },
  { id: 'ojas_photo',  name: 'OJAS Gujarat Photo', sub: '3.6×5 cm • 10–15 KB',  type: 'photo', w: 213, h: 295, minKB: 10, maxKB: 15,  headRatio: 0.70, eyeLine: 0.41, sheetCols: 4, sheetRows: 2, sheetCellW: 413, sheetCellH: 572, sheetLabel: '8 Photos (4×6" Sheet)' },
  { id: 'ojas_sig',    name: 'OJAS Signature',  sub: '7.5×2.5 cm • 10–15 KB',   type: 'signature', w: 443, h: 148, minKB: 10, maxKB: 15 },
  { id: 'voter_id',    name: 'Voter ID (Form 6)', sub: '3.5×4.5 cm • ≤100 KB',  type: 'photo', w: 413, h: 531, minKB: 15, maxKB: 98,  headRatio: 0.70, eyeLine: 0.42, sheetCols: 4, sheetRows: 2, sheetCellW: 413, sheetCellH: 531, sheetLabel: '8 Photos (4×6" Sheet)' },
  { id: 'ibps_sbi',    name: 'IBPS / SBI / RBI', sub: '200×230 • 20–50 KB',     type: 'photo', w: 200, h: 230, minKB: 20, maxKB: 50,  headRatio: 0.70, eyeLine: 0.42, sheetCols: 4, sheetRows: 2, sheetCellW: 413, sheetCellH: 475, sheetLabel: '8 Photos (4×6" Sheet)' },
  { id: 'neet_nta',    name: 'NEET UG / NTA',   sub: '35×45 mm • 10–200 KB',    type: 'photo', w: 413, h: 531, minKB: 10, maxKB: 200, headRatio: 0.76, eyeLine: 0.42, sheetCols: 4, sheetRows: 2, sheetCellW: 413, sheetCellH: 531, sheetLabel: '8 Photos (4×6" Sheet)' },
  { id: 'us_oci',      name: 'US / OCI Visa',   sub: '2×2 inch • 600×600',      type: 'photo', w: 600, h: 600, minKB: 25, maxKB: 240, headRatio: 0.62, eyeLine: 0.43, sheetCols: 3, sheetRows: 2, sheetCellW: 560, sheetCellH: 560, sheetLabel: '6 Photos (4×6" Sheet)' },
  { id: 'gate',        name: 'GATE Exam',       sub: '480×640 • 5–200 KB',      type: 'photo', w: 480, h: 640, minKB: 15, maxKB: 200, headRatio: 0.70, eyeLine: 0.42, sheetCols: 4, sheetRows: 2, sheetCellW: 400, sheetCellH: 533, sheetLabel: '8 Photos (4×6" Sheet)' },
  { id: 'pan_card',    name: 'PAN Card',        sub: '213×213 • 10–50 KB',      type: 'photo', w: 213, h: 213, minKB: 12, maxKB: 50,  headRatio: 0.68, eyeLine: 0.43, sheetCols: 3, sheetRows: 2, sheetCellW: 540, sheetCellH: 540, sheetLabel: '6 Photos (4×6" Sheet)' },
  { id: 'signature',   name: 'SSC / Exam Sign', sub: '140×60 • 10–20 KB Ink',   type: 'signature', w: 140, h: 60, minKB: 10, maxKB: 20, dpi: 200 },
  ...GLOBAL_EXTRA_PRESETS
];

export const PASSPORT_BGS = [
  { id: 'white',      label: 'Pure White',     hex: '#FFFFFF' },
  { id: 'light_grey', label: 'UK/EU Grey',     hex: '#E5E7EB' },
  { id: 'cream',      label: 'Cream',          hex: '#F5F3EE' },
  { id: 'blue',       label: 'Light Blue',     hex: '#DBEAFE' },
  { id: 'id_red',     label: 'Red (ID/CPNS)',  hex: '#DC2626' },
  { id: 'id_blue',    label: 'Royal Blue',     hex: '#2563EB' }
];

export const DOC_PRESETS = [
  { id: 'pdf_200',     name: 'PDF Under 200 KB',   sub: 'Multi-Page • Clean A4 PDF', maxEdge: 1350, minKB: 0,  maxKB: 196, bw: false, isPdf: true },
  { id: 'pdf_500',     name: 'PDF Under 500 KB',   sub: 'Multi-Page • Sharp A4 PDF', maxEdge: 1650, minKB: 0,  maxKB: 492, bw: false, isPdf: true },
  { id: 'flatbed_200', name: 'JPG Under 200 KB',   sub: 'Flatbed White • Crisp Text', maxEdge: 1600, minKB: 20, maxKB: 195, bw: false, isPdf: false },
  { id: 'portal_100',  name: 'JPG Under 100 KB',   sub: 'Tight Portal / KYC Scan',    maxEdge: 1280, minKB: 15, maxKB: 98,  bw: false, isPdf: false },
  { id: 'ultra_50',    name: 'Ultra-Light 50 KB',  sub: 'Crisp B&W • Strict Limit',   maxEdge: 960,  minKB: 10, maxKB: 48,  bw: true,  isPdf: false },
  { id: 'hd_color',    name: 'HD Color Document',  sub: 'Shadow-Free • Full Color',   maxEdge: 2048, minKB: 0,  maxKB: 0,   bw: false, isPdf: false }
];

export const DSLR_MODES = [
  { id: 'bokeh',         name: 'DSLR f/1.4 Bokeh',  tag: 'Optical Depth Blur' },
  { id: 'dark_studio',   name: 'LinkedIn Dark',     tag: 'Executive Backdrop' },
  { id: 'clean_white',   name: 'Studio White',      tag: 'Clean Corporate' },
  { id: 'golden_studio', name: 'Warm Studio',       tag: 'Golden Bokeh' },
  { id: 'original',      name: 'Original BG',       tag: '4-Pass HDR Only' }
];

export const NOCROP_PRESETS = [
  { id: 'wa_dp',     name: 'WhatsApp DP (1:1)', sub: '1080×1080 • Full Fit', w: 1080, h: 1080 },
  { id: 'ig_4x5',    name: 'Instagram (4:5)',   sub: '1080×1350 • Tall Post', w: 1080, h: 1350 },
  { id: 'ig_square', name: 'Instagram (1:1)',   sub: '1080×1080 • Square',   w: 1080, h: 1080 }
];

export const NOCROP_FILLS = [
  { id: 'blur',  label: 'Soft Blur Fill' },
  { id: 'white', label: 'Pure White Frame' },
  { id: 'dark',  label: 'Obsidian Dark' }
];

export const PRODUCT_PRESETS = [
  { id: 'amazon_white',   name: 'Amazon / Flipkart', sub: '1600×1600 • Pure White',   w: 1600, h: 1600, fill: 0.84, bg: 'pure_white',   shadow: true,  format: 'jpeg', badge: 'Amazon/Flipkart 85% Fill ✓' },
  { id: 'meesho_square',  name: 'Meesho Catalog',    sub: '1200×1200 • Studio Light', w: 1200, h: 1200, fill: 0.82, bg: 'warm_white',   shadow: true,  format: 'jpeg', badge: 'Meesho 1:1 Catalog Ready ✓' },
  { id: 'luxury_marble',  name: 'White Marble',      sub: '1400×1400 • Soft Stage',   w: 1400, h: 1400, fill: 0.78, bg: 'marble',       shadow: true,  format: 'jpeg', badge: 'Studio Marble Stage ✓' },
  { id: 'insta_boutique', name: 'Insta Shop (4:5)',  sub: '1200×1500 • Soft Cream',   w: 1200, h: 1500, fill: 0.78, bg: 'cream_peach',  shadow: true,  format: 'jpeg', badge: 'Instagram 4:5 Feed Ready ✓' },
  { id: 'dark_luxury',    name: 'Dark Luxury',       sub: '1400×1400 • Spotlight',    w: 1400, h: 1400, fill: 0.78, bg: 'dark_luxury',  shadow: true,  format: 'jpeg', badge: 'Dark Studio Spotlight ✓' },
  { id: 'transparent',    name: 'Transparent PNG',   sub: 'Alpha Cutout • Canva',     w: 1400, h: 1400, fill: 0.88, bg: 'transparent',  shadow: false, format: 'png',  badge: 'Lossless Alpha PNG ✓' }
];

// ==========================================
// LAZY-LOADED MEDIAPIPE VISION SINGLETONS
// ==========================================
let visionLibPromise = null;
let segmenterPromise = null;
let landmarkerPromise = null;
let pdfLibPromise = null;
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

function getPdfLib(onStatus) {
  if (window.PDFLib) return Promise.resolve(window.PDFLib);
  if (!pdfLibPromise) {
    pdfLibPromise = new Promise((resolve, reject) => {
      if (onStatus) onStatus('Loading on-device PDF compiler (MIT, cached once)...');
      const s = document.createElement('script');
      s.src = PDFLIB_URL;
      s.async = true;
      s.onload = () => (window.PDFLib ? resolve(window.PDFLib) : reject(new Error('PDFLib failed to initialize')));
      s.onerror = () => {
        pdfLibPromise = null;
        reject(new Error('Could not load PDF compiler library'));
      };
      document.head.appendChild(s);
    });
  }
  return pdfLibPromise;
}

export function clearAiImageCache() {
  cachedMaskImg = null;
  cachedMaskCanvas = null;
  cachedGeomImg = null;
  cachedGeomData = null;
}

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


export async function stampJpegDpi(blob, dpi = 300) {
  const d = Math.round(Number(dpi) || 0);
  if (!blob || d < 72 || d > 2400 || blob.type !== 'image/jpeg') return blob;
  const buf = new Uint8Array(await blob.arrayBuffer());
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return blob;

  // Patch existing JFIF APP0 header in-place (0 bytes added)
  if (
    buf.length >= 20 &&
    buf[2] === 0xff && buf[3] === 0xe0 &&
    buf[6] === 0x4a && buf[7] === 0x46 && buf[8] === 0x49 && buf[9] === 0x46 && buf[10] === 0x00
  ) {
    const out = new Uint8Array(buf);
    out[13] = 1; // units: dots per inch
    out[14] = (d >> 8) & 0xff;
    out[15] = d & 0xff;
    out[16] = (d >> 8) & 0xff;
    out[17] = d & 0xff;
    return new Blob([out], { type: 'image/jpeg' });
  }

  // Otherwise insert a standards-compliant 18-byte JFIF APP0 right after SOI
  const app0 = new Uint8Array([
    0xff, 0xe0, 0x00, 0x10,
    0x4a, 0x46, 0x49, 0x46, 0x00,
    0x01, 0x01, 0x01,
    (d >> 8) & 0xff, d & 0xff,
    (d >> 8) & 0xff, d & 0xff,
    0x00, 0x00
  ]);
  const out = new Uint8Array(buf.length + app0.length);
  out.set(buf.subarray(0, 2), 0);
  out.set(app0, 2);
  out.set(buf.subarray(2), 2 + app0.length);
  return new Blob([out], { type: 'image/jpeg' });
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
    seg[1] = 0xfe;
    seg[2] = (segLen >> 8) & 0xff;
    seg[3] = segLen & 0xff;
    seg.fill(0x20, 4);
    segments.push(seg);
    needed -= seg.length;
  }
  const extraLen = segments.reduce((a, s) => a + s.length, 0);
  const out = new Uint8Array(buf.length + extraLen);
  let insertAt = 2;
  if (buf.length >= 6 && buf[2] === 0xff && buf[3] === 0xe0) {
    const app0Len = (buf[4] << 8) | buf[5];
    if (2 + 2 + app0Len <= buf.length) insertAt = 2 + 2 + app0Len;
  }
  out.set(buf.subarray(0, insertAt), 0);
  let offset = insertAt;
  for (const seg of segments) {
    out.set(seg, offset);
    offset += seg.length;
  }
  out.set(buf.subarray(insertAt), offset);
  return new Blob([out], { type: 'image/jpeg' });
}

export async function exportExactKBBlob(canvas, { minKB = 0, maxKB = 0, quality = 0.95, dpi = 300 } = {}) {
  if (!maxKB && !minKB) {
    let blob = await canvasToJpegBlob(canvas, quality);
    if (dpi) blob = await stampJpegDpi(blob, dpi);
    return { blob, kb: +(blob.size / 1024).toFixed(1), quality, dpi: dpi || 0, padded: false };
  }

  const maxBytes = maxKB ? maxKB * 1024 : Infinity;
  const minBytes = minKB ? minKB * 1024 : 0;

  let bestBlob = await canvasToJpegBlob(canvas, 0.96);
  let bestQ = 0.96;

  if (bestBlob.size > maxBytes) {
    let lo = 0.14;
    let hi = 0.95;
    bestBlob = null;
    for (let step = 0; step < 8; step++) {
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
      bestQ = 0.10;
      bestBlob = await canvasToJpegBlob(canvas, bestQ);
    }
  }

  if (dpi) bestBlob = await stampJpegDpi(bestBlob, dpi);
  let padded = false;
  if (minBytes > 0 && bestBlob.size < minBytes) {
    const targetBytes = maxKB
      ? Math.min(maxBytes - 320, Math.max(minBytes + 320, Math.round(minBytes + (maxBytes - minBytes) * 0.45)))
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
    dpi: dpi || 0,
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
// MODE 1A: OFFICIAL PASSPORT / EXAM PHOTO + NAME & DATE STAMP + 4×6" PRINT SHEET
// ==========================================
export function composePassportCanvas(polishedSrcCanvas, maskCanvas, geom, preset, bgHex = '#FFFFFF', makeSheet = false, stamp = null) {
  const outW = makeSheet ? preset.sheetCellW : preset.w;
  const outH = makeSheet ? preset.sheetCellH : preset.h;
  const stampName = String(stamp?.name || '').trim().toUpperCase();
  const stampDate = String(stamp?.date || '').trim();
  const hasStamp = Boolean(stamp?.enabled && (stampName || stampDate));

  const single = document.createElement('canvas');
  single.width = outW;
  single.height = outH;
  const ctx = single.getContext('2d');

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, outW, outH);

  const srcW = polishedSrcCanvas.width;
  const srcH = polishedSrcCanvas.height;
  const sxRatio = srcW / Math.max(1, geom.origW || srcW);
  const syRatio = srcH / Math.max(1, geom.origH || srcH);

  const eyeX = geom.eyeMidX * sxRatio;
  const eyeY = geom.eyeMidY * syRatio;
  const headH = geom.headH * syRatio;

  const effHeadRatio = hasStamp ? preset.headRatio * 0.90 : preset.headRatio;
  const effEyeLine = hasStamp ? Math.max(0.35, preset.eyeLine - 0.045) : preset.eyeLine;

  const targetHeadH = outH * effHeadRatio;
  let drawScale = targetHeadH / Math.max(20, headH);
  if (!maskCanvas) {
    drawScale = Math.max(drawScale, outW / srcW, outH / srcH);
  }

  const destEyeX = outW * 0.5;
  const destEyeY = outH * effEyeLine;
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

  // Official Name + Date of Photo white footer band (UPSC / PSC / OJAS / NEET)
  if (hasStamp) {
    const lines = [stampName, stampDate ? `DOP: ${stampDate}` : ''].filter(Boolean);
    const bandH = Math.round(outH * (lines.length === 2 ? 0.165 : 0.115));
    const bandY = outH - bandH;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, bandY, outW, bandH);
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = Math.max(1, outW * 0.003);
    ctx.beginPath();
    ctx.moveTo(0, bandY);
    ctx.lineTo(outW, bandY);
    ctx.stroke();

    ctx.fillStyle = '#0F172A';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const baseFont = Math.max(9, Math.round(bandH * (lines.length === 2 ? 0.34 : 0.50)));

    lines.forEach((line, idx) => {
      let fs = baseFont;
      ctx.font = `700 ${fs}px system-ui, -apple-system, Arial, sans-serif`;
      while (ctx.measureText(line).width > outW * 0.92 && fs > 8) {
        fs -= 1;
        ctx.font = `700 ${fs}px system-ui, -apple-system, Arial, sans-serif`;
      }
      const cy = lines.length === 2
        ? bandY + bandH * (idx === 0 ? 0.32 : 0.72)
        : bandY + bandH * 0.52;
      ctx.fillText(line, outW * 0.5, cy);
    });
  }

  if (!makeSheet) return single;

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
// MODE 1B: CLEAN PURE BLACK-INK EXAM SIGNATURE (SSC / IBPS / OJAS)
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

      const ink = clamp((0.83 - ratio) / 0.24, 0, 1);
      const val = Math.round((1 - ink) * 255);
      sd[i] = val;
      sd[i + 1] = val;
      sd[i + 2] = Math.min(255, val + Math.round(ink * 12));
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
// MODE 3: FLATBED DOCUMENT SCANNER & MULTI-PAGE EXACT-KB PDF COMPILER
// ==========================================
export function renderDocumentScanCanvas(img, preset, overrideMaxEdge = 0) {
  const edgeCap = overrideMaxEdge || preset.maxEdge;
  const scale = edgeCap ? Math.min(1, edgeCap / Math.max(img.naturalWidth, img.naturalHeight)) : 1;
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
    const nr = (sd[i] / Math.max(42, id[i])) * 246;
    const ng = (sd[i + 1] / Math.max(42, id[i + 1])) * 246;
    const nb = (sd[i + 2] / Math.max(42, id[i + 2])) * 246;

    if (preset.bw) {
      const l = clamp((0.299 * nr + 0.587 * ng + 0.114 * nb) / 255, 0, 1);
      const c = clamp((l - 0.14) / 0.74, 0, 1);
      const s = c * c * (3 - 2 * c);
      const v = Math.round(s * 255);
      sd[i] = v; sd[i + 1] = v; sd[i + 2] = v;
    } else {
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

export async function buildExactKBPdfBlob(imgList, preset, onStatus) {
  const PDFLib = await getPdfLib(onStatus);
  const maxBytes = (preset.maxKB || 196) * 1024;
  const pageCount = imgList.length;

  // Scale initial resolution gracefully when combining many pages into 200 KB
  let maxEdge = pageCount <= 1 ? preset.maxEdge : pageCount <= 3 ? 1150 : 900;
  if (onStatus) onStatus(`Cleaning shadows on ${pageCount} page${pageCount > 1 ? 's' : ''}...`);
  let scannedCanvases = imgList.map((im) => renderDocumentScanCanvas(im, preset, maxEdge));

  async function assemblePdf(canvases, q) {
    const pdfDoc = await PDFLib.PDFDocument.create();
    for (const c of canvases) {
      const jpgBlob = await canvasToJpegBlob(c, q);
      const jpgBytes = new Uint8Array(await jpgBlob.arrayBuffer());
      const embedded = await pdfDoc.embedJpg(jpgBytes);
      // Fit cleanly onto standard A4 portrait or landscape page (595×842 pt)
      const isLand = c.width > c.height;
      const pageW = isLand ? 841.89 : 595.28;
      const pageH = isLand ? 595.28 : 841.89;
      const page = pdfDoc.addPage([pageW, pageH]);
      const margin = 16;
      const fit = Math.min((pageW - margin * 2) / c.width, (pageH - margin * 2) / c.height);
      const dw = c.width * fit;
      const dh = c.height * fit;
      page.drawImage(embedded, {
        x: (pageW - dw) * 0.5,
        y: (pageH - dh) * 0.5,
        width: dw,
        height: dh
      });
    }
    const bytes = await pdfDoc.save({ useObjectStreams: true });
    return new Blob([bytes], { type: 'application/pdf' });
  }

  if (onStatus) onStatus(`Packing ${pageCount}-page A4 PDF cleanly under ${preset.maxKB} KB...`);

  // Step down resolution once if even low-quality exceeds target bytes (e.g. 6+ dense pages under 200 KB)
  let bestBlob = await assemblePdf(scannedCanvases, 0.86);
  if (bestBlob.size > maxBytes) {
    let lowProbe = await assemblePdf(scannedCanvases, 0.24);
    if (lowProbe.size > maxBytes && maxEdge > 620) {
      maxEdge = Math.max(540, Math.round(maxEdge * 0.62));
      scannedCanvases = imgList.map((im) => renderDocumentScanCanvas(im, preset, maxEdge));
    }
    let lo = 0.16;
    let hi = 0.88;
    bestBlob = null;
    for (let step = 0; step < 6; step++) {
      const mid = (lo + hi) * 0.5;
      const b = await assemblePdf(scannedCanvases, mid);
      if (b.size <= maxBytes) {
        bestBlob = b;
        lo = mid;
      } else {
        hi = mid;
      }
    }
    if (!bestBlob) bestBlob = await assemblePdf(scannedCanvases, 0.14);
  }

  return {
    blob: bestBlob,
    kb: +(bestBlob.size / 1024).toFixed(1),
    pages: pageCount,
    previewCanvas: scannedCanvases[0]
  };
}

// ==========================================
// MODE 4: TRUE DSLR f/1.4 OPTICAL BOKEH & STUDIO BACKDROP COMPOSITOR
// ==========================================
function makeSoftBlurCanvas(srcCanvas, strength = 14) {
  const w = srcCanvas.width;
  const h = srcCanvas.height;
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
    const orbs = [[0.18, 0.25, 0.14], [0.84, 0.22, 0.11], [0.78, 0.65, 0.16], [0.16, 0.72, 0.12]];
    orbs.forEach(([ox, oy, or]) => {
      const og = ctx.createRadialGradient(w * ox, h * oy, 1, w * ox, h * oy, w * or);
      og.addColorStop(0, 'rgba(251,191,36,0.22)');
      og.addColorStop(1, 'rgba(251,191,36,0)');
      ctx.fillStyle = og;
      ctx.fillRect(0, 0, w, h);
    });
  }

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
// MODE 5 (FREE MAGNET): NO-CROP WHATSAPP DP & INSTAGRAM FIT
// ==========================================
export function renderNoCropCanvas(img, preset, fillId = 'blur') {
  const outW = preset.w;
  const outH = preset.h;
  const out = document.createElement('canvas');
  out.width = outW;
  out.height = outH;
  const ctx = out.getContext('2d');

  if (fillId === 'white') {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, outW, outH);
  } else if (fillId === 'dark') {
    ctx.fillStyle = '#0B0F19';
    ctx.fillRect(0, 0, outW, outH);
  } else {
    // Cover-crop blurred ambient backdrop
    const coverScale = Math.max(outW / img.naturalWidth, outH / img.naturalHeight);
    const cw = Math.round(img.naturalWidth * coverScale);
    const ch = Math.round(img.naturalHeight * coverScale);
    const cover = document.createElement('canvas');
    cover.width = outW;
    cover.height = outH;
    cover.getContext('2d').drawImage(img, (outW - cw) * 0.5, (outH - ch) * 0.5, cw, ch);
    const blurred = makeSoftBlurCanvas(cover, 16);
    ctx.drawImage(blurred, 0, 0, outW, outH);
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    ctx.fillRect(0, 0, outW, outH);
  }

  // Fit full original photo cleanly with zero cropping
  const pad = fillId === 'blur' ? 0 : Math.round(Math.min(outW, outH) * 0.035);
  const fit = Math.min((outW - pad * 2) / img.naturalWidth, (outH - pad * 2) / img.naturalHeight);
  const dw = Math.round(img.naturalWidth * fit);
  const dh = Math.round(img.naturalHeight * fit);
  const dx = Math.round((outW - dw) * 0.5);
  const dy = Math.round((outH - dh) * 0.5);

  ctx.save();
  if (fillId === 'blur') {
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = 24;
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, dx, dy, dw, dh);
  ctx.restore();
  return out;
}

// ==========================================
// MODE 2: UNIVERSAL PRODUCT STUDIO (ORMBG APACHE-2.0 WORKER + MARKETPLACE STAGES)
// ==========================================
let productWorker = null;
let productWorkerJobSeq = 0;
let cachedProductImg = null;
let cachedProductCutout = null;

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
    ? { x: minX / mw, y: minY / mh, w: (maxX - minX + 1) / mw, h: (maxY - minY + 1) / mh }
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

  const srcW = polishedSrcCanvas.width;
  const srcH = polishedSrcCanvas.height;
  const iso = document.createElement('canvas');
  iso.width = srcW;
  iso.height = srcH;
  const ictx = iso.getContext('2d');
  ictx.drawImage(polishedSrcCanvas, 0, 0, srcW, srcH);
  ictx.globalCompositeOperation = 'destination-in';
  ictx.drawImage(maskCanvas, 0, 0, srcW, srcH);

  const sx = Math.max(0, Math.floor(bbox.x * srcW));
  const sy = Math.max(0, Math.floor(bbox.y * srcH));
  const sw = Math.max(1, Math.min(srcW - sx, Math.ceil(bbox.w * srcW)));
  const sh = Math.max(1, Math.min(srcH - sy, Math.ceil(bbox.h * srcH)));

  const out = document.createElement('canvas');
  out.width = outW;
  out.height = outH;
  const ctx = out.getContext('2d');

  drawProductBackdrop(ctx, outW, outH, preset.bg);

  const maxDrawW = outW * preset.fill;
  const maxDrawH = outH * (preset.shadow ? preset.fill * 0.94 : preset.fill);
  const fit = Math.min(maxDrawW / sw, maxDrawH / sh);
  const dw = Math.round(sw * fit);
  const dh = Math.round(sh * fit);
  const dx = Math.round((outW - dw) * 0.5);
  const dy = Math.round((outH - dh) * (preset.shadow ? 0.47 : 0.5));

  if (preset.shadow) {
    const shCx = outW * 0.5;
    const shCy = dy + dh - Math.max(4, dh * 0.018);
    const shRx = Math.max(24, dw * 0.42);
    const shRy = Math.max(8, dh * 0.055);
    const isDark = preset.bg === 'dark_luxury';

    ctx.save();
    ctx.translate(shCx, shCy);
    ctx.scale(1, shRy / shRx);

    const amb = ctx.createRadialGradient(0, 0, shRx * 0.08, 0, 0, shRx);
    amb.addColorStop(0, isDark ? 'rgba(0,0,0,0.72)' : 'rgba(15,23,42,0.28)');
    amb.addColorStop(0.55, isDark ? 'rgba(0,0,0,0.34)' : 'rgba(15,23,42,0.11)');
    amb.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = amb;
    ctx.beginPath();
    ctx.arc(0, 0, shRx, 0, Math.PI * 2);
    ctx.fill();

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

export async function exportCanvasBlob(canvas, { format = 'jpeg', minKB = 0, maxKB = 0, quality = 0.96, dpi = 300 } = {}) {
  if (format === 'png') {
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    return { blob, kb: +(blob.size / 1024).toFixed(1), ext: 'png' };
  }
  const packed = await exportExactKBBlob(canvas, { minKB, maxKB, quality, dpi });
  return { ...packed, ext: 'jpg' };
}

// ==========================================
// MODE 6: MANUAL PHOTO CROP + EXACT PIXELS (1200x700) + DECIMAL 0.1KB / MINIMUM-TO-MINIMUM SIZE
// ==========================================
export const CUSTOM_PIXEL_PRESETS = [
  { id: '1200x700',  label: '1200×700',  w: 1200, h: 700 },
  { id: '1920x1080', label: '1920×1080', w: 1920, h: 1080 },
  { id: '1080x1080', label: '1080×1080', w: 1080, h: 1080 },
  { id: '600x600',   label: '600×600',   w: 600,  h: 600 },
  { id: '350x450',   label: '350×450',   w: 350,  h: 450 },
  { id: '200x230',   label: '200×230',   w: 200,  h: 230 },
  { id: '140x60',    label: '140×60',    w: 140,  h: 60 },
  { id: 'orig',      label: 'Original',  w: 0,    h: 0 }
];

export function renderCustomCropCanvas(img, opts = {}) {
  const outW = clamp(Math.round(Number(opts.width) || img.naturalWidth || 1200), 16, 4096);
  const outH = clamp(Math.round(Number(opts.height) || img.naturalHeight || 700), 16, 4096);
  const zoom = clamp(Number(opts.zoom) || 1, 0.4, 5.0);
  const panX = clamp(Number(opts.panX) || 0, -1, 1);
  const panY = clamp(Number(opts.panY) || 0, -1, 1);
  const rotateDeg = clamp(Number(opts.rotateDeg) || 0, -45, 45);
  const bgHex = opts.bgHex || '#FFFFFF';

  const out = document.createElement('canvas');
  out.width = outW;
  out.height = outH;
  const ctx = out.getContext('2d');

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, outW, outH);

  const iw = img.naturalWidth;
  const ih = img.naturalHeight;
  const coverScale = Math.max(outW / iw, outH / ih);
  const drawScale = coverScale * zoom;
  const dw = iw * drawScale;
  const dh = ih * drawScale;

  // Smooth manual panning across both overflow and frame bounds
  const maxShiftX = Math.max(outW * 0.45, Math.abs(dw - outW) * 0.5 + outW * 0.15);
  const maxShiftY = Math.max(outH * 0.45, Math.abs(dh - outH) * 0.5 + outH * 0.15);

  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.translate(outW * 0.5 + panX * maxShiftX, outH * 0.5 + panY * maxShiftY);
  if (Math.abs(rotateDeg) > 0.05) ctx.rotate((rotateDeg * Math.PI) / 180);
  ctx.drawImage(img, -dw * 0.5, -dh * 0.5, dw, dh);
  ctx.restore();
  return out;
}

function encodeCanvasMime(canvas, mime, quality) {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => {
      if (blob && blob.type === mime) return resolve({ blob, mime });
      // Graceful fallback if browser lacks WebP encoding
      canvas.toBlob((fb) => resolve({ blob: fb, mime: 'image/jpeg' }), 'image/jpeg', quality);
    }, mime, quality);
  });
}

function downscaleCanvas(srcCanvas, factor) {
  const nw = Math.max(16, Math.round(srcCanvas.width * factor));
  const nh = Math.max(16, Math.round(srcCanvas.height * factor));
  const c = document.createElement('canvas');
  c.width = nw;
  c.height = nh;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(srcCanvas, 0, 0, nw, nh);
  return c;
}

export async function exportDecimalKBBlob(canvas, opts = {}) {
  const reqFormat = opts.format === 'webp' ? 'webp' : 'jpeg';
  const mime = reqFormat === 'webp' ? 'image/webp' : 'image/jpeg';
  const minPossible = Boolean(opts.minPossible);
  const autoScale = Boolean(opts.autoScale);
  const targetKB = Number(opts.targetKB) > 0 ? Math.max(0.1, Number(opts.targetKB)) : 0;
  const dpi = Number(opts.dpi) || 0;

  let workCanvas = canvas;

  // Minimum-to-Minimum mode: absolute smallest valid file size at requested dimensions
  if (minPossible) {
    const res = await encodeCanvasMime(workCanvas, mime, 0.01);
    const finalBlob = (dpi && res.mime === 'image/jpeg') ? await stampJpegDpi(res.blob, dpi) : res.blob;
    const ext = res.mime === 'image/webp' ? 'webp' : 'jpg';
    return {
      blob: finalBlob,
      bytes: finalBlob.size,
      kb: +(finalBlob.size / 1024).toFixed(2),
      dpi: res.mime === 'image/jpeg' ? dpi : 0,
      width: workCanvas.width,
      height: workCanvas.height,
      ext,
      mime: res.mime,
      hitTarget: true,
      scaled: false
    };
  }

  // No KB cap -> clean HD export
  if (!targetKB) {
    const res = await encodeCanvasMime(workCanvas, mime, 0.94);
    const finalBlob = (dpi && res.mime === 'image/jpeg') ? await stampJpegDpi(res.blob, dpi) : res.blob;
    const ext = res.mime === 'image/webp' ? 'webp' : 'jpg';
    return {
      blob: finalBlob,
      bytes: finalBlob.size,
      kb: +(finalBlob.size / 1024).toFixed(2),
      dpi: res.mime === 'image/jpeg' ? dpi : 0,
      width: workCanvas.width,
      height: workCanvas.height,
      ext,
      mime: res.mime,
      hitTarget: true,
      scaled: false
    };
  }

  const targetBytes = Math.max(102, Math.round(targetKB * 1024));
  let scaled = false;

  async function searchQuality(c) {
    const high = await encodeCanvasMime(c, mime, 0.95);
    if (high.blob.size <= targetBytes) return { ...high, hit: true };

    const floor = await encodeCanvasMime(c, mime, 0.01);
    if (floor.blob.size > targetBytes) return { ...floor, hit: false };

    let lo = 0.01;
    let hi = 0.94;
    let best = floor;
    for (let step = 0; step < 9; step++) {
      const mid = (lo + hi) * 0.5;
      const probe = await encodeCanvasMime(c, mime, mid);
      if (probe.blob.size <= targetBytes) {
        best = probe;
        lo = mid;
      } else {
        hi = mid;
      }
    }
    return { ...best, hit: true };
  }

  let bestRes = await searchQuality(workCanvas);

  // If user opted in to auto-scale for ultra-tiny targets (e.g. 0.5 KB or 1 KB), step pixels down cleanly
  if (!bestRes.hit && autoScale) {
    for (let round = 0; round < 6 && !bestRes.hit && Math.max(workCanvas.width, workCanvas.height) > 24; round++) {
      const ratio = Math.sqrt(targetBytes / Math.max(1, bestRes.blob.size)) * 0.86;
      const factor = clamp(ratio, 0.32, 0.82);
      workCanvas = downscaleCanvas(workCanvas, factor);
      scaled = true;
      bestRes = await searchQuality(workCanvas);
    }
  }

  const finalBlob = (dpi && bestRes.mime === 'image/jpeg') ? await stampJpegDpi(bestRes.blob, dpi) : bestRes.blob;
  const ext = bestRes.mime === 'image/webp' ? 'webp' : 'jpg';
  return {
    blob: finalBlob,
    bytes: finalBlob.size,
    kb: +(finalBlob.size / 1024).toFixed(2),
    dpi: bestRes.mime === 'image/jpeg' ? dpi : 0,
    width: workCanvas.width,
    height: workCanvas.height,
    ext,
    mime: bestRes.mime,
    hitTarget: bestRes.hit,
    scaled
  };
}

// ==========================================
// STEP 3: CLIENT-SIDE BULK ZIP PACKER (JSZIP 3.10.2 MIT, LAZY-LOADED)
// ==========================================
const JSZIP_URL = 'https://cdn.jsdelivr.net/npm/jszip@3.10.2/dist/jszip.min.js';
let jsZipPromise = null;

function getJSZip(onStatus) {
  if (window.JSZip) return Promise.resolve(window.JSZip);
  if (!jsZipPromise) {
    jsZipPromise = new Promise((resolve, reject) => {
      if (onStatus) onStatus('Loading local ZIP packer (MIT, cached once)...');
      const s = document.createElement('script');
      s.src = JSZIP_URL;
      s.async = true;
      s.onload = () => (window.JSZip ? resolve(window.JSZip) : reject(new Error('JSZip failed to load')));
      s.onerror = () => {
        jsZipPromise = null;
        reject(new Error('Could not load ZIP library'));
      };
      document.head.appendChild(s);
    });
  }
  return jsZipPromise;
}

export async function createZipFromEntries(entries, onStatus) {
  const JSZip = await getJSZip(onStatus);
  const zip = new JSZip();
  for (const item of entries) {
    zip.file(item.name, item.blob);
  }
  if (onStatus) onStatus(`Bundling ${entries.length} clean files into ZIP...`);
  const blob = await zip.generateAsync(
    { type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } },
    (meta) => {
      if (onStatus && typeof meta.percent === 'number') {
        onStatus(`Creating ZIP archive: ${Math.round(meta.percent)}%`);
      }
    }
  );
  return { blob, kb: +(blob.size / 1024).toFixed(1) };
}
