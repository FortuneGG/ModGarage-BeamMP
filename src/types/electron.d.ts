import {
  AppSettings,
  ApplyChangesPayload,
  ApplyChangesResult,
  BackupEntry,
  LibraryItem,
  ModCatalogSite,
  ModPackOptions,
  ModPackProgress,
  PreLaunchCheck,
  RemoteDownloadProgress,
  RemoteModDetails,
  RemoteModItem,
  ServerConfig,
  ServerRuntimeState,
  SyncCheckResult,
  SyncDownloadProgress,
  SyncManifestFile,
  SyncServerStatus,
} from '../../shared/types';

export interface InspectZipResponse {
  ok: boolean;
  fileName?: string;
  info?: {
    type: 'vehicle' | 'map' | 'mod';
    name: string;
    version: string;
    author: string;
    sizeBytes: number;
    internalKeys: string[];
    mapPath?: string;
    previewDataUrl?: string;
  };
  duplicate?: {
    id: string;
    name: string;
    version: string;
  } | null;
  error?: string;
}

export interface ModGarageBridge {
  getSettings: () => Promise<AppSettings>;
  saveSettings: (settings: AppSettings) => Promise<AppSettings>;
  completeSetup: (payload: {
    serverDir: string;
    gameDir: string;
    authKey: string;
    port: number;
  }) => Promise<{ settings: AppSettings; config: ServerConfig }>;

  pickFolder: (title?: string) => Promise<string | null>;
  pickZipFiles: () => Promise<string[]>;
  pickExeFile: (title?: string) => Promise<string | null>;
  launchBeamMP: () => Promise<{
    ok: boolean;
    canceled?: boolean;
    exePath?: string;
    error?: string;
  }>;
  getPathForFile: (file: File) => string;

  openExternal: (url: string) => Promise<void>;
  showItemInFolder: (filePath: string) => Promise<void>;

  loadLibrary: () => Promise<{
    items: LibraryItem[];
    config: ServerConfig;
    gameDetected: boolean;
    backups: BackupEntry[];
  }>;
  inspectZip: (sourcePath: string) => Promise<InspectZipResponse>;
  importZip: (sourcePath: string, replaceExistingId?: string) => Promise<LibraryItem>;
  deleteLibraryItem: (itemId: string) => Promise<void>;
  setGameItemsAdded: (itemIds: string[], added: boolean) => Promise<string[]>;

  applyChanges: (payload: ApplyChangesPayload) => Promise<ApplyChangesResult>;
  restoreBackup: (backupPath: string) => Promise<ServerConfig>;

  getServerState: () => Promise<ServerRuntimeState>;
  startServer: () => Promise<{ ok: boolean; error?: string }>;
  stopServer: () => Promise<{ ok: boolean }>;
  restartServer: () => Promise<{ ok: boolean; error?: string }>;
  sendServerCommand: (cmd: string) => Promise<{ ok: boolean; error?: string }>;
  kickPlayer: (playerName: string) => Promise<{ ok: boolean; error?: string }>;
  getPreLaunchCheck: () => Promise<PreLaunchCheck>;
  checkPort: (port: number) => Promise<{
    status: PreLaunchCheck['portStatus'];
    message: string;
  }>;
  getServerAddress: (port: number) => Promise<string>;

  buildModPack: (options: ModPackOptions) => Promise<{
    ok: boolean;
    canceled?: boolean;
    outputPath?: string;
    totalBytes?: number;
    error?: string;
  }>;

  onServerState: (callback: (state: ServerRuntimeState) => void) => () => void;
  onModPackProgress: (callback: (progress: ModPackProgress) => void) => () => void;

  getCatalogSites: () => Promise<ModCatalogSite[]>;
  addCatalogSite: (site: Omit<ModCatalogSite, 'id'>) => Promise<ModCatalogSite[]>;
  removeCatalogSite: (siteId: string) => Promise<ModCatalogSite[]>;
  fetchCatalogPage: (params: {
    siteId: string;
    category: 'all' | 'vehicle' | 'map';
    page: number;
    search?: string;
  }) => Promise<{
    ok: boolean;
    items: RemoteModItem[];
    hasNextPage: boolean;
    pageUrl?: string;
    error?: string;
  }>;
  getRemoteModDetails: (modUrl: string) => Promise<{
    ok: boolean;
    details?: RemoteModDetails;
    error?: string;
  }>;
  downloadRemoteLink: (
    url: string,
    isDirectZip: boolean
  ) => Promise<{
    ok: boolean;
    imported?: LibraryItem;
    openedWindow?: boolean;
    error?: string;
  }>;
  onDownloadProgress: (
    callback: (progress: RemoteDownloadProgress) => void
  ) => () => void;

  getSyncHostStatus: () => Promise<SyncServerStatus>;
  startSyncHost: (port: number) => Promise<{
    ok: boolean;
    status?: SyncServerStatus;
    error?: string;
  }>;
  stopSyncHost: () => Promise<{ ok: boolean; status: SyncServerStatus }>;
  getDefaultClientModsDir: () => Promise<string>;
  checkClientSync: (
    hostUrl: string,
    targetDir: string
  ) => Promise<{ ok: boolean; result?: SyncCheckResult; error?: string }>;
  downloadClientSync: (params: {
    hostUrl: string;
    targetDir: string;
    files: SyncManifestFile[];
    concurrency?: number;
  }) => Promise<{ ok: boolean }>;
  cancelClientSync: () => Promise<{ ok: boolean }>;
  onSyncClientProgress: (
    callback: (progress: SyncDownloadProgress) => void
  ) => () => void;
}

declare global {
  interface Window {
    modGarage: ModGarageBridge;
  }
}
