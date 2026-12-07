/**
 * Helper de calcul géométrique et d'amortissement élastique pour l'ajustement (Crop / Pan & Zoom)
 * d'images en mode "Remplir" (Cover), "Ajuster" (Contain) ou en répétition infinie (Repeat / Mirror)
 * dans un conteneur (Arrière-plan de scène ou Forme).
 */

import type { BackgroundTileMode } from '../types';

export interface ImageCropGeometry {
  baseW: number;
  baseH: number;
  renderW: number;
  renderH: number;
  centerLeft: number;
  centerTop: number;
  maxOffsetX: number;
  maxOffsetY: number;
  currentLeft: number;
  currentTop: number;
}

/**
 * Retourne le facteur de zoom minimal autorisé selon le mode d'ajustement et le mode de répétition.
 * En mode répétition ('repeat' | 'mirror'), le motif couvre infiniment la scène : aucune contrainte cover.
 */
export function getMinImageScale(
  imageFit: 'cover' | 'contain' | 'auto' = 'cover',
  imageTileMode: BackgroundTileMode = 'none'
): number {
  if (imageTileMode === 'repeat' || imageTileMode === 'mirror') {
    return 0.01;
  }
  return imageFit === 'cover' ? 1.0 : 0.1;
}

/**
 * Calcule la géométrie d'affichage de l'image dans un conteneur donné.
 */
export function computeImageCropGeometry(
  containerW: number,
  containerH: number,
  naturalW: number,
  naturalH: number,
  imageScale: number = 1.0,
  imageOffsetX: number = 0,
  imageOffsetY: number = 0,
  imageFit: 'cover' | 'contain' | 'auto' = 'cover',
  imageTileMode: BackgroundTileMode = 'none'
): ImageCropGeometry {
  const safeNatW = naturalW > 0 ? naturalW : containerW;
  const safeNatH = naturalH > 0 ? naturalH : containerH;
  const isTiled = imageTileMode === 'repeat' || imageTileMode === 'mirror';

  let baseScale: number;
  if (imageFit === 'contain') {
    baseScale = Math.min(containerW / safeNatW, containerH / safeNatH);
  } else {
    // Mode 'cover' (Remplir 100%)
    baseScale = Math.max(containerW / safeNatW, containerH / safeNatH);
  }

  // En mode cover non répété, le zoom ne peut jamais descendre sous 1.0 (doit toujours recouvrir le conteneur).
  // En mode repeat/mirror, le motif couvre l'infini : on peut dézoomer librement jusqu'à 1%.
  const minScale = getMinImageScale(imageFit, imageTileMode);
  const effectiveZoom = Math.max(minScale, imageScale);

  const baseW = safeNatW * baseScale;
  const baseH = safeNatH * baseScale;

  // En mode cover non répété, arrondir au supérieur garantit qu'aucun écart sub-pixel n'apparaît sur les bords.
  // En mode répété, borne minimale de 2px par tuile pour garantir un pavage propre sans boucle dégénérée.
  const renderW = isTiled
    ? Math.max(2, Math.round(baseW * effectiveZoom))
    : imageFit === 'cover'
      ? Math.ceil(baseW * effectiveZoom)
      : Math.round(baseW * effectiveZoom);
  const renderH = isTiled
    ? Math.max(2, Math.round(baseH * effectiveZoom))
    : imageFit === 'cover'
      ? Math.ceil(baseH * effectiveZoom)
      : Math.round(baseH * effectiveZoom);

  // Position centrée par défaut
  const centerLeft = (containerW - renderW) / 2;
  const centerTop = (containerH - renderH) / 2;

  // En mode cover non répété, les limites de décalage strictes pour qu'aucun bord ne découvre le conteneur :
  // actualLeft doit être entre [containerW - renderW, 0].
  // En mode repeat/mirror, le pavage infini couvre toujours toute la surface : aucune contrainte de déplacement.
  const maxOffsetX = !isTiled && imageFit === 'cover' ? Math.max(0, (renderW - containerW) / 2) : Infinity;
  const maxOffsetY = !isTiled && imageFit === 'cover' ? Math.max(0, (renderH - containerH) / 2) : Infinity;

  const currentLeft = centerLeft + imageOffsetX;
  const currentTop = centerTop + imageOffsetY;

  return {
    baseW,
    baseH,
    renderW,
    renderH,
    centerLeft,
    centerTop,
    maxOffsetX,
    maxOffsetY,
    currentLeft,
    currentTop
  };
}

/**
 * Borne strictement le décalage (offset) pour que l'image recouvre toujours intégralement le conteneur.
 */
export function clampImageOffset(
  offsetX: number,
  offsetY: number,
  maxOffsetX: number,
  maxOffsetY: number
): { offsetX: number; offsetY: number } {
  if (!isFinite(maxOffsetX) || !isFinite(maxOffsetY)) {
    return { offsetX, offsetY };
  }

  return {
    offsetX: Math.max(-maxOffsetX, Math.min(maxOffsetX, offsetX)),
    offsetY: Math.max(-maxOffsetY, Math.min(maxOffsetY, offsetY))
  };
}

/**
 * Calcule l'amortissement élastique (rubber-band) lors du glisser si l'utilisateur tire au-delà du bord.
 */
export function applyRubberBandOffset(
  rawOffsetX: number,
  rawOffsetY: number,
  maxOffsetX: number,
  maxOffsetY: number,
  resistance: number = 0.25
): { displayOffsetX: number; displayOffsetY: number; isOut: boolean } {
  if (!isFinite(maxOffsetX) || !isFinite(maxOffsetY)) {
    return { displayOffsetX: rawOffsetX, displayOffsetY: rawOffsetY, isOut: false };
  }

  let displayOffsetX = rawOffsetX;
  let displayOffsetY = rawOffsetY;
  let isOut = false;

  if (rawOffsetX > maxOffsetX) {
    displayOffsetX = maxOffsetX + (rawOffsetX - maxOffsetX) * resistance;
    isOut = true;
  } else if (rawOffsetX < -maxOffsetX) {
    displayOffsetX = -maxOffsetX + (rawOffsetX - (-maxOffsetX)) * resistance;
    isOut = true;
  }

  if (rawOffsetY > maxOffsetY) {
    displayOffsetY = maxOffsetY + (rawOffsetY - maxOffsetY) * resistance;
    isOut = true;
  } else if (rawOffsetY < -maxOffsetY) {
    displayOffsetY = -maxOffsetY + (rawOffsetY - (-maxOffsetY)) * resistance;
    isOut = true;
  }

  return { displayOffsetX, displayOffsetY, isOut };
}
