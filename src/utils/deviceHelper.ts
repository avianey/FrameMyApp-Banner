import {
  CanvasElement,
  DeviceElementModel,
  DeviceModelType,
  WatchBandTexture,
  WatchElementModel,
  WatchModelType
} from '../types';

/**
 * Type guard mutualisé pour les éléments mockup possédant un écran (`screenImageUrl`) :
 * smartphones/tablettes (`device`) et montres connectées (`watch`).
 */
export function isScreenMockupElement(
  el: Partial<CanvasElement> | { type?: string } | null | undefined
): el is DeviceElementModel | WatchElementModel {
  return Boolean(el && (el.type === 'device' || el.type === 'watch'));
}

// Cache mémoïsé de la texture SVG de métal brossé selon l'opacité
const brushedMetalCache = new Map<number, string>();

/**
 * Génère une texture SVG de métal brossé déterministe réutilisable (châssis smartphone, tablette, boîtier montre).
 */
export function getBrushedMetalBackground(maxOpacityPercent = 5): string {
  const rounded = Math.round(maxOpacityPercent * 10) / 10;
  if (brushedMetalCache.has(rounded)) {
    return brushedMetalCache.get(rounded)!;
  }

  const maxAlpha = Math.max(0.01, rounded / 100);
  const width = 80;
  const height = 120;

  let seed = 98765;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const defs: string[] = [];
  const rects: string[] = [];

  for (let x = 0; x < width; x++) {
    const numStops = Math.floor(2 + rand() * 5);
    const offsets: number[] = [];
    for (let i = 0; i < numStops; i++) {
      if (i === 0) offsets.push(0);
      else if (i === numStops - 1) offsets.push(100);
      else offsets.push(Math.round(rand() * 100));
    }
    offsets.sort((a, b) => a - b);

    const isHighlight = rand() > 0.35;
    const color = isHighlight ? '#ffffff' : '#000000';
    const factor = isHighlight ? 1 : 0.8;

    const stops = offsets.map(offset => {
      const alpha = (rand() * maxAlpha * factor).toFixed(4);
      return `<stop offset="${offset}%" stop-color="${color}" stop-opacity="${alpha}"/>`;
    });

    defs.push(
      `<linearGradient id="bm${x}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="${height}">${stops.join('')}</linearGradient>`
    );
    rects.push(`<rect x="${x}" y="0" width="1" height="${height}" fill="url(#bm${x})"/>`);
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${defs.join('')}${rects.join('')}</svg>`;
  const url = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  brushedMetalCache.set(rounded, url);
  return url;
}

// Cache mémoïsé des textures procédurales de bracelet (plastique mat / cuir grainé réaliste)
const watchBandTextureCache = new Map<WatchBandTexture, string>();

/**
 * Génère une tuile procédurale seamless (PNG data-URI haute définition côté navigateur/Chromium,
 * fallback SVG déterministe côté Node/SSR) pour le rendu mat du bracelet de montre :
 * - `'matte'` : micro-grain sablé ultra-fin d'élastomère / plastique soft-touch mat (zéro brillance)
 * - `'leather'` : grain cellulaire organique (Voronoi / Worley toroïdal déformé + sillons sombres + pores + relief mat)
 */
export function getWatchBandTextureDataUrl(texture: WatchBandTexture = 'matte'): string {
  if (watchBandTextureCache.has(texture)) {
    return watchBandTextureCache.get(texture)!;
  }

  if (typeof document === 'undefined') {
    const fallbackSvg =
      texture === 'leather'
        ? `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><circle cx="8" cy="9" r="5" fill="none" stroke="#000" stroke-opacity="0.18"/><circle cx="22" cy="18" r="6" fill="none" stroke="#000" stroke-opacity="0.18"/></svg>`
        : `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect width="16" height="16" fill="#000" fill-opacity="0.02"/></svg>`;
    const url = `data:image/svg+xml,${encodeURIComponent(fallbackSvg)}`;
    watchBandTextureCache.set(texture, url);
    return url;
  }

  if (texture === 'matte') {
    // Plastique / Fluoroélastomère soft-touch mat : micro-sablage isotrope très subtil
    const size = 96;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';

    const raw = new Float32Array(size * size);
    let seed = 135791;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < raw.length; i++) {
      raw[i] = rand() * 2 - 1;
    }

    const img = ctx.createImageData(size, size);
    const data = img.data;
    for (let y = 0; y < size; y++) {
      const ym = (y - 1 + size) % size;
      const yp = (y + 1) % size;
      for (let x = 0; x < size; x++) {
        const xm = (x - 1 + size) % size;
        const xp = (x + 1) % size;
        // Combinaison grain fin + léger lissage 3x3 pour un toucher poudreux soft-touch (non bruité)
        const center = raw[y * size + x];
        const neighbors =
          (raw[ym * size + x] + raw[yp * size + x] + raw[y * size + xm] + raw[y * size + xp]) * 0.25;
        const val = center * 0.58 + neighbors * 0.42;

        const idx = (y * size + x) * 4;
        if (val >= 0) {
          data[idx] = 255;
          data[idx + 1] = 255;
          data[idx + 2] = 255;
          data[idx + 3] = Math.round(Math.min(0.036, val * 0.042) * 255);
        } else {
          data[idx] = 8;
          data[idx + 1] = 10;
          data[idx + 2] = 14;
          data[idx + 3] = Math.round(Math.min(0.055, -val * 0.062) * 255);
        }
      }
    }
    ctx.putImageData(img, 0, 0);
    const url = canvas.toDataURL('image/png');
    watchBandTextureCache.set(texture, url);
    return url;
  }

  // Cuir pleine fleur grainé réaliste (tuile toroïdale 128x128 100% seamless)
  const N = 128;
  const canvas = document.createElement('canvas');
  canvas.width = N;
  canvas.height = N;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  let seed = 424242;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Grille primaire de grains de cuir (9x9 cellules -> ~5px par grain à l'échelle nominale)
  const G1 = 9;
  const cell1 = N / G1;
  const pts1X = new Float32Array(G1 * G1);
  const pts1Y = new Float32Array(G1 * G1);
  const cellTone = new Float32Array(G1 * G1);
  for (let gy = 0; gy < G1; gy++) {
    for (let gx = 0; gx < G1; gx++) {
      const i = gy * G1 + gx;
      pts1X[i] = (gx + 0.14 + 0.72 * rand()) * cell1;
      pts1Y[i] = (gy + 0.14 + 0.72 * rand()) * cell1;
      cellTone[i] = (rand() - 0.5) * 0.055;
    }
  }

  // Grille secondaire fine (18x18 cellules -> micro-plis et pores folliculaires du cuir)
  const G2 = 18;
  const cell2 = N / G2;
  const pts2X = new Float32Array(G2 * G2);
  const pts2Y = new Float32Array(G2 * G2);
  const isPore = new Uint8Array(G2 * G2);
  for (let gy = 0; gy < G2; gy++) {
    for (let gx = 0; gx < G2; gx++) {
      const i = gy * G2 + gx;
      pts2X[i] = (gx + 0.16 + 0.68 * rand()) * cell2;
      pts2Y[i] = (gy + 0.16 + 0.68 * rand()) * cell2;
      isPore[i] = rand() < 0.34 ? 1 : 0;
    }
  }

  const heightMap = new Float32Array(N * N);
  const toneMap = new Float32Array(N * N);
  const k = (Math.PI * 2) / N;

  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      // Déformation organique périodique pour courber naturellement les sillons du cuir
      const wx =
        x +
        2.35 * Math.sin(2 * k * y + 0.7) * Math.cos(k * x - 0.4) +
        1.25 * Math.sin(4 * k * y + 3 * k * x + 1.9) +
        0.65 * Math.cos(7 * k * y - 5 * k * x);
      const wy =
        y +
        2.35 * Math.cos(2 * k * x + 1.2) * Math.sin(k * y + 0.8) +
        1.25 * Math.cos(3 * k * x - 4 * k * y + 0.5) +
        0.65 * Math.sin(6 * k * x + 7 * k * y);

      const ux = ((wx % N) + N) % N;
      const uy = ((wy % N) + N) % N;

      // Distance Worley F1 & F2 sur la grille primaire (grains principaux)
      const cx1 = Math.floor(ux / cell1);
      const cy1 = Math.floor(uy / cell1);
      let f1 = 1e9;
      let f2 = 1e9;
      let nearestTone = 0;

      for (let dy = -1; dy <= 1; dy++) {
        const ny = (cy1 + dy + G1) % G1;
        const shiftY = (cy1 + dy - ny) * cell1;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = (cx1 + dx + G1) % G1;
          const shiftX = (cx1 + dx - nx) * cell1;
          const idx = ny * G1 + nx;
          const ddx = pts1X[idx] + shiftX - ux;
          const ddy = pts1Y[idx] + shiftY - uy;
          const d = Math.sqrt(ddx * ddx + ddy * ddy);
          if (d < f1) {
            f2 = f1;
            f1 = d;
            nearestTone = cellTone[idx];
          } else if (d < f2) {
            f2 = d;
          }
        }
      }

      const edge1 = (f2 - f1) / cell1;
      const t1 = Math.min(1, Math.max(0, edge1 / 0.36));
      // Dôme à plateau mat et sillon étroit marqué (profil typique du cuir foulonné)
      const dome1 = 1 - Math.pow(1 - t1, 2.7);

      // Distance Worley sur la grille secondaire (sous-grain + micro-pores)
      const cx2 = Math.floor(ux / cell2);
      const cy2 = Math.floor(uy / cell2);
      let sf1 = 1e9;
      let sf2 = 1e9;
      let nearestPore = 0;

      for (let dy = -1; dy <= 1; dy++) {
        const ny = (cy2 + dy + G2) % G2;
        const shiftY = (cy2 + dy - ny) * cell2;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = (cx2 + dx + G2) % G2;
          const shiftX = (cx2 + dx - nx) * cell2;
          const idx = ny * G2 + nx;
          const ddx = pts2X[idx] + shiftX - ux;
          const ddy = pts2Y[idx] + shiftY - uy;
          const d = Math.sqrt(ddx * ddx + ddy * ddy);
          if (d < sf1) {
            sf2 = sf1;
            sf1 = d;
            nearestPore = isPore[idx];
          } else if (d < sf2) {
            sf2 = d;
          }
        }
      }

      const edge2 = (sf2 - sf1) / cell2;
      const t2 = Math.min(1, Math.max(0, edge2 / 0.42));
      const dome2 = 1 - Math.pow(1 - t2, 2.1);

      const poreNorm = sf1 / cell2;
      const poreDip = nearestPore && poreNorm < 0.16 ? (1 - poreNorm / 0.16) * 0.28 : 0;
      const microRough = (rand() - 0.5) * 0.04;

      heightMap[y * N + x] = Math.max(0, Math.min(1, dome1 * 0.8 + dome2 * 0.2 - poreDip + microRough));
      toneMap[y * N + x] = nearestTone;
    }
  }

  // Éclairage diffus mat par différences finies sur la carte de hauteur + occlusion des sillons
  const img = ctx.createImageData(N, N);
  const data = img.data;
  const lx = -0.58;
  const ly = -0.81;

  for (let y = 0; y < N; y++) {
    const ym = (y - 1 + N) % N;
    const yp = (y + 1) % N;
    for (let x = 0; x < N; x++) {
      const xm = (x - 1 + N) % N;
      const xp = (x + 1) % N;
      const h = heightMap[y * N + x];
      const dhx = heightMap[y * N + xp] - heightMap[y * N + xm];
      const dhy = heightMap[yp * N + x] - heightMap[ym * N + x];

      // Lumière diffuse rasante haut-gauche (aucune composante spéculaire brillante)
      const diffuseSlope = -(dhx * lx + dhy * ly);
      // Occlusion ambiante concentrée dans les sillons profonds entre les grains
      const creviceAo = Math.pow(1 - h, 1.85);

      const shade = diffuseSlope * 0.22 - creviceAo * 0.36 + toneMap[y * N + x];
      const idx = (y * N + x) * 4;

      if (shade >= 0) {
        // Crête mate très douce (plafonnée à ~11% d'opacité pour conserver un cuir 100% mat)
        data[idx] = 255;
        data[idx + 1] = 249;
        data[idx + 2] = 242;
        data[idx + 3] = Math.round(Math.min(0.115, shade) * 255);
      } else {
        // Sillon organique sombre du cuir foulonné
        data[idx] = 10;
        data[idx + 1] = 6;
        data[idx + 2] = 4;
        data[idx + 3] = Math.round(Math.min(0.4, -shade) * 255);
      }
    }
  }

  ctx.putImageData(img, 0, 0);
  const url = canvas.toDataURL('image/png');
  watchBandTextureCache.set(texture, url);
  return url;
}

export interface DeviceEffectiveDimensions {
  radiusPercent: number;
  bodyPercent: number;
  borderPercent: number;
  effectiveBorderRadius: number;
  effectiveBodyThickness: number;
  effectiveScreenBorderWidth: number;
  effectiveBezelBorderRadius: number;
  effectiveInnerBorderRadius: number;
  scale: number;
}

/**
 * Calcule les dimensions et rayons effectifs du boîtier et des bordures
 * en proportion de la taille du device (largeur), évitant la limitation en pixels fixes.
 */
export function getDeviceEffectiveDimensions(element: {
  width: number;
  height?: number;
  deviceType?: DeviceModelType;
  borderRadius?: number;
  borderRadiusPercent?: number;
  bodyThickness?: number;
  bodyThicknessPercent?: number;
  screenBorderWidth?: number;
  screenBorderWidthPercent?: number;
}): DeviceEffectiveDimensions {
  const baseWidth = element.deviceType === 'pixel-tab' ? 500 : 260;
  const currentWidth = Math.max(30, element.width || baseWidth);

  // 1. Rayon d'arrondi du boîtier (% de la largeur)
  let radiusPercent: number;
  if (element.borderRadiusPercent !== undefined) {
    radiusPercent = element.borderRadiusPercent;
  } else if (element.borderRadius !== undefined) {
    // Si la valeur est > 25, il s'agit d'une ancienne valeur en pixels calibrée sur baseWidth
    radiusPercent = element.borderRadius > 25
      ? (element.borderRadius / baseWidth) * 100
      : element.borderRadius;
  } else {
    radiusPercent = element.deviceType === 'iphone-pro-max' ? 16.6
      : element.deviceType === 'samsung-galaxy' ? 8.5
      : element.deviceType === 'pixel-tab' ? 5.2
      : 13.85; // pixel-10 (~36px sur 260px)
  }

  // 2. Épaisseur du châssis extérieur (% de la largeur)
  let bodyPercent: number;
  if (element.bodyThicknessPercent !== undefined) {
    bodyPercent = element.bodyThicknessPercent;
  } else if (element.bodyThickness !== undefined) {
    // Si la valeur est exprimée à l'échelle de base (ex: 10px -> 3.85%)
    bodyPercent = (element.bodyThickness / baseWidth) * 100;
  } else {
    bodyPercent = element.deviceType === 'pixel-tab' ? 2.8 : 3.85; // ~10px sur 260px
  }

  // 3. Bordure d'écran / Bezel intérieur (% de la largeur)
  let borderPercent: number;
  if (element.screenBorderWidthPercent !== undefined) {
    borderPercent = element.screenBorderWidthPercent;
  } else if (element.screenBorderWidth !== undefined) {
    borderPercent = (element.screenBorderWidth / baseWidth) * 100;
  } else {
    borderPercent = element.deviceType === 'pixel-tab' ? 1.2 : 1.54; // ~4px sur 260px
  }

  // Dimensions effectives en pixels proportionnelles à la largeur actuelle
  const effectiveBorderRadius = Math.max(0, Math.round((radiusPercent / 100) * currentWidth));
  const effectiveBodyThickness = Math.max(1, Math.round((bodyPercent / 100) * currentWidth));
  const effectiveScreenBorderWidth = Math.max(0, Math.round((borderPercent / 100) * currentWidth));
  const effectiveBezelBorderRadius = Math.max(0, effectiveBorderRadius - effectiveBodyThickness);
  const effectiveInnerBorderRadius = Math.max(0, effectiveBorderRadius - effectiveBodyThickness - effectiveScreenBorderWidth);

  // Facteur d'échelle par rapport à la taille de référence pour les boutons, encoche et icônes
  const scale = currentWidth / baseWidth;

  return {
    radiusPercent,
    bodyPercent,
    borderPercent,
    effectiveBorderRadius,
    effectiveBodyThickness,
    effectiveScreenBorderWidth,
    effectiveBezelBorderRadius,
    effectiveInnerBorderRadius,
    scale
  };
}

/**
 * Calcule la hauteur totale du téléphone pour que la zone d'écran interne
 * respecte exactement le ratio d'aspect de l'image (img.naturalWidth / img.naturalHeight).
 */
export function computeDeviceHeightFromWidth(
  width: number,
  imageRatio: number,
  element: Partial<DeviceElementModel>
): number {
  if (!imageRatio || imageRatio <= 0) {
    return element.height || 565;
  }

  const dims = getDeviceEffectiveDimensions({
    ...element,
    width
  });
  const totalInset = dims.effectiveBodyThickness + dims.effectiveScreenBorderWidth;
  const screenWidth = Math.max(20, width - 2 * totalInset);
  const screenHeight = Math.round(screenWidth / imageRatio);
  return screenHeight + 2 * totalInset;
}

/**
 * Calcule la largeur totale du téléphone pour que la zone d'écran interne
 * respecte exactement le ratio d'aspect de l'image (img.naturalWidth / img.naturalHeight).
 */
export function computeDeviceWidthFromHeight(
  height: number,
  imageRatio: number,
  element: Partial<DeviceElementModel>
): number {
  if (!imageRatio || imageRatio <= 0) {
    return element.width || 260;
  }

  const baseWidth = element.deviceType === 'pixel-tab' ? 500 : 260;
  const dims = getDeviceEffectiveDimensions({
    ...element,
    width: baseWidth
  });

  const k = (dims.bodyPercent + dims.borderPercent) / 100;
  const denom = (1 - 2 * k) / imageRatio + 2 * k;
  if (denom <= 0) {
    return Math.round(height * imageRatio);
  }

  const estimatedWidth = Math.max(40, Math.round(height / denom));
  const refinedDims = getDeviceEffectiveDimensions({
    ...element,
    width: estimatedWidth
  });
  const totalInset = refinedDims.effectiveBodyThickness + refinedDims.effectiveScreenBorderWidth;
  const screenHeight = Math.max(20, height - 2 * totalInset);
  const screenWidth = Math.round(screenHeight * imageRatio);
  return screenWidth + 2 * totalInset;
}

export interface WatchEffectiveDimensions extends DeviceEffectiveDimensions {
  caseWidth: number;
  caseHeight: number;
  strapHeight: number;
  strapWidth: number;
  bandWidthPercent: number;
  bandLengthPercent: number;
  showBand: boolean;
}

/**
 * Calcule la géométrie complète d'une montre connectée (boîtier + cadran + bracelet haut/bas),
 * avec prise en charge continue des arrondis de 0% (carré franc) à 50% (cadran 100% rond).
 */
export function getWatchEffectiveDimensions(element: {
  width: number;
  height?: number;
  watchType?: WatchModelType;
  showBand?: boolean;
  bandWidthPercent?: number;
  bandLengthPercent?: number;
  borderRadius?: number;
  borderRadiusPercent?: number;
  bodyThickness?: number;
  bodyThicknessPercent?: number;
  screenBorderWidth?: number;
  screenBorderWidthPercent?: number;
}): WatchEffectiveDimensions {
  const baseWidth = 210;
  const caseWidth = Math.max(40, element.width || baseWidth);
  const showBand = element.showBand ?? true;

  const defaultBandWidthPct =
    element.watchType === 'pixel-watch'
      ? 52
      : element.watchType === 'galaxy-watch'
      ? 54
      : element.watchType === 'apple-watch-ultra'
      ? 62
      : 58;
  const bandWidthPercent = Math.max(35, Math.min(85, element.bandWidthPercent ?? defaultBandWidthPct));
  const bandLengthPercent = Math.max(10, Math.min(65, element.bandLengthPercent ?? 32));

  const desiredStrapH = showBand ? Math.round((bandLengthPercent / 100) * caseWidth) : 0;
  const totalHeight = Math.max(40, element.height || caseWidth + 2 * desiredStrapH);

  // Garantit que le boîtier conserve une hauteur minimale saine même si la boîte englobante est réduite
  const minCaseH = Math.min(totalHeight, Math.max(36, Math.round(Math.min(caseWidth * 0.55, totalHeight * 0.55))));
  const strapHeight = showBand
    ? Math.max(0, Math.min(desiredStrapH, Math.floor((totalHeight - minCaseH) / 2)))
    : 0;
  const caseHeight = Math.max(36, totalHeight - 2 * strapHeight);
  const caseRefDim = Math.min(caseWidth, caseHeight);

  // 1. Arrondi du boîtier & écran : de 0% (carré) à 50% (rond parfait)
  let radiusPercent: number;
  if (element.borderRadiusPercent !== undefined) {
    radiusPercent = Math.max(0, Math.min(50, element.borderRadiusPercent));
  } else if (element.borderRadius !== undefined) {
    radiusPercent = Math.max(0, Math.min(50, (element.borderRadius / baseWidth) * 100));
  } else {
    radiusPercent =
      element.watchType === 'pixel-watch' || element.watchType === 'galaxy-watch'
        ? 50
        : element.watchType === 'apple-watch-ultra'
        ? 22
        : 24;
  }

  // 2. Épaisseur de la coque / lunette externe (% de la dimension de référence du boîtier)
  let bodyPercent: number;
  if (element.bodyThicknessPercent !== undefined) {
    bodyPercent = element.bodyThicknessPercent;
  } else if (element.bodyThickness !== undefined) {
    bodyPercent = (element.bodyThickness / baseWidth) * 100;
  } else {
    bodyPercent =
      element.watchType === 'pixel-watch'
        ? 2.2
        : element.watchType === 'galaxy-watch'
        ? 4.2
        : element.watchType === 'apple-watch-ultra'
        ? 5.0
        : 3.5;
  }

  // 3. Bordure noire intérieure de la dalle (% de la dimension de référence du boîtier)
  let borderPercent: number;
  if (element.screenBorderWidthPercent !== undefined) {
    borderPercent = element.screenBorderWidthPercent;
  } else if (element.screenBorderWidth !== undefined) {
    borderPercent = (element.screenBorderWidth / baseWidth) * 100;
  } else {
    borderPercent =
      element.watchType === 'pixel-watch'
        ? 3.2
        : element.watchType === 'galaxy-watch'
        ? 2.8
        : element.watchType === 'apple-watch-ultra'
        ? 2.4
        : 2.6;
  }

  const effectiveBorderRadius = Math.max(0, Math.round((radiusPercent / 100) * caseRefDim));
  const effectiveBodyThickness =
    bodyPercent <= 0 ? 0 : Math.max(1, Math.round((bodyPercent / 100) * caseRefDim));
  const effectiveScreenBorderWidth = Math.max(0, Math.round((borderPercent / 100) * caseRefDim));
  const effectiveBezelBorderRadius = Math.max(0, effectiveBorderRadius - effectiveBodyThickness);
  const effectiveInnerBorderRadius = Math.max(
    0,
    effectiveBorderRadius - effectiveBodyThickness - effectiveScreenBorderWidth
  );
  const strapWidth = Math.max(16, Math.round((bandWidthPercent / 100) * caseWidth));
  const scale = caseWidth / baseWidth;

  return {
    radiusPercent,
    bodyPercent,
    borderPercent,
    effectiveBorderRadius,
    effectiveBodyThickness,
    effectiveScreenBorderWidth,
    effectiveBezelBorderRadius,
    effectiveInnerBorderRadius,
    scale,
    caseWidth,
    caseHeight,
    strapHeight,
    strapWidth,
    bandWidthPercent,
    bandLengthPercent,
    showBand
  };
}

/**
 * Calcule la hauteur totale de la montre (boîtier + bracelets) pour que le boîtier soit exactement 1:1 (carré ou rond parfait).
 */
export function computeWatchSquareCaseHeight(
  width: number,
  element: Partial<WatchElementModel>
): number {
  const showBand = element.showBand ?? true;
  const bandLengthPercent = Math.max(10, Math.min(65, element.bandLengthPercent ?? 32));
  const strapH = showBand ? Math.round((bandLengthPercent / 100) * width) : 0;
  return Math.round(width + 2 * strapH);
}

/**
 * Calcule la hauteur totale de la montre (boîtier + bracelets) pour que l'écran interne
 * respecte exactement le ratio d'aspect `imageRatio` (naturalWidth / naturalHeight).
 */
export function computeWatchHeightFromWidth(
  width: number,
  imageRatio: number,
  element: Partial<WatchElementModel>
): number {
  if (!imageRatio || imageRatio <= 0) {
    return element.height || computeWatchSquareCaseHeight(width, element);
  }

  const baseDims = getWatchEffectiveDimensions({
    ...element,
    width,
    height: width * 3
  });
  const totalInset = baseDims.effectiveBodyThickness + baseDims.effectiveScreenBorderWidth;
  const screenWidth = Math.max(20, width - 2 * totalInset);
  const screenHeight = Math.round(screenWidth / imageRatio);
  const caseHeight = screenHeight + 2 * totalInset;
  const showBand = element.showBand ?? true;
  const strapH = showBand ? Math.round((baseDims.bandLengthPercent / 100) * width) : 0;
  return caseHeight + 2 * strapH;
}

