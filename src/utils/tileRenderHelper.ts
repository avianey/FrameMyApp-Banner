/**
 * Utilitaire de rendu sur Canvas 2D pour les motifs d'arrière-plan répétés à l'infini :
 * - 'repeat' : répétition périodique standard
 * - 'mirror' : répétition en miroir alterné (symétrie horizontale sur les colonnes impaires,
 *              verticale sur les lignes impaires, sans aucune couture visible)
 */

import type { BackgroundTileMode } from '../types';

export interface TilePatternCacheEntry {
  canvas: HTMLCanvasElement;
  source: HTMLImageElement;
  src: string;
  tilePxW: number;
  tilePxH: number;
  tileMode: Exclude<BackgroundTileMode, 'none'>;
}

export interface TiledImageRenderOptions {
  ctx: CanvasRenderingContext2D;
  source: HTMLImageElement;
  tileX: number;
  tileY: number;
  tileW: number;
  tileH: number;
  targetWidth: number;
  targetHeight: number;
  tileMode: Exclude<BackgroundTileMode, 'none'>;
  dpr?: number;
  patternCache?: { current: TilePatternCacheEntry | null };
}

const MAX_CANVAS_DIM = 3840;
const MAX_PATTERN_DIM = 2048;

/**
 * Calcule un facteur d'échelle interne optimal pour le canvas de pavage afin de garantir
 * une netteté haute résolution (Retina & exports HD) tout en bornant l'empreinte mémoire.
 */
export function computeTiledCanvasDpr(containerWidth: number, containerHeight: number): number {
  const desired = Math.max(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 2);
  const maxAllowed = Math.min(
    MAX_CANVAS_DIM / Math.max(1, containerWidth),
    MAX_CANVAS_DIM / Math.max(1, containerHeight)
  );
  return Math.max(1, Math.min(desired, maxAllowed));
}

function buildSuperTileCanvas(
  source: HTMLImageElement,
  tilePxW: number,
  tilePxH: number,
  tileMode: Exclude<BackgroundTileMode, 'none'>
): HTMLCanvasElement {
  const periodX = tileMode === 'mirror' ? tilePxW * 2 : tilePxW;
  const periodY = tileMode === 'mirror' ? tilePxH * 2 : tilePxH;

  const canvas = document.createElement('canvas');
  canvas.width = periodX;
  canvas.height = periodY;
  const pCtx = canvas.getContext('2d');
  if (!pCtx) return canvas;

  pCtx.imageSmoothingEnabled = true;
  pCtx.imageSmoothingQuality = 'high';

  // Tuile (0, 0) : orientation normale
  pCtx.drawImage(source, 0, 0, tilePxW, tilePxH);

  if (tileMode === 'mirror') {
    // Tuile (1, 0) : miroir horizontal
    pCtx.save();
    pCtx.translate(tilePxW * 2, 0);
    pCtx.scale(-1, 1);
    pCtx.drawImage(source, 0, 0, tilePxW, tilePxH);
    pCtx.restore();

    // Tuile (0, 1) : miroir vertical
    pCtx.save();
    pCtx.translate(0, tilePxH * 2);
    pCtx.scale(1, -1);
    pCtx.drawImage(source, 0, 0, tilePxW, tilePxH);
    pCtx.restore();

    // Tuile (1, 1) : miroir horizontal + vertical
    pCtx.save();
    pCtx.translate(tilePxW * 2, tilePxH * 2);
    pCtx.scale(-1, -1);
    pCtx.drawImage(source, 0, 0, tilePxW, tilePxH);
    pCtx.restore();
  }

  return canvas;
}

/**
 * Dessine un pavage infini ('repeat' ou 'mirror') sur le contexte Canvas 2D cible.
 * Utilise un super-motif mis en cache avec `createPattern` pour les petites/moyennes tuiles (O(1) fillRect)
 * et un dessin direct des tuiles visibles pour les très grandes tuiles (évite toute allocation mémoire excessive).
 */
export function renderTiledImage({
  ctx,
  source,
  tileX,
  tileY,
  tileW,
  tileH,
  targetWidth,
  targetHeight,
  tileMode,
  dpr = 1,
  patternCache
}: TiledImageRenderOptions): void {
  if (!ctx || !source || !source.complete || source.naturalWidth === 0) {
    return;
  }

  const scale = dpr > 0 ? dpr : 1;
  const canvasW = Math.max(1, Math.round(targetWidth * scale));
  const canvasH = Math.max(1, Math.round(targetHeight * scale));
  const tilePxW = Math.max(2, Math.round(tileW * scale));
  const tilePxH = Math.max(2, Math.round(tileH * scale));
  const offsetPxX = Math.round(tileX * scale);
  const offsetPxY = Math.round(tileY * scale);

  const periodX = tileMode === 'mirror' ? tilePxW * 2 : tilePxW;
  const periodY = tileMode === 'mirror' ? tilePxH * 2 : tilePxH;

  ctx.save();
  ctx.clearRect(0, 0, canvasW, canvasH);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  try {
    if (periodX <= MAX_PATTERN_DIM && periodY <= MAX_PATTERN_DIM) {
      let superTileCanvas: HTMLCanvasElement;
      const cached = patternCache?.current;
      const srcKey = source.currentSrc || source.src;

      if (
        cached &&
        cached.source === source &&
        cached.src === srcKey &&
        cached.tilePxW === tilePxW &&
        cached.tilePxH === tilePxH &&
        cached.tileMode === tileMode
      ) {
        superTileCanvas = cached.canvas;
      } else {
        superTileCanvas = buildSuperTileCanvas(source, tilePxW, tilePxH, tileMode);
        if (patternCache) {
          if (patternCache.current) {
            patternCache.current.canvas.width = 0;
            patternCache.current.canvas.height = 0;
          }
          patternCache.current = {
            canvas: superTileCanvas,
            source,
            src: srcKey,
            tilePxW,
            tilePxH,
            tileMode
          };
        }
      }

      const pattern = ctx.createPattern(superTileCanvas, 'repeat');
      if (pattern) {
        const modX = ((offsetPxX % periodX) + periodX) % periodX;
        const modY = ((offsetPxY % periodY) + periodY) % periodY;
        const originX = modX - periodX;
        const originY = modY - periodY;

        ctx.translate(originX, originY);
        ctx.fillStyle = pattern;
        ctx.fillRect(0, 0, canvasW - originX, canvasH - originY);
      }

      if (!patternCache) {
        superTileCanvas.width = 0;
        superTileCanvas.height = 0;
      }
    } else {
      // Grandes tuiles : itération directe sur les seules tuiles intersectant le viewport
      const startCol = Math.floor(-offsetPxX / tilePxW);
      const endCol = Math.floor((canvasW - 1 - offsetPxX) / tilePxW);
      const startRow = Math.floor(-offsetPxY / tilePxH);
      const endRow = Math.floor((canvasH - 1 - offsetPxY) / tilePxH);

      for (let row = startRow; row <= endRow; row++) {
        const y = offsetPxY + row * tilePxH;
        const flipY = tileMode === 'mirror' && ((row % 2) + 2) % 2 === 1;
        for (let col = startCol; col <= endCol; col++) {
          const x = offsetPxX + col * tilePxW;
          const flipX = tileMode === 'mirror' && ((col % 2) + 2) % 2 === 1;

          if (!flipX && !flipY) {
            ctx.drawImage(source, x, y, tilePxW, tilePxH);
          } else {
            ctx.save();
            ctx.translate(flipX ? x + tilePxW : x, flipY ? y + tilePxH : y);
            ctx.scale(flipX ? -1 : 1, flipY ? -1 : 1);
            ctx.drawImage(source, 0, 0, tilePxW, tilePxH);
            ctx.restore();
          }
        }
      }
    }
  } catch {
    // Ignorer si la source n'est pas encore décodable
  }

  ctx.restore();
}
