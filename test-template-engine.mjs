import assert from 'assert';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { parseYaml, stringifyYaml } from './src/utils/yamlHelper.ts';
import {
  APP_VERSION,
  serializeCanvasToMaster,
  serializeCanvasToVariant,
  serializeCanvasToOverride,
  resolveComposition,
  resolveAsset
} from './src/utils/templateEngine.ts';
import { alignElements, distributeElements } from './src/utils/alignment.ts';
import { assetManager, convertUrlsToRelativeAssetPaths } from './src/utils/assetManager.ts';
import { buildBundleFromEntries } from './src/utils/bundleIo.ts';
import { computeImageCropGeometry, getMinImageScale } from './src/utils/imageCropHelper.ts';
import {
  getDeviceEffectiveDimensions,
  getWatchEffectiveDimensions,
  computeWatchSquareCaseHeight,
  getWatchBandTextureDataUrl
} from './src/utils/deviceHelper.ts';
import { createWatchElement, WATCH_MODEL_PRESETS } from './src/utils/elementFactories.ts';
import { computeCanvasSignature } from './src/hooks/useDiskSync.ts';
import {
  clampQuadCornerRadius,
  computeHomographyMatrix,
  computePerspectiveMatrix3d,
  computeRoundedQuadGeometry,
  isConvexQuad,
  quadPointsToClipPath,
  quadPointsToSvgPath
} from './src/utils/quadHelper.ts';
import {
  cloneElementsForTarget,
  generateUniqueCustomId
} from './src/utils/elementClipboardHelper.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

console.log('Testing Template Engine & YAML round-tripping...');

// 1. Fixture test bundle
const testMasterConfig = {
  name: 'Test Master Banner',
  version: '1.0',
  exportZone: {
    preset: 'banner',
    x: 50,
    y: 40,
    width: 700,
    height: 520,
    targetWidth: 1200,
    targetHeight: 900,
    ratio: 700 / 520,
    lockRatio: true
  },
  background: {
    type: 'linear',
    solidColor: 'rgba(79, 70, 229, 1)',
    color1: 'rgba(30, 27, 75, 1)',
    color2: 'rgba(79, 70, 229, 0.95)',
    angle: 135
  },
  elements: [
    {
      id: 'txt-title',
      customId: 'main_title',
      type: 'text',
      text: 'Original Master Title',
      x: 100,
      y: 170,
      width: 580,
      height: 120,
      rotation: 0,
      fontFamily: 'Space Grotesk',
      fontWeight: 700,
      fontSize: 46,
      color: 'rgba(255, 255, 255, 1)'
    },
    {
      id: 'shape-badge',
      customId: 'promo_badge',
      type: 'shape',
      shapeType: 'pill',
      x: 100,
      y: 100,
      width: 170,
      height: 44,
      fillType: 'linear',
      color1: 'rgba(244, 63, 94, 1)',
      color2: 'rgba(236, 72, 153, 1)'
    }
  ]
};

// 2. YAML parsing and dumping
const rawMasterYaml = stringifyYaml(testMasterConfig);
const parsedMaster = parseYaml(rawMasterYaml);
assert.strictEqual(parsedMaster.name, 'Test Master Banner');
assert.ok(Array.isArray(parsedMaster.elements), 'Elements should be an array');
assert.strictEqual(parsedMaster.elements.length, 2);
console.log('✔ YAML parsing & dumping verified');

// 3. Cascade resolution: Master only
const baseComp = resolveComposition(parsedMaster);
assert.strictEqual(baseComp.elements.length, 2);
const mainTitle = baseComp.elements.find(e => e.customId === 'main_title');
assert.ok(mainTitle, 'main_title should exist');
assert.strictEqual(mainTitle.text, 'Original Master Title');
assert.strictEqual(mainTitle.fontWeight, 700, 'main_title fontWeight should be preserved');
assert.strictEqual(baseComp.exportZone.lockRatio, true, 'exportZone lockRatio should be preserved');
console.log('✔ Master composition resolved');

// 4. Cascade resolution: Master + Override (01_flash_sale)
const testOverride = {
  name: 'Flash Sale Override',
  background: {
    color1: 'rgba(67, 20, 7, 1)'
  },
  elements: {
    main_title: {
      fontWeight: 300
    },
    promo_badge: {
      color1: 'rgba(239, 68, 68, 1)'
    }
  }
};
const overrideComp = resolveComposition(parsedMaster, testOverride);
assert.strictEqual(overrideComp.background.color1, 'rgba(67, 20, 7, 1)', 'Background should be overridden');
assert.strictEqual(overrideComp.elements.find(e => e.customId === 'main_title').fontWeight, 300, 'main_title fontWeight should be overridden');
const overriddenBadge = overrideComp.elements.find(e => e.customId === 'promo_badge');
assert.strictEqual(overriddenBadge.color1, 'rgba(239, 68, 68, 1)');
console.log('✔ Override merged into Master');

// 5. Cascade resolution: Master + Override + Variant (FR)
const testVariantFr = {
  name: '01 — Vente Flash (FR)',
  content: {
    main_title: 'Jusqu’à -50% ce week-end'
  }
};
const fullCompFr = resolveComposition(parsedMaster, testOverride, testVariantFr);
const frTitle = fullCompFr.elements.find(e => e.customId === 'main_title');
assert.strictEqual(frTitle.text, 'Jusqu’à -50% ce week-end', 'French variant text applied');
assert.strictEqual(fullCompFr.background.color1, 'rgba(67, 20, 7, 1)', 'Inherited override background');
console.log('✔ French Variant correctly cascaded (Master + Override + Variant)');

// 6. Cascade resolution: Master + Override + Variant (EN)
const testVariantEn = {
  name: '01 — Flash Sale (EN)',
  content: {
    main_title: 'Up to 50% off this weekend'
  }
};
const fullCompEn = resolveComposition(parsedMaster, testOverride, testVariantEn);
const enTitle = fullCompEn.elements.find(e => e.customId === 'main_title');
assert.strictEqual(enTitle.text, 'Up to 50% off this weekend', 'English variant text applied');
console.log('✔ English Variant correctly cascaded (Master + Override + Variant)');

// 7. Asset Resolution
const assetsMap = {
  'assets/fr/banner.png': 'blob:fr-banner',
  'assets/banner.png': 'blob:root-banner'
};
const resolvedSub = resolveAsset('banner.png', 'variants/fr/01_promo.yml', assetsMap);
assert.strictEqual(resolvedSub, 'blob:fr-banner', 'Should resolve subpath first');
const resolvedRoot = resolveAsset('banner.png', 'variants/es/01_promo.yml', assetsMap);
assert.strictEqual(resolvedRoot, 'blob:root-banner', 'Should fallback to root assets');
console.log('✔ Asset resolution rules compliant with BUNDLE_BLUEPRINT.md');

// 8. Alignment and Uniform Distribution tests
const testElements = [
  { id: 'el-1', type: 'text', x: 100, y: 50, width: 150, height: 40, rotation: 0 },
  { id: 'el-2', type: 'shape', x: 300, y: 120, width: 200, height: 80, rotation: 0 },
  { id: 'el-3', type: 'shape', x: 550, y: 250, width: 100, height: 60, rotation: 0 }
];

// Test Align Left to First
const alignedLeftFirst = alignElements(testElements, ['el-1', 'el-2'], 'left', 'first', { width: 800, height: 600 });
assert.strictEqual(alignedLeftFirst.find(e => e.id === 'el-1').x, 100);
assert.strictEqual(alignedLeftFirst.find(e => e.id === 'el-2').x, 100, 'el-2 should align left to first (100)');

// Test Align Center to Canvas (single element)
const alignedCenterCanvas = alignElements(testElements, ['el-1'], 'center-h', 'canvas', { width: 800, height: 600 });
assert.strictEqual(alignedCenterCanvas.find(e => e.id === 'el-1').x, 325, 'el-1 (w:150) centered in 800px should be 325');

// Test Align Multi-Selection to Canvas (aligns the group bounding box without changing relative positions)
// Group ['el-1', 'el-2']: left=100, right=500 (w=400, centerX=300), top=50, bottom=200 (h=150, centerY=125)
const groupCanvasLeft = alignElements(testElements, ['el-1', 'el-2'], 'left', 'canvas', { width: 800, height: 600 });
assert.strictEqual(groupCanvasLeft.find(e => e.id === 'el-1').x, 0, 'Group left should shift el-1 to 0');
assert.strictEqual(groupCanvasLeft.find(e => e.id === 'el-2').x, 200, 'Group left should preserve relative dx (+200) for el-2');
assert.strictEqual(groupCanvasLeft.find(e => e.id === 'el-3').x, 550, 'Unselected el-3 should remain unchanged');

const groupCanvasCenterH = alignElements(testElements, ['el-1', 'el-2'], 'center-h', 'canvas', { width: 800, height: 600 });
assert.strictEqual(groupCanvasCenterH.find(e => e.id === 'el-1').x, 200, 'Group center-h should shift el-1 by +100 to 200');
assert.strictEqual(groupCanvasCenterH.find(e => e.id === 'el-2').x, 400, 'Group center-h should shift el-2 by +100 to 400');

const groupCanvasRight = alignElements(testElements, ['el-1', 'el-2'], 'right', 'canvas', { width: 800, height: 600 });
assert.strictEqual(groupCanvasRight.find(e => e.id === 'el-1').x, 400, 'Group right should shift el-1 by +300 to 400');
assert.strictEqual(groupCanvasRight.find(e => e.id === 'el-2').x, 600, 'Group right should place el-2 right edge at 800 (x=600)');

const groupCanvasTop = alignElements(testElements, ['el-1', 'el-2'], 'top', 'canvas', { width: 800, height: 600 });
assert.strictEqual(groupCanvasTop.find(e => e.id === 'el-1').y, 0, 'Group top should shift el-1 to y=0');
assert.strictEqual(groupCanvasTop.find(e => e.id === 'el-2').y, 70, 'Group top should preserve relative dy (+70) for el-2');

const groupCanvasCenterV = alignElements(testElements, ['el-1', 'el-2'], 'center-v', 'canvas', { width: 800, height: 600 });
assert.strictEqual(groupCanvasCenterV.find(e => e.id === 'el-1').y, 225, 'Group center-v should shift el-1 by +175 to 225');
assert.strictEqual(groupCanvasCenterV.find(e => e.id === 'el-2').y, 295, 'Group center-v should shift el-2 by +175 to 295');

const groupCanvasBottom = alignElements(testElements, ['el-1', 'el-2'], 'bottom', 'canvas', { width: 800, height: 600 });
assert.strictEqual(groupCanvasBottom.find(e => e.id === 'el-1').y, 450, 'Group bottom should shift el-1 by +400 to 450');
assert.strictEqual(groupCanvasBottom.find(e => e.id === 'el-2').y, 520, 'Group bottom should place el-2 bottom edge at 600 (y=520)');

// Test Multi-Selection to Canvas with odd group width & rotated element (exact relative offsets preserved)
const rotatedGroup = [
  { id: 'r1', type: 'shape', x: 100, y: 100, width: 100, height: 100, rotation: 45 },
  { id: 'r2', type: 'shape', x: 251, y: 130, width: 100, height: 60, rotation: 0 }
];
const rotatedGroupCenter = alignElements(rotatedGroup, ['r1', 'r2'], 'center-h', 'canvas', { width: 800, height: 600 });
const r1After = rotatedGroupCenter.find(e => e.id === 'r1');
const r2After = rotatedGroupCenter.find(e => e.id === 'r2');
assert.strictEqual(r2After.x - r1After.x, 151, 'Relative X offset must be strictly preserved even with rotation and odd span');
assert.strictEqual(r1After.y, 100, 'Horizontal alignment must not alter Y');
assert.strictEqual(r2After.y, 130, 'Horizontal alignment must not alter Y');

// Test Uniform Distribution (Automatic)
const distAuto = distributeElements(
  [
    { id: 'a', type: 'text', x: 0, y: 0, width: 100, height: 50, rotation: 0 },
    { id: 'b', type: 'text', x: 120, y: 0, width: 100, height: 50, rotation: 0 },
    { id: 'c', type: 'text', x: 500, y: 0, width: 100, height: 50, rotation: 0 }
  ],
  ['a', 'b', 'c'],
  'horizontal',
  'first',
  { width: 800, height: 600 }
);
assert.strictEqual(distAuto.find(e => e.id === 'a').x, 0);
assert.strictEqual(distAuto.find(e => e.id === 'b').x, 250, 'Middle element b should have uniform gap of 150px (x=250)');
assert.strictEqual(distAuto.find(e => e.id === 'c').x, 500);

// Test Custom Fixed Gap
const distCustom = distributeElements(
  [
    { id: 'a', type: 'text', x: 50, y: 0, width: 100, height: 50, rotation: 0 },
    { id: 'b', type: 'text', x: 400, y: 0, width: 80, height: 50, rotation: 0 }
  ],
  ['a', 'b'],
  'horizontal',
  'first',
  { width: 800, height: 600 },
  25
);
assert.strictEqual(distCustom.find(e => e.id === 'a').x, 50);
assert.strictEqual(distCustom.find(e => e.id === 'b').x, 175, 'Element b should be at x = 50 + 100 + 25 = 175');
console.log('✔ Alignment & Uniform Distribution logic verified');

// 9. Canvas Dimensions Inference & Stability with Variants
const largeExportMaster = {
  name: 'Wide Banner',
  exportZone: {
    x: 13,
    y: 0,
    width: 1475,
    height: 720
  }
};
const resolvedWide = resolveComposition(largeExportMaster);
assert.strictEqual(resolvedWide.canvasWidth, 1475, `canvasWidth should be 1475px (got ${resolvedWide.canvasWidth})`);
assert.strictEqual(resolvedWide.canvasHeight, 720, `canvasHeight should be 720px (got ${resolvedWide.canvasHeight})`);

// With variant adding image without redefining width/height
const variantWithImage = {
  name: 'Variant with Image',
  images: {
    background: 'bg_giant.jpeg'
  }
};
const resolvedVariant = resolveComposition(largeExportMaster, undefined, variantWithImage);
assert.strictEqual(resolvedVariant.canvasWidth, 1475, 'Canvas width must remain 1475 even with image variant');
assert.strictEqual(resolvedVariant.canvasHeight, 720, 'Canvas height must remain 720 even with image variant');
console.log('✔ Canvas Dimensions Inference & Stability verified');

// 10. Test serializeCanvasToVariant and serializeCanvasToOverride
const mockVariantItem = {
  id: 'variant_ja_06',
  type: 'variant',
  path: 'variants/ja/06_one_more_grid.yml',
  slug: '06_one_more_grid',
  lang: 'ja',
  name: '06 — あと1問だけ (JA)',
  rawContent: '',
  config: {
    name: '06 — あと1問だけ (JA)',
    content: {
      main_title: 'Ancien titre'
    }
  }
};

const editedCanvasElements = [
  {
    id: 'txt-title',
    customId: 'main_title',
    type: 'text',
    text: '「あと1問だけ…」',
    x: 100,
    y: 170,
    fontSize: 46
  }
];

const serializedVariant = serializeCanvasToVariant(mockVariantItem, editedCanvasElements);
assert.strictEqual(serializedVariant.content.main_title, '「あと1問だけ…」', 'Variant content should update text from canvas element');
assert.strictEqual(serializedVariant.name, '06 — あと1問だけ (JA)');

const mockOverrideItem = {
  id: 'override_promo',
  type: 'override',
  path: 'overrides/promo.yml',
  slug: 'promo',
  name: 'Promo Override',
  rawContent: '',
  config: {
    name: 'Promo Override',
    background: { color1: '#000000' }
  }
};

const serializedOverride = serializeCanvasToOverride(
  mockOverrideItem,
  { type: 'solid', solidColor: '#ff0000', color1: '#ff0000', color2: '#000000', angle: 90, radialShape: 'circle', radialColor1: '#ff0000', radialColor2: '#000000', imageUrl: '', imageFit: 'cover' },
  editedCanvasElements,
  { x: 10, y: 10, width: 600, height: 400, targetWidth: 1200, targetHeight: 800, ratio: 1.5, lockRatio: true }
);
assert.strictEqual(serializedOverride.background.solidColor, '#ff0000', 'Override background should be updated');
console.log('✔ serializeCanvasToVariant & serializeCanvasToOverride verified');

// 9. Device element serialization & cascade verification
const deviceMasterConfig = {
  name: 'Device Master Test',
  background: { type: 'solid', solidColor: '#ffffff' },
  elements: [
    {
      id: 'dev-1',
      customId: 'hero_phone',
      type: 'device',
      deviceType: 'iphone-pro-max',
      x: 100,
      y: 100,
      width: 265,
      height: 570,
      rotation: 0,
      bodyColor: '#1d1d1f',
      brushedMetal: true,
      brushedMetalOpacity: 5,
      bodyThickness: 10,
      screenBorderWidth: 4,
      screenBorderColor: '#000000',
      buttonColor: '#3a3835',
      screenImageUrl: 'assets/screen_en.png',
      showButtons: true,
      showCamera: true,
      showHomeIndicator: true,
      homeIndicatorColor: 'rgba(255, 255, 255, 0.5)',
      showFlare: true,
      flareColor: 'rgba(255, 255, 255, 0.2)',
      flareAngle: 120,
      flareSpread: 60,
      screenPadding: 10,
      borderRadius: 44,
      shadow: { enable: true, color: 'rgba(0,0,0,0.3)', blur: 15, x: 0, y: 5 }
    }
  ]
};

const deviceVariant = {
  name: 'French Device Variant',
  images: {
    hero_phone: 'assets/screen_fr.png'
  },
  elements: {
    hero_phone: {
      bodyColor: '#2b2c2e',
      screenBorderColor: '#111111',
      brushedMetal: false,
      brushedMetalOpacity: 8,
      bodyThickness: 6
    }
  }
};

const resolvedDeviceComp = resolveComposition(
  deviceMasterConfig,
  undefined,
  deviceVariant,
  { 'assets/screen_fr.png': 'blob:http://localhost/fr-screen-uuid' },
  'variants/fr/promo.yml'
);

const resolvedDevice = resolvedDeviceComp.elements.find(e => e.customId === 'hero_phone');
assert.ok(resolvedDevice, 'Device should exist in resolved composition');
assert.strictEqual(resolvedDevice.type, 'device');
assert.strictEqual(resolvedDevice.deviceType, 'iphone-pro-max');
assert.strictEqual(resolvedDevice.bodyColor, '#2b2c2e', 'Device bodyColor should be updated from variant');
assert.strictEqual(resolvedDevice.screenBorderColor, '#111111', 'Device screenBorderColor should be updated');
assert.strictEqual(resolvedDevice.brushedMetal, false, 'Device brushedMetal should be updated');
assert.strictEqual(resolvedDevice.brushedMetalOpacity, 8, 'Device brushedMetalOpacity should be updated');
assert.strictEqual(resolvedDevice.bodyThickness, 6, 'Device bodyThickness should be updated');
assert.strictEqual(resolvedDevice.showHomeIndicator, true);
assert.strictEqual(resolvedDevice.screenImageUrl, 'blob:http://localhost/fr-screen-uuid', 'Device screen image should be mapped and resolved');
console.log('✔ Device element cascade & asset mapping verified');

// 11. Background image blur & foreground overlay cascade verification
const bgImageMasterConfig = {
  name: 'Background Image Options Master',
  background: {
    type: 'image',
    imageUrl: 'assets/bg.jpg',
    imageFit: 'cover',
    imageBlurEnable: true,
    imageBlur: 8,
    imageOverlayEnable: true,
    imageOverlayColor: '#FFFFFF11'
  }
};

const resolvedBgComp = resolveComposition(bgImageMasterConfig);
assert.strictEqual(resolvedBgComp.background.imageBlurEnable, true);
assert.strictEqual(resolvedBgComp.background.imageBlur, 8);
assert.strictEqual(resolvedBgComp.background.imageOverlayEnable, true);
assert.strictEqual(resolvedBgComp.background.imageOverlayColor, '#FFFFFF11');

// With override modifying blur and overlay color
const bgImageOverride = {
  background: {
    imageBlur: 15,
    imageOverlayColor: 'rgba(0, 0, 0, 0.4)'
  }
};
const resolvedBgOverrideComp = resolveComposition(bgImageMasterConfig, bgImageOverride);
assert.strictEqual(resolvedBgOverrideComp.background.imageBlurEnable, true, 'imageBlurEnable should be preserved from master');
assert.strictEqual(resolvedBgOverrideComp.background.imageBlur, 15, 'imageBlur should be updated by override');
assert.strictEqual(resolvedBgOverrideComp.background.imageOverlayColor, 'rgba(0, 0, 0, 0.4)', 'imageOverlayColor should be updated by override');
console.log('✔ Background image blur & foreground overlay cascade verified');

// 12. Text alignment (horizontal & vertical) cascade verification
const textAlignMaster = {
  name: 'Text Alignment Master',
  elements: [
    {
      id: 'txt-align',
      customId: 'hero_title',
      type: 'text',
      text: 'Aligned Text',
      textAlign: 'center',
      verticalAlign: 'middle'
    }
  ]
};

const resolvedTextAlignComp = resolveComposition(textAlignMaster);
const resolvedTextEl = resolvedTextAlignComp.elements.find(e => e.customId === 'hero_title');
assert.strictEqual(resolvedTextEl.textAlign, 'center');
assert.strictEqual(resolvedTextEl.verticalAlign, 'middle');

const textAlignOverride = {
  elements: {
    hero_title: {
      textAlign: 'right',
      verticalAlign: 'bottom'
    }
  }
};
const resolvedTextAlignOverride = resolveComposition(textAlignMaster, textAlignOverride);
const resolvedOverriddenTextEl = resolvedTextAlignOverride.elements.find(e => e.customId === 'hero_title');
assert.strictEqual(resolvedOverriddenTextEl.textAlign, 'right');
assert.strictEqual(resolvedOverriddenTextEl.verticalAlign, 'bottom');
console.log('✔ Text horizontal & vertical alignment cascade verified');

// 13. Background kinetic zoom blur cascade verification
const bgZoomBlurMaster = {
  name: 'Background Zoom Blur Master',
  background: {
    type: 'image',
    imageUrl: 'assets/bg.jpg',
    imageFit: 'cover',
    zoomBlurEnable: true,
    zoomBlurIntensity: 35,
    zoomBlurOrigin: 'auto-device',
    zoomBlurOriginX: 50,
    zoomBlurOriginY: 50
  }
};

const resolvedZoomBlurComp = resolveComposition(bgZoomBlurMaster);
assert.strictEqual(resolvedZoomBlurComp.background.zoomBlurEnable, true);
assert.strictEqual(resolvedZoomBlurComp.background.zoomBlurIntensity, 35);
assert.strictEqual(resolvedZoomBlurComp.background.zoomBlurOrigin, 'auto-device');

// With override modifying zoom blur origin & intensity
const bgZoomBlurOverride = {
  background: {
    zoomBlurIntensity: 60,
    zoomBlurOrigin: 'custom',
    zoomBlurOriginX: 40,
    zoomBlurOriginY: 65
  }
};
const resolvedZoomBlurOverride = resolveComposition(bgZoomBlurMaster, bgZoomBlurOverride);
assert.strictEqual(resolvedZoomBlurOverride.background.zoomBlurEnable, true, 'zoomBlurEnable should be preserved from master');
assert.strictEqual(resolvedZoomBlurOverride.background.zoomBlurIntensity, 60, 'zoomBlurIntensity should be updated by override');
assert.strictEqual(resolvedZoomBlurOverride.background.zoomBlurOrigin, 'custom', 'zoomBlurOrigin should be updated by override');
assert.strictEqual(resolvedZoomBlurOverride.background.zoomBlurOriginX, 40, 'zoomBlurOriginX should be updated by override');
assert.strictEqual(resolvedZoomBlurOverride.background.zoomBlurOriginY, 65, 'zoomBlurOriginY should be updated by override');
console.log('✔ Background kinetic zoom blur cascade verified');

// 14. Asset Subdirectory Preservation & AssetManager isolation verification
assetManager.clear();
// Existing asset on disk with subfolder
assetManager.registerExistingAsset('assets/sub/screen.png', new Blob(['test']), 'blob:http://sub-screen');
// Uploaded asset from UI
assetManager.registerAsset('uploaded_photo.png', new Blob(['test2']));

assert.strictEqual(
  assetManager.getAssetPathFromUrl('blob:http://sub-screen'),
  'assets/sub/screen.png',
  'Subdirectory asset path must remain intact in assetManager'
);

const configWithSubAsset = {
  background: {
    imageUrl: 'blob:http://sub-screen'
  }
};
const convertedConfig = convertUrlsToRelativeAssetPaths(configWithSubAsset);
assert.strictEqual(
  convertedConfig.background.imageUrl,
  'assets/sub/screen.png',
  'Asset URL conversion must preserve subdirectory path without flattening to root assets/'
);
console.log('✔ Asset subdirectory preservation & selective disk tracking verified');

// 15. Override serialization with resolved blob: URLs on device screenImageUrl & clean background diff
assetManager.clear();
assetManager.registerExistingAsset('assets/default_screen.png', new Blob(['scr']), 'blob:http://localhost:3000/f6ddd75d-5a64-454f-867c-c9c238461de6');
assetManager.registerExistingAsset('assets/bg_green.jpeg', new Blob(['bg']), 'blob:http://localhost:3000/bg-green-uuid');

const masterForOverrideTest = {
  name: 'Master With Device',
  background: {
    type: 'linear',
    solidColor: 'rgba(79, 70, 229, 1)',
    color1: 'rgba(99, 102, 241, 1)',
    color2: 'rgba(236, 72, 153, 0.95)',
    angle: 135,
    radialShape: 'circle',
    radialColor1: 'rgba(244, 63, 94, 1)',
    radialColor2: 'rgba(30, 27, 75, 1)',
    imageUrl: '',
    imageFit: 'cover'
  },
  elements: [
    {
      id: 'dev-1',
      customId: 'app_screen',
      type: 'device',
      deviceType: 'pixel_10',
      x: 100,
      y: 100,
      width: 300,
      height: 600,
      rotation: 0,
      screenImageUrl: 'assets/default_screen.png'
    }
  ]
};

const resolvedForCanvas = resolveComposition(
  masterForOverrideTest,
  undefined,
  undefined,
  { 'assets/default_screen.png': 'blob:http://localhost:3000/f6ddd75d-5a64-454f-867c-c9c238461de6' }
);

// Simulate user uploading a green background image in the override without touching app_screen
const canvasBgWithGreenImage = {
  ...resolvedForCanvas.background,
  type: 'image',
  imageUrl: 'blob:http://localhost:3000/bg-green-uuid',
  imageNaturalWidth: 1080,
  imageNaturalHeight: 1920
};

const overrideResult = convertUrlsToRelativeAssetPaths(
  serializeCanvasToOverride(
    {
      id: 'override_green',
      type: 'override',
      path: 'overrides/green.yml',
      slug: 'green',
      name: 'Green Override',
      rawContent: '',
      config: { name: 'Green Override' }
    },
    canvasBgWithGreenImage,
    resolvedForCanvas.elements,
    resolvedForCanvas.exportZone,
    masterForOverrideTest
  )
);

assert.strictEqual(overrideResult.elements, undefined, 'Unmodified app_screen with resolved blob URL must not appear in override elements');
assert.strictEqual(overrideResult.background.type, 'image');
assert.strictEqual(overrideResult.background.imageUrl, 'assets/bg_green.jpeg');
assert.strictEqual(overrideResult.background.solidColor, undefined, 'Unchanged master background properties must not pollute override');

// Test Master -> Override -> Variant minimal diff serialization
assetManager.registerExistingAsset('assets/fr/screen_fr.png', new Blob(['scr_fr']), 'blob:http://localhost:3000/screen-fr-uuid');
const masterWithTextAndDevice = {
  ...masterForOverrideTest,
  elements: [
    ...masterForOverrideTest.elements,
    { id: 'txt-1', customId: 'title', type: 'text', text: 'Default Title', x: 50, y: 50, width: 300, height: 80, rotation: 0, fontSize: 40 },
    { id: 'txt-2', customId: 'badge', type: 'text', text: 'PRO', x: 50, y: 150, width: 100, height: 40, rotation: 0, fontSize: 20 }
  ]
};

const variantInitialConfig = {
  name: 'FR Green Variant',
  content: { title: 'Titre FR' },
  images: { app_screen: 'screen_fr.png' }
};

const resolvedVariantCanvas = resolveComposition(
  masterWithTextAndDevice,
  overrideResult,
  variantInitialConfig,
  {
    'assets/default_screen.png': 'blob:http://localhost:3000/f6ddd75d-5a64-454f-867c-c9c238461de6',
    'assets/bg_green.jpeg': 'blob:http://localhost:3000/bg-green-uuid',
    'assets/fr/screen_fr.png': 'blob:http://localhost:3000/screen-fr-uuid'
  },
  'variants/fr/green.yml'
);

const variantSerialized = convertUrlsToRelativeAssetPaths(
  serializeCanvasToVariant(
    {
      id: 'variant_fr_green',
      type: 'variant',
      path: 'variants/fr/green.yml',
      slug: 'green',
      lang: 'fr',
      name: 'FR Green Variant',
      rawContent: '',
      config: variantInitialConfig
    },
    resolvedVariantCanvas.elements,
    masterWithTextAndDevice,
    overrideResult,
    resolvedVariantCanvas.background,
    resolvedVariantCanvas.exportZone,
    resolvedVariantCanvas.canvasWidth,
    resolvedVariantCanvas.canvasHeight
  )
);

assert.deepStrictEqual(variantSerialized.content, { title: 'Titre FR' }, 'Only text differing from Master+Override should be serialized in variant content');
assert.strictEqual(variantSerialized.background, undefined, 'Background inherited from Override should not be duplicated in Variant');
assert.strictEqual(variantSerialized.exportZone, undefined, 'Unchanged exportZone should not be duplicated in Variant');
assert.strictEqual(variantSerialized.elements, undefined, 'Device image already mapped in variant.images should not leak into variant.elements');
assert.deepStrictEqual(variantSerialized.images, { app_screen: 'screen_fr.png' }, 'Relative variant.images mapping should remain intact');
console.log('✔ Clean Master -> Override -> Variant minimal diff serialization verified');

// 13. Comprehensive Layout, Position, Distance, Width/Height & Master Path Preservation Suite
async function runLayoutAndBundleGeometryTests() {
  const fixtureDir = path.join(__dirname, 'tests', 'fixtures', 'layout-bundle');

  function loadEntriesFromDir(dirPath) {
    const entries = [];
    function walk(curr, relPrefix) {
      for (const dirent of fs.readdirSync(curr, { withFileTypes: true })) {
        if (dirent.name.startsWith('.')) continue;
        const full = path.join(curr, dirent.name);
        const rel = relPrefix ? `${relPrefix}/${dirent.name}` : dirent.name;
        if (dirent.isDirectory()) {
          walk(full, rel);
        } else if (dirent.isFile()) {
          if (/\.(ya?ml|json)$/i.test(rel)) {
            const text = fs.readFileSync(full, 'utf-8');
            entries.push({ path: rel, getContent: async () => text });
          } else if (/\.(png|jpe?g|webp|svg|gif)$/i.test(rel)) {
            const buf = fs.readFileSync(full);
            entries.push({
              path: rel,
              getContent: async () => '',
              getBlob: async () => new Blob([buf])
            });
          }
        }
      }
    }
    walk(dirPath, '');
    return entries;
  }

  const entries = loadEntriesFromDir(fixtureDir);
  const loadedBundle = await buildBundleFromEntries(entries, 'layout-bundle');

  // Verify custom root master file (yatzy.yml) is preserved and recognized
  assert.ok(loadedBundle.master, 'Master item should be loaded from yatzy.yml');
  assert.strictEqual(loadedBundle.master.path, 'yatzy.yml', 'Master path must remain yatzy.yml (never overwritten)');
  assert.strictEqual(loadedBundle.variants.length, 1, 'Should load 1 variant');

  const daVariant = loadedBundle.variants[0];
  const resolved = resolveComposition(
    loadedBundle.master.config,
    loadedBundle.overrides[daVariant.slug]?.config,
    daVariant.config,
    loadedBundle.assets,
    daVariant.path
  );

  // Verify canvas & exportZone dimensions
  assert.strictEqual(resolved.canvasWidth, 1024, 'Canvas width must be 1024');
  assert.strictEqual(resolved.canvasHeight, 500, 'Canvas height must be 500');
  assert.strictEqual(resolved.exportZone.x, 0);
  assert.strictEqual(resolved.exportZone.y, 0);
  assert.strictEqual(resolved.exportZone.width, 1024);
  assert.strictEqual(resolved.exportZone.height, 500);
  assert.strictEqual(resolved.exportZone.targetWidth, 1024);
  assert.strictEqual(resolved.exportZone.targetHeight, 500);

  // Verify exact positions, widths, heights & pairwise distances of the 6 dice shapes
  const diceCustomIds = ['hero_badge', 'shape_3', 'shape_4', 'shape_5', 'shape_2', 'shape_6'];
  const expectedDiceX = [310, 376, 443, 510, 577, 643];
  const diceElements = diceCustomIds.map(cid => {
    const el = resolved.elements.find(e => e.customId === cid);
    assert.ok(el, `Dice element ${cid} must exist`);
    return el;
  });

  diceElements.forEach((die, idx) => {
    assert.strictEqual(die.x, expectedDiceX[idx], `Die ${die.customId} x position must be ${expectedDiceX[idx]}`);
    assert.strictEqual(die.y, 219, `Die ${die.customId} y position must be 219 (horizontal alignment)`);
    assert.strictEqual(die.width, 62, `Die ${die.customId} width must be 62`);
    assert.strictEqual(die.height, 62, `Die ${die.customId} height must be 62`);
    assert.strictEqual(die.rotation || 0, 0, `Die ${die.customId} rotation must be 0`);
  });

  // Verify horizontal distances (gaps) between consecutive dice
  const expectedGaps = [4, 5, 5, 5, 4]; // (376 - (310+62)=4), (443 - (376+62)=5), etc.
  for (let i = 0; i < diceElements.length - 1; i++) {
    const leftDie = diceElements[i];
    const rightDie = diceElements[i + 1];
    const horizontalGap = rightDie.x - (leftDie.x + leftDie.width);
    const verticalDelta = Math.abs(rightDie.y - leftDie.y);
    assert.strictEqual(
      horizontalGap,
      expectedGaps[i],
      `Horizontal gap between ${leftDie.customId} and ${rightDie.customId} must be ${expectedGaps[i]}px`
    );
    assert.strictEqual(verticalDelta, 0, `Dice ${leftDie.customId} and ${rightDie.customId} must have 0px vertical delta`);
  }

  // Total span of the dice row: from x=310 to x=643+62=705 -> total width = 395px
  const diceRowLeft = diceElements[0].x;
  const diceRowRight = diceElements[diceElements.length - 1].x + diceElements[diceElements.length - 1].width;
  assert.strictEqual(diceRowRight - diceRowLeft, 395, 'Total horizontal span of the 6 dice must be 395px');

  // Verify Title and Subtitle positions, dimensions, and vertical distances to the dice row
  const titleEl = resolved.elements.find(e => e.customId === 'title');
  const subtitleEl = resolved.elements.find(e => e.customId === 'subtitle');
  assert.ok(titleEl && subtitleEl, 'Title and subtitle elements must exist');

  assert.strictEqual(titleEl.x, 230);
  assert.strictEqual(titleEl.y, 44);
  assert.strictEqual(titleEl.width, 550);
  assert.strictEqual(titleEl.height, 145);
  assert.strictEqual(titleEl.text, 'Yatzy\nTerningspil');

  assert.strictEqual(subtitleEl.x, 286);
  assert.strictEqual(subtitleEl.y, 313);
  assert.strictEqual(subtitleEl.width, 448);
  assert.strictEqual(subtitleEl.height, 139);
  assert.ok(subtitleEl.text.includes('11 terningspil-regler'));

  // Vertical distance from title bottom (44 + 145 = 189) to dice top (219) = 30px
  const gapTitleToDice = diceElements[0].y - (titleEl.y + titleEl.height);
  assert.strictEqual(gapTitleToDice, 30, 'Vertical distance from title bottom to dice top must be 30px');

  // Vertical distance from dice bottom (219 + 62 = 281) to subtitle top (313) = 32px
  const gapDiceToSubtitle = subtitleEl.y - (diceElements[0].y + diceElements[0].height);
  assert.strictEqual(gapDiceToSubtitle, 32, 'Vertical distance from dice bottom to subtitle top must be 32px');

  // Verify intrinsic image dimensions do not alter canvas signature (prevents unintended auto-sync after load)
  const sigBeforeImgLoad = computeCanvasSignature(
    resolved.background,
    resolved.elements,
    resolved.exportZone,
    resolved.canvasWidth,
    resolved.canvasHeight,
    loadedBundle.master.name
  );
  const sigAfterImgLoad = computeCanvasSignature(
    { ...resolved.background, imageNaturalWidth: 1024, imageNaturalHeight: 500 },
    resolved.elements,
    resolved.exportZone,
    resolved.canvasWidth,
    resolved.canvasHeight,
    loadedBundle.master.name
  );
  assert.strictEqual(
    sigBeforeImgLoad,
    sigAfterImgLoad,
    'Canvas signature must remain identical when imageNaturalWidth/Height are populated on image load'
  );

  // Verify image crop geometry for cover & contain modes
  const coverGeom = computeImageCropGeometry(1024, 500, 1024, 500, 1.0, 0, 0, 'cover');
  assert.strictEqual(coverGeom.renderW, 1024);
  assert.strictEqual(coverGeom.renderH, 500);
  assert.strictEqual(coverGeom.currentLeft, 0);
  assert.strictEqual(coverGeom.currentTop, 0);

  // Verify Device element geometry (1408x2952 portrait screen layout)
  const deviceEl = {
    id: 'device-test',
    customId: 'app_screen',
    type: 'device',
    deviceType: 'pixel-10',
    x: 204,
    y: 731,
    width: 1001,
    height: 2122,
    rotation: 0,
    bodyThickness: 9,
    screenBorderWidth: 4,
    borderRadius: 36,
    bodyThicknessPercent: 3.5,
    borderRadiusPercent: 13.846153846153847,
    screenBorderWidthPercent: 1.5384615384615385,
    imageAspectRatio: 0.44554455445544555
  };
  const devDims = getDeviceEffectiveDimensions(deviceEl);
  assert.ok(devDims.effectiveBodyThickness > 0, 'Device body thickness must be positive');
  assert.ok(devDims.effectiveBorderRadius > 0, 'Device border radius must be positive');
  const activeScreenW = deviceEl.width - 2 * (devDims.effectiveBodyThickness + devDims.effectiveScreenBorderWidth);
  const activeScreenH = deviceEl.height - 2 * (devDims.effectiveBodyThickness + devDims.effectiveScreenBorderWidth);
  assert.ok(activeScreenW > 800 && activeScreenW < 1001, 'Active screen width must be inset by body+bezel');
  assert.ok(activeScreenH > 1900 && activeScreenH < 2122, 'Active screen height must be inset by body+bezel');

  // Verify master.yml serialization references package.json version (APP_VERSION)
  const pkgJson = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf-8'));
  assert.strictEqual(
    APP_VERSION,
    pkgJson.version,
    'APP_VERSION must match package.json version'
  );
  const serializedMaster = serializeCanvasToMaster(
    'Version Check Master',
    testMasterConfig.background,
    testMasterConfig.elements,
    testMasterConfig.exportZone,
    800,
    600
  );
  assert.strictEqual(
    serializedMaster.version,
    pkgJson.version,
    'serializeCanvasToMaster must record package.json version in master.yml'
  );
  const roundTrippedMaster = parseYaml(stringifyYaml(serializedMaster));
  assert.strictEqual(
    roundTrippedMaster.version,
    pkgJson.version,
    'master.yml YAML round-trip must preserve build version'
  );

  console.log('✔ Layout, positions, distances, widths/heights, master version & yatzy.yml preservation verified');

  // 16. Element deletion & addition persistence in Overrides and Variants (removedElements)
  const masterForDeletionTest = {
    name: 'Master With All Element Types',
    background: testMasterConfig.background,
    exportZone: testMasterConfig.exportZone,
    elements: [
      {
        id: 'txt-main',
        customId: 'main_title',
        type: 'text',
        text: 'Hello',
        x: 50,
        y: 50,
        width: 300,
        height: 80,
        rotation: 0,
        fontSize: 40
      },
      {
        id: 'shp-badge',
        customId: 'promo_badge',
        type: 'shape',
        shapeType: 'circle',
        x: 100,
        y: 150,
        width: 120,
        height: 120,
        rotation: 0,
        fillType: 'solid',
        solidColor: '#ff0000'
      },
      {
        id: 'dev-phone',
        customId: 'hero_phone',
        type: 'device',
        deviceType: 'pixel-10',
        x: 400,
        y: 100,
        width: 260,
        height: 520,
        rotation: 0,
        screenImageUrl: ''
      }
    ]
  };

  // Override deletes the shape (promo_badge) and the device (hero_phone), keeps main_title, and adds a new shape
  const extraShape = {
    id: 'shp-extra',
    customId: 'override_pill',
    type: 'shape',
    shapeType: 'pill',
    x: 20,
    y: 20,
    width: 140,
    height: 40,
    rotation: 0,
    fillType: 'solid',
    solidColor: '#00ff00'
  };
  const overrideCanvasElements = [
    masterForDeletionTest.elements[0], // main_title kept
    extraShape // new shape added in override
  ];

  const serializedOverrideWithRemoval = serializeCanvasToOverride(
    {
      id: 'override_minimal',
      type: 'override',
      path: 'overrides/minimal.yml',
      slug: 'minimal',
      name: 'Minimal Override',
      rawContent: '',
      config: {
        name: 'Minimal Override',
        elements: { promo_badge: { solidColor: '#0000ff' } },
        images: { hero_phone: 'old_screen.png' }
      }
    },
    masterForDeletionTest.background,
    overrideCanvasElements,
    masterForDeletionTest.exportZone,
    masterForDeletionTest
  );

  assert.deepStrictEqual(
    serializedOverrideWithRemoval.removedElements,
    ['promo_badge', 'hero_phone'],
    'Override must persist removedElements for deleted shape and device'
  );
  assert.strictEqual(
    serializedOverrideWithRemoval.elements.promo_badge,
    undefined,
    'Deleted element stale override entry must be cleaned from elements'
  );
  assert.strictEqual(
    serializedOverrideWithRemoval.images,
    undefined,
    'Deleted element stale image mapping must be cleaned from images'
  );
  assert.ok(
    serializedOverrideWithRemoval.elements.override_pill,
    'Added element in override must be serialized in elements'
  );

  // YAML round-trip + resolveComposition for Override
  const roundTrippedOverride = parseYaml(stringifyYaml(serializedOverrideWithRemoval));
  const resolvedOverrideAfterDelete = resolveComposition(masterForDeletionTest, roundTrippedOverride);
  assert.strictEqual(
    resolvedOverrideAfterDelete.elements.length,
    2,
    'Resolved override must exclude removed master elements and include added element'
  );
  assert.strictEqual(
    resolvedOverrideAfterDelete.elements.find(e => e.customId === 'promo_badge'),
    undefined,
    'Removed shape must not be included from master'
  );
  assert.strictEqual(
    resolvedOverrideAfterDelete.elements.find(e => e.customId === 'hero_phone'),
    undefined,
    'Removed device must not be included from master'
  );
  assert.ok(
    resolvedOverrideAfterDelete.elements.find(e => e.customId === 'override_pill'),
    'Added shape must be present when loading override'
  );

  // Variant inheriting this override deletes main_title too
  const variantCanvasElements = [extraShape];
  const serializedVariantWithRemoval = serializeCanvasToVariant(
    {
      id: 'variant_fr_minimal',
      type: 'variant',
      path: 'variants/fr/minimal.yml',
      slug: 'minimal',
      lang: 'fr',
      name: 'FR Minimal',
      rawContent: '',
      config: { name: 'FR Minimal', content: { main_title: 'Bonjour' } }
    },
    variantCanvasElements,
    masterForDeletionTest,
    roundTrippedOverride,
    resolvedOverrideAfterDelete.background,
    resolvedOverrideAfterDelete.exportZone
  );

  assert.deepStrictEqual(
    serializedVariantWithRemoval.removedElements,
    ['main_title'],
    'Variant must only record elements removed relative to Master+Override'
  );
  assert.strictEqual(
    serializedVariantWithRemoval.content,
    undefined,
    'Deleted text element must be cleaned from variant content'
  );

  const roundTrippedVariant = parseYaml(stringifyYaml(serializedVariantWithRemoval));
  const resolvedVariantAfterDelete = resolveComposition(
    masterForDeletionTest,
    roundTrippedOverride,
    roundTrippedVariant
  );
  assert.strictEqual(resolvedVariantAfterDelete.elements.length, 1);
  assert.strictEqual(resolvedVariantAfterDelete.elements[0].customId, 'override_pill');

  console.log('✔ Element deletion (removedElements) & addition persistence in Overrides and Variants verified');

  // 17. Quadrilateral shape (4 movable vertices + perspective homography image fit + YAML cascade)
  const quadPts = {
    tl: { x: 0.12, y: 0.08 },
    tr: { x: 0.86, y: 0.04 },
    br: { x: 0.98, y: 0.92 },
    bl: { x: 0.02, y: 0.96 }
  };
  assert.strictEqual(isConvexQuad(quadPts), true, 'Valid perspective quad must be convex');
  assert.strictEqual(
    isConvexQuad({
      tl: { x: 0, y: 0 },
      tr: { x: 1, y: 1 },
      br: { x: 1, y: 0 },
      bl: { x: 0, y: 1 }
    }),
    false,
    'Self-intersecting bowtie quad must not be convex'
  );

  const quadW = 400;
  const quadH = 300;
  const h = computeHomographyMatrix(quadW, quadH, quadPts);
  assert.ok(h && h.length === 9, 'Homography matrix must be solved for convex quad');

  const projectPoint = (x, y) => {
    const w = h[6] * x + h[7] * y + h[8];
    return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w];
  };
  const expectedCorners = [
    [[0, 0], [quadPts.tl.x * quadW, quadPts.tl.y * quadH]],
    [[quadW, 0], [quadPts.tr.x * quadW, quadPts.tr.y * quadH]],
    [[quadW, quadH], [quadPts.br.x * quadW, quadPts.br.y * quadH]],
    [[0, quadH], [quadPts.bl.x * quadW, quadPts.bl.y * quadH]]
  ];
  for (const [[sx, sy], [ex, ey]] of expectedCorners) {
    const [px, py] = projectPoint(sx, sy);
    assert.ok(Math.abs(px - ex) < 1e-6 && Math.abs(py - ey) < 1e-6, 'Projected corner must match target quad vertex');
  }

  const matrix3dCss = computePerspectiveMatrix3d(quadW, quadH, quadPts);
  assert.ok(matrix3dCss && matrix3dCss.startsWith('matrix3d('), 'computePerspectiveMatrix3d must return valid CSS matrix3d');
  assert.ok(quadPointsToClipPath(quadPts).startsWith('polygon('), 'quadPointsToClipPath must produce polygon() when cornerRadius is 0');
  assert.ok(
    quadPointsToClipPath(quadPts, quadW, quadH, 0).startsWith('polygon('),
    'quadPointsToClipPath with explicit 0 radius must remain polygon()'
  );

  // Proportional quad corner radius checks
  assert.strictEqual(clampQuadCornerRadius(undefined), 0);
  assert.strictEqual(clampQuadCornerRadius(-10), 0);
  assert.strictEqual(clampQuadCornerRadius(80), 50);
  assert.strictEqual(clampQuadCornerRadius(12.5), 12.5);

  const trapPts = {
    tl: { x: 0.25, y: 0 },
    tr: { x: 0.75, y: 0 },
    br: { x: 1, y: 1 },
    bl: { x: 0, y: 1 }
  };
  const trapSegs = computeRoundedQuadGeometry(trapPts, 200, 200, 20);
  // Top edge length = 100, bottom = 200, left/right = hypot(50, 200) ≈ 206.155
  // Top corners tangentLength = 0.20 * min(100, 206.155) = 20; Bottom corners = 0.20 * min(200, 206.155) = 40
  assert.ok(Math.abs(trapSegs[0].tangentLength - 20) < 1e-6, 'Top-left corner tangent must be 20% of top edge (20px)');
  assert.ok(Math.abs(trapSegs[1].tangentLength - 20) < 1e-6, 'Top-right corner tangent must be 20% of top edge (20px)');
  assert.ok(Math.abs(trapSegs[2].tangentLength - 40) < 1e-6, 'Bottom-right corner tangent must be 20% of bottom edge (40px)');
  assert.ok(Math.abs(trapSegs[3].tangentLength - 40) < 1e-6, 'Bottom-left corner tangent must be 20% of bottom edge (40px)');
  assert.ok(
    trapSegs[0].tangentLength < trapSegs[3].tangentLength,
    'Shorter side corners must have proportionally smaller rounding than longer side corners'
  );

  const trapSegsScaled = computeRoundedQuadGeometry(trapPts, 400, 400, 20);
  assert.ok(
    Math.abs(trapSegsScaled[0].tangentLength - trapSegs[0].tangentLength * 2) < 1e-6,
    'Quad corner tangent length must scale proportionally with shape dimensions'
  );

  const roundedClipPath = quadPointsToClipPath(trapPts, 200, 200, 20);
  assert.ok(roundedClipPath.startsWith('path("M '), 'Rounded quad clip-path must use CSS path()');
  assert.ok(roundedClipPath.includes(' C '), 'Rounded quad clip-path must contain cubic Bezier curves');
  const sharpSvgPath = quadPointsToSvgPath(trapPts, 200, 200, 0);
  assert.ok(sharpSvgPath.startsWith('M ') && !sharpSvgPath.includes(' C '), '0% corner radius SVG path must have straight segments');

  const quadMaster = serializeCanvasToMaster(
    'Quad Master',
    testMasterConfig.background,
    [
      {
        id: 'shp-quad',
        customId: 'paper_sheet',
        type: 'shape',
        shapeType: 'quadrilateral',
        x: 100,
        y: 100,
        width: quadW,
        height: quadH,
        rotation: 0,
        fillType: 'image',
        solidColor: '#ffffff',
        color1: '#000',
        color2: '#fff',
        angle: 0,
        radialColor1: '#000',
        radialColor2: '#fff',
        imageUrl: 'assets/sheet.png',
        quadPoints: quadPts,
        quadImageFit: true,
        quadCornerRadius: 12,
        opacity: 1,
        borderRadius: 0,
        stroke: { enable: true, width: 4, color: '#ffffff' },
        glow: { enable: false, color: '#000', blur: 0, x: 0, y: 0 },
        shadow: { enable: true, color: 'rgba(0,0,0,0.3)', blur: 12, x: 0, y: 6 }
      }
    ],
    testMasterConfig.exportZone,
    800,
    600
  );

  const quadMasterParsed = parseYaml(stringifyYaml(quadMaster));
  assert.strictEqual(quadMasterParsed.elements[0].quadCornerRadius, 12, 'quadCornerRadius must persist in master.yml');

  const quadOverride = {
    name: 'Tilted Override',
    elements: {
      paper_sheet: {
        quadPoints: {
          tl: { x: 0.2, y: 0.15 }
        },
        quadImageFit: false,
        quadCornerRadius: 25
      }
    }
  };
  const resolvedQuadOverride = resolveComposition(quadMasterParsed, quadOverride);
  const resolvedSheet = resolvedQuadOverride.elements.find(e => e.customId === 'paper_sheet');
  assert.strictEqual(resolvedSheet.shapeType, 'quadrilateral');
  assert.strictEqual(resolvedSheet.quadPoints.tl.x, 0.2, 'Overridden quad corner tl.x must be merged');
  assert.strictEqual(resolvedSheet.quadPoints.br.x, 0.98, 'Unmodified quad corners must be preserved from master');
  assert.strictEqual(resolvedSheet.quadImageFit, false, 'quadImageFit override must be applied');
  assert.strictEqual(resolvedSheet.quadCornerRadius, 25, 'quadCornerRadius override must be applied');

  // Diff serialization for quadCornerRadius in override
  const quadOverrideDiff = serializeCanvasToOverride(
    { path: 'overrides/tilted.yml', slug: 'tilted', name: 'Tilted Override', config: { name: 'Tilted Override' } },
    resolvedQuadOverride.background,
    resolvedQuadOverride.elements,
    resolvedQuadOverride.exportZone,
    quadMasterParsed,
    800,
    600
  );
  assert.strictEqual(
    quadOverrideDiff.elements.paper_sheet.quadCornerRadius,
    25,
    'serializeCanvasToOverride must capture quadCornerRadius diff'
  );

  const sigQuad1 = computeCanvasSignature(
    resolvedQuadOverride.background,
    resolvedQuadOverride.elements,
    resolvedQuadOverride.exportZone,
    800,
    600,
    'Quad'
  );
  const movedQuadElements = [
    {
      ...resolvedSheet,
      quadPoints: { ...resolvedSheet.quadPoints, tr: { x: 0.75, y: 0.1 } }
    }
  ];
  const sigQuad2 = computeCanvasSignature(
    resolvedQuadOverride.background,
    movedQuadElements,
    resolvedQuadOverride.exportZone,
    800,
    600,
    'Quad'
  );
  assert.notStrictEqual(sigQuad1, sigQuad2, 'Moving a quad vertex must change canvas signature (dirty state)');

  const roundedQuadElements = [
    {
      ...resolvedSheet,
      quadCornerRadius: 35
    }
  ];
  const sigQuad3 = computeCanvasSignature(
    resolvedQuadOverride.background,
    roundedQuadElements,
    resolvedQuadOverride.exportZone,
    800,
    600,
    'Quad'
  );
  assert.notStrictEqual(sigQuad1, sigQuad3, 'Changing quadCornerRadius must change canvas signature (dirty state)');
  console.log('✔ Quadrilateral shape (homography 3D, vertices, proportional corner radius, quadImageFit & YAML cascade) verified');

  // 18. Element copy/paste helper (intra-document & cross-master/override/variant)
  const existingSet = new Set(['hero_badge', 'hero_badge_copy']);
  assert.strictEqual(
    generateUniqueCustomId('hero_badge', existingSet, false),
    'hero_badge_copy_2',
    'Same-document duplicate must pick next available _copy_N suffix'
  );
  assert.strictEqual(
    generateUniqueCustomId('new_badge', existingSet, true),
    'new_badge',
    'Cross-document copy must preserve original customId when unused in target'
  );
  const srcEl = testMasterConfig.elements[1]; // promo_badge at x:100, y:100
  const crossClones = cloneElementsForTarget([srcEl], [testMasterConfig.elements[0]], {
    offsetPx: 0,
    preferOriginalCustomId: true
  });
  assert.strictEqual(crossClones[0].x, 100);
  assert.strictEqual(crossClones[0].y, 100);
  assert.strictEqual(crossClones[0].customId, 'promo_badge');
  assert.notStrictEqual(crossClones[0].id, srcEl.id);

  const sameDocClones = cloneElementsForTarget([srcEl], testMasterConfig.elements, {
    offsetPx: 24,
    preferOriginalCustomId: false
  });
  assert.strictEqual(sameDocClones[0].x, 124);
  assert.strictEqual(sameDocClones[0].y, 124);
  assert.strictEqual(sameDocClones[0].customId, 'promo_badge_copy');
  console.log('✔ Element copy/paste (intra- & cross-document) helper verified');

  // 19. Element z-order (elementOrder) persistence in Overrides and Variants
  const zOrderMaster = {
    name: 'Z-Order Master',
    background: testMasterConfig.background,
    exportZone: testMasterConfig.exportZone,
    elements: [
      { id: 'el-a', customId: 'layer_a', type: 'shape', shapeType: 'rectangle', x: 0, y: 0, width: 200, height: 200, rotation: 0, fillType: 'solid', solidColor: '#111' },
      { id: 'el-b', customId: 'layer_b', type: 'device', deviceType: 'pixel-10', x: 50, y: 50, width: 200, height: 400, rotation: 0, screenImageUrl: '' }
    ]
  };

  // Case A: Override reverses master layers (layer_b sent behind layer_a)
  const reversedOverride = serializeCanvasToOverride(
    {
      id: 'override_z',
      type: 'override',
      path: 'overrides/z.yml',
      slug: 'z',
      name: 'Z Override',
      rawContent: '',
      config: { name: 'Z Override' }
    },
    zOrderMaster.background,
    [zOrderMaster.elements[1], zOrderMaster.elements[0]],
    zOrderMaster.exportZone,
    zOrderMaster
  );
  assert.deepStrictEqual(
    reversedOverride.elementOrder,
    ['layer_b', 'layer_a'],
    'Override must persist elementOrder when layer order differs from Master'
  );
  const resolvedZOverride = resolveComposition(zOrderMaster, parseYaml(stringifyYaml(reversedOverride)));
  assert.deepStrictEqual(
    resolvedZOverride.elements.map(e => e.customId),
    ['layer_b', 'layer_a'],
    'Resolved override must apply persisted elementOrder'
  );

  // Case B: Override adds a new shape and sends it BELOW master elements
  const addedBehind = {
    id: 'el-bg-card',
    customId: 'bg_card',
    type: 'shape',
    shapeType: 'quadrilateral',
    x: 10,
    y: 10,
    width: 300,
    height: 300,
    rotation: 0,
    fillType: 'solid',
    solidColor: '#222'
  };
  const overrideAddedBehind = serializeCanvasToOverride(
    {
      id: 'override_behind',
      type: 'override',
      path: 'overrides/behind.yml',
      slug: 'behind',
      name: 'Behind Override',
      rawContent: '',
      config: { name: 'Behind Override' }
    },
    zOrderMaster.background,
    [addedBehind, zOrderMaster.elements[0], zOrderMaster.elements[1]],
    zOrderMaster.exportZone,
    zOrderMaster
  );
  assert.deepStrictEqual(
    overrideAddedBehind.elementOrder,
    ['bg_card', 'layer_a', 'layer_b'],
    'Added element moved behind master elements must persist elementOrder'
  );
  const resolvedBehind = resolveComposition(zOrderMaster, parseYaml(stringifyYaml(overrideAddedBehind)));
  assert.deepStrictEqual(
    resolvedBehind.elements.map(e => e.customId),
    ['bg_card', 'layer_a', 'layer_b'],
    'Reloaded override must keep added element behind master elements'
  );

  // Case C: Restoring natural order clears elementOrder from diff
  const naturalOverride = serializeCanvasToOverride(
    {
      id: 'override_z',
      type: 'override',
      path: 'overrides/z.yml',
      slug: 'z',
      name: 'Z Override',
      rawContent: '',
      config: reversedOverride
    },
    zOrderMaster.background,
    [zOrderMaster.elements[0], zOrderMaster.elements[1]],
    zOrderMaster.exportZone,
    zOrderMaster
  );
  assert.strictEqual(
    naturalOverride.elementOrder,
    undefined,
    'elementOrder must be omitted when layer order matches Master'
  );

  // Case D: Variant inheriting reversed override can re-order further
  const variantReordered = serializeCanvasToVariant(
    {
      id: 'variant_fr_behind',
      type: 'variant',
      path: 'variants/fr/behind.yml',
      slug: 'behind',
      lang: 'fr',
      name: 'FR Behind',
      rawContent: '',
      config: { name: 'FR Behind' }
    },
    [zOrderMaster.elements[0], addedBehind, zOrderMaster.elements[1]],
    zOrderMaster,
    overrideAddedBehind,
    zOrderMaster.background,
    zOrderMaster.exportZone
  );
  assert.deepStrictEqual(variantReordered.elementOrder, ['layer_a', 'bg_card', 'layer_b']);
  const resolvedVariantOrder = resolveComposition(
    zOrderMaster,
    overrideAddedBehind,
    parseYaml(stringifyYaml(variantReordered))
  );
  assert.deepStrictEqual(
    resolvedVariantOrder.elements.map(e => e.customId),
    ['layer_a', 'bg_card', 'layer_b']
  );
  console.log('✔ Element z-order (elementOrder) persistence in Overrides and Variants verified');

  // 20. Background image tile mode ('none' | 'repeat' | 'mirror') geometry & YAML cascade
  assert.strictEqual(getMinImageScale('cover', 'none'), 1.0, 'Cover without tile must enforce min scale 1.0');
  assert.strictEqual(getMinImageScale('contain', 'none'), 0.1, 'Contain without tile must allow down to 0.1');
  assert.strictEqual(getMinImageScale('cover', 'repeat'), 0.01, 'Repeat tile mode must lift cover zoom constraint');
  assert.strictEqual(getMinImageScale('cover', 'mirror'), 0.01, 'Mirror tile mode must lift cover zoom constraint');

  const coverClamped = computeImageCropGeometry(1000, 500, 500, 500, 0.25, 0, 0, 'cover', 'none');
  assert.strictEqual(coverClamped.renderW, 1000, 'Cover without tile must clamp scale up to 1.0');
  assert.strictEqual(coverClamped.renderH, 1000);
  assert.strictEqual(coverClamped.maxOffsetX, 0, 'Cover without tile must constrain horizontal pan');

  const repeatZoomedOut = computeImageCropGeometry(1000, 500, 500, 500, 0.2, 350, -240, 'cover', 'repeat');
  assert.strictEqual(repeatZoomedOut.renderW, 200, 'Repeat tile mode must allow zooming out freely below 100%');
  assert.strictEqual(repeatZoomedOut.renderH, 200);
  assert.strictEqual(repeatZoomedOut.maxOffsetX, Infinity, 'Repeat tile mode must allow unconstrained horizontal pan');
  assert.strictEqual(repeatZoomedOut.maxOffsetY, Infinity, 'Repeat tile mode must allow unconstrained vertical pan');

  const mirrorZoomedOut = computeImageCropGeometry(1000, 500, 500, 500, 0.05, -800, 600, 'cover', 'mirror');
  assert.strictEqual(mirrorZoomedOut.renderW, 50, 'Mirror tile mode must allow zooming out freely down to 5%');
  assert.strictEqual(mirrorZoomedOut.renderH, 50);
  assert.strictEqual(mirrorZoomedOut.maxOffsetX, Infinity);
  assert.strictEqual(mirrorZoomedOut.maxOffsetY, Infinity);

  // Master without explicit imageTileMode defaults to 'none'
  const tileBaseBg = {
    type: 'image',
    solidColor: '#ffffff',
    color1: '#6366f1',
    color2: '#ec4899',
    angle: 135,
    radialShape: 'circle',
    radialColor1: '#f43f5e',
    radialColor2: '#1e1b4b',
    imageUrl: 'assets/pattern.png',
    imageFit: 'cover',
    imageOffsetX: 0,
    imageOffsetY: 0,
    imageScale: 1.0
  };
  const tileMaster = serializeCanvasToMaster(
    'Tiled Background Master',
    tileBaseBg,
    [],
    testMasterConfig.exportZone,
    1000,
    500
  );
  const resolvedTileMaster = resolveComposition(parseYaml(stringifyYaml(tileMaster)));
  assert.strictEqual(
    resolvedTileMaster.background.imageTileMode,
    'none',
    'Background imageTileMode must default to "none" when omitted in Master'
  );

  // Override with imageTileMode: 'none' should NOT produce a spurious diff against Master without imageTileMode
  const noDiffTileOverride = serializeCanvasToOverride(
    {
      id: 'override_same_tile',
      type: 'override',
      path: 'overrides/same_tile.yml',
      slug: 'same_tile',
      name: 'Same Tile',
      rawContent: '',
      config: { name: 'Same Tile' }
    },
    { ...tileBaseBg, imageTileMode: 'none' },
    [],
    testMasterConfig.exportZone,
    tileMaster
  );
  assert.strictEqual(
    noDiffTileOverride.background,
    undefined,
    'Equivalent imageTileMode "none" vs undefined must not emit a spurious background diff'
  );

  // Override switches to 'repeat' + zoomed-out scale 0.25
  const repeatOverride = serializeCanvasToOverride(
    {
      id: 'override_repeat',
      type: 'override',
      path: 'overrides/repeat.yml',
      slug: 'repeat',
      name: 'Repeat Pattern',
      rawContent: '',
      config: { name: 'Repeat Pattern' }
    },
    { ...tileBaseBg, imageTileMode: 'repeat', imageScale: 0.25, imageOffsetX: 40, imageOffsetY: -20 },
    [],
    testMasterConfig.exportZone,
    tileMaster
  );
  assert.strictEqual(repeatOverride.background.imageTileMode, 'repeat');
  assert.strictEqual(repeatOverride.background.imageScale, 0.25);

  const parsedRepeatOverride = parseYaml(stringifyYaml(repeatOverride));
  const resolvedRepeat = resolveComposition(tileMaster, parsedRepeatOverride);
  assert.strictEqual(resolvedRepeat.background.imageTileMode, 'repeat');
  assert.strictEqual(resolvedRepeat.background.imageScale, 0.25);
  assert.strictEqual(resolvedRepeat.background.imageOffsetX, 40);

  // Variant overrides to 'mirror' + zoomed-out scale 0.1
  const mirrorVariant = serializeCanvasToVariant(
    {
      id: 'variant_fr_repeat',
      type: 'variant',
      path: 'variants/fr/repeat.yml',
      slug: 'repeat',
      lang: 'fr',
      name: 'FR Mirror',
      rawContent: '',
      config: { name: 'FR Mirror' }
    },
    [],
    tileMaster,
    parsedRepeatOverride,
    { ...tileBaseBg, imageTileMode: 'mirror', imageScale: 0.1, imageOffsetX: 40, imageOffsetY: -20 },
    testMasterConfig.exportZone
  );
  assert.strictEqual(mirrorVariant.background.imageTileMode, 'mirror');
  assert.strictEqual(mirrorVariant.background.imageScale, 0.1);
  assert.strictEqual(
    mirrorVariant.background.imageOffsetX,
    undefined,
    'Unchanged imageOffsetX from parent override must be omitted from variant diff'
  );

  const resolvedMirror = resolveComposition(tileMaster, parsedRepeatOverride, parseYaml(stringifyYaml(mirrorVariant)));
  assert.strictEqual(resolvedMirror.background.imageTileMode, 'mirror');
  assert.strictEqual(resolvedMirror.background.imageScale, 0.1);
  assert.strictEqual(resolvedMirror.background.imageOffsetX, 40);
  console.log('✔ Background image tile mode (none/repeat/mirror, free zoom-out & YAML cascade) verified');

  // 21. Connected Watch ('watch') element: skins, square-to-round (0..50%) geometry, strap/stitching & YAML cascade
  assert.ok(WATCH_MODEL_PRESETS.length >= 4, 'Must define at least 4 smartwatch skins');
  const appleWatch = createWatchElement('apple-watch', 1, 0);
  const pixelWatch = createWatchElement('pixel-watch', 2, 15);
  const galaxyWatch = createWatchElement('galaxy-watch', 3, 30);
  const ultraWatch = createWatchElement('apple-watch-ultra', 4, 45);

  assert.strictEqual(appleWatch.type, 'watch');
  assert.strictEqual(appleWatch.customId, 'watch_face');
  assert.strictEqual(appleWatch.bandTexture, 'matte', 'Apple Watch must default to matte elastomer strap');
  assert.strictEqual(appleWatch.flareMode, 'glass', 'Apple Watch must default to curved glass rim reflection');
  assert.strictEqual(appleWatch.flareAngle, 180, 'Apple Watch must default to top glass reflection (180°)');
  assert.strictEqual(pixelWatch.customId, 'watch_2');
  assert.strictEqual(pixelWatch.borderRadiusPercent, 50, 'Pixel Watch must default to 50% round screen');
  assert.strictEqual(pixelWatch.bandTexture, 'matte', 'Pixel Watch must default to matte elastomer strap');
  assert.strictEqual(pixelWatch.flareMode, 'glass', 'Pixel Watch must default to curved glass dome reflection');
  assert.strictEqual(pixelWatch.flareAngle, 135, 'Pixel Watch must default to top-left/side glass reflection (135°)');
  assert.strictEqual(galaxyWatch.showLugs, true, 'Galaxy Watch must enable metallic lugs by default');
  assert.strictEqual(galaxyWatch.showBandStitching, true, 'Galaxy Watch must enable band stitching by default');
  assert.strictEqual(galaxyWatch.bandTexture, 'leather', 'Galaxy Watch must default to grained leather strap');
  assert.strictEqual(ultraWatch.showButtons, true);

  // 0% borderless case thickness check (pure glass dome with 0px outer chassis)
  const borderlessDomeDims = getWatchEffectiveDimensions({ ...pixelWatch, bodyThicknessPercent: 0 });
  assert.strictEqual(borderlessDomeDims.effectiveBodyThickness, 0, '0% bodyThicknessPercent must produce 0px outer case');

  // Procedural strap texture generator check (Node SSR fallback & memoization)
  const matteTexUrl = getWatchBandTextureDataUrl('matte');
  const leatherTexUrl = getWatchBandTextureDataUrl('leather');
  assert.ok(matteTexUrl.startsWith('data:image/'), 'Matte strap texture must return a valid data URI');
  assert.ok(leatherTexUrl.startsWith('data:image/'), 'Leather strap texture must return a valid data URI');
  assert.notStrictEqual(matteTexUrl, leatherTexUrl, 'Matte and leather textures must differ');

  // Geometry check: 0% (square) -> 50% (perfect circle)
  const squareWatchDims = getWatchEffectiveDimensions({ ...pixelWatch, borderRadiusPercent: 0 });
  assert.strictEqual(squareWatchDims.effectiveBorderRadius, 0, '0% rounding must produce sharp square case');
  assert.strictEqual(squareWatchDims.effectiveInnerBorderRadius, 0, '0% rounding must produce sharp square screen');

  const roundWatchH = computeWatchSquareCaseHeight(pixelWatch.width, pixelWatch);
  const roundWatchDims = getWatchEffectiveDimensions({ ...pixelWatch, height: roundWatchH, borderRadiusPercent: 50 });
  assert.strictEqual(roundWatchDims.caseWidth, roundWatchDims.caseHeight, 'Round watch case must be 1:1');
  assert.strictEqual(
    roundWatchDims.effectiveBorderRadius,
    Math.round(roundWatchDims.caseWidth / 2),
    '50% rounding on 1:1 case must produce exact circular radius'
  );
  const activeWatchScreenW =
    roundWatchDims.caseWidth - 2 * (roundWatchDims.effectiveBodyThickness + roundWatchDims.effectiveScreenBorderWidth);
  assert.strictEqual(
    roundWatchDims.effectiveInnerBorderRadius,
    Math.round(activeWatchScreenW / 2),
    'Concentric inner watch face screen must also be a perfect circle at 50%'
  );

  // Master serialization & APP_VERSION preservation alongside existing 'device' element (backward compatibility)
  const watchMaster = serializeCanvasToMaster(
    'Smartwatch Master',
    testMasterConfig.background,
    [
      { ...appleWatch, screenImageUrl: 'assets/watch_master.png' },
      {
        id: 'dev-compat',
        customId: 'phone_screen',
        type: 'device',
        deviceType: 'pixel-10',
        x: 420,
        y: 80,
        width: 260,
        height: 540,
        rotation: 0,
        bodyColor: '#1e2022',
        screenImageUrl: 'assets/phone_master.png',
        showButtons: true,
        buttonColor: '#3a3f45',
        showCamera: true,
        screenPadding: 4,
        borderRadius: 36,
        shadow: { enable: true, color: 'rgba(0,0,0,0.35)', blur: 20, x: 0, y: 10 }
      }
    ],
    testMasterConfig.exportZone,
    800,
    600
  );
  assert.strictEqual(watchMaster.version, APP_VERSION);
  const parsedWatchMaster = parseYaml(stringifyYaml(watchMaster));

  // Override changes watch skin to round, updates strap color, enables stitching, and hides buttons
  const watchOverrideInput = {
    name: 'Leather Round Watch Override',
    elements: {
      watch_face: {
        watchType: 'galaxy-watch',
        bodyColor: '#dfe2e6',
        bandColor: '#8a542e',
        showBandStitching: true,
        bandStitchingColor: '#f8fafc',
        borderRadiusPercent: 50,
        showButtons: false
      }
    }
  };
  const assetsForWatch = {
    'assets/watch_master.png': 'blob:watch-master',
    'assets/phone_master.png': 'blob:phone-master',
    'assets/fr/watch_fitness_fr.png': 'blob:watch-fr'
  };
  const resolvedWatchOverride = resolveComposition(parsedWatchMaster, watchOverrideInput, undefined, assetsForWatch);
  const ovWatch = resolvedWatchOverride.elements.find(e => e.customId === 'watch_face');
  assert.strictEqual(ovWatch.type, 'watch');
  assert.strictEqual(ovWatch.watchType, 'galaxy-watch');
  assert.strictEqual(ovWatch.bandColor, '#8a542e');
  assert.strictEqual(ovWatch.showBandStitching, true);
  assert.strictEqual(ovWatch.bandStitchingColor, '#f8fafc');
  assert.strictEqual(ovWatch.borderRadiusPercent, 50);
  assert.strictEqual(ovWatch.showButtons, false);
  assert.strictEqual(ovWatch.screenImageUrl, 'blob:watch-master');

  // Variant overrides watch face image via images.watch_face
  const watchVariantInput = {
    name: 'FR Watch Variant',
    images: {
      watch_face: 'watch_fitness_fr.png'
    }
  };
  const resolvedWatchVariant = resolveComposition(
    parsedWatchMaster,
    watchOverrideInput,
    watchVariantInput,
    assetsForWatch,
    'variants/fr/leather.yml'
  );
  const varWatch = resolvedWatchVariant.elements.find(e => e.customId === 'watch_face');
  assert.strictEqual(varWatch.screenImageUrl, 'blob:watch-fr', 'images.<customId> must resolve watch face screenImageUrl');

  // Diff serialization for override and canvas signature dirty detection
  const serializedWatchOv = serializeCanvasToOverride(
    {
      id: 'ov_watch',
      type: 'override',
      path: 'overrides/leather.yml',
      slug: 'leather',
      name: 'Leather Round Watch Override',
      rawContent: '',
      config: { name: 'Leather Round Watch Override' }
    },
    parsedWatchMaster.background,
    [
      {
        ...parsedWatchMaster.elements[0],
        bodyThicknessPercent: 0,
        bandColor: '#8a542e',
        bandTexture: 'leather',
        showBandStitching: true,
        bandCurvatureIntensity: 85,
        flareMode: 'glass',
        flareAngle: 90,
        flareThickness: 16,
        borderRadiusPercent: 50
      },
      parsedWatchMaster.elements[1]
    ],
    parsedWatchMaster.exportZone,
    parsedWatchMaster
  );
  assert.strictEqual(serializedWatchOv.elements.watch_face.bodyThicknessPercent, 0);
  assert.strictEqual(serializedWatchOv.elements.watch_face.bandColor, '#8a542e');
  assert.strictEqual(serializedWatchOv.elements.watch_face.bandTexture, 'leather');
  assert.strictEqual(serializedWatchOv.elements.watch_face.showBandStitching, true);
  assert.strictEqual(serializedWatchOv.elements.watch_face.bandCurvatureIntensity, 85);
  assert.strictEqual(serializedWatchOv.elements.watch_face.flareAngle, 90);
  assert.strictEqual(serializedWatchOv.elements.watch_face.flareThickness, 16);
  assert.strictEqual(serializedWatchOv.elements.watch_face.borderRadiusPercent, 50);
  assert.strictEqual(serializedWatchOv.elements.phone_screen, undefined, 'Unmodified device element must have zero diff');

  const sigWatchBase = computeCanvasSignature(
    parsedWatchMaster.background,
    parsedWatchMaster.elements,
    parsedWatchMaster.exportZone,
    800,
    600,
    'WatchProj'
  );
  const sigWatchEdited = computeCanvasSignature(
    parsedWatchMaster.background,
    [{ ...parsedWatchMaster.elements[0], bandColor: '#d95b26' }, parsedWatchMaster.elements[1]],
    parsedWatchMaster.exportZone,
    800,
    600,
    'WatchProj'
  );
  const sigWatchCurvatureEdited = computeCanvasSignature(
    parsedWatchMaster.background,
    [{ ...parsedWatchMaster.elements[0], bandCurvatureIntensity: 90 }, parsedWatchMaster.elements[1]],
    parsedWatchMaster.exportZone,
    800,
    600,
    'WatchProj'
  );
  const sigWatchTextureEdited = computeCanvasSignature(
    parsedWatchMaster.background,
    [{ ...parsedWatchMaster.elements[0], bandTexture: 'leather' }, parsedWatchMaster.elements[1]],
    parsedWatchMaster.exportZone,
    800,
    600,
    'WatchProj'
  );
  const sigWatchFlareEdited = computeCanvasSignature(
    parsedWatchMaster.background,
    [{ ...parsedWatchMaster.elements[0], flareMode: 'flat', flareThickness: 18 }, parsedWatchMaster.elements[1]],
    parsedWatchMaster.exportZone,
    800,
    600,
    'WatchProj'
  );
  assert.notStrictEqual(sigWatchBase, sigWatchEdited, 'Changing watch bandColor must update canvas signature');
  assert.notStrictEqual(sigWatchBase, sigWatchCurvatureEdited, 'Changing watch bandCurvatureIntensity must update canvas signature');
  assert.notStrictEqual(sigWatchBase, sigWatchTextureEdited, 'Changing watch bandTexture must update canvas signature');
  assert.notStrictEqual(sigWatchBase, sigWatchFlareEdited, 'Changing watch flareMode/flareThickness must update canvas signature');

  // Clipboard clone & relative asset conversion for watch
  assetManager.registerUrlMapping('blob:watch-local', 'assets/watch_local.png');
  const sanitizedWatchMaster = convertUrlsToRelativeAssetPaths({
    ...parsedWatchMaster,
    elements: [{ ...appleWatch, screenImageUrl: 'blob:watch-local' }]
  });
  assert.strictEqual(sanitizedWatchMaster.elements[0].screenImageUrl, 'assets/watch_local.png');

  const clonedWatch = cloneElementsForTarget(
    [{ ...appleWatch, screenImageUrl: 'assets/watch_master.png' }],
    [appleWatch],
    { offsetPx: 20, preferOriginalCustomId: false, assetsMap: assetsForWatch }
  );
  assert.strictEqual(clonedWatch[0].customId, 'watch_face_copy');
  assert.strictEqual(clonedWatch[0].screenImageUrl, 'blob:watch-master');
  console.log('✔ Connected Watch (watch) element skins, 0-50% rounding, strap/stitching & YAML cascade verified');
}

await runLayoutAndBundleGeometryTests();

console.log('\nAll tests passed successfully!');
