export type ModType = 'vehicle' | 'map' | 'mod';

export interface LibraryItem {
  id: string;
  fileName: string;
  filePath: string;
  name: string;
  type: ModType;
  version: string;
  author: string;
  sizeBytes: number;
  previewDataUrl?: string;
  /** Standard game content parsed from BeamNG.drive root (cannot be deleted from disk, doesn't upload to Resources/Client) */
  isStandard?: boolean;
  /** Modded .zip found in BeamNG.drive game root (mods/) or BeamNG user mods folder */
  isGameMod?: boolean;
  /** Human-readable source label for game mods (e.g. "mods игры" or "BeamNG AppData") */
  gameModSource?: string;
  /** Whether a standard game-root item has been explicitly added to the server by the user */
  addedToServer?: boolean;
  /** For maps: BeamMP Map path like "/levels/west_coast_usa/info.json" */
  mapPath?: string;
  /** Internal folder keys inside zip (e.g. "vehicles/pickup", "levels/mountain_pass") for conflict & duplicate detection */
  internalKeys: string[];
  /** Whether currently applied/enabled on the server */
  enabledOnServer: boolean;
  /** Detected warnings */
  conflictWith?: string[];
  updateAvailableVersion?: string;
  addedAt: number;
}

export interface ServerConfig {
  Name: string;
  Description: string;
  MaxPlayers: number;
  MaxCars: number;
  AuthKey: string;
  Port: number;
  Private: boolean;
  AllowGuests: boolean;
  LogChat: boolean;
  Map: string;
  ResourceFolder: string;
  Tags: string;
  Debug: boolean;
  /** Preserves any extra raw TOML lines not explicitly modeled */
  rawExtras?: Record<string, string>;
}

export interface AppSettings {
  serverDir: string;
  gameDir: string;
  gameModsDir?: string;
  beammpLauncherPath?: string;
  setupCompleted: boolean;
  lastPublicIp?: string;
  modSites?: ModCatalogSite[];
}

export interface ModCatalogSite {
  id: string;
  name: string;
  baseUrl: string;
  carsUrl?: string;
  mapsUrl?: string;
  isDefault?: boolean;
}

export interface RemoteModItem {
  id: string;
  siteId: string;
  title: string;
  url: string;
  imageUrl?: string;
  category?: string;
  date?: string;
  type: ModType;
}

export interface RemoteDownloadLink {
  label: string;
  url: string;
  isDirectZip: boolean;
}

export interface RemoteModDetails {
  title: string;
  description: string;
  imageUrl?: string;
  downloadLinks: RemoteDownloadLink[];
}

export interface RemoteDownloadProgress {
  fileName: string;
  percent: number;
  status: 'downloading' | 'importing' | 'done' | 'error';
  error?: string;
  importedName?: string;
}

export interface SyncManifestFile {
  fileName: string;
  sizeBytes: number;
  sha256: string;
  isMap?: boolean;
}

export interface SyncManifest {
  serverName: string;
  beammpPort: number;
  map: string;
  mapName?: string;
  mapIsMod?: boolean;
  mapFileName?: string;
  mapFoundOnHost?: boolean;
  generatedAt: number;
  files: SyncManifestFile[];
}

export interface SyncServerStatus {
  running: boolean;
  port: number;
  shareUrl: string;
  localUrl: string;
  filesCount: number;
  totalBytes: number;
  mapName?: string;
  mapIsMod?: boolean;
  mapFoundOnHost?: boolean;
  lastError?: string;
}

export type SyncMapStatus =
  | 'standard'
  | 'installed'
  | 'missing_download'
  | 'missing_on_host';

export interface SyncCheckResult {
  serverName: string;
  beammpPort: number;
  targetDir: string;
  totalFiles: number;
  alreadyHaveCount: number;
  missingFiles: SyncManifestFile[];
  missingBytes: number;
  mapName: string;
  mapStatus: SyncMapStatus;
  mapFileName?: string;
  mapSizeBytes?: number;
}

export interface SyncDownloadProgress {
  status: 'idle' | 'checking' | 'downloading' | 'done' | 'error';
  currentFile?: string;
  completedFiles: number;
  totalFiles: number;
  downloadedBytes: number;
  totalBytes: number;
  speedBytesPerSec: number;
  percent: number;
  error?: string;
}

export interface UploadQueueItem {
  id: string;
  sourcePath: string;
  fileName: string;
  sizeBytes: number;
  status: 'scanning' | 'ready' | 'duplicate' | 'error' | 'imported';
  progress: number;
  detectedType?: ModType;
  detectedName?: string;
  detectedVersion?: string;
  detectedAuthor?: string;
  existingId?: string;
  existingVersion?: string;
  errorMessage?: string;
  internalKeys?: string[];
  mapPath?: string;
  previewDataUrl?: string;
}

export interface ServerPlayer {
  name: string;
  joinedAt: number;
}

export interface ConsoleLogEntry {
  id: string;
  timestamp: string;
  text: string;
  level: 'info' | 'warn' | 'error' | 'system';
}

export interface ServerRuntimeState {
  status: 'stopped' | 'starting' | 'running' | 'error';
  startedAt: number | null;
  players: ServerPlayer[];
  logs: ConsoleLogEntry[];
  lastError?: string;
  exeFound: boolean;
}

export interface PreLaunchCheck {
  authKeyOk: boolean;
  authKeyMessage: string;
  mapOk: boolean;
  mapName: string;
  mapMessage: string;
  portStatus: 'unchecked' | 'checking' | 'open_local' | 'in_use' | 'error';
  portMessage: string;
  exeOk: boolean;
  exeMessage: string;
}

export interface ModPackOptions {
  includeVehicles: boolean;
  includeMaps: boolean;
  includeMods: boolean;
  includeReadme: boolean;
  includeConfigWithoutKey: boolean;
  archiveName: string;
}

export interface ModPackProgress {
  percent: number;
  status: 'idle' | 'building' | 'done' | 'error';
  outputPath?: string;
  error?: string;
}

export interface BackupEntry {
  fileName: string;
  filePath: string;
  createdAt: number;
}

export interface ApplyChangesPayload {
  enabledIds: string[];
  config: ServerConfig;
  restartIfRunning: boolean;
}

export interface ApplyChangesResult {
  success: boolean;
  backupPath?: string;
  error?: string;
  restarted?: boolean;
}
