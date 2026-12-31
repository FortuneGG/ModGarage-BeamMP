import { contextBridge, ipcRenderer, webUtils } from 'electron';
import {
  AppSettings,
  ApplyChangesPayload,
  ModCatalogSite,
  ModPackOptions,
  ModPackProgress,
  RemoteDownloadProgress,
  ServerRuntimeState,
  SyncDownloadProgress,
  SyncManifestFile,
} from '../shared/types';

const api = {
  getSettings: () => ipcRenderer.invoke('app:getSettings'),
  saveSettings: (settings: AppSettings) =>
    ipcRenderer.invoke('app:saveSettings', settings),
  completeSetup: (payload: {
    serverDir: string;
    gameDir: string;
    authKey: string;
    port: number;
  }) => ipcRenderer.invoke('app:completeSetup', payload),

  pickFolder: (title?: string) => ipcRenderer.invoke('dialog:pickFolder', title),
  pickZipFiles: () => ipcRenderer.invoke('dialog:pickZipFiles'),
  pickExeFile: (title?: string) => ipcRenderer.invoke('dialog:pickExeFile', title),
  launchBeamMP: () => ipcRenderer.invoke('beammp:launchClient'),
  getPathForFile: (file: File) => webUtils.getPathForFile(file),

  openExternal: (url: string) => ipcRenderer.invoke('shell:openExternal', url),
  showItemInFolder: (filePath: string) =>
    ipcRenderer.invoke('shell:showItemInFolder', filePath),

  loadLibrary: () => ipcRenderer.invoke('library:load'),
  inspectZip: (sourcePath: string) =>
    ipcRenderer.invoke('library:inspectZip', sourcePath),
  importZip: (sourcePath: string, replaceExistingId?: string) =>
    ipcRenderer.invoke('library:importZip', sourcePath, replaceExistingId),
  deleteLibraryItem: (itemId: string) =>
    ipcRenderer.invoke('library:deleteItem', itemId),
  setGameItemsAdded: (itemIds: string[], added: boolean) =>
    ipcRenderer.invoke('library:setGameItemsAdded', itemIds, added),

  applyChanges: (payload: ApplyChangesPayload) =>
    ipcRenderer.invoke('server:applyChanges', payload),
  restoreBackup: (backupPath: string) =>
    ipcRenderer.invoke('config:restoreBackup', backupPath),

  getServerState: () => ipcRenderer.invoke('server:getState'),
  startServer: () => ipcRenderer.invoke('server:start'),
  stopServer: () => ipcRenderer.invoke('server:stop'),
  restartServer: () => ipcRenderer.invoke('server:restart'),
  sendServerCommand: (cmd: string) =>
    ipcRenderer.invoke('server:sendCommand', cmd),
  kickPlayer: (playerName: string) =>
    ipcRenderer.invoke('server:kickPlayer', playerName),
  getPreLaunchCheck: () => ipcRenderer.invoke('server:preLaunchCheck'),
  checkPort: (port: number) => ipcRenderer.invoke('server:checkPort', port),
  getServerAddress: (port: number) =>
    ipcRenderer.invoke('server:getAddress', port),

  buildModPack: (options: ModPackOptions) =>
    ipcRenderer.invoke('modpack:build', options),

  getCatalogSites: () => ipcRenderer.invoke('catalog:getSites'),
  addCatalogSite: (site: Omit<ModCatalogSite, 'id'>) =>
    ipcRenderer.invoke('catalog:addSite', site),
  removeCatalogSite: (siteId: string) =>
    ipcRenderer.invoke('catalog:removeSite', siteId),
  fetchCatalogPage: (params: {
    siteId: string;
    category: 'all' | 'vehicle' | 'map';
    page: number;
    search?: string;
  }) => ipcRenderer.invoke('catalog:fetchPage', params),
  getRemoteModDetails: (modUrl: string) =>
    ipcRenderer.invoke('catalog:getDetails', modUrl),
  downloadRemoteLink: (url: string, isDirectZip: boolean) =>
    ipcRenderer.invoke('catalog:downloadLink', url, isDirectZip),

  onDownloadProgress: (callback: (progress: RemoteDownloadProgress) => void) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      progress: RemoteDownloadProgress
    ) => callback(progress);
    ipcRenderer.on('catalog:downloadProgress', handler);
    return () => ipcRenderer.removeListener('catalog:downloadProgress', handler);
  },

  getSyncHostStatus: () => ipcRenderer.invoke('sync:getHostStatus'),
  startSyncHost: (port: number) => ipcRenderer.invoke('sync:startHost', port),
  stopSyncHost: () => ipcRenderer.invoke('sync:stopHost'),
  getDefaultClientModsDir: () => ipcRenderer.invoke('sync:getDefaultClientDir'),
  checkClientSync: (hostUrl: string, targetDir: string) =>
    ipcRenderer.invoke('sync:checkClient', hostUrl, targetDir),
  downloadClientSync: (params: {
    hostUrl: string;
    targetDir: string;
    files: SyncManifestFile[];
    concurrency?: number;
  }) => ipcRenderer.invoke('sync:downloadClient', params),
  cancelClientSync: () => ipcRenderer.invoke('sync:cancelClient'),
  onSyncClientProgress: (callback: (progress: SyncDownloadProgress) => void) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      progress: SyncDownloadProgress
    ) => callback(progress);
    ipcRenderer.on('sync:clientProgress', handler);
    return () => ipcRenderer.removeListener('sync:clientProgress', handler);
  },

  onServerState: (callback: (state: ServerRuntimeState) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, state: ServerRuntimeState) =>
      callback(state);
    ipcRenderer.on('server:state', handler);
    return () => ipcRenderer.removeListener('server:state', handler);
  },

  onModPackProgress: (callback: (progress: ModPackProgress) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, progress: ModPackProgress) =>
      callback(progress);
    ipcRenderer.on('modpack:progress', handler);
    return () => ipcRenderer.removeListener('modpack:progress', handler);
  },
};

contextBridge.exposeInMainWorld('modGarage', api);

export type ModGarageApi = typeof api;
