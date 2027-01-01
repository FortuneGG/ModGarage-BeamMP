import fs from 'fs';
import os from 'os';
import path from 'path';
import { LibraryItem, ModType } from '../../shared/types';
import { FastZipEntry, FastZipReader } from './fastZip';

export interface InspectedArchive {
  type: ModType;
  name: string;
  version: string;
  author: string;
  sizeBytes: number;
  internalKeys: string[];
  mapPath?: string;
  previewDataUrl?: string;
}

interface CacheRecord {
  mtimeMs: number;
  sizeBytes: number;
  data: InspectedArchive;
}

const memoryCache = new Map<string, CacheRecord>();
let cacheFilePath: string | null = null;
let cacheDirty = false;

export function initInspectorCache(cacheDir: string): void {
  if (cacheFilePath) return;
  try {
    fs.mkdirSync(cacheDir, { recursive: true });
    cacheFilePath = path.join(cacheDir, 'zip-inspect-cache-v3.json');
    if (fs.existsSync(cacheFilePath)) {
      const parsed = JSON.parse(fs.readFileSync(cacheFilePath, 'utf-8')) as Record<
        string,
        CacheRecord
      >;
      for (const [k, v] of Object.entries(parsed)) {
        if (v && v.data) memoryCache.set(k, v);
      }
    }
  } catch {
    // ignore corrupt cache
  }
}

export function flushInspectorCache(): void {
  if (!cacheDirty || !cacheFilePath) return;
  try {
    const obj: Record<string, CacheRecord> = {};
    for (const [k, v] of memoryCache.entries()) {
      obj[k] = v;
    }
    fs.writeFileSync(cacheFilePath, JSON.stringify(obj), 'utf-8');
    cacheDirty = false;
  } catch {
    // ignore write failure
  }
}

function safeParseJson(text: string): Record<string, unknown> | null {
  try {
    const cleaned = text.replace(/^\uFEFF/, '').replace(/,\s*([}\]])/g, '$1');
    return JSON.parse(cleaned);
  } catch {
    return null;
  }
}

function humanizeSlug(slug: string): string {
  return slug
    .replace(/\.zip$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

function bufferToDataUrl(buf: Buffer, entryName: string): string | undefined {
  // Keep cached thumbnails compact (< 350 KB) for fast UI rendering
  if (!buf || buf.length === 0 || buf.length > 350 * 1024) {
    return undefined;
  }
  const ext = path.extname(entryName).toLowerCase();
  const mime =
    ext === '.png'
      ? 'image/png'
      : ext === '.webp'
      ? 'image/webp'
      : 'image/jpeg';
  return `data:${mime};base64,${buf.toString('base64')}`;
}

export function inspectZipArchive(filePath: string): InspectedArchive {
  if (!fs.existsSync(filePath)) {
    throw new Error('Файл не найден на диске');
  }

  const stat = fs.statSync(filePath);
  if (stat.size === 0) {
    throw new Error('Архив пуст (0 байт)');
  }

  const cacheKey = filePath.toLowerCase();
  const cached = memoryCache.get(cacheKey);
  if (
    cached &&
    cached.sizeBytes === stat.size &&
    Math.abs(cached.mtimeMs - stat.mtimeMs) < 1000
  ) {
    return cached.data;
  }

  let zip: FastZipReader;
  try {
    zip = new FastZipReader(filePath);
  } catch (err) {
    throw new Error(
      err instanceof Error
        ? err.message
        : 'Архив повреждён или не является корректным .zip-файлом'
    );
  }

  try {
    const entries = zip.getEntries();
    if (!entries || entries.length === 0) {
      throw new Error('Архив не содержит файлов');
    }

    const levelFolders = new Set<string>();
    const vehicleFolders = new Set<string>();
    const luaKeys = new Set<string>();

    let modInfoEntry: FastZipEntry | undefined;
    let levelInfoEntry: FastZipEntry | undefined;
    let vehicleInfoEntry: FastZipEntry | undefined;
    let levelInfoPath: string | undefined;
    let previewEntry: FastZipEntry | undefined;

    for (const entry of entries) {
      const norm = entry.entryName.replace(/\\/g, '/').replace(/^\/+/, '');
      const lower = norm.toLowerCase();

      if (
        !modInfoEntry &&
        !entry.isDirectory &&
        lower.startsWith('mod_info/') &&
        lower.endsWith('/info.json')
      ) {
        modInfoEntry = entry;
      }

      const levelMatch = norm.match(/(?:^|\/)levels\/([^/]+)\/(.+)$/i);
      if (levelMatch) {
        const levelFolder = levelMatch[1];
        if (levelFolder.toLowerCase() !== 'common') {
          levelFolders.add(levelFolder);
        }
        const rest = levelMatch[2].toLowerCase();
        if (rest === 'info.json' && !entry.isDirectory && !levelInfoEntry) {
          levelInfoEntry = entry;
          levelInfoPath = `/levels/${levelFolder}/info.json`;
        }
        if (
          !previewEntry &&
          !entry.isDirectory &&
          entry.uncompressedSize <= 350 * 1024 &&
          (rest.endsWith('preview.jpg') ||
            rest.endsWith('preview.png') ||
            rest.endsWith('_preview.jpg') ||
            rest.endsWith('_preview.png'))
        ) {
          previewEntry = entry;
        }
      }

      const vehicleMatch = norm.match(/(?:^|\/)vehicles\/([^/]+)\/(.+)$/i);
      if (vehicleMatch) {
        const vehFolder = vehicleMatch[1];
        if (vehFolder.toLowerCase() !== 'common') {
          vehicleFolders.add(vehFolder);
        }
        const rest = vehicleMatch[2].toLowerCase();
        if (rest === 'info.json' && !entry.isDirectory && !vehicleInfoEntry) {
          vehicleInfoEntry = entry;
        }
        if (
          !previewEntry &&
          !entry.isDirectory &&
          entry.uncompressedSize <= 350 * 1024 &&
          (rest === 'default.png' ||
            rest === 'default.jpg' ||
            rest.endsWith('_preview.png') ||
            rest.endsWith('_preview.jpg'))
        ) {
          previewEntry = entry;
        }
      }

      const luaMatch = norm.match(/^(?:lua\/ge\/extensions|scripts)\/([^/]+)/i);
      if (luaMatch) {
        luaKeys.add(`lua/${luaMatch[1].toLowerCase()}`);
      }
    }

    let type: ModType = 'mod';
    let mapPath: string | undefined;
    const internalKeys: string[] = [];

    if (levelFolders.size > 0) {
      type = 'map';
      const firstLevel = Array.from(levelFolders)[0];
      mapPath = levelInfoPath || `/levels/${firstLevel}/info.json`;
      for (const lf of levelFolders) internalKeys.push(`levels/${lf.toLowerCase()}`);
    } else if (vehicleFolders.size > 0) {
      type = 'vehicle';
      for (const vf of vehicleFolders) internalKeys.push(`vehicles/${vf.toLowerCase()}`);
    } else {
      type = 'mod';
      for (const lk of luaKeys) internalKeys.push(lk);
      if (internalKeys.length === 0) {
        internalKeys.push(`mod/${path.basename(filePath, '.zip').toLowerCase()}`);
      }
    }

    const readJson = (e?: FastZipEntry) => {
      if (!e) return null;
      try {
        return safeParseJson(zip.readEntry(e, 512 * 1024).toString('utf-8'));
      } catch {
        return null;
      }
    };

    const modInfoJson = readJson(modInfoEntry);
    const levelInfoJson = type === 'map' ? readJson(levelInfoEntry) : null;
    const vehicleInfoJson = type === 'vehicle' ? readJson(vehicleInfoEntry) : null;

    const baseName = humanizeSlug(path.basename(filePath));
    let name = baseName;
    let author = 'Неизвестно';
    let version = '1.0';

    if (modInfoJson) {
      if (typeof modInfoJson.title === 'string' && modInfoJson.title.trim()) {
        name = modInfoJson.title.trim();
      }
      if (typeof modInfoJson.username === 'string' && modInfoJson.username.trim()) {
        author = modInfoJson.username.trim();
      } else if (typeof modInfoJson.author === 'string' && modInfoJson.author.trim()) {
        author = modInfoJson.author.trim();
      }
      if (
        typeof modInfoJson.resource_version_string === 'string' &&
        modInfoJson.resource_version_string.trim()
      ) {
        version = modInfoJson.resource_version_string.trim();
      } else if (
        typeof modInfoJson.version_string === 'string' &&
        modInfoJson.version_string.trim()
      ) {
        version = modInfoJson.version_string.trim();
      }
    }

    if (type === 'map' && levelInfoJson) {
      if (name === baseName && typeof levelInfoJson.title === 'string') {
        const t = levelInfoJson.title.trim();
        if (t && !t.startsWith('levels.')) {
          name = t;
        }
      }
      if (
        author === 'Неизвестно' &&
        typeof levelInfoJson.authors === 'string' &&
        levelInfoJson.authors.trim()
      ) {
        author = levelInfoJson.authors.trim();
      }
    }

    if (type === 'vehicle' && vehicleInfoJson) {
      const brand =
        typeof vehicleInfoJson.Brand === 'string' ? vehicleInfoJson.Brand.trim() : '';
      const vName =
        typeof vehicleInfoJson.Name === 'string' ? vehicleInfoJson.Name.trim() : '';
      if (name === baseName && (brand || vName)) {
        name = [brand, vName].filter(Boolean).join(' ').trim();
      }
      if (
        author === 'Неизвестно' &&
        typeof vehicleInfoJson.Author === 'string' &&
        vehicleInfoJson.Author.trim()
      ) {
        author = vehicleInfoJson.Author.trim();
      }
    }

    let previewDataUrl: string | undefined;
    if (previewEntry) {
      try {
        previewDataUrl = bufferToDataUrl(
          zip.readEntry(previewEntry, 350 * 1024),
          previewEntry.entryName
        );
      } catch {
        // ignore preview extraction errors
      }
    }

    const result: InspectedArchive = {
      type,
      name,
      version,
      author,
      sizeBytes: stat.size,
      internalKeys,
      mapPath,
      previewDataUrl,
    };

    memoryCache.set(cacheKey, {
      mtimeMs: stat.mtimeMs,
      sizeBytes: stat.size,
      data: result,
    });
    cacheDirty = true;

    return result;
  } finally {
    zip.close();
  }
}

const STANDARD_MAP_TITLES: Record<string, string> = {
  west_coast_usa: 'West Coast USA',
  east_coast_usa: 'East Coast USA',
  italy: 'Italy',
  utah: 'Utah',
  gridmap_v2: 'Gridmap V2',
  smallgrid: 'Grid, Small, Pure',
  hirochi_raceway: 'Hirochi Raceway',
  industrial: 'Industrial Site',
  johnson_valley: 'Johnson Valley',
  jungle_rock_island: 'Jungle Rock Island',
  small_island: 'Small Island, USA',
  automation_test_track: 'Automation Test Track',
  cliff: 'Cliff',
  derby: 'Derby Arenas',
  driver_training: 'ETK Driver Experience Center',
  glow_city: 'Glow City',
  showroom_v2: 'Showroom',
  template: 'Template',
};

// Official vanilla BeamNG.drive vehicle/prop slugs in content/vehicles/
// Any other .zip placed inside content/vehicles/ is a user-installed MOD and must be uploaded to Resources/Client!
const VANILLA_VEHICLE_SLUGS = new Set([
  'autobello', 'atv', 'ball', 'barrels', 'barstow', 'bastion', 'blockwall',
  'bluebuck', 'bolide', 'bollard', 'boxutility', 'boxutility_large', 'burnside',
  'bx', 'cannon', 'caravan', 'cardboard_box', 'cargotrailer', 'chair', 'christmas_tree',
  'citybus', 'common', 'cones', 'containertrailer', 'couch', 'covet', 'crowbar',
  'delineator', 'dolly', 'dryvan', 'dumptruck', 'etk800', 'etkc', 'etki',
  'flail', 'flatbed', 'flipramp', 'frameless_dump', 'fridge', 'fullsize',
  'gate', 'haybale', 'hopper', 'inflated_mat', 'kickplate', 'lansdale',
  'large_angletester', 'large_bridge', 'large_cannon', 'large_crusher',
  'large_hamster_wheel', 'large_roller', 'large_spinner', 'large_tilt',
  'legran', 'log_trailer', 'mattress', 'md_series', 'metal_box', 'metal_ramp',
  'midsize', 'miramar', 'moonhawk', 'nine', 'pessima', 'piano', 'pickup',
  'pigeon', 'racetruck', 'roadsigns', 'roamer', 'rockbouncer', 'rocks',
  'rollover', 'sawhorse', 'sbr', 'scintilla', 'semi', 'shipping_container',
  'sp_dunebuggy', 'sp_rockbouncer', 'spikestrip', 'stambecco', 'steel_coil',
  'streetlight', 'sunburst', 'sunburst2', 'suspensionbridge', 'tanker',
  'testroller', 'tiltdeck', 'tirestacks', 'tirewall', 'trafficbarrel',
  'trampoline', 'tsfb', 'tube', 'tv', 'unicycle', 'us_semi', 'utv', 'van',
  'vivace', 'wall', 'weightpad', 'wendover', 'wigeon', 'woodcrate', 'woodplanks',
]);

export function getBuiltinFallbackMaps(): LibraryItem[] {
  const defaults = [
    'west_coast_usa',
    'italy',
    'utah',
    'gridmap_v2',
    'east_coast_usa',
    'hirochi_raceway',
    'johnson_valley',
    'jungle_rock_island',
  ];
  return defaults.map((slug) => ({
    id: `std-map-${slug}`,
    fileName: `${slug}.zip`,
    filePath: '',
    name: STANDARD_MAP_TITLES[slug] || humanizeSlug(slug),
    type: 'map',
    version: 'Стандартная',
    author: 'BeamNG',
    sizeBytes: 0,
    isStandard: true,
    mapPath: `/levels/${slug}/info.json`,
    internalKeys: [`levels/${slug}`],
    enabledOnServer: false,
    addedAt: 0,
  }));
}

function collectZipFilesRecursive(dir: string, maxDepth = 3, depth = 0): string[] {
  if (depth > maxDepth || !fs.existsSync(dir)) return [];
  const results: string[] = [];
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }

  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      // Skip BeamMP's own multiplayer cache folder so we don't list server downloads as local game mods
      if (entry.name.toLowerCase() === 'multiplayer' || entry.name.toLowerCase() === 'unpacked') {
        continue;
      }
      results.push(...collectZipFilesRecursive(full, maxDepth, depth + 1));
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.zip')) {
      results.push(full);
    }
  }
  return results;
}

function readBeamNGDriveIni(): { installPath?: string; userFolder?: string } {
  const localAppData =
    process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const iniPath = path.join(localAppData, 'BeamNG', 'BeamNG.drive.ini');
  if (!fs.existsSync(iniPath)) return {};
  try {
    const content = fs.readFileSync(iniPath, 'utf-8');
    const installMatch = content.match(/^\s*installPath\s*=\s*(.+)$/im);
    const userMatch = content.match(/^\s*userFolder\s*=\s*(.+)$/im);
    return {
      installPath: installMatch ? installMatch[1].trim().replace(/[\\/]+$/, '') : undefined,
      userFolder: userMatch ? userMatch[1].trim().replace(/[\\/]+$/, '') : undefined,
    };
  } catch {
    return {};
  }
}

function detectBeamNGUserModsDirs(): Array<{ dir: string; label: string }> {
  const found: Array<{ dir: string; label: string }> = [];

  // 1. Official BeamNG.drive.ini userFolder (works for BeamNG 0.35–0.41+ and custom paths)
  const ini = readBeamNGDriveIni();
  if (ini.userFolder) {
    const currentMods = path.join(ini.userFolder, 'current', 'mods');
    if (fs.existsSync(currentMods)) {
      found.push({ dir: currentMods, label: 'BeamNG (current/mods)' });
    }
  }

  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const beamUserRoot = path.join(localAppData, 'BeamNG.drive');

  if (fs.existsSync(beamUserRoot)) {
    try {
      const subdirs = fs
        .readdirSync(beamUserRoot, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => d.name)
        .sort()
        .reverse();

      for (const sub of subdirs) {
        const modsPath = path.join(beamUserRoot, sub, 'mods');
        if (fs.existsSync(modsPath)) {
          found.push({ dir: modsPath, label: `BeamNG (${sub})` });
          break; // Use the latest BeamNG.drive version folder
        }
      }
    } catch {
      // ignore
    }
  }

  // Legacy Documents/BeamNG.drive/mods
  const docsMods = path.join(os.homedir(), 'Documents', 'BeamNG.drive', 'mods');
  if (fs.existsSync(docsMods)) {
    found.push({ dir: docsMods, label: 'Documents/BeamNG' });
  }

  return found;
}

export function scanBeamNGGameRoot(
  gameDir: string,
  customModsDir?: string
): {
  standardMaps: LibraryItem[];
  standardVehicles: LibraryItem[];
  gameMods: LibraryItem[];
  detected: boolean;
} {
  const standardMaps: LibraryItem[] = [];
  const standardVehicles: LibraryItem[] = [];
  const gameMods: LibraryItem[] = [];
  const seenModPaths = new Set<string>();

  // 0. Scan user-specified separate BeamNG mods folder first (if configured)
  if (customModsDir && fs.existsSync(customModsDir)) {
    for (const zipPath of collectZipFilesRecursive(customModsDir)) {
      const lower = zipPath.toLowerCase();
      if (seenModPaths.has(lower)) continue;
      seenModPaths.add(lower);
      try {
        const info = inspectZipArchive(zipPath);
        const fileName = path.basename(zipPath);
        gameMods.push({
          id: `gmod-custom-${fileName.toLowerCase()}`,
          fileName,
          filePath: zipPath,
          name: info.name,
          type: info.type,
          version: info.version,
          author: info.author,
          sizeBytes: info.sizeBytes,
          previewDataUrl: info.previewDataUrl,
          isStandard: false,
          isGameMod: true,
          gameModSource: 'Папка модов',
          mapPath: info.mapPath,
          internalKeys: info.internalKeys,
          enabledOnServer: false,
          addedAt: 0,
        });
      } catch {
        // skip corrupted zip
      }
    }
  }

  if (gameDir && fs.existsSync(gameDir)) {
    const levelsDir = path.join(gameDir, 'content', 'levels');
    const vehiclesDir = path.join(gameDir, 'content', 'vehicles');

    if (fs.existsSync(levelsDir)) {
      const zipFiles = fs
        .readdirSync(levelsDir)
        .filter((f) => f.toLowerCase().endsWith('.zip'));

      for (const fileName of zipFiles) {
        const fullPath = path.join(levelsDir, fileName);
        const slug = path.basename(fileName, '.zip').toLowerCase();
        try {
          const info = inspectZipArchive(fullPath);
          const isVanillaMap = slug in STANDARD_MAP_TITLES;
          if (isVanillaMap) {
            standardMaps.push({
              id: `std-map-${slug}`,
              fileName,
              filePath: fullPath,
              name: STANDARD_MAP_TITLES[slug] || info.name || humanizeSlug(slug),
              type: 'map',
              version: 'Стандартная',
              author: 'BeamNG',
              sizeBytes: info.sizeBytes,
              previewDataUrl: info.previewDataUrl,
              isStandard: true,
              mapPath: info.mapPath || `/levels/${slug}/info.json`,
              internalKeys: [`levels/${slug}`],
              enabledOnServer: false,
              addedAt: 0,
            });
          } else {
            // Non-vanilla map placed in content/levels/ is a MOD map that must be copied to Resources/Client!
            seenModPaths.add(fullPath.toLowerCase());
            gameMods.push({
              id: `gmod-levels-${fileName.toLowerCase()}`,
              fileName,
              filePath: fullPath,
              name: info.name || humanizeSlug(slug),
              type: 'map',
              version: info.version,
              author: info.author,
              sizeBytes: info.sizeBytes,
              previewDataUrl: info.previewDataUrl,
              isStandard: false,
              isGameMod: true,
              gameModSource: 'Корень игры (content/levels)',
              mapPath: info.mapPath || `/levels/${slug}/info.json`,
              internalKeys: info.internalKeys,
              enabledOnServer: false,
              addedAt: 0,
            });
          }
        } catch {
          // skip unreadable
        }
      }
    }

    if (fs.existsSync(vehiclesDir)) {
      const zipFiles = fs
        .readdirSync(vehiclesDir)
        .filter(
          (f) => f.toLowerCase().endsWith('.zip') && f.toLowerCase() !== 'common.zip'
        );

      for (const fileName of zipFiles) {
        const fullPath = path.join(vehiclesDir, fileName);
        const slug = path.basename(fileName, '.zip').toLowerCase();
        try {
          const info = inspectZipArchive(fullPath);
          const isVanillaCar = VANILLA_VEHICLE_SLUGS.has(slug);
          if (isVanillaCar) {
            standardVehicles.push({
              id: `std-veh-${slug}`,
              fileName,
              filePath: fullPath,
              name: info.name || humanizeSlug(slug),
              type: 'vehicle',
              version: 'Стандартная',
              author: 'BeamNG',
              sizeBytes: info.sizeBytes,
              previewDataUrl: info.previewDataUrl,
              isStandard: true,
              internalKeys: [`vehicles/${slug}`],
              enabledOnServer: false,
              addedAt: 0,
            });
          } else {
            // Non-vanilla car placed in content/vehicles/ is a MOD vehicle that must be copied to Resources/Client!
            seenModPaths.add(fullPath.toLowerCase());
            gameMods.push({
              id: `gmod-vehicles-${fileName.toLowerCase()}`,
              fileName,
              filePath: fullPath,
              name: info.name || humanizeSlug(slug),
              type: 'vehicle',
              version: info.version,
              author: info.author,
              sizeBytes: info.sizeBytes,
              previewDataUrl: info.previewDataUrl,
              isStandard: false,
              isGameMod: true,
              gameModSource: 'Корень игры (content/vehicles)',
              internalKeys: info.internalKeys,
              enabledOnServer: false,
              addedAt: 0,
            });
          }
        } catch {
          // skip unreadable
        }
      }
    }

    // Scan mods inside game root (<gameDir>/mods/**/*.zip)
    const rootModsDir = path.join(gameDir, 'mods');
    if (fs.existsSync(rootModsDir)) {
      for (const zipPath of collectZipFilesRecursive(rootModsDir)) {
        const lower = zipPath.toLowerCase();
        if (seenModPaths.has(lower)) continue;
        seenModPaths.add(lower);
        try {
          const info = inspectZipArchive(zipPath);
          const fileName = path.basename(zipPath);
          gameMods.push({
            id: `gmod-root-${fileName.toLowerCase()}`,
            fileName,
            filePath: zipPath,
            name: info.name,
            type: info.type,
            version: info.version,
            author: info.author,
            sizeBytes: info.sizeBytes,
            previewDataUrl: info.previewDataUrl,
            isStandard: false,
            isGameMod: true,
            gameModSource: 'Корень игры (mods)',
            mapPath: info.mapPath,
            internalKeys: info.internalKeys,
            enabledOnServer: false,
            addedAt: 0,
          });
        } catch {
          // skip corrupted mod zip
        }
      }
    }
  }

  // Also scan BeamNG.drive User Folder mods (%LOCALAPPDATA%\BeamNG.drive\<ver>\mods)
  for (const { dir, label } of detectBeamNGUserModsDirs()) {
    for (const zipPath of collectZipFilesRecursive(dir)) {
      const lower = zipPath.toLowerCase();
      if (seenModPaths.has(lower)) continue;
      seenModPaths.add(lower);
      try {
        const info = inspectZipArchive(zipPath);
        const fileName = path.basename(zipPath);
        gameMods.push({
          id: `gmod-user-${fileName.toLowerCase()}`,
          fileName,
          filePath: zipPath,
          name: info.name,
          type: info.type,
          version: info.version,
          author: info.author,
          sizeBytes: info.sizeBytes,
          previewDataUrl: info.previewDataUrl,
          isStandard: false,
          isGameMod: true,
          gameModSource: label,
          mapPath: info.mapPath,
          internalKeys: info.internalKeys,
          enabledOnServer: false,
          addedAt: 0,
        });
      } catch {
        // skip
      }
    }
  }

  flushInspectorCache();

  return {
    standardMaps: standardMaps.length > 0 ? standardMaps : getBuiltinFallbackMaps(),
    standardVehicles,
    gameMods,
    detected: standardMaps.length > 0 || standardVehicles.length > 0,
  };
}

export function detectDefaultGameDir(): string {
  const ini = readBeamNGDriveIni();
  if (ini.installPath && fs.existsSync(path.join(ini.installPath, 'content', 'levels'))) {
    return ini.installPath;
  }
  const candidates = [
    'C:\\Program Files (x86)\\Steam\\steamapps\\common\\BeamNG.drive',
    'C:\\Program Files\\Steam\\steamapps\\common\\BeamNG.drive',
    'D:\\SteamLibrary\\steamapps\\common\\BeamNG.drive',
    'E:\\SteamLibrary\\steamapps\\common\\BeamNG.drive',
    'D:\\Games\\BeamNG.drive',
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'content', 'levels'))) {
      return dir;
    }
  }
  return '';
}
