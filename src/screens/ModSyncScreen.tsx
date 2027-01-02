import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  FolderOpen,
  Play,
  RefreshCw,
  Square,
} from 'lucide-react';
import {
  SyncCheckResult,
  SyncDownloadProgress,
  SyncServerStatus,
} from '../../shared/types';
import { formatBytes } from '../utils/format';

interface ModSyncScreenProps {
  onNotify: (text: string, kind: 'info' | 'success' | 'error') => void;
  onLaunchBeamMP: () => Promise<void>;
}

export const ModSyncScreen: React.FC<ModSyncScreenProps> = ({
  onNotify,
  onLaunchBeamMP,
}) => {
  const [role, setRole] = useState<'host' | 'client'>('host');

  // Host state
  const [port, setPort] = useState(30815);
  const [hostStatus, setHostStatus] = useState<SyncServerStatus>({
    running: false,
    port: 30815,
    shareUrl: '',
    localUrl: '',
    filesCount: 0,
    totalBytes: 0,
  });
  const [hostBusy, setHostBusy] = useState(false);

  // Client state
  const [hostUrl, setHostUrl] = useState('');
  const [targetDir, setTargetDir] = useState('');
  const [checking, setChecking] = useState(false);
  const [checkResult, setCheckResult] = useState<SyncCheckResult | null>(null);
  const [checkError, setCheckError] = useState('');
  const [progress, setProgress] = useState<SyncDownloadProgress>({
    status: 'idle',
    completedFiles: 0,
    totalFiles: 0,
    downloadedBytes: 0,
    totalBytes: 0,
    speedBytesPerSec: 0,
    percent: 0,
  });

  useEffect(() => {
    window.modGarage.getSyncHostStatus().then((st) => {
      setHostStatus(st);
      if (st.port) setPort(st.port);
    });
    window.modGarage.getDefaultClientModsDir().then((dir) => {
      setTargetDir(dir);
    });

    const unsub = window.modGarage.onSyncClientProgress((prog) => {
      setProgress(prog);
      if (prog.status === 'done') {
        onNotify(
          'Все недостающие моды скачаны в mods/multiplayer! Можно заходить в BeamMP.',
          'success'
        );
      } else if (prog.status === 'error' && prog.error) {
        onNotify(prog.error, 'error');
      }
    });
    return unsub;
  }, [onNotify]);

  const handleStartHost = async () => {
    setHostBusy(true);
    try {
      const res = await window.modGarage.startSyncHost(port);
      if (res.ok && res.status) {
        setHostStatus(res.status);
        onNotify(`Синк-сервер запущен на порту ${res.status.port}`, 'success');
      } else {
        onNotify(res.error || 'Не удалось запустить синк-сервер', 'error');
      }
    } finally {
      setHostBusy(false);
    }
  };

  const handleStopHost = async () => {
    setHostBusy(true);
    try {
      const res = await window.modGarage.stopSyncHost();
      setHostStatus(res.status);
      onNotify('Раздача модов остановлена', 'info');
    } finally {
      setHostBusy(false);
    }
  };

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onNotify(`${label} скопирована: ${text}`, 'success');
    } catch {
      onNotify(text, 'info');
    }
  };

  const handlePickTargetDir = async () => {
    const dir = await window.modGarage.pickFolder(
      'Выберите папку mods/multiplayer игры BeamNG.drive'
    );
    if (dir) setTargetDir(dir);
  };

  const handleCheckUpdates = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!hostUrl.trim()) {
      setCheckError('Вставьте ссылку от хоста (например, http://123.45.67.89:30815)');
      return;
    }
    setChecking(true);
    setCheckError('');
    setCheckResult(null);
    setProgress((p) => ({ ...p, status: 'idle', percent: 0 }));

    try {
      const res = await window.modGarage.checkClientSync(hostUrl.trim(), targetDir);
      if (res.ok && res.result) {
        setCheckResult(res.result);
      } else {
        setCheckError(
          res.error || 'Не удалось подключиться к синк-серверу хоста'
        );
      }
    } finally {
      setChecking(false);
    }
  };

  const handleStartDownload = async () => {
    if (!checkResult || checkResult.missingFiles.length === 0) return;
    setProgress({
      status: 'downloading',
      completedFiles: 0,
      totalFiles: checkResult.missingFiles.length,
      downloadedBytes: 0,
      totalBytes: checkResult.missingBytes,
      speedBytesPerSec: 0,
      percent: 1,
    });
    await window.modGarage.downloadClientSync({
      hostUrl: hostUrl.trim(),
      targetDir: checkResult.targetDir,
      files: checkResult.missingFiles,
      concurrency: 3,
    });
    // Refresh check result after done
    const recheck = await window.modGarage.checkClientSync(
      hostUrl.trim(),
      checkResult.targetDir
    );
    if (recheck.ok && recheck.result) {
      setCheckResult(recheck.result);
    }
  };

  const speedMb =
    progress.speedBytesPerSec > 0
      ? `${(progress.speedBytesPerSec / (1024 * 1024)).toFixed(1).replace('.', ',')} МБ/с`
      : '';

  return (
    <>
      <div>
        <h1 className="page-title">Быстрая синхронизация модов</h1>
        <div className="page-subtitle">
          Многопоточная докачка только недостающих .zip прямо в кэш BeamMP-Launcher (Resources) — без медленной загрузки при входе
        </div>
      </div>

      <div className="filter-pills">
        <button
          type="button"
          className={`pill-btn ${role === 'host' ? 'active' : ''}`}
          onClick={() => setRole('host')}
        >
          Я хост (раздать моды)
        </button>
        <button
          type="button"
          className={`pill-btn ${role === 'client' ? 'active' : ''}`}
          onClick={() => setRole('client')}
        >
          Я игрок (докачать моды)
        </button>
      </div>

      {role === 'host' ? (
        <div className="two-col-grid">
          <section className="card">
            <h2 className="card-title">Раздача модов сервера</h2>

            <div style={{ color: 'var(--text-secondary)' }}>
              Запустите встроенный HTTP-сервер — ModGarage сравнит хэши файлов у друзей и отдаст им{' '}
              <strong style={{ color: 'var(--text-primary)' }}>только новые или обновлённые моды</strong> в 3 потока.
            </div>

            <label className="field-group">
              <b>Порт синхронизации (TCP)</b>
              <input
                type="number"
                className="input dark"
                value={port}
                min={1}
                max={65535}
                disabled={hostStatus.running}
                onChange={(e) => setPort(parseInt(e.target.value, 10) || 30815)}
              />
              <span className="field-hint">
                Откройте этот TCP-порт на роутере (или используйте Radmin VPN / Hamachi)
              </span>
            </label>

            <div style={{ display: 'flex', gap: 10 }}>
              {!hostStatus.running ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={hostBusy}
                  onClick={handleStartHost}
                >
                  <Play size={16} />
                  {hostBusy ? 'Запуск...' : 'Запустить раздачу'}
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={hostBusy}
                  onClick={handleStopHost}
                >
                  <Square size={15} />
                  Остановить раздачу
                </button>
              )}
            </div>

            <div className="field-hint">
              Безопасность: раздаются только .zip-файлы из <code>Resources/Client</code>. Ваш{' '}
              <code>AuthKey</code> и настройки сервера никогда не передаются.
            </div>
          </section>

          <section className="card">
            <h2 className="card-title">Статус и ссылка для друзей</h2>

            <div>
              <b
                style={{
                  color: hostStatus.running
                    ? 'var(--status-info)'
                    : 'var(--text-secondary)',
                }}
              >
                {hostStatus.running
                  ? `● Раздача активна (порт ${hostStatus.port})`
                  : '○ Раздача остановлена'}
              </b>
              {hostStatus.running && (
                <>
                  <div className="field-hint" style={{ marginTop: 4 }}>
                    Доступно модов: {hostStatus.filesCount} ({formatBytes(hostStatus.totalBytes)})
                  </div>
                  <div
                    style={{
                      marginTop: 6,
                      fontSize: 13,
                      color:
                        hostStatus.mapIsMod && !hostStatus.mapFoundOnHost
                          ? 'var(--status-error)'
                          : 'var(--status-info)',
                    }}
                  >
                    {hostStatus.mapIsMod
                      ? hostStatus.mapFoundOnHost
                        ? `✓ Модовая карта «${hostStatus.mapName}» включена в раздачу`
                        : `✕ Внимание: карта «${hostStatus.mapName}» не найдена в Resources/Client! Нажмите «Применить на сервер».`
                      : `✓ Карта сервера: ${hostStatus.mapName || 'стандартная'} (стандартная)`}
                  </div>
                </>
              )}
            </div>

            {hostStatus.running && (
              <>
                <div className="field-group">
                  <b>Внешняя ссылка (интернет)</b>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      type="text"
                      className="input dark"
                      style={{ flex: 1 }}
                      value={hostStatus.shareUrl}
                      readOnly
                    />
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => copyText(hostStatus.shareUrl, 'Ссылка')}
                    >
                      <Copy size={15} />
                      Копировать
                    </button>
                  </div>
                </div>

                <div className="field-group">
                  <b>Локальная ссылка (LAN / Radmin VPN)</b>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      type="text"
                      className="input dark"
                      style={{ flex: 1 }}
                      value={hostStatus.localUrl}
                      readOnly
                    />
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => copyText(hostStatus.localUrl, 'Локальная ссылка')}
                    >
                      <Copy size={15} />
                      Копировать
                    </button>
                  </div>
                </div>
              </>
            )}
          </section>
        </div>
      ) : (
        <>
          <form className="card" onSubmit={handleCheckUpdates}>
            <h2 className="card-title">Подключиться к раздаче хоста</h2>

            <div className="field-group">
              <b>Ссылка от хоста</b>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <input
                  type="text"
                  className="input dark"
                  style={{ flex: 1, minWidth: 240 }}
                  placeholder="Например, http://123.45.67.89:30815"
                  value={hostUrl}
                  onChange={(e) => setHostUrl(e.target.value)}
                />
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={checking || progress.status === 'downloading'}
                >
                  <RefreshCw size={16} />
                  {checking ? 'Проверка хэшей...' : 'Проверить моды'}
                </button>
              </div>
            </div>

            <div className="field-group">
              <b>Папка кэша BeamMP-Launcher (Resources)</b>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  type="text"
                  className="input dark"
                  style={{ flex: 1 }}
                  value={targetDir}
                  onChange={(e) => setTargetDir(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={handlePickTargetDir}
                >
                  <FolderOpen size={16} />
                  Изменить
                </button>
              </div>
              <span className="field-hint">
                ModGarage сохраняет файлы в формате кэша BeamMP (<code>имя-хэш.zip</code> + <code>mods.json</code>), поэтому BeamMP мгновенно распознаёт их и не качает заново.
              </span>
            </div>
          </form>

          {checkError && (
            <div className="alert-banner error">
              <div>
                <b>Ошибка подключения</b>
                <div style={{ marginTop: 4 }}>{checkError}</div>
              </div>
            </div>
          )}

          {checkResult && (
            <section className="card">
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 12,
                }}
              >
                <div>
                  <h2 className="card-title">Сервер «{checkResult.serverName}»</h2>
                  <div className="field-hint" style={{ marginTop: 2 }}>
                    Уже есть: {checkResult.alreadyHaveCount} из {checkResult.totalFiles} ·
                    Нужно докачать: {checkResult.missingFiles.length} (
                    {formatBytes(checkResult.missingBytes)})
                  </div>
                </div>

                {checkResult.missingFiles.length > 0 &&
                  progress.status !== 'downloading' && (
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={handleStartDownload}
                    >
                      <Download size={16} />
                      Скачать недостающие ({formatBytes(checkResult.missingBytes)})
                    </button>
                  )}

                  {progress.status === 'downloading' && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => window.modGarage.cancelClientSync()}
                  >
                    Отменить
                  </button>
                )}
              </div>

              {/* Explicit Server Map Check Block */}
              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: 10,
                  background: 'var(--bg-main)',
                  border:
                    checkResult.mapStatus === 'missing_on_host'
                      ? '1px solid rgba(255, 107, 107, 0.5)'
                      : checkResult.mapStatus === 'missing_download'
                      ? '1px solid rgba(255, 200, 87, 0.45)'
                      : '1px solid rgba(127, 212, 255, 0.3)',
                }}
              >
                <div style={{ fontWeight: 700, fontSize: 14 }}>
                  Карта сервера: {checkResult.mapName}
                </div>
                <div
                  style={{
                    marginTop: 4,
                    fontSize: 13,
                    color:
                      checkResult.mapStatus === 'missing_on_host'
                        ? 'var(--status-error)'
                        : checkResult.mapStatus === 'missing_download'
                        ? 'var(--status-warn)'
                        : 'var(--status-info)',
                  }}
                >
                  {checkResult.mapStatus === 'standard' &&
                    '✓ Стандартная карта игры — скачивание не требуется'}
                  {checkResult.mapStatus === 'installed' &&
                    `✓ Модовая карта уже установлена (${checkResult.mapFileName || 'в кэше BeamMP'})`}
                  {checkResult.mapStatus === 'missing_download' &&
                    `! Модовая карта отсутствует — будет скачана первой (${checkResult.mapFileName}${checkResult.mapSizeBytes ? `, ${formatBytes(checkResult.mapSizeBytes)}` : ''})`}
                  {checkResult.mapStatus === 'missing_on_host' &&
                    '✕ Модовая карта не найдена у хоста в Resources/Client! Попросите хоста нажать «Применить на сервер».'}
                </div>
              </div>

              {progress.status === 'downloading' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: 13,
                      color: 'var(--text-secondary)',
                    }}
                  >
                    <span>
                      Скачивание ({progress.completedFiles}/{progress.totalFiles}):{' '}
                      <strong style={{ color: 'var(--text-primary)' }}>
                        {progress.currentFile || '...'}
                      </strong>
                    </span>
                    <span>
                      {formatBytes(progress.downloadedBytes)} /{' '}
                      {formatBytes(progress.totalBytes)}
                      {speedMb ? ` · ${speedMb}` : ''} ({progress.percent}%)
                    </span>
                  </div>
                  <progress
                    className="mg-progress"
                    value={progress.percent}
                    max={100}
                    style={{ width: '100%' }}
                  />
                </div>
              )}

              {checkResult.missingFiles.length === 0 ? (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 12,
                    color: 'var(--status-info)',
                    padding: '8px 0',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <CheckCircle2 size={20} />
                    <b>
                      Все {checkResult.totalFiles} модов уже на месте! Можно сразу заходить на сервер.
                    </b>
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={onLaunchBeamMP}
                  >
                    Запустить BeamMP
                  </button>
                </div>
              ) : (
                <div className="list-stack" style={{ maxHeight: 280, overflowY: 'auto' }}>
                  {checkResult.missingFiles.map((f) => (
                    <div
                      key={f.fileName}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '10px 14px',
                        background: 'var(--bg-main)',
                        borderRadius: 8,
                      }}
                    >
                      <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        {f.isMap && (
                          <span
                            style={{
                              background: 'var(--accent)',
                              color: 'var(--accent-text)',
                              fontSize: 11,
                              fontWeight: 700,
                              padding: '2px 7px',
                              borderRadius: 5,
                            }}
                          >
                            КАРТА
                          </span>
                        )}
                        {f.fileName}
                      </span>
                      <span style={{ color: 'var(--text-secondary)' }}>
                        {formatBytes(f.sizeBytes)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </>
      )}
    </>
  );
};
