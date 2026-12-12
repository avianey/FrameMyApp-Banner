import {
  TextElementModel,
  ShapeElementModel,
  ShapeType,
  DeviceElementModel,
  DeviceModelType,
  WatchBandTexture,
  WatchElementModel,
  WatchFlareMode,
  WatchModelType
} from '../types';
import { INITIAL_QUAD_PERSPECTIVE_POINTS } from './quadHelper';

export interface WatchModelPreset {
  id: WatchModelType;
  label: string;
  sublabel: string;
  icon: string;
  defaultWidth: number;
  defaultHeight: number;
  borderRadiusPercent: number;
  bodyThicknessPercent: number;
  screenBorderWidthPercent: number;
  bandWidthPercent: number;
  bandLengthPercent: number;
  bodyColor: string;
  buttonColor: string;
  bandColor: string;
  bandTexture: WatchBandTexture;
  showBandStitching: boolean;
  bandStitchingColor: string;
  showLugs: boolean;
  brushedMetal: boolean;
  flareMode: WatchFlareMode;
  flareColor: string;
  flareAngle: number;
  flareSpread: number;
  flareThickness: number;
}

export const WATCH_MODEL_PRESETS: WatchModelPreset[] = [
  {
    id: 'apple-watch',
    label: 'Apple Watch',
    sublabel: 'iWatch Squircle & Digital Crown',
    icon: 'watch',
    defaultWidth: 200,
    defaultHeight: 368,
    borderRadiusPercent: 24,
    bodyThicknessPercent: 3.0,
    screenBorderWidthPercent: 3.4,
    bandWidthPercent: 58,
    bandLengthPercent: 32,
    bodyColor: '#1d1d1f',
    buttonColor: '#3a3a3e',
    bandColor: '#25282e',
    bandTexture: 'matte',
    showBandStitching: false,
    bandStitchingColor: 'rgba(255, 255, 255, 0.5)',
    showLugs: false,
    brushedMetal: true,
    flareMode: 'glass',
    flareColor: 'rgba(255, 255, 255, 0.48)',
    flareAngle: 180,
    flareSpread: 58,
    flareThickness: 10
  },
  {
    id: 'pixel-watch',
    label: 'Pixel Watch',
    sublabel: 'Google Dôme Rond & Couronne',
    icon: 'watch',
    defaultWidth: 210,
    defaultHeight: 344,
    borderRadiusPercent: 50,
    bodyThicknessPercent: 0.8,
    screenBorderWidthPercent: 4.5,
    bandWidthPercent: 52,
    bandLengthPercent: 32,
    bodyColor: '#18191b',
    buttonColor: '#cfd3d8',
    bandColor: '#3c4043',
    bandTexture: 'matte',
    showBandStitching: false,
    bandStitchingColor: 'rgba(255, 255, 255, 0.45)',
    showLugs: false,
    brushedMetal: false,
    flareMode: 'glass',
    flareColor: 'rgba(255, 255, 255, 0.54)',
    flareAngle: 135,
    flareSpread: 62,
    flareThickness: 13
  },
  {
    id: 'galaxy-watch',
    label: 'Samsung Galaxy Watch',
    sublabel: 'Cadran Rond & Cornes Classiques',
    icon: 'watch',
    defaultWidth: 210,
    defaultHeight: 344,
    borderRadiusPercent: 50,
    bodyThicknessPercent: 4.2,
    screenBorderWidthPercent: 3.0,
    bandWidthPercent: 54,
    bandLengthPercent: 32,
    bodyColor: '#2c3036',
    buttonColor: '#4c525c',
    bandColor: '#263244',
    bandTexture: 'leather',
    showBandStitching: true,
    bandStitchingColor: 'rgba(226, 232, 240, 0.65)',
    showLugs: true,
    brushedMetal: true,
    flareMode: 'glass',
    flareColor: 'rgba(255, 255, 255, 0.44)',
    flareAngle: 135,
    flareSpread: 55,
    flareThickness: 9
  },
  {
    id: 'apple-watch-ultra',
    label: 'Watch Ultra',
    sublabel: 'Titane Sport & Bouton Action',
    icon: 'watch',
    defaultWidth: 210,
    defaultHeight: 380,
    borderRadiusPercent: 22,
    bodyThicknessPercent: 5.0,
    screenBorderWidthPercent: 2.8,
    bandWidthPercent: 62,
    bandLengthPercent: 32,
    bodyColor: '#b9b3a7',
    buttonColor: '#e05a1e',
    bandColor: '#3b473c',
    bandTexture: 'matte',
    showBandStitching: true,
    bandStitchingColor: 'rgba(236, 230, 216, 0.6)',
    showLugs: false,
    brushedMetal: true,
    flareMode: 'glass',
    flareColor: 'rgba(255, 255, 255, 0.42)',
    flareAngle: 180,
    flareSpread: 54,
    flareThickness: 8
  }
];

export function createTextElement(count: number, offset: number): TextElementModel {
  const id = 'txt-' + Date.now();
  const customId = count === 1 ? 'title' : count === 2 ? 'subtitle' : `text_${count}`;
  return {
    id,
    customId,
    type: 'text',
    text: 'Nouveau Texte',
    x: 120 + offset,
    y: 120 + offset,
    width: 280,
    height: 60,
    rotation: 0,
    fontFamily: 'Roboto',
    fontWeight: 400,
    fontSize: 32,
    color: 'rgba(30, 27, 75, 1)',
    letterSpacing: 0,
    lineHeight: 1.3,
    minLines: 1,
    textAlign: 'left',
    verticalAlign: 'top',
    glow: { enable: false, color: 'rgba(56, 189, 248, 0.75)', blur: 10, x: 0, y: 0 },
    shadow: { enable: false, color: 'rgba(0, 0, 0, 0.3)', blur: 4, x: 2, y: 2 }
  };
}

export function createShapeElement(shapeType: ShapeType = 'rounded-rect', count: number, offset: number): ShapeElementModel {
  const id = 'shape-' + Date.now();
  const customId = count === 1 ? 'hero_badge' : `shape_${count}`;
  return {
    id,
    customId,
    type: 'shape',
    shapeType,
    x: 140 + offset,
    y: 140 + offset,
    width: 190,
    height: 190,
    rotation: 0,
    fillType: 'solid',
    solidColor: 'rgba(103, 80, 164, 0.9)',
    color1: 'rgba(139, 92, 246, 0.9)',
    color2: 'rgba(236, 72, 153, 0.9)',
    angle: 90,
    radialColor1: 'rgba(251, 191, 36, 1)',
    radialColor2: 'rgba(185, 28, 28, 0.9)',
    imageUrl: '',
    ...(shapeType === 'quadrilateral'
      ? {
          quadPoints: {
            tl: { ...INITIAL_QUAD_PERSPECTIVE_POINTS.tl },
            tr: { ...INITIAL_QUAD_PERSPECTIVE_POINTS.tr },
            br: { ...INITIAL_QUAD_PERSPECTIVE_POINTS.br },
            bl: { ...INITIAL_QUAD_PERSPECTIVE_POINTS.bl }
          },
          quadImageFit: true,
          quadCornerRadius: 0
        }
      : {}),
    opacity: 1,
    borderRadius: 16,
    stroke: {
      enable: false,
      width: 2,
      color: 'rgba(255, 255, 255, 1)'
    },
    glow: {
      enable: false,
      color: 'rgba(56, 189, 248, 0.75)',
      blur: 16,
      x: 0,
      y: 0
    },
    shadow: {
      enable: true,
      color: 'rgba(0, 0, 0, 0.25)',
      blur: 14,
      x: 0,
      y: 6
    }
  };
}

export function createDeviceElement(deviceType: DeviceModelType = 'pixel-10', count: number, offset: number): DeviceElementModel {
  const id = 'device-' + Date.now();
  const customId = count === 1 ? 'app_screen' : `device_${count}`;

  let width = 260;
  let height = 565;
  let borderRadius = 36;
  let bodyColor = '#1e2022';
  let buttonColor = '#3a3f45';

  if (deviceType === 'iphone-pro-max') {
    width = 265;
    height = 570;
    borderRadius = 44;
    bodyColor = '#1d1d1f';
    buttonColor = '#3a3835';
  } else if (deviceType === 'samsung-galaxy') {
    width = 260;
    height = 575;
    borderRadius = 22;
    bodyColor = '#1a1c1e';
    buttonColor = '#33373b';
  } else if (deviceType === 'pixel-tab') {
    width = 500;
    height = 325;
    borderRadius = 26;
    bodyColor = '#2b2c2e';
    buttonColor = '#424448';
  }

  return {
    id,
    customId,
    type: 'device',
    deviceType,
    x: 160 + offset,
    y: 90 + offset,
    width,
    height,
    rotation: 0,
    bodyColor,
    brushedMetal: true,
    brushedMetalOpacity: 8,
    bodyThickness: 10,
    screenBorderColor: '#000000',
    screenBorderWidth: 4,
    screenImageUrl: '',
    screenColor: '#05070a',
    screenFit: 'cover',
    showButtons: true,
    buttonColor,
    showCamera: true,
    showHomeIndicator: true,
    homeIndicatorColor: 'rgba(255, 255, 255, 0.45)',
    showFlare: true,
    flareColor: 'rgba(255, 255, 255, 0.15)',
    flareAngle: 135,
    flareSpread: 50,
    screenPadding: 4,
    borderRadius,
    glow: {
      enable: false,
      color: 'rgba(56, 189, 248, 0.75)',
      blur: 20,
      x: 0,
      y: 0
    },
    shadow: {
      enable: true,
      color: 'rgba(0, 0, 0, 0.35)',
      blur: 20,
      x: 0,
      y: 10
    }
  };
}

export function createWatchElement(
  watchType: WatchModelType = 'apple-watch',
  count: number,
  offset: number
): WatchElementModel {
  const id = 'watch-' + Date.now();
  const customId = count === 1 ? 'watch_face' : `watch_${count}`;
  const preset = WATCH_MODEL_PRESETS.find(p => p.id === watchType) || WATCH_MODEL_PRESETS[0];
  const borderRadiusPx = Math.round((preset.borderRadiusPercent / 100) * preset.defaultWidth);

  return {
    id,
    customId,
    type: 'watch',
    watchType: preset.id,
    x: 180 + offset,
    y: 110 + offset,
    width: preset.defaultWidth,
    height: preset.defaultHeight,
    rotation: 0,
    bodyColor: preset.bodyColor,
    brushedMetal: preset.brushedMetal,
    brushedMetalOpacity: 8,
    bodyThickness:
      preset.bodyThicknessPercent <= 0
        ? 0
        : Math.max(1, Math.round((preset.bodyThicknessPercent / 100) * preset.defaultWidth)),
    bodyThicknessPercent: preset.bodyThicknessPercent,
    screenBorderColor: '#000000',
    screenBorderWidth: Math.max(1, Math.round((preset.screenBorderWidthPercent / 100) * preset.defaultWidth)),
    screenBorderWidthPercent: preset.screenBorderWidthPercent,
    screenImageUrl: '',
    screenColor: '#05070a',
    screenFit: 'cover',
    showButtons: true,
    buttonColor: preset.buttonColor,
    showBand: true,
    bandColor: preset.bandColor,
    bandTexture: preset.bandTexture,
    showBandStitching: preset.showBandStitching,
    bandStitchingColor: preset.bandStitchingColor,
    bandWidthPercent: preset.bandWidthPercent,
    bandLengthPercent: preset.bandLengthPercent,
    bandCurvatureIntensity: 60,
    showLugs: preset.showLugs,
    showFlare: true,
    flareMode: preset.flareMode,
    flareColor: preset.flareColor,
    flareAngle: preset.flareAngle,
    flareSpread: preset.flareSpread,
    flareThickness: preset.flareThickness,
    borderRadius: borderRadiusPx,
    borderRadiusPercent: preset.borderRadiusPercent,
    glow: {
      enable: false,
      color: 'rgba(56, 189, 248, 0.75)',
      blur: 20,
      x: 0,
      y: 0
    },
    shadow: {
      enable: true,
      color: 'rgba(0, 0, 0, 0.35)',
      blur: 20,
      x: 0,
      y: 10
    }
  };
}
