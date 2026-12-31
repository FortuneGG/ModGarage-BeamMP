import fs from 'fs';
import path from 'path';
import { BackupEntry, ServerConfig } from '../../shared/types';

export const DEFAULT_SERVER_CONFIG: ServerConfig = {
  Name: 'Мой сервер BeamMP',
  Description: 'Сервер создан в ModGarage для BeamMP',
  MaxPlayers: 8,
  MaxCars: 2,
  AuthKey: '',
  Port: 30814,
  Private: true,
  AllowGuests: false,
  LogChat: true,
  Map: '/levels/west_coast_usa/info.json',
  ResourceFolder: 'Resources',
  Tags: 'Freeroam',
  Debug: false,
  rawExtras: {},
};

function stripInlineComment(rawValue: string): string {
  let inQuotes = false;
  let escaped = false;
  for (let i = 0; i < rawValue.length; i++) {
    const ch = rawValue[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\' && inQuotes) {
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inQuotes = !inQuotes;
      continue;
    }
    if (ch === '#' && !inQuotes) {
      return rawValue.slice(0, i).trim();
    }
  }
  return rawValue.trim();
}

function unquote(val: string): string {
  const trimmed = val.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed
      .slice(1, -1)
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, '\\');
  }
  return trimmed;
}

function escapeTomlString(val: string): string {
  return `"${val.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

export function parseServerConfigToml(content: string): ServerConfig {
  const cfg: ServerConfig = {
    ...DEFAULT_SERVER_CONFIG,
    rawExtras: {},
  };

  let currentSection = 'General';
  const lines = content.split(/\r?\n/);

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    const sectionMatch = line.match(/^\[([^\]]+)\]$/);
    if (sectionMatch) {
      currentSection = sectionMatch[1].trim();
      continue;
    }

    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;

    const key = line.slice(0, eqIdx).trim();
    const rawVal = stripInlineComment(line.slice(eqIdx + 1));

    if (currentSection === 'General') {
      switch (key) {
        case 'Name':
          cfg.Name = unquote(rawVal);
          break;
        case 'Description':
          cfg.Description = unquote(rawVal);
          break;
        case 'MaxPlayers':
          cfg.MaxPlayers = Math.max(1, parseInt(rawVal, 10) || 8);
          break;
        case 'MaxCars':
          cfg.MaxCars = Math.max(1, parseInt(rawVal, 10) || 2);
          break;
        case 'AuthKey':
          cfg.AuthKey = unquote(rawVal);
          break;
        case 'Port':
          cfg.Port = parseInt(rawVal, 10) || 30814;
          break;
        case 'Private':
          cfg.Private = rawVal.toLowerCase() === 'true';
          break;
        case 'AllowGuests':
          cfg.AllowGuests = rawVal.toLowerCase() === 'true';
          break;
        case 'LogChat':
          cfg.LogChat = rawVal.toLowerCase() === 'true';
          break;
        case 'Map':
          cfg.Map = unquote(rawVal) || DEFAULT_SERVER_CONFIG.Map;
          break;
        case 'ResourceFolder':
          cfg.ResourceFolder = unquote(rawVal) || 'Resources';
          break;
        case 'Tags':
          cfg.Tags = unquote(rawVal);
          break;
        case 'Debug':
          cfg.Debug = rawVal.toLowerCase() === 'true';
          break;
        default:
          cfg.rawExtras![`${currentSection}.${key}`] = rawVal;
          break;
      }
    } else {
      cfg.rawExtras![`${currentSection}.${key}`] = rawVal;
    }
  }

  return cfg;
}

export function serializeServerConfigToml(
  config: ServerConfig,
  options?: { stripAuthKey?: boolean }
): string {
  const authKey = options?.stripAuthKey ? '' : config.AuthKey;

  const lines: string[] = [
    '# BeamMP Server Configuration (управляется через ModGarage)',
    '[General]',
    `Name = ${escapeTomlString(config.Name)}`,
    `Port = ${Number(config.Port) || 30814}`,
    `AuthKey = ${escapeTomlString(authKey)}`,
    `LogChat = ${config.LogChat ? 'true' : 'false'}`,
    `Tags = ${escapeTomlString(config.Tags || 'Freeroam')}`,
    `Debug = ${config.Debug ? 'true' : 'false'}`,
    `Private = ${config.Private ? 'true' : 'false'}`,
    `AllowGuests = ${config.AllowGuests ? 'true' : 'false'}`,
    `MaxCars = ${Math.max(1, Number(config.MaxCars) || 2)}`,
    `MaxPlayers = ${Math.max(1, Number(config.MaxPlayers) || 8)}`,
    `Map = ${escapeTomlString(config.Map || DEFAULT_SERVER_CONFIG.Map)}`,
    `Description = ${escapeTomlString(config.Description)}`,
    `ResourceFolder = ${escapeTomlString(config.ResourceFolder || 'Resources')}`,
  ];

  // Append any extra keys grouped by section
  const extrasBySection: Record<string, Array<[string, string]>> = {};
  if (config.rawExtras) {
    for (const [fullKey, val] of Object.entries(config.rawExtras)) {
      const dotIdx = fullKey.indexOf('.');
      if (dotIdx === -1) continue;
      const section = fullKey.slice(0, dotIdx);
      const key = fullKey.slice(dotIdx + 1);
      if (section === 'General') {
        lines.push(`${key} = ${val}`);
      } else {
        if (!extrasBySection[section]) extrasBySection[section] = [];
        extrasBySection[section].push([key, val]);
      }
    }
  }

  // Ensure standard [Misc] section exists
  if (!extrasBySection['Misc']) {
    lines.push(
      '',
      '[Misc]',
      'ImScaredOfUpdates = true',
      'SendErrorsShowMessage = true',
      'SendErrors = true'
    );
  }

  for (const [section, pairs] of Object.entries(extrasBySection)) {
    lines.push('', `[${section}]`);
    for (const [key, val] of pairs) {
      lines.push(`${key} = ${val}`);
    }
  }

  lines.push('');
  return lines.join('\n');
}

export function readServerConfig(serverDir: string): ServerConfig {
  const configPath = path.join(serverDir, 'ServerConfig.toml');
  if (!fs.existsSync(configPath)) {
    return { ...DEFAULT_SERVER_CONFIG };
  }
  const content = fs.readFileSync(configPath, 'utf-8');
  return parseServerConfigToml(content);
}

export function backupServerConfig(serverDir: string): string | undefined {
  const configPath = path.join(serverDir, 'ServerConfig.toml');
  if (!fs.existsSync(configPath)) return undefined;

  const backupDir = path.join(serverDir, '.modgarage', 'backups');
  fs.mkdirSync(backupDir, { recursive: true });

  const now = new Date();
  const stamp = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
    '_',
    String(now.getHours()).padStart(2, '0'),
    String(now.getMinutes()).padStart(2, '0'),
    String(now.getSeconds()).padStart(2, '0'),
  ].join('');

  const backupPath = path.join(backupDir, `ServerConfig_${stamp}.toml`);
  fs.copyFileSync(configPath, backupPath);

  // Keep latest 30 backups
  const files = fs
    .readdirSync(backupDir)
    .filter((f) => f.startsWith('ServerConfig_') && f.endsWith('.toml'))
    .sort()
    .reverse();
  for (const oldFile of files.slice(30)) {
    try {
      fs.unlinkSync(path.join(backupDir, oldFile));
    } catch {
      // ignore cleanup error
    }
  }

  return backupPath;
}

export function writeServerConfig(
  serverDir: string,
  config: ServerConfig,
  createBackup = true
): { backupPath?: string } {
  fs.mkdirSync(serverDir, { recursive: true });
  const backupPath = createBackup ? backupServerConfig(serverDir) : undefined;
  const configPath = path.join(serverDir, 'ServerConfig.toml');
  const serialized = serializeServerConfigToml(config);
  fs.writeFileSync(configPath, serialized, 'utf-8');
  return { backupPath };
}

export function listConfigBackups(serverDir: string): BackupEntry[] {
  const backupDir = path.join(serverDir, '.modgarage', 'backups');
  if (!fs.existsSync(backupDir)) return [];

  return fs
    .readdirSync(backupDir)
    .filter((f) => f.endsWith('.toml'))
    .map((fileName) => {
      const filePath = path.join(backupDir, fileName);
      const stat = fs.statSync(filePath);
      return {
        fileName,
        filePath,
        createdAt: stat.mtimeMs,
      };
    })
    .sort((a, b) => b.createdAt - a.createdAt);
}

export function restoreConfigBackup(serverDir: string, backupPath: string): ServerConfig {
  if (!fs.existsSync(backupPath)) {
    throw new Error('Файл резервной копии не найден');
  }
  backupServerConfig(serverDir);
  const configPath = path.join(serverDir, 'ServerConfig.toml');
  fs.copyFileSync(backupPath, configPath);
  return readServerConfig(serverDir);
}
