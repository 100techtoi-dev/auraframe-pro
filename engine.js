// 100% Client-Side Photo Psychology Engine — Photos never leave the browser.
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function analyzeImage(img) {
  const maxSample = 240;
  const scale = Math.min(1, maxSample / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(16, Math.round(img.naturalWidth * scale));
  const h = Math.max(16, Math.round(img.naturalHeight * scale));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;
  const n = w * h;

  let sumR = 0, sumG = 0, sumB = 0;
  let sumL = 0, sumL2 = 0;
  let shadows = 0, highlights = 0, skinPx = 0, satSum = 0;

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    sumR += r; sumG += g; sumB += b;
    const l = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    sumL += l;
    sumL2 += l * l;
    if (l < 0.18) shadows++;
    if (l > 0.85) highlights++;

    const maxC = Math.max(r, g, b), minC = Math.min(r, g, b);
    satSum += maxC > 0 ? (maxC - minC) / maxC : 0;

    // YCbCr skin-tone detection for portrait protection
    const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
    const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
    if (cb >= 77 && cb <= 127 && cr >= 133 && cr <= 173 && r > 60) skinPx++;
  }

  const meanL = sumL / n;
  const stdL = Math.sqrt(Math.max(0, sumL2 / n - meanL * meanL));
  const avgR = sumR / n, avgG = sumG / n, avgB = sumB / n;

  return {
    meanL,
    stdL,
    avgR,
    avgG,
    avgB,
    shadowRatio: shadows / n,
    highlightRatio: highlights / n,
    skinRatio: skinPx / n,
    avgSat: satSum / n
  };
}

export function generatePsychologyProfile(stats, seed = 0) {
  const isBase = seed === 0;
  const rnd = mulberry32(seed || 0x9e3779b9);
  const jitter = (amp) => (isBase ? 0 : (rnd() * 2 - 1) * amp);

  // 1. Gray-world gentle white balance correction (neutralizes dull casts without killing mood)
  const gray = (stats.avgR + stats.avgG + stats.avgB) / 3 || 128;
  const wbStrength = 0.32 + jitter(0.10);
  const wbR = clamp(1 + ((gray / Math.max(20, stats.avgR)) - 1) * wbStrength + jitter(0.03), 0.88, 1.14);
  const wbG = clamp(1 + ((gray / Math.max(20, stats.avgG)) - 1) * wbStrength * 0.85, 0.92, 1.08);
  const wbB = clamp(1 + ((gray / Math.max(20, stats.avgB)) - 1) * wbStrength + jitter(0.035), 0.88, 1.14);

  // 2. Human visual appeal luminance sweet spot (~0.50-0.54)
  const targetL = 0.52 + jitter(0.045);
  const exposure = clamp((targetL - stats.meanL) * 0.72 + jitter(0.04), -0.24, 0.32);

  // 3. Filmic S-curve contrast (boost flat shots, tame harsh contrast)
  const contrast = clamp(0.16 + (0.24 - stats.stdL) * 0.65 + jitter(0.07), 0.04, 0.34);

  // 4. Shadow lift & highlight roll-off
  const shadowLift = clamp(0.08 + stats.shadowRatio * 0.32 + jitter(0.05), 0.0, 0.28);
  const highlightRoll = clamp(0.06 + stats.highlightRatio * 0.35 + jitter(0.04), 0.02, 0.26);

  // 5. Skin-safe vibrance (higher pop on scenery, gentler on faces)
  const skinShield = stats.skinRatio > 0.08;
  const vibranceBase = skinShield ? 0.20 : 0.28;
  const vibrance = clamp(vibranceBase + (0.35 - stats.avgSat) * 0.35 + jitter(0.09), 0.06, 0.42);

  // 6. Warm-cool psychological harmony (sunlit highlights, clean cool shadows)
  const warmHighlights = clamp((skinShield ? 0.055 : 0.065) + jitter(0.035), 0.01, 0.12);
  const coolShadows = clamp(0.045 + jitter(0.03), 0.0, 0.10);

  // 7. Micro-contrast clarity & eye-guiding subtle vignette
  const clarity = clamp(0.22 + jitter(0.10), 0.08, 0.38);
  const vignette = clamp(0.13 + jitter(0.05), 0.05, 0.24);

  const dnaRaw = [
    wbR, wbG, wbB, exposure, contrast, shadowLift,
    highlightRoll, vibrance, warmHighlights, coolShadows, clarity, vignette
  ].map((x) => Math.round((x + 2) * 10000).toString(36)).join('-');

  const cues = [];
  if (skinShield) cues.push('Skin-Tone Shield Active');
  if (Math.abs(exposure) > 0.05) cues.push(exposure > 0 ? 'Golden Midtone Lift' : 'Glare Balance');
  cues.push('Filmic S-Curve Depth');
  cues.push('Warm/Cool Harmony');
  if (clarity > 0.18) cues.push('Micro-Clarity Pop');
  cues.push('Focal Eye-Guide Vignette');

  return {
    seed,
    dna: dnaRaw.slice(0, 24).toUpperCase(),
    wbR, wbG, wbB, exposure, contrast, shadowLift,
    highlightRoll, vibrance, warmHighlights, coolShadows, clarity, vignette,
    skinShield,
    cues
  };
}

function applyUnsharpClarity(data, w, h, amount) {
  if (amount <= 0.01) return;
  const luma = new Float32Array(w * h);
  for (let i = 0, p = 0; p < luma.length; i += 4, p++) {
    luma[p] = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
  }
  const strength = amount * 0.85;
  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    for (let x = 1; x < w - 1; x++) {
      const idx = row + x;
      const blur =
        (luma[idx - w - 1] + 2 * luma[idx - w] + luma[idx - w + 1] +
         2 * luma[idx - 1] + 4 * luma[idx] + 2 * luma[idx + 1] +
         luma[idx + w - 1] + 2 * luma[idx + w] + luma[idx + w + 1]) / 16;
      const diff = (luma[idx] - blur) * strength;
      const o = idx * 4;
      data[o] = clamp(data[o] + diff, 0, 255);
      data[o + 1] = clamp(data[o + 1] + diff, 0, 255);
      data[o + 2] = clamp(data[o + 2] + diff, 0, 255);
    }
  }
}

export function renderProcessedCanvas(img, profile, options = {}) {
  const { maxEdge = 760, watermark = true } = options;
  const origW = img.naturalWidth;
  const origH = img.naturalHeight;
  const scale = maxEdge ? Math.min(1, maxEdge / Math.max(origW, origH)) : 1;
  const w = Math.max(1, Math.round(origW * scale));
  const h = Math.max(1, Math.round(origH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);

  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;

  const {
    wbR, wbG, wbB, exposure, contrast, shadowLift,
    highlightRoll, vibrance, warmHighlights, coolShadows, clarity, vignette
  } = profile;

  const expMult = Math.pow(2, exposure);
  const invW = 1 / w;
  const invH = 1 / h;

  for (let y = 0; y < h; y++) {
    const dy = (y * invH - 0.5) * 2;
    const dy2 = dy * dy;
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      let r = (d[i] / 255) * wbR * expMult;
      let g = (d[i + 1] / 255) * wbG * expMult;
      let b = (d[i + 2] / 255) * wbB * expMult;

      // Shadow recovery & highlight roll-off
      let lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const shMask = Math.pow(clamp(1 - lum, 0, 1), 2.2);
      const hiMask = Math.pow(clamp(lum, 0, 1), 2.4);
      const lift = 1 + shadowLift * shMask - highlightRoll * hiMask;
      r *= lift; g *= lift; b *= lift;

      // Filmic S-curve contrast per channel
      const sCurve = (v) => {
        const c = clamp(v, 0, 1);
        const s = c * c * (3 - 2 * c);
        return c + (s - c) * contrast * 2.2;
      };
      r = sCurve(r); g = sCurve(g); b = sCurve(b);

      // Skin-safe vibrance
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const sat = maxC - minC;
      const skinWeight = r > g && g > b && (r - g) > 0.04 ? 0.42 : 1.0;
      const vibFactor = vibrance * (1 - sat) * skinWeight;
      const avg = (r + g + b) / 3;
      r += (r - avg) * vibFactor;
      g += (g - avg) * vibFactor;
      b += (b - avg) * vibFactor;

      // Psychological warm highlights + cool shadows split toning
      lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const hiT = clamp((lum - 0.45) / 0.55, 0, 1);
      const shT = clamp((0.45 - lum) / 0.45, 0, 1);
      r += warmHighlights * hiT * 0.45 - coolShadows * shT * 0.22;
      g += warmHighlights * hiT * 0.16;
      b += coolShadows * shT * 0.48 - warmHighlights * hiT * 0.24;

      // Eye-guiding subtle radial vignette
      const dx = (x * invW - 0.5) * 2;
      const dist2 = dx * dx + dy2;
      const vig = 1 - vignette * clamp((dist2 - 0.35) * 0.65, 0, 1);

      d[i] = clamp(r * vig * 255, 0, 255);
      d[i + 1] = clamp(g * vig * 255, 0, 255);
      d[i + 2] = clamp(b * vig * 255, 0, 255);
    }
  }

  applyUnsharpClarity(d, w, h, clarity);
  ctx.putImageData(imgData, 0, 0);

  // Preview protection: bake watermark directly into preview canvas pixels
  if (watermark) {
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(-Math.PI / 6);
    const fontSize = Math.max(14, Math.round(Math.min(w, h) * 0.042));
    ctx.font = `700 ${fontSize}px system-ui, -apple-system, sans-serif`;
    ctx.textAlign = 'center';
    const label = 'AURAFRAME PRO • FREE PREVIEW • ₹1 HD UNLOCK';
    const stepX = fontSize * 20;
    const stepY = fontSize * 4.2;
    for (let y = -h * 1.2; y <= h * 1.2; y += stepY) {
      for (let x = -w * 1.4; x <= w * 1.4; x += stepX) {
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        ctx.fillText(label, x + 1, y + 1);
        ctx.fillStyle = 'rgba(255,255,255,0.34)';
        ctx.fillText(label, x, y);
      }
    }
    ctx.restore();
  }

  return canvas;
}
