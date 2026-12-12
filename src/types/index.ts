export interface ColorRgba {
  r: number;
  g: number;
  b: number;
  a: number;
  hex: string;
}

export type BackgroundType = 'solid' | 'linear' | 'radial' | 'image';

export type BackgroundTileMode = 'none' | 'repeat' | 'mirror';

export type ZoomBlurOriginType = 'auto-device' | 'canvas-center' | 'custom';

export interface BackgroundConfig {
  type: BackgroundType;
  solidColor: string;
  color1: string;
  color2: string;
  angle: number;
  radialShape: 'circle';
  radialColor1: string;
  radialColor2: string;
  imageUrl: string;
  imageFit: 'cover' | 'contain' | 'auto';
  imageTileMode?: BackgroundTileMode;
  imageOffsetX?: number;
  imageOffsetY?: number;
  imageScale?: number;
  imageNaturalWidth?: number;
  imageNaturalHeight?: number;
  imageBlurEnable?: boolean;
  imageBlur?: number;
  imageOverlayEnable?: boolean;
  imageOverlayColor?: string;
  zoomBlurEnable?: boolean;
  zoomBlurIntensity?: number;
  zoomBlurOrigin?: ZoomBlurOriginType;
  zoomBlurOriginX?: number;
  zoomBlurOriginY?: number;
}

export type ShapeType = 'rectangle' | 'rounded-rect' | 'circle' | 'quadrilateral' | 'pill' | 'star' | 'hexagon';

export interface QuadPoint {
  x: number;
  y: number;
}

export interface QuadPoints {
  tl: QuadPoint;
  tr: QuadPoint;
  br: QuadPoint;
  bl: QuadPoint;
}
export type FillType = 'none' | 'solid' | 'linear' | 'radial' | 'image';

export interface GradientStop {
  color: string;
  offset: number; // 0 à 100%
}

export interface GlowConfig {
  enable: boolean;
  color: string;
  blur: number;
  x: number;
  y: number;
}

export interface ShadowConfig {
  enable: boolean;
  color: string;
  blur: number;
  x: number;
  y: number;
}

export interface StrokeConfig {
  enable: boolean;
  width: number;
  color: string;
}

export interface BaseElement {
  id: string;
  customId?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
}

export interface GlowableElement {
  glow?: GlowConfig;
}

export interface ShadowableElement {
  shadow: ShadowConfig;
}

export interface VisualEffectsElement extends BaseElement, GlowableElement, ShadowableElement {
  glow?: GlowConfig;
  shadow: ShadowConfig;
}

export type TextAlign = 'left' | 'center' | 'right' | 'justify';
export type TextVerticalAlign = 'top' | 'middle' | 'bottom';

export interface TextElementModel extends VisualEffectsElement {
  type: 'text';
  text: string;
  fontFamily: string;
  fontWeight?: number | string;
  fontSize: number;
  color: string;
  letterSpacing: number;
  lineHeight: number;
  minLines: number;
  textAlign?: TextAlign;
  verticalAlign?: TextVerticalAlign;
}

export interface ShapeElementModel extends VisualEffectsElement {
  type: 'shape';
  shapeType: ShapeType;
  fillType: FillType;
  solidColor: string;
  color1: string;
  color2: string;
  angle: number;
  radialColor1: string;
  radialColor2: string;
  gradientStops?: GradientStop[];
  radialStops?: GradientStop[];
  imageUrl: string;
  imageFit?: 'cover' | 'contain' | 'auto';
  imageOffsetX?: number;
  imageOffsetY?: number;
  imageScale?: number;
  imageNaturalWidth?: number;
  imageNaturalHeight?: number;
  /** Coordonnées normalisées [0..1] des 4 angles d'un quadrilatère */
  quadPoints?: QuadPoints;
  /** En mode quadrilatère + image, projette les 4 coins de l'image dans les 4 coins de la forme (défaut: true) */
  quadImageFit?: boolean;
  /** Arrondi proportionnel des angles d'un quadrilatère en % (0..50) des longueurs des côtés adjacents (défaut: 0) */
  quadCornerRadius?: number;
  opacity: number;
  borderRadius: number;
  stroke: StrokeConfig;
}

export interface MockupScreenBaseElement extends VisualEffectsElement {
  bodyColor: string;
  brushedMetal?: boolean;
  brushedMetalOpacity?: number;
  bodyThickness?: number;
  bodyThicknessPercent?: number;
  screenBorderColor?: string;
  screenBorderWidth?: number;
  screenBorderWidthPercent?: number;
  screenImageUrl: string;
  imageAspectRatio?: number;
  screenColor?: string;
  screenFit?: 'cover' | 'contain' | 'fill';
  showButtons: boolean;
  buttonColor: string;
  showFlare?: boolean;
  flareColor?: string;
  flareAngle?: number;
  flareSpread?: number;
  borderRadius: number;
  borderRadiusPercent?: number;
}

export type DeviceModelType = 'pixel-10' | 'iphone-pro-max' | 'samsung-galaxy' | 'pixel-tab';

export interface DeviceElementModel extends MockupScreenBaseElement {
  type: 'device';
  deviceType: DeviceModelType;
  showCamera: boolean;
  showHomeIndicator?: boolean;
  homeIndicatorColor?: string;
  screenPadding: number;
}

export type WatchModelType = 'apple-watch' | 'pixel-watch' | 'galaxy-watch' | 'apple-watch-ultra';

export type WatchBandTexture = 'matte' | 'leather';

export type WatchFlareMode = 'glass' | 'flat';

export interface WatchElementModel extends MockupScreenBaseElement {
  type: 'watch';
  watchType: WatchModelType;
  /** Afficher ou masquer le bracelet haut et bas (défaut: true) */
  showBand?: boolean;
  /** Couleur du bracelet */
  bandColor: string;
  /** Matière / texture du bracelet : plastique/silicone mat ('matte', défaut) ou cuir grainé réaliste ('leather') */
  bandTexture?: WatchBandTexture;
  /** Afficher les coutures / surpiqûres du bracelet */
  showBandStitching: boolean;
  /** Couleur des coutures du bracelet */
  bandStitchingColor: string;
  /** Largeur du bracelet en % de la largeur du boîtier (défaut selon skin, ex: 56%) */
  bandWidthPercent?: number;
  /** Longueur visible de chaque brin du bracelet en % de la largeur du boîtier (défaut: 32%) */
  bandLengthPercent?: number;
  /** Intensité de la courbure 3D / enroulement poignet du bracelet (ombrage mat progressif + raccourci des coutures, 0..100, défaut: 60) */
  bandCurvatureIntensity?: number;
  /** Afficher les cornes métalliques d'attache (lugs) entre le boîtier et le bracelet */
  showLugs?: boolean;
  /** Mode de reflet du cadran : 'glass' (reflet bombé 2.5D/dôme sur le bord du verre, défaut) ou 'flat' (voile linéaire plat) */
  flareMode?: WatchFlareMode;
  /** Largeur / profondeur radiale du reflet bombé sur le bord du verre en % du cristal (3..30, défaut: 11) */
  flareThickness?: number;
}

export type CanvasElement = TextElementModel | ShapeElementModel | DeviceElementModel | WatchElementModel;

export interface ExportZone {
  x: number;
  y: number;
  width: number;
  height: number;
  preset: string;
  ratio: number;
  targetWidth: number;
  targetHeight: number;
  lockRatio?: boolean;
}

export type ActivePanel = 'bg' | 'text' | 'shape' | 'device' | 'watch' | 'export' | 'align' | null;

export type SyncStatus = 'idle' | 'synced' | 'dirty' | 'syncing' | 'error';

export interface AiModelConfig {
  id: string;
  name: string;
  description?: string;
  default?: boolean;
}

export interface EditorState {
  canvasWidth: number;
  canvasHeight: number;
  background: BackgroundConfig;
  elements: CanvasElement[];
  selectedElementId: string | null;
  selectedElementIds: string[];
  activePanel: ActivePanel;
  exportZone: ExportZone;
  isDrawingExportMode: boolean;
  theme: 'light' | 'dark';
  zoom: number;
  pan: { x: number; y: number };
  canUndo: boolean;
  canRedo: boolean;
}

export * from './template';


