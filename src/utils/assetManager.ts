import { writeBlobToDirectory } from './bundleIo';

export function sanitizeAssetFilename(name: string, fallback = 'image.png'): string {
  const parts = name.split('/');
  const base = parts.pop() || fallback;
  const dotIndex = base.lastIndexOf('.');
  const ext = dotIndex !== -1 ? base.substring(dotIndex).toLowerCase() : '.png';
  const rawName = dotIndex !== -1 ? base.substring(0, dotIndex) : base;
  const cleanName =
    rawName
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9_-]/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_|_$/g, '') || 'image';
  return `${cleanName}${ext}`;
}

export function getMimeTypeFromFilename(filename: string): string | undefined {
  const ext = filename.split('.').pop()?.toLowerCase();
  switch (ext) {
    case 'svg':
      return 'image/svg+xml';
    case 'png':
      return 'image/png';
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'webp':
      return 'image/webp';
    case 'gif':
      return 'image/gif';
    default:
      return undefined;
  }
}

export function isSupportedImageFile(file: File | null | undefined): file is File {
  if (!file) return false;
  if (file.type && file.type.startsWith('image/')) return true;
  return Boolean(getMimeTypeFromFilename(file.name));
}

export function ensureBlobMimeType(blobOrFile: Blob | File, filename: string): Blob | File {
  const expectedMime = getMimeTypeFromFilename(filename);
  if (
    expectedMime &&
    (!blobOrFile.type || (expectedMime === 'image/svg+xml' && blobOrFile.type !== 'image/svg+xml'))
  ) {
    if (blobOrFile instanceof File) {
      return new File([blobOrFile], blobOrFile.name, {
        type: expectedMime,
        lastModified: blobOrFile.lastModified
      });
    }
    return new Blob([blobOrFile], { type: expectedMime });
  }
  return blobOrFile;
}

export function dataUrlToBlob(dataUrl: string): { blob: Blob; ext: string } {
  try {
    const headerMatch = dataUrl.match(/^data:([^;,]+)(;base64)?,(.*)$/s);
    if (!headerMatch) {
      return { blob: new Blob([]), ext: 'png' };
    }
    const mime = headerMatch[1] || 'image/png';
    const isBase64 = Boolean(headerMatch[2]);
    const rawData = headerMatch[3] || '';
    const ext =
      mime
        .split('/')[1]
        ?.replace('jpeg', 'jpg')
        .replace('svg+xml', 'svg') || 'png';

    if (!isBase64) {
      const decoded = decodeURIComponent(rawData);
      return { blob: new Blob([decoded], { type: mime }), ext };
    }

    const byteString = atob(rawData);
    const ab = new ArrayBuffer(byteString.length);
    const ia = new Uint8Array(ab);
    for (let i = 0; i < byteString.length; i++) {
      ia[i] = byteString.charCodeAt(i);
    }
    return { blob: new Blob([ab], { type: mime }), ext };
  } catch {
    return { blob: new Blob([]), ext: 'png' };
  }
}

export interface AssetEntry {
  assetPath: string; // e.g. "assets/sub/screenshot.png"
  blob: Blob | File;
  url: string; // displayable URL (blob: or data:)
  isUploaded?: boolean; // true if added via the UI upload in this session
  existsOnDisk?: boolean; // true if already present in target directory assets/
}

class AssetManager {
  private assets = new Map<string, AssetEntry>();
  private urlToPath = new Map<string, string>();

  /**
   * Registers a newly uploaded binary file or blob from the UI.
   * If an asset with the same path/filename was already loaded from disk and matches the file,
   * preserves its existing disk flag so we don't unnecessarily overwrite it on disk.
   */
  registerAsset(filename: string, blobOrFile: Blob | File): { assetPath: string; displayUrl: string; alreadyOnDisk: boolean } {
    const cleanFilename = sanitizeAssetFilename(filename);
    const defaultAssetPath = `assets/${cleanFilename}`;
    const existingEntry = this.assets.get(defaultAssetPath) || this.assets.get(cleanFilename);

    const typedBlob = ensureBlobMimeType(blobOrFile, cleanFilename);
    const displayUrl = URL.createObjectURL(typedBlob);

    const targetAssetPath = existingEntry?.assetPath || defaultAssetPath;
    const isSameExistingFile = Boolean(
      existingEntry?.existsOnDisk &&
      existingEntry.blob.size === typedBlob.size &&
      (!(blobOrFile instanceof File && existingEntry.blob instanceof File) ||
        blobOrFile.lastModified === existingEntry.blob.lastModified)
    );

    const entry: AssetEntry = {
      assetPath: targetAssetPath,
      blob: typedBlob,
      url: displayUrl,
      isUploaded: !isSameExistingFile,
      existsOnDisk: existingEntry?.existsOnDisk || false
    };

    this.assets.set(targetAssetPath, entry);
    this.assets.set(cleanFilename, entry);
    this.urlToPath.set(displayUrl, targetAssetPath);

    return { assetPath: targetAssetPath, displayUrl, alreadyOnDisk: isSameExistingFile };
  }

  /**
   * Registers an already existing asset from disk or bundle (with existing objectUrl).
   * Preserves the EXACT relative path (including subdirectories) without flattening or moving to assets/ root.
   */
  registerExistingAsset(assetPath: string, blob: Blob | File, objectUrl: string) {
    const normalized = assetPath.replace(/\\/g, '/').replace(/^\/+/, '');
    const cleanPath = normalized.startsWith('assets/') ? normalized : `assets/${normalized}`;
    const filename = cleanPath.split('/').pop() || cleanPath;

    const entry: AssetEntry = {
      assetPath: cleanPath,
      blob,
      url: objectUrl,
      isUploaded: false,
      existsOnDisk: true
    };

    this.assets.set(cleanPath, entry);
    if (!this.assets.has(filename)) {
      this.assets.set(filename, entry);
    }
    this.urlToPath.set(objectUrl, cleanPath);
  }

  /**
   * Associates an existing URL (e.g. data URL or external URL) to a relative asset path.
   */
  registerUrlMapping(url: string, assetPath: string) {
    const normalized = assetPath.replace(/\\/g, '/').replace(/^\/+/, '');
    const cleanPath = normalized.startsWith('assets/') ? normalized : `assets/${normalized}`;
    this.urlToPath.set(url, cleanPath);
  }

  getAssetPathFromUrl(url: string | undefined): string | undefined {
    if (!url) return undefined;
    return this.urlToPath.get(url);
  }

  getDisplayUrl(assetPath: string | undefined): string | undefined {
    if (!assetPath) return undefined;
    if (
      assetPath.startsWith('http://') ||
      assetPath.startsWith('https://') ||
      assetPath.startsWith('/__bundle_assets__/')
    ) {
      return assetPath;
    }
    if (assetPath.startsWith('blob:') || assetPath.startsWith('data:')) {
      const mappedPath = this.urlToPath.get(assetPath);
      if (mappedPath) {
        const mappedEntry = this.assets.get(mappedPath);
        if (mappedEntry) return mappedEntry.url;
      }
      return assetPath;
    }
    const normalized = assetPath.replace(/\\/g, '/').replace(/^\/+/, '');
    const cleanPath = normalized.startsWith('assets/') ? normalized : `assets/${normalized}`;
    const filename = cleanPath.split('/').pop() || cleanPath;
    const entry = this.assets.get(cleanPath) || this.assets.get(filename);
    if (entry) return entry.url;
    return undefined;
  }

  getAllAssets(): Map<string, AssetEntry> {
    return this.assets;
  }

  markAssetExistsOnDisk(assetPath: string) {
    const normalized = assetPath.replace(/\\/g, '/').replace(/^\/+/, '');
    const cleanPath = normalized.startsWith('assets/') ? normalized : `assets/${normalized}`;
    const entry = this.assets.get(cleanPath);
    if (entry) {
      entry.isUploaded = false;
      entry.existsOnDisk = true;
    }
  }

  /**
   * Writes tracked assets to the given FileSystemDirectoryHandle.
   * If onlyUploaded is true (default), only newly uploaded assets from the UI are written,
   * avoiding rewriting, moving, or reorganizing assets that already exist on disk in their subdirectories.
   */
  async saveAllToDirectory(dirHandle: any, onlyUploaded = true): Promise<void> {
    if (!dirHandle) return;
    for (const [key, entry] of this.assets.entries()) {
      // Only process canonical entries to prevent duplicate writes
      if (key !== entry.assetPath) continue;
      // Skip assets already existing on disk unless they were uploaded in this session
      if (onlyUploaded && !entry.isUploaded) continue;

      try {
        await writeBlobToDirectory(dirHandle, entry.assetPath, entry.blob);
        entry.isUploaded = false;
        entry.existsOnDisk = true;
      } catch (e) {
        console.warn(`Could not save asset ${entry.assetPath} to directory:`, e);
      }
    }
  }

  /**
   * Resets all cached assets and URL mappings, revoking any blob: ObjectURLs.
   */
  clear() {
    const revoked = new Set<string>();
    for (const entry of this.assets.values()) {
      if (entry.url && entry.url.startsWith('blob:') && !revoked.has(entry.url)) {
        revoked.add(entry.url);
        try {
          URL.revokeObjectURL(entry.url);
        } catch {}
      }
    }
    this.assets.clear();
    this.urlToPath.clear();
  }
}

export const assetManager = new AssetManager();

/**
 * Replaces live object URLs and Base64 data URLs with clean relative paths (assets/...)
 * before serializing to YAML. If a base64 string is found, it is automatically converted
 * to a Blob and registered in assetManager so it can be written to disk.
 * Guarantees that no raw blob: URLs leak into the saved YAML.
 */
export function convertUrlsToRelativeAssetPaths<T extends Record<string, any>>(
  obj: T,
  bundleAssets?: Record<string, string>
): T {
  const cloned = JSON.parse(JSON.stringify(obj)) as T;

  const sanitizeUrl = (url: string | undefined, defaultPrefix: string): string | undefined => {
    if (!url) return url;

    // 1. If already a clean relative path, preserve it intact without altering subdirectories
    if (!url.startsWith('blob:') && !url.startsWith('data:') && !url.startsWith('http://') && !url.startsWith('https://')) {
      return url;
    }

    // 2. Check if registered in assetManager
    const registeredPath = assetManager.getAssetPathFromUrl(url);
    if (registeredPath) {
      return registeredPath;
    }

    // 3. Check reverse lookup in bundleAssets
    if (bundleAssets) {
      for (const [assetKey, assetVal] of Object.entries(bundleAssets)) {
        if (assetVal === url) {
          assetManager.registerUrlMapping(url, assetKey);
          return assetKey;
        }
      }
    }

    // 4. Check reverse lookup in assetManager.getAllAssets()
    for (const [assetKey, entry] of assetManager.getAllAssets().entries()) {
      if (entry.url === url) {
        const clean = assetKey.startsWith('assets/') ? assetKey : `assets/${assetKey}`;
        assetManager.registerUrlMapping(url, clean);
        return clean;
      }
    }

    // 5. If base64 data URL, convert to Blob and register
    if (url.startsWith('data:image/')) {
      const { blob, ext } = dataUrlToBlob(url);
      const filename = `${defaultPrefix}.${ext}`;
      const { assetPath } = assetManager.registerAsset(filename, blob);
      assetManager.registerUrlMapping(url, assetPath);
      return assetPath;
    }

    // 6. If it's a blob: URL that wasn't found in mappings:
    // Match against any existing asset in bundleAssets or assetManager matching prefix
    if (url.startsWith('blob:')) {
      if (bundleAssets) {
        for (const assetKey of Object.keys(bundleAssets)) {
          if (assetKey.toLowerCase().includes(defaultPrefix.toLowerCase()) || assetKey.toLowerCase().includes('bg') || assetKey.toLowerCase().includes('background')) {
            const clean = assetKey.startsWith('assets/') ? assetKey : `assets/${assetKey}`;
            assetManager.registerUrlMapping(url, clean);
            return clean;
          }
        }
      }

      for (const assetKey of assetManager.getAllAssets().keys()) {
        if (assetKey.toLowerCase().includes(defaultPrefix.toLowerCase()) || assetKey.toLowerCase().includes('bg') || assetKey.toLowerCase().includes('background')) {
          const clean = assetKey.startsWith('assets/') ? assetKey : `assets/${assetKey}`;
          assetManager.registerUrlMapping(url, clean);
          return clean;
        }
      }

      // Safe fallback to prevent raw blob: in YAML
      const fallbackPath = `assets/${defaultPrefix}.png`;
      assetManager.registerUrlMapping(url, fallbackPath);
      return fallbackPath;
    }

    return url;
  };

  // Convert background
  if (cloned.background) {
    delete cloned.background.imageNaturalWidth;
    delete cloned.background.imageNaturalHeight;
    if (cloned.background.imageUrl) {
      cloned.background.imageUrl = sanitizeUrl(cloned.background.imageUrl, 'background');
    }
  }

  // Convert images dictionary if present (in overrides/variants)
  if (cloned.images && typeof cloned.images === 'object') {
    for (const [key, val] of Object.entries(cloned.images)) {
      if (typeof val === 'string') {
        cloned.images[key] = sanitizeUrl(val, key);
      }
    }
  }

  // Convert elements (Array in Master, or Record dictionary in Override/Variant)
  if (Array.isArray(cloned.elements)) {
    (cloned as any).elements = cloned.elements.map((el: any) => {
      const copy = { ...el };
      delete copy.imageNaturalWidth;
      delete copy.imageNaturalHeight;
      const prefix = copy.customId || `${copy.type}_${copy.id}`;
      if ((copy.type === 'device' || copy.type === 'watch') && copy.screenImageUrl) {
        copy.screenImageUrl = sanitizeUrl(copy.screenImageUrl, `screen_${prefix}`);
      }
      if (copy.type === 'shape' && copy.imageUrl) {
        copy.imageUrl = sanitizeUrl(copy.imageUrl, `texture_${prefix}`);
      }
      return copy;
    });
  } else if (cloned.elements && typeof cloned.elements === 'object') {
    for (const [key, elProps] of Object.entries(cloned.elements)) {
      if (elProps && typeof elProps === 'object') {
        const props = elProps as Record<string, any>;
        delete props.imageNaturalWidth;
        delete props.imageNaturalHeight;
        if (typeof props.screenImageUrl === 'string' && props.screenImageUrl) {
          props.screenImageUrl = sanitizeUrl(props.screenImageUrl, `screen_${key}`);
        }
        if (typeof props.imageUrl === 'string' && props.imageUrl) {
          props.imageUrl = sanitizeUrl(props.imageUrl, `texture_${key}`);
        }
      }
    }
  }

  return cloned;
}
