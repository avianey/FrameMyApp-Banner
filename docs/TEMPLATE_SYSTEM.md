# Spécification Technique & Guide de Génération de Bundles/Templates (FrameMy.App Studio)

> **Destinataires** : Développeurs, Agents IA, Intégrations LLM automatisées.  
> **Objet** : Guide normatif complet pour générer automatiquement l'arborescence, les fichiers YAML (`master`, `overrides`, `variants`) et les ressources graphiques d'un Bundle prêt à être importé dans FrameMy.App Studio.

---

## 1. Arborescence Standard d'un Bundle

Un bundle est un dossier (ou une archive `.zip`) contenant la configuration complète d'une campagne de bannières avec ses thèmes et ses déclinaisons multilingues.

### Structure des dossiers :

```text
mon_marketing_bundle/            # Dossier racine (ou contenu direct du ZIP)
│
├── master.yml                   # [OBLIGATOIRE] Canevas de référence (dimensions, fond, calques complets)
│
├── overrides/                   # [OPTIONNEL] Surcharges thématiques / visuelles partagées
│   ├── 01_promo_flash.yml       # -> Thème promotionnel (ex: fond rouge, badge promo)
│   └── 02_dark_premium.yml      # -> Thème sombre (ex: fond sombre, typographie or)
│
├── variants/                    # [OPTIONNEL] Déclinaisons finales (textes, langues, formats)
│   ├── fr/
│   │   ├── 01_promo_flash.yml   # -> Textes traduits en Français pour le thème 01
│   │   └── 02_dark_premium.yml  # -> Textes traduits en Français pour le thème 02
│   ├── en/
│   │   ├── 01_promo_flash.yml   # -> Textes traduits en Anglais pour le thème 01
│   │   └── 02_dark_premium.yml
│   └── es/
│       └── 01_promo_flash.yml   # -> Textes traduits en Espagnol
│
└── assets/                      # [OPTIONNEL] Ressources graphiques (images, logos, textures)
    ├── logo_principal.svg       # -> Asset global accessible par toutes les déclinaisons
    ├── bg_pattern.png
    └── fr/
        └── badge_cocorico.png   # -> Asset spécifique à la langue/variante locale
```

### Règle d'association des Slugs :
Le nom de fichier sans extension est appelé le **slug** (ex: `01_promo_flash`).
- Une variante dans `variants/fr/01_promo_flash.yml` hérite **automatiquement** des propriétés de l'override `overrides/01_promo_flash.yml` s'il existe !
- Si aucun override n'a le même slug, la variante hérite directement du `master.yml`.

---

## 2. Règle Clé : Les Identifiants Sémantiques (`customId`)

Dans `master.yml`, chaque élément dispose d'un attribut **`customId`**. C'est cette clé sémantique (et non l'ID technique interne) qui sert de variable de ciblage dans les fichiers d'overrides et de variantes.

### Conventions de nommage recommandées pour une IA :
* Textes : `main_title`, `subtitle`, `cta_text`, `badge_text`, `price_tag`, `disclaimer`
* Formes & Cartes : `hero_card`, `badge_pill`, `cta_button`, `divider_line`, `accent_shape`
* Mockups Terminaux (Devices) : `hero_device`, `phone_mockup`, `tablet_preview`
* Montres Connectées (Watches) : `watch_face`, `hero_watch`, `companion_watch`
* Fond : ciblé via le mot-clé réservé `background` ou `bg`

---

## 3. Schéma Exhaustif des Fichiers YAML

### 3.1 Fichier Maître : `master.yml`

Le fichier maître définit l'état initial complet de la composition.

> **Versionnage obligatoire (`version`)** : Lors de chaque sérialisation (`serializeCanvasToMaster`), FrameMy.App Studio inscrit automatiquement dans `master.yml` le numéro de version exact de l'application (issu de `package.json`, ex. `"1.0.1"`). Ce numéro correspond **1:1 au tag Git** du dépôt `FrameMyApp-Banner` afin que la CLI headless CI/CD puisse être invoquée sur la version exacte du moteur qui a construit le bundle (rendu garanti identique). Les anciens bundles indiquant `version: "1.0"` restent compatibles en lecture.

```yaml
name: "Campagne Printemps 2025"
version: "1.0.1"              # [RECOMMANDÉ] Version FrameMy.App Studio (= tag Git) ayant construit ce master
canvasWidth: 800              # [Optionnel] Largeur du canevas (800 par défaut)
canvasHeight: 600             # [Optionnel] Hauteur du canevas (600 par défaut)

# Cadrage et dimensions d'exportation
exportZone:
  x: 50
  y: 40
  width: 700
  height: 525
  preset: "custom"             # "custom", "square", "banner", "story", "facebook", "twitter", etc.
  ratio: 1.3333333333333333    # width / height
  targetWidth: 1200            # Largeur finale du PNG exporté
  targetHeight: 900            # Hauteur finale du PNG exporté
  lockRatio: true

# Arrière-plan du canevas
background:
  type: "linear"               # "solid", "linear", "radial", "image"
  solidColor: "rgba(79, 70, 229, 1)"
  color1: "rgba(99, 102, 241, 1)"
  color2: "rgba(236, 72, 153, 0.95)"
  angle: 135                   # Orientation en degrés (0 à 360)
  radialShape: "circle"
  radialColor1: "rgba(244, 63, 94, 1)"
  radialColor2: "rgba(30, 27, 75, 1)"
  imageUrl: ""                 # Nom du fichier dans assets/ ou URL
  imageFit: "cover"            # "cover", "contain", "auto"
  imageTileMode: "none"        # "none", "repeat" (répétition infinie), "mirror" (miroir alterné sans couture)
  imageOffsetX: 0              # Décalage horizontal en px
  imageOffsetY: 0              # Décalage vertical en px
  imageScale: 1                # Échelle de l'image (1.0 à 5 en cover, 0.1 à 5 en contain, 0.01 à 5 en repeat/mirror)
  imageBlurEnable: false       # Flou d'arrière-plan
  imageBlur: 4                 # Rayon du flou en px (0 à 30)
  imageOverlayEnable: false    # Voile / calque coloré par-dessus l'image
  imageOverlayColor: "rgba(0, 0, 0, 0.4)"
  zoomBlurEnable: false        # Flou cinétique radial (Zoom Blur)
  zoomBlurIntensity: 25        # Intensité du flou cinétique (0 à 100)
  zoomBlurOrigin: "auto-device" # "auto-device", "canvas-center", "custom"
  zoomBlurOriginX: 50          # Origine X en % si zoomBlurOrigin: "custom"
  zoomBlurOriginY: 50          # Origine Y en % si zoomBlurOrigin: "custom"

# Liste ordonnée des calques (du bas vers le haut)
elements:
  # 1. Exemple d'élément Forme (Shape)
  - id: "shape-1"
    customId: "hero_card"
    type: "shape"
    shapeType: "rounded-rect"   # "rectangle", "rounded-rect", "circle", "quadrilateral", "star", "hexagon" (rétrocompat: "pill")
    x: 480
    y: 180
    width: 240
    height: 240
    rotation: 8                 # Rotation en degrés (-180 à 180)
    fillType: "linear"          # "none", "solid", "linear", "radial", "image"
    solidColor: "rgba(16, 185, 129, 0.9)"
    color1: "rgba(6, 182, 212, 0.9)"
    color2: "rgba(59, 130, 246, 0.9)"
    angle: 45
    radialColor1: "rgba(245, 158, 11, 1)"
    radialColor2: "rgba(220, 38, 38, 0.85)"
    # Stops personnalisés optionnels (remplacent color1/color2 ou radialColor1/radialColor2)
    gradientStops:
      - { color: "rgba(6, 182, 212, 0.9)", offset: 0 }
      - { color: "rgba(59, 130, 246, 0.9)", offset: 100 }
    imageUrl: ""                # Si fillType: "image"
    imageFit: "cover"           # "cover", "contain", "auto"
    # Optionnel — uniquement si shapeType: "quadrilateral"
    # Coordonnées normalisées [0..1] des 4 sommets (tl, tr, br, bl)
    # quadPoints:
    #   tl: { x: 0.1, y: 0.06 }
    #   tr: { x: 0.9, y: 0.06 }
    #   br: { x: 1, y: 0.94 }
    #   bl: { x: 0, y: 0.94 }
    # quadImageFit: true        # Projette les 4 coins de l'image en perspective dans les 4 angles (défaut: true)
    # quadCornerRadius: 12      # Arrondi des angles en % (0..50) proportionnel aux longueurs des côtés adjacents (défaut: 0)
    opacity: 0.95               # 0.05 à 1.0
    borderRadius: 24            # Rayon d'arrondi en pixels
    stroke:
      enable: true
      width: 3
      color: "rgba(255, 255, 255, 0.9)"
    glow:
      enable: false
      color: "rgba(59, 130, 246, 0.85)"
      blur: 16
      x: 0
      y: 0
    shadow:
      enable: true
      color: "rgba(0, 0, 0, 0.35)"
      blur: 16
      x: 4
      y: 8

  # 2. Exemple d'élément Texte (Text)
  - id: "txt-1"
    customId: "main_title"
    type: "text"
    text: "Offre Exclusive de Printemps"
    x: 70
    y: 120
    width: 380
    height: 90
    rotation: 0
    fontFamily: "Space Grotesk" # Polices : "Baloo 2", "Caveat", "Cinzel", "Dancing Script", "DM Serif Display", "Inter", "Lobster", "Manrope", "Montserrat", "Noto Sans JP", "Oswald", "Outfit", "Pacifico", "Playfair Display", "Plus Jakarta Sans", "Poppins", "Roboto", "SF Pro Display", "SF Pro Text", "Sora", "Space Grotesk", "Ubuntu"
    fontWeight: 700             # 100 à 900
    fontSize: 42
    color: "rgba(255, 255, 255, 1)"
    letterSpacing: 0
    lineHeight: 1.2
    minLines: 1
    textAlign: "left"           # "left", "center", "right", "justify"
    verticalAlign: "top"        # "top", "middle", "bottom"
    glow:
      enable: false
      color: "rgba(59, 130, 246, 0.85)"
      blur: 16
      x: 0
      y: 0
    shadow:
      enable: true
      color: "rgba(0, 0, 0, 0.45)"
      blur: 8
      x: 2
      y: 4

  - id: "txt-2"
    customId: "cta_text"
    type: "text"
    text: "Profiter de l'offre →"
    x: 70
    y: 240
    width: 250
    height: 40
    rotation: 0
    fontFamily: "Inter"
    fontWeight: 600
    fontSize: 20
    color: "rgba(255, 255, 255, 0.95)"
    letterSpacing: 0.5
    lineHeight: 1.3
    minLines: 1
    textAlign: "left"
    verticalAlign: "top"
    glow:
      enable: false
      color: "rgba(0, 0, 0, 0)"
      blur: 0
      x: 0
      y: 0
    shadow:
      enable: false
      color: "rgba(0, 0, 0, 0)"
      blur: 0
      x: 0
      y: 0

  # 3. Exemple d'élément Mockup d'Appareil (Device)
  - id: "dev-1"
    customId: "hero_device"
    type: "device"
    deviceType: "iphone-pro-max" # "pixel-10", "iphone-pro-max", "samsung-galaxy", "pixel-tab"
    x: 480
    y: 90
    width: 250
    height: 500
    rotation: -4
    bodyColor: "rgba(30, 41, 59, 1)"           # Couleur du châssis extérieur
    brushedMetal: true                         # Finition métal brossé réaliste
    brushedMetalOpacity: 0.05                  # Opacité de la texture brossée (0.01 à 0.20)
    bodyThicknessPercent: 3.5                  # Épaisseur du châssis en % de la largeur
    screenBorderColor: "rgba(0, 0, 0, 1)"       # Bordure d'écran intérieure (bezel)
    screenBorderWidthPercent: 1.5              # Épaisseur de bordure d'écran en %
    screenImageUrl: "app_screenshot.png"       # Capture d'écran (chemin relatif assets/ ou URL)
    screenFit: "cover"                         # "cover", "contain", "fill"
    screenColor: "rgba(0, 0, 0, 1)"            # Couleur de fond d'écran
    showButtons: true                          # Boutons physiques latéraux
    buttonColor: "rgba(71, 85, 105, 1)"
    showCamera: true                           # Caméra / Dynamic Island / Poinçon
    showHomeIndicator: true                    # Barre de navigation Home iOS/Android
    homeIndicatorColor: "rgba(255, 255, 255, 0.45)"
    showFlare: true                            # Reflet d'écran réaliste en biseau
    flareColor: "rgba(255, 255, 255, 0.22)"
    flareAngle: 45                             # Orientation du reflet (0° à 360°)
    flareSpread: 40                            # Étendue du reflet (10% à 100%)
    borderRadiusPercent: 12                    # Rayon des coins en % de la largeur
    glow:
      enable: false
      color: "rgba(99, 102, 241, 0.6)"
      blur: 16
      x: 0
      y: 0
    shadow:
      enable: true
      color: "rgba(0, 0, 0, 0.45)"
      blur: 24
      x: 8
      y: 16

  # 4. Exemple d'élément Montre Connectée (Watch)
  - id: "watch-1"
    customId: "watch_face"
    type: "watch"
    watchType: "galaxy-watch" # "apple-watch", "pixel-watch", "galaxy-watch", "apple-watch-ultra"
    x: 760
    y: 220
    width: 210
    height: 344
    rotation: 6
    bodyColor: "#2c3036"                       # Couleur de la coque / boîtier
    brushedMetal: true                         # Finition métal brossé
    bodyThicknessPercent: 4.2                  # Épaisseur de la coque en %
    showLugs: true                             # Cornes d'attache métalliques
    screenBorderColor: "#000000"               # Bordure d'écran (bezel intérieur)
    screenBorderWidthPercent: 2.8              # Épaisseur du bezel en %
    screenImageUrl: "watch_screenshot.png"     # Image du cadran (surchargeable via images.<customId>)
    screenFit: "cover"                         # "cover", "contain"
    screenColor: "#05070a"
    borderRadiusPercent: 50                    # Arrondi continu de 0 (carré) à 50 (rond parfait)
    showButtons: true                          # Couronne rotative & boutons physiques
    buttonColor: "#4c525c"
    showBand: true                             # Afficher le bracelet supérieur et inférieur
    bandColor: "#263244"                       # Couleur du bracelet
    bandTexture: "leather"                     # Matière mate : "matte" (plastique/silicone mat) | "leather" (cuir grainé réaliste)
    bandWidthPercent: 54                       # Largeur du bracelet en % du boîtier
    bandLengthPercent: 32                      # Longueur visible de chaque brin en %
    bandCurvatureIntensity: 60                 # Galbe 3D mat d'enroulement poignet (ombrage progressif + fuite coutures, 0 à 100)
    showBandStitching: true                    # Coutures sellier latérales fuyant vers l'arrière (non bouclées)
    bandStitchingColor: "rgba(226, 232, 240, 0.65)"
    showFlare: true                            # Reflet sur le cristal (bezel + cadran)
    flareMode: "glass"                         # "glass" (reflet bombé 2.5D/dôme sur le bord du verre) | "flat" (voile linéaire)
    flareColor: "rgba(255, 255, 255, 0.48)"
    flareAngle: 180                            # 180 = Haut, 135 = Haut-Gauche, 90 = Gauche, 225 = Haut-Droite, 270 = Droite
    flareSpread: 58                            # Arc d'enveloppement autour du cristal (%)
    flareThickness: 11                         # Largeur radiale du galbe de verre en % (3 à 30)
    glow:
      enable: false
      color: "rgba(56, 189, 248, 0.75)"
      blur: 20
      x: 0
      y: 0
    shadow:
      enable: true
      color: "rgba(0, 0, 0, 0.35)"
      blur: 20
      x: 0
      y: 10
```

---

### 3.2 Fichier Override : `overrides/<slug>.yml`

Les overrides servent à modifier l'apparence globale (couleurs de fond, teintes des formes, styles typographiques) pour un thème spécifique sans répéter la traduction des textes.

```yaml
name: "01 — Thème Vente Flash Rouge"

# Surcharge de l'arrière-plan
background:
  type: "linear"
  color1: "rgba(185, 28, 28, 1)"
  color2: "rgba(67, 20, 7, 1)"
  angle: 120

# Remplacement d'images éventuelles (fond, forme ou écran de device)
images:
  background: "bg_flash_sale.jpg"
  hero_card: "badge_promo.png"
  hero_device: "screen_promo.png"

# Surcharge ciblée des attributs d'éléments par customId (ou ajout complet)
elements:
  hero_card:
    solidColor: "rgba(239, 68, 68, 1)"
    borderRadius: 30
  hero_device:
    bodyColor: "rgba(185, 28, 28, 1)"
  cta_text:
    color: "rgba(254, 240, 138, 1)"
    fontSize: 22

# Éléments hérités du Master explicitement supprimés dans cet override (optionnel)
removedElements:
  - "promo_badge"

# Ordre personnalisé des plans du fond vers le 1er plan si différent du Master (optionnel)
elementOrder:
  - "hero_card"
  - "hero_device"
  - "cta_text"
```

---

### 3.3 Fichier Variante : `variants/<lang>/<slug>.yml`

Les fichiers de variantes ciblent principalement la localisation linguistique et les ajustements fins spécifiques à une langue ou un persona.

```yaml
name: "01 — Vente Flash (FR)"

# 1. Remplacement simple des textes via 'content' (syntaxe recommandée)
content:
  main_title: "Jusqu'à -50% ce week-end seulement"
  cta_text: "Commander maintenant →"

# 2. Remplacement d'images localisées (formes ou captures d'écran de devices)
images:
  hero_card: "badge_fr.png"
  hero_device: "screen_fr.png"

# 3. Ajustements visuels fins si le texte traduit est plus long
elements:
  main_title:
    fontSize: 36        # Réduit pour éviter que le texte français ne déborde
    lineHeight: 1.15
```

---

## 4. Moteur de Résolution en Cascade (`resolveComposition`)

Lors de la sélection d'une variante ou lors du Batch Export, le moteur de composition applique les couches dans cet ordre strict :

```mermaid
flowchart LR
    A["1. master.yml<br/>(Base complète)"] --> B["2. overrides/<slug>.yml<br/>(Thème / Couleurs / Styles)"]
    B --> C["3. variants/<lang>/<slug>.yml<br/>(Textes traduits / Localisation)"]
    C --> D["Composition Finale Résolue<br/>(Prête pour rendu PNG)"]
```

1. **Master (`master.yml`)** : Charge l'intégralité du canevas (éléments complets, coordonnées, styles).
2. **Override (`overrides/<slug>.yml`)** : Écrase le fond, les styles ou les attributs d'éléments ciblés par leur `customId`.
3. **Variant (`variants/<lang>/<slug>.yml`)** :
   - Injection des textes traduits définis dans `content: { [customId]: "texte" }`.
   - Injection des images définies dans `images: { [customId]: "nom_fichier" }` : remplace l'image d'arrière-plan (`background` / `bg`), l'image d'une forme (`imageUrl`) ou la capture d'écran d'un mockup terminal (`screenImageUrl`).
   - Surcharges fines dans `elements: { [customId]: { fontSize: ... } }`.
4. **Résolution des Assets (`resolveAsset`)** :
   - Recherche d'abord dans le dossier localisé : `assets/<lang>/<filename>`
   - Remonte ensuite au dossier parent : `assets/<filename>`
   - Lors d'un import disque ou drag & drop, les images sont stockées sous `assets/` et sérialisées en chemins relatifs propres (jamais de Base64 dans les `.yml`).

### 4.1 Édition Live, Sauvegarde par Diff & Dirty State

- **Sérialisation minimale par diff** : Lorsqu'un override ou une variante est sauvegardé depuis l'éditeur, le moteur (`serializeCanvasToOverride`, `serializeCanvasToVariant`) calcule automatiquement le différentiel par rapport au parent (`master` ou `master + override`) afin de ne persister que les propriétés réellement modifiées.
- **Indicateur *Dirty State*** : Dès qu'une modification non enregistrée affecte l'élément actif, l'icône disquette de la ligne correspondante dans le volet gauche passe en rouge vif. Un clic persiste immédiatement le YAML sur disque via la File System Access API.
- **Création de déclinaisons (`+ Décliner`)** : Accepte une langue simple (`fr`, `ja`) ou un chemin imbriqué (`feature/fr`, `marketing/de`), empêche les collisions avec un chemin déjà existant et crée immédiatement le fichier YAML sur disque. Lorsqu'au moins un override existe dans le bundle, une liste déroulante *Override hérité* (par défaut `Sans override hérité`) permet d'hériter d'un override en pré-remplissant automatiquement l'identifiant (`slug`), le titre et les textes résolus de l'override.
- **Déclinaison directe depuis un override (`Décliner`)** : Chaque override de la liste *Overrides partagés* dispose d'un bouton **Décliner** ouvrant la modale de création de variante avec cet override déjà sélectionné.
- **Duplication d'une variante (`Dupliquer`)** : Chaque variante dispose d'un bouton **Dupliquer** ouvrant la modale avec choix obligatoire d'un nouveau chemin non déjà pris, tout en reprenant l'identifiant (`slug`), l'override éventuel et en clonant intégralement toutes les propriétés de la variante source (`content`, `background`, `elements`, `images`, `exportZone`, `metadata`, dimensions).
- **Copier / Coller d'éléments intra- et inter-cibles** : Tout élément (ou multi-sélection) peut être copié/collé (`Ctrl+C`/`Ctrl+V` ou boutons **Copier / Coller**) au sein du même master/override/variante ou vers un autre master/override/variante (avec préservation des coordonnées `(x, y)` et du `customId` en inter-cibles), ou directement injecté dans une ou plusieurs cibles du bundle via **Copier vers…**.

### 4.2 Matrice de Correspondance YAML ↔ TypeScript

| Bloc YAML | Propriété TypeScript | Exemple YAML |
| :--- | :--- | :--- |
| `version` (`master.yml`) | `BannerMasterConfig.version` (`APP_VERSION`) | `version: "1.0.1"` |
| `background.type` | `BackgroundConfig.type` | `type: "linear"` |
| `background.color1` | `BackgroundConfig.color1` | `color1: "rgba(30, 27, 75, 1)"` |
| `background.imageUrl` | `BackgroundConfig.imageUrl` | `imageUrl: "assets/bg.jpg"` |
| `background.imageTileMode` | `BackgroundConfig.imageTileMode` | `imageTileMode: "mirror"` |
| `background.zoomBlur*` | `BackgroundConfig.zoomBlur*` | `zoomBlurEnable: true` |
| `exportZone.targetWidth` | `ExportZone.targetWidth` | `targetWidth: 1200` |
| `content.<customId>` | `TextElementModel.text` | `content.main_title: "Bonjour"` |
| `elements.<customId>.<prop>` | `CanvasElement.<prop>` | `elements.badge.solidColor: "#ff0000"` |
| `elements.<customId>.quadPoints` | `ShapeElementModel.quadPoints` | `quadPoints: { tl: { x: 0.1, y: 0.06 }, ... }` |
| `elements.<customId>.quadImageFit` | `ShapeElementModel.quadImageFit` | `quadImageFit: true` |
| `elements.<customId>.quadCornerRadius` | `ShapeElementModel.quadCornerRadius` | `quadCornerRadius: 15` |
| `elements.<customId>.watchType` | `WatchElementModel.watchType` | `watchType: "pixel-watch"` |
| `elements.<customId>.bandColor` | `WatchElementModel.bandColor` | `bandColor: "#8a542e"` |
| `elements.<customId>.bandTexture` | `WatchElementModel.bandTexture` | `bandTexture: "leather"` |
| `elements.<customId>.bandCurvatureIntensity` | `WatchElementModel.bandCurvatureIntensity` | `bandCurvatureIntensity: 60` |
| `elements.<customId>.showBandStitching` | `WatchElementModel.showBandStitching` | `showBandStitching: true` |
| `elements.<customId>.flareMode` | `WatchElementModel.flareMode` | `flareMode: "glass"` |
| `elements.<customId>.flareThickness` | `WatchElementModel.flareThickness` | `flareThickness: 12` |
| `removedElements` | `BannerOverrideConfig.removedElements` \| `BannerVariantConfig.removedElements` | `removedElements: ["promo_badge"]` |
| `elementOrder` | `BannerOverrideConfig.elementOrder` \| `BannerVariantConfig.elementOrder` | `elementOrder: ["bg_card", "hero_device"]` |
| `images.<customId>` | `ShapeElementModel.imageUrl` \| `DeviceElementModel.screenImageUrl` \| `WatchElementModel.screenImageUrl` | `images.watch_face: "watch_fr.png"` |
| `images.background` | `BackgroundConfig.imageUrl` | `images.background: "cover.jpg"` |

### 4.3 Batch Export Interactif (UI) & Fidélité CJK

- **Groupes repliables** : La modale Batch Export regroupe les cibles en 3 sections (*Master* et *Overrides* repliés/décochés par défaut, *Variantes* dépliées/cochées par défaut) avec compteurs et raccourcis *Tout cocher / Tout décocher*.
- **Destinations & Formats** : Export direct vers un dossier disque horodaté (File System Access API) ou en archive `.ZIP`, aux formats **PNG**, **JPEG** ou **WebP** (mise à l'échelle jusqu'à 4×).
- **Fidélité typographique CJK** : Avant la capture, le moteur extrait les lignes visuelles natives du navigateur (`Range.getClientRects()`), injecte `Noto Sans JP` et fige les `line-height` en pixels absolus pour éviter toute dérive sur les langues sans espaces (japonais, chinois, coréen).

---

## 5. Guide Opérationnel pour une IA : Comment Générer un Bundle

Pour qu'une IA produise un bundle valide sans erreur d'interprétation, elle doit respecter la checklist suivante :

### Règles d'Or :
1. **Dimensions du canevas stables** :
   - Par défaut, le canevas adopte les dimensions de `exportZone.width` et `exportZone.height` du master (ou `canvasWidth`/`canvasHeight` s'ils sont explicitement spécifiés).
   - L'ajout d'une image de fond par une variante ou un override **ne modifie pas** les dimensions du canevas, garantissant un positionnement et une échelle stables pour tous les textes et formes.
2. **Toujours définir `customId`** sur chaque élément du `master.yml`.
3. **Faire correspondre les slugs** : si le fichier override s'appelle `overrides/01_sale.yml`, les déclinaisons linguistiques doivent s'appeler `variants/fr/01_sale.yml`, `variants/en/01_sale.yml`, etc.
4. **Format des couleurs** : utiliser systématiquement des chaînes RGBA valides (ex: `"rgba(79, 70, 229, 1)"`) ou HEX.
5. **Pour les textes traduits** : préférer la syntaxe concise `content: { customId: "texte" }` plutôt que de répéter tout l'objet de l'élément.
6. **Ajuster la taille de police** (`fontSize`) si la langue cible est notoirement plus verbeuse (ex: Français ou Allemand vs Anglais).

---

## 6. Template de Prompt Système pour LLM / Agent

Copiez-collez ce prompt pour instruire une IA de générer un bundle complet :

````markdown
Tu es un générateur expert de templates de bannières pour FrameMy.App Studio.
Génère l'arborescence et les fichiers YAML complets pour une campagne publicitaire sur le thème : "[THÈME OU PRODUIT]".

Contraintes impératives :
1. Crée un fichier `master.yml` complet contenant au minimum :
   - `exportZone` (700x525 px, targetWidth: 1200, targetHeight: 900)
   - `background` (linear, solid ou image)
   - 2 à 4 éléments (`text`, `shape` ou `device`) ayant chacun un `customId` explicite (ex: `main_title`, `subtitle`, `cta_text`, `badge_card`, `phone_mockup`).
2. Crée 2 thèmes visuels dans `overrides/` :
   - `overrides/01_promo.yml`
   - `overrides/02_dark.yml`
3. Crée les déclinaisons linguistiques dans `variants/` pour `fr` et `en` :
   - `variants/fr/01_promo.yml` et `variants/fr/02_dark.yml`
   - `variants/en/01_promo.yml` et `variants/en/02_dark.yml`
4. Utilise la clé `content` pour les textes traduits, `images` pour les captures d'écran ou visuels spécifiques et `elements` pour les adaptations de taille de police (`fontSize`).
5. Présente chaque fichier dans un bloc de code séparé avec son chemin relatif complet en en-tête.
````

---

## 7. Exemple Concret Prêt à l'Emploi : Campagne "Application Mobile Fitness"

### `master.yml`
```yaml
name: "Fitness App Launch"
version: "1.0.1"
exportZone:
  x: 50
  y: 40
  width: 700
  height: 525
  preset: "custom"
  ratio: 1.3333333333333333
  targetWidth: 1200
  targetHeight: 900
  lockRatio: true
background:
  type: "linear"
  solidColor: "rgba(15, 23, 42, 1)"
  color1: "rgba(30, 41, 59, 1)"
  color2: "rgba(15, 23, 42, 1)"
  angle: 140
elements:
  - id: "shape-badge"
    customId: "promo_badge"
    type: "shape"
    shapeType: "pill"
    x: 70
    y: 90
    width: 140
    height: 38
    rotation: 0
    fillType: "solid"
    solidColor: "rgba(56, 189, 248, 0.2)"
    stroke:
      enable: true
      width: 1.5
      color: "rgba(56, 189, 248, 0.8)"
    borderRadius: 999
    opacity: 1
  - id: "txt-badge"
    customId: "badge_label"
    type: "text"
    text: "NOUVEAU"
    x: 75
    y: 98
    width: 130
    height: 24
    rotation: 0
    fontFamily: "Inter"
    fontWeight: 700
    fontSize: 13
    color: "rgba(56, 189, 248, 1)"
    letterSpacing: 1.5
    lineHeight: 1.2
    minLines: 1
  - id: "txt-title"
    customId: "main_title"
    type: "text"
    text: "Atteignez vos objectifs de forme"
    x: 70
    y: 150
    width: 440
    height: 100
    rotation: 0
    fontFamily: "Space Grotesk"
    fontWeight: 700
    fontSize: 40
    color: "rgba(255, 255, 255, 1)"
    letterSpacing: -0.5
    lineHeight: 1.15
    minLines: 1
  - id: "txt-cta"
    customId: "cta_text"
    type: "text"
    text: "Commencer l'essai gratuit →"
    x: 70
    y: 280
    width: 260
    height: 40
    rotation: 0
    fontFamily: "Inter"
    fontWeight: 600
    fontSize: 18
    color: "rgba(244, 63, 94, 1)"
    letterSpacing: 0
    lineHeight: 1.3
    minLines: 1

  - id: "dev-phone"
    customId: "app_mockup"
    type: "device"
    deviceType: "pixel-10"
    x: 480
    y: 70
    width: 210
    height: 420
    rotation: 5
    bodyColor: "rgba(30, 41, 59, 1)"
    screenImageUrl: "fitness_screen.png"
    screenFit: "cover"
    showButtons: true
    buttonColor: "rgba(71, 85, 105, 1)"
    showCamera: true
    showFlare: true
    shadow:
      enable: true
      color: "rgba(0, 0, 0, 0.4)"
      blur: 20
      x: 6
      y: 12
```

### `overrides/01_intense_red.yml`
```yaml
name: "01 — Thème Énergie Rouge"
background:
  type: "linear"
  color1: "rgba(153, 27, 27, 1)"
  color2: "rgba(69, 10, 10, 1)"
  angle: 160
elements:
  promo_badge:
    solidColor: "rgba(254, 202, 202, 0.2)"
    stroke:
      color: "rgba(252, 165, 165, 0.9)"
  badge_label:
    color: "rgba(254, 226, 226, 1)"
  cta_text:
    color: "rgba(253, 224, 71, 1)"
  app_mockup:
    bodyColor: "rgba(127, 29, 29, 1)"
```

### `variants/fr/01_intense_red.yml`
```yaml
name: "01 — Énergie Rouge (FR)"
content:
  badge_label: "ÉDITION 2025"
  main_title: "Dépassez vos limites au quotidien"
  cta_text: "Démarrer l'entraînement →"
images:
  app_mockup: "fitness_screen_fr.png"
elements:
  main_title:
    fontSize: 38
```

### `variants/en/01_intense_red.yml`
```yaml
name: "01 — Intense Red (EN)"
content:
  badge_label: "2025 EDITION"
  main_title: "Push beyond your limits daily"
  cta_text: "Start training now →"
images:
  app_mockup: "fitness_screen_en.png"
elements:
  main_title:
    fontSize: 40
```

---

## 8. Génération Automatisée en CI/CD (Headless Browser CLI)

Lorsqu'un dépôt tiers (ex. `XYZ`) contient un répertoire configuré comme bundle FrameMy.App (`master.yml`, `overrides/`, `variants/`, `assets/`), un pipeline CI/CD peut cloner le dépôt [FrameMyApp-Banner](https://github.com/avianey/FrameMyApp-Banner) (`https://github.com/avianey/FrameMyApp-Banner.git` ou `git@github.com:avianey/FrameMyApp-Banner.git`) et générer tous les visuels PNG de manière déterministe via un navigateur Chromium headless (Playwright).

### 8.1 Syntaxe de la Commande

```bash
git clone https://github.com/avianey/FrameMyApp-Banner.git {checkoutDir}
{checkoutDir}/generateBatchForBundle.sh --in <bundleDirPath> --out <outputDirPath> [options]
```

### 8.2 Arguments & Options

| Option | Description |
| :--- | :--- |
| `--in`, `-i <dir>` | **(Obligatoire)** Chemin vers le dossier du bundle FrameMyApp d'entrée (relatif au répertoire courant ou absolu). |
| `--out`, `-o <dir>` | **(Obligatoire)** Chemin vers le dossier de destination où seront écrits les PNG générés. |
| *(Par défaut)* | Génère uniquement les déclinaisons finales (`variants/<lang>/<slug>.png`) directement dans `<outputDirPath>`. Si le bundle ne comporte aucune variante (template simple), exporte `master.png`. |
| `--all`, `-a` | Exporte l'intégralité du bundle : `master.png`, `overrides/<slug>.png` et `variants/<lang>/<slug>.png`. |
| `--include-master` | Ajoute `master.<ext>` à l'export. |
| `--include-overrides` | Ajoute `overrides/<slug>.<ext>` à l'export. |
| `--no-variants` | Exclut `variants/<lang>/<slug>.<ext>` de l'export. |
| `--lang`, `-l <lang>` | Filtre les variantes exportées par langue/sous-dossier (répétable ou séparé par des virgules, ex. `--lang fr,en` ou `--lang fr-FR`). |
| `--format`, `-f <png\|jpg\|webp>` | Format d'image de sortie : `png` (défaut, sans perte), `jpg` (alias `jpeg`, fond blanc opaque) ou `webp`. |
| `--q`, `--quality`, `-q <1-100>` | Qualité de compression pour `jpg` et `webp` (entier de `1` à `100`, `92` par défaut). |
| `--help`, `-h` | Affiche l'aide de la commande. |

### 8.3 Fonctionnement Interne & Contrôle de Version

1. **Résolution de la version du moteur (`master.yml` → Tag Git)** :
   - Chaque `master.yml` produit par FrameMy.App Studio contient un champ `version` (ex. `version: "1.0.1"`) correspondant exactement au **tag Git** du dépôt `FrameMyApp-Banner`.
   - Au démarrage, `scripts/generate-batch-cli.mjs` détecte le fichier maître (`master.yml`, `master.yaml`, `master.json`, `banner_template.yml` ou, en fallback identique à `bundleIo.ts`, le YAML racine du bundle comme `sunrise.yml` / `yatzy.yml`), compare sa version avec celle du dépôt checkout (`package.json`) et émet un avertissement explicite en cas d'écart.
2. **Autonomie CI** : Le script `generateBatchForBundle.sh` vérifie automatiquement la présence de `node_modules`, du package `playwright` et du binaire Chromium headless (les installe à la volée si absents). Il supporte également les variables d'environnement `CHROME_PATH` ou `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` si le runner CI fournit déjà son propre binaire Chromium.
3. **Résolution des chemins & symlinks** : Les chemins relatifs passés à `--in` et `--out` sont résolus par rapport au répertoire de travail de l'appelant (`pwd`). La lecture disque suit les liens symboliques (fichiers et dossiers) avec protection contre les boucles de symlinks et ignorance gracieuse des liens cassés.
4. **Rendu 1:1 via build statique (`vite build` + `vite preview`), diffusion HTTP à la demande & résilience CI** : La CLI compile un build statique de production dans `dist/` (réutilisé automatiquement entre plusieurs invocations si les sources n'ont pas changé) puis démarre un serveur `vite preview` local sur un port éphémère (`127.0.0.1`) en mode `?headless=1` sans HMR (évitant toute erreur `504 Outdated Optimize Dep` sur clone CI frais). Un middleware dédié (`/__bundle_assets__/<relPath>`) sert les assets binaires directement en HTTP depuis le disque : seuls les fichiers YAML/JSON et les URLs d'assets transitent via `page.evaluate`, les images non référencées ne sont jamais chargées en RAM, et chaque image générée est streamée vers le disque au fil de l'eau (`onExportedItem`). Les événements navigateur (`pageerror`, `console`, `requestfailed` et réponses HTTP ≥ 400) sont journalisés en temps réel, et une relance automatique via `page.reload()` est effectuée si l'initialisation du pont `__FRAMEMYAPP_CLI__` expire.

### 8.4 Exemple d'Intégration GitHub Actions (avec checkout automatique du tag `master.yml`)

```yaml
jobs:
  generate-promo-banners:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout repository XYZ
        uses: actions/checkout@v4

      - name: Read required FrameMyApp version from master.yml
        id: bundle
        run: |
          VERSION=$(sed -nE 's/^version:[[:space:]]*["'\'']?([^"'\''#[:space:]]+).*/\1/p' ./marketing/framemyapp-bundle/master.yml | head -n 1)
          echo "version=${VERSION:-main}" >> "$GITHUB_OUTPUT"

      - name: Checkout FrameMyApp-Banner engine on exact bundle version
        uses: actions/checkout@v4
        with:
          repository: avianey/FrameMyApp-Banner
          ref: ${{ steps.bundle.outputs.version }}
          path: .framemyapp-engine

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: 20

      - name: Generate promotional assets from bundle
        run: |
          ./.framemyapp-engine/generateBatchForBundle.sh \
            --in ./marketing/framemyapp-bundle \
            --out ./build/promo-assets

      - name: Upload generated assets
        uses: actions/upload-artifact@v4
        with:
          name: promo-banners
          path: ./build/promo-assets
```

