// AuraFrame Pro v2 — 100% Client-Side Scene-Aware Human Psychology Engine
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
  if (r255 <= 60 || r255 <= g255 || g255 <= b255) return false;
  const cb = 128 - 0.168736 * r255 - 0.331264 * g255 + 0.5 * b255;
  const cr = 128 + 0.5 * r255 - 0.418688 * g255 - 0.081312 * b255;
  return cb >= 77 && cb <= 127 && cr >= 133 && cr <= 173;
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
      satSum += sat;

      if (isSkinPixel(r255, g255, b255)) {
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
        if (sat > 0.65 && lit > 0.32 && (hue >= 175 && hue <= 335 || hue <= 35)) neonPx++;
      } else if (inTop && l > 0.72 && sat < 0.18) {
        // Bright overcast sky
        topSkyPx += 0.35;
      }
    }
  }

  // Histogram percentiles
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

  // Edge detail / sharpness metric
  let edgeSum = 0;
  let edgeN = 0;
  for (let y = 1; y < h - 1; y += 2) {
    for (let x = 1; x < w - 1; x += 2) {
      const idx = y * w + x;
      const gx = Math.abs(lumaGrid[idx + 1] - lumaGrid[idx - 1]);
      const gy = Math.abs(lumaGrid[idx + w] - lumaGrid[idx - w]);
      edgeSum += gx + gy;
      edgeN++;
    }
  }

  const meanL = sumL / n;
  const stdL = Math.sqrt(Math.max(0, sumL2 / n - meanL * meanL));
  const avgCenterL = centerL / Math.max(1, centerCount);
  const avgOuterL = outerL / Math.max(1, outerCount);

  return {
    meanL, stdL, p02, p15, p50, p85, p98,
    dynRange: p98 - p02,
    avgR: sumR / n, avgG: sumG / n, avgB: sumB / n,
    shadowRatio: shadows / n,
    highlightRatio: highlights / n,
    skinRatio: skinTotal / n,
    centerSkinRatio: skinCenter / Math.max(1, centerCount),
    backlitDelta: avgOuterL - avgCenterL,
    topSkyRatio: topSkyPx / Math.max(1, topCount),
    foliageRatio: foliagePx / n,
    skyBlueRatio: skyBluePx / n,
    warmRichRatio: warmRichPx / n,
    sunsetRatio: sunsetWarmPx / n,
    neonRatio: neonPx / n,
    avgSat: satSum / n,
    edgeEnergy: edgeSum / Math.max(1, edgeN)
  };
}

function classifyScene(s) {
  const hasPortraitSkin = s.centerSkinRatio > 0.11 || (s.skinRatio > 0.13 && s.centerSkinRatio > 0.07);
  const isNight = (s.p50 < 0.27 && s.shadowRatio > 0.36) || (s.meanL < 0.25 && s.p85 < 0.56);
  const isBacklit = s.backlitDelta > 0.12 && s.p50 < 0.56 && (s.highlightRatio > 0.08 || s.p98 > 0.88);
  const isSunset = s.sunsetRatio > 0.18 && (s.avgR - s.avgB) > 18 && !hasPortraitSkin;
  const isLandscape = (s.topSkyRatio > 0.28 || s.foliageRatio > 0.14 || s.skyBlueRatio > 0.12) && !hasPortraitSkin;
  const isFoodOrProduct = s.warmRichRatio > 0.16 && s.topSkyRatio < 0.15 && !hasPortraitSkin && s.meanL > 0.30;
  const isHazyFlat = s.dynRange < 0.58 || (s.p02 > 0.14 && s.stdL < 0.16);

  if (hasPortraitSkin && isBacklit) {
    return { id: 'backlit_portrait', label: 'Backlit Portrait', strategy: 'Center Subject Relight + Highlight Save + Skin Glow' };
  }
  if (hasPortraitSkin) {
    return { id: 'portrait', label: 'Portrait / Selfie', strategy: 'Skin Luminance Glow + Pore-Safe Clarity + Soft Film Roll-Off' };
  }
  if (isNight) {
    return { id: 'night', label: s.neonRatio > 0.03 ? 'Night & Neon' : 'Low-Light / Night', strategy: 'Deep Clean Blacks + Specular Pop + Anti-Grain Control' };
  }
  if (isSunset) {
    return { id: 'sunset', label: 'Golden Hour / Sunset', strategy: 'Preserve Natural Warmth + Amber/Magenta Depth + Rich Contrast' };
  }
  if (isBacklit) {
    return { id: 'backlit_scene', label: 'High-Contrast Backlit', strategy: 'Center Subject Lift + Sky Highlight Recovery' };
  }
  if (isLandscape) {
    return { id: 'landscape', label: 'Landscape / Outdoor', strategy: 'Dehaze Stretch + Deep Sky Blues + Lush Emerald Greens' };
  }
  if (isFoodOrProduct) {
    return { id: 'food_product', label: 'Food / Product Shot', strategy: 'Appetite Warmth + Clean Whites + Crisp Texture Clarity' };
  }
  if (isHazyFlat) {
    return { id: 'hazy_flat', label: 'Hazy / Flat Photo', strategy: 'Full Black/White Anchor Dehaze + Midtone Punch + Color Revival' };
  }
  return { id: 'editorial', label: 'Editorial / Everyday', strategy: 'Adaptive Histogram Balance + Natural Micro-Contrast + Color Harmony' };
}

const MOOD_VARIATIONS = [
  { name: 'Auto Beast (Optimal)', expD: 0, conD: 0, vibD: 0, warmD: 0, coolD: 0, clarD: 0, vigD: 0 },
  { name: 'Cinematic Depth',      expD: -0.05, conD: 0.09, vibD: -0.03, warmD: 0.03, coolD: 0.04, clarD: 0.05, vigD: 0.06 },
  { name: 'Clean Luminous Pop',   expD: 0.08,  conD: 0.02, vibD: 0.10,  warmD: 0.02, coolD: -0.02, clarD: 0.04, vigD: -0.04 },
  { name: 'Golden Film Glow',     expD: 0.03,  conD: 0.04, vibD: 0.05,  warmD: 0.07, coolD: -0.01, clarD: -0.04, vigD: 0.03 },
  { name: 'Crisp Pro Editorial',  expD: 0.01,  conD: 0.08, vibD: 0.04,  warmD: -0.01, coolD: 0.02, clarD: 0.10, vigD: 0.02 }
];

export function generatePsychologyProfile(stats, seed = 0) {
  const scene = classifyScene(stats);
  const isAuto = seed === 0;
  const rnd = mulberry32(seed || 0x9e3779b9);
  const jitter = (amp) => (isAuto ? 0 : (rnd() * 2 - 1) * amp);

  const moodIdx = isAuto ? 0 : (1 + ((seed >>> 0) % (MOOD_VARIATIONS.length - 1)));
  const mood = MOOD_VARIATIONS[moodIdx];

  // Defaults — overridden dramatically per scene!
  let wbStrength = 0.28;
  let blackStretch = clamp(stats.p02 * 0.55, 0, 0.14);
  let whiteStretch = clamp((1 - stats.p98) * 0.55, 0, 0.16);
  let targetL = 0.50;
  let exposure = clamp((targetL - stats.p50) * 0.62, -0.26, 0.34);
  let contrast = clamp(0.14 + (0.23 - stats.stdL) * 0.65, 0.04, 0.32);
  let shadowLift = clamp(0.06 + stats.shadowRatio * 0.26, 0, 0.28);
  let highlightRoll = clamp(0.08 + stats.highlightRatio * 0.36, 0.02, 0.32);
  let centerRelight = 0.0;
  let vibrance = clamp(0.20 + (0.34 - stats.avgSat) * 0.35, 0.04, 0.38);
  let warmHighlights = 0.035;
  let coolShadows = 0.02;
  let clarity = 0.20;
  let skinClarityMask = 0.7;
  let vignette = 0.10;

  // 6-band HSL sculptor (defaults neutral)
  const hsl = {
    skinL: 0, skinS: 0,
    warmS: 0, warmL: 0,
    greenH: 0, greenS: 0, greenL: 0,
    blueS: 0, blueL: 0,
    neonS: 0
  };

  switch (scene.id) {
    case 'backlit_portrait':
      wbStrength = 0.22;
      blackStretch = clamp(stats.p02 * 0.35, 0, 0.08);
      whiteStretch = 0.0;
      exposure = clamp((0.50 - stats.p50) * 0.45, -0.10, 0.22);
      centerRelight = clamp(0.24 + stats.backlitDelta * 0.65, 0.18, 0.46);
      shadowLift = clamp(0.24 + stats.shadowRatio * 0.25, 0.18, 0.40);
      highlightRoll = clamp(0.22 + stats.highlightRatio * 0.35, 0.18, 0.42);
      contrast = 0.12;
      vibrance = 0.18;
      warmHighlights = 0.045;
      coolShadows = 0.008;
      clarity = 0.14;
      skinClarityMask = 0.18; // keep skin silky smooth
      vignette = 0.08;
      hsl.skinL = 0.055;
      hsl.skinS = -0.04;
      hsl.blueL = -0.05;
      hsl.blueS = 0.10;
      break;

    case 'portrait':
      wbStrength = 0.24;
      blackStretch = clamp(stats.p02 * 0.40, 0, 0.08);
      whiteStretch = clamp((1 - stats.p98) * 0.35, 0, 0.10);
      exposure = clamp((0.53 - stats.p50) * 0.55, -0.18, 0.28);
      centerRelight = stats.backlitDelta > 0.05 ? 0.14 : 0.06;
      shadowLift = clamp(0.12 + stats.shadowRatio * 0.22, 0.06, 0.26);
      highlightRoll = clamp(0.14 + stats.highlightRatio * 0.28, 0.08, 0.28);
      contrast = clamp(0.11 + (0.21 - stats.stdL) * 0.45, 0.05, 0.22);
      vibrance = 0.16;
      warmHighlights = 0.04;
      coolShadows = 0.01;
      clarity = 0.16;
      skinClarityMask = 0.15; // eyes/hair sharp, skin flattering
      vignette = 0.12;
      hsl.skinL = 0.045;
      hsl.skinS = -0.03;
      hsl.blueS = 0.08;
      break;

    case 'night':
      wbStrength = 0.08; // preserve authentic night ambiance
      blackStretch = clamp(stats.p02 * 0.85, 0, 0.10); // anchor true deep blacks
      whiteStretch = clamp((1 - stats.p98) * 0.45, 0, 0.16);
      exposure = clamp((0.28 - stats.p50) * 0.55, -0.05, 0.26);
      shadowLift = 0.04; // DO NOT wash night shadows into gray!
      highlightRoll = 0.16; // keep streetlamps/neon colorful, not clipped white
      contrast = 0.22;
      vibrance = 0.30;
      warmHighlights = 0.03;
      coolShadows = 0.055; // clean crisp midnight shadows
      clarity = 0.06; // low clarity prevents amplifying night noise/grain
      skinClarityMask = 0.4;
      vignette = 0.14;
      hsl.neonS = 0.22;
      hsl.warmS = 0.14;
      hsl.blueS = 0.16;
      break;

    case 'sunset':
      wbStrength = 0.04; // NEVER kill golden hour warmth!
      blackStretch = clamp(stats.p02 * 0.65, 0, 0.12);
      whiteStretch = clamp((1 - stats.p98) * 0.30, 0, 0.08);
      exposure = clamp((0.46 - stats.p50) * 0.45, -0.18, 0.18);
      shadowLift = 0.05;
      highlightRoll = 0.22;
      contrast = 0.22;
      vibrance = 0.28;
      warmHighlights = 0.085;
      coolShadows = 0.025;
      clarity = 0.22;
      vignette = 0.15;
      hsl.warmS = 0.20;
      hsl.warmL = -0.02;
      hsl.blueL = -0.05;
      break;

    case 'backlit_scene':
      wbStrength = 0.25;
      blackStretch = clamp(stats.p02 * 0.4, 0, 0.08);
      whiteStretch = 0.0;
      exposure = clamp((0.48 - stats.p50) * 0.5, -0.12, 0.22);
      centerRelight = clamp(0.22 + stats.backlitDelta * 0.6, 0.18, 0.42);
      shadowLift = 0.26;
      highlightRoll = 0.28;
      contrast = 0.16;
      vibrance = 0.24;
      warmHighlights = 0.035;
      coolShadows = 0.015;
      clarity = 0.24;
      vignette = 0.06;
      hsl.blueL = -0.06;
      hsl.blueS = 0.14;
      break;

    case 'landscape':
      wbStrength = 0.22;
      blackStretch = clamp(stats.p02 * 0.78, 0, 0.16); // natural dehaze
      whiteStretch = clamp((1 - stats.p98) * 0.65, 0, 0.18);
      exposure = clamp((0.50 - stats.p50) * 0.48, -0.18, 0.22);
      shadowLift = clamp(0.10 + stats.shadowRatio * 0.22, 0.06, 0.24);
      highlightRoll = clamp(0.16 + stats.highlightRatio * 0.30, 0.10, 0.30);
      contrast = clamp(0.20 + (0.24 - stats.stdL) * 0.55, 0.12, 0.34);
      vibrance = 0.28;
      warmHighlights = 0.04;
      coolShadows = 0.018;
      clarity = 0.30; // crisp mountain/leaf texture
      vignette = 0.11;
      hsl.blueS = 0.20;
      hsl.blueL = -0.075; // rich deep sky blue
      hsl.greenH = 8;     // shift dull yellow-green -> lush emerald
      hsl.greenS = 0.15;
      hsl.greenL = -0.025;
      break;

    case 'food_product':
      wbStrength = 0.34; // clean crisp plates/tables
      blackStretch = clamp(stats.p02 * 0.55, 0, 0.10);
      whiteStretch = clamp((1 - stats.p98) * 0.65, 0, 0.18);
      exposure = clamp((0.55 - stats.p50) * 0.58, -0.12, 0.26);
      shadowLift = 0.14;
      highlightRoll = 0.10;
      contrast = 0.18;
      vibrance = 0.24;
      warmHighlights = 0.05;
      coolShadows = 0.0; // NEVER put cold blue tint on food!
      clarity = 0.32; // appetizing crisp texture
      vignette = 0.07;
      hsl.warmS = 0.22;
      hsl.warmL = 0.02;
      hsl.greenS = 0.14;
      break;

    case 'hazy_flat':
      wbStrength = 0.42;
      blackStretch = clamp(stats.p02 * 0.90, 0.04, 0.22);
      whiteStretch = clamp((1 - stats.p98) * 0.85, 0.04, 0.22);
      exposure = clamp((0.51 - stats.p50) * 0.55, -0.20, 0.26);
      shadowLift = 0.04;
      highlightRoll = 0.10;
      contrast = 0.30;
      vibrance = 0.34;
      warmHighlights = 0.03;
      coolShadows = 0.02;
      clarity = 0.34;
      vignette = 0.10;
      hsl.blueS = 0.14;
      hsl.greenS = 0.12;
      hsl.warmS = 0.12;
      break;

    default: // editorial
      wbStrength = 0.30;
      clarity = stats.edgeEnergy < 0.05 ? 0.28 : 0.20;
      break;
  }

  // Apply variation mood + continuous micro-jitter when rerolling
  exposure = clamp(exposure + mood.expD + jitter(0.05), -0.30, 0.38);
  contrast = clamp(contrast + mood.conD + jitter(0.06), 0.04, 0.38);
  vibrance = clamp(vibrance + mood.vibD + jitter(0.08), 0.04, 0.46);
  warmHighlights = clamp(warmHighlights + mood.warmD + jitter(0.03), 0.0, 0.14);
  coolShadows = clamp(coolShadows + mood.coolD + jitter(0.025), 0.0, 0.11);
  clarity = clamp(clarity + mood.clarD + jitter(0.06), 0.03, 0.40);
  vignette = clamp(vignette + mood.vigD + jitter(0.04), 0.03, 0.26);

  // Scene-aware white balance multipliers
  const gray = (stats.avgR + stats.avgG + stats.avgB) / 3 || 128;
  const wbR = clamp(1 + ((gray / Math.max(20, stats.avgR)) - 1) * wbStrength + jitter(0.025), 0.88, 1.14);
  const wbG = clamp(1 + ((gray / Math.max(20, stats.avgG)) - 1) * wbStrength * 0.85, 0.92, 1.08);
  const wbB = clamp(1 + ((gray / Math.max(20, stats.avgB)) - 1) * wbStrength + jitter(0.025), 0.88, 1.14);

  const dnaRaw = [
    scene.id.slice(0, 3), moodIdx,
    wbR, wbB, blackStretch, whiteStretch, exposure, contrast,
    shadowLift, highlightRoll, centerRelight, vibrance, warmHighlights, coolShadows, clarity
  ].map((x) => (typeof x === 'string' ? x : Math.round((x + 2) * 10000).toString(36))).join('-');

  const cues = [
    `Scene: ${scene.label}`,
    mood.name
  ];
  if (centerRelight > 0.10) cues.push('Center Subject Relight');
  if (blackStretch > 0.04) cues.push('Auto Dehaze Stretch');
  if (hsl.skinL > 0.01) cues.push('Skin Glow & Pore Shield');
  if (hsl.blueL < -0.02) cues.push('Deep Sky Blue Sculpt');
  if (hsl.greenS > 0.05) cues.push('Lush Foliage Boost');
  if (hsl.neonS > 0.05) cues.push('Night Neon & Clean Blacks');
  if (hsl.warmS > 0.15 && scene.id === 'food_product') cues.push('Appetite Warmth');
  if (clarity <= 0.08) cues.push('Anti-Grain Smoothness');

  return {
    seed,
    scene,
    moodName: mood.name,
    dna: dnaRaw.slice(0, 26).toUpperCase(),
    wbR, wbG, wbB,
    blackStretch, whiteStretch,
    exposure, contrast, shadowLift, highlightRoll, centerRelight,
    vibrance, warmHighlights, coolShadows,
    clarity, skinClarityMask, vignette,
    hsl,
    cues
  };
}

function applySmartClarity(data, w, h, amount, skinMaskWeight) {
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
    wbR, wbG, wbB, blackStretch, whiteStretch,
    exposure, contrast, shadowLift, highlightRoll, centerRelight,
    vibrance, warmHighlights, coolShadows,
    clarity, skinClarityMask, vignette, hsl
  } = profile;

  const expMult = Math.pow(2, exposure);
  const levelSpan = Math.max(0.35, 1 - blackStretch - whiteStretch);
  const invSpan = 1 / levelSpan;
  const invW = 1 / w;
  const invH = 1 / h;
  const useHsl =
    hsl.skinL || hsl.skinS || hsl.warmS || hsl.warmL ||
    hsl.greenH || hsl.greenS || hsl.greenL ||
    hsl.blueS || hsl.blueL || hsl.neonS;

  for (let y = 0; y < h; y++) {
    const dy = (y * invH - 0.5) * 2;
    const dy2 = dy * dy;
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const dx = (x * invW - 0.5) * 2;
      const dist2 = dx * dx + dy2;

      // 1. Auto-levels dehaze stretch + White Balance + Exposure
      let r = clamp((d[i] / 255 - blackStretch) * invSpan, 0, 1.15) * wbR * expMult;
      let g = clamp((d[i + 1] / 255 - blackStretch) * invSpan, 0, 1.15) * wbG * expMult;
      let b = clamp((d[i + 2] / 255 - blackStretch) * invSpan, 0, 1.15) * wbB * expMult;

      // 2. Spatial center subject relight (fixes backlit portraits/subjects without blowing out sky)
      let lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const shMask = Math.pow(clamp(1 - lum, 0, 1), 2.1);
      const hiMask = Math.pow(clamp(lum, 0, 1), 2.3);
      let relightBoost = 0;
      if (centerRelight > 0.01) {
        const radial = Math.exp(-dist2 * 1.45);
        relightBoost = centerRelight * radial * shMask;
      }
      const toneGain = 1 + shadowLift * shMask + relightBoost - highlightRoll * hiMask;
      r *= toneGain; g *= toneGain; b *= toneGain;

      // 3. Filmic S-curve contrast
      const sCurve = (v) => {
        const c = clamp(v, 0, 1);
        const s = c * c * (3 - 2 * c);
        return c + (s - c) * contrast * 2.1;
      };
      r = sCurve(r); g = sCurve(g); b = sCurve(b);

      // 4. Selective 6-Band Scene HSL Sculpting
      if (useHsl) {
        let [hue, sat, lit] = rgbToHsl(r, g, b);
        if (sat > 0.06) {
          // Skin band (~8°–42°, moderate sat)
          if ((hsl.skinL || hsl.skinS) && hue >= 6 && hue <= 44 && sat > 0.14 && sat < 0.68 && lit > 0.18 && lit < 0.85) {
            const wSkin = 1 - Math.abs(hue - 24) / 22;
            lit = clamp(lit + hsl.skinL * wSkin, 0, 1);
            sat = clamp(sat + hsl.skinS * wSkin, 0, 1);
          }
          // Warm reds/oranges/golds (food / sunset / warm accents)
          if ((hsl.warmS || hsl.warmL) && (hue <= 52 || hue >= 338)) {
            sat = clamp(sat + hsl.warmS * (1 - sat * 0.45), 0, 1);
            lit = clamp(lit + hsl.warmL, 0, 1);
          }
          // Foliage greens
          if ((hsl.greenH || hsl.greenS || hsl.greenL) && hue >= 68 && hue <= 165) {
            const wGreen = 1 - Math.abs(hue - 115) / 55;
            hue += hsl.greenH * clamp(wGreen, 0, 1);
            sat = clamp(sat + hsl.greenS * clamp(wGreen, 0, 1) * (1 - sat * 0.4), 0, 1);
            lit = clamp(lit + hsl.greenL * clamp(wGreen, 0, 1), 0, 1);
          }
          // Sky & water blues
          if ((hsl.blueS || hsl.blueL) && hue >= 185 && hue <= 252) {
            const wBlue = 1 - Math.abs(hue - 216) / 40;
            sat = clamp(sat + hsl.blueS * clamp(wBlue, 0, 1) * (1 - sat * 0.4), 0, 1);
            lit = clamp(lit + hsl.blueL * clamp(wBlue, 0, 1), 0, 1);
          }
          // Night neon pop
          if (hsl.neonS && sat > 0.42 && lit > 0.25) {
            sat = clamp(sat + hsl.neonS * (1 - sat * 0.3), 0, 1);
          }
          [r, g, b] = hslToRgb(hue, sat, lit);
        }
      }

      // 5. Skin-protected vibrance
      const maxC = r > g ? (r > b ? r : b) : (g > b ? g : b);
      const minC = r < g ? (r < b ? r : b) : (g < b ? g : b);
      const satNow = maxC - minC;
      const skinGuard = r > g && g > b && (r - g) > 0.04 ? 0.35 : 1.0;
      const vibFactor = vibrance * (1 - satNow) * skinGuard;
      const avg = (r + g + b) / 3;
      r += (r - avg) * vibFactor;
      g += (g - avg) * vibFactor;
      b += (b - avg) * vibFactor;

      // 6. Scene-tailored split toning
      lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const hiT = clamp((lum - 0.45) / 0.55, 0, 1);
      const shT = clamp((0.45 - lum) / 0.45, 0, 1);
      r += warmHighlights * hiT * 0.45 - coolShadows * shT * 0.22;
      g += warmHighlights * hiT * 0.16;
      b += coolShadows * shT * 0.48 - warmHighlights * hiT * 0.24;

      // 7. Focal eye-guide vignette
      const vig = 1 - vignette * clamp((dist2 - 0.38) * 0.65, 0, 1);

      d[i] = clamp(r * vig * 255, 0, 255);
      d[i + 1] = clamp(g * vig * 255, 0, 255);
      d[i + 2] = clamp(b * vig * 255, 0, 255);
    }
  }

  applySmartClarity(d, w, h, clarity, skinClarityMask);
  ctx.putImageData(imgData, 0, 0);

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
