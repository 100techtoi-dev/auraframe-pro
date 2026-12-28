// AuraFrame Pro v6 — 4-Pass WebGL2 GPU Local HDR, Chroma Denoise & Face-Aware Psychology Engine (100% Client-Side)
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

function rgbToHsl(r, g, b) {
  const max = r > g ? (r > b ? r : b) : (g > b ? g : b);
  const min = r < g ? (r < b ? r : b) : (g < b ? g : b);
  const l = (max + min) * 0.5;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h * 60, s, l];
}

function hslToRgb(h, s, l) {
  if (s <= 0.0001) return [l, l, l];
  h = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c * 0.5;
  let r = 0, g = 0, b = 0;
  if (h < 60)      { r = c; g = x; }
  else if (h < 120){ r = x; g = c; }
  else if (h < 180){ g = c; b = x; }
  else if (h < 240){ g = x; b = c; }
  else if (h < 300){ r = x; b = c; }
  else             { r = c; b = x; }
  return [r + m, g + m, b + m];
}

function isSkinPixel(r255, g255, b255) {
  if (r255 <= 55 || r255 <= g255 || g255 <= b255) return false;
  const cb = 128 - 0.168736 * r255 - 0.331264 * g255 + 0.5 * b255;
  const cr = 128 + 0.5 * r255 - 0.418688 * g255 - 0.081312 * b255;
  return cb >= 77 && cb <= 127 && cr >= 133 && cr <= 173;
}

// ==========================================
// 4 CURATED ZERO-SLIDER STUDIO LOOKS (SEEDS 0..3)
// ==========================================
export const LOOK_PRESETS = [
  {
    seed: 0,
    name: 'Auto Signature',
    tag: 'Best Match',
    expD: 0.02, conD: 0.02, vibD: 0.03, warmD: 0.012, coolD: 0.006,
    clarD: 0.02, vigD: 0.0, shD: 0.02, hiD: 0.03, smoothD: 0.0, hdrD: 0.02
  },
  {
    seed: 1,
    name: 'Studio Glow',
    tag: 'Airy & Luminous',
    expD: 0.09, conD: -0.02, vibD: 0.06, warmD: 0.026, coolD: -0.014,
    clarD: -0.03, vigD: -0.04, shD: 0.08, hiD: 0.05, smoothD: 0.08, hdrD: 0.06
  },
  {
    seed: 2,
    name: 'Golden Cinema',
    tag: 'Warm Film',
    expD: -0.02, conD: 0.07, vibD: 0.02, warmD: 0.068, coolD: 0.034,
    clarD: 0.01, vigD: 0.05, shD: -0.01, hiD: 0.05, smoothD: 0.02, hdrD: -0.04
  },
  {
    seed: 3,
    name: 'Crisp Luxury',
    tag: 'Deep & Sharp',
    expD: 0.0, conD: 0.09, vibD: 0.07, warmD: -0.005, coolD: 0.018,
    clarD: 0.09, vigD: 0.03, shD: 0.01, hiD: 0.04, smoothD: -0.03, hdrD: 0.08
  }
];

// ==========================================
// ON-DEVICE LOCAL FACE + SALIENCY VISION DETECTOR
// ==========================================
function detectLocalVision(skinGrid, lumaGrid, satGrid, w, h) {
  const scale = Math.min(1, 52 / Math.max(w, h));
  const gw = Math.max(16, Math.round(w * scale));
  const gh = Math.max(16, Math.round(h * scale));
  const cells = gw * gh;

  const skinCnt = new Float32Array(cells);
  const pixCnt = new Float32Array(cells);
  const lumSum = new Float32Array(cells);
  const satSum = new Float32Array(cells);
  const edgeSum = new Float32Array(cells);

  for (let y = 0; y < h; y++) {
    const gy = Math.min(gh - 1, Math.floor((y / h) * gh));
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const gx = Math.min(gw - 1, Math.floor((x / w) * gw));
      const p = row + x;
      const c = gy * gw + gx;
      pixCnt[c]++;
      skinCnt[c] += skinGrid[p];
      lumSum[c] += lumaGrid[p];
      satSum[c] += satGrid[p];
      if (x > 0 && x < w - 1 && y > 0 && y < h - 1) {
        edgeSum[c] += Math.abs(lumaGrid[p + 1] - lumaGrid[p - 1]) +
                      Math.abs(lumaGrid[p + w] - lumaGrid[p - w]);
      }
    }
  }

  let salWeightSum = 0, salX = 0, salY = 0, salPeak = 0;
  for (let gy = 1; gy < gh - 1; gy++) {
    const ny = (gy + 0.5) / gh;
    for (let gx = 1; gx < gw - 1; gx++) {
      const nx = (gx + 0.5) / gw;
      const c = gy * gw + gx;
      const n = Math.max(1, pixCnt[c]);
      const e = edgeSum[c] / n;
      const s = satSum[c] / n;
      const dCenter = Math.hypot(nx - 0.5, ny - 0.5);
      const centerPrior = Math.exp(-dCenter * dCenter * 2.4);
      const sal = (e * 1.65 + s * 0.55) * (0.35 + 0.65 * centerPrior);
      if (sal > salPeak) salPeak = sal;
      const wSal = sal * sal;
      salWeightSum += wSal;
      salX += nx * wSal;
      salY += ny * wSal;
    }
  }
  const subX = salWeightSum > 0.0001 ? clamp(salX / salWeightSum, 0.2, 0.8) : 0.5;
  const subY = salWeightSum > 0.0001 ? clamp(salY / salWeightSum, 0.2, 0.8) : 0.5;
  const subConfidence = clamp(salPeak * 1.4, 0, 1);

  const visited = new Uint8Array(cells);
  const candidates = [];

  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      const start = gy * gw + gx;
      if (visited[start]) continue;
      if (skinCnt[start] / Math.max(1, pixCnt[start]) < 0.42) continue;

      const queue = [start];
      visited[start] = 1;
      let head = 0;
      let minX = gx, maxX = gx, minY = gy, maxY = gy;
      let area = 0, lumTotal = 0;

      while (head < queue.length) {
        const cur = queue[head++];
        const cx = cur % gw;
        const cy = (cur / gw) | 0;
        area++;
        lumTotal += lumSum[cur] / Math.max(1, pixCnt[cur]);
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;

        const neighbors = [
          cx > 0 ? cur - 1 : -1,
          cx < gw - 1 ? cur + 1 : -1,
          cy > 0 ? cur - gw : -1,
          cy < gh - 1 ? cur + gw : -1
        ];
        for (let k = 0; k < 4; k++) {
          const nb = neighbors[k];
          if (nb >= 0 && !visited[nb] && (skinCnt[nb] / Math.max(1, pixCnt[nb])) >= 0.36) {
            visited[nb] = 1;
            queue.push(nb);
          }
        }
      }

      const bw = maxX - minX + 1;
      const bh = maxY - minY + 1;
      const boxArea = bw * bh;
      const areaFrac = area / cells;
      const fillRatio = area / Math.max(1, boxArea);
      const normW = bw / gw;
      const normH = bh / gh;
      const realAspect = (normW * w) / Math.max(1, normH * h);

      if (areaFrac < 0.011 || areaFrac > 0.52) continue;
      if (fillRatio < 0.34) continue;
      if (realAspect < 0.48 || realAspect > 1.75) continue;

      const headRatioH = realAspect < 0.65 ? normH * 0.68 : normH;
      const topY = minY / gh;
      const leftX = minX / gw;

      const px0 = Math.max(0, Math.floor(leftX * w));
      const px1 = Math.min(w - 1, Math.ceil((leftX + normW) * w));
      const pyEye0 = Math.max(0, Math.floor((topY + headRatioH * 0.24) * h));
      const pyEye1 = Math.min(h - 1, Math.ceil((topY + headRatioH * 0.48) * h));
      const pyCheek0 = Math.max(0, Math.floor((topY + headRatioH * 0.50) * h));
      const pyCheek1 = Math.min(h - 1, Math.ceil((topY + headRatioH * 0.74) * h));

      let eyeBandL = 0, eyeBandN = 0, eyeDarkPx = 0;
      for (let py = pyEye0; py <= pyEye1; py++) {
        for (let px = px0; px <= px1; px++) {
          const lv = lumaGrid[py * w + px];
          eyeBandL += lv;
          eyeBandN++;
          if (lv < (lumTotal / area) * 0.72) eyeDarkPx++;
        }
      }
      let cheekL = 0, cheekN = 0;
      for (let py = pyCheek0; py <= pyCheek1; py++) {
        for (let px = px0; px <= px1; px++) {
          cheekL += lumaGrid[py * w + px];
          cheekN++;
        }
      }
      const avgEyeL = eyeBandL / Math.max(1, eyeBandN);
      const avgCheekL = cheekL / Math.max(1, cheekN);
      const eyeDarkFrac = eyeDarkPx / Math.max(1, eyeBandN);
      const hasEyeStructure = (avgCheekL - avgEyeL) > 0.015 || eyeDarkFrac > 0.05;

      const cxNorm = leftX + normW * 0.5;
      const cyNorm = topY + headRatioH * 0.5;
      const rxNorm = clamp(normW * 0.52, 0.05, 0.38);
      const ryNorm = clamp(headRatioH * 0.54, 0.06, 0.42);

      const aspectIdeal = 1 - Math.min(1, Math.abs(realAspect - 0.82) / 0.9);
      const upperBonus = cyNorm < 0.72 ? 1.18 : 0.85;
      const eyeBonus = hasEyeStructure ? 1.35 : 0.72;
      const score = Math.sqrt(areaFrac) * (0.55 + 0.45 * aspectIdeal) * fillRatio * upperBonus * eyeBonus;

      if (score >= 0.085) {
        candidates.push({
          cx: cxNorm, cy: cyNorm, rx: rxNorm, ry: ryNorm,
          eyeLx: clamp(cxNorm - rxNorm * 0.36, 0.02, 0.98),
          eyeLy: clamp(cyNorm - ryNorm * 0.14, 0.02, 0.98),
          eyeRx: clamp(cxNorm + rxNorm * 0.36, 0.02, 0.98),
          eyeRy: clamp(cyNorm - ryNorm * 0.14, 0.02, 0.98),
          luma: lumTotal / Math.max(1, area),
          score
        });
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  const faces = candidates.slice(0, 2);

  let subject;
  if (faces.length === 1) {
    subject = {
      x: faces[0].cx, y: faces[0].cy,
      rx: clamp(faces[0].rx * 2.1, 0.22, 0.55),
      ry: clamp(faces[0].ry * 2.4, 0.25, 0.62),
      confidence: 0.95
    };
  } else if (faces.length >= 2) {
    const mx = (faces[0].cx + faces[1].cx) * 0.5;
    const my = (faces[0].cy + faces[1].cy) * 0.5;
    const spanX = Math.abs(faces[0].cx - faces[1].cx) * 0.65 + Math.max(faces[0].rx, faces[1].rx) * 1.8;
    const spanY = Math.abs(faces[0].cy - faces[1].cy) * 0.65 + Math.max(faces[0].ry, faces[1].ry) * 2.1;
    subject = { x: mx, y: my, rx: clamp(spanX, 0.28, 0.65), ry: clamp(spanY, 0.28, 0.65), confidence: 0.95 };
  } else {
    subject = { x: subX, y: subY, rx: 0.36, ry: 0.36, confidence: subConfidence };
  }

  return { method: 'On-Device Vision', faces, subject };
}

export async function refineVisionWithNativeDetector(img, stats, onRefined) {
  if (typeof window === 'undefined' || !('FaceDetector' in window) || !img || !stats) return false;
  try {
    const detector = new window.FaceDetector({ fastMode: true, maxDetectedFaces: 2 });
    const detected = await detector.detect(img);
    if (!detected || detected.length === 0) return false;

    const iw = img.naturalWidth || 1;
    const ih = img.naturalHeight || 1;
    const faces = detected.slice(0, 2).map((f) => {
      const b = f.boundingBox;
      const cx = clamp((b.x + b.width * 0.5) / iw, 0.05, 0.95);
      const cy = clamp((b.y + b.height * 0.5) / ih, 0.05, 0.95);
      const rx = clamp((b.width * 0.52) / iw, 0.04, 0.42);
      const ry = clamp((b.height * 0.56) / ih, 0.05, 0.46);

      let eyeLx = clamp(cx - rx * 0.36, 0.02, 0.98);
      let eyeLy = clamp(cy - ry * 0.14, 0.02, 0.98);
      let eyeRx = clamp(cx + rx * 0.36, 0.02, 0.98);
      let eyeRy = clamp(cy - ry * 0.14, 0.02, 0.98);

      const eyes = (f.landmarks || [])
        .filter((lm) => lm.type === 'eye' && lm.locations && lm.locations.length > 0)
        .map((lm) => ({
          x: clamp(lm.locations[0].x / iw, 0.02, 0.98),
          y: clamp(lm.locations[0].y / ih, 0.02, 0.98)
        }))
        .sort((a, b2) => a.x - b2.x);

      if (eyes.length >= 2) {
        eyeLx = eyes[0].x; eyeLy = eyes[0].y;
        eyeRx = eyes[1].x; eyeRy = eyes[1].y;
      }
      return { cx, cy, rx, ry, eyeLx, eyeLy, eyeRx, eyeRy, luma: stats.avgCenterL || stats.p50, score: 1.0 };
    });

    const subject = faces.length === 1
      ? { x: faces[0].cx, y: faces[0].cy, rx: clamp(faces[0].rx * 2.1, 0.22, 0.55), ry: clamp(faces[0].ry * 2.4, 0.25, 0.62), confidence: 1.0 }
      : {
          x: (faces[0].cx + faces[1].cx) * 0.5,
          y: (faces[0].cy + faces[1].cy) * 0.5,
          rx: clamp(Math.abs(faces[0].cx - faces[1].cx) * 0.65 + Math.max(faces[0].rx, faces[1].rx) * 1.8, 0.28, 0.65),
          ry: clamp(Math.abs(faces[0].cy - faces[1].cy) * 0.65 + Math.max(faces[0].ry, faces[1].ry) * 2.1, 0.28, 0.65),
          confidence: 1.0
        };

    stats.vision = { method: 'Hardware Face ML', faces, subject };
    if (typeof onRefined === 'function') onRefined(stats);
    return true;
  } catch {
    return false;
  }
}

export function analyzeImage(img) {
  const maxSample = 260;
  const scale = Math.min(1, maxSample / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(24, Math.round(img.naturalWidth * scale));
  const h = Math.max(24, Math.round(img.naturalHeight * scale));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;
  const n = w * h;

  const hist = new Uint32Array(256);
  const lumaGrid = new Float32Array(n);
  const satGrid = new Float32Array(n);
  const skinGrid = new Uint8Array(n);

  let sumR = 0, sumG = 0, sumB = 0;
  let sumL = 0, sumL2 = 0, satSum = 0;
  let shadows = 0, highlights = 0;
  let skinTotal = 0, skinCenter = 0, centerCount = 0;
  let centerL = 0, outerL = 0, outerCount = 0;
  let topSkyPx = 0, topCount = 0;
  let foliagePx = 0, skyBluePx = 0, warmRichPx = 0, sunsetWarmPx = 0, neonPx = 0;

  for (let y = 0; y < h; y++) {
    const ny = y / h;
    const inTop = ny < 0.38;
    const inCy = ny > 0.22 && ny < 0.78;
    for (let x = 0; x < w; x++) {
      const nx = x / w;
      const inCenter = inCy && nx > 0.22 && nx < 0.78;
      const p = y * w + x;
      const i = p * 4;
      const r255 = data[i], g255 = data[i + 1], b255 = data[i + 2];
      const r = r255 / 255, g = g255 / 255, b = b255 / 255;

      const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      lumaGrid[p] = l;
      hist[Math.min(255, (l * 255) | 0)]++;

      sumR += r255; sumG += g255; sumB += b255;
      sumL += l; sumL2 += l * l;
      if (l < 0.16) shadows++;
      if (l > 0.86) highlights++;

      if (inCenter) { centerL += l; centerCount++; }
      else { outerL += l; outerCount++; }
      if (inTop) topCount++;

      const [hue, sat, lit] = rgbToHsl(r, g, b);
      satGrid[p] = sat;
      satSum += sat;

      if (isSkinPixel(r255, g255, b255)) {
        skinGrid[p] = 1;
        skinTotal++;
        if (inCenter) skinCenter++;
      }

      if (sat > 0.22 && lit > 0.12 && lit < 0.85) {
        if (hue >= 72 && hue <= 165) foliagePx++;
        if (hue >= 188 && hue <= 248) {
          skyBluePx++;
          if (inTop && lit > 0.35) topSkyPx++;
        }
        if ((hue <= 48 || hue >= 342) && sat > 0.36 && lit > 0.22) warmRichPx++;
        if ((hue <= 42 || hue >= 325) && sat > 0.32 && lit > 0.28 && lit < 0.82) sunsetWarmPx++;
        if (sat > 0.65 && lit > 0.32 && ((hue >= 175 && hue <= 335) || hue <= 35)) neonPx++;
      } else if (inTop && l > 0.72 && sat < 0.18) {
        topSkyPx += 0.35;
      }
    }
  }

  const pctAt = (frac) => {
    const target = n * frac;
    let acc = 0;
    for (let k = 0; k < 256; k++) {
      acc += hist[k];
      if (acc >= target) return k / 255;
    }
    return 1;
  };
  const p02 = pctAt(0.02);
  const p15 = pctAt(0.15);
  const p50 = pctAt(0.50);
  const p85 = pctAt(0.85);
  const p98 = pctAt(0.98);

  // Measure both edge energy AND shadow chroma noise energy (high-freq Cb/Cr variance in dark flat areas)
  let edgeSum = 0, edgeN = 0;
  let chromaNoiseSum = 0, chromaNoiseN = 0;
  for (let y = 1; y < h - 1; y += 2) {
    for (let x = 1; x < w - 1; x += 2) {
      const idx = y * w + x;
      const lum = lumaGrid[idx];
      const e = Math.abs(lumaGrid[idx + 1] - lumaGrid[idx - 1]) +
                Math.abs(lumaGrid[idx + w] - lumaGrid[idx - w]);
      edgeSum += e;
      edgeN++;

      // In dark smooth patches, chroma jumps between neighboring pixels indicate sensor color noise
      if (lum < 0.38 && e < 0.08) {
        const i0 = idx * 4;
        const i1 = (idx + 1) * 4;
        const rg0 = (data[i0] - data[i0 + 1]) / 255;
        const bg0 = (data[i0 + 2] - data[i0 + 1]) / 255;
        const rg1 = (data[i1] - data[i1 + 1]) / 255;
        const bg1 = (data[i1 + 2] - data[i1 + 1]) / 255;
        chromaNoiseSum += Math.abs(rg0 - rg1) + Math.abs(bg0 - bg1);
        chromaNoiseN++;
      }
    }
  }

  const meanL = sumL / n;
  const stdL = Math.sqrt(Math.max(0, sumL2 / n - meanL * meanL));
  const avgCenterL = centerL / Math.max(1, centerCount);
  const avgOuterL = outerL / Math.max(1, outerCount);
  const vision = detectLocalVision(skinGrid, lumaGrid, satGrid, w, h);

  const faceLuma = vision.faces.length > 0 ? vision.faces[0].luma : avgCenterL;
  const backlitDelta = Math.max(avgOuterL - avgCenterL, avgOuterL - faceLuma);
  const chromaNoiseScore = chromaNoiseN > 20 ? chromaNoiseSum / chromaNoiseN : 0;

  return {
    meanL, stdL, p02, p15, p50, p85, p98,
    dynRange: p98 - p02,
    avgR: sumR / n, avgG: sumG / n, avgB: sumB / n,
    avgCenterL, avgOuterL, faceLuma,
    shadowRatio: shadows / n,
    highlightRatio: highlights / n,
    skinRatio: skinTotal / n,
    centerSkinRatio: skinCenter / Math.max(1, centerCount),
    backlitDelta,
    topSkyRatio: topSkyPx / Math.max(1, topCount),
    foliageRatio: foliagePx / n,
    skyBlueRatio: skyBluePx / n,
    warmRichRatio: warmRichPx / n,
    sunsetRatio: sunsetWarmPx / n,
    neonRatio: neonPx / n,
    avgSat: satSum / n,
    edgeEnergy: edgeSum / Math.max(1, edgeN),
    chromaNoiseScore,
    vision
  };
}

function classifyScene(s) {
  const faceCount = s.vision?.faces?.length || 0;
  const hasPortraitSkin = faceCount > 0 || s.centerSkinRatio > 0.11 || (s.skinRatio > 0.13 && s.centerSkinRatio > 0.07);
  const isNight = (s.p50 < 0.27 && s.shadowRatio > 0.36) || (s.meanL < 0.25 && s.p85 < 0.56);
  const isBacklit = s.backlitDelta > 0.11 && s.p50 < 0.58 && (s.highlightRatio > 0.07 || s.p98 > 0.88);
  const isSunset = s.sunsetRatio > 0.18 && (s.avgR - s.avgB) > 18 && !hasPortraitSkin;
  const isLandscape = (s.topSkyRatio > 0.28 || s.foliageRatio > 0.14 || s.skyBlueRatio > 0.12) && !hasPortraitSkin;
  const isFoodOrProduct = s.warmRichRatio > 0.16 && s.topSkyRatio < 0.15 && !hasPortraitSkin && s.meanL > 0.30;
  const isHazyFlat = s.dynRange < 0.58 || (s.p02 > 0.14 && s.stdL < 0.16);

  if (hasPortraitSkin && isBacklit) {
    return { id: 'backlit_portrait', label: faceCount >= 2 ? 'Backlit Group Portrait' : 'Backlit Portrait', strategy: 'Local HDR Sky Recovery + Face Studio Fill + Eye Clarity' };
  }
  if (hasPortraitSkin) {
    return { id: 'portrait', label: faceCount >= 2 ? 'Couple / Group Portrait' : 'Portrait / Selfie', strategy: 'Face-Locked Skin Silk + Eye Catchlight + Subtle Local HDR' };
  }
  if (isNight) {
    return { id: 'night', label: s.neonRatio > 0.03 ? 'Night & Neon' : 'Low-Light / Night', strategy: 'Smart Chroma Denoise + Clean Blacks + Local Specular HDR' };
  }
  if (isSunset) {
    return { id: 'sunset', label: 'Golden Hour / Sunset', strategy: 'Local HDR Sky Depth + Natural Golden Glow + Filmic Roll-Off' };
  }
  if (isBacklit) {
    return { id: 'backlit_scene', label: 'High-Contrast Backlit', strategy: 'Halo-Free Local HDR Compression + Subject Lift' };
  }
  if (isLandscape) {
    return { id: 'landscape', label: 'Landscape / Outdoor', strategy: 'Local HDR Sky & Ground Balance + Dehaze + Emerald Foliage' };
  }
  if (isFoodOrProduct) {
    return { id: 'food_product', label: 'Food / Product Shot', strategy: 'Local 3D Micro-HDR + Appetite Warmth + Crisp Texture' };
  }
  if (isHazyFlat) {
    return { id: 'hazy_flat', label: 'Hazy / Flat Photo', strategy: 'Full Black/White Dehaze + Local HDR Punch + Color Revival' };
  }
  return { id: 'editorial', label: 'Editorial / Everyday', strategy: 'Halo-Free Local HDR + Subject Balance + Filmic Highlight Glow' };
}

export function generatePsychologyProfile(stats, seed = 0) {
  const scene = classifyScene(stats);
  const vision = stats.vision || { method: 'Default', faces: [], subject: { x: 0.5, y: 0.5, rx: 0.36, ry: 0.36, confidence: 0 } };
  const faceCount = vision.faces.length;

  const isPreset = seed >= 0 && seed < LOOK_PRESETS.length;
  const rnd = mulberry32(seed || 0x9e3779b9);
  const jitter = (amp) => (isPreset ? 0 : (rnd() * 2 - 1) * amp);

  const moodIdx = isPreset ? seed : ((seed >>> 0) % LOOK_PRESETS.length);
  const mood = LOOK_PRESETS[moodIdx];

  let wbStrength = 0.28;
  let blackStretch = clamp(stats.p02 * 0.58, 0, 0.14);
  let whiteStretch = clamp((1 - stats.p98) * 0.55, 0, 0.16);
  let targetL = 0.51;
  let exposure = clamp((targetL - stats.p50) * 0.60, -0.24, 0.32);
  let contrast = clamp(0.15 + (0.23 - stats.stdL) * 0.62, 0.05, 0.32);
  let shadowLift = clamp(0.06 + stats.shadowRatio * 0.22, 0, 0.24);
  let highlightRoll = clamp(0.08 + stats.highlightRatio * 0.30, 0.03, 0.28);
  let localHdr = clamp(0.28 + (stats.shadowRatio + stats.highlightRatio) * 0.55, 0.18, 0.58);
  let chromaDenoise = clamp((stats.chromaNoiseScore - 0.022) * 8.5 + stats.shadowRatio * 0.35, 0.0, 0.65);
  let centerRelight = 0.0;
  let faceRelight = 0.0;
  let skinSmooth = 0.0;
  let eyePop = 0.0;
  let bgDepth = 0.04;
  let bgSoften = 0.0;
  let vibrance = clamp(0.21 + (0.34 - stats.avgSat) * 0.35, 0.05, 0.38);
  let warmHighlights = 0.036;
  let coolShadows = 0.018;
  let clarity = 0.20;
  let skinClarityMask = 0.7;
  let vignette = 0.10;

  const hsl = {
    skinL: 0, skinS: 0,
    warmS: 0, warmL: 0,
    greenH: 0, greenS: 0, greenL: 0,
    blueS: 0, blueL: 0,
    neonS: 0
  };

  switch (scene.id) {
    case 'backlit_portrait':
      wbStrength = 0.24;
      blackStretch = clamp(stats.p02 * 0.36, 0, 0.08);
      whiteStretch = 0.0;
      exposure = clamp((0.51 - stats.p50) * 0.44, -0.10, 0.22);
      localHdr = clamp(0.52 + stats.backlitDelta * 0.55, 0.46, 0.72);
      chromaDenoise = clamp(0.45 + stats.shadowRatio * 0.40, 0.38, 0.80);
      centerRelight = clamp(0.16 + stats.backlitDelta * 0.40, 0.12, 0.32);
      faceRelight = clamp(0.24 + stats.backlitDelta * 0.65, 0.20, 0.46);
      skinSmooth = faceCount > 0 ? 0.30 : 0.12;
      eyePop = faceCount > 0 ? 0.44 : 0.0;
      bgDepth = 0.08;
      bgSoften = faceCount > 0 ? 0.16 : 0.0;
      shadowLift = clamp(0.16 + stats.shadowRatio * 0.20, 0.12, 0.30);
      highlightRoll = clamp(0.18 + stats.highlightRatio * 0.28, 0.14, 0.34);
      contrast = 0.13;
      vibrance = 0.19;
      warmHighlights = 0.045;
      coolShadows = 0.008;
      clarity = 0.14;
      skinClarityMask = 0.16;
      vignette = 0.09;
      hsl.skinL = 0.052;
      hsl.skinS = -0.032;
      hsl.blueL = -0.05;
      hsl.blueS = 0.11;
      break;

    case 'portrait':
      wbStrength = 0.26;
      blackStretch = clamp(stats.p02 * 0.40, 0, 0.08);
      whiteStretch = clamp((1 - stats.p98) * 0.35, 0, 0.10);
      exposure = clamp((0.54 - stats.p50) * 0.52, -0.16, 0.26);
      localHdr = clamp(0.26 + (stats.shadowRatio + stats.highlightRatio) * 0.38, 0.20, 0.44);
      chromaDenoise = clamp(0.24 + stats.shadowRatio * 0.55 + Math.max(0, stats.chromaNoiseScore - 0.02) * 7.0, 0.18, 0.72);
      centerRelight = stats.backlitDelta > 0.05 ? 0.11 : 0.04;
      faceRelight = faceCount > 0 ? clamp(0.13 + Math.max(0, 0.55 - stats.faceLuma) * 0.42, 0.09, 0.30) : 0.0;
      skinSmooth = faceCount > 0 ? 0.34 : 0.14;
      eyePop = faceCount > 0 ? 0.46 : 0.0;
      bgDepth = 0.10;
      bgSoften = faceCount > 0 ? 0.18 : 0.0;
      shadowLift = clamp(0.09 + stats.shadowRatio * 0.18, 0.05, 0.20);
      highlightRoll = clamp(0.12 + stats.highlightRatio * 0.24, 0.07, 0.24);
      contrast = clamp(0.12 + (0.21 - stats.stdL) * 0.45, 0.05, 0.22);
      vibrance = 0.17;
      warmHighlights = 0.042;
      coolShadows = 0.01;
      clarity = 0.16;
      skinClarityMask = 0.14;
      vignette = 0.11;
      hsl.skinL = 0.046;
      hsl.skinS = -0.025;
      hsl.blueS = 0.09;
      break;

    case 'night':
      wbStrength = 0.08;
      blackStretch = clamp(stats.p02 * 0.85, 0, 0.10);
      whiteStretch = clamp((1 - stats.p98) * 0.45, 0, 0.16);
      exposure = clamp((0.28 - stats.p50) * 0.52, -0.05, 0.24);
      localHdr = 0.26;
      chromaDenoise = clamp(0.76 + stats.chromaNoiseScore * 4.5, 0.72, 0.96);
      shadowLift = 0.03;
      highlightRoll = 0.14;
      contrast = 0.22;
      vibrance = 0.30;
      warmHighlights = 0.03;
      coolShadows = 0.055;
      clarity = 0.06;
      skinClarityMask = 0.4;
      vignette = 0.13;
      bgDepth = 0.03;
      hsl.neonS = 0.22;
      hsl.warmS = 0.14;
      hsl.blueS = 0.16;
      break;

    case 'sunset':
      wbStrength = 0.04;
      blackStretch = clamp(stats.p02 * 0.65, 0, 0.12);
      whiteStretch = clamp((1 - stats.p98) * 0.30, 0, 0.08);
      exposure = clamp((0.46 - stats.p50) * 0.45, -0.18, 0.18);
      localHdr = 0.44;
      chromaDenoise = clamp(0.32 + stats.shadowRatio * 0.45, 0.22, 0.70);
      shadowLift = 0.04;
      highlightRoll = 0.18;
      contrast = 0.22;
      vibrance = 0.28;
      warmHighlights = 0.085;
      coolShadows = 0.025;
      clarity = 0.22;
      vignette = 0.14;
      bgDepth = 0.02;
      hsl.warmS = 0.20;
      hsl.warmL = -0.02;
      hsl.blueL = -0.05;
      break;

    case 'backlit_scene':
      wbStrength = 0.25;
      blackStretch = clamp(stats.p02 * 0.4, 0, 0.08);
      whiteStretch = 0.0;
      exposure = clamp((0.48 - stats.p50) * 0.46, -0.12, 0.20);
      localHdr = clamp(0.58 + stats.backlitDelta * 0.55, 0.52, 0.78);
      chromaDenoise = clamp(0.42 + stats.shadowRatio * 0.45, 0.32, 0.78);
      centerRelight = clamp(0.18 + stats.backlitDelta * 0.50, 0.14, 0.34);
      shadowLift = 0.18;
      highlightRoll = 0.22;
      contrast = 0.17;
      vibrance = 0.24;
      warmHighlights = 0.035;
      coolShadows = 0.015;
      clarity = 0.24;
      vignette = 0.06;
      bgDepth = 0.05;
      hsl.blueL = -0.06;
      hsl.blueS = 0.14;
      break;

    case 'landscape':
      wbStrength = 0.22;
      blackStretch = clamp(stats.p02 * 0.78, 0, 0.16);
      whiteStretch = clamp((1 - stats.p98) * 0.65, 0, 0.18);
      exposure = clamp((0.50 - stats.p50) * 0.46, -0.18, 0.20);
      localHdr = clamp(0.44 + (stats.highlightRatio + stats.shadowRatio) * 0.48, 0.36, 0.68);
      chromaDenoise = clamp(0.15 + stats.shadowRatio * 0.35, 0.08, 0.50);
      shadowLift = clamp(0.08 + stats.shadowRatio * 0.16, 0.04, 0.18);
      highlightRoll = clamp(0.14 + stats.highlightRatio * 0.24, 0.08, 0.26);
      contrast = clamp(0.20 + (0.24 - stats.stdL) * 0.55, 0.12, 0.34);
      vibrance = 0.28;
      warmHighlights = 0.04;
      coolShadows = 0.018;
      clarity = 0.30;
      vignette = 0.10;
      bgDepth = 0.0;
      hsl.blueS = 0.20;
      hsl.blueL = -0.075;
      hsl.greenH = 8;
      hsl.greenS = 0.15;
      hsl.greenL = -0.025;
      break;

    case 'food_product':
      wbStrength = 0.34;
      blackStretch = clamp(stats.p02 * 0.55, 0, 0.10);
      whiteStretch = clamp((1 - stats.p98) * 0.65, 0, 0.18);
      exposure = clamp((0.55 - stats.p50) * 0.55, -0.12, 0.24);
      localHdr = 0.34;
      chromaDenoise = clamp(0.18 + stats.shadowRatio * 0.40, 0.10, 0.55);
      shadowLift = 0.11;
      highlightRoll = 0.09;
      contrast = 0.18;
      vibrance = 0.24;
      warmHighlights = 0.05;
      coolShadows = 0.0;
      clarity = 0.32;
      vignette = 0.08;
      bgDepth = 0.11;
      bgSoften = 0.12;
      hsl.warmS = 0.22;
      hsl.warmL = 0.02;
      hsl.greenS = 0.14;
      break;

    case 'hazy_flat':
      wbStrength = 0.42;
      blackStretch = clamp(stats.p02 * 0.90, 0.04, 0.22);
      whiteStretch = clamp((1 - stats.p98) * 0.85, 0.04, 0.22);
      exposure = clamp((0.51 - stats.p50) * 0.52, -0.20, 0.24);
      localHdr = 0.42;
      chromaDenoise = clamp(0.18 + stats.shadowRatio * 0.30, 0.10, 0.48);
      shadowLift = 0.03;
      highlightRoll = 0.09;
      contrast = 0.30;
      vibrance = 0.34;
      warmHighlights = 0.03;
      coolShadows = 0.02;
      clarity = 0.34;
      vignette = 0.10;
      bgDepth = 0.03;
      hsl.blueS = 0.14;
      hsl.greenS = 0.12;
      hsl.warmS = 0.12;
      break;

    default:
      wbStrength = 0.30;
      clarity = stats.edgeEnergy < 0.05 ? 0.28 : 0.20;
      bgDepth = vision.subject.confidence > 0.4 ? 0.07 : 0.03;
      break;
  }

  exposure = clamp(exposure + mood.expD + jitter(0.05), -0.30, 0.38);
  contrast = clamp(contrast + mood.conD + jitter(0.06), 0.04, 0.38);
  shadowLift = clamp(shadowLift + (mood.shD || 0), 0.0, 0.40);
  highlightRoll = clamp(highlightRoll + (mood.hiD || 0), 0.02, 0.42);
  localHdr = clamp(localHdr + (mood.hdrD || 0), 0.10, 0.82);
  skinSmooth = clamp(skinSmooth + (faceCount > 0 ? (mood.smoothD || 0) : 0), 0.0, 0.48);
  vibrance = clamp(vibrance + mood.vibD + jitter(0.07), 0.04, 0.46);
  warmHighlights = clamp(warmHighlights + mood.warmD + jitter(0.025), 0.0, 0.14);
  coolShadows = clamp(coolShadows + mood.coolD + jitter(0.02), 0.0, 0.11);
  clarity = clamp(clarity + mood.clarD + jitter(0.05), 0.03, 0.40);
  vignette = clamp(vignette + mood.vigD + jitter(0.03), 0.03, 0.25);

  const gray = (stats.avgR + stats.avgG + stats.avgB) / 3 || 128;
  let wbR = clamp(1 + ((gray / Math.max(20, stats.avgR)) - 1) * wbStrength + jitter(0.02), 0.88, 1.14);
  let wbG = clamp(1 + ((gray / Math.max(20, stats.avgG)) - 1) * wbStrength * 0.85, 0.92, 1.08);
  let wbB = clamp(1 + ((gray / Math.max(20, stats.avgB)) - 1) * wbStrength + jitter(0.02), 0.88, 1.14);

  const rbAvg = (stats.avgR + stats.avgB) * 0.5;
  const greenExcess = clamp((stats.avgG - rbAvg) / Math.max(40, stats.avgG), 0, 0.14);
  const cleanedGreenCast = scene.id !== 'landscape' && stats.foliageRatio < 0.15 && greenExcess > 0.035;
  if (cleanedGreenCast) {
    wbG = clamp(wbG * (1 - greenExcess * 0.34), 0.90, 1.06);
    wbR = clamp(wbR * (1 + greenExcess * 0.16), 0.90, 1.16);
  }

  const dnaRaw = [
    scene.id.slice(0, 3), moodIdx, faceCount,
    wbR, wbB, blackStretch, exposure, contrast,
    localHdr, chromaDenoise, faceRelight || centerRelight, vibrance, clarity
  ].map((x) => (typeof x === 'string' ? x : Math.round((x + 2) * 10000).toString(36))).join('-');

  const cues = [
    `Scene: ${scene.label}`,
    isPreset ? mood.name : `Custom ${mood.name}`
  ];
  if (localHdr >= 0.28) cues.push('Halo-Free Local HDR');
  if (chromaDenoise >= 0.34) cues.push('Smart Chroma Denoise');
  if (faceCount > 0) {
    cues.push(`${vision.method}: ${faceCount} ${faceCount === 1 ? 'Face' : 'Faces'}`);
    cues.push('Eye Clarity & Skin Silk');
  } else if (vision.subject.confidence > 0.35 && bgDepth >= 0.06) {
    cues.push('Subject Saliency Lock');
  }
  if (cleanedGreenCast) cues.push('Indoor Tint Fixed');
  if (faceRelight > 0.10) cues.push('Face-Locked Studio Fill');
  if (blackStretch > 0.04) cues.push('Auto Dehaze');

  return {
    seed,
    scene,
    vision,
    moodName: isPreset ? mood.name : `Surprise ${mood.name}`,
    dna: dnaRaw.slice(0, 26).toUpperCase(),
    wbR, wbG, wbB,
    blackStretch, whiteStretch,
    exposure, contrast, shadowLift, highlightRoll,
    localHdr, chromaDenoise,
    centerRelight, faceRelight,
    skinSmooth, eyePop, bgDepth, bgSoften,
    vibrance, warmHighlights, coolShadows,
    clarity, skinClarityMask, vignette,
    hsl,
    cues
  };
}

// ==========================================
// WEBGL2 4-PASS GPU PIPELINE
//   Pass 0A + 0B: Separable Edge-Aware Illumination Map (1/6 scale)
//   Pass 1: Smart Chroma Denoise + Halo-Free Local HDR + Face Relight + 6-Band HSL
//   Pass 2: Bilateral Skin Silk + Eye Catchlight + Studio Depth Separation
// ==========================================
const VERT_SRC = `#version 300 es
layout(location = 0) in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

// Pass 0 (0A horizontal, 0B vertical): 9-tap bilateral edge-preserving illumination map
const FRAG_BASE_SRC = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;

uniform sampler2D uTex;
uniform vec2 uStep;

float lumaOf(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

void main() {
  float cL = lumaOf(texture(uTex, vUv).rgb);
  const float invRange2 = 1.0 / (2.0 * 0.16 * 0.16);
  const float spW[5] = float[5](0.227027, 0.1945946, 0.1216216, 0.054054, 0.016216);

  float acc = cL * spW[0];
  float wSum = spW[0];

  for (int k = 1; k <= 4; k++) {
    vec2 off = uStep * float(k);
    float lPos = lumaOf(texture(uTex, vUv + off).rgb);
    float lNeg = lumaOf(texture(uTex, vUv - off).rgb);

    float dPos = lPos - cL;
    float dNeg = lNeg - cL;
    float wPos = spW[k] * exp(-(dPos * dPos) * invRange2);
    float wNeg = spW[k] * exp(-(dNeg * dNeg) * invRange2);

    acc += lPos * wPos + lNeg * wNeg;
    wSum += wPos + wNeg;
  }

  float baseL = clamp(acc / max(0.0001, wSum), 0.0, 1.0);
  outColor = vec4(baseL, baseL, baseL, 1.0);
}`;

const FRAG_PASS1_SRC = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;

uniform sampler2D uTex;
uniform sampler2D uBaseTex;
uniform vec2 uSrcTexel;

uniform vec3 uWb;
uniform float uBlackStretch;
uniform float uInvSpan;
uniform float uExpMult;
uniform float uContrast;
uniform float uShadowLift;
uniform float uHighlightRoll;
uniform float uLocalHdr;
uniform float uChromaDenoise;
uniform float uCenterRelight;
uniform float uFaceRelight;
uniform float uBgDepth;
uniform float uVibrance;
uniform float uWarmHi;
uniform float uCoolSh;
uniform float uVignette;

uniform float uFaceCount;
uniform vec4 uFace0;
uniform vec4 uFace1;
uniform vec4 uSubject;

uniform vec2 uHslSkin;
uniform vec2 uHslWarm;
uniform vec3 uHslGreen;
uniform vec2 uHslBlue;
uniform float uHslNeonS;
uniform float uUseHsl;

float lumaOf(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

vec3 rgbToYcbcr(vec3 c) {
  float y  =  0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
  float cb = -0.168736 * c.r - 0.331264 * c.g + 0.5 * c.b;
  float cr =  0.5 * c.r - 0.418688 * c.g - 0.081312 * c.b;
  return vec3(y, cb, cr);
}

vec3 ycbcrToRgb(vec3 ycc) {
  float r = ycc.x + 1.402 * ycc.z;
  float g = ycc.x - 0.344136 * ycc.y - 0.714136 * ycc.z;
  float b = ycc.x + 1.772 * ycc.y;
  return clamp(vec3(r, g, b), 0.0, 1.0);
}

// Edge-preserving YCbCr Chroma Denoise (keeps luminance Y 100% sharp)
vec3 smartChromaDenoise(vec3 c0) {
  if (uChromaDenoise <= 0.01) return c0;
  vec3 ycc0 = rgbToYcbcr(c0);
  // Stronger denoising in noisy shadows/dark areas, gentle in bright midtones
  float shadowNoiseWeight = mix(0.28, 1.0, smoothstep(0.52, 0.06, ycc0.x));
  float strength = clamp(uChromaDenoise * shadowNoiseWeight, 0.0, 0.92);
  if (strength <= 0.02) return c0;

  const float invY2 = 1.0 / (2.0 * 0.095 * 0.095);
  vec2 accCbCr = ycc0.yz * 2.0;
  float wSum = 2.0;

  vec2 offs[8] = vec2[8](
    vec2(-1.5, -1.5), vec2(0.0, -1.5), vec2(1.5, -1.5),
    vec2(-1.5,  0.0),                  vec2(1.5,  0.0),
    vec2(-1.5,  1.5), vec2(0.0,  1.5), vec2(1.5,  1.5)
  );
  for (int k = 0; k < 8; k++) {
    vec3 nb = rgbToYcbcr(texture(uTex, vUv + offs[k] * uSrcTexel).rgb);
    float dy = nb.x - ycc0.x;
    float w = exp(-(dy * dy) * invY2);
    accCbCr += nb.yz * w;
    wSum += w;
  }

  vec2 cleanCbCr = mix(ycc0.yz, accCbCr / wSum, strength);
  return ycbcrToRgb(vec3(ycc0.x, cleanCbCr));
}

float ellipseMask(vec2 uv, vec4 box, float innerEdge, float outerEdge) {
  vec2 d = (uv - box.xy) / max(box.zw, vec2(0.02));
  return 1.0 - smoothstep(innerEdge, outerEdge, length(d));
}

vec3 filmicSoftKnee(vec3 c) {
  const float k = 0.82;
  const float r = 0.22;
  vec3 hi = max(c - vec3(k), vec3(0.0));
  vec3 rolled = vec3(k) + r * (hi / (vec3(r) + hi));
  return mix(c, rolled, step(vec3(k), c));
}

vec3 rgbToHsl(vec3 c) {
  float mx = max(c.r, max(c.g, c.b));
  float mn = min(c.r, min(c.g, c.b));
  float l = (mx + mn) * 0.5;
  float d = mx - mn;
  if (d < 0.00001) return vec3(0.0, 0.0, l);
  float s = l > 0.5 ? d / max(0.00001, 2.0 - mx - mn) : d / max(0.00001, mx + mn);
  float h = 0.0;
  if (mx == c.r) h = (c.g - c.b) / d + (c.g < c.b ? 6.0 : 0.0);
  else if (mx == c.g) h = (c.b - c.r) / d + 2.0;
  else h = (c.r - c.g) / d + 4.0;
  return vec3(h * 60.0, s, l);
}

vec3 hslToRgb(vec3 hsl) {
  float h = mod(mod(hsl.x, 360.0) + 360.0, 360.0);
  float s = hsl.y;
  float l = hsl.z;
  if (s <= 0.0001) return vec3(l);
  float c = (1.0 - abs(2.0 * l - 1.0)) * s;
  float x = c * (1.0 - abs(mod(h / 60.0, 2.0) - 1.0));
  float m = l - c * 0.5;
  vec3 rgb;
  if (h < 60.0) rgb = vec3(c, x, 0.0);
  else if (h < 120.0) rgb = vec3(x, c, 0.0);
  else if (h < 180.0) rgb = vec3(0.0, c, x);
  else if (h < 240.0) rgb = vec3(0.0, x, c);
  else if (h < 300.0) rgb = vec3(x, 0.0, c);
  else rgb = vec3(c, 0.0, x);
  return rgb + vec3(m);
}

void main() {
  // 0. Smart Night & Shadow Chroma Denoise BEFORE shadow/vibrance amplification
  vec3 cleanSrc = smartChromaDenoise(texture(uTex, vUv).rgb);

  float fMask = 0.0;
  if (uFaceCount >= 0.5) fMask = max(fMask, ellipseMask(vUv, uFace0, 0.55, 1.45));
  if (uFaceCount >= 1.5) fMask = max(fMask, ellipseMask(vUv, uFace1, 0.55, 1.45));
  float subMask = max(fMask, ellipseMask(vUv, uSubject, 0.45, 1.45));
  vec2 subDelta = (vUv - uSubject.xy) * 2.0;
  float subDist2 = dot(subDelta, subDelta);

  // 1. Auto-levels dehaze stretch + White Balance + Exposure
  vec3 rgb = max((cleanSrc - vec3(uBlackStretch)) * uInvSpan, vec3(0.0)) * uWb * uExpMult;

  // 2. Halo-Free True Local HDR Tone Mapping using Edge-Aware Illumination Map
  float lum = lumaOf(rgb);
  if (uLocalHdr > 0.01) {
    float rawBase = texture(uBaseTex, vUv).r;
    float localBase = clamp(max(rawBase - uBlackStretch, 0.0) * uInvSpan * uExpMult, 0.03, 1.15);

    // Smoothly compress regional illumination range: lift dark zones, recover bright sky zones
    float darkZone = pow(clamp(1.0 - localBase, 0.0, 1.0), 2.2) * smoothstep(0.03, 0.14, localBase);
    float brightZone = pow(clamp(localBase - 0.54, 0.0, 1.0) / 0.46, 1.7);
    float hdrGain = clamp(1.0 + uLocalHdr * (0.48 * darkZone - 0.28 * brightZone), 0.72, 1.44);

    // Preserve local 3D detail contrast relative to regional illumination
    float localDetail = clamp((lum + 0.06) / (localBase + 0.06), 0.72, 1.32);
    float detailPop = mix(1.0, pow(localDetail, 0.22), uLocalHdr * 0.65 * (1.0 - 0.55 * fMask));
    rgb *= hdrGain * detailPop;
    lum = lumaOf(rgb);
  }

  // 3. Face-locked studio fill light + subject relight + global tone safety + Filmic Knee
  float shMask = pow(max(0.0001, clamp(1.0 - lum, 0.0, 1.0)), 2.0);
  float hiMask = pow(max(0.0001, clamp(lum, 0.0, 1.0)), 2.3);
  float faceBoost = (uFaceCount >= 0.5 && uFaceRelight > 0.005)
    ? (uFaceRelight * fMask * (0.35 + 0.65 * shMask))
    : 0.0;
  float subBoost = (uCenterRelight > 0.01)
    ? (uCenterRelight * exp(-subDist2 * 1.35) * shMask)
    : 0.0;
  float bgPull = uBgDepth * (1.0 - subMask);
  float toneGain = 1.0 + uShadowLift * shMask + max(faceBoost, subBoost) - uHighlightRoll * hiMask - bgPull;
  rgb = filmicSoftKnee(rgb * max(0.2, toneGain));

  // 4. Filmic S-curve contrast
  vec3 sc = clamp(rgb, 0.0, 1.0);
  vec3 s = sc * sc * (3.0 - 2.0 * sc);
  rgb = sc + (s - sc) * (uContrast * 2.05);

  // 5. Selective 6-Band Scene HSL Sculpting
  if (uUseHsl > 0.5) {
    vec3 hsl = rgbToHsl(rgb);
    if (hsl.y > 0.06) {
      float hue = hsl.x;
      float sat = hsl.y;
      float lit = hsl.z;

      if ((abs(uHslSkin.x) > 0.0001 || abs(uHslSkin.y) > 0.0001) &&
          hue >= 6.0 && hue <= 44.0 && sat > 0.14 && sat < 0.68 && lit > 0.18 && lit < 0.85) {
        float wSkin = clamp(1.0 - abs(hue - 24.0) / 22.0, 0.0, 1.0);
        float faceBoostSkin = (uFaceCount >= 0.5) ? (0.55 + 0.55 * fMask) : 1.0;
        lit = clamp(lit + uHslSkin.x * wSkin * faceBoostSkin, 0.0, 1.0);
        sat = clamp(sat + uHslSkin.y * wSkin * faceBoostSkin, 0.0, 1.0);
      }
      if ((abs(uHslWarm.x) > 0.0001 || abs(uHslWarm.y) > 0.0001) && (hue <= 52.0 || hue >= 338.0)) {
        sat = clamp(sat + uHslWarm.x * (1.0 - sat * 0.45), 0.0, 1.0);
        lit = clamp(lit + uHslWarm.y, 0.0, 1.0);
      }
      if ((abs(uHslGreen.x) > 0.0001 || abs(uHslGreen.y) > 0.0001 || abs(uHslGreen.z) > 0.0001) &&
          hue >= 68.0 && hue <= 165.0) {
        float wGreen = clamp(1.0 - abs(hue - 115.0) / 55.0, 0.0, 1.0);
        hue += uHslGreen.x * wGreen;
        sat = clamp(sat + uHslGreen.y * wGreen * (1.0 - sat * 0.4), 0.0, 1.0);
        lit = clamp(lit + uHslGreen.z * wGreen, 0.0, 1.0);
      }
      if ((abs(uHslBlue.x) > 0.0001 || abs(uHslBlue.y) > 0.0001) && hue >= 185.0 && hue <= 252.0) {
        float wBlue = clamp(1.0 - abs(hue - 216.0) / 40.0, 0.0, 1.0);
        sat = clamp(sat + uHslBlue.x * wBlue * (1.0 - sat * 0.4), 0.0, 1.0);
        lit = clamp(lit + uHslBlue.y * wBlue, 0.0, 1.0);
      }
      if (abs(uHslNeonS) > 0.0001 && sat > 0.42 && lit > 0.25) {
        sat = clamp(sat + uHslNeonS * (1.0 - sat * 0.3), 0.0, 1.0);
      }
      rgb = hslToRgb(vec3(hue, sat, lit));
    }
  }

  // 6. Skin-protected vibrance
  float mxC = max(rgb.r, max(rgb.g, rgb.b));
  float mnC = min(rgb.r, min(rgb.g, rgb.b));
  float satNow = mxC - mnC;
  float skinGuard = (rgb.r > rgb.g && rgb.g > rgb.b && (rgb.r - rgb.g) > 0.04) ? 0.35 : 1.0;
  float vibFactor = uVibrance * (1.0 - satNow) * skinGuard * (0.88 + 0.16 * subMask);
  float avg = (rgb.r + rgb.g + rgb.b) / 3.0;
  rgb += (rgb - vec3(avg)) * vibFactor;

  // 7. Scene-tailored split toning
  lum = lumaOf(rgb);
  float hiT = clamp((lum - 0.45) / 0.55, 0.0, 1.0);
  float shT = clamp((0.45 - lum) / 0.45, 0.0, 1.0);
  rgb.r += uWarmHi * hiT * 0.45 - uCoolSh * shT * 0.22;
  rgb.g += uWarmHi * hiT * 0.16;
  rgb.b += uCoolSh * shT * 0.48 - uWarmHi * hiT * 0.24;

  // 8. Subject-centered eye-guide vignette
  float vig = 1.0 - uVignette * clamp((subDist2 - 0.36) * 0.60, 0.0, 1.0);
  outColor = vec4(clamp(rgb * vig, 0.0, 1.0), 1.0);
}`;

const FRAG_PASS2_SRC = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;

uniform sampler2D uTex;
uniform vec2 uTexel;
uniform float uClarity;
uniform float uSkinMask;
uniform float uSkinSmooth;
uniform float uEyePop;
uniform float uBgSoften;

uniform float uFaceCount;
uniform vec4 uFace0;
uniform vec4 uFace1;
uniform vec4 uEye0;
uniform vec4 uEye1;
uniform vec4 uSubject;

float lumaOf(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

bool isSkin(vec3 rgb) {
  vec3 c = clamp(rgb, 0.0, 1.0) * 255.0;
  if (c.r <= 55.0 || c.r <= c.g || c.g <= c.b) return false;
  float cb = 128.0 - 0.168736 * c.r - 0.331264 * c.g + 0.5 * c.b;
  float cr = 128.0 + 0.5 * c.r - 0.418688 * c.g - 0.081312 * c.b;
  return cb >= 77.0 && cb <= 127.0 && cr >= 133.0 && cr <= 173.0;
}

float ellipseMask(vec2 uv, vec4 box, float innerEdge, float outerEdge) {
  vec2 d = (uv - box.xy) / max(box.zw, vec2(0.02));
  return 1.0 - smoothstep(innerEdge, outerEdge, length(d));
}

float eyeBandMask(vec2 uv, vec4 eyes) {
  float sep = clamp(distance(eyes.xy, eyes.zw), 0.03, 0.35);
  float rad = sep * 0.36;
  float dL = distance(uv, eyes.xy) / rad;
  float dR = distance(uv, eyes.zw) / rad;
  return max(exp(-dL * dL * 1.9), exp(-dR * dR * 1.9));
}

void main() {
  vec3 c0 = texture(uTex, vUv).rgb;
  float cL = lumaOf(c0);

  vec3 sTL = texture(uTex, vUv + vec2(-uTexel.x,  uTexel.y)).rgb;
  vec3 sTC = texture(uTex, vUv + vec2(      0.0,  uTexel.y)).rgb;
  vec3 sTR = texture(uTex, vUv + vec2( uTexel.x,  uTexel.y)).rgb;
  vec3 sML = texture(uTex, vUv + vec2(-uTexel.x,       0.0)).rgb;
  vec3 sMR = texture(uTex, vUv + vec2( uTexel.x,       0.0)).rgb;
  vec3 sBL = texture(uTex, vUv + vec2(-uTexel.x, -uTexel.y)).rgb;
  vec3 sBC = texture(uTex, vUv + vec2(      0.0, -uTexel.y)).rgb;
  vec3 sBR = texture(uTex, vUv + vec2( uTexel.x, -uTexel.y)).rgb;

  float fMask = 0.0;
  float eMask = 0.0;
  if (uFaceCount >= 0.5) {
    fMask = max(fMask, ellipseMask(vUv, uFace0, 0.45, 1.08));
    eMask = max(eMask, eyeBandMask(vUv, uEye0));
  }
  if (uFaceCount >= 1.5) {
    fMask = max(fMask, ellipseMask(vUv, uFace1, 0.45, 1.08));
    eMask = max(eMask, eyeBandMask(vUv, uEye1));
  }
  float subMask = max(fMask, ellipseMask(vUv, uSubject, 0.50, 1.40));

  vec3 outRgb = c0;
  bool skinPx = isSkin(c0);

  if (uSkinSmooth > 0.01 && fMask > 0.02 && skinPx && eMask < 0.35) {
    float invSigma2 = 1.0 / (2.0 * 0.068 * 0.068);
    vec3 acc = c0 * 2.0;
    float wSum = 2.0;
    vec3 nbs[8] = vec3[8](sTL, sTC, sTR, sML, sMR, sBL, sBC, sBR);
    for (int k = 0; k < 8; k++) {
      float dl = lumaOf(nbs[k]) - cL;
      float w = exp(-(dl * dl) * invSigma2);
      acc += nbs[k] * w;
      wSum += w;
    }
    vec3 smoothRgb = acc / wSum;
    float blendAmt = uSkinSmooth * fMask * (1.0 - eMask);
    outRgb = mix(outRgb, smoothRgb, clamp(blendAmt, 0.0, 0.55));
  }

  vec3 blurRgb = (sTL + 2.0 * sTC + sTR + 2.0 * sML + 4.0 * c0 + 2.0 * sMR + sBL + 2.0 * sBC + sBR) / 16.0;
  float blurL = lumaOf(blurRgb);

  if (uBgSoften > 0.01 && subMask < 0.95) {
    outRgb = mix(outRgb, blurRgb, uBgSoften * (1.0 - subMask));
  }

  float mask = (uSkinMask < 0.95 && skinPx) ? uSkinMask : 1.0;
  float localClarity = uClarity * mask * (0.72 + 0.28 * subMask) + uEyePop * eMask;
  float diff = (cL - blurL) * (localClarity * 0.92);
  outRgb += vec3(diff);

  if (uEyePop > 0.02 && eMask > 0.05) {
    float catchlight = smoothstep(0.36, 0.86, cL) * eMask * uEyePop * 0.09;
    outRgb += vec3(catchlight);
  }

  outColor = vec4(clamp(outRgb, 0.0, 1.0), 1.0);
}`;

let gpu = null;
let gpuFailed = false;
export let lastRenderStats = { backend: 'Init', ms: 0 };

function compileShader(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error(`Shader compile failed: ${log}`);
  }
  return sh;
}

function linkProgram(gl, vsSrc, fsSrc) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(prog);
    gl.deleteProgram(prog);
    throw new Error(`Program link failed: ${log}`);
  }
  return prog;
}

function getGpu() {
  if (gpuFailed) return null;
  if (gpu && !gpu.gl.isContextLost()) return gpu;

  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2', {
      alpha: false, antialias: false, depth: false, stencil: false,
      preserveDrawingBuffer: true, powerPreference: 'high-performance'
    });
    if (!gl) { gpuFailed = true; return null; }

    const p0 = linkProgram(gl, VERT_SRC, FRAG_BASE_SRC);
    const p1 = linkProgram(gl, VERT_SRC, FRAG_PASS1_SRC);
    const p2 = linkProgram(gl, VERT_SRC, FRAG_PASS2_SRC);

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    const makeTex = () => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      return t;
    };

    const makeFbo = (tex) => {
      const f = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return f;
    };

    const texInput = makeTex();
    const texBaseA = makeTex();
    const texBaseB = makeTex();
    const texFbo = makeTex();

    const fboBaseA = makeFbo(texBaseA);
    const fboBaseB = makeFbo(texBaseB);
    const fbo = makeFbo(texFbo);

    const u0 = {
      uTex: gl.getUniformLocation(p0, 'uTex'),
      uStep: gl.getUniformLocation(p0, 'uStep')
    };

    const u1 = {};
    [
      'uTex', 'uBaseTex', 'uSrcTexel',
      'uWb', 'uBlackStretch', 'uInvSpan', 'uExpMult', 'uContrast',
      'uShadowLift', 'uHighlightRoll', 'uLocalHdr', 'uChromaDenoise',
      'uCenterRelight', 'uFaceRelight', 'uBgDepth',
      'uVibrance', 'uWarmHi', 'uCoolSh', 'uVignette',
      'uFaceCount', 'uFace0', 'uFace1', 'uSubject',
      'uHslSkin', 'uHslWarm', 'uHslGreen', 'uHslBlue', 'uHslNeonS', 'uUseHsl'
    ].forEach((n) => { u1[n] = gl.getUniformLocation(p1, n); });

    const u2 = {};
    [
      'uTex', 'uTexel', 'uClarity', 'uSkinMask', 'uSkinSmooth', 'uEyePop', 'uBgSoften',
      'uFaceCount', 'uFace0', 'uFace1', 'uEye0', 'uEye1', 'uSubject'
    ].forEach((n) => { u2[n] = gl.getUniformLocation(p2, n); });

    gpu = {
      canvas, gl, p0, p1, p2, vao,
      texInput, texBaseA, texBaseB, texFbo,
      fboBaseA, fboBaseB, fbo,
      u0, u1, u2,
      maxTex: gl.getParameter(gl.MAX_TEXTURE_SIZE) || 4096,
      lastImg: null,
      baseDirty: true,
      fboW: 0, fboH: 0,
      baseW: 0, baseH: 0,
      srcW: 1, srcH: 1
    };
    return gpu;
  } catch (err) {
    console.warn('WebGL2 unavailable, falling back to CPU:', err);
    gpuFailed = true;
    return null;
  }
}

function packVisionForGl(vision) {
  const faces = vision?.faces || [];
  const sub = vision?.subject || { x: 0.5, y: 0.5, rx: 0.36, ry: 0.36 };
  const f0 = faces[0] || { cx: 0.5, cy: 0.5, rx: 0.15, ry: 0.2, eyeLx: 0.45, eyeLy: 0.45, eyeRx: 0.55, eyeRy: 0.45 };
  const f1 = faces[1] || f0;
  return {
    faceCount: Math.min(2, faces.length),
    face0: [f0.cx, 1 - f0.cy, f0.rx, f0.ry],
    face1: [f1.cx, 1 - f1.cy, f1.rx, f1.ry],
    eye0: [f0.eyeLx, 1 - f0.eyeLy, f0.eyeRx, 1 - f0.eyeRy],
    eye1: [f1.eyeLx, 1 - f1.eyeLy, f1.eyeRx, 1 - f1.eyeRy],
    subject: [sub.x, 1 - sub.y, sub.rx, sub.ry]
  };
}

function renderViaWebGL2(img, profile, w, h) {
  const g = getGpu();
  if (!g) return null;
  if (w > g.maxTex || h > g.maxTex) return null;

  const {
    gl, canvas, p0, p1, p2, vao,
    texInput, texBaseA, texBaseB, texFbo,
    fboBaseA, fboBaseB, fbo,
    u0, u1, u2
  } = g;

  if (g.lastImg !== img || img.naturalWidth > g.maxTex || img.naturalHeight > g.maxTex) {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texInput);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    if (img.naturalWidth <= g.maxTex && img.naturalHeight <= g.maxTex) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      g.lastImg = img;
      g.srcW = img.naturalWidth;
      g.srcH = img.naturalHeight;
    } else {
      const tmp = document.createElement('canvas');
      tmp.width = w; tmp.height = h;
      tmp.getContext('2d').drawImage(img, 0, 0, w, h);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, tmp);
      g.lastImg = null;
      g.srcW = w;
      g.srcH = h;
    }
    g.baseDirty = true;
  }

  // Allocate/resize illumination pyramid FBOs when photo aspect changes
  const bw = clamp(Math.round(g.srcW / 8), 36, 144);
  const bh = clamp(Math.round(g.srcH / 8), 36, 144);
  if (g.baseW !== bw || g.baseH !== bh) {
    gl.bindTexture(gl.TEXTURE_2D, texBaseA);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, bw, bh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindTexture(gl.TEXTURE_2D, texBaseB);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, bw, bh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    g.baseW = bw;
    g.baseH = bh;
    g.baseDirty = true;
  }

  if (g.fboW !== w || g.fboH !== h) {
    canvas.width = w;
    canvas.height = h;
    gl.bindTexture(gl.TEXTURE_2D, texFbo);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    g.fboW = w;
    g.fboH = h;
  }

  gl.bindVertexArray(vao);

  // PASS 0A & 0B: Build edge-aware local illumination map ONCE per uploaded photo
  if (g.baseDirty) {
    gl.viewport(0, 0, bw, bh);
    gl.useProgram(p0);
    gl.uniform1i(u0.uTex, 0);

    // 0A: Horizontal edge-preserving blur
    gl.bindFramebuffer(gl.FRAMEBUFFER, fboBaseA);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texInput);
    gl.uniform2f(u0.uStep, 2.2 / bw, 0.0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // 0B: Vertical edge-preserving blur -> texBaseB
    gl.bindFramebuffer(gl.FRAMEBUFFER, fboBaseB);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texBaseA);
    gl.uniform2f(u0.uStep, 0.0, 2.2 / bh);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    g.baseDirty = false;
  }

  const {
    wbR, wbG, wbB, blackStretch, whiteStretch,
    exposure, contrast, shadowLift, highlightRoll,
    localHdr, chromaDenoise,
    centerRelight, faceRelight, skinSmooth, eyePop, bgDepth, bgSoften,
    vibrance, warmHighlights, coolShadows,
    clarity, skinClarityMask, vignette, hsl, vision
  } = profile;

  const vGl = packVisionForGl(vision);
  const expMult = Math.pow(2, exposure);
  const invSpan = 1 / Math.max(0.35, 1 - blackStretch - whiteStretch);
  const useHsl = (
    hsl.skinL || hsl.skinS || hsl.warmS || hsl.warmL ||
    hsl.greenH || hsl.greenS || hsl.greenL ||
    hsl.blueS || hsl.blueL || hsl.neonS
  ) ? 1.0 : 0.0;

  gl.viewport(0, 0, w, h);

  // PASS 1: Chroma Denoise + Halo-Free Local HDR + Face Relight + 6-Band HSL -> FBO
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.useProgram(p1);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, texInput);
  gl.uniform1i(u1.uTex, 0);
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, texBaseB);
  gl.uniform1i(u1.uBaseTex, 1);
  gl.uniform2f(u1.uSrcTexel, 1 / Math.max(1, w), 1 / Math.max(1, h));

  gl.uniform3f(u1.uWb, wbR, wbG, wbB);
  gl.uniform1f(u1.uBlackStretch, blackStretch);
  gl.uniform1f(u1.uInvSpan, invSpan);
  gl.uniform1f(u1.uExpMult, expMult);
  gl.uniform1f(u1.uContrast, contrast);
  gl.uniform1f(u1.uShadowLift, shadowLift);
  gl.uniform1f(u1.uHighlightRoll, highlightRoll);
  gl.uniform1f(u1.uLocalHdr, localHdr);
  gl.uniform1f(u1.uChromaDenoise, chromaDenoise);
  gl.uniform1f(u1.uCenterRelight, centerRelight);
  gl.uniform1f(u1.uFaceRelight, faceRelight);
  gl.uniform1f(u1.uBgDepth, bgDepth);
  gl.uniform1f(u1.uVibrance, vibrance);
  gl.uniform1f(u1.uWarmHi, warmHighlights);
  gl.uniform1f(u1.uCoolSh, coolShadows);
  gl.uniform1f(u1.uVignette, vignette);
  gl.uniform1f(u1.uFaceCount, vGl.faceCount);
  gl.uniform4fv(u1.uFace0, vGl.face0);
  gl.uniform4fv(u1.uFace1, vGl.face1);
  gl.uniform4fv(u1.uSubject, vGl.subject);
  gl.uniform2f(u1.uHslSkin, hsl.skinL, hsl.skinS);
  gl.uniform2f(u1.uHslWarm, hsl.warmS, hsl.warmL);
  gl.uniform3f(u1.uHslGreen, hsl.greenH, hsl.greenS, hsl.greenL);
  gl.uniform2f(u1.uHslBlue, hsl.blueS, hsl.blueL);
  gl.uniform1f(u1.uHslNeonS, hsl.neonS);
  gl.uniform1f(u1.uUseHsl, useHsl);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

  // PASS 2: Bilateral Skin Silk + Eye Clarity Pop + Studio Depth -> Output
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.useProgram(p2);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, texFbo);
  gl.uniform1i(u2.uTex, 0);
  gl.uniform2f(u2.uTexel, 1 / w, 1 / h);
  gl.uniform1f(u2.uClarity, clarity);
  gl.uniform1f(u2.uSkinMask, skinClarityMask);
  gl.uniform1f(u2.uSkinSmooth, skinSmooth);
  gl.uniform1f(u2.uEyePop, eyePop);
  gl.uniform1f(u2.uBgSoften, bgSoften);
  gl.uniform1f(u2.uFaceCount, vGl.faceCount);
  gl.uniform4fv(u2.uFace0, vGl.face0);
  gl.uniform4fv(u2.uFace1, vGl.face1);
  gl.uniform4fv(u2.uEye0, vGl.eye0);
  gl.uniform4fv(u2.uEye1, vGl.eye1);
  gl.uniform4fv(u2.uSubject, vGl.subject);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

  gl.bindVertexArray(null);
  return canvas;
}

// ==========================================
// CPU FALLBACK RENDERER (INCLUDES SHADOW CHROMA PROTECTION & HDR ROLL)
// ==========================================
function smoothstep(e0, e1, x) {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

function filmicSoftKneeVal(x) {
  if (x <= 0.82) return x;
  const hi = x - 0.82;
  return 0.82 + 0.22 * (hi / (0.22 + hi));
}

function applySmartClarityCpu(data, w, h, amount, skinMaskWeight) {
  if (amount <= 0.01) return;
  const n = w * h;
  const luma = new Float32Array(n);
  for (let i = 0, p = 0; p < n; i += 4, p++) {
    luma[p] = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
  }
  const baseStrength = amount * 0.90;
  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    for (let x = 1; x < w - 1; x++) {
      const idx = row + x;
      const o = idx * 4;
      const blur =
        (luma[idx - w - 1] + 2 * luma[idx - w] + luma[idx - w + 1] +
         2 * luma[idx - 1] + 4 * luma[idx] + 2 * luma[idx + 1] +
         luma[idx + w - 1] + 2 * luma[idx + w] + luma[idx + w + 1]) / 16;
      const localMask = skinMaskWeight < 0.95 && isSkinPixel(data[o], data[o + 1], data[o + 2])
        ? skinMaskWeight
        : 1.0;
      const diff = (luma[idx] - blur) * baseStrength * localMask;
      data[o] = clamp(data[o] + diff, 0, 255);
      data[o + 1] = clamp(data[o + 1] + diff, 0, 255);
      data[o + 2] = clamp(data[o + 2] + diff, 0, 255);
    }
  }
}

function renderViaCpu(img, profile, canvas, ctx, w, h) {
  ctx.drawImage(img, 0, 0, w, h);
  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;

  const {
    wbR, wbG, wbB, blackStretch, whiteStretch,
    exposure, contrast, shadowLift, highlightRoll, localHdr,
    centerRelight, faceRelight, bgDepth,
    vibrance, warmHighlights, coolShadows,
    clarity, skinClarityMask, vignette, hsl, vision
  } = profile;

  const faces = vision?.faces || [];
  const sub = vision?.subject || { x: 0.5, y: 0.5, rx: 0.36, ry: 0.36 };
  const expMult = Math.pow(2, exposure);
  const invSpan = 1 / Math.max(0.35, 1 - blackStretch - whiteStretch);
  const invW = 1 / w;
  const invH = 1 / h;
  const useHsl =
    hsl.skinL || hsl.skinS || hsl.warmS || hsl.warmL ||
    hsl.greenH || hsl.greenS || hsl.greenL ||
    hsl.blueS || hsl.blueL || hsl.neonS;

  for (let y = 0; y < h; y++) {
    const ny = y * invH;
    const dy = (ny - sub.y) * 2;
    const dy2 = dy * dy;
    for (let x = 0; x < w; x++) {
      const nx = x * invW;
      const i = (y * w + x) * 4;
      const dx = (nx - sub.x) * 2;
      const dist2 = dx * dx + dy2;

      let fMask = 0;
      for (let k = 0; k < faces.length; k++) {
        const f = faces[k];
        const fd = Math.hypot((nx - f.cx) / Math.max(0.02, f.rx), (ny - f.cy) / Math.max(0.02, f.ry));
        fMask = Math.max(fMask, 1 - smoothstep(0.55, 1.45, fd));
      }
      const sd = Math.hypot((nx - sub.x) / Math.max(0.02, sub.rx), (ny - sub.y) / Math.max(0.02, sub.ry));
      const subMask = Math.max(fMask, 1 - smoothstep(0.45, 1.45, sd));

      let r = Math.max(0, (d[i] / 255 - blackStretch) * invSpan) * wbR * expMult;
      let g = Math.max(0, (d[i + 1] / 255 - blackStretch) * invSpan) * wbG * expMult;
      let b = Math.max(0, (d[i + 2] / 255 - blackStretch) * invSpan) * wbB * expMult;

      let lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const shMask = Math.pow(clamp(1 - lum, 0, 1), 2.0);
      const hiMask = Math.pow(clamp(lum, 0, 1), 2.3);
      const hdrLift = localHdr * (0.28 * shMask * smoothstep(0.03, 0.14, lum) - 0.18 * hiMask);
      const faceBoost = faceRelight > 0.005 ? faceRelight * fMask * (0.35 + 0.65 * shMask) : 0;
      const subBoost = centerRelight > 0.01 ? centerRelight * Math.exp(-dist2 * 1.35) * shMask : 0;
      const toneGain = Math.max(0.2, 1 + hdrLift + shadowLift * shMask + Math.max(faceBoost, subBoost) - highlightRoll * hiMask - bgDepth * (1 - subMask));
      r = filmicSoftKneeVal(r * toneGain);
      g = filmicSoftKneeVal(g * toneGain);
      b = filmicSoftKneeVal(b * toneGain);

      const sCurve = (v) => {
        const c = clamp(v, 0, 1);
        const s = c * c * (3 - 2 * c);
        return c + (s - c) * contrast * 2.05;
      };
      r = sCurve(r); g = sCurve(g); b = sCurve(b);

      if (useHsl) {
        let [hue, sat, lit] = rgbToHsl(r, g, b);
        if (sat > 0.06) {
          if ((hsl.skinL || hsl.skinS) && hue >= 6 && hue <= 44 && sat > 0.14 && sat < 0.68 && lit > 0.18 && lit < 0.85) {
            const wSkin = clamp(1 - Math.abs(hue - 24) / 22, 0, 1);
            lit = clamp(lit + hsl.skinL * wSkin, 0, 1);
            sat = clamp(sat + hsl.skinS * wSkin, 0, 1);
          }
          if ((hsl.warmS || hsl.warmL) && (hue <= 52 || hue >= 338)) {
            sat = clamp(sat + hsl.warmS * (1 - sat * 0.45), 0, 1);
            lit = clamp(lit + hsl.warmL, 0, 1);
          }
          if ((hsl.greenH || hsl.greenS || hsl.greenL) && hue >= 68 && hue <= 165) {
            const wGreen = clamp(1 - Math.abs(hue - 115) / 55, 0, 1);
            hue += hsl.greenH * wGreen;
            sat = clamp(sat + hsl.greenS * wGreen * (1 - sat * 0.4), 0, 1);
            lit = clamp(lit + hsl.greenL * wGreen, 0, 1);
          }
          if ((hsl.blueS || hsl.blueL) && hue >= 185 && hue <= 252) {
            const wBlue = clamp(1 - Math.abs(hue - 216) / 40, 0, 1);
            sat = clamp(sat + hsl.blueS * wBlue * (1 - sat * 0.4), 0, 1);
            lit = clamp(lit + hsl.blueL * wBlue, 0, 1);
          }
          if (hsl.neonS && sat > 0.42 && lit > 0.25) {
            sat = clamp(sat + hsl.neonS * (1 - sat * 0.3), 0, 1);
          }
          [r, g, b] = hslToRgb(hue, sat, lit);
        }
      }

      const maxC = r > g ? (r > b ? r : b) : (g > b ? g : b);
      const minC = r < g ? (r < b ? r : b) : (g < b ? g : b);
      const satNow = maxC - minC;
      const skinGuard = r > g && g > b && (r - g) > 0.04 ? 0.35 : 1.0;
      const vibFactor = vibrance * (1 - satNow) * skinGuard;
      const avg = (r + g + b) / 3;
      r += (r - avg) * vibFactor;
      g += (g - avg) * vibFactor;
      b += (b - avg) * vibFactor;

      lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const hiT = clamp((lum - 0.45) / 0.55, 0, 1);
      const shT = clamp((0.45 - lum) / 0.45, 0, 1);
      r += warmHighlights * hiT * 0.45 - coolShadows * shT * 0.22;
      g += warmHighlights * hiT * 0.16;
      b += coolShadows * shT * 0.48 - warmHighlights * hiT * 0.24;

      const vig = 1 - vignette * clamp((dist2 - 0.36) * 0.60, 0, 1);

      d[i] = clamp(r * vig * 255, 0, 255);
      d[i + 1] = clamp(g * vig * 255, 0, 255);
      d[i + 2] = clamp(b * vig * 255, 0, 255);
    }
  }

  applySmartClarityCpu(d, w, h, clarity, skinClarityMask);
  ctx.putImageData(imgData, 0, 0);
}

function bakeWatermark(ctx, w, h) {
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

export function renderProcessedCanvas(img, profile, options = {}) {
  const t0 = performance.now();
  const { maxEdge = 760, watermark = true } = options;
  const origW = img.naturalWidth;
  const origH = img.naturalHeight;
  const scale = maxEdge ? Math.min(1, maxEdge / Math.max(origW, origH)) : 1;
  const w = Math.max(1, Math.round(origW * scale));
  const h = Math.max(1, Math.round(origH * scale));

  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const ctx = outCanvas.getContext('2d', { willReadFrequently: false });

  const glCanvas = renderViaWebGL2(img, profile, w, h);
  if (glCanvas) {
    ctx.drawImage(glCanvas, 0, 0, w, h);
    lastRenderStats = { backend: 'WebGL2 4-Pass HDR', ms: Math.max(1, Math.round(performance.now() - t0)) };
  } else {
    renderViaCpu(img, profile, outCanvas, ctx, w, h);
    lastRenderStats = { backend: 'CPU Fallback', ms: Math.max(1, Math.round(performance.now() - t0)) };
  }

  if (watermark) bakeWatermark(ctx, w, h);
  return outCanvas;
}

// ==========================================
// INSTANT 4-LOOK AUTOMATIC TAP STRIP (ZERO SLIDERS)
// ==========================================
export function highlightActiveLook(activeSeed) {
  const wrap = document.getElementById('instantLookStrip');
  if (!wrap) return;
  wrap.querySelectorAll('.look-card').forEach((btn) => {
    const s = Number(btn.dataset.seed);
    btn.classList.toggle('active', s === activeSeed);
  });
}

export function mountInstantLookStrip(img, stats, activeSeed, onPickLook) {
  if (typeof document === 'undefined' || !img || !stats) return;

  let wrap = document.getElementById('instantLookStrip');
  if (!wrap) {
    wrap = document.createElement('div');
    wrap.id = 'instantLookStrip';
    wrap.className = 'look-strip-wrap';
    const anchor =
      document.querySelector('#cues, .cues, .chips, #dnaInfo, .controls, .actions') ||
      document.querySelector('#stageWrap, #studioSection, main section.card');
    if (anchor && anchor.parentNode) {
      if (anchor.matches('#stageWrap, #studioSection, main section.card')) anchor.appendChild(wrap);
      else anchor.parentNode.insertBefore(wrap, anchor);
    } else {
      return;
    }
  }

  wrap.innerHTML = `
    <div class="look-strip-head">
      <span class="look-strip-title">Instant Auto Looks</span>
      <span class="look-strip-sub">1-tap automatic • zero manual tweaks</span>
    </div>
    <div class="look-strip-grid"></div>
  `;
  const grid = wrap.querySelector('.look-strip-grid');

  LOOK_PRESETS.forEach((preset) => {
    const prof = generatePsychologyProfile(stats, preset.seed);
    const thumbCanvas = renderProcessedCanvas(img, prof, { maxEdge: 170, watermark: false });

    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'look-card' + (preset.seed === activeSeed ? ' active' : '');
    card.dataset.seed = String(preset.seed);

    const imgWrap = document.createElement('div');
    imgWrap.className = 'look-thumb';
    thumbCanvas.className = 'look-canvas';
    imgWrap.appendChild(thumbCanvas);

    const meta = document.createElement('div');
    meta.className = 'look-meta';
    meta.innerHTML = `<div class="look-name">${preset.name}</div><div class="look-tag">${preset.tag}</div>`;

    card.appendChild(imgWrap);
    card.appendChild(meta);
    card.addEventListener('click', () => {
      highlightActiveLook(preset.seed);
      if (typeof onPickLook === 'function') onPickLook(preset.seed);
    });
    grid.appendChild(card);
  });
}
