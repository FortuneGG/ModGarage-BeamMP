import { ChildProcessWithoutNullStreams, spawn } from 'child_process';
import fs from 'fs';
import net from 'net';
import https from 'https';
import path from 'path';
import crypto from 'crypto';
import {
  ConsoleLogEntry,
  LibraryItem,
  PreLaunchCheck,
  ServerConfig,
  ServerPlayer,
  ServerRuntimeState,
} from '../../shared/types';

function formatTime(date = new Date()): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `[${hh}:${mm}]`;
}

export class BeamMPServerManager {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private state: ServerRuntimeState = {
    status: 'stopped',
    startedAt: null,
    players: [],
    logs: [],
    exeFound: false,
  };
  private listeners: Array<(state: ServerRuntimeState) => void> = [];

  public onStateChange(listener: (state: ServerRuntimeState) => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  private emit(): void {
    const snapshot: ServerRuntimeState = {
      ...this.state,
      players: [...this.state.players],
      logs: [...this.state.logs],
    };
    for (const l of this.listeners) l(snapshot);
  }

  private pushLog(text: string, level: ConsoleLogEntry['level'] = 'info'): void {
    const entry: ConsoleLogEntry = {
      id: crypto.randomUUID(),
      timestamp: formatTime(),
      text,
      level,
    };
    this.state.logs.push(entry);
    if (this.state.logs.length > 400) {
      this.state.logs = this.state.logs.slice(-400);
    }
  }

  public getState(serverDir?: string): ServerRuntimeState {
    if (serverDir) {
      this.state.exeFound = Boolean(this.findServerExecutable(serverDir));
    }
    return {
      ...this.state,
      players: [...this.state.players],
      logs: [...this.state.logs],
    };
  }

  public findServerExecutable(serverDir: string): string | null {
    if (!serverDir || !fs.existsSync(serverDir)) return null;
    const candidates = [
      'BeamMP-Server.exe',
      'BeamMP-Server-windows.exe',
      'BeamMP-Server.x86_64.exe',
    ];
    for (const name of candidates) {
      const full = path.join(serverDir, name);
      if (fs.existsSync(full)) return full;
    }
    // Fallback: any exe starting with BeamMP
    try {
      const files = fs.readdirSync(serverDir);
      const match = files.find(
        (f) => f.toLowerCase().startsWith('beammp') && f.toLowerCase().endsWith('.exe')
      );
      if (match) return path.join(serverDir, match);
    } catch {
      // ignore
    }
    return null;
  }

  private parseOutputLine(line: string): void {
    const trimmed = line.trim();
    if (!trimmed) return;

    let level: ConsoleLogEntry['level'] = 'info';
    if (/\[ERROR\]|error|failed|fatal|exception/i.test(trimmed)) {
      level = 'error';
    } else if (/\[WARN\]|warning/i.test(trimmed)) {
      level = 'warn';
    }

    // Track player connections
    // Examples: "[INFO] Alex_Drift connected", "Player Alex_Drift joined", "Alex_Drift has joined"
    const joinMatch = trimmed.match(
      /(?:Player\s+)?([A-Za-z0-9_.-]{2,32})\s+(?:has\s+)?(?:connected|joined|подключился|подключилась)/i
    );
    if (joinMatch) {
      const name = joinMatch[1];
      if (
        name.toLowerCase() !== 'server' &&
        !this.state.players.some((p) => p.name === name)
      ) {
        this.state.players.push({ name, joinedAt: Date.now() });
      }
    }

    // Track player disconnects / kicks
    const leaveMatch = trimmed.match(
      /(?:Player\s+)?([A-Za-z0-9_.-]{2,32})\s+(?:has\s+)?(?:disconnected|left|was kicked|kicked|отключился|отключилась)/i
    );
    if (leaveMatch) {
      const name = leaveMatch[1];
      this.state.players = this.state.players.filter((p) => p.name !== name);
    }

    this.pushLog(trimmed, level);
  }

  public async start(serverDir: string): Promise<{ ok: boolean; error?: string }> {
    if (this.proc) {
      return { ok: true };
    }

    const exePath = this.findServerExecutable(serverDir);
    if (!exePath) {
      const err = `Не найден файл BeamMP-Server.exe в папке: ${serverDir || '(не указана)'}. Скачайте сервер с beammp.com и поместите его в эту папку.`;
      this.state.status = 'error';
      this.state.lastError = err;
      this.state.exeFound = false;
      this.pushLog(err, 'error');
      this.emit();
      return { ok: false, error: err };
    }

    this.state.exeFound = true;
    this.state.status = 'starting';
    this.state.lastError = undefined;
    this.state.players = [];
    this.pushLog(`Запуск ${path.basename(exePath)}...`, 'system');
    this.emit();

    try {
      const proc = spawn(exePath, [], {
        cwd: serverDir,
        windowsHide: true,
      });

      this.proc = proc;
      this.state.status = 'running';
      this.state.startedAt = Date.now();
      this.emit();

      proc.stdout.on('data', (chunk: Buffer) => {
        const lines = chunk.toString('utf-8').split(/\r?\n/);
        for (const line of lines) this.parseOutputLine(line);
        this.emit();
      });

      proc.stderr.on('data', (chunk: Buffer) => {
        const lines = chunk.toString('utf-8').split(/\r?\n/);
        for (const line of lines) {
          if (line.trim()) this.pushLog(line.trim(), 'error');
        }
        this.emit();
      });

      proc.on('error', (err) => {
        this.proc = null;
        this.state.status = 'error';
        this.state.startedAt = null;
        this.state.players = [];
        this.state.lastError = `Не удалось запустить сервер: ${err.message}`;
        this.pushLog(this.state.lastError, 'error');
        this.emit();
      });

      proc.on('exit', (code) => {
        this.proc = null;
        const wasRunning = this.state.status === 'running' || this.state.status === 'starting';
        this.state.startedAt = null;
        this.state.players = [];
        if (code && code !== 0 && wasRunning) {
          this.state.status = 'error';
          this.state.lastError = `Сервер неожиданно завершился с кодом ${code}. Проверьте AuthKey, порт и лог консоли.`;
          this.pushLog(this.state.lastError, 'error');
        } else {
          this.state.status = 'stopped';
          this.pushLog('Сервер остановлен.', 'system');
        }
        this.emit();
      });

      return { ok: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.state.status = 'error';
      this.state.lastError = `Ошибка запуска сервера: ${msg}`;
      this.pushLog(this.state.lastError, 'error');
      this.emit();
      return { ok: false, error: this.state.lastError };
    }
  }

  public async stop(): Promise<void> {
    if (!this.proc) {
      this.state.status = 'stopped';
      this.state.startedAt = null;
      this.state.players = [];
      this.emit();
      return;
    }

    const proc = this.proc;
    this.pushLog('Остановка сервера...', 'system');
    this.emit();

    return new Promise((resolve) => {
      const timeout = setTimeout(() => {
        try {
          proc.kill('SIGKILL');
        } catch {
          // ignore
        }
        resolve();
      }, 4000);

      proc.once('exit', () => {
        clearTimeout(timeout);
        resolve();
      });

      try {
        proc.stdin.write('exit\n');
      } catch {
        // ignore
      }
      setTimeout(() => {
        if (this.proc === proc) {
          try {
            proc.kill();
          } catch {
            // ignore
          }
        }
      }, 1500);
    });
  }

  public async restart(serverDir: string): Promise<{ ok: boolean; error?: string }> {
    await this.stop();
    return this.start(serverDir);
  }

  public sendCommand(command: string): { ok: boolean; error?: string } {
    const trimmed = command.trim();
    if (!trimmed) return { ok: false, error: 'Пустая команда' };
    if (!this.proc) {
      return { ok: false, error: 'Сервер не запущен' };
    }
    try {
      this.proc.stdin.write(`${trimmed}\n`);
      this.pushLog(`> ${trimmed}`, 'system');
      this.emit();
      return { ok: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return { ok: false, error: `Не удалось отправить команду: ${msg}` };
    }
  }

  public kickPlayer(playerName: string): { ok: boolean; error?: string } {
    const res = this.sendCommand(`kick ${playerName}`);
    if (res.ok) {
      this.state.players = this.state.players.filter((p) => p.name !== playerName);
      this.emit();
    }
    return res;
  }

  public buildPreLaunchCheck(
    serverDir: string,
    config: ServerConfig,
    items: LibraryItem[]
  ): PreLaunchCheck {
    const authKey = (config.AuthKey || '').trim();
    const authKeyOk =
      authKey.length >= 16 && !authKey.includes('пример') && !authKey.includes('YOUR_KEY');

    const mapItem = items.find(
      (i) => i.type === 'map' && i.mapPath && i.mapPath.toLowerCase() === (config.Map || '').toLowerCase()
    );
    const mapOk = Boolean(mapItem);
    const mapName = mapItem ? mapItem.name : config.Map || 'Не выбрана';

    const exeFound = Boolean(this.findServerExecutable(serverDir));

    return {
      authKeyOk,
      authKeyMessage: authKeyOk
        ? 'Сервер может зарегистрироваться'
        : 'Укажите действующий AuthKey в настройках сервера',
      mapOk,
      mapName,
      mapMessage: mapOk
        ? mapName
        : `Карта ${config.Map || '(не указана)'} не найдена в библиотеке`,
      portStatus: 'unchecked',
      portMessage: `Проверьте проброс ${config.Port} (TCP/UDP) на роутере`,
      exeOk: exeFound,
      exeMessage: exeFound
        ? 'BeamMP-Server.exe найден'
        : 'BeamMP-Server.exe не найден в папке сервера',
    };
  }

  public async checkPort(port: number): Promise<{
    status: PreLaunchCheck['portStatus'];
    message: string;
  }> {
    if (!port || port < 1 || port > 65535) {
      return { status: 'error', message: 'Некорректный номер порта (1–65535)' };
    }

    if (this.state.status === 'running') {
      return {
        status: 'open_local',
        message: `Порт ${port} используется вашим запущенным сервером. Для друзей снаружи откройте TCP/UDP ${port} на роутере.`,
      };
    }

    return new Promise((resolve) => {
      const tester = net.createServer();
      tester.once('error', (err: NodeJS.ErrnoException) => {
        if (err.code === 'EADDRINUSE') {
          resolve({
            status: 'in_use',
            message: `Порт ${port} уже занят другой программой на этом ПК`,
          });
        } else {
          resolve({
            status: 'error',
            message: `Ошибка проверки порта ${port}: ${err.message}`,
          });
        }
      });
      tester.once('listening', () => {
        tester.close(() => {
          resolve({
            status: 'open_local',
            message: `Порт ${port} свободен локально. Не забудьте пробросить TCP/UDP ${port} на роутере.`,
          });
        });
      });
      tester.listen(port, '0.0.0.0');
    });
  }

  public async getPublicIp(): Promise<string | null> {
    return new Promise((resolve) => {
      const req = https.get('https://api.ipify.org', { timeout: 3500 }, (res) => {
        let data = '';
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => {
          const ip = data.trim();
          resolve(/^\d{1,3}(\.\d{1,3}){3}$/.test(ip) ? ip : null);
        });
      });
      req.on('error', () => resolve(null));
      req.on('timeout', () => {
        req.destroy();
        resolve(null);
      });
    });
  }
}
