// AuraFrame Pro v3 — GPU WebGL2 Scene-Aware Human Psychology Engine (100% Client-Side)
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

  let edgeSum = 0, edgeN = 0;
  for (let y = 1; y < h - 1; y += 2) {
    for (let x = 1; x < w - 1; x += 2) {
      const idx = y * w + x;
      edgeSum += Math.abs(lumaGrid[idx + 1] - lumaGrid[idx - 1]) +
                 Math.abs(lumaGrid[idx + w] - lumaGrid[idx - w]);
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
      skinClarityMask = 0.18;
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
      skinClarityMask = 0.15;
      vignette = 0.12;
      hsl.skinL = 0.045;
      hsl.skinS = -0.03;
      hsl.blueS = 0.08;
      break;

    case 'night':
      wbStrength = 0.08;
      blackStretch = clamp(stats.p02 * 0.85, 0, 0.10);
      whiteStretch = clamp((1 - stats.p98) * 0.45, 0, 0.16);
      exposure = clamp((0.28 - stats.p50) * 0.55, -0.05, 0.26);
      shadowLift = 0.04;
      highlightRoll = 0.16;
      contrast = 0.22;
      vibrance = 0.30;
      warmHighlights = 0.03;
      coolShadows = 0.055;
      clarity = 0.06;
      skinClarityMask = 0.4;
      vignette = 0.14;
      hsl.neonS = 0.22;
      hsl.warmS = 0.14;
      hsl.blueS = 0.16;
      break;

    case 'sunset':
      wbStrength = 0.04;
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
      blackStretch = clamp(stats.p02 * 0.78, 0, 0.16);
      whiteStretch = clamp((1 - stats.p98) * 0.65, 0, 0.18);
      exposure = clamp((0.50 - stats.p50) * 0.48, -0.18, 0.22);
      shadowLift = clamp(0.10 + stats.shadowRatio * 0.22, 0.06, 0.24);
      highlightRoll = clamp(0.16 + stats.highlightRatio * 0.30, 0.10, 0.30);
      contrast = clamp(0.20 + (0.24 - stats.stdL) * 0.55, 0.12, 0.34);
      vibrance = 0.28;
      warmHighlights = 0.04;
      coolShadows = 0.018;
      clarity = 0.30;
      vignette = 0.11;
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
      exposure = clamp((0.55 - stats.p50) * 0.58, -0.12, 0.26);
      shadowLift = 0.14;
      highlightRoll = 0.10;
      contrast = 0.18;
      vibrance = 0.24;
      warmHighlights = 0.05;
      coolShadows = 0.0;
      clarity = 0.32;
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

    default:
      wbStrength = 0.30;
      clarity = stats.edgeEnergy < 0.05 ? 0.28 : 0.20;
      break;
  }

  exposure = clamp(exposure + mood.expD + jitter(0.05), -0.30, 0.38);
  contrast = clamp(contrast + mood.conD + jitter(0.06), 0.04, 0.38);
  vibrance = clamp(vibrance + mood.vibD + jitter(0.08), 0.04, 0.46);
  warmHighlights = clamp(warmHighlights + mood.warmD + jitter(0.03), 0.0, 0.14);
  coolShadows = clamp(coolShadows + mood.coolD + jitter(0.025), 0.0, 0.11);
  clarity = clamp(clarity + mood.clarD + jitter(0.06), 0.03, 0.40);
  vignette = clamp(vignette + mood.vigD + jitter(0.04), 0.03, 0.26);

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

// ==========================================
// WEBGL2 2-PASS GPU PIPELINE (SINGLETON)
// ==========================================
const VERT_SRC = `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const FRAG_PASS1_SRC = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;

uniform sampler2D uTex;
uniform vec3 uWb;
uniform float uBlackStretch;
uniform float uInvSpan;
uniform float uExpMult;
uniform float uContrast;
uniform float uShadowLift;
uniform float uHighlightRoll;
uniform float uCenterRelight;
uniform float uVibrance;
uniform float uWarmHi;
uniform float uCoolSh;
uniform float uVignette;

uniform vec2 uHslSkin;   // (skinL, skinS)
uniform vec2 uHslWarm;   // (warmS, warmL)
uniform vec3 uHslGreen;  // (greenH, greenS, greenL)
uniform vec2 uHslBlue;   // (blueS, blueL)
uniform float uHslNeonS;
uniform float uUseHsl;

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
  vec4 src = texture(uTex, vUv);
  vec2 delta = (vUv - 0.5) * 2.0;
  float dist2 = dot(delta, delta);

  // 1. Auto-levels dehaze stretch + White Balance + Exposure
  vec3 rgb = clamp((src.rgb - vec3(uBlackStretch)) * uInvSpan, 0.0, 1.15) * uWb * uExpMult;

  // 2. Spatial center subject relight + shadow/highlight recovery
  float lum = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
  float shMask = pow(max(0.0001, clamp(1.0 - lum, 0.0, 1.0)), 2.1);
  float hiMask = pow(max(0.0001, clamp(lum, 0.0, 1.0)), 2.3);
  float relightBoost = uCenterRelight > 0.01 ? (uCenterRelight * exp(-dist2 * 1.45) * shMask) : 0.0;
  float toneGain = 1.0 + uShadowLift * shMask + relightBoost - uHighlightRoll * hiMask;
  rgb *= toneGain;

  // 3. Filmic S-curve contrast
  vec3 sc = clamp(rgb, 0.0, 1.0);
  vec3 s = sc * sc * (3.0 - 2.0 * sc);
  rgb = sc + (s - sc) * (uContrast * 2.1);

  // 4. Selective 6-Band Scene HSL Sculpting
  if (uUseHsl > 0.5) {
    vec3 hsl = rgbToHsl(rgb);
    if (hsl.y > 0.06) {
      float hue = hsl.x;
      float sat = hsl.y;
      float lit = hsl.z;

      if ((abs(uHslSkin.x) > 0.0001 || abs(uHslSkin.y) > 0.0001) &&
          hue >= 6.0 && hue <= 44.0 && sat > 0.14 && sat < 0.68 && lit > 0.18 && lit < 0.85) {
        float wSkin = clamp(1.0 - abs(hue - 24.0) / 22.0, 0.0, 1.0);
        lit = clamp(lit + uHslSkin.x * wSkin, 0.0, 1.0);
        sat = clamp(sat + uHslSkin.y * wSkin, 0.0, 1.0);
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

  // 5. Skin-protected vibrance
  float mxC = max(rgb.r, max(rgb.g, rgb.b));
  float mnC = min(rgb.r, min(rgb.g, rgb.b));
  float satNow = mxC - mnC;
  float skinGuard = (rgb.r > rgb.g && rgb.g > rgb.b && (rgb.r - rgb.g) > 0.04) ? 0.35 : 1.0;
  float vibFactor = uVibrance * (1.0 - satNow) * skinGuard;
  float avg = (rgb.r + rgb.g + rgb.b) / 3.0;
  rgb += (rgb - vec3(avg)) * vibFactor;

  // 6. Scene-tailored split toning
  lum = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
  float hiT = clamp((lum - 0.45) / 0.55, 0.0, 1.0);
  float shT = clamp((0.45 - lum) / 0.45, 0.0, 1.0);
  rgb.r += uWarmHi * hiT * 0.45 - uCoolSh * shT * 0.22;
  rgb.g += uWarmHi * hiT * 0.16;
  rgb.b += uCoolSh * shT * 0.48 - uWarmHi * hiT * 0.24;

  // 7. Focal eye-guide vignette
  float vig = 1.0 - uVignette * clamp((dist2 - 0.38) * 0.65, 0.0, 1.0);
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

float lumaOf(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

bool isSkin(vec3 rgb) {
  vec3 c = clamp(rgb, 0.0, 1.0) * 255.0;
  if (c.r <= 60.0 || c.r <= c.g || c.g <= c.b) return false;
  float cb = 128.0 - 0.168736 * c.r - 0.331264 * c.g + 0.5 * c.b;
  float cr = 128.0 + 0.5 * c.r - 0.418688 * c.g - 0.081312 * c.b;
  return cb >= 77.0 && cb <= 127.0 && cr >= 133.0 && cr <= 173.0;
}

void main() {
  vec3 center = texture(uTex, vUv).rgb;
  if (uClarity <= 0.01) {
    outColor = vec4(center, 1.0);
    return;
  }

  float cL = lumaOf(center);
  float tl = lumaOf(texture(uTex, vUv + vec2(-uTexel.x,  uTexel.y)).rgb);
  float tc = lumaOf(texture(uTex, vUv + vec2(      0.0,  uTexel.y)).rgb);
  float tr = lumaOf(texture(uTex, vUv + vec2( uTexel.x,  uTexel.y)).rgb);
  float ml = lumaOf(texture(uTex, vUv + vec2(-uTexel.x,       0.0)).rgb);
  float mr = lumaOf(texture(uTex, vUv + vec2( uTexel.x,       0.0)).rgb);
  float bl = lumaOf(texture(uTex, vUv + vec2(-uTexel.x, -uTexel.y)).rgb);
  float bc = lumaOf(texture(uTex, vUv + vec2(      0.0, -uTexel.y)).rgb);
  float br = lumaOf(texture(uTex, vUv + vec2( uTexel.x, -uTexel.y)).rgb);

  float blur = (tl + 2.0 * tc + tr + 2.0 * ml + 4.0 * cL + 2.0 * mr + bl + 2.0 * bc + br) / 16.0;
  float mask = (uSkinMask < 0.95 && isSkin(center)) ? uSkinMask : 1.0;
  float diff = (cL - blur) * (uClarity * 0.90) * mask;
  outColor = vec4(clamp(center + vec3(diff), 0.0, 1.0), 1.0);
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
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance'
    });
    if (!gl) { gpuFailed = true; return null; }

    const p1 = linkProgram(gl, VERT_SRC, FRAG_PASS1_SRC);
    const p2 = linkProgram(gl, VERT_SRC, FRAG_PASS2_SRC);

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc1 = gl.getAttribLocation(p1, 'aPos');
    gl.enableVertexAttribArray(loc1);
    gl.vertexAttribPointer(loc1, 2, gl.FLOAT, false, 0, 0);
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

    const texInput = makeTex();
    const texFbo = makeTex();
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texFbo, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    const u1 = {};
    [
      'uTex', 'uWb', 'uBlackStretch', 'uInvSpan', 'uExpMult', 'uContrast',
      'uShadowLift', 'uHighlightRoll', 'uCenterRelight', 'uVibrance',
      'uWarmHi', 'uCoolSh', 'uVignette',
      'uHslSkin', 'uHslWarm', 'uHslGreen', 'uHslBlue', 'uHslNeonS', 'uUseHsl'
    ].forEach((n) => { u1[n] = gl.getUniformLocation(p1, n); });

    const u2 = {};
    ['uTex', 'uTexel', 'uClarity', 'uSkinMask'].forEach((n) => {
      u2[n] = gl.getUniformLocation(p2, n);
    });

    gpu = {
      canvas, gl, p1, p2, vao, texInput, texFbo, fbo, u1, u2,
      maxTex: gl.getParameter(gl.MAX_TEXTURE_SIZE) || 4096,
      lastImg: null,
      fboW: 0,
      fboH: 0
    };
    return gpu;
  } catch (err) {
    console.warn('WebGL2 unavailable, falling back to CPU:', err);
    gpuFailed = true;
    return null;
  }
}

function renderViaWebGL2(img, profile, w, h) {
  const g = getGpu();
  if (!g) return null;
  if (w > g.maxTex || h > g.maxTex) return null;

  const { gl, canvas, p1, p2, vao, texInput, texFbo, fbo, u1, u2 } = g;

  // Upload input image to GPU once per photo (unless larger than GPU max texture)
  if (g.lastImg !== img || img.naturalWidth > g.maxTex || img.naturalHeight > g.maxTex) {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texInput);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    if (img.naturalWidth <= g.maxTex && img.naturalHeight <= g.maxTex) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      g.lastImg = img;
    } else {
      const tmp = document.createElement('canvas');
      tmp.width = w; tmp.height = h;
      tmp.getContext('2d').drawImage(img, 0, 0, w, h);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, tmp);
      g.lastImg = null;
    }
  }

  // Resize intermediate FBO & output canvas when dimensions change
  if (g.fboW !== w || g.fboH !== h) {
    canvas.width = w;
    canvas.height = h;
    gl.bindTexture(gl.TEXTURE_2D, texFbo);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    g.fboW = w;
    g.fboH = h;
  }

  const {
    wbR, wbG, wbB, blackStretch, whiteStretch,
    exposure, contrast, shadowLift, highlightRoll, centerRelight,
    vibrance, warmHighlights, coolShadows,
    clarity, skinClarityMask, vignette, hsl
  } = profile;

  const expMult = Math.pow(2, exposure);
  const invSpan = 1 / Math.max(0.35, 1 - blackStretch - whiteStretch);
  const useHsl = (
    hsl.skinL || hsl.skinS || hsl.warmS || hsl.warmL ||
    hsl.greenH || hsl.greenS || hsl.greenL ||
    hsl.blueS || hsl.blueL || hsl.neonS
  ) ? 1.0 : 0.0;

  gl.bindVertexArray(vao);
  gl.viewport(0, 0, w, h);

  // PASS 1: Full tone & HSL sculpting -> FBO
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.useProgram(p1);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, texInput);
  gl.uniform1i(u1.uTex, 0);
  gl.uniform3f(u1.uWb, wbR, wbG, wbB);
  gl.uniform1f(u1.uBlackStretch, blackStretch);
  gl.uniform1f(u1.uInvSpan, invSpan);
  gl.uniform1f(u1.uExpMult, expMult);
  gl.uniform1f(u1.uContrast, contrast);
  gl.uniform1f(u1.uShadowLift, shadowLift);
  gl.uniform1f(u1.uHighlightRoll, highlightRoll);
  gl.uniform1f(u1.uCenterRelight, centerRelight);
  gl.uniform1f(u1.uVibrance, vibrance);
  gl.uniform1f(u1.uWarmHi, warmHighlights);
  gl.uniform1f(u1.uCoolSh, coolShadows);
  gl.uniform1f(u1.uVignette, vignette);
  gl.uniform2f(u1.uHslSkin, hsl.skinL, hsl.skinS);
  gl.uniform2f(u1.uHslWarm, hsl.warmS, hsl.warmL);
  gl.uniform3f(u1.uHslGreen, hsl.greenH, hsl.greenS, hsl.greenL);
  gl.uniform2f(u1.uHslBlue, hsl.blueS, hsl.blueL);
  gl.uniform1f(u1.uHslNeonS, hsl.neonS);
  gl.uniform1f(u1.uUseHsl, useHsl);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

  // PASS 2: Skin-masked smart clarity -> Output WebGL canvas
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.useProgram(p2);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, texFbo);
  gl.uniform1i(u2.uTex, 0);
  gl.uniform2f(u2.uTexel, 1 / w, 1 / h);
  gl.uniform1f(u2.uClarity, clarity);
  gl.uniform1f(u2.uSkinMask, skinClarityMask);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

  gl.bindVertexArray(null);
  return canvas;
}

// ==========================================
// CPU FALLBACK RENDERER (FOR HUGE IMAGES / NO WEBGL2)
// ==========================================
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
    exposure, contrast, shadowLift, highlightRoll, centerRelight,
    vibrance, warmHighlights, coolShadows,
    clarity, skinClarityMask, vignette, hsl
  } = profile;

  const expMult = Math.pow(2, exposure);
  const invSpan = 1 / Math.max(0.35, 1 - blackStretch - whiteStretch);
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

      let r = clamp((d[i] / 255 - blackStretch) * invSpan, 0, 1.15) * wbR * expMult;
      let g = clamp((d[i + 1] / 255 - blackStretch) * invSpan, 0, 1.15) * wbG * expMult;
      let b = clamp((d[i + 2] / 255 - blackStretch) * invSpan, 0, 1.15) * wbB * expMult;

      let lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const shMask = Math.pow(clamp(1 - lum, 0, 1), 2.1);
      const hiMask = Math.pow(clamp(lum, 0, 1), 2.3);
      const relightBoost = centerRelight > 0.01 ? centerRelight * Math.exp(-dist2 * 1.45) * shMask : 0;
      const toneGain = 1 + shadowLift * shMask + relightBoost - highlightRoll * hiMask;
      r *= toneGain; g *= toneGain; b *= toneGain;

      const sCurve = (v) => {
        const c = clamp(v, 0, 1);
        const s = c * c * (3 - 2 * c);
        return c + (s - c) * contrast * 2.1;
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

      const vig = 1 - vignette * clamp((dist2 - 0.38) * 0.65, 0, 1);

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
    lastRenderStats = { backend: 'WebGL2 GPU', ms: Math.max(1, Math.round(performance.now() - t0)) };
  } else {
    renderViaCpu(img, profile, outCanvas, ctx, w, h);
    lastRenderStats = { backend: 'CPU Fallback', ms: Math.max(1, Math.round(performance.now() - t0)) };
  }

  if (watermark) bakeWatermark(ctx, w, h);
  return outCanvas;
}
