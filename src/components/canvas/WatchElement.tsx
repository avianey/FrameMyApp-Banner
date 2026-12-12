import React, { useRef, useState } from 'react';
import { WatchElementModel } from '../../types';
import { useEditor } from '../../context/EditorContext';
import { SelectionHandles } from './SelectionHandles';
import {
  getWatchEffectiveDimensions,
  computeWatchHeightFromWidth,
  computeWatchSquareCaseHeight,
  getBrushedMetalBackground,
  getWatchBandTextureDataUrl
} from '../../utils/deviceHelper';
import { assetManager, isSupportedImageFile, ensureBlobMimeType } from '../../utils/assetManager';
import { resolveAsset } from '../../utils/templateEngine';
import { getCombinedDropShadowFilter } from '../../utils/effectsHelper';
import { computeSnapPosition, emitSnapGuides } from '../../utils/alignment';
import { WATCH_MODEL_PRESETS } from '../../utils/elementFactories';

interface WatchElementProps {
  element: WatchElementModel;
  isSelected: boolean;
  selectionIndex?: number;
  isMultiSelected?: boolean;
}

/**
 * Calcule le retrait horizontal et l'angle tangentiel du bord arrondi du boîtier à une ordonnée `yInCase`
 * afin que les boutons latéraux épousent parfaitement le châssis de carré (0%) jusqu'à rond (50%).
 */
function getCaseRimContact(yInCase: number, caseHeight: number, borderRadius: number): { insetX: number; angleDeg: number } {
  const r = Math.max(0, Math.min(borderRadius, caseHeight / 2));
  if (r <= 1) {
    return { insetX: 0, angleDeg: 0 };
  }
  let dy = 0;
  if (yInCase < r) {
    dy = yInCase - r; // négatif (coin supérieur)
  } else if (yInCase > caseHeight - r) {
    dy = yInCase - (caseHeight - r); // positif (coin inférieur)
  } else {
    return { insetX: 0, angleDeg: 0 };
  }

  const clampedDy = Math.max(-r * 0.96, Math.min(r * 0.96, dy));
  const dx = Math.sqrt(Math.max(0, r * r - clampedDy * clampedDy));
  const insetX = r - dx;
  const angleDeg = (Math.atan2(clampedDy, dx) * 180) / Math.PI;
  return { insetX, angleDeg };
}

/**
 * Construit un tracé SVG de rectangle arrondi (de carré r=0 jusqu'à cercle parfait r=min(w,h)/2).
 */
function buildRoundedRectSvgPath(x: number, y: number, w: number, h: number, r: number): string {
  const sw = Math.max(0.5, w);
  const sh = Math.max(0.5, h);
  const cr = Math.max(0, Math.min(r, sw / 2, sh / 2));
  if (cr <= 0.1) {
    return `M ${x.toFixed(2)} ${y.toFixed(2)} H ${(x + sw).toFixed(2)} V ${(y + sh).toFixed(2)} H ${x.toFixed(2)} Z`;
  }
  const x0 = x.toFixed(2);
  const y0 = y.toFixed(2);
  const x1 = (x + sw).toFixed(2);
  const y1 = (y + sh).toFixed(2);
  const xL = (x + cr).toFixed(2);
  const xR = (x + sw - cr).toFixed(2);
  const yT = (y + cr).toFixed(2);
  const yB = (y + sh - cr).toFixed(2);
  const rr = cr.toFixed(2);
  return `M ${xL} ${y0} H ${xR} A ${rr} ${rr} 0 0 1 ${x1} ${yT} V ${yB} A ${rr} ${rr} 0 0 1 ${xR} ${y1} H ${xL} A ${rr} ${rr} 0 0 1 ${x0} ${yB} V ${yT} A ${rr} ${rr} 0 0 1 ${xL} ${y0} Z`;
}

/**
 * Extrait les composantes RGB ("r, g, b") et alpha (0..1) d'une couleur CSS rgba/rgb/hex.
 */
function parseCssColorToRgbAlpha(color: string, fallbackAlpha = 0.48): { rgb: string; alpha: number } {
  const trimmed = (color || '').trim();
  const rgbaMatch = trimmed.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)$/i);
  if (rgbaMatch) {
    const r = Math.min(255, parseInt(rgbaMatch[1], 10));
    const g = Math.min(255, parseInt(rgbaMatch[2], 10));
    const b = Math.min(255, parseInt(rgbaMatch[3], 10));
    const a = rgbaMatch[4] !== undefined ? Math.max(0, Math.min(1, parseFloat(rgbaMatch[4]))) : 1;
    return { rgb: `${r}, ${g}, ${b}`, alpha: a };
  }
  if (trimmed.startsWith('#')) {
    const hex = trimmed.slice(1);
    if (hex.length === 3 || hex.length === 4) {
      const r = parseInt(hex[0] + hex[0], 16);
      const g = parseInt(hex[1] + hex[1], 16);
      const b = parseInt(hex[2] + hex[2], 16);
      const a = hex.length === 4 ? parseInt(hex[3] + hex[3], 16) / 255 : 1;
      if (!isNaN(r) && !isNaN(g) && !isNaN(b)) {
        return { rgb: `${r}, ${g}, ${b}`, alpha: isNaN(a) ? fallbackAlpha : a };
      }
    } else if (hex.length === 6 || hex.length === 8) {
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1;
      if (!isNaN(r) && !isNaN(g) && !isNaN(b)) {
        return { rgb: `${r}, ${g}, ${b}`, alpha: isNaN(a) ? fallbackAlpha : a };
      }
    }
  }
  return { rgb: '255, 255, 255', alpha: fallbackAlpha };
}

export const WatchElement: React.FC<WatchElementProps> = ({
  element,
  isSelected,
  selectionIndex,
  isMultiSelected
}) => {
  const {
    selectElement,
    updateElement,
    state,
    recordHistory,
    showSnackbar,
    setActivePanel,
    persistAsset,
    loadedBundle
  } = useEditor();
  const nodeRef = useRef<HTMLDivElement>(null);
  const currentZoom = state.zoom || 1;
  const [isDropTarget, setIsDropTarget] = useState(false);
  const dragCounterRef = useRef(0);

  const dims = getWatchEffectiveDimensions(element);
  const {
    radiusPercent,
    effectiveBorderRadius: borderRadius,
    effectiveBodyThickness: bodyThickness,
    effectiveScreenBorderWidth: screenBorderWidth,
    effectiveBezelBorderRadius: bezelBorderRadius,
    effectiveInnerBorderRadius: innerBorderRadius,
    caseWidth,
    caseHeight,
    strapHeight,
    strapWidth,
    showBand,
    scale
  } = dims;

  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current += 1;
    if (e.dataTransfer.types.includes('Files')) {
      setIsDropTarget(true);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'copy';
    if (!isDropTarget) setIsDropTarget(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current -= 1;
    if (dragCounterRef.current <= 0) {
      dragCounterRef.current = 0;
      setIsDropTarget(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current = 0;
    setIsDropTarget(false);

    const files = e.dataTransfer.files;
    if (files && isSupportedImageFile(files[0])) {
      recordHistory();
      const file = ensureBlobMimeType(files[0], files[0].name) as File;
      persistAsset(file).then(({ displayUrl }) => {
        const img = new Image();
        img.onload = () => {
          const imgRatio = img.naturalWidth / img.naturalHeight;
          // Sur cadran rond (>= 45%), on préserve la circularité 1:1 du boîtier ;
          // sur boîtier rectangulaire/squircle avec capture watchOS typique, on adapte la hauteur.
          let nextHeight = element.height;
          if (radiusPercent >= 45) {
            nextHeight = computeWatchSquareCaseHeight(element.width, element);
          } else if (imgRatio >= 0.65 && imgRatio <= 1.25) {
            nextHeight = computeWatchHeightFromWidth(element.width, imgRatio, element);
          }
          updateElement(element.id, {
            screenImageUrl: displayUrl,
            imageAspectRatio: imgRatio,
            height: nextHeight
          });
          selectElement(element.id);
          setActivePanel('watch');
          showSnackbar('Image du cadran enregistrée et appliquée', 'watch');
        };
        img.src = displayUrl;
      });
    }
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    const target = e.target as HTMLElement;
    if (target.closest('.handle-resize') || target.closest('.handle-rotate-anchor')) {
      return;
    }

    e.stopPropagation();

    const isCtrl = e.ctrlKey || e.metaKey;
    if (isCtrl) {
      selectElement(element.id, true);
      return;
    }

    if (!isSelected) {
      selectElement(element.id, false);
    }

    const startX = e.clientX;
    const startY = e.clientY;
    let hasMoved = false;

    const idsToMove = isSelected && isMultiSelected ? state.selectedElementIds : [element.id];

    const initPositions = idsToMove.map(id => {
      const el = state.elements.find(item => item.id === id);
      return { id, x: el?.x || 0, y: el?.y || 0 };
    });

    const onMove = (moveEvent: PointerEvent) => {
      const dx = (moveEvent.clientX - startX) / currentZoom;
      const dy = (moveEvent.clientY - startY) / currentZoom;
      if (!hasMoved && Math.abs(moveEvent.clientX - startX) < 2 && Math.abs(moveEvent.clientY - startY) < 2) {
        return;
      }
      if (!hasMoved) {
        hasMoved = true;
        recordHistory();
      }

      if (idsToMove.length === 1 && !moveEvent.altKey) {
        const pos = initPositions[0];
        const snapped = computeSnapPosition(
          {
            id: element.id,
            x: Math.round(pos.x + dx),
            y: Math.round(pos.y + dy),
            width: element.width,
            height: element.height,
            rotation: element.rotation
          },
          state.elements,
          { width: state.canvasWidth || 800, height: state.canvasHeight || 600 }
        );
        emitSnapGuides(snapped.guides);
        updateElement(element.id, { x: snapped.x, y: snapped.y });
      } else {
        emitSnapGuides(null);
        initPositions.forEach(pos => {
          updateElement(pos.id, {
            x: Math.round(pos.x + dx),
            y: Math.round(pos.y + dy)
          });
        });
      }
    };

    const onUp = () => {
      emitSnapGuides(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Ombre portée & Glow suivant la silhouette composite (bracelet + cornes + boîtier + couronne)
  const silhouetteFilter = getCombinedDropShadowFilter(element.glow, element.shadow);

  const isBrushedMetal = element.brushedMetal ?? true;
  const brushedMetalOpacity = element.brushedMetalOpacity ?? 8;
  const brushedMetalPattern = getBrushedMetalBackground(brushedMetalOpacity);

  const watchType = element.watchType || 'apple-watch';
  const bodyColor = element.bodyColor || '#1d1d1f';
  const bandColor = element.bandColor || '#25282e';
  const bandTexture = element.bandTexture || 'matte';
  const bandTextureUrl = getWatchBandTextureDataUrl(bandTexture);
  const showBandStitching = element.showBandStitching ?? false;
  const bandStitchingColor = element.bandStitchingColor || 'rgba(255, 255, 255, 0.5)';
  const bandCurvatureIntensity = Math.max(0, Math.min(100, element.bandCurvatureIntensity ?? 60));
  const showLugs = element.showLugs ?? (watchType === 'galaxy-watch');
  const showButtons = element.showButtons ?? true;
  const buttonColor = element.buttonColor || '#3a3a3e';
  const showFlare = element.showFlare ?? true;
  const flareMode = element.flareMode || 'glass';
  const flareColor = element.flareColor || 'rgba(255, 255, 255, 0.48)';
  const flareAngle = element.flareAngle ?? (watchType === 'apple-watch' || watchType === 'apple-watch-ultra' ? 180 : 135);
  const flareSpread = element.flareSpread ?? 58;
  const flareThickness = Math.max(2, Math.min(35, element.flareThickness ?? (watchType === 'pixel-watch' ? 13 : 10)));
  const screenBorderColor = element.screenBorderColor || '#000000';

  const displayScreenUrl =
    (element.screenImageUrl ? assetManager.getDisplayUrl(element.screenImageUrl) : undefined) ||
    (element.screenImageUrl && loadedBundle?.assets
      ? resolveAsset(element.screenImageUrl, undefined, loadedBundle.assets)
      : undefined) ||
    element.screenImageUrl;

  const totalScreenInset = bodyThickness + screenBorderWidth;
  const activeScreenWidth = Math.max(10, caseWidth - 2 * totalScreenInset);
  const activeScreenHeight = Math.max(10, caseHeight - 2 * totalScreenInset);

  const [screenNatDims, setScreenNatDims] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const effectiveImgRatio =
    screenNatDims.w && screenNatDims.h
      ? screenNatDims.w / screenNatDims.h
      : element.imageAspectRatio || 1;

  const screenFit = element.screenFit || 'cover';

  let imgRenderW = activeScreenWidth;
  let imgRenderH = activeScreenHeight;
  let imgRenderLeft = 0;
  let imgRenderTop = 0;

  if (screenFit === 'contain') {
    const screenRatio = activeScreenWidth / activeScreenHeight;
    if (effectiveImgRatio > screenRatio) {
      imgRenderW = activeScreenWidth;
      imgRenderH = Math.round(activeScreenWidth / effectiveImgRatio);
      imgRenderLeft = 0;
      imgRenderTop = Math.round((activeScreenHeight - imgRenderH) / 2);
    } else {
      imgRenderH = activeScreenHeight;
      imgRenderW = Math.round(activeScreenHeight * effectiveImgRatio);
      imgRenderTop = 0;
      imgRenderLeft = Math.round((activeScreenWidth - imgRenderW) / 2);
    }
  } else {
    // 'cover' centré horizontalement et verticalement (indispensable pour les cadrans de montres)
    const screenRatio = activeScreenWidth / activeScreenHeight;
    if (effectiveImgRatio > screenRatio) {
      imgRenderH = activeScreenHeight;
      imgRenderW = Math.round(activeScreenHeight * effectiveImgRatio);
      imgRenderTop = 0;
      imgRenderLeft = Math.round((activeScreenWidth - imgRenderW) / 2);
    } else {
      imgRenderW = activeScreenWidth;
      imgRenderH = Math.round(activeScreenWidth / effectiveImgRatio);
      imgRenderLeft = 0;
      imgRenderTop = Math.round((activeScreenHeight - imgRenderH) / 2);
    }
  }

  // Recouvrement du bracelet sous le boîtier pour éviter tout interstice sur cadran rond (50%)
  const strapOverlap = Math.min(
    Math.floor(caseHeight * 0.45),
    Math.max(12, Math.round(borderRadius * 0.62))
  );
  const strapSvgHeight = strapHeight + strapOverlap;
  const strapLeft = Math.round((caseWidth - strapWidth) / 2);

  // Géométrie SVG d'un brin de bracelet mat (plastique soft-touch ou cuir grainé réaliste)
  // s'enroulant autour du poignet sans reflet brillant parasite ni couture bouclée à l'extrémité
  const renderStrapSvg = (position: 'top' | 'bottom') => {
    if (!showBand || strapHeight <= 2) return null;
    const w = strapWidth;
    const h = strapSvgHeight;
    const curveNorm = bandCurvatureIntensity / 100;
    const isLeather = bandTexture === 'leather';

    // Effilement en perspective + horizon courbé simulant le bracelet qui passe derrière le poignet
    const taper = Math.max(1.5, Number((w * (0.022 + 0.052 * curveNorm)).toFixed(2)));
    const cornerR = Math.min(
      Math.round(w * (0.1 + 0.075 * curveNorm)),
      Math.max(3, Math.floor(strapHeight * 0.36))
    );
    const crownDrop = Math.min(
      Math.max(1, Math.floor(strapHeight * 0.2)),
      Math.round(w * 0.06 * curveNorm)
    );

    const stitchInset = Math.max(4, Math.round(w * 0.095));
    const stitchStrokeW = Math.max(1.3, Number((1.9 * scale).toFixed(2)));

    const gradIdCyl = `watch-band-cyl-${element.id}-${position}`;
    const gradIdWristRoll = `watch-band-roll-${element.id}-${position}`;
    const patIdTex = `watch-band-tex-${element.id}-${position}`;
    const clipIdStrap = `watch-band-clip-${element.id}-${position}`;

    const texTileSize = Math.max(24, Math.round((isLeather ? 46 : 40) * scale));

    const outerPath =
      position === 'top'
        ? `M 0 ${h} L ${taper} ${crownDrop + cornerR} Q ${taper} ${crownDrop} ${taper + cornerR} ${crownDrop * 0.35} Q ${w / 2} ${-crownDrop * 0.35} ${w - taper - cornerR} ${crownDrop * 0.35} Q ${w - taper} ${crownDrop} ${w - taper} ${crownDrop + cornerR} L ${w} ${h} Z`
        : `M 0 0 L ${taper} ${h - crownDrop - cornerR} Q ${taper} ${h - crownDrop} ${taper + cornerR} ${h - crownDrop * 0.35} Q ${w / 2} ${h + crownDrop * 0.35} ${w - taper - cornerR} ${h - crownDrop * 0.35} Q ${w - taper} ${h - crownDrop} ${w - taper} ${h - crownDrop - cornerR} L ${w} 0 Z`;

    // Courbe latérale suivant exactement le profil effilé du bracelet (pour filet de cuir et coutures)
    const xOffsetAt = (u: number) => {
      const clamped = Math.max(0, Math.min(1, u));
      const curvePull = Math.pow(clamped, 1.35) * taper;
      const edgePinch = Math.pow(clamped, 2.4) * (cornerR * 0.22 * curveNorm);
      return stitchInset + curvePull + edgePinch;
    };

    const yAtVisibleDist = (d: number) => (position === 'top' ? strapHeight - d : strapOverlap + d);

    // Filets latéraux pressés à chaud (spécifiques au bracelet cuir rembordé, continus le long des bords sans boucler)
    const buildLeatherCreases = () => {
      if (!isLeather) return null;
      const visibleLen = Math.max(6, strapHeight);
      const steps = 10;
      const ptsL: string[] = [];
      const ptsR: string[] = [];
      const startD = -strapOverlap * 0.8;
      const endD = visibleLen - 1;

      for (let i = 0; i <= steps; i++) {
        const d = startD + ((endD - startD) * i) / steps;
        const u = d / visibleLen;
        const xL = xOffsetAt(u);
        const xR = w - xL;
        const y = yAtVisibleDist(d);
        ptsL.push(`${i === 0 ? 'M' : 'L'} ${xL.toFixed(2)} ${y.toFixed(2)}`);
        ptsR.push(`${i === 0 ? 'M' : 'L'} ${xR.toFixed(2)} ${y.toFixed(2)}`);
      }

      const creaseW = Math.max(0.9, Number((1.15 * scale).toFixed(2)));
      return (
        <g clipPath={`url(#${clipIdStrap})`}>
          <path d={ptsL.join(' ')} fill="none" stroke="rgba(0, 0, 0, 0.22)" strokeWidth={creaseW} />
          <path d={ptsR.join(' ')} fill="none" stroke="rgba(0, 0, 0, 0.22)" strokeWidth={creaseW} />
        </g>
      );
    };

    // Génère les points de couture latéraux (gauche et droite uniquement, sans boucler en travers)
    // avec raccourci projectif (foreshortening cos(theta)) et atténuation d'opacité quand le brin tourne vers l'arrière
    const buildSideStitches = () => {
      if (!showBandStitching) return null;
      const visibleLen = Math.max(6, strapHeight);
      const baseStitchLen = Math.max(3.2, 5.4 * scale);
      const baseGapLen = Math.max(2.4, 3.8 * scale);

      const stitches: {
        x1L: number;
        y1: number;
        x2L: number;
        y2: number;
        x1R: number;
        x2R: number;
        opacity: number;
        strokeW: number;
      }[] = [];

      // Démarre sous le boîtier (y compris sur les côtés d'un cadran rond 50%) pour ne laisser aucun vide
      let dist = -strapOverlap * 0.78;
      const maxDist = visibleLen - Math.max(1.5, 2 * scale);

      let guard = 0;
      while (dist < maxDist && guard < 48) {
        guard++;
        const tMid = Math.max(0, Math.min(1, (dist + baseStitchLen * 0.5) / visibleLen));
        const theta = tMid * curveNorm * (Math.PI * 0.45);
        const foreshorten = Math.max(0.18, Math.cos(theta));

        const segLen = baseStitchLen * (1 - 0.65 * curveNorm * tMid * tMid) * Math.max(0.45, foreshorten);
        const gapLen = baseGapLen * Math.max(0.3, foreshorten);

        const dStart = dist;
        const dEnd = Math.min(visibleLen, dist + segLen);

        if (dEnd > -strapOverlap * 0.85 && dEnd - dStart >= 0.9) {
          const u1 = Math.max(-0.85, Math.min(1, dStart / visibleLen));
          const u2 = Math.max(-0.85, Math.min(1, dEnd / visibleLen));

          const x1L = xOffsetAt(u1);
          const x2L = xOffsetAt(u2);
          const x1R = w - x1L;
          const x2R = w - x2L;

          const y1 = yAtVisibleDist(dStart);
          const y2 = yAtVisibleDist(dEnd);

          const horizonFade = 1 - Math.pow(tMid, 1.65) * (0.3 + 0.58 * curveNorm);
          const opacity = Math.max(0.06, Math.min(1, horizonFade));
          const strokeW = Math.max(0.8, stitchStrokeW * (1 - 0.28 * curveNorm * tMid));

          stitches.push({ x1L, y1, x2L, y2, x1R, x2R, opacity, strokeW });
        }

        dist += segLen + gapLen;
      }

      return (
        <g clipPath={`url(#${clipIdStrap})`}>
          {stitches.map((st, idx) => (
            <React.Fragment key={idx}>
              {/* Sillon creux sous le point gauche */}
              <line
                x1={st.x1L}
                y1={st.y1}
                x2={st.x2L}
                y2={st.y2}
                stroke="rgba(0, 0, 0, 0.34)"
                strokeWidth={st.strokeW + 0.7}
                strokeLinecap="round"
                strokeOpacity={st.opacity}
              />
              {/* Fil gauche */}
              <line
                x1={st.x1L}
                y1={st.y1}
                x2={st.x2L}
                y2={st.y2}
                stroke={bandStitchingColor}
                strokeWidth={st.strokeW}
                strokeLinecap="round"
                strokeOpacity={st.opacity}
              />
              {/* Sillon creux sous le point droit */}
              <line
                x1={st.x1R}
                y1={st.y1}
                x2={st.x2R}
                y2={st.y2}
                stroke="rgba(0, 0, 0, 0.34)"
                strokeWidth={st.strokeW + 0.7}
                strokeLinecap="round"
                strokeOpacity={st.opacity}
              />
              {/* Fil droit */}
              <line
                x1={st.x1R}
                y1={st.y1}
                x2={st.x2R}
                y2={st.y2}
                stroke={bandStitchingColor}
                strokeWidth={st.strokeW}
                strokeLinecap="round"
                strokeOpacity={st.opacity}
              />
            </React.Fragment>
          ))}
        </g>
      );
    };

    // Coordonnées exactes en pixels de la zone visible du bracelet (du bord du boîtier jusqu'à l'horizon du poignet)
    const svgTop = position === 'top' ? 0 : element.height - h;
    const yCaseEdge = position === 'top' ? strapHeight : strapOverlap;
    const yTipEdge = position === 'top' ? 0 : h;

    // Coordonnées locales du boîtier de montre pour projeter une ombre de contact épousant sa forme exacte (rond 50% ou carré 0%)
    const caseLocalX = -strapLeft;
    const caseLocalY = strapHeight - svgTop;
    const caseRx = Math.min(borderRadius, caseWidth / 2, caseHeight / 2);

    // Ombrage 100% MAT (aucune barre blanche spéculaire au milieu du bracelet, atténuation lambertienne douce en bout de poignet)
    const edgeBevelDark = (isLeather ? 0.24 : 0.13 + 0.08 * curveNorm).toFixed(3);
    const leatherGroovePct = Math.min(22, Math.max(6, (stitchInset / Math.max(1, w)) * 100));
    const rollMidDark = (0.07 * curveNorm).toFixed(3);
    const rollDeepDark = (0.21 * curveNorm).toFixed(3);
    const rollHorizonDark = (0.35 * curveNorm).toFixed(3);
    const rollTipDark = (0.44 * curveNorm).toFixed(3);

    return (
      <svg
        width={w}
        height={h}
        viewBox={`0 0 ${w} ${h}`}
        className="absolute pointer-events-none z-0 overflow-visible"
        style={{
          left: `${strapLeft}px`,
          top: `${svgTop}px`
        }}
      >
        <defs>
          <clipPath id={clipIdStrap}>
            <path d={outerPath} />
          </clipPath>

          {/* Texture matière procédurale seamless (plastique soft-touch mat ou cuir pleine fleur grainé) */}
          {bandTextureUrl && (
            <pattern
              id={patIdTex}
              patternUnits="userSpaceOnUse"
              width={texTileSize}
              height={texTileSize}
            >
              <image
                href={bandTextureUrl}
                x="0"
                y="0"
                width={texTileSize}
                height={texTileSize}
                preserveAspectRatio="none"
              />
            </pattern>
          )}

          {/* Profil transversal 100% mat : plat soyeux (plastique mat) ou léger rembordé sellier (cuir) */}
          {isLeather ? (
            <linearGradient id={gradIdCyl} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#000000" stopOpacity={edgeBevelDark} />
              <stop offset={`${(leatherGroovePct * 0.55).toFixed(1)}%`} stopColor="#000000" stopOpacity="0.07" />
              <stop offset={`${leatherGroovePct.toFixed(1)}%`} stopColor="#000000" stopOpacity="0.14" />
              <stop offset={`${(leatherGroovePct + 5.5).toFixed(1)}%`} stopColor="#000000" stopOpacity="0.01" />
              <stop offset="50%" stopColor="#ffffff" stopOpacity="0.022" />
              <stop offset={`${(100 - leatherGroovePct - 5.5).toFixed(1)}%`} stopColor="#000000" stopOpacity="0.01" />
              <stop offset={`${(100 - leatherGroovePct).toFixed(1)}%`} stopColor="#000000" stopOpacity="0.14" />
              <stop offset={`${(100 - leatherGroovePct * 0.55).toFixed(1)}%`} stopColor="#000000" stopOpacity="0.07" />
              <stop offset="100%" stopColor="#000000" stopOpacity={edgeBevelDark} />
            </linearGradient>
          ) : (
            <linearGradient id={gradIdCyl} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#000000" stopOpacity={edgeBevelDark} />
              <stop offset="7%" stopColor="#000000" stopOpacity="0.035" />
              <stop offset="15%" stopColor="#000000" stopOpacity="0" />
              <stop offset="85%" stopColor="#000000" stopOpacity="0" />
              <stop offset="93%" stopColor="#000000" stopOpacity="0.035" />
              <stop offset="100%" stopColor="#000000" stopOpacity={edgeBevelDark} />
            </linearGradient>
          )}

          {/* Enroulement longitudinal MAT autour du poignet (userSpaceOnUse sur la partie visible uniquement, zéro barre blanche) */}
          <linearGradient
            id={gradIdWristRoll}
            gradientUnits="userSpaceOnUse"
            x1="0"
            y1={yCaseEdge}
            x2="0"
            y2={yTipEdge}
          >
            <stop offset="0%" stopColor="#000000" stopOpacity="0" />
            <stop offset="44%" stopColor="#000000" stopOpacity="0" />
            <stop offset="66%" stopColor="#000000" stopOpacity={rollMidDark} />
            <stop offset="83%" stopColor="#000000" stopOpacity={rollDeepDark} />
            <stop offset="94%" stopColor="#000000" stopOpacity={rollHorizonDark} />
            <stop offset="100%" stopColor="#000000" stopOpacity={rollTipDark} />
          </linearGradient>
        </defs>

        {/* 1. Teinte mate de base du bracelet */}
        <path d={outerPath} fill={bandColor} />

        {/* 2. Texture matière (micro-grain plastique mat ou grain foulonné cuir pleine fleur) */}
        {bandTextureUrl && <path d={outerPath} fill={`url(#${patIdTex})`} />}

        {/* 3. Biseau latéral mat / rembordé sellier */}
        <path d={outerPath} fill={`url(#${gradIdCyl})`} />

        {/* 4. Filets latéraux pressés du cuir */}
        {buildLeatherCreases()}

        {/* 5. Coutures latérales suivant le bracelet et fuyant vers l'arrière */}
        {buildSideStitches()}

        {/* 6. Atténuation mate progressive en bout d'enroulement autour du poignet */}
        {curveNorm > 0.005 && <path d={outerPath} fill={`url(#${gradIdWristRoll})`} />}

        {/* 7. Ombre d'occlusion épousant exactement le contour (rond ou carré) du boîtier */}
        <g clipPath={`url(#${clipIdStrap})`}>
          {[
            { expand: 1.5 * scale, opacity: 0.16 },
            { expand: 4 * scale, opacity: 0.11 },
            { expand: 8 * scale, opacity: 0.065 },
            { expand: 13 * scale, opacity: 0.03 }
          ].map((layer, idx) => (
            <rect
              key={idx}
              x={caseLocalX - layer.expand}
              y={caseLocalY - layer.expand}
              width={caseWidth + layer.expand * 2}
              height={caseHeight + layer.expand * 2}
              rx={caseRx + layer.expand}
              ry={caseRx + layer.expand}
              fill="#000000"
              fillOpacity={layer.opacity}
            />
          ))}
          {/* Tranche mate fine délimitant proprement la silhouette du bracelet */}
          <path d={outerPath} fill="none" stroke="rgba(0, 0, 0, 0.18)" strokeWidth={1.2} />
        </g>
      </svg>
    );
  };

  // Cornes métalliques (lugs) reliant le boîtier aux épaules du bracelet
  const renderLugsSvg = () => {
    if (!showLugs || !showBand || strapHeight <= 4) return null;
    const lugReach = Math.min(strapHeight * 0.55, Math.max(10, Math.round(22 * scale)));
    const lugOuterXLeft = Math.max(4, strapLeft - Math.round(11 * scale));
    const lugInnerXLeft = strapLeft + Math.round(2 * scale);
    const lugOuterXRight = Math.min(caseWidth - 4, strapLeft + strapWidth + Math.round(11 * scale));
    const lugInnerXRight = strapLeft + strapWidth - Math.round(2 * scale);
    const caseMidYTop = strapHeight + Math.min(caseHeight * 0.35, Math.max(14, borderRadius * 0.72));
    const tipYTop = Math.max(2, strapHeight - lugReach);
    const caseMidYBot = element.height - caseMidYTop;
    const tipYBot = Math.min(element.height - 2, element.height - strapHeight + lugReach);
    const lugTipW = Math.max(3, Math.round(5.5 * scale));

    return (
      <svg
        width={caseWidth}
        height={element.height}
        viewBox={`0 0 ${caseWidth} ${element.height}`}
        className="absolute inset-0 pointer-events-none z-[5]"
      >
        {/* Haut gauche */}
        <path
          d={`M ${lugOuterXLeft} ${caseMidYTop} Q ${lugInnerXLeft - lugTipW} ${strapHeight} ${lugInnerXLeft - lugTipW} ${tipYTop} L ${lugInnerXLeft + 2} ${tipYTop + 2} L ${lugInnerXLeft + 6} ${caseMidYTop} Z`}
          fill={bodyColor}
        />
        {/* Haut droite */}
        <path
          d={`M ${lugOuterXRight} ${caseMidYTop} Q ${lugInnerXRight + lugTipW} ${strapHeight} ${lugInnerXRight + lugTipW} ${tipYTop} L ${lugInnerXRight - 2} ${tipYTop + 2} L ${lugInnerXRight - 6} ${caseMidYTop} Z`}
          fill={bodyColor}
        />
        {/* Bas gauche */}
        <path
          d={`M ${lugOuterXLeft} ${caseMidYBot} Q ${lugInnerXLeft - lugTipW} ${element.height - strapHeight} ${lugInnerXLeft - lugTipW} ${tipYBot} L ${lugInnerXLeft + 2} ${tipYBot - 2} L ${lugInnerXLeft + 6} ${caseMidYBot} Z`}
          fill={bodyColor}
        />
        {/* Bas droite */}
        <path
          d={`M ${lugOuterXRight} ${caseMidYBot} Q ${lugInnerXRight + lugTipW} ${element.height - strapHeight} ${lugInnerXRight + lugTipW} ${tipYBot} L ${lugInnerXRight - 2} ${tipYBot - 2} L ${lugInnerXRight - 6} ${caseMidYBot} Z`}
          fill={bodyColor}
        />
      </svg>
    );
  };

  const presetLabel = WATCH_MODEL_PRESETS.find(p => p.id === watchType)?.label || 'Smartwatch';

  return (
    <div
      ref={nodeRef}
      id={`el-${element.id}`}
      className="absolute touch-none select-none"
      style={{
        position: 'absolute',
        left: `${element.x}px`,
        top: `${element.y}px`,
        width: `${element.width}px`,
        height: `${element.height}px`,
        transform: `rotate(${element.rotation || 0}deg)`
      }}
      onPointerDown={handlePointerDown}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Silhouette composite filtrée pour ombre portée & glow réalistes */}
      <div
        className="relative w-full h-full cursor-move"
        style={{
          filter: silhouetteFilter !== 'none' ? silhouetteFilter : undefined
        }}
      >
        {/* 1. Bracelets supérieur et inférieur */}
        {renderStrapSvg('top')}
        {renderStrapSvg('bottom')}

        {/* 2. Cornes métalliques optionnelles */}
        {renderLugsSvg()}

        {/* 3. Zone centrale du boîtier + boutons physiques */}
        <div
          className="absolute left-0 right-0 z-10"
          style={{
            top: `${strapHeight}px`,
            width: `${caseWidth}px`,
            height: `${caseHeight}px`
          }}
        >
          {/* ================= BOUTONS PHYSIQUES & COURONNES ROTATIVES ================= */}
          {showButtons && (() => {
            const knurlGradient =
              'repeating-linear-gradient(to bottom, rgba(255,255,255,0.28) 0px, rgba(255,255,255,0.28) 1.5px, rgba(0,0,0,0.32) 1.5px, rgba(0,0,0,0.32) 3.5px)';

            if (watchType === 'apple-watch') {
              const crownY = caseHeight * 0.28;
              const crownH = Math.max(14, Math.round(34 * scale));
              const crownW = Math.max(4, Math.round(7.5 * scale));
              const crownContact = getCaseRimContact(crownY, caseHeight, borderRadius);

              const sideY = caseHeight * 0.62;
              const sideH = Math.max(16, Math.round(44 * scale));
              const sideW = Math.max(2, Math.round(3.5 * scale));
              const sideContact = getCaseRimContact(sideY, caseHeight, borderRadius);

              return (
                <>
                  {/* Digital Crown moletée */}
                  <div
                    className="absolute pointer-events-none"
                    style={{
                      right: `${Math.round(crownContact.insetX - crownW + 1)}px`,
                      top: `${Math.round(crownY - crownH / 2)}px`,
                      width: `${crownW}px`,
                      height: `${crownH}px`,
                      backgroundColor: buttonColor,
                      backgroundImage: knurlGradient,
                      borderRadius: `${Math.round(2 * scale)}px ${Math.round(4 * scale)}px ${Math.round(4 * scale)}px ${Math.round(2 * scale)}px`,
                      transform: `rotate(${crownContact.angleDeg.toFixed(1)}deg)`,
                      boxShadow: 'inset -1px 0 1px rgba(255,255,255,0.35), -1px 0 2px rgba(0,0,0,0.45)'
                    }}
                  />
                  {/* Bouton latéral affleurant */}
                  <div
                    className="absolute pointer-events-none"
                    style={{
                      right: `${Math.round(sideContact.insetX - sideW + 1)}px`,
                      top: `${Math.round(sideY - sideH / 2)}px`,
                      width: `${sideW}px`,
                      height: `${sideH}px`,
                      backgroundColor: buttonColor,
                      borderRadius: `0 ${Math.round(2.5 * scale)}px ${Math.round(2.5 * scale)}px 0`,
                      transform: `rotate(${sideContact.angleDeg.toFixed(1)}deg)`,
                      boxShadow: 'inset -1px 0 1px rgba(255,255,255,0.3)'
                    }}
                  />
                </>
              );
            }

            if (watchType === 'apple-watch-ultra') {
              const guardTop = caseHeight * 0.17;
              const guardH = Math.max(36, Math.round(caseHeight * 0.56));
              const guardW = Math.max(4, Math.round(7 * scale));
              const guardContact = getCaseRimContact(caseHeight * 0.45, caseHeight, borderRadius);

              const crownY = caseHeight * 0.31;
              const crownH = Math.max(16, Math.round(38 * scale));
              const crownW = Math.max(5, Math.round(9.5 * scale));

              const actionY = caseHeight * 0.5;
              const actionH = Math.max(16, Math.round(42 * scale));
              const actionW = Math.max(3, Math.round(4.5 * scale));
              const actionContact = getCaseRimContact(actionY, caseHeight, borderRadius);

              return (
                <>
                  {/* Protège-couronne latéral en titane */}
                  <div
                    className="absolute pointer-events-none"
                    style={{
                      right: `${Math.round(guardContact.insetX - guardW + 2)}px`,
                      top: `${Math.round(guardTop)}px`,
                      width: `${guardW}px`,
                      height: `${guardH}px`,
                      backgroundColor: bodyColor,
                      borderRadius: `0 ${Math.round(6 * scale)}px ${Math.round(6 * scale)}px 0`,
                      boxShadow: 'inset -1px 0 2px rgba(255,255,255,0.35)'
                    }}
                  />
                  {/* Digital Crown Ultra */}
                  <div
                    className="absolute pointer-events-none"
                    style={{
                      right: `${Math.round(guardContact.insetX - crownW - 1)}px`,
                      top: `${Math.round(crownY - crownH / 2)}px`,
                      width: `${crownW}px`,
                      height: `${crownH}px`,
                      backgroundColor: buttonColor,
                      backgroundImage: knurlGradient,
                      borderRadius: `0 ${Math.round(4 * scale)}px ${Math.round(4 * scale)}px 0`,
                      boxShadow: 'inset -1px 0 1px rgba(255,255,255,0.4)'
                    }}
                  />
                  {/* Bouton Action à gauche */}
                  <div
                    className="absolute pointer-events-none"
                    style={{
                      left: `${Math.round(actionContact.insetX - actionW + 1)}px`,
                      top: `${Math.round(actionY - actionH / 2)}px`,
                      width: `${actionW}px`,
                      height: `${actionH}px`,
                      backgroundColor: buttonColor,
                      borderRadius: `${Math.round(3 * scale)}px 0 0 ${Math.round(3 * scale)}px`,
                      transform: `rotate(${(-actionContact.angleDeg).toFixed(1)}deg)`,
                      boxShadow: 'inset 1px 0 1px rgba(255,255,255,0.35)'
                    }}
                  />
                </>
              );
            }

            if (watchType === 'pixel-watch') {
              const crownY = caseHeight * 0.5;
              const crownH = Math.max(14, Math.round(30 * scale));
              const crownW = Math.max(4, Math.round(7.5 * scale));
              const crownContact = getCaseRimContact(crownY, caseHeight, borderRadius);

              const upperY = caseHeight * 0.31;
              const upperH = Math.max(10, Math.round(20 * scale));
              const upperW = Math.max(2, Math.round(3 * scale));
              const upperContact = getCaseRimContact(upperY, caseHeight, borderRadius);

              return (
                <>
                  {/* Couronne rotative centrale à 3h */}
                  <div
                    className="absolute pointer-events-none"
                    style={{
                      right: `${Math.round(crownContact.insetX - crownW + 1)}px`,
                      top: `${Math.round(crownY - crownH / 2)}px`,
                      width: `${crownW}px`,
                      height: `${crownH}px`,
                      backgroundColor: buttonColor,
                      backgroundImage: knurlGradient,
                      borderRadius: `0 ${Math.round(4 * scale)}px ${Math.round(4 * scale)}px 0`,
                      boxShadow: 'inset -1px 0 2px rgba(255,255,255,0.5)'
                    }}
                  />
                  {/* Bouton secondaire discret au-dessus de la couronne */}
                  <div
                    className="absolute pointer-events-none"
                    style={{
                      right: `${Math.round(upperContact.insetX - upperW + 1)}px`,
                      top: `${Math.round(upperY - upperH / 2)}px`,
                      width: `${upperW}px`,
                      height: `${upperH}px`,
                      backgroundColor: buttonColor,
                      borderRadius: `0 ${Math.round(2 * scale)}px ${Math.round(2 * scale)}px 0`,
                      transform: `rotate(${upperContact.angleDeg.toFixed(1)}deg)`
                    }}
                  />
                </>
              );
            }

            // Samsung Galaxy Watch : 2 boutons poussoirs latéraux orientés tangentiellement sur la tranche droite
            const topBtnY = caseHeight * 0.29;
            const botBtnY = caseHeight * 0.71;
            const pusherH = Math.max(12, Math.round(28 * scale));
            const pusherW = Math.max(3, Math.round(5 * scale));
            const topContact = getCaseRimContact(topBtnY, caseHeight, borderRadius);
            const botContact = getCaseRimContact(botBtnY, caseHeight, borderRadius);

            return (
              <>
                <div
                  className="absolute pointer-events-none"
                  style={{
                    right: `${Math.round(topContact.insetX - pusherW + 1.5)}px`,
                    top: `${Math.round(topBtnY - pusherH / 2)}px`,
                    width: `${pusherW}px`,
                    height: `${pusherH}px`,
                    backgroundColor: buttonColor,
                    borderRadius: `0 ${Math.round(2.5 * scale)}px ${Math.round(2.5 * scale)}px 0`,
                    transform: `rotate(${topContact.angleDeg.toFixed(1)}deg)`,
                    boxShadow: 'inset -1px 0 1px rgba(255,255,255,0.35)'
                  }}
                />
                <div
                  className="absolute pointer-events-none"
                  style={{
                    right: `${Math.round(botContact.insetX - pusherW + 1.5)}px`,
                    top: `${Math.round(botBtnY - pusherH / 2)}px`,
                    width: `${pusherW}px`,
                    height: `${pusherH}px`,
                    backgroundColor: buttonColor,
                    borderRadius: `0 ${Math.round(2.5 * scale)}px ${Math.round(2.5 * scale)}px 0`,
                    transform: `rotate(${botContact.angleDeg.toFixed(1)}deg)`,
                    boxShadow: 'inset -1px 0 1px rgba(255,255,255,0.35)'
                  }}
                />
              </>
            );
          })()}

          {/* ================= BOÎTIER / COQUE DE LA MONTRE ================= */}
          <div
            className="watch-chassis w-full h-full relative overflow-hidden"
            data-element-type="watch"
            data-border-radius={borderRadius}
            data-width={caseWidth}
            data-height={caseHeight}
            style={{
              backgroundColor: bodyThickness > 0 ? bodyColor : screenBorderColor,
              borderRadius: `${borderRadius}px`,
              padding: `${bodyThickness}px`,
              boxShadow:
                bodyThickness > 0
                  ? 'inset 0 1.5px 2px rgba(255,255,255,0.32), inset 0 -1.5px 2.5px rgba(0,0,0,0.5), 0 2px 6px rgba(0,0,0,0.25)'
                  : '0 2px 6px rgba(0,0,0,0.28)',
              boxSizing: 'border-box'
            }}
          >
            {/* Texture métal brossé optionnelle (uniquement lorsque le boîtier a une épaisseur visible > 0) */}
            {isBrushedMetal && bodyThickness > 0 && (
              <div
                className="absolute inset-0 pointer-events-none z-0"
                style={{
                  backgroundImage: brushedMetalPattern,
                  backgroundRepeat: 'repeat',
                  backgroundSize: '80px 120px'
                }}
              />
            )}

            {/* ================= CRISTAL DE MONTRE : BEZEL + CADRAN + REFLET SUR VERRE ================= */}
            <div
              className="w-full h-full relative z-10 overflow-hidden flex items-center justify-center"
              style={{
                borderRadius: `${bezelBorderRadius}px`,
                backgroundColor: screenBorderColor,
                padding: `${screenBorderWidth}px`,
                boxSizing: 'border-box'
              }}
            >
              {/* ================= CADRAN INTERNE ACTIF (WATCH FACE) ================= */}
              <div
                className="w-full h-full relative overflow-hidden flex items-center justify-center"
                style={{
                  borderRadius: `${innerBorderRadius}px`,
                  backgroundColor: element.screenColor || '#05070a'
                }}
              >
                {element.screenImageUrl ? (
                  <img
                    src={displayScreenUrl}
                    alt="Cadran de montre"
                    className="absolute max-w-none max-h-none select-none pointer-events-none"
                    style={{
                      width: `${imgRenderW}px`,
                      height: `${imgRenderH}px`,
                      left: `${imgRenderLeft}px`,
                      top: `${imgRenderTop}px`
                    }}
                    draggable={false}
                    onLoad={e => {
                      const nw = e.currentTarget.naturalWidth;
                      const nh = e.currentTarget.naturalHeight;
                      if (nw && nh) {
                        setScreenNatDims({ w: nw, h: nh });
                        const imgRatio = nw / nh;
                        if (!element.imageAspectRatio || Math.abs(element.imageAspectRatio - imgRatio) > 0.001) {
                          updateElement(element.id, { imageAspectRatio: imgRatio });
                        }
                      }
                    }}
                  />
                ) : (
                  /* Cadran d'attente horloger par défaut */
                  <div className="w-full h-full flex flex-col items-center justify-center text-center p-3 bg-gradient-to-br from-slate-900 via-indigo-950 to-black text-white/60 select-none">
                    <span className="text-lg font-mono font-bold tracking-tight text-white/85 leading-none mb-1">
                      10:09
                    </span>
                    <span className="text-[10px] font-semibold tracking-wide text-white/65 leading-tight">
                      {presetLabel}
                    </span>
                    <span className="text-[8px] text-white/40 mt-0.5 leading-tight">
                      Glissez un cadran
                    </span>
                  </div>
                )}
              </div>

              {/* ================= REFLET DU VERRE (MODE VERRE BOMBÉ 2.5D/DÔME OU VOILE PLAT) ================= */}
              {showFlare && (() => {
                const glassW = Math.max(10, caseWidth - 2 * bodyThickness);
                const glassH = Math.max(10, caseHeight - 2 * bodyThickness);
                const glassR = Math.max(0, Math.min(bezelBorderRadius, glassW / 2, glassH / 2));

                if (flareMode === 'flat') {
                  return (
                    <div
                      className="absolute inset-0 pointer-events-none z-20"
                      style={{
                        borderRadius: `${glassR}px`,
                        background: `linear-gradient(${flareAngle}deg, ${flareColor} 0%, transparent ${flareSpread}%)`
                      }}
                    />
                  );
                }

                // Mode 'glass' : reflet spéculaire incurvé (ménisque 2.5D / dôme de verre) épousant le haut ou le côté du cristal
                const parsed = parseCssColorToRgbAlpha(flareColor, 0.48);
                // Rétrocompatibilité douce si un élément existant avait l'ancien alpha 0.16 du voile plat sans flareMode défini
                const crestAlpha =
                  element.flareMode === undefined && element.flareColor === 'rgba(255, 255, 255, 0.16)'
                    ? 0.48
                    : parsed.alpha;

                if (crestAlpha <= 0.004) return null;

                const rad = (flareAngle * Math.PI) / 180;
                // Vecteur de propagation depuis le bord éclairé vers l'intérieur (180° = Haut -> vers le bas ; 135° = Haut-Gauche -> bas-droite)
                const dx = Math.sin(rad);
                const dy = -Math.cos(rad);

                const spreadNorm = Math.max(0.1, Math.min(1, flareSpread / 100));
                const refDim = Math.min(glassW, glassH);
                const lipRimInset = Math.max(0.55, 0.85 * scale);
                const lipInset = Math.max(1.5, 2.35 * scale);
                const maxDepth = Math.max(3, (flareThickness / 100) * refDim);
                // Contrôle l'arc d'enveloppement du croissant autour des coins / du cercle (petit ratio = arc large)
                const expandRatio = 0.56 - 0.46 * spreadNorm;

                const numLayers = 18;
                const weights: number[] = [];
                let sumWeights = 0;
                for (let i = 0; i < numLayers; i++) {
                  const t = (i + 1) / numLayers;
                  const w = Math.pow(1 - t * 0.78, 1.35);
                  weights.push(w);
                  sumWeights += w;
                }

                const outerBasePath = buildRoundedRectSvgPath(
                  lipInset,
                  lipInset,
                  glassW - 2 * lipInset,
                  glassH - 2 * lipInset,
                  Math.max(0, glassR - lipInset)
                );
                const lipHairlinePath = buildRoundedRectSvgPath(
                  lipRimInset,
                  lipRimInset,
                  glassW - 2 * lipRimInset,
                  glassH - 2 * lipRimInset,
                  Math.max(0, glassR - lipRimInset)
                );

                const clipIdGlassRim = `watch-glass-rim-clip-${element.id}`;
                const gradIdLip = `watch-glass-lip-grad-${element.id}`;
                const gradIdSheen = `watch-glass-sheen-grad-${element.id}`;

                // Coordonnées du gradient directionnel sur la boîte englobante du cristal
                const gx1 = (50 - dx * 50).toFixed(1);
                const gy1 = (50 - dy * 50).toFixed(1);
                const gx2 = (50 + dx * 50).toFixed(1);
                const gy2 = (50 + dy * 50).toFixed(1);

                return (
                  <svg
                    width={glassW}
                    height={glassH}
                    viewBox={`0 0 ${glassW} ${glassH}`}
                    className="absolute inset-0 pointer-events-none z-20"
                  >
                    <defs>
                      <clipPath id={clipIdGlassRim}>
                        <path d={outerBasePath} />
                      </clipPath>
                      <linearGradient id={gradIdLip} x1={`${gx1}%`} y1={`${gy1}%`} x2={`${gx2}%`} y2={`${gy2}%`}>
                        <stop
                          offset="0%"
                          stopColor={`rgb(${parsed.rgb})`}
                          stopOpacity={Math.min(0.42, crestAlpha * 0.44).toFixed(3)}
                        />
                        <stop
                          offset="22%"
                          stopColor={`rgb(${parsed.rgb})`}
                          stopOpacity={(crestAlpha * 0.1).toFixed(3)}
                        />
                        <stop offset="42%" stopColor={`rgb(${parsed.rgb})`} stopOpacity="0" />
                      </linearGradient>
                      <linearGradient id={gradIdSheen} x1={`${gx1}%`} y1={`${gy1}%`} x2={`${gx2}%`} y2={`${gy2}%`}>
                        <stop
                          offset="0%"
                          stopColor={`rgb(${parsed.rgb})`}
                          stopOpacity={(crestAlpha * 0.1).toFixed(3)}
                        />
                        <stop
                          offset={`${Math.round(26 + spreadNorm * 28)}%`}
                          stopColor={`rgb(${parsed.rgb})`}
                          stopOpacity="0"
                        />
                      </linearGradient>
                    </defs>

                    {/* 1. Très léger lavis de dôme vitré liant le bord au cristal */}
                    <rect x="0" y="0" width={glassW} height={glassH} fill={`url(#${gradIdSheen})`} />

                    {/* 2. Filet fin externe du chanfrein de verre (avant le sillon sombre du ménisque) */}
                    <path
                      d={lipHairlinePath}
                      fill="none"
                      stroke={`url(#${gradIdLip})`}
                      strokeWidth={Math.max(0.8, 1.05 * scale)}
                    />

                    {/* 3. Croissant spéculaire bombé 2.5D / dôme multi-couches à dégradé interne soyeux */}
                    <g clipPath={`url(#${clipIdGlassRim})`}>
                      {weights.map((w, i) => {
                        const t = (i + 1) / numLayers;
                        // Léger adoucissement sub-pixel de l'épaule externe sur les 2 premières strates
                        const outerSoftStep = i < 2 ? (2 - i) * 0.45 * scale : 0;
                        const ox = lipInset + outerSoftStep;
                        const oy = lipInset + outerSoftStep;
                        const ow = Math.max(2, glassW - 2 * ox);
                        const oh = Math.max(2, glassH - 2 * oy);
                        const or = Math.max(0, glassR - ox);

                        const u = Math.pow(t, 1.38);
                        const shift = Math.max(1.1, maxDepth * u);
                        const exp = shift * expandRatio;

                        const ix = ox - exp + dx * shift;
                        const iy = oy - exp + dy * shift;
                        const iw = ow + 2 * exp;
                        const ih = oh + 2 * exp;
                        const ir = or + exp;

                        const layerOuter =
                          outerSoftStep > 0 ? buildRoundedRectSvgPath(ox, oy, ow, oh, or) : outerBasePath;
                        const layerInner = buildRoundedRectSvgPath(ix, iy, iw, ih, ir);
                        // Composition Porter-Duff exacte pour que la somme des strates sur la crête atteigne crestAlpha sans saturation
                        const layerAlpha = 1 - Math.pow(1 - Math.min(0.995, crestAlpha), w / sumWeights);

                        return (
                          <path
                            key={i}
                            d={`${layerOuter} ${layerInner}`}
                            fillRule="evenodd"
                            fill={`rgb(${parsed.rgb})`}
                            fillOpacity={layerAlpha.toFixed(4)}
                          />
                        );
                      })}
                    </g>
                  </svg>
                );
              })()}
            </div>
          </div>
        </div>
      </div>

      {/* Feedback visuel lors du survol par un fichier glissé */}
      {isDropTarget && (
        <div
          className="absolute -inset-2 border-4 border-dashed border-m3-sys-primary bg-m3-sys-primary/25 backdrop-blur-[2px] z-50 flex flex-col items-center justify-center p-3 text-center pointer-events-none shadow-2xl animate-pulse"
          style={{
            borderRadius: `${Math.max(20, borderRadius)}px`
          }}
        >
          <span className="material-symbols-rounded text-3xl text-white mb-1 drop-shadow">
            add_photo_alternate
          </span>
          <span className="text-[11px] font-bold text-white bg-black/75 px-2.5 py-1 rounded-full shadow-lg">
            Déposer le cadran
          </span>
        </div>
      )}

      {/* Poignées de redimensionnement et rotation */}
      {isSelected && !isMultiSelected && (
        <SelectionHandles element={element} elementRef={nodeRef} />
      )}
      {isSelected && isMultiSelected && (() => {
        const s = 1 / currentZoom;
        const offset = 4 * s;
        return (
          <>
            <div
              className="selection-ui-handle absolute border-dashed border-m3-sys-primary rounded-lg pointer-events-none z-30"
              style={{
                inset: `${-offset}px`,
                borderWidth: `${2 * s}px`,
                borderRadius: `${8 * s}px`
              }}
            />
            {selectionIndex !== undefined && (
              <div
                className="absolute z-40 bg-m3-sys-primary text-m3-sys-onPrimary text-[10px] font-bold w-5 h-5 rounded-full flex items-center justify-center shadow-sm pointer-events-none"
                style={{
                  top: `${-offset}px`,
                  left: `${-offset}px`,
                  transform: `translate(-50%, -50%) scale(${s})`
                }}
              >
                {selectionIndex}
              </div>
            )}
          </>
        );
      })()}
    </div>
  );
};
