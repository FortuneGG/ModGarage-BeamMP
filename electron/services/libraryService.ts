import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { LibraryItem, ServerConfig } from '../../shared/types';
import { inspectZipArchive, scanBeamNGGameRoot } from './zipInspector';
import { writeServerConfig } from './tomlService';

interface LibraryManifest {
  items: LibraryItem[];
  addedGameIds?: string[];
}

function getModGarageDir(serverDir: string): string {
  return path.join(serverDir, '.modgarage');
}

function getLibraryDir(serverDir: string): string {
  return path.join(getModGarageDir(serverDir), 'library');
}

function getManifestPath(serverDir: string): string {
  return path.join(getModGarageDir(serverDir), 'library.json');
}

export function getClientResourcesDir(serverDir: string, resourceFolder = 'Resources'): string {
  return path.join(serverDir, resourceFolder || 'Resources', 'Client');
}

function ensureDirs(serverDir: string, resourceFolder = 'Resources'): void {
  fs.mkdirSync(getLibraryDir(serverDir), { recursive: true });
  fs.mkdirSync(getClientResourcesDir(serverDir, resourceFolder), { recursive: true });
}

function readManifest(serverDir: string): LibraryManifest {
  const manifestPath = getManifestPath(serverDir);
  if (!fs.existsSync(manifestPath)) {
    return { items: [], addedGameIds: [] };
  }
  try {
    const raw = fs.readFileSync(manifestPath, 'utf-8');
    const parsed = JSON.parse(raw) as LibraryManifest;
    return {
      items: Array.isArray(parsed.items) ? parsed.items : [],
      addedGameIds: Array.isArray(parsed.addedGameIds) ? parsed.addedGameIds : [],
    };
  } catch {
    return { items: [], addedGameIds: [] };
  }
}

function saveManifest(
  serverDir: string,
  items: LibraryItem[],
  addedGameIds?: string[]
): void {
  fs.mkdirSync(getModGarageDir(serverDir), { recursive: true });
  const existing = readManifest(serverDir);
  const customOnly = items.filter((i) => !i.isStandard);
  fs.writeFileSync(
    getManifestPath(serverDir),
    JSON.stringify(
      {
        items: customOnly,
        addedGameIds: addedGameIds ?? existing.addedGameIds ?? [],
      },
      null,
      2
    ),
    'utf-8'
  );
}

function annotateConflicts(items: LibraryItem[]): LibraryItem[] {
  const keyToItems = new Map<string, LibraryItem[]>();
  for (const item of items) {
    if (item.isStandard) continue;
    for (const key of item.internalKeys) {
      const arr = keyToItems.get(key) || [];
      arr.push(item);
      keyToItems.set(key, arr);
    }
  }

  return items.map((item) => {
    if (item.isStandard) return item;
    const conflicts = new Set<string>();
    for (const key of item.internalKeys) {
      const group = keyToItems.get(key) || [];
      for (const other of group) {
        if (other.id !== item.id) {
          conflicts.add(other.name);
        }
      }
    }
    return {
      ...item,
      conflictWith: conflicts.size > 0 ? Array.from(conflicts) : undefined,
    };
  });
}

export function loadLibrary(
  serverDir: string,
  gameDir: string,
  resourceFolder = 'Resources',
  gameModsDir?: string
): {
  items: LibraryItem[];
  gameDetected: boolean;
} {
  ensureDirs(serverDir, resourceFolder);
  const libDir = getLibraryDir(serverDir);
  const clientDir = getClientResourcesDir(serverDir, resourceFolder);

  const manifest = readManifest(serverDir);
  const byFileName = new Map<string, LibraryItem>();

  // Keep only manifest entries whose zip still exists in library
  for (const item of manifest.items) {
    if (item.filePath && fs.existsSync(item.filePath)) {
      byFileName.set(item.fileName.toLowerCase(), item);
    }
  }

  // Import any zips sitting in Resources/Client that aren't in the library yet
  const clientFiles = new Set<string>();
  if (fs.existsSync(clientDir)) {
    for (const f of fs.readdirSync(clientDir)) {
      if (!f.toLowerCase().endsWith('.zip')) continue;
      clientFiles.add(f.toLowerCase());
      const libTarget = path.join(libDir, f);
      if (!fs.existsSync(libTarget)) {
        try {
          fs.copyFileSync(path.join(clientDir, f), libTarget);
        } catch {
          // ignore copy failure
        }
      }
    }
  }

  // Scan library directory for any zip not yet indexed in manifest
  if (fs.existsSync(libDir)) {
    for (const f of fs.readdirSync(libDir)) {
      if (!f.toLowerCase().endsWith('.zip')) continue;
      const lower = f.toLowerCase();
      const fullPath = path.join(libDir, f);
      const existing = byFileName.get(lower);

      if (existing) {
        existing.enabledOnServer = clientFiles.has(lower);
        continue;
      }

      try {
        const info = inspectZipArchive(fullPath);
        const newItem: LibraryItem = {
          id: crypto.randomUUID(),
          fileName: f,
          filePath: fullPath,
          name: info.name,
          type: info.type,
          version: info.version,
          author: info.author,
          sizeBytes: info.sizeBytes,
          previewDataUrl: info.previewDataUrl,
          isStandard: false,
          mapPath: info.mapPath,
          internalKeys: info.internalKeys,
          enabledOnServer: clientFiles.has(lower),
          addedAt: Date.now(),
        };
        byFileName.set(lower, newItem);
      } catch {
        // skip corrupted archive during background scan
      }
    }
  }

  const customItems = annotateConflicts(Array.from(byFileName.values()));
  const addedGameIds = new Set(manifest.addedGameIds || []);
  saveManifest(serverDir, customItems, Array.from(addedGameIds));

  // Scan BeamNG.drive game root for standard maps, standard vehicles, and game mods
  const { standardMaps, standardVehicles, gameMods, detected } =
    scanBeamNGGameRoot(gameDir, gameModsDir);

  const serverFileNames = new Set(
    customItems.map((c) => c.fileName.toLowerCase())
  );

  const markedStandardMaps = standardMaps.map((m) => ({
    ...m,
    addedToServer: addedGameIds.has(m.id),
  }));
  const markedStandardVehicles = standardVehicles.map((v) => ({
    ...v,
    addedToServer: addedGameIds.has(v.id),
    enabledOnServer: addedGameIds.has(v.id),
  }));
  const markedGameMods = gameMods.map((gm) => ({
    ...gm,
    addedToServer: serverFileNames.has(gm.fileName.toLowerCase()),
  }));

  return {
    items: [
      ...markedStandardMaps,
      ...markedStandardVehicles,
      ...markedGameMods,
      ...customItems,
    ],
    gameDetected: detected,
  };
}

export function setGameItemsAdded(
  serverDir: string,
  itemIds: string[],
  added: boolean
): string[] {
  const manifest = readManifest(serverDir);
  const set = new Set(manifest.addedGameIds || []);
  for (const id of itemIds) {
    if (added) set.add(id);
    else set.delete(id);
  }
  const next = Array.from(set);
  saveManifest(serverDir, manifest.items, next);
  return next;
}

export function findDuplicateInLibrary(
  serverDir: string,
  fileName: string,
  internalKeys: string[]
): LibraryItem | undefined {
  const manifest = readManifest(serverDir);
  const lowerName = fileName.toLowerCase();

  const byName = manifest.items.find(
    (item) => item.fileName.toLowerCase() === lowerName
  );
  if (byName) return byName;

  for (const item of manifest.items) {
    const overlap = item.internalKeys.some((k) => internalKeys.includes(k));
    if (overlap) return item;
  }

  return undefined;
}

export function importZipToLibrary(
  serverDir: string,
  sourcePath: string,
  replaceExistingId?: string,
  resourceFolder = 'Resources'
): LibraryItem {
  ensureDirs(serverDir, resourceFolder);
  const info = inspectZipArchive(sourcePath);
  const fileName = path.basename(sourcePath);
  const libDir = getLibraryDir(serverDir);
  const destPath = path.join(libDir, fileName);

  const manifest = readManifest(serverDir);
  let wasEnabled = false;

  if (replaceExistingId) {
    const idx = manifest.items.findIndex((i) => i.id === replaceExistingId);
    if (idx !== -1) {
      const old = manifest.items[idx];
      wasEnabled = old.enabledOnServer;
      if (old.filePath !== destPath && fs.existsSync(old.filePath)) {
        try {
          fs.unlinkSync(old.filePath);
        } catch {
          // ignore
        }
      }
      manifest.items.splice(idx, 1);
    }
  }

  fs.copyFileSync(sourcePath, destPath);

  const item: LibraryItem = {
    id: replaceExistingId || crypto.randomUUID(),
    fileName,
    filePath: destPath,
    name: info.name,
    type: info.type,
    version: info.version,
    author: info.author,
    sizeBytes: info.sizeBytes,
    previewDataUrl: info.previewDataUrl,
    isStandard: false,
    mapPath: info.mapPath,
    internalKeys: info.internalKeys,
    enabledOnServer: wasEnabled,
    addedAt: Date.now(),
  };

  manifest.items.push(item);
  saveManifest(serverDir, annotateConflicts(manifest.items));
  return item;
}

export function deleteLibraryItem(
  serverDir: string,
  itemId: string,
  resourceFolder = 'Resources'
): void {
  const manifest = readManifest(serverDir);
  const idx = manifest.items.findIndex((i) => i.id === itemId);
  if (idx === -1) return;

  const item = manifest.items[idx];
  if (item.filePath && fs.existsSync(item.filePath)) {
    fs.unlinkSync(item.filePath);
  }

  // Also remove from Resources/Client if deployed
  const clientPath = path.join(
    getClientResourcesDir(serverDir, resourceFolder),
    item.fileName
  );
  if (fs.existsSync(clientPath)) {
    fs.unlinkSync(clientPath);
  }

  manifest.items.splice(idx, 1);
  saveManifest(serverDir, annotateConflicts(manifest.items));
}

export function applyServerChanges(
  serverDir: string,
  enabledIds: string[],
  config: ServerConfig
): { backupPath?: string } {
  const resourceFolder = config.ResourceFolder || 'Resources';
  ensureDirs(serverDir, resourceFolder);

  // 1. Backup & write ServerConfig.toml
  const { backupPath } = writeServerConfig(serverDir, config, true);

  // 2. Sync Resources/Client/*.zip with enabledIds
  const clientDir = getClientResourcesDir(serverDir, resourceFolder);
  const manifest = readManifest(serverDir);
  const enabledSet = new Set(enabledIds);

  const desiredFileNames = new Set<string>();

  for (const item of manifest.items) {
    const shouldBeEnabled = enabledSet.has(item.id);
    item.enabledOnServer = shouldBeEnabled;

    const targetPath = path.join(clientDir, item.fileName);
    if (shouldBeEnabled) {
      desiredFileNames.add(item.fileName.toLowerCase());
      if (fs.existsSync(item.filePath)) {
        let needsCopy = true;
        if (fs.existsSync(targetPath)) {
          const srcStat = fs.statSync(item.filePath);
          const dstStat = fs.statSync(targetPath);
          if (srcStat.size === dstStat.size && Math.abs(srcStat.mtimeMs - dstStat.mtimeMs) < 2000) {
            needsCopy = false;
          }
        }
        if (needsCopy) {
          fs.copyFileSync(item.filePath, targetPath);
        }
      }
    } else if (fs.existsSync(targetPath)) {
      fs.unlinkSync(targetPath);
    }
  }

  // Remove any stale zips in Resources/Client not in desiredFileNames
  if (fs.existsSync(clientDir)) {
    for (const f of fs.readdirSync(clientDir)) {
      if (f.toLowerCase().endsWith('.zip') && !desiredFileNames.has(f.toLowerCase())) {
        try {
          fs.unlinkSync(path.join(clientDir, f));
        } catch {
          // ignore
        }
      }
    }
  }

  saveManifest(serverDir, manifest.items);
  return { backupPath };
}
