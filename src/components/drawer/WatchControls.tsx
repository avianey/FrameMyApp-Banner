import React, { useState, useEffect } from 'react';
import { useEditor } from '../../context/EditorContext';
import { WatchBandTexture, WatchElementModel, WatchFlareMode } from '../../types';
import { ColorAlphaPicker } from '../common/ColorAlphaPicker';
import { ImageUploadField } from '../common/ImageUploadField';
import { assetManager } from '../../utils/assetManager';
import { resolveAsset } from '../../utils/templateEngine';
import { LayerOrderControls } from './LayerOrderControls';
import { SceneAlignmentControls } from './SceneAlignmentControls';
import EffectsControls from './EffectsControls';
import { WATCH_MODEL_PRESETS, WatchModelPreset } from '../../utils/elementFactories';
import {
  getWatchEffectiveDimensions,
  computeWatchHeightFromWidth,
  computeWatchSquareCaseHeight
} from '../../utils/deviceHelper';

interface WatchControlsProps {
  element: WatchElementModel;
}

export const WatchControls: React.FC<WatchControlsProps> = ({ element }) => {
  const { updateElement, deleteElement, showSnackbar, recordHistory, persistAsset, loadedBundle } = useEditor();
  const [widthStr, setWidthStr] = useState(String(Math.round(element.width)));
  const [heightStr, setHeightStr] = useState(String(Math.round(element.height)));

  useEffect(() => {
    setWidthStr(String(Math.round(element.width)));
  }, [element.width]);

  useEffect(() => {
    setHeightStr(String(Math.round(element.height)));
  }, [element.height]);

  const baseW = 210;
  const effectiveDims = getWatchEffectiveDimensions(element);
  const {
    radiusPercent,
    bodyPercent,
    borderPercent,
    effectiveBorderRadius,
    effectiveBodyThickness,
    effectiveScreenBorderWidth,
    bandWidthPercent,
    bandLengthPercent,
    showBand,
    caseWidth,
    caseHeight
  } = effectiveDims;

  const handleUpdate = (updates: Partial<WatchElementModel>) => {
    recordHistory();
    updateElement(element.id, updates);
  };

  const commitWidth = () => {
    const parsed = parseInt(widthStr, 10);
    const newW = Math.max(60, isNaN(parsed) ? element.width : parsed);
    setWidthStr(String(newW));
    if (newW !== element.width) {
      const scaleRatio = element.width > 0 ? newW / element.width : 1;
      const newH = Math.max(60, Math.round(element.height * scaleRatio));
      handleUpdate({ width: newW, height: newH });
    }
  };

  const commitHeight = () => {
    const parsed = parseInt(heightStr, 10);
    const newH = Math.max(60, isNaN(parsed) ? element.height : parsed);
    setHeightStr(String(newH));
    if (newH !== element.height) {
      handleUpdate({ height: newH });
    }
  };

  const applyWatchFaceImage = async (imageUrl: string, file?: File) => {
    recordHistory();
    let finalUrl = imageUrl;
    if (file) {
      const { assetPath, displayUrl } = await persistAsset(file);
      assetManager.registerUrlMapping(imageUrl, assetPath);
      finalUrl = displayUrl;
    }

    const img = new Image();
    img.onload = () => {
      const imgRatio = img.naturalWidth / img.naturalHeight;
      let nextHeight = element.height;
      if (radiusPercent >= 45) {
        nextHeight = computeWatchSquareCaseHeight(element.width, element);
      } else if (imgRatio >= 0.65 && imgRatio <= 1.25) {
        nextHeight = computeWatchHeightFromWidth(element.width, imgRatio, element);
      }

      handleUpdate({
        screenImageUrl: finalUrl,
        imageAspectRatio: imgRatio,
        height: nextHeight
      });
      showSnackbar('Cadran appliqué à la montre', 'watch');
    };
    img.src = finalUrl;
  };

  const handleFitToWatchFaceImage = () => {
    if (!element.screenImageUrl) return;
    if (element.imageAspectRatio) {
      const nextH = computeWatchHeightFromWidth(element.width, element.imageAspectRatio, element);
      handleUpdate({ height: nextH });
      showSnackbar('Boîtier ajusté au ratio exact du cadran', 'aspect_ratio');
    } else {
      applyWatchFaceImage(element.screenImageUrl);
    }
  };

  const handleNormalizeSquareCase = () => {
    const nextH = computeWatchSquareCaseHeight(element.width, element);
    const centerY = element.y + element.height / 2;
    handleUpdate({
      height: nextH,
      y: Math.round(centerY - nextH / 2)
    });
    showSnackbar('Boîtier normalisé en ratio 1:1 (carré / rond)', 'crop_square');
  };

  const handleSelectPreset = (preset: WatchModelPreset) => {
    const currentW = element.width;
    const currentH = element.height;
    const centerX = element.x + currentW / 2;
    const centerY = element.y + currentH / 2;

    const scaleRatio = currentW / preset.defaultWidth;
    const targetW = currentW;
    const targetH = Math.max(60, Math.round(preset.defaultHeight * scaleRatio));
    const newX = Math.round(centerX - targetW / 2);
    const newY = Math.round(centerY - targetH / 2);

    handleUpdate({
      watchType: preset.id,
      borderRadiusPercent: preset.borderRadiusPercent,
      borderRadius: Math.round((preset.borderRadiusPercent / 100) * baseW),
      bodyThicknessPercent: preset.bodyThicknessPercent,
      bodyThickness:
        preset.bodyThicknessPercent <= 0
          ? 0
          : Math.max(1, Math.round((preset.bodyThicknessPercent / 100) * baseW)),
      screenBorderWidthPercent: preset.screenBorderWidthPercent,
      screenBorderWidth: Math.round((preset.screenBorderWidthPercent / 100) * baseW),
      bandWidthPercent: preset.bandWidthPercent,
      bandLengthPercent: preset.bandLengthPercent,
      bodyColor: preset.bodyColor,
      buttonColor: preset.buttonColor,
      bandColor: preset.bandColor,
      bandTexture: preset.bandTexture,
      showBandStitching: preset.showBandStitching,
      bandStitchingColor: preset.bandStitchingColor,
      showLugs: preset.showLugs,
      brushedMetal: preset.brushedMetal,
      flareMode: preset.flareMode,
      flareColor: preset.flareColor,
      flareAngle: preset.flareAngle,
      flareSpread: preset.flareSpread,
      flareThickness: preset.flareThickness,
      x: newX,
      y: newY,
      width: targetW,
      height: targetH
    });
    showSnackbar(`Skin appliquée : ${preset.label}`, 'watch');
  };

  const handleToggleBand = (checked: boolean) => {
    const centerY = element.y + element.height / 2;
    const nextH = checked ? caseHeight + 2 * Math.round((bandLengthPercent / 100) * caseWidth) : caseHeight;
    handleUpdate({
      showBand: checked,
      height: nextH,
      y: Math.round(centerY - nextH / 2)
    });
  };

  return (
    <div className="space-y-6">
      {/* Identifiant personnalisé (customId) */}
      <div className="space-y-1.5 bg-m3-sys-surfaceContainer rounded-2xl p-3.5 border border-m3-sys-outlineVariant/30">
        <div className="flex items-center justify-between">
          <label className="text-xs font-semibold text-m3-sys-onSurfaceVariant uppercase flex items-center space-x-1.5">
            <span className="material-symbols-rounded text-sm text-m3-sys-primary">badge</span>
            <span>ID Personnalisé (customId)</span>
          </label>
          <span className="text-[10px] text-m3-sys-primary font-mono bg-m3-sys-primaryContainer/30 px-1.5 py-0.5 rounded">
            Template ID
          </span>
        </div>
        <input
          type="text"
          value={element.customId || ''}
          onChange={e => handleUpdate({ customId: e.target.value.trim() })}
          placeholder="ex: watch_face, hero_watch..."
          className="w-full px-3 py-2 bg-m3-sys-surfaceContainerHighest rounded-xl border border-m3-sys-outlineVariant/50 text-sm font-mono font-medium focus:ring-2 focus:ring-m3-sys-primary focus:outline-none"
        />
        <p className="text-[11px] text-m3-sys-onSurfaceVariant/80 leading-tight">
          Image du cadran surchargeable via{' '}
          <code className="text-m3-sys-primary font-mono text-[10px]">images.{element.customId || 'watch_face'}</code>{' '}
          dans les variantes YAML.
        </p>
      </div>

      {/* Hiérarchie et ordre des calques */}
      <LayerOrderControls elementId={element.id} />

      {/* Alignement sur la scène */}
      <SceneAlignmentControls elementId={element.id} />

      {/* Choix de la Skin de Montre */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <label className="text-xs font-semibold text-m3-sys-onSurfaceVariant uppercase">
            Modèle de Montre (Skin)
          </label>
          <span className="text-[10px] font-mono text-m3-sys-primary">
            {WATCH_MODEL_PRESETS.find(m => m.id === element.watchType)?.label || 'Apple Watch'}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {WATCH_MODEL_PRESETS.map(m => {
            const isCurrent = element.watchType === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => handleSelectPreset(m)}
                className={`p-3 rounded-2xl flex flex-col text-left border cursor-pointer active:scale-98 transition-all ${
                  isCurrent
                    ? 'border-m3-sys-primary bg-m3-sys-primaryContainer/25 shadow-sm'
                    : 'border-m3-sys-outlineVariant/40 bg-m3-sys-surfaceContainer hover:bg-m3-sys-surfaceContainerHighest text-m3-sys-onSurface'
                }`}
              >
                <div className="flex items-center justify-between mb-1.5 w-full">
                  <span
                    className={`material-symbols-rounded text-xl ${
                      isCurrent ? 'text-m3-sys-primary' : 'text-m3-sys-onSurfaceVariant'
                    }`}
                  >
                    {m.icon}
                  </span>
                  {isCurrent && <span className="w-2 h-2 rounded-full bg-m3-sys-primary" />}
                </div>
                <span className="text-xs font-bold text-m3-sys-onSurface leading-tight">{m.label}</span>
                <span className="text-[10px] text-m3-sys-onSurfaceVariant/80 truncate mt-0.5">{m.sublabel}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Image du Cadran (Watch Face) */}
      <div className="space-y-3 bg-m3-sys-surfaceContainer rounded-2xl p-4 border border-m3-sys-outlineVariant/30">
        <div className="flex items-center justify-between">
          <label className="text-xs font-semibold text-m3-sys-onSurfaceVariant uppercase flex items-center space-x-1.5">
            <span className="material-symbols-rounded text-sm text-m3-sys-primary">watch</span>
            <span>Image du Cadran (Watch Face)</span>
          </label>
        </div>

        {(() => {
          const displayScreenUrl =
            (element.screenImageUrl ? assetManager.getDisplayUrl(element.screenImageUrl) : undefined) ||
            (element.screenImageUrl && loadedBundle?.assets
              ? resolveAsset(element.screenImageUrl, undefined, loadedBundle.assets)
              : undefined) ||
            element.screenImageUrl;

          return (
            <ImageUploadField
              imageUrl={displayScreenUrl}
              onImageLoaded={(result, file) => applyWatchFaceImage(result, file)}
              onDelete={() => {
                handleUpdate({ screenImageUrl: '' });
                showSnackbar('Image du cadran supprimée', 'delete');
              }}
              placeholder="Cliquez ou glissez une image de cadran ici"
              sublabel="Glisser-déposer aussi disponible directement sur la montre"
              previewHeight="h-28"
              objectFit={element.screenFit === 'contain' ? 'contain' : 'cover'}
            >
              <div className="space-y-3">
                <div className="grid grid-cols-1 gap-1.5">
                  <button
                    type="button"
                    onClick={handleFitToWatchFaceImage}
                    className="py-2 px-3 rounded-xl bg-m3-sys-primary/10 hover:bg-m3-sys-primary/20 text-m3-sys-primary text-xs font-bold transition-all text-center cursor-pointer flex items-center justify-center space-x-1"
                  >
                    <span className="material-symbols-rounded text-sm">aspect_ratio</span>
                    <span>Adapter le boîtier au ratio de l'image</span>
                  </button>
                </div>

                {/* Cadrage Cover / Contain */}
                <div className="space-y-1 pt-1">
                  <div className="flex justify-between text-[11px] font-medium text-m3-sys-onSurfaceVariant">
                    <span>Cadrage du cadran</span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 p-1 bg-m3-sys-surfaceContainerHighest rounded-xl text-center">
                    {(['cover', 'contain'] as ('cover' | 'contain')[]).map(fit => (
                      <button
                        key={fit}
                        type="button"
                        onClick={() => handleUpdate({ screenFit: fit })}
                        className={`py-1 text-xs font-medium rounded-lg cursor-pointer transition-all ${
                          (element.screenFit || 'cover') === fit
                            ? 'bg-m3-sys-primary text-white shadow-sm'
                            : 'text-m3-sys-onSurface hover:bg-m3-sys-surfaceContainer'
                        }`}
                      >
                        {fit === 'cover' ? 'Remplir (Cover)' : 'Ajuster (Contain)'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </ImageUploadField>
          );
        })()}
      </div>

      {/* Forme & Arrondi de l'Écran (de Carré 0% jusqu'à Rond 50%) */}
      <div className="space-y-3 bg-m3-sys-surfaceContainer rounded-2xl p-4 border border-m3-sys-outlineVariant/30">
        <div className="flex items-center justify-between">
          <label className="text-xs font-semibold text-m3-sys-onSurfaceVariant uppercase">
            Forme & Arrondi de l'Écran
          </label>
          <button
            type="button"
            onClick={handleNormalizeSquareCase}
            title="Normaliser le boîtier en 1:1 (idéal pour cadran rond parfait ou carré)"
            className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-m3-sys-primary/15 text-m3-sys-primary hover:bg-m3-sys-primary/25 transition-all cursor-pointer"
          >
            Boîtier 1:1
          </button>
        </div>

        {/* Slider continu 0% (Carré) -> 50% (Rond parfait) */}
        <div>
          <div className="flex justify-between text-xs font-medium mb-1">
            <span>Arrondi boîtier & écran</span>
            <span className="font-mono text-m3-sys-primary font-semibold">
              {radiusPercent.toFixed(1)}%{' '}
              <span className="text-m3-sys-outline font-normal">({effectiveBorderRadius} px)</span>
            </span>
          </div>
          <input
            type="range"
            min="0"
            max="50"
            step="0.5"
            value={radiusPercent}
            onChange={e => {
              const val = parseFloat(e.target.value);
              const pxAtBase = Math.round((val / 100) * baseW);
              handleUpdate({
                borderRadiusPercent: val,
                borderRadius: pxAtBase
              });
            }}
            className="w-full accent-m3-sys-primary cursor-pointer"
          />
          <div className="flex justify-between text-[10px] text-m3-sys-outline">
            <span>Carré (0%)</span>
            <span>Squircle (24%)</span>
            <span>Rond (50%)</span>
          </div>
        </div>

        {/* Raccourcis rapides Carré / Squircle / Rond */}
        <div className="grid grid-cols-3 gap-1.5 pt-1">
          {[
            { label: 'Carré (0%)', pct: 0, makeSquare: false },
            { label: 'Squircle (24%)', pct: 24, makeSquare: false },
            { label: 'Rond (50%)', pct: 50, makeSquare: true }
          ].map(preset => (
            <button
              key={preset.label}
              type="button"
              onClick={() => {
                const updates: Partial<WatchElementModel> = {
                  borderRadiusPercent: preset.pct,
                  borderRadius: Math.round((preset.pct / 100) * baseW)
                };
                if (preset.makeSquare) {
                  const nextH = computeWatchSquareCaseHeight(element.width, element);
                  const centerY = element.y + element.height / 2;
                  updates.height = nextH;
                  updates.y = Math.round(centerY - nextH / 2);
                }
                handleUpdate(updates);
              }}
              className={`py-1.5 px-2 rounded-xl text-[11px] font-semibold border transition-all cursor-pointer ${
                Math.abs(radiusPercent - preset.pct) < 1
                  ? 'border-m3-sys-primary bg-m3-sys-primaryContainer/30 text-m3-sys-primary'
                  : 'border-m3-sys-outlineVariant/40 bg-m3-sys-surfaceContainerHighest text-m3-sys-onSurface hover:bg-m3-sys-surfaceContainerHigh'
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>

        {/* Bordure d'écran (Bezel) */}
        <div className="pt-2 border-t border-m3-sys-outlineVariant/20 space-y-3">
          <ColorAlphaPicker
            label="Couleur de bordure d'écran (Bezel)"
            value={element.screenBorderColor || '#000000'}
            onChange={rgba => handleUpdate({ screenBorderColor: rgba })}
          />

          <div>
            <div className="flex justify-between text-xs font-medium mb-1">
              <span>Épaisseur bordure d'écran</span>
              <span className="font-mono text-m3-sys-primary font-semibold">
                {borderPercent.toFixed(1)}%{' '}
                <span className="text-m3-sys-outline font-normal">({effectiveScreenBorderWidth} px)</span>
              </span>
            </div>
            <input
              type="range"
              min="0"
              max="12"
              step="0.2"
              value={borderPercent}
              onChange={e => {
                const val = parseFloat(e.target.value);
                handleUpdate({
                  screenBorderWidthPercent: val,
                  screenBorderWidth: Math.round((val / 100) * baseW)
                });
              }}
              className="w-full accent-m3-sys-primary cursor-pointer"
            />
          </div>
        </div>

        {/* Rotation */}
        <div className="pt-2 border-t border-m3-sys-outlineVariant/20">
          <div className="flex justify-between text-xs font-medium mb-1">
            <span>Rotation de la montre</span>
            <span>{element.rotation || 0}°</span>
          </div>
          <input
            type="range"
            min="-180"
            max="180"
            step="1"
            value={element.rotation || 0}
            onChange={e => handleUpdate({ rotation: parseInt(e.target.value, 10) })}
            className="w-full accent-m3-sys-primary"
          />
        </div>
      </div>

      {/* Coque & Boîtier */}
      <div className="space-y-3 bg-m3-sys-surfaceContainer rounded-2xl p-4 border border-m3-sys-outlineVariant/30">
        <label className="text-xs font-semibold text-m3-sys-onSurfaceVariant uppercase">
          Coque & Boîtier
        </label>

        {/* Épaisseur du boîtier mise en évidence en tête de section (0% = verre dôme sans bordure métallique -> 16% = boîtier épais) */}
        <div className="space-y-1 pb-2 border-b border-m3-sys-outlineVariant/20">
          <div className="flex justify-between text-xs font-medium mb-1">
            <span>Épaisseur du boîtier</span>
            <span className="font-mono text-m3-sys-primary font-semibold">
              {bodyPercent.toFixed(1)}%{' '}
              <span className="text-m3-sys-outline font-normal">({effectiveBodyThickness} px)</span>
            </span>
          </div>
          <input
            type="range"
            min="0"
            max="16"
            step="0.1"
            value={bodyPercent}
            onChange={e => {
              const val = parseFloat(e.target.value);
              const pxAtBase = val <= 0 ? 0 : Math.max(1, Math.round((val / 100) * baseW));
              const updates: Partial<WatchElementModel> = {
                bodyThicknessPercent: val,
                bodyThickness: pxAtBase
              };
              if (element.screenImageUrl && element.imageAspectRatio && radiusPercent < 45) {
                updates.height = computeWatchHeightFromWidth(element.width, element.imageAspectRatio, {
                  ...element,
                  bodyThicknessPercent: val
                });
              }
              handleUpdate(updates);
            }}
            className="w-full accent-m3-sys-primary cursor-pointer"
          />
          <div className="flex justify-between text-[10px] text-m3-sys-outline">
            <span>Dôme verre (0%)</span>
            <span>Standard (3.5%)</span>
            <span>Épais (16%)</span>
          </div>
        </div>

        <ColorAlphaPicker
          label="Couleur du boîtier"
          value={element.bodyColor || '#1d1d1f'}
          onChange={rgba => handleUpdate({ bodyColor: rgba })}
        />

        {/* Nuances horlogères réalistes */}
        <div className="pt-2 border-t border-m3-sys-outlineVariant/20 space-y-1.5">
          <span className="text-[11px] font-medium text-m3-sys-onSurfaceVariant">Finitions horlogères :</span>
          <div className="flex items-center space-x-2">
            {[
              { color: '#1d1d1f', label: 'Noir de Jais / Obsidienne' },
              { color: '#3b3f46', label: 'Titane Ardoise' },
              { color: '#b9b3a7', label: 'Titane Naturel' },
              { color: '#dfe2e6', label: 'Acier Argent' },
              { color: '#e4c9b6', label: 'Or Rose' },
              { color: '#dec499', label: 'Or Champagne' }
            ].map(preset => (
              <button
                key={preset.color}
                type="button"
                onClick={() => handleUpdate({ bodyColor: preset.color })}
                title={preset.label}
                className="w-6 h-6 rounded-full border-2 border-white/60 shadow-sm active:scale-90 transition-transform cursor-pointer"
                style={{ backgroundColor: preset.color }}
              />
            ))}
          </div>
        </div>

        {/* Métal brossé */}
        <div className="pt-3 border-t border-m3-sys-outlineVariant/20 flex items-center justify-between">
          <div className="space-y-0.5">
            <span className="text-sm font-medium text-m3-sys-onSurface">Finition métal brossé</span>
            <p className="text-[11px] text-m3-sys-onSurfaceVariant">Reflets métalliques satinés sur le boîtier</p>
          </div>
          <input
            type="checkbox"
            checked={element.brushedMetal ?? true}
            onChange={e => handleUpdate({ brushedMetal: e.target.checked })}
            className="w-4 h-4 accent-m3-sys-primary cursor-pointer"
          />
        </div>

        {/* Cornes d'attache (Lugs) */}
        <div className="pt-3 border-t border-m3-sys-outlineVariant/20 flex items-center justify-between">
          <div className="space-y-0.5">
            <span className="text-sm font-medium text-m3-sys-onSurface">Cornes d'attache (Lugs)</span>
            <p className="text-[11px] text-m3-sys-onSurfaceVariant">Cornes métalliques reliant boîtier et bracelet</p>
          </div>
          <input
            type="checkbox"
            checked={element.showLugs ?? (element.watchType === 'galaxy-watch')}
            onChange={e => handleUpdate({ showLugs: e.target.checked })}
            className="w-4 h-4 accent-m3-sys-primary cursor-pointer"
          />
        </div>
      </div>

      {/* Bracelet & Coutures */}
      <div className="space-y-3 bg-m3-sys-surfaceContainer rounded-2xl p-4 border border-m3-sys-outlineVariant/30">
        <div className="flex items-center justify-between">
          <div className="space-y-0.5">
            <label className="text-xs font-semibold text-m3-sys-onSurfaceVariant uppercase">
              Bracelet & Coutures
            </label>
            <p className="text-[11px] text-m3-sys-onSurfaceVariant">Brins supérieur/inférieur et surpiqûres</p>
          </div>
          <input
            type="checkbox"
            checked={showBand}
            onChange={e => handleToggleBand(e.target.checked)}
            className="w-4 h-4 accent-m3-sys-primary cursor-pointer"
          />
        </div>

        {showBand && (
          <div className="space-y-3 pt-2 border-t border-m3-sys-outlineVariant/20">
            {/* Matière / Finition mate du bracelet */}
            <div className="space-y-1.5">
              <span className="text-xs font-medium text-m3-sys-onSurface">Matière du bracelet</span>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    {
                      id: 'matte' as WatchBandTexture,
                      label: 'Plastique mat',
                      sub: 'Silicone / Soft-touch',
                      icon: 'blur_on'
                    },
                    {
                      id: 'leather' as WatchBandTexture,
                      label: 'Cuir grainé',
                      sub: 'Pleine fleur mat',
                      icon: 'texture'
                    }
                  ] as const
                ).map(opt => {
                  const isActive = (element.bandTexture || 'matte') === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleUpdate({ bandTexture: opt.id })}
                      className={`px-2.5 py-2 rounded-xl border text-left transition-all cursor-pointer flex items-center space-x-2 ${
                        isActive
                          ? 'border-m3-sys-primary bg-m3-sys-primaryContainer/30 text-m3-sys-primary shadow-xs'
                          : 'border-m3-sys-outlineVariant/40 bg-m3-sys-surfaceContainerHighest/60 text-m3-sys-onSurface hover:bg-m3-sys-surfaceContainerHighest'
                      }`}
                    >
                      <span className="material-symbols-rounded text-base shrink-0">{opt.icon}</span>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold leading-tight truncate">{opt.label}</div>
                        <div className="text-[10px] text-m3-sys-onSurfaceVariant leading-tight truncate">
                          {opt.sub}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <ColorAlphaPicker
              label="Couleur du bracelet"
              value={element.bandColor || '#25282e'}
              onChange={rgba => handleUpdate({ bandColor: rgba })}
            />

            {/* Nuancier rapide bracelets */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-medium text-m3-sys-onSurfaceVariant">Teintes de bracelets :</span>
              <div className="flex items-center space-x-2">
                {[
                  { color: '#23262b', label: 'Noir Fluoroélastomère' },
                  { color: '#e8e6e1', label: 'Blanc Craie / Galet' },
                  { color: '#8a542e', label: 'Cuir Fauve / Cognac' },
                  { color: '#3b473c', label: 'Vert Alpin' },
                  { color: '#263244', label: 'Bleu Nuit / Océan' },
                  { color: '#d95b26', label: 'Orange Ultra' },
                  { color: '#702432', label: 'Bordeaux' }
                ].map(preset => (
                  <button
                    key={preset.color}
                    type="button"
                    onClick={() => handleUpdate({ bandColor: preset.color })}
                    title={preset.label}
                    className="w-6 h-6 rounded-full border-2 border-white/60 shadow-sm active:scale-90 transition-transform cursor-pointer"
                    style={{ backgroundColor: preset.color }}
                  />
                ))}
              </div>
            </div>

            {/* Largeur du bracelet */}
            <div className="pt-2 border-t border-m3-sys-outlineVariant/20">
              <div className="flex justify-between text-xs font-medium mb-1">
                <span>Largeur du bracelet</span>
                <span className="font-mono text-m3-sys-primary font-semibold">{bandWidthPercent}%</span>
              </div>
              <input
                type="range"
                min="40"
                max="80"
                step="1"
                value={bandWidthPercent}
                onChange={e => handleUpdate({ bandWidthPercent: parseInt(e.target.value, 10) })}
                className="w-full accent-m3-sys-primary cursor-pointer"
              />
            </div>

            {/* Galbe & Enroulement 3D mat autour du poignet */}
            <div className="pt-2 border-t border-m3-sys-outlineVariant/20">
              <div className="flex justify-between text-xs font-medium mb-1">
                <span>Galbe poignet (ombrage mat)</span>
                <span className="font-mono text-m3-sys-primary font-semibold">
                  {element.bandCurvatureIntensity ?? 60}%
                </span>
              </div>
              <input
                type="range"
                min="0"
                max="100"
                step="1"
                value={element.bandCurvatureIntensity ?? 60}
                onChange={e => handleUpdate({ bandCurvatureIntensity: parseInt(e.target.value, 10) })}
                className="w-full accent-m3-sys-primary cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-m3-sys-outline">
                <span>À plat (0%)</span>
                <span>Naturel (60%)</span>
                <span>Galbe marqué (100%)</span>
              </div>
            </div>

            {/* Coutures / Surpiqûres du bracelet */}
            <div className="pt-3 border-t border-m3-sys-outlineVariant/20 space-y-3">
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <span className="text-sm font-medium text-m3-sys-onSurface">Coutures du bracelet</span>
                  <p className="text-[11px] text-m3-sys-onSurfaceVariant">
                    Surpiqûres latérales fuyant vers l'arrière du poignet
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={element.showBandStitching ?? false}
                  onChange={e => handleUpdate({ showBandStitching: e.target.checked })}
                  className="w-4 h-4 accent-m3-sys-primary cursor-pointer"
                />
              </div>

              {(element.showBandStitching ?? false) && (
                <ColorAlphaPicker
                  label="Couleur des coutures"
                  value={element.bandStitchingColor || 'rgba(255, 255, 255, 0.5)'}
                  onChange={rgba => handleUpdate({ bandStitchingColor: rgba })}
                />
              )}
            </div>
          </div>
        )}
      </div>

      {/* Boutons Physiques & Couronne */}
      <div className="space-y-3 bg-m3-sys-surfaceContainer rounded-2xl p-4 border border-m3-sys-outlineVariant/30">
        <div className="flex items-center justify-between">
          <div className="space-y-0.5">
            <span className="text-sm font-medium text-m3-sys-onSurface">Boutons physiques & Couronne</span>
            <p className="text-[11px] text-m3-sys-onSurfaceVariant">Couronne rotative moletée et poussoirs</p>
          </div>
          <input
            type="checkbox"
            checked={element.showButtons ?? true}
            onChange={e => handleUpdate({ showButtons: e.target.checked })}
            className="w-4 h-4 accent-m3-sys-primary cursor-pointer"
          />
        </div>

        {(element.showButtons ?? true) && (
          <div className="pt-2 border-t border-m3-sys-outlineVariant/20">
            <ColorAlphaPicker
              label="Couleur des boutons / couronne"
              value={element.buttonColor || '#3a3a3e'}
              onChange={rgba => handleUpdate({ buttonColor: rgba })}
            />
          </div>
        )}
      </div>

      {/* Reflet sur Verre (2.5D / Dôme ou Voile Plat) */}
      <div className="space-y-3 bg-m3-sys-surfaceContainer rounded-2xl p-4 border border-m3-sys-outlineVariant/30">
        <div className="flex items-center justify-between">
          <div className="space-y-0.5">
            <span className="text-sm font-medium text-m3-sys-onSurface">Reflet sur verre</span>
            <p className="text-[11px] text-m3-sys-onSurfaceVariant">
              Reflet bombé 2.5D / dôme en haut ou sur le côté du cristal
            </p>
          </div>
          <input
            type="checkbox"
            checked={element.showFlare ?? true}
            onChange={e => handleUpdate({ showFlare: e.target.checked })}
            className="w-4 h-4 accent-m3-sys-primary cursor-pointer"
          />
        </div>

        {(element.showFlare ?? true) && (() => {
          const activeFlareMode: WatchFlareMode = element.flareMode || 'glass';
          const defaultAngle =
            element.watchType === 'apple-watch' || element.watchType === 'apple-watch-ultra' ? 180 : 135;
          const currentAngle = element.flareAngle ?? defaultAngle;
          const currentSpread = element.flareSpread ?? 58;
          const currentThickness = element.flareThickness ?? (element.watchType === 'pixel-watch' ? 13 : 10);
          const displayFlareColor =
            element.flareMode === undefined && element.flareColor === 'rgba(255, 255, 255, 0.16)'
              ? 'rgba(255, 255, 255, 0.48)'
              : element.flareColor || 'rgba(255, 255, 255, 0.48)';

          return (
            <div className="space-y-3 pt-2 border-t border-m3-sys-outlineVariant/20">
              {/* Mode de reflet : Reflet sur verre bombé vs Voile plat */}
              <div className="space-y-1.5">
                <span className="text-xs font-medium text-m3-sys-onSurface">Mode de reflet</span>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      {
                        id: 'glass' as WatchFlareMode,
                        label: 'Reflet sur verre',
                        sub: 'Bord bombé 2.5D / Dôme',
                        icon: 'brightness_2'
                      },
                      {
                        id: 'flat' as WatchFlareMode,
                        label: 'Voile plat',
                        sub: 'Dégradé sur cadran',
                        icon: 'gradient'
                      }
                    ] as const
                  ).map(opt => {
                    const isActive = activeFlareMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          const updates: Partial<WatchElementModel> = { flareMode: opt.id };
                          if (
                            opt.id === 'glass' &&
                            element.flareMode === undefined &&
                            element.flareColor === 'rgba(255, 255, 255, 0.16)'
                          ) {
                            updates.flareColor = 'rgba(255, 255, 255, 0.48)';
                          }
                          handleUpdate(updates);
                        }}
                        className={`px-2.5 py-2 rounded-xl border text-left transition-all cursor-pointer flex items-center space-x-2 ${
                          isActive
                            ? 'border-m3-sys-primary bg-m3-sys-primaryContainer/30 text-m3-sys-primary shadow-xs'
                            : 'border-m3-sys-outlineVariant/40 bg-m3-sys-surfaceContainerHighest/60 text-m3-sys-onSurface hover:bg-m3-sys-surfaceContainerHighest'
                        }`}
                      >
                        <span className="material-symbols-rounded text-base shrink-0">{opt.icon}</span>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold leading-tight truncate">{opt.label}</div>
                          <div className="text-[10px] text-m3-sys-onSurfaceVariant leading-tight truncate">
                            {opt.sub}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Positions rapides : Haut (image 1) ou Côté / Haut-Gauche (image 2) */}
              <div className="space-y-1.5">
                <span className="text-xs font-medium text-m3-sys-onSurface">Position rapide du reflet</span>
                <div className="grid grid-cols-5 gap-1">
                  {[
                    { label: 'Haut', angle: 180 },
                    { label: 'Haut-G.', angle: 135 },
                    { label: 'Gauche', angle: 90 },
                    { label: 'Haut-D.', angle: 225 },
                    { label: 'Droite', angle: 270 }
                  ].map(pos => {
                    const isSelectedPos = Math.abs(((currentAngle - pos.angle + 540) % 360) - 180) <= 7;
                    return (
                      <button
                        key={pos.label}
                        type="button"
                        onClick={() => handleUpdate({ flareAngle: pos.angle })}
                        className={`py-1.5 px-1 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer text-center ${
                          isSelectedPos
                            ? 'border-m3-sys-primary bg-m3-sys-primaryContainer/35 text-m3-sys-primary'
                            : 'border-m3-sys-outlineVariant/40 bg-m3-sys-surfaceContainerHighest text-m3-sys-onSurface hover:bg-m3-sys-surfaceContainerHigh'
                        }`}
                      >
                        {pos.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <ColorAlphaPicker
                label="Couleur & intensité du reflet"
                value={displayFlareColor}
                onChange={rgba => handleUpdate({ flareColor: rgba, flareMode: activeFlareMode })}
              />

              <div>
                <div className="flex justify-between text-xs font-medium mb-1">
                  <span>Orientation précise</span>
                  <span className="font-mono text-m3-sys-primary font-semibold">{currentAngle}°</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="360"
                  step="1"
                  value={currentAngle}
                  onChange={e => handleUpdate({ flareAngle: parseInt(e.target.value, 10) })}
                  className="w-full accent-m3-sys-primary cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs font-medium mb-1">
                  <span>{activeFlareMode === 'glass' ? 'Arc / Enveloppement du reflet' : 'Étendue du reflet'}</span>
                  <span className="font-mono text-m3-sys-primary font-semibold">{currentSpread}%</span>
                </div>
                <input
                  type="range"
                  min="15"
                  max="100"
                  step="1"
                  value={currentSpread}
                  onChange={e => handleUpdate({ flareSpread: parseInt(e.target.value, 10) })}
                  className="w-full accent-m3-sys-primary cursor-pointer"
                />
              </div>

              {activeFlareMode === 'glass' && (
                <div>
                  <div className="flex justify-between text-xs font-medium mb-1">
                    <span>Largeur du galbe sur verre</span>
                    <span className="font-mono text-m3-sys-primary font-semibold">{currentThickness}%</span>
                  </div>
                  <input
                    type="range"
                    min="3"
                    max="30"
                    step="0.5"
                    value={currentThickness}
                    onChange={e => handleUpdate({ flareThickness: parseFloat(e.target.value) })}
                    className="w-full accent-m3-sys-primary cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] text-m3-sys-outline">
                    <span>Biseau fin (4%)</span>
                    <span>2.5D / Dôme (11%)</span>
                    <span>Dôme large (30%)</span>
                  </div>
                </div>
              )}
            </div>
          );
        })()}
      </div>

      {/* Effets Visuels (Glow & Ombre Portée) */}
      <EffectsControls
        glow={element.glow}
        shadow={element.shadow}
        onChange={updates => handleUpdate(updates)}
        titleGlow="Effet de lueur (Glow)"
        titleShadow="Ombre portée réaliste"
        maxBlurGlow={80}
        maxBlurShadow={80}
        maxOffset={60}
      />

      {/* Dimensions manuelles */}
      <div className="bg-m3-sys-surfaceContainer rounded-2xl p-4 border border-m3-sys-outlineVariant/30 space-y-2">
        <div className="flex items-center justify-between">
          <label className="text-xs font-semibold text-m3-sys-onSurfaceVariant uppercase">
            Dimensions de la montre
          </label>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <span className="text-[11px] text-m3-sys-onSurfaceVariant">Largeur (px)</span>
            <input
              type="number"
              value={widthStr}
              onChange={e => setWidthStr(e.target.value)}
              onBlur={commitWidth}
              onKeyDown={e => {
                if (e.key === 'Enter') e.currentTarget.blur();
              }}
              className="w-full mt-1 px-3 py-1.5 bg-m3-sys-surfaceContainerHighest rounded-xl border border-m3-sys-outlineVariant/50 text-sm font-mono font-medium focus:ring-2 focus:ring-m3-sys-primary focus:outline-none"
            />
          </div>
          <div>
            <span className="text-[11px] text-m3-sys-onSurfaceVariant">Hauteur totale (px)</span>
            <input
              type="number"
              value={heightStr}
              onChange={e => setHeightStr(e.target.value)}
              onBlur={commitHeight}
              onKeyDown={e => {
                if (e.key === 'Enter') e.currentTarget.blur();
              }}
              className="w-full mt-1 px-3 py-1.5 bg-m3-sys-surfaceContainerHighest rounded-xl border border-m3-sys-outlineVariant/50 text-sm font-mono font-medium focus:ring-2 focus:ring-m3-sys-primary focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Bouton Supprimer la montre */}
      <button
        type="button"
        onClick={() => deleteElement(element.id)}
        className="w-full py-3 rounded-full bg-m3-sys-error/10 text-m3-sys-error font-medium hover:bg-m3-sys-error/20 active:scale-98 transition-all flex items-center justify-center space-x-2 cursor-pointer"
      >
        <span className="material-symbols-rounded text-sm leading-none">delete</span>
        <span>Supprimer la montre</span>
      </button>
    </div>
  );
};
