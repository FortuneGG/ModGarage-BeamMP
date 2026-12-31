import {
  AppSettings,
  ApplyChangesPayload,
  ApplyChangesResult,
  BackupEntry,
  LibraryItem,
  ModPackOptions,
  ModPackProgress,
  PreLaunchCheck,
  ServerConfig,
  ServerRuntimeState,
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
}

declare global {
  interface Window {
    modGarage: ModGarageBridge;
  }
}
