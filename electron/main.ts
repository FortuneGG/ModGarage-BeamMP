import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  AppSettings,
  ApplyChangesPayload,
  ApplyChangesResult,
  ModCatalogSite,
  ModPackOptions,
  RemoteDownloadProgress,
  ServerConfig,
  SyncDownloadProgress,
  SyncManifestFile,
} from '../shared/types';
import {
  DEFAULT_MOD_SITES,
  fetchCatalogPage,
  fetchRemoteModDetails,
} from './services/webCatalogService';
import {
  cancelClientSync,
  checkRemoteSync,
  detectBeamMPMultiplayerModsDir,
  downloadMissingMods,
  ModSyncHostServer,
} from './services/modSyncService';
import {
  detectDefaultGameDir,
  initInspectorCache,
  inspectZipArchive,
} from './services/zipInspector';
import {
  applyServerChanges,
  deleteLibraryItem,
  findDuplicateInLibrary,
  importZipToLibrary,
  loadLibrary,
  setGameItemsAdded,
} from './services/libraryService';
import {
  DEFAULT_SERVER_CONFIG,
  listConfigBackups,
  readServerConfig,
  restoreConfigBackup,
  writeServerConfig,
} from './services/tomlService';
import { BeamMPServerManager } from './services/serverManager';
import { buildModPack } from './services/modPackService';

let mainWindow: BrowserWindow | null = null;
const serverManager = new BeamMPServerManager();
const modSyncHost = new ModSyncHostServer();
let cachedLibraryItems: import('../shared/types').LibraryItem[] | null = null;
let cachedGameDetected = false;

function getSettingsPath(): string {
  return path.join(app.getPath('userData'), 'modgarage-settings.json');
}

function detectBeamMPLauncher(): string {
  const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  const localAppData =
    process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const candidates = [
    path.join(appData, 'BeamMP-Launcher', 'BeamMP-Launcher.exe'),
    path.join(localAppData, 'BeamMP-Launcher', 'BeamMP-Launcher.exe'),
    path.join(localAppData, 'Programs', 'BeamMP-Launcher', 'BeamMP-Launcher.exe'),
    'C:\\Program Files\\BeamMP-Launcher\\BeamMP-Launcher.exe',
    'C:\\Program Files (x86)\\BeamMP-Launcher\\BeamMP-Launcher.exe',
    path.join(os.homedir(), 'Desktop', 'BeamMP-Launcher.exe'),
    path.join(os.homedir(), 'Downloads', 'BeamMP-Launcher.exe'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return '';
}

function readAppSettings(): AppSettings {
  const filePath = getSettingsPath();
  if (fs.existsSync(filePath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as Partial<AppSettings>;
      return {
        serverDir: parsed.serverDir || '',
        gameDir: parsed.gameDir ?? detectDefaultGameDir(),
        gameModsDir: parsed.gameModsDir || '',
        beammpLauncherPath: parsed.beammpLauncherPath || detectBeamMPLauncher(),
        setupCompleted: Boolean(parsed.setupCompleted && parsed.serverDir),
        lastPublicIp: parsed.lastPublicIp,
        modSites:
          Array.isArray(parsed.modSites) && parsed.modSites.length > 0
            ? parsed.modSites
            : DEFAULT_MOD_SITES,
      };
    } catch {
      // fall through
    }
  }
  return {
    serverDir: '',
    gameDir: detectDefaultGameDir(),
    gameModsDir: '',
    beammpLauncherPath: detectBeamMPLauncher(),
    setupCompleted: false,
    modSites: DEFAULT_MOD_SITES,
  };
}

function saveAppSettings(settings: AppSettings): AppSettings {
  fs.mkdirSync(path.dirname(getSettingsPath()), { recursive: true });
  fs.writeFileSync(getSettingsPath(), JSON.stringify(settings, null, 2), 'utf-8');
  return settings;
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: '#1a212a',
    title: 'ModGarage для BeamMP',
    icon: path.join(__dirname, '../../build/icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const isDev = !app.isPackaged && process.env.NODE_ENV !== 'production';
  const devUrl = 'http://localhost:5173';

  if (isDev) {
    mainWindow.loadURL(devUrl).catch(() => {
      mainWindow?.loadFile(path.join(__dirname, '../../dist/index.html'));
    });
  } else {
    mainWindow.loadFile(path.join(__dirname, '../../dist/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

serverManager.onStateChange((state) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('server:state', state);
  }
});

app.whenReady().then(() => {
  initInspectorCache(path.join(app.getPath('userData'), 'cache'));
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', async () => {
  cancelClientSync();
  await modSyncHost.stop();
  await serverManager.stop();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// ==================== IPC HANDLERS ====================

ipcMain.handle('app:getSettings', () => readAppSettings());

ipcMain.handle('app:saveSettings', (_event, settings: AppSettings) => {
  return saveAppSettings(settings);
});

ipcMain.handle('app:completeSetup', (_event, payload: {
  serverDir: string;
  gameDir: string;
  authKey: string;
  port: number;
}) => {
  const settings = saveAppSettings({
    serverDir: payload.serverDir,
    gameDir: payload.gameDir,
    setupCompleted: true,
  });

  const existing = readServerConfig(payload.serverDir);
  const merged: ServerConfig = {
    ...DEFAULT_SERVER_CONFIG,
    ...existing,
    AuthKey: payload.authKey !== undefined ? payload.authKey : existing.AuthKey,
    Port: payload.port || existing.Port || 30814,
  };

  writeServerConfig(payload.serverDir, merged, true);
  return { settings, config: merged };
});

ipcMain.handle('dialog:pickFolder', async (_event, title?: string) => {
  if (!mainWindow) return null;
  const res = await dialog.showOpenDialog(mainWindow, {
    title: title || 'Выберите папку',
    properties: ['openDirectory'],
  });
  return res.canceled ? null : res.filePaths[0] || null;
});

ipcMain.handle('dialog:pickZipFiles', async () => {
  if (!mainWindow) return [];
  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'Выберите .zip архивы модов',
    filters: [{ name: 'ZIP архивы', extensions: ['zip'] }],
    properties: ['openFile', 'multiSelections'],
  });
  return res.canceled ? [] : res.filePaths;
});

ipcMain.handle('dialog:pickExeFile', async (_event, title?: string) => {
  if (!mainWindow) return null;
  const res = await dialog.showOpenDialog(mainWindow, {
    title: title || 'Выберите BeamMP-Launcher.exe',
    filters: [{ name: 'Исполняемые файлы (.exe)', extensions: ['exe'] }],
    properties: ['openFile'],
  });
  return res.canceled ? null : res.filePaths[0] || null;
});

ipcMain.handle('beammp:launchClient', async () => {
  const settings = readAppSettings();
  let exePath = settings.beammpLauncherPath || detectBeamMPLauncher();

  if (!exePath || !fs.existsSync(exePath)) {
    if (!mainWindow) {
      return { ok: false, error: 'Не найден BeamMP-Launcher.exe' };
    }
    const picked = await dialog.showOpenDialog(mainWindow, {
      title: 'Укажите BeamMP-Launcher.exe для запуска BeamMP',
      filters: [{ name: 'BeamMP Launcher (.exe)', extensions: ['exe'] }],
      properties: ['openFile'],
    });
    if (picked.canceled || !picked.filePaths[0]) {
      return { ok: false, canceled: true };
    }
    exePath = picked.filePaths[0];
    saveAppSettings({ ...settings, beammpLauncherPath: exePath });
  } else if (settings.beammpLauncherPath !== exePath) {
    saveAppSettings({ ...settings, beammpLauncherPath: exePath });
  }

  try {
    const child = spawn(exePath, [], {
      cwd: path.dirname(exePath),
      detached: true,
      stdio: 'ignore',
    });
    child.unref();
    return { ok: true, exePath };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? `Не удалось запустить BeamMP: ${err.message}`
          : 'Не удалось запустить BeamMP-Launcher.exe',
    };
  }
});

ipcMain.handle('shell:openExternal', (_event, url: string) => {
  if (url.startsWith('https://') || url.startsWith('http://')) {
    return shell.openExternal(url);
  }
  return Promise.resolve();
});

ipcMain.handle('shell:showItemInFolder', (_event, filePath: string) => {
  if (filePath && fs.existsSync(filePath)) {
    shell.showItemInFolder(filePath);
  }
});

// Library & Game parsing
ipcMain.handle('library:load', () => {
  const settings = readAppSettings();
  if (!settings.serverDir) {
    cachedLibraryItems = [];
    return { items: [], config: { ...DEFAULT_SERVER_CONFIG }, gameDetected: false, backups: [] };
  }
  const config = readServerConfig(settings.serverDir);
  const { items, gameDetected } = loadLibrary(
    settings.serverDir,
    settings.gameDir,
    config.ResourceFolder,
    settings.gameModsDir
  );
  cachedLibraryItems = items;
  cachedGameDetected = gameDetected;
  const backups = listConfigBackups(settings.serverDir);
  return { items, config, gameDetected, backups };
});

ipcMain.handle('library:inspectZip', (_event, sourcePath: string) => {
  const settings = readAppSettings();
  try {
    const info = inspectZipArchive(sourcePath);
    const fileName = path.basename(sourcePath);
    const duplicate = settings.serverDir
      ? findDuplicateInLibrary(settings.serverDir, fileName, info.internalKeys)
      : undefined;

    return {
      ok: true,
      info,
      fileName,
      duplicate: duplicate
        ? { id: duplicate.id, name: duplicate.name, version: duplicate.version }
        : null,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Не удалось прочитать архив',
    };
  }
});

ipcMain.handle(
  'library:importZip',
  (_event, sourcePath: string, replaceExistingId?: string) => {
    const settings = readAppSettings();
    if (!settings.serverDir) {
      throw new Error('Сначала укажите папку сервера BeamMP');
    }
    const config = readServerConfig(settings.serverDir);
    const item = importZipToLibrary(
      settings.serverDir,
      sourcePath,
      replaceExistingId,
      config.ResourceFolder
    );
    return item;
  }
);

ipcMain.handle('library:deleteItem', (_event, itemId: string) => {
  const settings = readAppSettings();
  if (!settings.serverDir) return;
  const config = readServerConfig(settings.serverDir);
  deleteLibraryItem(settings.serverDir, itemId, config.ResourceFolder);
});

ipcMain.handle(
  'library:setGameItemsAdded',
  (_event, itemIds: string[], added: boolean) => {
    const settings = readAppSettings();
    if (!settings.serverDir) return [];
    return setGameItemsAdded(settings.serverDir, itemIds, added);
  }
);

ipcMain.handle(
  'server:applyChanges',
  async (_event, payload: ApplyChangesPayload): Promise<ApplyChangesResult> => {
    const settings = readAppSettings();
    if (!settings.serverDir) {
      return { success: false, error: 'Папка сервера не настроена' };
    }

    try {
      const wasRunning = serverManager.getState(settings.serverDir).status === 'running';
      if (wasRunning && payload.restartIfRunning) {
        await serverManager.stop();
      }

      const { backupPath } = applyServerChanges(
        settings.serverDir,
        payload.enabledIds,
        payload.config
      );

      let restarted = false;
      if (wasRunning && payload.restartIfRunning) {
        const res = await serverManager.start(settings.serverDir);
        restarted = res.ok;
        if (!res.ok) {
          return {
            success: false,
            backupPath,
            error: res.error || 'Изменения сохранены, но сервер не удалось перезапустить',
          };
        }
      }

      return { success: true, backupPath, restarted };
    } catch (err) {
      return {
        success: false,
        error: err instanceof Error ? err.message : 'Ошибка применения изменений',
      };
    }
  }
);

ipcMain.handle('config:restoreBackup', (_event, backupPath: string) => {
  const settings = readAppSettings();
  if (!settings.serverDir) throw new Error('Папка сервера не настроена');
  return restoreConfigBackup(settings.serverDir, backupPath);
});

// Server runtime & console
ipcMain.handle('server:getState', () => {
  const settings = readAppSettings();
  return serverManager.getState(settings.serverDir);
});

ipcMain.handle('server:start', async () => {
  const settings = readAppSettings();
  return serverManager.start(settings.serverDir);
});

ipcMain.handle('server:stop', async () => {
  await serverManager.stop();
  return { ok: true };
});

ipcMain.handle('server:restart', async () => {
  const settings = readAppSettings();
  return serverManager.restart(settings.serverDir);
});

ipcMain.handle('server:sendCommand', (_event, cmd: string) => {
  return serverManager.sendCommand(cmd);
});

ipcMain.handle('server:kickPlayer', (_event, playerName: string) => {
  return serverManager.kickPlayer(playerName);
});

ipcMain.handle('server:preLaunchCheck', () => {
  const settings = readAppSettings();
  if (!settings.serverDir) {
    return serverManager.buildPreLaunchCheck('', DEFAULT_SERVER_CONFIG, []);
  }
  const config = readServerConfig(settings.serverDir);
  const items =
    cachedLibraryItems ??
    loadLibrary(
      settings.serverDir,
      settings.gameDir,
      config.ResourceFolder,
      settings.gameModsDir
    ).items;
  cachedLibraryItems = items;
  return serverManager.buildPreLaunchCheck(settings.serverDir, config, items);
});

ipcMain.handle('server:checkPort', (_event, port: number) => {
  return serverManager.checkPort(port);
});

ipcMain.handle('server:getAddress', async (_event, port: number) => {
  const ip = await serverManager.getPublicIp();
  if (ip) {
    const settings = readAppSettings();
    saveAppSettings({ ...settings, lastPublicIp: ip });
    return `${ip}:${port}`;
  }
  return `127.0.0.1:${port}`;
});

// Mod-pack builder
ipcMain.handle('modpack:build', async (_event, options: ModPackOptions) => {
  if (!mainWindow) return { ok: false, error: 'Окно приложения недоступно' };
  const settings = readAppSettings();
  if (!settings.serverDir) {
    return { ok: false, error: 'Папка сервера не настроена' };
  }

  const safeName = options.archiveName.trim().endsWith('.zip')
    ? options.archiveName.trim()
    : `${options.archiveName.trim() || 'beammp-modpack'}.zip`;

  const saveDialog = await dialog.showSaveDialog(mainWindow, {
    title: 'Сохранить мод-пак (.zip)',
    defaultPath: path.join(app.getPath('desktop'), safeName),
    filters: [{ name: 'ZIP архив', extensions: ['zip'] }],
  });

  if (saveDialog.canceled || !saveDialog.filePath) {
    return { ok: false, canceled: true };
  }

  const config = readServerConfig(settings.serverDir);
  const { items } = loadLibrary(settings.serverDir, settings.gameDir, config.ResourceFolder);

  try {
    const res = await buildModPack({
      outputPath: saveDialog.filePath,
      items,
      config,
      options,
      onProgress: (percent) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('modpack:progress', {
            percent,
            status: percent >= 100 ? 'done' : 'building',
          });
        }
      },
    });
    return { ok: true, outputPath: res.outputPath, totalBytes: res.totalBytes };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Ошибка сборки мод-пака';
    return { ok: false, error: msg };
  }
});

// ==================== WEB MOD CATALOG ====================

function sendDownloadProgress(progress: RemoteDownloadProgress): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('catalog:downloadProgress', progress);
  }
}

ipcMain.handle('catalog:getSites', () => {
  const settings = readAppSettings();
  return settings.modSites && settings.modSites.length > 0
    ? settings.modSites
    : DEFAULT_MOD_SITES;
});

ipcMain.handle(
  'catalog:addSite',
  (_event, site: Omit<ModCatalogSite, 'id'>) => {
    const settings = readAppSettings();
    const list =
      settings.modSites && settings.modSites.length > 0
        ? [...settings.modSites]
        : [...DEFAULT_MOD_SITES];

    let normalizedBase = site.baseUrl.trim();
    if (!/^https?:\/\//i.test(normalizedBase)) {
      normalizedBase = `https://${normalizedBase}`;
    }

    const newSite: ModCatalogSite = {
      id: `site-${Date.now()}`,
      name: site.name.trim() || new URL(normalizedBase).hostname,
      baseUrl: normalizedBase,
      carsUrl: site.carsUrl?.trim() || undefined,
      mapsUrl: site.mapsUrl?.trim() || undefined,
      isDefault: false,
    };

    list.push(newSite);
    saveAppSettings({ ...settings, modSites: list });
    return list;
  }
);

ipcMain.handle('catalog:removeSite', (_event, siteId: string) => {
  const settings = readAppSettings();
  const list = (settings.modSites || DEFAULT_MOD_SITES).filter(
    (s) => s.id !== siteId || s.isDefault
  );
  saveAppSettings({ ...settings, modSites: list });
  return list;
});

ipcMain.handle(
  'catalog:fetchPage',
  async (
    _event,
    params: {
      siteId: string;
      category: 'all' | 'vehicle' | 'map';
      page: number;
      search?: string;
    }
  ) => {
    const settings = readAppSettings();
    const sites = settings.modSites || DEFAULT_MOD_SITES;
    const site = sites.find((s) => s.id === params.siteId) || sites[0];
    try {
      const data = await fetchCatalogPage({
        site,
        category: params.category,
        page: params.page,
        search: params.search,
      });
      return { ok: true, ...data };
    } catch (err) {
      return {
        ok: false,
        items: [],
        hasNextPage: false,
        error: err instanceof Error ? err.message : 'Ошибка парсинга сайта',
      };
    }
  }
);

ipcMain.handle('catalog:getDetails', async (_event, modUrl: string) => {
  try {
    const details = await fetchRemoteModDetails(modUrl);
    return { ok: true, details };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'Не удалось загрузить страницу мода',
    };
  }
});

ipcMain.handle(
  'catalog:downloadLink',
  async (_event, url: string, isDirectZip: boolean) => {
    const settings = readAppSettings();
    if (!settings.serverDir) {
      return { ok: false, error: 'Сначала настройте папку сервера BeamMP' };
    }

    const downloadsDir = path.join(settings.serverDir, '.modgarage', 'downloads');
    fs.mkdirSync(downloadsDir, { recursive: true });
    const config = readServerConfig(settings.serverDir);

    // Case 1: Direct .zip download via streaming fetch
    if (isDirectZip) {
      const rawName = decodeURIComponent(
        path.basename(new URL(url).pathname) || `mod_${Date.now()}.zip`
      );
      const fileName = rawName.toLowerCase().endsWith('.zip')
        ? rawName
        : `${rawName}.zip`;
      const destPath = path.join(downloadsDir, fileName);

      try {
        sendDownloadProgress({ fileName, percent: 5, status: 'downloading' });
        const res = await fetch(url);
        if (!res.ok || !res.body) {
          throw new Error(`Ошибка загрузки HTTP ${res.status}`);
        }
        const total = Number(res.headers.get('content-length') || 0);
        const writer = fs.createWriteStream(destPath);
        const reader = res.body.getReader();
        let received = 0;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            writer.write(Buffer.from(value));
            received += value.length;
            if (total > 0) {
              sendDownloadProgress({
                fileName,
                percent: Math.min(95, Math.round((received / total) * 100)),
                status: 'downloading',
              });
            }
          }
        }
        await new Promise<void>((resolve, reject) => {
          writer.on('finish', () => resolve());
          writer.on('error', reject);
          writer.end();
        });

        sendDownloadProgress({ fileName, percent: 98, status: 'importing' });
        const imported = importZipToLibrary(
          settings.serverDir,
          destPath,
          undefined,
          config.ResourceFolder
        );
        sendDownloadProgress({
          fileName,
          percent: 100,
          status: 'done',
          importedName: imported.name,
        });
        return { ok: true, imported };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Ошибка скачивания';
        sendDownloadProgress({ fileName, percent: 0, status: 'error', error: msg });
        return { ok: false, error: msg };
      }
    }

    // Case 2: External file hoster (e.g. modsfire) — open built-in download window and auto-capture .zip
    const dlWin = new BrowserWindow({
      width: 960,
      height: 700,
      title: 'Скачивание мода — ModGarage (архив .zip добавится автоматически)',
      backgroundColor: '#1a212a',
      icon: path.join(__dirname, '../../build/icon.png'),
      autoHideMenuBar: true,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
      },
    });

    // Capture session reference BEFORE the window can ever be closed/destroyed
    const dlSession = dlWin.webContents.session;

    // Keep download redirects in the same window and block external ad popups
    dlWin.webContents.setWindowOpenHandler(({ url: nextUrl }) => {
      if (
        /modsfire|sharemods|modland|mediafire|mega\.nz|google|yandex|pixeldrain|gofile|\.zip/i.test(
          nextUrl
        )
      ) {
        if (!dlWin.isDestroyed()) {
          dlWin.loadURL(nextUrl).catch(() => {});
        }
      }
      return { action: 'deny' };
    });

    const onWillDownload = (
      _ev: Electron.Event,
      item: Electron.DownloadItem
    ) => {
      const fileName = item.getFilename();
      if (!fileName.toLowerCase().endsWith('.zip')) return;

      const savePath = path.join(downloadsDir, fileName);
      item.setSavePath(savePath);
      sendDownloadProgress({ fileName, percent: 1, status: 'downloading' });

      item.on('updated', () => {
        const total = item.getTotalBytes();
        const received = item.getReceivedBytes();
        const percent =
          total > 0 ? Math.min(95, Math.round((received / total) * 100)) : 30;
        sendDownloadProgress({ fileName, percent, status: 'downloading' });
      });

      item.once('done', (_doneEv, state) => {
        if (state === 'completed') {
          try {
            sendDownloadProgress({ fileName, percent: 98, status: 'importing' });
            const imported = importZipToLibrary(
              settings.serverDir,
              savePath,
              undefined,
              config.ResourceFolder
            );
            sendDownloadProgress({
              fileName,
              percent: 100,
              status: 'done',
              importedName: imported.name,
            });
            try {
              if (!dlWin.isDestroyed()) dlWin.close();
            } catch {
              // ignore if already closed
            }
          } catch (err) {
            sendDownloadProgress({
              fileName,
              percent: 0,
              status: 'error',
              error:
                err instanceof Error
                  ? err.message
                  : 'Скачанный архив не удалось импортировать',
            });
          }
        } else {
          sendDownloadProgress({
            fileName,
            percent: 0,
            status: 'error',
            error: 'Загрузка была отменена или прервана',
          });
        }
      });
    };

    dlSession.on('will-download', onWillDownload);
    dlWin.on('closed', () => {
      dlSession.removeListener('will-download', onWillDownload);
    });

    dlWin.loadURL(url).catch(() => {
      // ignore navigation error if user closes window early
    });

    return { ok: true, openedWindow: true };
  }
);

// ==================== MOD SYNC (HOST & CLIENT) ====================

ipcMain.handle('sync:getHostStatus', () => modSyncHost.getStatus());

ipcMain.handle('sync:startHost', async (_event, port: number) => {
  const settings = readAppSettings();
  if (!settings.serverDir) {
    return { ok: false, error: 'Сначала укажите папку сервера BeamMP' };
  }
  try {
    const publicIp = await serverManager.getPublicIp();
    const status = await modSyncHost.start({
      serverDir: settings.serverDir,
      port: port || 30815,
      getConfig: () => readServerConfig(settings.serverDir),
      publicIp,
    });
    return { ok: true, status };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Не удалось запустить синк-сервер',
    };
  }
});

ipcMain.handle('sync:stopHost', async () => {
  const status = await modSyncHost.stop();
  return { ok: true, status };
});

ipcMain.handle('sync:getDefaultClientDir', () => {
  const settings = readAppSettings();
  return detectBeamMPMultiplayerModsDir(settings.beammpLauncherPath);
});

ipcMain.handle(
  'sync:checkClient',
  async (_event, hostUrl: string, targetDir: string) => {
    const settings = readAppSettings();
    try {
      const result = await checkRemoteSync(
        hostUrl,
        targetDir || detectBeamMPMultiplayerModsDir(settings.beammpLauncherPath)
      );
      return { ok: true, result };
    } catch (err) {
      return {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : 'Не удалось подключиться к синк-серверу хоста',
      };
    }
  }
);

ipcMain.handle(
  'sync:downloadClient',
  async (
    _event,
    params: {
      hostUrl: string;
      targetDir: string;
      files: SyncManifestFile[];
      concurrency?: number;
    }
  ) => {
    const sendProg = (progress: SyncDownloadProgress) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('sync:clientProgress', progress);
      }
    };

    await downloadMissingMods({
      rawHostUrl: params.hostUrl,
      targetDir: params.targetDir,
      files: params.files,
      concurrency: params.concurrency || 3,
      onProgress: sendProg,
    });
    return { ok: true };
  }
);

ipcMain.handle('sync:cancelClient', () => {
  cancelClientSync();
  return { ok: true };
});
