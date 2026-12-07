# Changelog

Toutes les évolutions notables de **FrameMy.App Studio (FrameMyApp-Banner)** sont consignées dans ce fichier.

Le format s'appuie sur [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/) et le projet suit [Semantic Versioning](https://semver.org/lang/fr/) (`MAJOR.MINOR.PATCH`).

Les tags Git suivent strictement le numéro de version de `package.json` sans préfixe (ex. `1.0.0`, `1.0.1`). Ce même numéro est écrit dans `master.yml` afin de permettre l'invocation reproductible du moteur headless CI/CD sur le tag correspondant.

---

## [Unreleased]

### Added
- **Arrondi proportionnel des angles pour les formes *Quadrilatère* (`quadCornerRadius`)** : ajout d'un curseur *Arrondi des angles* (`0%` à `50%`) dans `ShapeControls` calculant à chaque sommet un arc circulaire tangent dont la distance de retrait est proportionnelle à la longueur des côtés adjacents (`d = ratio × min(L_in, L_out)` via `computeRoundedQuadGeometry` / `quadPointsToSvgPath` dans `src/utils/quadHelper.ts`), appliqué au découpage CSS (`clip-path: path(...)`), au contour vectoriel SVG, à l'ombre portée, aux tracés Canvas (`effectsHelper`) et persisté en YAML en cascade (`master.yml` / overrides / variants).
- **Mode de répétition (`imageTileMode`: `none` / `repeat` / `mirror`) pour les fonds de type `image`** : ajout d'un sélecteur *Répétition du motif (Tile mode)* et d'un curseur de zoom direct dans `BackgroundControls`, d'un moteur de rendu Canvas haute résolution sans couture (`src/utils/tileRenderHelper.ts`, compatible avec le flou gaussien, le flou cinétique radial et l'export `html-to-image`/headless), ainsi que de la levée des contraintes de dézoom minimal (`1%` à `500%`) et de déplacement en mode `repeat`/`mirror` (`imageCropHelper`, `InPlaceImageCropper`, `CanvasViewport`, sérialisation YAML en cascade dans `templateEngine`).
- **Nouvelles polices pour les éléments texte (`Manrope`, `Outfit`, `Plus Jakarta Sans`, `SF Pro Display`, `SF Pro Text`, `Sora`, `Ubuntu`)** : ajout des imports Google Fonts (`Manrope:wght@200..800`, `Outfit:wght@100..900`, `Plus+Jakarta+Sans:ital,wght@0,200..800;1,200..800`, `Sora:wght@100..800`, `Ubuntu:ital,wght@0,300;0,400;0,500;0,700`) dans `index.html`, déclarations `@font-face` CORS-compatibles pour `SF Pro Display` (100–900) et `SF Pro Text` (300–700) dans `src/index.css`, et intégration dans le sélecteur de polices (`TextControls`).

### Changed
- **Alignement d'une multi-sélection par rapport à la composition** : lors d'un alignement avec référence *Composition* (`reference === 'canvas'`), `alignElements` (`src/utils/alignment.ts`) calcule désormais la boîte englobante du groupe sélectionné (`getSelectionAABB`) et déplace l'ensemble du groupe d'un même décalage afin d'aligner le groupe dans la composition sans modifier le positionnement relatif des éléments sélectionnés.

### Fixed
- **Fiabilisation & observabilité de la CLI Headless (`scripts/generate-batch-cli.mjs`)** : remplacement du serveur de développement Vite avec HMR par un build statique de production (`vite build` avec réutilisation de `dist/` s'il est à jour) servi via `vite preview` (éliminant les erreurs `504 Outdated Optimize Dep` sur clone CI frais), ajout du logging complet des diagnostics navigateur (`page.on('console')`, `page.on('requestfailed')` et réponses HTTP ≥ 400), correction du passage de l'option `timeout` à `page.waitForFunction` sous Playwright et ajout d'une relance automatique via `page.reload()` en cas d'expiration de l'attente du pont `__FRAMEMYAPP_CLI__`.
- **Saisie clavier de code couleur hexadécimal dans `ColorAlphaPicker`** : suppression de la mutation de `ref` pendant le rendu (qui, sous `React.StrictMode`, réécrasait immédiatement le champ avec `#RRGGBBAA` dès l'émission d'une valeur) et limitation de l'application temps réel aux codes complets sur 6 ou 8 caractères (`#RRGGBB` / `#RRGGBBAA`), tout en conservant le support des raccourcis 3/4 caractères (`#RGB` / `#RGBA`) à la validation (`Entrée` / `blur`), avec désactivation du correcteur orthographique (`spellCheck={false}`).

---

## [1.2.0] - 2026-11-22

### Added
- **Options CLI `--format` et `--q` dans le Batch Export Headless** : `scripts/generate-batch-cli.mjs`, `HeadlessExportBridge` et `captureZoneToBlob` prennent désormais en charge `--format jpg|png|webp` (alias `-f`, `jpeg` → `jpg`, `png` par défaut) et `--q <1-100>` (alias `-q`, `--quality`, `92` par défaut) pour contrôler le format de sortie et la qualité de compression JPEG/WebP (avec fond blanc opaque appliqué automatiquement en JPEG).
- **Filtre CLI `--lang` / `-l` dans le Batch Export Headless** : `scripts/generate-batch-cli.mjs` et `HeadlessExportBridge` acceptent désormais `--lang <lang>` (répétable ou séparé par des virgules, ex. `--lang fr,en`) pour ne rendre que les variantes des langues ciblées.

### Fixed
- **Compatibilité ESM `js-yaml` v5 dans la CLI Headless** : remplacement de l'import par défaut `import yaml from 'js-yaml'` par l'import nommé `import { load as yamlLoad } from 'js-yaml'` dans `scripts/generate-batch-cli.mjs` (résout `SyntaxError: The requested module 'js-yaml' does not provide an export named 'default'` sous Node.js ESM).
- **Détection de version sur fichier YAML maître racine arbitraire** : `detectMasterVersion` dans `scripts/generate-batch-cli.mjs` applique désormais le même fallback que `bundleIo.ts` (`master.yml` → `banner_template.yml` → YAML racine tel que `sunrise.yml` / `yatzy.yml`).
- **Crash Playwright/Chromium sur les bundles volumineux (payload `page.evaluate`)** : les assets binaires ne sont plus encodés en base64 dans le payload JSON envoyé à `page.evaluate` ; un middleware Vite local (`/__bundle_assets__/<relPath>`) diffuse désormais chaque asset image à la demande en HTTP directement depuis le disque (payload `page.evaluate` réduit à quelques Ko et chargement mémoire paresseux dans Chromium).
- **Prise en charge des liens symboliques (symlinks) dans la CLI Headless** : `readBundleFromDisk` résout désormais les symlinks de fichiers et de dossiers via `fs.statSync`, avec protection anti-cycles (`realpathSync`) et tolérance aux liens cassés.
- **Fuite de propriétés (couleur, saisie en cours) lors du changement d'élément sélectionné** : ajout d'une clé React dédiée par élément et vue active dans `SideDrawer` (`TextControls`, `ShapeControls`, `DeviceControls`, `BackgroundControls`, `ExportControls`, géométrie), blur préalable des champs actifs du volet droit avant tout changement de sélection dans `EditorContext`, et synchronisation synchrone de `ColorAlphaPicker` (empêchant un `blur`/`change` tardif d'écraser les propriétés de l'élément nouvellement sélectionné).
- **Undo / Redo inter-vues en mode Bundle (Master / Override / Variante)** : `useCanvasHistory` enregistre désormais l'identifiant et le nom de la vue active (`bundleItemId`, `bundleItemName`) ainsi que des transitions `{ before, after }` scellées au changement de vue (`sealCurrentHistoryState`) sans polluer la pile d'historique par les navigations ; lors d'un `Undo` ou `Redo` déclenché depuis une autre vue, l'éditeur annule l'auto-sync en attente de la vue sortante, resélectionne automatiquement la vue concernée et applique le snapshot sur celle-ci (avec notification explicite et gestion cohérente de `lastSavedSignatureRef`).

---

## [1.1.0] - 2026-11-20

### Added
- **Copier / Coller d'éléments intra- et inter-Master/Override/Variante** : presse-papiers réactif (persistant via `localStorage` et accessible via `Ctrl+C`/`Ctrl+V`, le volet droit `LayerOrderControls`/`AlignmentControls`, l'onglet *Calques & IDs* et la `BottomBar`), conservant les coordonnées exactes `(x, y)` et le `customId` lors d'un collage vers un autre master/override/variante (avec suffixe unique `_copy`/`_copy_N` et décalage `+24px` dans le même document), ainsi qu'une modale **Copier vers…** (`CopyElementToModal`) permettant d'injecter directement un ou plusieurs éléments dans un ou plusieurs masters, overrides ou variantes au choix avec sérialisation YAML par diff et sauvegarde disque.
- **Forme *Quadrilatère* en perspective (`shapeType: "quadrilateral"`)** : remplace *Pilule* dans le sélecteur de formes (`ShapeControls`, tout en conservant la rétrocompatibilité YAML de `"pill"`). Permet de repositionner indépendamment les 4 angles (`quadPoints: { tl, tr, br, bl }`) directement via 4 poignées losanges ambre sur le canevas ou par coordonnées numériques dans le volet droit, avec contour vectoriel SVG et ombre portée fidèle à la silhouette.
- **Projection perspective d'image (*Adapter à la forme*)** : option activée par défaut (`quadImageFit: true`) lorsqu'une image est appliquée sur un quadrilatère, projetant les 4 coins de l'image dans les 4 sommets du quadrilatère par homographie projective 2D (`matrix3d` via `src/utils/quadHelper.ts`).
- **Héritage d'override à la création d'une variante** : ajout dans `NewVariantModal` d'une liste déroulante *Override hérité* (par défaut `Sans override hérité`, affichée dès qu'un override existe dans le bundle) qui positionne automatiquement l'identifiant (`slug`), le titre et les textes résolus de l'override choisi, avec détection de collision de chemin cible.
- **Bouton *Décliner* sur les overrides** : chaque override de l'onglet *Templates & Bundles* (`LeftSidebar`) propose un bouton **Décliner** ouvrant directement la modale de création de variante avec cet override pré-sélectionné.
- **Bouton *Dupliquer* sur les variantes** : chaque variante de l'onglet *Templates & Bundles* propose un bouton **Dupliquer** ouvrant la modale en mode duplication avec choix obligatoire d'un chemin disponible (non déjà pris), reprise de l'identifiant et de l'override éventuel, et clonage intégral de toutes les propriétés YAML de la variante source.
- **Versionnage automatique de `master.yml`** : `serializeCanvasToMaster` exporte désormais automatiquement la version exacte de FrameMy.App Studio (`APP_VERSION` issu de `package.json`, identique au tag Git) dans le champ `version` de `master.yml`.
- **Contrôle de version dans la CLI Headless** : `scripts/generate-batch-cli.mjs` lit la version référencée dans `master.yml`, l'affiche au démarrage et émet un avertissement explicite si elle diffère de la version du moteur exécuté afin de garantir un checkout CI/CD sur le bon tag.
- **Skill `release-versioning`** (`.skills/release-versioning/SKILL.md`) : protocole dédié aux sauts de version SemVer, tags Git sans préfixe, promotion du `CHANGELOG.md`, matrice de compatibilité et préparation de l'itération suivante.

### Changed
- **Recentrage et scaling adaptatif du viewport** : lors du chargement initial d'un template ou de la sélection d'un `master`, la vue est automatiquement scalée et centrée dans la zone libre au-dessus de la barre d'outils inférieure (`BottomBar`) et entre les panneaux latéraux ouverts ; lors du passage d'un override ou d'une variante à un(e) autre, le zoom et le centrage actuels sont conservés tant que `canvasWidth` et `canvasHeight` ne changent pas.
- **Unification de la documentation** : fusion de la spécification dans `docs/TEMPLATE_SYSTEM.md` (incluant `zoomBlur*`, `gradientStops`, `glow`, sauvegarde par diff, Batch Export UI/CJK et exemple GitHub Actions avec checkout automatique du tag issu de `master.yml`).
- **Mise à jour de `AGENTS.md`, `README.md` et des skills** (`documentation-maintenance`, `banner-template-architecture`, `frugal-workflow`) pour imposer le maintien continu du `CHANGELOG.md`, de la documentation et des skills sans contradiction d'outillage.

### Fixed
- **Persistance de l'ordre des plans (`elementOrder`) dans les overrides et variantes** : `serializeCanvasToOverride` et `serializeCanvasToVariant` enregistrent désormais `elementOrder` (du fond vers le 1er plan) dès que l'empilement des calques diffère du parent (`master` ou `master + override`) — par exemple après avoir descendu un élément sous un autre plan — et `applyLayer` réapplique cet ordre au chargement.
- **Persistance des éléments supprimés (`removedElements`) dans les overrides et variantes** : `serializeCanvasToOverride` et `serializeCanvasToVariant` enregistrent désormais dans `removedElements` les identifiants (`customId` ou `id`) des éléments (formes, textes, appareils) supprimés par rapport au parent (`master` ou `master + override`) tout en nettoyant leurs anciennes entrées `elements`/`content`/`images` ; `applyLayer` / `resolveComposition` les exclut lors du chargement de l'override et de ses variantes, et prend également en charge la sérialisation/chargement des nouveaux éléments ajoutés.
- **Centrage et couverture des images dans les formes avec bordure (`stroke`)** : la bordure de `ShapeElement` est désormais rendue dans un calque superposé (`pointer-events-none`) à l'intérieur du périmètre de la forme au lieu de réduire la *padding-box* de l'image, et `computeImageCropGeometry` arrondit par excès (`Math.ceil`) en mode `cover` ; l'image reste ainsi centrée au pixel près sans aucun décalage ni espace avant la bordure.

### Removed
- Suppression des documents redondants/obsolètes `docs/DOCUMENTATION.md` et `docs/ARENA_PRODUCTION_PLAN.md`.

---

## [1.0.0] - 2026-11-03

### Added
- **Initial release** de FrameMy.App Studio (React 18, TypeScript, Vite, Tailwind CSS Material 3, Light/Dark mode).
- **Éditeur Canvas interactif (standard Figma)** : textes riches (Google Fonts, glow, ombre, alignement horizontal/vertical), formes vectorielles et textures image, mockups d'appareils (`pixel-10`, `iphone-pro-max`, `samsung-galaxy`, `pixel-tab` avec métal brossé, Dynamic Island, reflets), sélection multiple (*marquee*), pan (`Espace+clic`, molette, trackpad), *Smart Guides* magnétiques, alignement AABB orienté, cropper d'image in-place, raccourcis clavier (`?`, `Ctrl+Z/Y`, `Ctrl+C/V/D/A/S`).
- **Arrière-plans avancés** : couleur unie, dégradé linéaire/radial, image (flou, voile, Zoom Blur), et génération d'arrière-plan par IA (Google Gemini via `config.ia.yaml`).
- **Système de Templates & Bundles YAML** : cascade `master.yml` → `overrides/<slug>.yml` → `variants/<lang>/<slug>.yml`, identifiants sémantiques (`customId`), sérialisation par diff automatique, résolution d'assets en cascade, synchronisation disque (File System Access API) et import/export d'archives ZIP.
- **Batch Export HD & CI/CD Headless** : export PNG/JPEG/WebP jusqu'à 4× avec fidélité typographique CJK, et exécution automatisée headless Playwright via `generateBatchForBundle.sh` (`scripts/generate-batch-cli.mjs`) avec streaming des PNG générés.
- **Résilience & Qualité** : `ErrorBoundary` avec sauvegarde de brouillon, garde `beforeunload`, verrou de synchronisation disque, suite de tests unitaires du moteur (`npm test`).
