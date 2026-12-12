import React, { useRef, useState } from 'react';
import { useEditor, extractAssetsFromConfig } from '../../context/EditorContext';
import { BundleItem, CanvasElement, LoadedBundle } from '../../types';
import {
  readFilesBundle,
  readZipBundle,
  readDirectoryBundle,
  readSingleTemplate,
  verifyDirectoryPermission
} from '../../utils/bundleIo';
import { serializeCanvasToMaster } from '../../utils/templateEngine';
import { stringifyYaml } from '../../utils/yamlHelper';
import { NewVariantModal } from '../modal/NewVariantModal';
import { NewOverrideModal } from '../modal/NewOverrideModal';

export const LeftSidebar: React.FC = () => {
  const {
    isLeftSidebarOpen,
    setIsLeftSidebarOpen,
    activeLeftTab,
    setActiveLeftTab,
    loadedBundle,
    setLoadedBundle,
    activeBundleItemId,
    applyBundleItem,
    detachBundleAndResetToBlank,
    setIsBatchExportModalOpen,
    state,
    selectElement,
    updateElementCustomId,
    autoGenerateCustomIds,
    deleteElement,
    showSnackbar,
    isItemDirty,
    saveBundleItemToDisk,
    setProjectName,
    requestYamlAssetsPermission,
    setSyncFilePath,
    setSyncDirectoryName,
    setSyncDirectoryHandle,
    bringForward,
    sendBackward,
    clipboardElements,
    copyElements,
    pasteElements,
    openCopyToModal
  } = useEditor();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [isNewVariantModalOpen, setIsNewVariantModalOpen] = useState(false);
  const [variantModalOverrideSlug, setVariantModalOverrideSlug] = useState<string | null>(null);
  const [variantModalDuplicateSource, setVariantModalDuplicateSource] = useState<BundleItem | null>(null);
  const [isNewOverrideModalOpen, setIsNewOverrideModalOpen] = useState(false);

  const openNewVariantModal = (options?: {
    overrideSlug?: string | null;
    duplicateFrom?: BundleItem | null;
  }) => {
    setVariantModalOverrideSlug(options?.overrideSlug ?? null);
    setVariantModalDuplicateSource(options?.duplicateFrom ?? null);
    setIsNewVariantModalOpen(true);
  };

  const closeNewVariantModal = () => {
    setIsNewVariantModalOpen(false);
    setVariantModalOverrideSlug(null);
    setVariantModalDuplicateSource(null);
  };

  const hasFsSupport = typeof window !== 'undefined' && 'showDirectoryPicker' in window;

  const processImportedFile = async (file: File, fileHandle?: any) => {
    try {
      const ext = file.name.split('.').pop()?.toLowerCase();
      if (ext === 'zip') {
        const bundle = await readZipBundle(file);
        setLoadedBundle(bundle);
        setProjectName(bundle.name);
        setSyncDirectoryName(bundle.name);
        setSyncFilePath(bundle.master?.path || 'master.yml');
        if (bundle.master) {
          applyBundleItem(bundle.master, bundle);
        }
        showSnackbar(`Bundle chargé depuis ZIP : ${bundle.name}`, 'folder_zip');
      } else if (ext === 'yml' || ext === 'yaml' || ext === 'json') {
        const { name, config } = await readSingleTemplate(file);
        const templateName = name || file.name.replace(/\.(yml|yaml|json)$/i, '');
        const item: BundleItem = {
          id: 'template_' + Date.now(),
          type: 'master',
          path: file.name,
          slug: file.name.replace(/\.(yml|yaml|json)$/i, ''),
          name: templateName,
          rawContent: await file.text(),
          config
        };

        const detectedAssets = extractAssetsFromConfig(config);
        if (detectedAssets.length > 0 && hasFsSupport) {
          requestYamlAssetsPermission(item, file.name, detectedAssets, fileHandle);
          return;
        }

        const newBundle: LoadedBundle = {
          name: templateName,
          master: item,
          overrides: {},
          variants: [],
          assets: {}
        };
        setLoadedBundle(newBundle);
        setProjectName(templateName);
        setSyncFilePath(file.name);
        applyBundleItem(item, newBundle);
        showSnackbar(`Template YAML chargé : ${templateName}`, 'auto_stories');
      }
    } catch (err: any) {
      console.error(err);
      showSnackbar(`Erreur d'import : ${err.message || 'Fichier invalide'}`, 'error');
    }
  };

  // Handle single template or zip file import via input
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await processImportedFile(file);
    if (e.target) e.target.value = '';
  };

  // Handle file import via native File Picker if supported, else fallback to input
  const handleOpenFile = async () => {
    if (typeof window !== 'undefined' && 'showOpenFilePicker' in window) {
      try {
        const [handle] = await (window as any).showOpenFilePicker({
          id: 'framemyapp_file_picker',
          multiple: false,
          types: [
            {
              description: 'Templates YAML, JSON ou ZIP',
              accept: {
                'text/yaml': ['.yml', '.yaml'],
                'application/json': ['.json'],
                'application/zip': ['.zip']
              }
            }
          ]
        });
        if (handle) {
          const file = await handle.getFile();
          await processImportedFile(file, handle);
          return;
        }
      } catch (err: any) {
        if (err.name === 'AbortError') return;
        console.warn('showOpenFilePicker failed, falling back to input:', err);
      }
    }
    fileInputRef.current?.click();
  };

  // Handle directory import via native Directory Picker
  const handleOpenDirectory = async () => {
    if (hasFsSupport) {
      try {
        const dirHandle = await (window as any).showDirectoryPicker({
          id: 'framemyapp_project_folder',
          mode: 'readwrite',
          startIn: loadedBundle?.directoryHandle || 'documents'
        });
        const bundle = await readDirectoryBundle(dirHandle);
        if (!bundle.master) {
          const masterConfig = serializeCanvasToMaster(
            dirHandle.name || 'Master',
            state.background,
            state.elements,
            state.exportZone,
            state.canvasWidth,
            state.canvasHeight
          );
          bundle.master = {
            id: 'master',
            type: 'master',
            path: 'master.yml',
            slug: 'master',
            name: masterConfig.name || 'Master',
            rawContent: stringifyYaml(masterConfig),
            config: masterConfig
          };
        }
        setLoadedBundle(bundle);
        setProjectName(bundle.master.name || bundle.name);
        setSyncDirectoryName(bundle.name);
        setSyncFilePath(bundle.master?.path || 'master.yml');
        if (bundle.directoryHandle) {
          setSyncDirectoryHandle(bundle.directoryHandle);
        }
        if (bundle.master) {
          applyBundleItem(bundle.master, bundle);
        }
        showSnackbar(`Dossier de bundle chargé : ${bundle.name}`, 'folder');
        return;
      } catch (err: any) {
        if (err.name === 'AbortError') return;
        console.warn('showDirectoryPicker failed, falling back to input:', err);
      }
    }
    // Fallback to hidden input webkitdirectory
    folderInputRef.current?.click();
  };

  const handleFolderInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    try {
      const bundle = await readFilesBundle(files);
      setLoadedBundle(bundle);
      setProjectName(bundle.name);
      setSyncDirectoryName(bundle.name);
      setSyncFilePath(bundle.master?.path || 'master.yml');
      if (bundle.master) {
        applyBundleItem(bundle.master, bundle);
      }
      showSnackbar(`Dossier chargé : ${bundle.name}`, 'folder');
    } catch (err: any) {
      console.error(err);
      showSnackbar('Erreur lors de la lecture du dossier de bundle', 'error');
    }

    if (e.target) e.target.value = '';
  };

  // Handle Drag & Drop of directory, zip or yaml
  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer.types.includes('Files')) {
      setIsDraggingOver(true);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = 'copy';
    }
    if (!isDraggingOver) {
      setIsDraggingOver(true);
    }
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.currentTarget.contains(e.relatedTarget as Node)) {
      return;
    }
    setIsDraggingOver(false);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOver(false);

    const rawItems = Array.from(e.dataTransfer.items || []);
    const rawFiles = Array.from(e.dataTransfer.files || []);

    if (rawItems.length === 0 && rawFiles.length === 0) return;

    // 0. Capture synchronous handles/entries IMMEDIATELY before any await!
    // DataTransferItemList is cleared by the browser right after the synchronous event tick.
    const fileItem =
      rawItems.find(it => it.kind === 'file') || rawItems[0] || null;
    const webkitEntry = fileItem ? (fileItem as any).webkitGetAsEntry?.() : null;
    const handlePromise =
      fileItem && typeof (fileItem as any).getAsFileSystemHandle === 'function'
        ? Promise.resolve((fileItem as any).getAsFileSystemHandle()).catch(err => {
            console.warn('getAsFileSystemHandle error:', err);
            return null;
          })
        : Promise.resolve(null);

    const finalizeLoadedBundle = (bundle: any, dirHandle?: any) => {
      if (!bundle.master) {
        const masterConfig = serializeCanvasToMaster(
          bundle.name || 'Master',
          state.background,
          state.elements,
          state.exportZone,
          state.canvasWidth,
          state.canvasHeight
        );
        bundle.master = {
          id: 'master',
          type: 'master',
          path: 'master.yml',
          slug: 'master',
          name: masterConfig.name || 'Master',
          rawContent: stringifyYaml(masterConfig),
          config: masterConfig
        };
      }
      setLoadedBundle(bundle);
      setProjectName(bundle.master?.name || bundle.name);
      setSyncDirectoryName(bundle.name);
      setSyncFilePath(bundle.master?.path || 'master.yml');
      if (dirHandle) {
        setSyncDirectoryHandle(dirHandle);
      }
      if (bundle.master) {
        applyBundleItem(bundle.master, bundle);
      }
    };

    try {
      // 1. Try modern File System Access API first to obtain persistent FileSystemDirectoryHandle
      const handle = await handlePromise;
      if (handle && handle.kind === 'directory') {
        try {
          // Request read permission only if needed, do not block if readwrite prompts or fails on drop
          await verifyDirectoryPermission(handle, false, false);
          const bundle = await readDirectoryBundle(handle);
          finalizeLoadedBundle(bundle, handle);
          showSnackbar(`Dossier déposé et connecté : ${bundle.name}`, 'folder');
          return;
        } catch (err) {
          console.warn('readDirectoryBundle fallback to webkitGetAsEntry:', err);
        }
      }

      // 2. Fallback to captured FileSystemDirectoryEntry (webkitGetAsEntry)
      if (webkitEntry && webkitEntry.isDirectory) {
        const collectedFiles: { path: string; file: File }[] = [];

        const readAllEntries = async (dirReader: any): Promise<any[]> => {
          const all: any[] = [];
          while (true) {
            const batch: any[] = await new Promise((resolve, reject) => {
              dirReader.readEntries(resolve, reject);
            });
            if (!batch || batch.length === 0) break;
            all.push(...batch);
          }
          return all;
        };

        const readEntry = async (dirEntry: any, path: string) => {
          const reader = dirEntry.createReader();
          const entries = await readAllEntries(reader);
          for (const subEntry of entries) {
            if (subEntry.isFile) {
              const file: File = await new Promise((resolve, reject) => {
                subEntry.file(resolve, reject);
              });
              collectedFiles.push({ path: `${path}/${subEntry.name}`, file });
            } else if (subEntry.isDirectory) {
              await readEntry(subEntry, `${path}/${subEntry.name}`);
            }
          }
        };

        await readEntry(webkitEntry, webkitEntry.name);
        const bundle = await readFilesBundle(
          collectedFiles.map(f => {
            Object.defineProperty(f.file, 'webkitRelativePath', {
              value: f.path,
              writable: false,
              configurable: true
            });
            return f.file;
          })
        );
        finalizeLoadedBundle(bundle, handle?.kind === 'directory' ? handle : undefined);
        showSnackbar(`Dossier déposé et chargé : ${bundle.name}`, 'folder');
        return;
      }

      // 3. Single file drop (ZIP or YAML)
      if (rawFiles.length > 0) {
        const file = rawFiles[0];
        const fileHandle = handle && handle.kind === 'file' ? handle : null;
        await processImportedFile(file, fileHandle);
      }
    } catch (err: any) {
      console.error(err);
      showSnackbar(`Erreur lors du dépôt : ${err.message || 'Format non reconnu'}`, 'error');
    }
  };

  // Group variants by language or subfolder
  const groupedVariants: Record<string, BundleItem[]> = {};
  if (loadedBundle) {
    for (const v of loadedBundle.variants) {
      const groupKey = (v.lang || 'standard').toUpperCase();
      if (!groupedVariants[groupKey]) {
        groupedVariants[groupKey] = [];
      }
      groupedVariants[groupKey].push(v);
    }
  }

  return (
    <>
      {/* Hidden inputs for directory and file picking */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".zip,.yml,.yaml,.json"
        className="hidden"
        onChange={handleFileChange}
      />
      <input
        ref={folderInputRef}
        type="file"
        // @ts-ignore
        webkitdirectory="true"
        directory="true"
        className="hidden"
        onChange={handleFolderInputChange}
      />

      {/* Left Sidebar Container */}
      <aside
        id="left-sidebar"
        className={`w-80 md:w-96 bg-m3-sys-surfaceContainerLow border-r border-m3-sys-outlineVariant/40 h-full flex flex-col z-40 transition-transform duration-300 ease-in-out absolute left-0 top-0 shadow-m3-3 select-none ${
          isLeftSidebarOpen ? 'translate-x-0' : '-translate-x-full pointer-events-none'
        }`}
      >
        {/* Top Header & Tabs */}
        <div className="border-b border-m3-sys-outlineVariant/30 bg-m3-sys-surfaceContainer flex-shrink-0">
          <div className="h-16 px-4 flex items-center justify-between">
            <div className="flex items-center space-x-2.5 overflow-hidden">
              <div className="w-9 h-9 rounded-full bg-m3-sys-primary/10 flex items-center justify-center text-m3-sys-primary flex-shrink-0">
                <span className="material-symbols-rounded text-xl leading-none">
                  {activeLeftTab === 'templates' ? 'auto_stories' : 'badge'}
                </span>
              </div>
              <div className="truncate">
                <h2 className="font-bold text-sm text-m3-sys-onSurface truncate">
                  {activeLeftTab === 'templates' ? 'Templates & Bundles' : 'Identifiants (Custom IDs)'}
                </h2>
                <p className="text-[11px] text-m3-sys-onSurfaceVariant truncate">
                  {activeLeftTab === 'templates'
                    ? 'Presets maîtres, déclinaisons & batch'
                    : 'Mapping des variables de surcharges'}
                </p>
              </div>
            </div>

            <div className="flex items-center space-x-1">
              <button
                onClick={() => setIsLeftSidebarOpen(false)}
                title="Réduire le volet gauche"
                className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-m3-sys-surfaceContainerHighest text-m3-sys-onSurfaceVariant hover:text-m3-sys-onSurface transition-all cursor-pointer"
              >
                <span className="material-symbols-rounded text-lg leading-none">chevron_left</span>
              </button>
            </div>
          </div>

          {/* Tab Selector */}
          <div className="grid grid-cols-2 p-1.5 gap-1 bg-m3-sys-surfaceContainerLow border-t border-m3-sys-outlineVariant/20">
            <button
              onClick={() => setActiveLeftTab('templates')}
              className={`py-1.5 px-3 rounded-xl text-xs font-semibold flex items-center justify-center space-x-1.5 transition-all cursor-pointer ${
                activeLeftTab === 'templates'
                  ? 'bg-m3-sys-primaryContainer text-m3-sys-onPrimaryContainer shadow-sm'
                  : 'text-m3-sys-onSurfaceVariant hover:bg-m3-sys-surfaceContainerHighest'
              }`}
            >
              <span className="material-symbols-rounded text-sm">auto_stories</span>
              <span>Templates</span>
              {loadedBundle && (
                <span className="ml-1 px-1.5 py-0.2 bg-m3-sys-primary text-white text-[10px] rounded-full font-mono">
                  {loadedBundle.variants.length + 1}
                </span>
              )}
            </button>

            <button
              onClick={() => setActiveLeftTab('customIds')}
              className={`py-1.5 px-3 rounded-xl text-xs font-semibold flex items-center justify-center space-x-1.5 transition-all cursor-pointer ${
                activeLeftTab === 'customIds'
                  ? 'bg-m3-sys-primaryContainer text-m3-sys-onPrimaryContainer shadow-sm'
                  : 'text-m3-sys-onSurfaceVariant hover:bg-m3-sys-surfaceContainerHighest'
              }`}
            >
              <span className="material-symbols-rounded text-sm">layers</span>
              <span>Calques & IDs</span>
              <span className="ml-1 px-1.5 py-0.2 bg-m3-sys-surfaceContainerHighest text-m3-sys-onSurface text-[10px] rounded-full font-mono">
                {state.elements.length}
              </span>
            </button>
          </div>
        </div>

        {/* TAB 1: TEMPLATES & BUNDLES */}
        {activeLeftTab === 'templates' && (
          <div
            className="flex-1 overflow-y-auto p-4 space-y-5 no-scrollbar"
            onDragEnter={handleDragEnter}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
          >
            {/* Quick Actions Bar */}
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={handleOpenDirectory}
                title="Ouvrir un dossier de Bundle local (showDirectoryPicker)"
                className="p-3 rounded-2xl bg-m3-sys-surfaceContainer hover:bg-m3-sys-surfaceContainerHighest border border-m3-sys-outlineVariant/30 flex items-center justify-center space-x-2 transition-all active:scale-95 cursor-pointer shadow-sm"
              >
                <span className="material-symbols-rounded text-lg text-m3-sys-primary">
                  folder_open
                </span>
                <span className="text-xs font-semibold text-m3-sys-onSurface">Ouvrir Dossier</span>
              </button>

              <button
                onClick={handleOpenFile}
                title="Importer un fichier ZIP ou YAML"
                className="p-3 rounded-2xl bg-m3-sys-surfaceContainer hover:bg-m3-sys-surfaceContainerHighest border border-m3-sys-outlineVariant/30 flex items-center justify-center space-x-2 transition-all active:scale-95 cursor-pointer shadow-sm"
              >
                <span className="material-symbols-rounded text-lg text-m3-sys-primary">
                  file_open
                </span>
                <span className="text-xs font-semibold text-m3-sys-onSurface">Importer Fichier</span>
              </button>
            </div>

            {/* Nouveau Template (Vierge) / Dissocier */}
            <button
              onClick={detachBundleAndResetToBlank}
              title="Dissocier le fichier ou bundle chargé et repartir sur un template vierge"
              className="w-full py-2.5 px-3 rounded-2xl bg-m3-sys-surfaceContainer hover:bg-m3-sys-surfaceContainerHighest border border-m3-sys-outlineVariant/30 flex items-center justify-center space-x-2 transition-all active:scale-95 cursor-pointer text-xs font-semibold text-m3-sys-onSurface shadow-sm"
            >
              <span className="material-symbols-rounded text-base text-m3-sys-primary">
                note_add
              </span>
              <span>Nouveau template (vierge)</span>
            </button>

            {/* Drag & Drop Zone */}
            <div
              className={`p-3.5 rounded-2xl border-2 border-dashed transition-all flex items-center justify-center text-center ${
                isDraggingOver
                  ? 'border-m3-sys-primary bg-m3-sys-primaryContainer/30 scale-[1.02]'
                  : 'border-m3-sys-outlineVariant/40 bg-m3-sys-surfaceContainer/40 hover:border-m3-sys-primary/60'
              }`}
            >
              <div className="flex items-center space-x-2 text-xs text-m3-sys-onSurfaceVariant">
                <span className="material-symbols-rounded text-base text-m3-sys-primary">
                  upload_file
                </span>
                <span className="text-[11px]">
                  Glissez-déposez un <strong>dossier</strong> ou un fichier <strong>.zip / .yml</strong>
                </span>
              </div>
            </div>

            {/* Active Bundle View */}
            {loadedBundle ? (
              <div className="space-y-4">
                {/* Bundle Status Card */}
                <div className="bg-m3-sys-surfaceContainer rounded-2xl p-3.5 border border-m3-sys-outlineVariant/30 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-2 truncate">
                      <span className="material-symbols-rounded text-lg text-m3-sys-primary">
                        folder_zip
                      </span>
                      <span className="text-xs font-bold text-m3-sys-onSurface truncate">
                        {loadedBundle.name}
                      </span>
                    </div>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 font-semibold">
                      Actif
                    </span>
                  </div>

                  {/* Batch Export Button */}
                  <button
                    onClick={() => setIsBatchExportModalOpen(true)}
                    className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-m3-sys-primary to-indigo-600 text-white font-bold text-xs shadow-m3-2 hover:brightness-110 active:scale-98 transition-all flex items-center justify-center space-x-2 cursor-pointer"
                  >
                    <span className="material-symbols-rounded text-base leading-none">bolt</span>
                    <span>Batch Export (Export par lot)</span>
                  </button>

                  {/* Bouton pour dissocier le bundle et repartir sur un template vide */}
                  <button
                    onClick={detachBundleAndResetToBlank}
                    title="Dissocier ce bundle et repartir sur un template vide sans modifier les fichiers sur le disque"
                    className="w-full py-2 px-3 rounded-xl border border-m3-sys-outlineVariant/40 bg-m3-sys-surfaceContainerHighest/40 hover:bg-m3-sys-errorContainer/20 hover:border-m3-sys-error/50 hover:text-m3-sys-error text-m3-sys-onSurfaceVariant text-xs font-semibold transition-all flex items-center justify-center space-x-1.5 cursor-pointer"
                  >
                    <span className="material-symbols-rounded text-base leading-none">link_off</span>
                    <span>Dissocier & Repartir à zéro</span>
                  </button>
                </div>

                {/* 1. MASTER ITEM */}
                {loadedBundle.master && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-m3-sys-onSurfaceVariant px-1">
                      <span className="flex items-center space-x-1">
                        <span className="material-symbols-rounded text-sm text-indigo-400">
                          star
                        </span>
                        <span>Master Preset</span>
                      </span>
                      <span className="text-[10px] font-mono lowercase text-m3-sys-onSurfaceVariant/70">
                        {loadedBundle.master.path || 'master.yml'}
                      </span>
                    </div>

                    <div
                      onClick={() => applyBundleItem(loadedBundle.master!)}
                      className={`p-3 rounded-2xl border transition-all cursor-pointer flex items-center justify-between ${
                        activeBundleItemId === loadedBundle.master.id
                          ? 'border-indigo-500 bg-indigo-500/15 shadow-sm'
                          : 'border-m3-sys-outlineVariant/30 bg-m3-sys-surfaceContainer hover:bg-m3-sys-surfaceContainerHighest'
                      }`}
                    >
                      <div className="flex items-center space-x-2.5 overflow-hidden">
                        <div className="w-8 h-8 rounded-xl bg-indigo-500/20 text-indigo-400 flex items-center justify-center flex-shrink-0">
                          <span className="material-symbols-rounded text-base">palette</span>
                        </div>
                        <div className="truncate">
                          <p className="text-xs font-bold text-m3-sys-onSurface truncate">
                            {loadedBundle.master.name}
                          </p>
                          <p className="text-[10px] text-m3-sys-onSurfaceVariant">
                            Configuration de base
                          </p>
                        </div>
                      </div>

                      <button
                        onClick={e => {
                          e.stopPropagation();
                          saveBundleItemToDisk(loadedBundle.master!);
                        }}
                        title={
                          isItemDirty(loadedBundle.master.id)
                            ? 'Modifications non enregistrées — Cliquer pour sauvegarder dans master.yml'
                            : 'Sauvegarder dans master.yml'
                        }
                        className={`w-7 h-7 rounded-lg transition-all flex items-center justify-center cursor-pointer flex-shrink-0 ${
                          isItemDirty(loadedBundle.master.id)
                            ? 'bg-rose-500/20 text-rose-400 border border-rose-500/50 hover:bg-rose-500 hover:text-white shadow-sm animate-pulse'
                            : activeBundleItemId === loadedBundle.master.id
                            ? 'bg-indigo-500/15 text-indigo-400 border border-indigo-500/30 hover:bg-indigo-500/25'
                            : 'text-m3-sys-onSurfaceVariant/40 hover:text-m3-sys-onSurface hover:bg-m3-sys-surfaceContainerHighest'
                        }`}
                      >
                        <span className="material-symbols-rounded text-base">save</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* 2. OVERRIDES */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-m3-sys-onSurfaceVariant px-1">
                    <span className="flex items-center space-x-1">
                      <span className="material-symbols-rounded text-sm text-amber-400">
                        tune
                      </span>
                      <span>Overrides partagés</span>
                    </span>
                    <button
                      onClick={() => setIsNewOverrideModalOpen(true)}
                      title="Créer un nouvel override partagé (overrides/<slug>.yml)"
                      className="px-2 py-0.5 rounded-full bg-amber-500/20 hover:bg-amber-500/30 text-amber-400 text-[10px] font-bold flex items-center space-x-1 transition-all cursor-pointer"
                    >
                      <span className="material-symbols-rounded text-xs">add</span>
                      <span>Override</span>
                    </button>
                  </div>

                  {Object.keys(loadedBundle.overrides).length > 0 ? (
                    <div className="space-y-1.5">
                      {Object.values(loadedBundle.overrides).map(override => (
                        <div
                          key={override.id}
                          onClick={() => applyBundleItem(override)}
                          className={`p-2.5 rounded-2xl border transition-all cursor-pointer flex items-center justify-between ${
                            activeBundleItemId === override.id
                              ? 'border-amber-500 bg-amber-500/15 shadow-sm'
                              : 'border-m3-sys-outlineVariant/30 bg-m3-sys-surfaceContainer hover:bg-m3-sys-surfaceContainerHighest'
                          }`}
                        >
                          <div className="flex items-center space-x-2.5 overflow-hidden">
                            <div className="w-7 h-7 rounded-lg bg-amber-500/20 text-amber-400 flex items-center justify-center flex-shrink-0">
                              <span className="material-symbols-rounded text-sm">tune</span>
                            </div>
                            <div className="truncate">
                              <p className="text-xs font-semibold text-m3-sys-onSurface truncate">
                                {override.name}
                              </p>
                              <p className="text-[10px] font-mono text-m3-sys-onSurfaceVariant truncate">
                                {override.slug}.yml
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center space-x-1 flex-shrink-0">
                            <button
                              onClick={e => {
                                e.stopPropagation();
                                openNewVariantModal({ overrideSlug: override.slug });
                              }}
                              title={`Décliner une variante à partir de ${override.name}`}
                              className="px-2 h-7 rounded-lg transition-all flex items-center space-x-1 cursor-pointer flex-shrink-0 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400 text-[10px] font-bold"
                            >
                              <span className="material-symbols-rounded text-xs">call_split</span>
                              <span>Décliner</span>
                            </button>

                            <button
                              onClick={e => {
                                e.stopPropagation();
                                saveBundleItemToDisk(override);
                              }}
                              title={
                                isItemDirty(override.id)
                                  ? `Modifications non enregistrées — Cliquer pour sauvegarder dans ${override.slug}.yml`
                                  : `Sauvegarder dans ${override.slug}.yml`
                              }
                              className={`w-7 h-7 rounded-lg transition-all flex items-center justify-center cursor-pointer flex-shrink-0 ${
                                isItemDirty(override.id)
                                  ? 'bg-rose-500/20 text-rose-400 border border-rose-500/50 hover:bg-rose-500 hover:text-white shadow-sm animate-pulse'
                                  : activeBundleItemId === override.id
                                  ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30 hover:bg-amber-500/25'
                                  : 'text-m3-sys-onSurfaceVariant/40 hover:text-m3-sys-onSurface hover:bg-m3-sys-surfaceContainerHighest'
                              }`}
                            >
                              <span className="material-symbols-rounded text-base">save</span>
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="p-3 rounded-2xl border border-dashed border-m3-sys-outlineVariant/40 bg-m3-sys-surfaceContainer/40 text-center space-y-2">
                      <p className="text-[11px] text-m3-sys-onSurfaceVariant">
                        Aucun override défini dans ce bundle.
                      </p>
                      <button
                        onClick={() => setIsNewOverrideModalOpen(true)}
                        className="px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-400 text-xs font-semibold inline-flex items-center space-x-1 transition-all cursor-pointer"
                      >
                        <span className="material-symbols-rounded text-sm">add</span>
                        <span>Créer le premier override</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* 3. VARIANTS (Grouped by Language or Subfolder) */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-m3-sys-onSurfaceVariant px-1">
                    <span className="flex items-center space-x-1">
                      <span className="material-symbols-rounded text-sm text-emerald-400">
                        translate
                      </span>
                      <span>Variantes</span>
                    </span>
                    <button
                      onClick={() => openNewVariantModal()}
                      title="Créer une nouvelle déclinaison / variante"
                      className="px-2 py-0.5 rounded-full bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-400 text-[10px] font-bold flex items-center space-x-1 transition-all cursor-pointer"
                    >
                      <span className="material-symbols-rounded text-xs">add</span>
                      <span>Décliner</span>
                    </button>
                  </div>

                  {Object.keys(groupedVariants).length > 0 ? (
                    Object.entries(groupedVariants).map(([langKey, variants]) => (
                      <div key={langKey} className="space-y-1.5">
                        <div className="flex items-center space-x-1.5 px-1">
                          <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-400 font-mono">
                            {langKey}
                          </span>
                          <span className="text-[11px] text-m3-sys-onSurfaceVariant font-medium">
                            ({variants.length} déclinaison{variants.length > 1 ? 's' : ''})
                          </span>
                        </div>

                        <div className="space-y-1.5">
                          {variants.map(variant => (
                            <div
                              key={variant.id}
                              onClick={() => applyBundleItem(variant)}
                              className={`p-2.5 rounded-2xl border transition-all cursor-pointer flex items-center justify-between ${
                                activeBundleItemId === variant.id
                                  ? 'border-emerald-500 bg-emerald-500/15 shadow-sm'
                                  : 'border-m3-sys-outlineVariant/30 bg-m3-sys-surfaceContainer hover:bg-m3-sys-surfaceContainerHighest'
                              }`}
                            >
                              <div className="flex items-center space-x-2.5 overflow-hidden">
                                <div className="w-7 h-7 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center flex-shrink-0">
                                  <span className="material-symbols-rounded text-sm">flag</span>
                                </div>
                                <div className="truncate">
                                  <p className="text-xs font-semibold text-m3-sys-onSurface truncate">
                                    {variant.name}
                                  </p>
                                  <p className="text-[10px] font-mono text-m3-sys-onSurfaceVariant truncate">
                                    {variant.path}
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center space-x-1 flex-shrink-0">
                                <button
                                  onClick={e => {
                                    e.stopPropagation();
                                    openNewVariantModal({ duplicateFrom: variant });
                                  }}
                                  title={`Dupliquer la variante ${variant.name}`}
                                  className="w-7 h-7 rounded-lg transition-all flex items-center justify-center cursor-pointer flex-shrink-0 text-m3-sys-onSurfaceVariant/60 hover:text-emerald-400 hover:bg-emerald-500/15"
                                >
                                  <span className="material-symbols-rounded text-base">content_copy</span>
                                </button>

                                <button
                                  onClick={e => {
                                    e.stopPropagation();
                                    saveBundleItemToDisk(variant);
                                  }}
                                  title={
                                    isItemDirty(variant.id)
                                      ? `Modifications non enregistrées — Cliquer pour sauvegarder dans ${variant.path}`
                                      : `Sauvegarder dans ${variant.path}`
                                  }
                                  className={`w-7 h-7 rounded-lg transition-all flex items-center justify-center cursor-pointer flex-shrink-0 ${
                                    isItemDirty(variant.id)
                                      ? 'bg-rose-500/20 text-rose-400 border border-rose-500/50 hover:bg-rose-500 hover:text-white shadow-sm animate-pulse'
                                      : activeBundleItemId === variant.id
                                      ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 hover:bg-emerald-500/25'
                                      : 'text-m3-sys-onSurfaceVariant/40 hover:text-m3-sys-onSurface hover:bg-m3-sys-surfaceContainerHighest'
                                  }`}
                                >
                                  <span className="material-symbols-rounded text-base">save</span>
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="p-3 rounded-2xl border border-dashed border-m3-sys-outlineVariant/40 bg-m3-sys-surfaceContainer/40 text-center space-y-2">
                      <p className="text-[11px] text-m3-sys-onSurfaceVariant">
                        Aucune variante définie dans ce bundle.
                      </p>
                      <button
                        onClick={() => openNewVariantModal()}
                        className="px-3 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-400 text-xs font-semibold inline-flex items-center space-x-1 transition-all cursor-pointer"
                      >
                        <span className="material-symbols-rounded text-sm">add</span>
                        <span>Créer la première variante</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="bg-m3-sys-surfaceContainer rounded-2xl p-4 border border-m3-sys-outlineVariant/30 text-center space-y-3">
                <div className="w-12 h-12 rounded-full bg-m3-sys-primary/10 text-m3-sys-primary mx-auto flex items-center justify-center">
                  <span className="material-symbols-rounded text-2xl">folder_zip</span>
                </div>
                <div>
                  <h4 className="text-xs font-bold text-m3-sys-onSurface">
                    Aucun Bundle actif
                  </h4>
                  <p className="text-[11px] text-m3-sys-onSurfaceVariant mt-1">
                    Ouvrez un dossier de bundle existant sur votre disque, importez une archive ZIP ou exportez votre canvas actuel ci-dessous.
                  </p>
                </div>
                <div className="flex justify-center space-x-2 pt-1">
                  <button
                    onClick={handleOpenDirectory}
                    className="px-3.5 py-1.5 rounded-full bg-m3-sys-primary text-white text-xs font-bold hover:brightness-110 active:scale-95 transition-all cursor-pointer shadow-sm flex items-center space-x-1.5"
                  >
                    <span className="material-symbols-rounded text-sm">folder_open</span>
                    <span>Ouvrir un dossier</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: CUSTOM IDS (CALQUES & VARIABLES) */}
        {activeLeftTab === 'customIds' && (
          <div className="flex-1 overflow-y-auto p-4 space-y-4 no-scrollbar">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-xs font-bold text-m3-sys-onSurface">
                  Calques & Identifiants
                </h3>
                <p className="text-[11px] text-m3-sys-onSurfaceVariant">
                  1er plan en haut • {state.elements.length} calque{state.elements.length > 1 ? 's' : ''}
                </p>
              </div>

              <div className="flex items-center space-x-1.5">
                {clipboardElements.length > 0 && (
                  <button
                    onClick={pasteElements}
                    title={`Coller ${clipboardElements.length} élément(s) du presse-papiers (Ctrl+V)`}
                    className="px-2.5 py-1.5 rounded-full bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400 text-[11px] font-semibold transition-all active:scale-95 cursor-pointer flex items-center space-x-1"
                  >
                    <span className="material-symbols-rounded text-sm">content_paste</span>
                    <span>Coller ({clipboardElements.length})</span>
                  </button>
                )}

                <button
                  onClick={autoGenerateCustomIds}
                  title="Générer automatiquement des IDs personnalisés pour les éléments sans ID"
                  className="px-2.5 py-1.5 rounded-full bg-m3-sys-primary/10 hover:bg-m3-sys-primary/20 text-m3-sys-primary text-[11px] font-semibold transition-all active:scale-95 cursor-pointer flex items-center space-x-1"
                >
                  <span className="material-symbols-rounded text-sm">magic_button</span>
                  <span>Auto-ID</span>
                </button>
              </div>
            </div>

            {/* Elements List ordered from Front (last index) to Back (index 0) */}
            <div className="space-y-2.5">
              {[...state.elements].reverse().map((el: CanvasElement) => {
                const realIndex = state.elements.findIndex(item => item.id === el.id);
                const isTopLayer = realIndex === state.elements.length - 1;
                const isBottomLayer = realIndex === 0;
                const isSelected = state.selectedElementIds ? state.selectedElementIds.includes(el.id) : state.selectedElementId === el.id;
                const selectionIndex = state.selectedElementIds && isSelected ? state.selectedElementIds.indexOf(el.id) + 1 : undefined;
                const isText = el.type === 'text';
                const isDevice = el.type === 'device';
                const isWatch = el.type === 'watch';

                const trimmedId = (el.customId || '').trim();
                const isDuplicateId =
                  trimmedId.length > 0 &&
                  state.elements.filter(other => (other.customId || '').trim() === trimmedId).length > 1;
                const isInvalidFormat = trimmedId.length > 0 && /[^a-zA-Z0-9_-]/.test(trimmedId);

                let iconName = 'category';
                let elementLabel = 'Élément';

                if (isText) {
                  iconName = 'title';
                  elementLabel = el.text || 'Texte sans contenu';
                } else if (isDevice) {
                  iconName = el.deviceType === 'pixel-tab' ? 'tablet_android' : 'smartphone';
                  elementLabel = `Appareil (${el.deviceType})`;
                } else if (isWatch) {
                  iconName = 'watch';
                  elementLabel = `Montre (${el.watchType})`;
                } else {
                  elementLabel = `Forme (${el.shapeType})`;
                }

                return (
                  <div
                    key={el.id}
                    onClick={e => selectElement(el.id, e.ctrlKey || e.metaKey)}
                    className={`p-3 rounded-2xl border transition-all cursor-pointer space-y-2 ${
                      isSelected
                        ? 'border-m3-sys-primary bg-m3-sys-primaryContainer/20 shadow-sm'
                        : 'border-m3-sys-outlineVariant/30 bg-m3-sys-surfaceContainer hover:bg-m3-sys-surfaceContainerHighest'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center space-x-2 overflow-hidden">
                        {selectionIndex !== undefined && (state.selectedElementIds?.length || 0) > 1 && (
                          <span className="w-4 h-4 rounded-full bg-m3-sys-primary text-m3-sys-onPrimary text-[10px] font-bold flex items-center justify-center flex-shrink-0">
                            {selectionIndex}
                          </span>
                        )}
                        <span className="material-symbols-rounded text-base text-m3-sys-primary flex-shrink-0">
                          {iconName}
                        </span>
                        <span className="text-xs font-semibold text-m3-sys-onSurface truncate">
                          {elementLabel}
                        </span>
                      </div>

                      <div className="flex items-center space-x-0.5 flex-shrink-0">
                        <span className="text-[10px] font-mono text-m3-sys-onSurfaceVariant/70 px-1">
                          #{realIndex + 1}
                        </span>
                        <button
                          onClick={e => {
                            e.stopPropagation();
                            copyElements([el.id]);
                          }}
                          title="Copier cet élément (Ctrl+C)"
                          className="w-6 h-6 rounded-full flex items-center justify-center text-m3-sys-onSurfaceVariant hover:text-m3-sys-primary hover:bg-m3-sys-primary/10 transition-all cursor-pointer"
                        >
                          <span className="material-symbols-rounded text-sm">content_copy</span>
                        </button>
                        {loadedBundle && (
                          <button
                            onClick={e => {
                              e.stopPropagation();
                              openCopyToModal([el.id]);
                            }}
                            title="Copier vers un autre Master, Override ou Variante..."
                            className="w-6 h-6 rounded-full flex items-center justify-center text-m3-sys-onSurfaceVariant hover:text-m3-sys-primary hover:bg-m3-sys-primary/10 transition-all cursor-pointer"
                          >
                            <span className="material-symbols-rounded text-sm">drive_file_move</span>
                          </button>
                        )}
                        <button
                          onClick={e => {
                            e.stopPropagation();
                            bringForward(el.id);
                          }}
                          disabled={isTopLayer}
                          title="Monter le calque d'un niveau"
                          className="w-6 h-6 rounded-full flex items-center justify-center text-m3-sys-onSurfaceVariant hover:text-m3-sys-onSurface hover:bg-m3-sys-surfaceContainerHighest disabled:opacity-30 disabled:pointer-events-none transition-all cursor-pointer"
                        >
                          <span className="material-symbols-rounded text-sm">keyboard_arrow_up</span>
                        </button>
                        <button
                          onClick={e => {
                            e.stopPropagation();
                            sendBackward(el.id);
                          }}
                          disabled={isBottomLayer}
                          title="Descendre le calque d'un niveau"
                          className="w-6 h-6 rounded-full flex items-center justify-center text-m3-sys-onSurfaceVariant hover:text-m3-sys-onSurface hover:bg-m3-sys-surfaceContainerHighest disabled:opacity-30 disabled:pointer-events-none transition-all cursor-pointer"
                        >
                          <span className="material-symbols-rounded text-sm">keyboard_arrow_down</span>
                        </button>
                        <button
                          onClick={e => {
                            e.stopPropagation();
                            deleteElement(el.id);
                          }}
                          title="Supprimer cet élément"
                          className="w-6 h-6 rounded-full flex items-center justify-center text-m3-sys-onSurfaceVariant hover:text-rose-400 hover:bg-rose-500/10 transition-all cursor-pointer"
                        >
                          <span className="material-symbols-rounded text-sm">delete</span>
                        </button>
                      </div>
                    </div>

                    {/* Inline Custom ID input */}
                    <div className="space-y-1" onClick={e => e.stopPropagation()}>
                      <div className="flex items-center space-x-2">
                        <span className="text-[10px] font-mono text-m3-sys-onSurfaceVariant flex-shrink-0">
                          customId:
                        </span>
                        <input
                          type="text"
                          value={el.customId || ''}
                          onChange={e => updateElementCustomId(el.id, e.target.value)}
                          placeholder="ex: title, badge, hero_device..."
                          className={`flex-1 px-2.5 py-1 text-xs font-mono font-medium rounded-lg bg-m3-sys-surfaceContainerHighest border text-m3-sys-onSurface focus:ring-1 focus:outline-none ${
                            isDuplicateId || isInvalidFormat
                              ? 'border-amber-500 focus:ring-amber-500'
                              : 'border-m3-sys-outlineVariant/40 focus:ring-m3-sys-primary'
                          }`}
                        />
                      </div>
                      {(isDuplicateId || isInvalidFormat) && (
                        <p className="text-[10px] text-amber-400 flex items-center space-x-1 pl-1">
                          <span className="material-symbols-rounded text-xs">warning</span>
                          <span>
                            {isDuplicateId
                              ? 'Cet identifiant est utilisé par plusieurs calques'
                              : 'Utilisez uniquement lettres, chiffres, _ ou -'}
                          </span>
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}

              {state.elements.length === 0 && (
                <div className="p-6 text-center text-xs text-m3-sys-onSurfaceVariant bg-m3-sys-surfaceContainer rounded-2xl border border-m3-sys-outlineVariant/30">
                  Aucun élément sur le canvas. Ajoutez du texte ou des formes pour leur attribuer un custom ID.
                </div>
              )}
            </div>

            {/* Info Box */}
            <div className="bg-m3-sys-surfaceContainer rounded-2xl p-3.5 border border-m3-sys-outlineVariant/30 space-y-1.5 text-xs text-m3-sys-onSurfaceVariant">
              <p className="font-bold text-m3-sys-onSurface flex items-center space-x-1">
                <span className="material-symbols-rounded text-sm text-m3-sys-primary">help</span>
                <span>Comment utiliser les Custom IDs ?</span>
              </p>
              <p className="text-[11px] leading-relaxed">
                Les IDs permettent de cibler précisément un élément dans les fichiers YAML du bundle :
              </p>
              <div className="bg-m3-sys-surfaceContainerHighest p-2 rounded-xl font-mono text-[10px] space-y-1">
                <p className="text-indigo-400">content:</p>
                <p className="pl-3 text-emerald-400">main_title: "Mon titre"</p>
                <p className="text-indigo-400">elements:</p>
                <p className="pl-3 text-emerald-400">hero_badge:</p>
                <p className="pl-6 text-amber-400">solidColor: "#ff0000"</p>
              </div>
            </div>
          </div>
        )}
      </aside>

      {/* Modal to create or duplicate a variant */}
      <NewVariantModal
        isOpen={isNewVariantModalOpen}
        onClose={closeNewVariantModal}
        initialOverrideSlug={variantModalOverrideSlug}
        duplicateFromVariant={variantModalDuplicateSource}
      />

      {/* Modal to create a new override */}
      <NewOverrideModal
        isOpen={isNewOverrideModalOpen}
        onClose={() => setIsNewOverrideModalOpen(false)}
      />
    </>
  );
};
