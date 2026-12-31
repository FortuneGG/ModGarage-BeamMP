import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import fs from 'fs';
import path from 'path';
import {
  AppSettings,
  ApplyChangesPayload,
  ApplyChangesResult,
  ModPackOptions,
  ServerConfig,
} from '../shared/types';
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
let cachedLibraryItems: import('../shared/types').LibraryItem[] | null = null;
let cachedGameDetected = false;

function getSettingsPath(): string {
  return path.join(app.getPath('userData'), 'modgarage-settings.json');
}

function readAppSettings(): AppSettings {
  const filePath = getSettingsPath();
  if (fs.existsSync(filePath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as Partial<AppSettings>;
      return {
        serverDir: parsed.serverDir || '',
        gameDir: parsed.gameDir ?? detectDefaultGameDir(),
        setupCompleted: Boolean(parsed.setupCompleted && parsed.serverDir),
        lastPublicIp: parsed.lastPublicIp,
      };
    } catch {
      // fall through
    }
  }
  return {
    serverDir: '',
    gameDir: detectDefaultGameDir(),
    setupCompleted: false,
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
    config.ResourceFolder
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
    loadLibrary(settings.serverDir, settings.gameDir, config.ResourceFolder).items;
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
