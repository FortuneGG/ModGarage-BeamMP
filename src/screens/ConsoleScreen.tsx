import React, { useEffect, useRef, useState } from 'react';
import {
  PreLaunchCheck,
  ServerConfig,
  ServerRuntimeState,
} from '../../shared/types';
import { formatUptime } from '../utils/format';

interface ConsoleScreenProps {
  config: ServerConfig;
  runtime: ServerRuntimeState;
  preCheck: PreLaunchCheck | null;
  onStart: () => Promise<void>;
  onStop: () => Promise<void>;
  onRestart: () => Promise<void>;
  onSendCommand: (cmd: string) => Promise<void>;
  onKickPlayer: (name: string) => Promise<void>;
  onCheckPort: () => Promise<void>;
  onCopyAddress: () => Promise<void>;
  onLaunchBeamMP: () => Promise<void>;
}

export const ConsoleScreen: React.FC<ConsoleScreenProps> = ({
  config,
  runtime,
  preCheck,
  onStart,
  onStop,
  onRestart,
  onSendCommand,
  onKickPlayer,
  onCheckPort,
  onCopyAddress,
  onLaunchBeamMP,
}) => {
  const [command, setCommand] = useState('');
  const [now, setNow] = useState(Date.now());
  const [checkingPort, setCheckingPort] = useState(false);
  const [busy, setBusy] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (runtime.status !== 'running') return;
    const id = setInterval(() => setNow(Date.now()), 10000);
    return () => clearInterval(id);
  }, [runtime.status]);

  useEffect(() => {
    if (logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [runtime.logs.length]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!command.trim()) return;
    const cmd = command.trim();
    setCommand('');
    await onSendCommand(cmd);
  };

  const handlePortCheck = async () => {
    setCheckingPort(true);
    try {
      await onCheckPort();
    } finally {
      setCheckingPort(false);
    }
  };

  const handleAction = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  const isRunning = runtime.status === 'running' || runtime.status === 'starting';

  return (
    <>
      <div>
        <h1 className="page-title">Запуск и консоль</h1>
        <div className="page-subtitle">
          {runtime.status === 'running'
            ? formatUptime(runtime.startedAt, now)
            : runtime.status === 'starting'
            ? 'Сервер запускается...'
            : 'Сервер остановлен'}
        </div>
      </div>

      {runtime.lastError && (
        <div className="alert-banner error" role="alert">
          <div>
            <b>Ошибка запуска сервера</b>
            <div style={{ marginTop: 4 }}>{runtime.lastError}</div>
          </div>
        </div>
      )}

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        {!isRunning ? (
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={() => handleAction(onStart)}
          >
            Запустить сервер
          </button>
        ) : (
          <>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={() => handleAction(onRestart)}
            >
              Перезапустить
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={busy}
              onClick={() => handleAction(onStop)}
            >
              Остановить
            </button>
          </>
        )}

        <button
          type="button"
          className="btn btn-secondary"
          onClick={onCopyAddress}
        >
          Скопировать адрес для друзей
        </button>

        <button
          type="button"
          className="btn btn-outline-accent"
          onClick={onLaunchBeamMP}
        >
          Запустить BeamMP
        </button>
      </div>

      <div className="two-col-grid">
        <section className="card">
          <h2 className="card-title">Проверка перед запуском</h2>

          <div>
            <b
              style={{
                color: preCheck?.authKeyOk
                  ? 'var(--status-info)'
                  : 'var(--status-warn)',
              }}
            >
              {preCheck?.authKeyOk ? '✓ AuthKey указан' : '! AuthKey не указан'}
            </b>
            <div className="field-hint">
              {preCheck?.authKeyMessage || 'Проверьте ключ в настройках'}
            </div>
          </div>

          <div>
            <b
              style={{
                color: preCheck?.mapOk
                  ? 'var(--status-info)'
                  : 'var(--status-warn)',
              }}
            >
              {preCheck?.mapOk ? '✓ Карта найдена' : '! Карта не найдена'}
            </b>
            <div className="field-hint">
              {preCheck?.mapMessage || config.Map}
            </div>
          </div>

          {preCheck && !preCheck.exeOk && (
            <div>
              <b style={{ color: 'var(--status-error)' }}>
                ✕ Файл сервера не найден
              </b>
              <div className="field-hint">{preCheck.exeMessage}</div>
            </div>
          )}

          <div>
            <b
              style={{
                color:
                  preCheck?.portStatus === 'open_local'
                    ? 'var(--status-info)'
                    : preCheck?.portStatus === 'in_use' ||
                      preCheck?.portStatus === 'error'
                    ? 'var(--status-error)'
                    : 'var(--status-warn)',
              }}
            >
              {preCheck?.portStatus === 'open_local'
                ? '✓ Порт проверен локально'
                : preCheck?.portStatus === 'in_use'
                ? '✕ Порт уже занят'
                : '! Порт не проверен снаружи'}
            </b>
            <div className="field-hint">
              {preCheck?.portMessage || `Проверьте проброс ${config.Port} на роутере`}
            </div>
          </div>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={handlePortCheck}
            disabled={checkingPort}
          >
            {checkingPort ? 'Проверка...' : 'Проверить порт'}
          </button>
        </section>

        <section className="card">
          <h2 className="card-title">
            Игроки, {runtime.players.length} из {config.MaxPlayers}
          </h2>

          {runtime.players.length === 0 ? (
            <div style={{ color: 'var(--text-secondary)', padding: '12px 0' }}>
              {isRunning
                ? 'Ожидание подключения игроков...'
                : 'Запустите сервер, чтобы видеть подключённых игроков.'}
            </div>
          ) : (
            runtime.players.map((p) => (
              <div
                key={p.name}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <span>{p.name}</span>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => onKickPlayer(p.name)}
                >
                  Выгнать
                </button>
              </div>
            ))
          )}
        </section>
      </div>

      <section className="card">
        <h2 className="card-title">Консоль</h2>

        <div className="console-log" role="log" ref={logRef}>
          {runtime.logs.length === 0 ? (
            <div style={{ color: 'var(--text-secondary)' }}>
              Лог пуст. Нажмите «Запустить сервер», чтобы увидеть вывод BeamMP-Server.exe.
            </div>
          ) : (
            runtime.logs.map((entry) => (
              <div
                key={entry.id}
                className={
                  entry.level === 'error'
                    ? 'log-line-error'
                    : entry.level === 'warn'
                    ? 'log-line-warn'
                    : entry.level === 'system'
                    ? 'log-line-system'
                    : undefined
                }
              >
                {entry.timestamp} {entry.text}
              </div>
            ))
          )}
        </div>

        <form onSubmit={handleSend} style={{ display: 'flex', gap: 10 }}>
          <input
            aria-label="Команда серверу"
            placeholder="Команда, например help"
            className="input dark"
            style={{ flex: 1 }}
            value={command}
            onChange={(e) => setCommand(e.target.value)}
            disabled={!isRunning}
          />
          <button
            type="submit"
            className="btn btn-secondary"
            disabled={!isRunning || !command.trim()}
          >
            Отправить
          </button>
        </form>
      </section>
    </>
  );
};
