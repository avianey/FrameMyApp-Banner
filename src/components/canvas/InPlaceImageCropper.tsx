import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  computeImageCropGeometry,
  clampImageOffset,
  applyRubberBandOffset,
  getMinImageScale
} from '../../utils/imageCropHelper';
import { renderZoomBlur } from '../../utils/zoomBlurHelper';
import {
  renderTiledImage,
  computeTiledCanvasDpr,
  TilePatternCacheEntry
} from '../../utils/tileRenderHelper';
import type { BackgroundTileMode } from '../../types';

export interface InPlaceImageCropperProps {
  containerWidth: number;
  containerHeight: number;
  imageUrl: string;
  imageFit?: 'cover' | 'contain' | 'auto';
  imageTileMode?: BackgroundTileMode;
  imageScale?: number;
  imageOffsetX?: number;
  imageOffsetY?: number;
  imageNaturalWidth?: number;
  imageNaturalHeight?: number;
  isEditing: boolean;
  onUpdate: (updates: {
    imageScale?: number;
    imageOffsetX?: number;
    imageOffsetY?: number;
    imageNaturalWidth?: number;
    imageNaturalHeight?: number;
  }) => void;
  canvasZoom: number;
  borderRadius?: string | number;
  clipPath?: string;
  imageBlur?: number;
  overlayEnable?: boolean;
  overlayColor?: string;
  title?: string;
  onClose?: () => void;
  zoomBlurEnable?: boolean;
  zoomBlurIntensity?: number;
  zoomBlurCenterX?: number;
  zoomBlurCenterY?: number;
  overlayPortalTarget?: HTMLElement | null;
  rotation?: number;
}

export const InPlaceImageCropper: React.FC<InPlaceImageCropperProps> = ({
  containerWidth,
  containerHeight,
  imageUrl,
  imageFit = 'cover',
  imageTileMode = 'none',
  imageScale = 1.0,
  imageOffsetX = 0,
  imageOffsetY = 0,
  imageNaturalWidth,
  imageNaturalHeight,
  isEditing,
  onUpdate,
  onClose,
  canvasZoom = 1.0,
  borderRadius = 0,
  clipPath = 'none',
  imageBlur,
  overlayEnable,
  overlayColor,
  zoomBlurEnable = false,
  zoomBlurIntensity = 25,
  zoomBlurCenterX,
  zoomBlurCenterY,
  overlayPortalTarget,
  rotation = 0
}) => {
  const [natWidth, setNatWidth] = useState<number>(imageNaturalWidth || 0);
  const [natHeight, setNatHeight] = useState<number>(imageNaturalHeight || 0);

  // Local drag and spring state for smooth elastic feedback
  const [isDragging, setIsDragging] = useState(false);
  const [isSpringing, setIsSpringing] = useState(false);
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number }>({ x: imageOffsetX, y: imageOffsetY });
  const dragStartRef = useRef<{ startX: number; startY: number; initX: number; initY: number } | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const tiledCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const patternCacheRef = useRef<TilePatternCacheEntry | null>(null);

  const isTiled = imageTileMode === 'repeat' || imageTileMode === 'mirror';
  const tiledDpr = isTiled ? computeTiledCanvasDpr(containerWidth, containerHeight) : 1;
  const tiledCanvasW = Math.max(1, Math.round(containerWidth * tiledDpr));
  const tiledCanvasH = Math.max(1, Math.round(containerHeight * tiledDpr));

  // Libère le canvas super-tuile en cache lors du démontage
  useEffect(() => {
    return () => {
      if (patternCacheRef.current) {
        patternCacheRef.current.canvas.width = 0;
        patternCacheRef.current.canvas.height = 0;
        patternCacheRef.current = null;
      }
    };
  }, []);

  // Sync natural dimensions if prop changes or on image load / complete
  useEffect(() => {
    if (imageNaturalWidth && imageNaturalHeight) {
      setNatWidth(imageNaturalWidth);
      setNatHeight(imageNaturalHeight);
    } else if (imgRef.current && imgRef.current.complete && imgRef.current.naturalWidth > 0) {
      const nw = imgRef.current.naturalWidth;
      const nh = imgRef.current.naturalHeight;
      setNatWidth(nw);
      setNatHeight(nh);
      onUpdate({ imageNaturalWidth: nw, imageNaturalHeight: nh });
    }
  }, [imageNaturalWidth, imageNaturalHeight, imageUrl, onUpdate]);

  // Synchronise le dragOffset lorsque imageOffsetX/Y change depuis l'extérieur (hors drag)
  useEffect(() => {
    if (!isDragging) {
      setDragOffset({ x: imageOffsetX, y: imageOffsetY });
    }
  }, [imageOffsetX, imageOffsetY, isDragging]);

  // Si on quitte le mode édition pendant un déplacement, persister immédiatement les coordonnées
  useEffect(() => {
    if (!isEditing && isDragging) {
      setIsDragging(false);
      onUpdate({ imageOffsetX: dragOffset.x, imageOffsetY: dragOffset.y });
    }
  }, [isEditing, isDragging, dragOffset, onUpdate]);

  // Résolution synchrone prioritaire des dimensions naturelles pour garantir un ratio 100% fidèle dès le 1er rendu
  const effectiveNatW =
    (imageNaturalWidth && imageNaturalWidth > 0 ? imageNaturalWidth : 0) ||
    (imgRef.current && imgRef.current.naturalWidth > 0 ? imgRef.current.naturalWidth : 0) ||
    natWidth;

  const effectiveNatH =
    (imageNaturalHeight && imageNaturalHeight > 0 ? imageNaturalHeight : 0) ||
    (imgRef.current && imgRef.current.naturalHeight > 0 ? imgRef.current.naturalHeight : 0) ||
    natHeight;

  const minAllowedScale = getMinImageScale(imageFit, imageTileMode);
  const currentScale = Math.max(minAllowedScale, imageScale);

  // Calcul géométrique avec préservation stricte du ratio d'aspect
  const geom = computeImageCropGeometry(
    containerWidth,
    containerHeight,
    effectiveNatW,
    effectiveNatH,
    currentScale,
    dragOffset.x,
    dragOffset.y,
    imageFit,
    imageTileMode
  );

  const imgLeft = geom.centerLeft + dragOffset.x;
  const imgTop = geom.centerTop + dragOffset.y;

  const effectiveCenterX = zoomBlurCenterX ?? containerWidth / 2;
  const effectiveCenterY = zoomBlurCenterY ?? containerHeight / 2;

  const drawTiledImage = useCallback(() => {
    if (!isTiled || !tiledCanvasRef.current) return;
    const canvas = tiledCanvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const img = imgRef.current;
    if (!img || !img.complete || img.naturalWidth === 0) return;

    renderTiledImage({
      ctx,
      source: img,
      tileX: imgLeft,
      tileY: imgTop,
      tileW: geom.renderW,
      tileH: geom.renderH,
      targetWidth: containerWidth,
      targetHeight: containerHeight,
      tileMode: imageTileMode as Exclude<BackgroundTileMode, 'none'>,
      dpr: tiledDpr,
      patternCache: patternCacheRef
    });
  }, [
    isTiled,
    imageTileMode,
    imageUrl,
    imgLeft,
    imgTop,
    geom.renderW,
    geom.renderH,
    containerWidth,
    containerHeight,
    tiledDpr
  ]);

  useEffect(() => {
    drawTiledImage();
  }, [drawTiledImage]);

  const drawZoomBlur = useCallback(() => {
    if (!zoomBlurEnable || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const img = imgRef.current;
    if (!img || !img.complete || img.naturalWidth === 0) return;

    if (isTiled) {
      const offscreen = document.createElement('canvas');
      offscreen.width = Math.max(1, Math.round(containerWidth));
      offscreen.height = Math.max(1, Math.round(containerHeight));
      const offCtx = offscreen.getContext('2d');
      if (offCtx) {
        renderTiledImage({
          ctx: offCtx,
          source: img,
          tileX: imgLeft,
          tileY: imgTop,
          tileW: geom.renderW,
          tileH: geom.renderH,
          targetWidth: containerWidth,
          targetHeight: containerHeight,
          tileMode: imageTileMode as Exclude<BackgroundTileMode, 'none'>,
          dpr: 1
        });

        renderZoomBlur({
          ctx,
          source: offscreen,
          sourceX: 0,
          sourceY: 0,
          sourceW: containerWidth,
          sourceH: containerHeight,
          centerX: effectiveCenterX,
          centerY: effectiveCenterY,
          intensity: zoomBlurIntensity,
          gaussianBlur: imageBlur && imageBlur > 0 ? imageBlur : 0,
          targetWidth: containerWidth,
          targetHeight: containerHeight
        });
      }
      offscreen.width = 0;
      offscreen.height = 0;
      return;
    }

    renderZoomBlur({
      ctx,
      source: img,
      sourceX: imgLeft,
      sourceY: imgTop,
      sourceW: geom.renderW,
      sourceH: geom.renderH,
      centerX: effectiveCenterX,
      centerY: effectiveCenterY,
      intensity: zoomBlurIntensity,
      gaussianBlur: imageBlur && imageBlur > 0 ? imageBlur : 0,
      targetWidth: containerWidth,
      targetHeight: containerHeight
    });
  }, [
    zoomBlurEnable,
    isTiled,
    imageTileMode,
    imageUrl,
    effectiveCenterX,
    effectiveCenterY,
    zoomBlurIntensity,
    imageBlur,
    imgLeft,
    imgTop,
    geom.renderW,
    geom.renderH,
    containerWidth,
    containerHeight
  ]);

  useEffect(() => {
    drawZoomBlur();
  }, [drawZoomBlur]);

  const handleImageLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const nw = e.currentTarget.naturalWidth;
    const nh = e.currentTarget.naturalHeight;
    if (nw > 0 && nh > 0) {
      if (nw !== natWidth || nh !== natHeight) {
        setNatWidth(nw);
        setNatHeight(nh);
      }
      if (imageNaturalWidth !== nw || imageNaturalHeight !== nh) {
        onUpdate({ imageNaturalWidth: nw, imageNaturalHeight: nh });
      }
    }
    if (isTiled) {
      drawTiledImage();
    }
    if (zoomBlurEnable) {
      setTimeout(drawZoomBlur, 10);
    }
  };

  // Pointer down : démarre le déplacement de l'image
  const handlePointerDown = (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
    setIsSpringing(false);
    dragStartRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      initX: dragOffset.x,
      initY: dragOffset.y
    };
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  };

  const projectRotatedDelta = useCallback(
    (screenDx: number, screenDy: number) => {
      const dxZoom = screenDx / canvasZoom;
      const dyZoom = screenDy / canvasZoom;
      if (!rotation) return { dx: dxZoom, dy: dyZoom };
      const rad = (-rotation * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      return {
        dx: dxZoom * cos - dyZoom * sin,
        dy: dxZoom * sin + dyZoom * cos
      };
    },
    [canvasZoom, rotation]
  );

  // Fermeture par touche Escape en mode édition
  useEffect(() => {
    if (!isEditing || !onClose) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isEditing, onClose]);

  // Pointer move : applique la résistance élastique si l'utilisateur tire au-delà des limites
  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isDragging || !dragStartRef.current) return;
    const { dx, dy } = projectRotatedDelta(
      e.clientX - dragStartRef.current.startX,
      e.clientY - dragStartRef.current.startY
    );

    const rawX = dragStartRef.current.initX + dx;
    const rawY = dragStartRef.current.initY + dy;

    // Déformation élastique en direct
    const { displayOffsetX, displayOffsetY } = applyRubberBandOffset(
      rawX,
      rawY,
      geom.maxOffsetX,
      geom.maxOffsetY,
      0.25
    );

    setDragOffset({ x: displayOffsetX, y: displayOffsetY });
  };

  // Pointer up : déclenche le retour élastique vers le bord strict et sauvegarde
  const handlePointerUp = (e: React.PointerEvent) => {
    if (!isDragging || !dragStartRef.current) return;
    setIsDragging(false);
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId);
    } catch {}

    const { dx, dy } = projectRotatedDelta(
      e.clientX - dragStartRef.current.startX,
      e.clientY - dragStartRef.current.startY
    );
    const rawX = dragStartRef.current.initX + dx;
    const rawY = dragStartRef.current.initY + dy;

    // Bornage strict sur les bords du conteneur
    const clamped = clampImageOffset(rawX, rawY, geom.maxOffsetX, geom.maxOffsetY);

    // Déclenche l'animation de retour élastique si l'image dépassait
    if (dragOffset.x !== clamped.offsetX || dragOffset.y !== clamped.offsetY) {
      setIsSpringing(true);
      setDragOffset({ x: clamped.offsetX, y: clamped.offsetY });
      setTimeout(() => setIsSpringing(false), 300);
    } else {
      setDragOffset({ x: clamped.offsetX, y: clamped.offsetY });
    }

    dragStartRef.current = null;
    onUpdate({ imageOffsetX: clamped.offsetX, imageOffsetY: clamped.offsetY });
  };

  const cropperRef = useRef<HTMLDivElement>(null);

  // Écouteur molette natif non-passif pour interdire le zoom de la scène et zoomer avec le curseur comme point fixe invariant
  useEffect(() => {
    if (!isEditing) return;
    const el = cropperRef.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();

      const rect = el.getBoundingClientRect();
      const localCursorX = (e.clientX - rect.left) / canvasZoom;
      const localCursorY = (e.clientY - rect.top) / canvasZoom;

      const safeNatW = effectiveNatW > 0 ? effectiveNatW : containerWidth;
      const safeNatH = effectiveNatH > 0 ? effectiveNatH : containerHeight;

      let baseScale: number;
      if (imageFit === 'contain') {
        baseScale = Math.min(containerWidth / safeNatW, containerHeight / safeNatH);
      } else {
        baseScale = Math.max(containerWidth / safeNatW, containerHeight / safeNatH);
      }
      const baseW = safeNatW * baseScale;
      const baseH = safeNatH * baseScale;

      const minScale = getMinImageScale(imageFit, imageTileMode);
      const currentEffectiveScale = Math.max(minScale, imageScale);
      const currentRenderW = baseW * currentEffectiveScale;
      const currentRenderH = baseH * currentEffectiveScale;
      const currentCenterLeft = (containerWidth - currentRenderW) / 2;
      const currentCenterTop = (containerHeight - currentRenderH) / 2;
      const currentImgLeft = currentCenterLeft + dragOffset.x;
      const currentImgTop = currentCenterTop + dragOffset.y;

      // Fraction de position du curseur sur l'image courante (point fixe)
      const fractionX = currentRenderW > 0 ? (localCursorX - currentImgLeft) / currentRenderW : 0.5;
      const fractionY = currentRenderH > 0 ? (localCursorY - currentImgTop) / currentRenderH : 0.5;

      // Facteur de zoom (arrondi au millième pour éviter tout blocage sur les faibles zooms en mode répété)
      const zoomFactor = e.deltaY < 0 ? 1.08 : 0.92;
      const nextScale = Math.round(Math.max(minScale, Math.min(5.0, currentEffectiveScale * zoomFactor)) * 1000) / 1000;

      // Nouvelle taille de rendu
      const newRenderW = baseW * nextScale;
      const newRenderH = baseH * nextScale;
      const newCenterLeft = (containerWidth - newRenderW) / 2;
      const newCenterTop = (containerHeight - newRenderH) / 2;

      // Pour que le point sous la souris reste invariant :
      const targetImgLeft = localCursorX - fractionX * newRenderW;
      const targetImgTop = localCursorY - fractionY * newRenderH;

      const targetOffsetX = targetImgLeft - newCenterLeft;
      const targetOffsetY = targetImgTop - newCenterTop;

      // Bornage strict uniquement en mode cover non répété
      const maxOffsetX = !isTiled && imageFit === 'cover' ? Math.max(0, (newRenderW - containerWidth) / 2) : Infinity;
      const maxOffsetY = !isTiled && imageFit === 'cover' ? Math.max(0, (newRenderH - containerHeight) / 2) : Infinity;

      const clamped = clampImageOffset(targetOffsetX, targetOffsetY, maxOffsetX, maxOffsetY);

      // Si le bord a été réajusté pour éviter un trou, retour élastique fluide
      if (clamped.offsetX !== targetOffsetX || clamped.offsetY !== targetOffsetY || (!isTiled && nextScale === minScale)) {
        setIsSpringing(true);
        setDragOffset({ x: clamped.offsetX, y: clamped.offsetY });
        setTimeout(() => setIsSpringing(false), 250);
      } else {
        setDragOffset({ x: clamped.offsetX, y: clamped.offsetY });
      }

      onUpdate({
        imageScale: nextScale,
        imageOffsetX: clamped.offsetX,
        imageOffsetY: clamped.offsetY
      });
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', onWheel);
    };
  }, [isEditing, canvasZoom, containerWidth, containerHeight, effectiveNatW, effectiveNatH, imageFit, imageTileMode, isTiled, imageScale, dragOffset, onUpdate]);

  return (
    <div
      className="absolute inset-0 w-full h-full overflow-hidden"
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        width: '100%',
        height: '100%',
        borderRadius: typeof borderRadius === 'number' ? `${borderRadius}px` : borderRadius,
        clipPath
      }}
    >
      {/* Élément d'image rendu avec positionnement absolu (masqué si pavage ou flou cinétique actif) */}
      <img
        ref={imgRef}
        src={imageUrl}
        alt=""
        draggable={false}
        crossOrigin="anonymous"
        onLoad={handleImageLoad}
        data-image-blur={imageBlur && imageBlur > 0 ? imageBlur : undefined}
        className={zoomBlurEnable || isTiled ? 'hidden' : 'absolute max-w-none max-h-none select-none pointer-events-none'}
        style={
          !zoomBlurEnable && !isTiled
            ? {
                width: `${geom.renderW}px`,
                height: `${geom.renderH}px`,
                maxWidth: 'none',
                maxHeight: 'none',
                left: `${imgLeft}px`,
                top: `${imgTop}px`,
                objectFit: imageFit === 'contain' ? 'contain' : 'cover',
                filter: imageBlur && imageBlur > 0 ? `blur(${imageBlur}px)` : undefined,
                transform: imageBlur && imageBlur > 0 ? 'scale(1.04)' : undefined,
                transition: isSpringing ? 'all 0.3s cubic-bezier(0.25, 1, 0.5, 1)' : 'none'
              }
            : undefined
        }
      />

      {/* Rendu du motif répété (repeat / mirror) sur Canvas haute résolution */}
      {isTiled && (!zoomBlurEnable || isEditing) && (
        <canvas
          ref={tiledCanvasRef}
          data-canvas-id="background-tiled"
          data-tile-mode={imageTileMode}
          width={tiledCanvasW}
          height={tiledCanvasH}
          className={`absolute inset-0 w-full h-full select-none pointer-events-none ${
            zoomBlurEnable ? 'opacity-40 z-[1]' : ''
          }`}
          style={{
            width: '100%',
            height: '100%',
            filter: !zoomBlurEnable && imageBlur && imageBlur > 0 ? `blur(${imageBlur}px)` : undefined,
            transform: !zoomBlurEnable && imageBlur && imageBlur > 0 ? 'scale(1.04)' : undefined
          }}
        />
      )}

      {/* Rendu dynamique du flou de zoom cinétique sur Canvas (compatible html-to-image) */}
      {zoomBlurEnable && (
        <canvas
          ref={canvasRef}
          data-canvas-id="background-zoom-blur"
          data-zoom-blur="true"
          data-zoom-intensity={zoomBlurIntensity}
          data-zoom-cx={effectiveCenterX}
          data-zoom-cy={effectiveCenterY}
          data-source-x={imgLeft}
          data-source-y={imgTop}
          data-source-w={geom.renderW}
          data-source-h={geom.renderH}
          data-gaussian-blur={imageBlur && imageBlur > 0 ? imageBlur : 0}
          width={containerWidth}
          height={containerHeight}
          className="absolute inset-0 w-full h-full select-none pointer-events-none"
          style={{
            width: '100%',
            height: '100%'
          }}
        />
      )}

      {/* Lors du recadrage interactif avec flou cinétique activé (mode non répété), afficher l'image semi-transparente pour le calage visuel */}
      {isEditing && zoomBlurEnable && !isTiled && (
        <img
          src={imageUrl}
          alt=""
          draggable={false}
          className="absolute max-w-none max-h-none select-none pointer-events-none opacity-40"
          style={{
            width: `${geom.renderW}px`,
            height: `${geom.renderH}px`,
            left: `${imgLeft}px`,
            top: `${imgTop}px`,
            objectFit: imageFit === 'contain' ? 'contain' : 'cover'
          }}
        />
      )}

      {/* Voile de couleur de premier plan (Foreground) superposé uniquement sur l'image */}
      {overlayEnable && (
        <div
          className="absolute inset-0 pointer-events-none"
          style={{ backgroundColor: overlayColor || '#FFFFFF11' }}
        />
      )}

      {/* Mode interactif d'ajustement (in-place ou rendu via Portal au-dessus des éléments) */}
      {(() => {
        if (!isEditing) return null;

        const cropperOverlay = (
          <div
            ref={cropperRef}
            data-testid="in-place-image-cropper-overlay"
            className={`absolute inset-0 z-30 touch-none select-none transition-colors border-2 border-indigo-500/80 ${
              isDragging ? 'cursor-grabbing bg-indigo-500/10' : 'cursor-grab bg-indigo-500/5 hover:bg-indigo-500/10'
            }`}
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              width: '100%',
              height: '100%',
              borderRadius: typeof borderRadius === 'number' ? `${borderRadius}px` : borderRadius
            }}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
          />
        );

        return overlayPortalTarget ? createPortal(cropperOverlay, overlayPortalTarget) : cropperOverlay;
      })()}
    </div>
  );
};
