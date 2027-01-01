import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import {
  ServerConfig,
  SyncCheckResult,
  SyncDownloadProgress,
  SyncManifest,
  SyncManifestFile,
  SyncServerStatus,
} from '../../shared/types';
import { getClientResourcesDir } from './libraryService';

interface HashCacheEntry {
  sizeBytes: number;
  mtimeMs: number;
  sha256: string;
}

const hashCache = new Map<string, HashCacheEntry>();

export async function computeFileSha256(filePath: string): Promise<string> {
  const stat = fs.statSync(filePath);
  const key = filePath.toLowerCase();
  const cached = hashCache.get(key);
  if (
    cached &&
    cached.sizeBytes === stat.size &&
    Math.abs(cached.mtimeMs - stat.mtimeMs) < 1000
  ) {
    return cached.sha256;
  }

  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => {
      const digest = hash.digest('hex');
      hashCache.set(key, {
        sizeBytes: stat.size,
        mtimeMs: stat.mtimeMs,
        sha256: digest,
      });
      resolve(digest);
    });
  });
}

function getLocalLanIp(): string {
  const ifaces = os.networkInterfaces();
  for (const list of Object.values(ifaces)) {
    if (!list) continue;
    for (const iface of list) {
      if (iface.family === 'IPv4' && !iface.internal) {
        return iface.address;
      }
    }
  }
  return '127.0.0.1';
}

export function detectBeamMPMultiplayerModsDir(): string {
  // 1. Prefer BeamMP-Launcher's real mod cache (%APPDATA%\BeamMP-Launcher\Resources)
  // BeamMP Launcher checks this folder using <name>-<sha256_first8>.zip!
  const appData =
    process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  const launcherDir = path.join(appData, 'BeamMP-Launcher');
  const launcherCfg = path.join(launcherDir, 'Launcher.cfg');

  if (fs.existsSync(launcherCfg)) {
    try {
      const cfg = JSON.parse(fs.readFileSync(launcherCfg, 'utf-8')) as {
        CachingDirectory?: string;
      };
      if (cfg.CachingDirectory) {
        return path.resolve(launcherDir, cfg.CachingDirectory);
      }
    } catch {
      // ignore invalid JSON
    }
  }

  const defaultResources = path.join(launcherDir, 'Resources');
  if (fs.existsSync(launcherDir)) {
    return defaultResources;
  }

  // 2. Fallback: read %LOCALAPPDATA%\BeamNG\BeamNG.drive.ini for userFolder
  const localAppData =
    process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const iniPath = path.join(localAppData, 'BeamNG', 'BeamNG.drive.ini');
  if (fs.existsSync(iniPath)) {
    try {
      const ini = fs.readFileSync(iniPath, 'utf-8');
      const m = ini.match(/^\s*userFolder\s*=\s*(.+)$/im);
      if (m && m[1].trim()) {
        return path.join(m[1].trim(), 'current', 'mods', 'multiplayer');
      }
    } catch {
      // ignore
    }
  }

  return defaultResources;
}

/**
 * BeamMP-Launcher caches mods as "<baseName>-<first8_of_sha256>.zip" inside its Resources folder.
 */
function getBeamMPCachedFileName(fileName: string, sha256: string): string {
  const safeName = path.basename(fileName);
  const ext = path.extname(safeName) || '.zip';
  const base = safeName.slice(0, safeName.length - ext.length);
  const shortHash = (sha256 || '').slice(0, 8).toLowerCase();
  return shortHash ? `${base}-${shortHash}${ext}` : safeName;
}

function isBeamMPLauncherCacheDir(targetDir: string): boolean {
  const norm = targetDir.replace(/\\/g, '/').toLowerCase();
  return norm.includes('beammp-launcher') || norm.endsWith('/resources');
}

function updateBeamMPLauncherModsJson(
  targetDir: string,
  originalFileName: string,
  cachedFileName: string
): void {
  if (!isBeamMPLauncherCacheDir(targetDir)) return;
  const modsJsonPath = path.join(targetDir, 'mods.json');
  let data: Record<string, number> = {};
  if (fs.existsSync(modsJsonPath)) {
    try {
      data = JSON.parse(fs.readFileSync(modsJsonPath, 'utf-8'));
    } catch {
      data = {};
    }
  }
  const now = Date.now();
  data[cachedFileName] = now;
  data[originalFileName] = now;
  try {
    fs.writeFileSync(modsJsonPath, JSON.stringify(data), 'utf-8');
  } catch {
    // ignore
  }
}

export class ModSyncHostServer {
  private server: http.Server | null = null;
  private status: SyncServerStatus = {
    running: false,
    port: 30815,
    shareUrl: '',
    localUrl: '',
    filesCount: 0,
    totalBytes: 0,
  };

  public getStatus(): SyncServerStatus {
    return { ...this.status };
  }

  public async buildManifest(
    serverDir: string,
    config: ServerConfig
  ): Promise<SyncManifest> {
    const clientDir = getClientResourcesDir(
      serverDir,
      config.ResourceFolder || 'Resources'
    );
    const files: SyncManifestFile[] = [];

    if (fs.existsSync(clientDir)) {
      const entries = fs
        .readdirSync(clientDir)
        .filter((f) => f.toLowerCase().endsWith('.zip'))
        .sort();

      for (const fileName of entries) {
        const fullPath = path.join(clientDir, fileName);
        try {
          const stat = fs.statSync(fullPath);
          if (!stat.isFile()) continue;
          const sha256 = await computeFileSha256(fullPath);
          files.push({
            fileName,
            sizeBytes: stat.size,
            sha256,
          });
        } catch {
          // skip unreadable file
        }
      }
    }

    return {
      serverName: config.Name || 'BeamMP Server',
      beammpPort: config.Port || 30814,
      map: config.Map || '',
      generatedAt: Date.now(),
      files,
    };
  }

  public async start(params: {
    serverDir: string;
    port: number;
    getConfig: () => ServerConfig;
    publicIp?: string | null;
  }): Promise<SyncServerStatus> {
    await this.stop();

    const { serverDir, port, getConfig, publicIp } = params;
    const config = getConfig();
    const initialManifest = await this.buildManifest(serverDir, config);

    const server = http.createServer(async (req, res) => {
      try {
        const reqUrl = new URL(req.url || '/', `http://localhost:${port}`);

        // Only allow GET/HEAD
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          res.writeHead(405);
          res.end('Method Not Allowed');
          return;
        }

        if (reqUrl.pathname === '/manifest.json') {
          const fresh = await this.buildManifest(serverDir, getConfig());
          this.status.filesCount = fresh.files.length;
          this.status.totalBytes = fresh.files.reduce(
            (acc, f) => acc + f.sizeBytes,
            0
          );
          const body = JSON.stringify(fresh);
          res.writeHead(200, {
            'Content-Type': 'application/json; charset=utf-8',
            'Content-Length': Buffer.byteLength(body),
            'Cache-Control': 'no-cache',
          });
          res.end(body);
          return;
        }

        if (reqUrl.pathname.startsWith('/mods/')) {
          const rawName = decodeURIComponent(reqUrl.pathname.slice('/mods/'.length));
          // Strict path-traversal protection: single basename only, .zip only
          const safeName = path.basename(rawName);
          if (
            !safeName ||
            safeName !== rawName ||
            !safeName.toLowerCase().endsWith('.zip')
          ) {
            res.writeHead(400);
            res.end('Bad file name');
            return;
          }

          const clientDir = getClientResourcesDir(
            serverDir,
            getConfig().ResourceFolder || 'Resources'
          );
          const fullPath = path.join(clientDir, safeName);
          if (!fs.existsSync(fullPath)) {
            res.writeHead(404);
            res.end('Not Found');
            return;
          }

          const stat = fs.statSync(fullPath);
          const rangeHeader = req.headers.range;

          if (rangeHeader) {
            const match = rangeHeader.match(/bytes=(\d+)-(\d*)/);
            if (match) {
              const start = parseInt(match[1], 10);
              const end = match[2]
                ? Math.min(stat.size - 1, parseInt(match[2], 10))
                : stat.size - 1;
              if (start >= stat.size || start > end) {
                res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
                res.end();
                return;
              }
              res.writeHead(206, {
                'Content-Type': 'application/zip',
                'Content-Range': `bytes ${start}-${end}/${stat.size}`,
                'Accept-Ranges': 'bytes',
                'Content-Length': end - start + 1,
              });
              if (req.method === 'HEAD') {
                res.end();
                return;
              }
              fs.createReadStream(fullPath, { start, end }).pipe(res);
              return;
            }
          }

          res.writeHead(200, {
            'Content-Type': 'application/zip',
            'Accept-Ranges': 'bytes',
            'Content-Length': stat.size,
          });
          if (req.method === 'HEAD') {
            res.end();
            return;
          }
          fs.createReadStream(fullPath).pipe(res);
          return;
        }

        res.writeHead(404);
        res.end('Not Found');
      } catch {
        if (!res.headersSent) {
          res.writeHead(500);
          res.end('Internal Error');
        }
      }
    });

    await new Promise<void>((resolve, reject) => {
      server.once('error', (err: NodeJS.ErrnoException) => {
        const msg =
          err.code === 'EADDRINUSE'
            ? `Порт ${port} уже занят другой программой`
            : `Не удалось запустить синк-сервер: ${err.message}`;
        this.status = {
          ...this.status,
          running: false,
          lastError: msg,
        };
        reject(new Error(msg));
      });
      server.listen(port, '0.0.0.0', () => resolve());
    });

    this.server = server;
    const lanIp = getLocalLanIp();
    const hostForFriends = publicIp || lanIp;

    this.status = {
      running: true,
      port,
      shareUrl: `http://${hostForFriends}:${port}`,
      localUrl: `http://${lanIp}:${port}`,
      filesCount: initialManifest.files.length,
      totalBytes: initialManifest.files.reduce((acc, f) => acc + f.sizeBytes, 0),
      lastError: undefined,
    };

    return this.getStatus();
  }

  public async stop(): Promise<SyncServerStatus> {
    if (this.server) {
      const srv = this.server;
      this.server = null;
      await new Promise<void>((resolve) => srv.close(() => resolve()));
    }
    this.status = {
      ...this.status,
      running: false,
      lastError: undefined,
    };
    return this.getStatus();
  }
}

function normalizeHostUrl(rawUrl: string): string {
  let u = rawUrl.trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(u)) {
    u = `http://${u}`;
  }
  return u;
}

export async function checkRemoteSync(
  rawHostUrl: string,
  targetDir: string
): Promise<SyncCheckResult> {
  const hostUrl = normalizeHostUrl(rawHostUrl);
  const res = await fetch(`${hostUrl}/manifest.json`, {
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) {
    throw new Error(`Синк-сервер ответил ошибкой HTTP ${res.status}`);
  }
  const manifest = (await res.json()) as SyncManifest;
  if (!manifest || !Array.isArray(manifest.files)) {
    throw new Error('Некорректный формат manifest.json от хоста');
  }

  const missingFiles: SyncManifestFile[] = [];
  let alreadyHaveCount = 0;

  const useBeamMPCacheNaming = isBeamMPLauncherCacheDir(targetDir);

  for (const remoteFile of manifest.files) {
    const safeName = path.basename(remoteFile.fileName);
    const cachedName = getBeamMPCachedFileName(safeName, remoteFile.sha256);
    const candidatePaths = useBeamMPCacheNaming
      ? [path.join(targetDir, cachedName), path.join(targetDir, safeName)]
      : [path.join(targetDir, safeName)];

    let matches = false;

    for (const localPath of candidatePaths) {
      if (!fs.existsSync(localPath)) continue;
      try {
        const stat = fs.statSync(localPath);
        if (stat.size === remoteFile.sizeBytes) {
          const localHash = await computeFileSha256(localPath);
          if (localHash === remoteFile.sha256) {
            matches = true;
            break;
          }
        }
      } catch {
        // try next candidate
      }
    }

    if (matches) {
      alreadyHaveCount += 1;
    } else {
      missingFiles.push(remoteFile);
    }
  }

  return {
    serverName: manifest.serverName,
    beammpPort: manifest.beammpPort,
    targetDir,
    totalFiles: manifest.files.length,
    alreadyHaveCount,
    missingFiles,
    missingBytes: missingFiles.reduce((acc, f) => acc + f.sizeBytes, 0),
  };
}

let activeSyncAbort: AbortController | null = null;

export function cancelClientSync(): void {
  if (activeSyncAbort) {
    activeSyncAbort.abort();
    activeSyncAbort = null;
  }
}

export async function downloadMissingMods(params: {
  rawHostUrl: string;
  targetDir: string;
  files: SyncManifestFile[];
  concurrency?: number;
  onProgress: (progress: SyncDownloadProgress) => void;
}): Promise<void> {
  const { rawHostUrl, targetDir, files, concurrency = 3, onProgress } = params;
  const hostUrl = normalizeHostUrl(rawHostUrl);

  fs.mkdirSync(targetDir, { recursive: true });
  cancelClientSync();
  const controller = new AbortController();
  activeSyncAbort = controller;

  const totalBytes = files.reduce((acc, f) => acc + f.sizeBytes, 0);
  let downloadedBytes = 0;
  let completedFiles = 0;
  const startedAt = Date.now();
  let lastEmit = 0;

  const emitProgress = (currentFile?: string, force = false) => {
    const now = Date.now();
    if (!force && now - lastEmit < 150) return;
    lastEmit = now;
    const elapsedSec = Math.max(0.2, (now - startedAt) / 1000);
    const speedBytesPerSec = Math.round(downloadedBytes / elapsedSec);
    const percent =
      totalBytes > 0
        ? Math.min(99, Math.round((downloadedBytes / totalBytes) * 100))
        : Math.round((completedFiles / Math.max(1, files.length)) * 100);

    onProgress({
      status: 'downloading',
      currentFile,
      completedFiles,
      totalFiles: files.length,
      downloadedBytes,
      totalBytes,
      speedBytesPerSec,
      percent,
    });
  };

  let cursor = 0;

  const worker = async () => {
    while (cursor < files.length) {
      if (controller.signal.aborted) return;
      const idx = cursor++;
      const file = files[idx];
      const safeName = path.basename(file.fileName);
      const useCacheNaming = isBeamMPLauncherCacheDir(targetDir);
      const targetFileName = useCacheNaming
        ? getBeamMPCachedFileName(safeName, file.sha256)
        : safeName;
      const partPath = path.join(targetDir, `${targetFileName}.part`);
      const finalPath = path.join(targetDir, targetFileName);

      const url = `${hostUrl}/mods/${encodeURIComponent(safeName)}`;
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok || !res.body) {
        throw new Error(`Не удалось скачать ${safeName} (HTTP ${res.status})`);
      }

      const writer = fs.createWriteStream(partPath);
      const reader = res.body.getReader();

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            writer.write(Buffer.from(value));
            downloadedBytes += value.length;
            emitProgress(safeName);
          }
        }
        await new Promise<void>((resolve, reject) => {
          writer.on('finish', () => resolve());
          writer.on('error', reject);
          writer.end();
        });

        if (fs.existsSync(finalPath)) {
          fs.unlinkSync(finalPath);
        }
        fs.renameSync(partPath, finalPath);
        if (useCacheNaming) {
          updateBeamMPLauncherModsJson(targetDir, safeName, targetFileName);
        }
        completedFiles += 1;
        emitProgress(safeName, true);
      } catch (err) {
        writer.destroy();
        try {
          if (fs.existsSync(partPath)) fs.unlinkSync(partPath);
        } catch {
          // ignore
        }
        throw err;
      }
    }
  };

  try {
    const workerCount = Math.min(concurrency, Math.max(1, files.length));
    await Promise.all(Array.from({ length: workerCount }, () => worker()));

    if (controller.signal.aborted) {
      onProgress({
        status: 'error',
        completedFiles,
        totalFiles: files.length,
        downloadedBytes,
        totalBytes,
        speedBytesPerSec: 0,
        percent: 0,
        error: 'Загрузка отменена пользователем',
      });
      return;
    }

    onProgress({
      status: 'done',
      completedFiles: files.length,
      totalFiles: files.length,
      downloadedBytes: totalBytes,
      totalBytes,
      speedBytesPerSec: Math.round(
        totalBytes / Math.max(0.2, (Date.now() - startedAt) / 1000)
      ),
      percent: 100,
    });
  } catch (err) {
    const msg =
      controller.signal.aborted
        ? 'Загрузка отменена'
        : err instanceof Error
        ? err.message
        : 'Ошибка синхронизации модов';
    onProgress({
      status: 'error',
      completedFiles,
      totalFiles: files.length,
      downloadedBytes,
      totalBytes,
      speedBytesPerSec: 0,
      percent: 0,
      error: msg,
    });
  } finally {
    if (activeSyncAbort === controller) {
      activeSyncAbort = null;
    }
  }
}
