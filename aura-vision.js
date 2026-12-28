/**
 * AuraFrame Pro — Pure CIELAB Perceptual Vision & Border Matting Engine (v2.0)
 * Zero external neural weights, zero CDN fetches, deterministic offline math.
 */

// Fast sRGB (0..255) -> CIE L*a*b* conversion with linearized LUT
const SRGB_LIN = new Float32Array(256);
for (let i = 0; i < 256; i++) {
  const c = i / 255;
  SRGB_LIN[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function fLab(t) {
  return t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
}

export function rgbToLab(r, g, b, out, idx = 0) {
  const rl = SRGB_LIN[r], gl = SRGB_LIN[g], bl = SRGB_LIN[b];
  const x = (0.4124564 * rl + 0.3575761 * gl + 0.1804375 * bl) / 0.95047;
  const y = 0.2126729 * rl + 0.7151522 * gl + 0.0721750 * bl;
  const z = (0.0193339 * rl + 0.1191920 * gl + 0.9503041 * bl) / 1.08883;
  const fx = fLab(x), fy = fLab(y), fz = fLab(z);
  out[idx] = 116 * fy - 16;
  out[idx + 1] = 500 * (fx - fy);
  out[idx + 2] = 200 * (fy - fz);
}

function isSkinRgb(r, g, b) {
  const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
  const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
  return r > 70 && g > 35 && b > 20 && r > g && r > b && Math.abs(r - g) > 10 && cb >= 75 && cb <= 130 && cr >= 131 && cr <= 178;
}

// Deterministic K-Means clustering on border CIELAB samples (handles uneven studio walls)
function clusterBorderLab(samples, k = 4) {
  const n = samples.length / 3;
  if (n === 0) return new Float32Array([95, 0, 0]);
  const K = Math.min(k, n);
  const centers = new Float32Array(K * 3);
  for (let c = 0; c < K; c++) {
    const idx = Math.floor((c * n) / K) * 3;
    centers[c * 3] = samples[idx];
    centers[c * 3 + 1] = samples[idx + 1];
    centers[c * 3 + 2] = samples[idx + 2];
  }
  const sums = new Float32Array(K * 3);
  const counts = new Uint32Array(K);
  for (let iter = 0; iter < 6; iter++) {
    sums.fill(0);
    counts.fill(0);
    for (let i = 0; i < n; i++) {
      const L = samples[i * 3], a = samples[i * 3 + 1], b = samples[i * 3 + 2];
      let bestC = 0, bestD = 1e12;
      for (let c = 0; c < K; c++) {
        const dL = L - centers[c * 3], da = a - centers[c * 3 + 1], db = b - centers[c * 3 + 2];
        const d = dL * dL + da * da + db * db;
        if (d < bestD) { bestD = d; bestC = c; }
      }
      sums[bestC * 3] += L;
      sums[bestC * 3 + 1] += a;
      sums[bestC * 3 + 2] += b;
      counts[bestC]++;
    }
    for (let c = 0; c < K; c++) {
      if (counts[c] > 0) {
        centers[c * 3] = sums[c * 3] / counts[c];
        centers[c * 3 + 1] = sums[c * 3 + 1] / counts[c];
        centers[c * 3 + 2] = sums[c * 3 + 2] / counts[c];
      }
    }
  }
  return centers;
}

/**
 * Pure CIELAB Geodesic Border-Connected Foreground Matting.
 * Returns a full-resolution alpha mask canvas (alpha=255 foreground, alpha=0 background).
 */
export function computeForegroundMaskCanvas(img, { mode = 'portrait', maxWorkDim = 320 } = {}) {
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  const scale = Math.min(1, maxWorkDim / Math.max(srcW, srcH));
  const w = Math.max(48, Math.round(srcW * scale));
  const h = Math.max(48, Math.round(srcH * scale));

  const work = document.createElement('canvas');
  work.width = w;
  work.height = h;
  const wctx = work.getContext('2d', { willReadFrequently: true });
  wctx.drawImage(img, 0, 0, w, h);
  const rgba = wctx.getImageData(0, 0, w, h).data;

  const total = w * h;
  const lab = new Float32Array(total * 3);
  const borderSamples = [];

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const p = idx * 4;
      rgbToLab(rgba[p], rgba[p + 1], rgba[p + 2], lab, idx * 3);

      // Sample top, left, right border strips (for portrait skip bottom torso edge; for product sample all 4)
      const isBorder = x < 4 || x >= w - 4 || y < 4 || (mode === 'product' && y >= h - 4);
      if (isBorder && ((x + y) & 1) === 0) {
        if (mode === 'portrait' && isSkinRgb(rgba[p], rgba[p + 1], rgba[p + 2])) continue;
        borderSamples.push(lab[idx * 3], lab[idx * 3 + 1], lab[idx * 3 + 2]);
      }
    }
  }

  const centers = clusterBorderLab(new Float32Array(borderSamples), 4);
  const K = centers.length / 3;

  // Compute min CIELAB delta-E distance to border clusters for every pixel
  const bgDist = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    const L = lab[i * 3], a = lab[i * 3 + 1], b = lab[i * 3 + 2];
    let minD = 1e12;
    for (let c = 0; c < K; c++) {
      const dL = L - centers[c * 3], da = a - centers[c * 3 + 1], db = b - centers[c * 3 + 2];
      const d = dL * dL * 0.72 + da * da + db * db;
      if (d < minD) minD = d;
    }
    bgDist[i] = Math.sqrt(minD);
  }

  // Border-connected BFS flood fill (prevents punching holes inside clothing/subject)
  const visitedBg = new Uint8Array(total);
  const queue = new Int32Array(total);
  let qHead = 0, qTail = 0;

  const seed = (x, y) => {
    const idx = y * w + x;
    if (visitedBg[idx]) return;
    if (bgDist[idx] <= 24) {
      visitedBg[idx] = 1;
      queue[qTail++] = idx;
    }
  };

  for (let x = 0; x < w; x++) {
    seed(x, 0);
    if (mode === 'product') seed(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    seed(0, y);
    seed(w - 1, y);
  }

  const baseThresh = mode === 'product' ? 19.5 : 22.0;
  while (qHead < qTail) {
    const cur = queue[qHead++];
    const cx = cur % w;
    const cy = (cur - cx) / w;
    const cL = lab[cur * 3], ca = lab[cur * 3 + 1], cb = lab[cur * 3 + 2];

    const nbrs = [];
    if (cx > 0) nbrs.push(cur - 1);
    if (cx < w - 1) nbrs.push(cur + 1);
    if (cy > 0) nbrs.push(cur - w);
    if (cy < h - 1) nbrs.push(cur + w);

    for (let k = 0; k < nbrs.length; k++) {
      const nIdx = nbrs[k];
      if (visitedBg[nIdx]) continue;
      const nx = nIdx % w;
      const ny = (nIdx - nx) / w;
      const np = nIdx * 4;

      // Skin & torso center protection in portrait mode
      if (mode === 'portrait') {
        if (isSkinRgb(rgba[np], rgba[np + 1], rgba[np + 2])) continue;
        if (ny > h * 0.62 && nx > w * 0.25 && nx < w * 0.75 && bgDist[nIdx] > 11) continue;
      }

      const dL = lab[nIdx * 3] - cL, da = lab[nIdx * 3 + 1] - ca, db = lab[nIdx * 3 + 2] - cb;
      const stepDelta = Math.sqrt(dL * dL * 0.7 + da * da + db * db);
      if (bgDist[nIdx] <= baseThresh && stepDelta <= 15.5) {
        visitedBg[nIdx] = 1;
        queue[qTail++] = nIdx;
      }
    }
  }

  // Build soft foreground alpha with edge-aware feathering (3x3 weighted pass)
  const rawAlpha = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    if (visitedBg[i]) {
      rawAlpha[i] = 0;
    } else if (bgDist[i] < baseThresh + 8) {
      rawAlpha[i] = Math.min(1, Math.max(0, (bgDist[i] - (baseThresh - 4)) / 12));
    } else {
      rawAlpha[i] = 1;
    }
  }

  const outImg = wctx.createImageData(w, h);
  const dst = outImg.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      let sum = rawAlpha[idx] * 4;
      let wSum = 4;
      if (x > 0) { sum += rawAlpha[idx - 1]; wSum++; }
      if (x < w - 1) { sum += rawAlpha[idx + 1]; wSum++; }
      if (y > 0) { sum += rawAlpha[idx - w]; wSum++; }
      if (y < h - 1) { sum += rawAlpha[idx + w]; wSum++; }
      const a = Math.round(Math.min(1, Math.max(0, sum / wSum)) * 255);
      const p = idx * 4;
      dst[p] = 255;
      dst[p + 1] = 255;
      dst[p + 2] = 255;
      dst[p + 3] = a;
    }
  }
  wctx.putImageData(outImg, 0, 0);

  // Upscale alpha mask cleanly to native image dimensions
  const fullMask = document.createElement('canvas');
  fullMask.width = srcW;
  fullMask.height = srcH;
  const fctx = fullMask.getContext('2d');
  fctx.imageSmoothingEnabled = true;
  fctx.imageSmoothingQuality = 'high';
  fctx.drawImage(work, 0, 0, srcW, srcH);
  return fullMask;
}

/**
 * Pure Anthropometric Skin-Cluster & Native FaceDetector Portrait Geometry Estimator.
 */
export async function estimatePortraitGeometry(img, fallbackVision = null) {
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;

  // 1. Prefer OS/Browser native FaceDetector if available (zero external code)
  if (typeof globalThis.FaceDetector === 'function') {
    try {
      const detector = new globalThis.FaceDetector({ fastMode: true, maxDetectedFaces: 1 });
      const faces = await detector.detect(img);
      if (faces?.length) {
        const bb = faces[0].boundingBox;
        const headTop = Math.max(0, bb.y - bb.height * 0.28);
        const chinY = Math.min(srcH, bb.y + bb.height * 1.05);
        return {
          cx: bb.x + bb.width / 2,
          eyeY: bb.y + bb.height * 0.40,
          headTop,
          chinY,
          headHeight: Math.max(20, chinY - headTop),
          source: 'NativeFaceDetector'
        };
      }
    } catch {}
  }

  // 2. Pure YCbCr Skin-Cluster Anthropometric Estimator
  const w = 160;
  const h = Math.max(80, Math.round((srcH / srcW) * w));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;

  let minX = w, maxX = 0, minY = h, maxY = 0, sumX = 0, count = 0;
  for (let y = Math.floor(h * 0.05); y < Math.floor(h * 0.72); y++) {
    for (let x = Math.floor(w * 0.14); x < Math.floor(w * 0.86); x++) {
      const p = (y * w + x) * 4;
      if (isSkinRgb(d[p], d[p + 1], d[p + 2])) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        sumX += x;
        count++;
      }
    }
  }

  if (count >= 45 && maxX > minX + 8 && maxY > minY + 10) {
    const sx = srcW / w;
    const sy = srcH / h;
    const faceH = (maxY - minY) * sy;
    const cx = (sumX / count) * sx;
    const headTop = Math.max(0, minY * sy - faceH * 0.30);
    const chinY = Math.min(srcH, maxY * sy + faceH * 0.08);
    return {
      cx,
      eyeY: minY * sy + faceH * 0.36,
      headTop,
      chinY,
      headHeight: Math.max(srcH * 0.25, chinY - headTop),
      source: 'AuraVision-YCbCr'
    };
  }

  // 3. Deterministic rule-of-thirds portrait fallback
  const fx = fallbackVision?.faceBox;
  if (fx && fx.w > 0 && fx.h > 0) {
    return {
      cx: (fx.x + fx.w / 2) * srcW,
      eyeY: (fx.y + fx.h * 0.38) * srcH,
      headTop: Math.max(0, (fx.y - fx.h * 0.25) * srcH),
      chinY: Math.min(srcH, (fx.y + fx.h * 1.05) * srcH),
      headHeight: Math.max(srcH * 0.32, fx.h * 1.3 * srcH),
      source: 'AuraVision-Fallback'
    };
  }

  return {
    cx: srcW * 0.5,
    eyeY: srcH * 0.38,
    headTop: srcH * 0.14,
    chinY: srcH * 0.68,
    headHeight: srcH * 0.54,
    source: 'AuraVision-Default'
  };
}
