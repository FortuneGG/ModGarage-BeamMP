import { contextBridge, ipcRenderer, webUtils } from 'electron';
import {
  AppSettings,
  ApplyChangesPayload,
  ModPackOptions,
  ModPackProgress,
  ServerRuntimeState,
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
