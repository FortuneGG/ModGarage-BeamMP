import React, { useState } from 'react';
import { Eye, EyeOff, FolderOpen, RotateCcw } from 'lucide-react';
import { AppSettings, BackupEntry, ServerConfig } from '../../shared/types';

interface SettingsScreenProps {
  config: ServerConfig;
  appSettings: AppSettings;
  backups: BackupEntry[];
  onChangeConfig: (patch: Partial<ServerConfig>) => void;
  onChangePaths: (patch: Partial<AppSettings>) => Promise<void>;
  onRestoreBackup: (backupPath: string) => Promise<void>;
  onOpenWizard: () => void;
}

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  config,
  appSettings,
  backups,
  onChangeConfig,
  onChangePaths,
  onRestoreBackup,
  onOpenWizard,
}) => {
  const [showKey, setShowKey] = useState(false);

  const pickServerDir = async () => {
    const dir = await window.modGarage.pickFolder('Выберите папку сервера BeamMP');
    if (dir) {
      await onChangePaths({ serverDir: dir });
    }
  };

  const pickGameDir = async () => {
    const dir = await window.modGarage.pickFolder('Выберите корневую папку BeamNG.drive');
    if (dir) {
      await onChangePaths({ gameDir: dir });
    }
  };

  const pickGameModsDir = async () => {
    const dir = await window.modGarage.pickFolder('Выберите отдельную папку с модами BeamNG.drive');
    if (dir) {
      await onChangePaths({ gameModsDir: dir });
    }
  };

  const pickLauncherExe = async () => {
    const exe = await window.modGarage.pickExeFile('Выберите BeamMP-Launcher.exe');
    if (exe) {
      await onChangePaths({ beammpLauncherPath: exe });
    }
  };

  return (
    <>
      <div>
        <h1 className="page-title">Настройки сервера</h1>
        <div className="page-subtitle">
          Всё из ServerConfig.toml без ручного редактирования
        </div>
      </div>

      <div className="two-col-grid">
        <section className="card">
          <h2 className="card-title">Основное</h2>

          <label className="field-group">
            <b>Название сервера</b>
            <input
              type="text"
              className="input dark"
              value={config.Name}
              onChange={(e) => onChangeConfig({ Name: e.target.value })}
            />
          </label>

          <label className="field-group">
            <b>Описание</b>
            <input
              type="text"
              className="input dark"
              value={config.Description}
              onChange={(e) => onChangeConfig({ Description: e.target.value })}
            />
          </label>

          <label className="field-group">
            <b>Максимум игроков</b>
            <input
              type="number"
              min={1}
              max={100}
              className="input dark"
              value={config.MaxPlayers}
              onChange={(e) =>
                onChangeConfig({
                  MaxPlayers: Math.max(1, parseInt(e.target.value, 10) || 1),
                })
              }
            />
          </label>

          <label className="field-group">
            <b>Машин на игрока</b>
            <input
              type="number"
              min={1}
              max={20}
              className="input dark"
              value={config.MaxCars}
              onChange={(e) =>
                onChangeConfig({
                  MaxCars: Math.max(1, parseInt(e.target.value, 10) || 1),
                })
              }
            />
          </label>
        </section>

        <section className="card">
          <h2 className="card-title">Подключение</h2>

          <div className="field-group">
            <b>AuthKey</b>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                type={showKey ? 'text' : 'password'}
                className="input dark"
                style={{ flex: 1 }}
                value={config.AuthKey}
                placeholder="Вставьте ключ с BeamMP Keymaster"
                onChange={(e) => onChangeConfig({ AuthKey: e.target.value })}
              />
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowKey((s) => !s)}
                title={showKey ? 'Скрыть ключ' : 'Показать ключ'}
                style={{ padding: '0 12px' }}
              >
                {showKey ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
            <span className="field-hint">
              Ключ выдаётся на{' '}
              <a
                href="#keymaster"
                onClick={(e) => {
                  e.preventDefault();
                  window.modGarage.openExternal('https://keymaster.beammp.com/');
                }}
              >
                BeamMP Keymaster
              </a>
            </span>
          </div>

          <label className="field-group">
            <b>Порт</b>
            <input
              type="number"
              min={1}
              max={65535}
              className="input dark"
              value={config.Port}
              onChange={(e) =>
                onChangeConfig({
                  Port: parseInt(e.target.value, 10) || 30814,
                })
              }
            />
            <span className="field-hint">Откройте его для TCP и UDP</span>
          </label>

          <label className="checkbox-row">
            <input
              type="checkbox"
              className="checkbox-native"
              checked={config.Private}
              onChange={(e) => onChangeConfig({ Private: e.target.checked })}
            />
            <span>
              <b>Приватный сервер</b>
              <br />
              <span className="field-hint">Не показывать в общем списке</span>
            </span>
          </label>

          <label className="checkbox-row">
            <input
              type="checkbox"
              className="checkbox-native"
              checked={config.AllowGuests}
              onChange={(e) => onChangeConfig({ AllowGuests: e.target.checked })}
            />
            <span>
              <b>Пускать гостей</b>
              <br />
              <span className="field-hint">Игроки без аккаунта</span>
            </span>
          </label>

          <label className="checkbox-row">
            <input
              type="checkbox"
              className="checkbox-native"
              checked={config.LogChat}
              onChange={(e) => onChangeConfig({ LogChat: e.target.checked })}
            />
            <span>
              <b>Записывать чат</b>
              <br />
              <span className="field-hint">Сообщения попадают в лог</span>
            </span>
          </label>
        </section>
      </div>

      <div className="two-col-grid">
        <section className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 className="card-title">Папки BeamMP и игры</h2>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ minHeight: 36, padding: '0 12px', fontSize: 13 }}
              onClick={onOpenWizard}
            >
              Мастер настройки
            </button>
          </div>

          <div className="field-group">
            <b>Папка сервера BeamMP</b>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                type="text"
                className="input dark"
                style={{ flex: 1 }}
                value={appSettings.serverDir}
                readOnly
              />
              <button type="button" className="btn btn-secondary" onClick={pickServerDir}>
                <FolderOpen size={16} />
                Выбрать
              </button>
            </div>
          </div>

          <div className="field-group">
            <b>Корневая папка BeamNG.drive</b>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                type="text"
                className="input dark"
                style={{ flex: 1 }}
                value={appSettings.gameDir || ''}
                placeholder="Не указана (парсинг стандартных машин и карт)"
                readOnly
              />
              <button type="button" className="btn btn-secondary" onClick={pickGameDir}>
                <FolderOpen size={16} />
                Выбрать
              </button>
            </div>
            <span className="field-hint">
              Используется для парсинга стандартных машин и карт из content/vehicles и content/levels
            </span>
          </div>

          <div className="field-group">
            <b>Отдельная папка с модами BeamNG.drive</b>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                type="text"
                className="input dark"
                style={{ flex: 1 }}
                value={appSettings.gameModsDir || ''}
                placeholder="Не указана (если ваши моды лежат в отдельной папке)"
                readOnly
              />
              <button type="button" className="btn btn-secondary" onClick={pickGameModsDir}>
                <FolderOpen size={16} />
                Выбрать
              </button>
            </div>
            <span className="field-hint">
              Все .zip-моды из этой папки появятся в разделе «Из игры BeamNG → Моды из игры»
            </span>
          </div>

          <div className="field-group">
            <b>Лаунчер BeamMP (BeamMP-Launcher.exe)</b>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                type="text"
                className="input dark"
                style={{ flex: 1 }}
                value={appSettings.beammpLauncherPath || ''}
                placeholder="Определяется автоматически или укажите вручную"
                readOnly
              />
              <button type="button" className="btn btn-secondary" onClick={pickLauncherExe}>
                <FolderOpen size={16} />
                Выбрать
              </button>
            </div>
          </div>
        </section>

        <section className="card">
          <h2 className="card-title">Резервные копии ServerConfig.toml</h2>
          <div className="field-hint">
            Копия создаётся автоматически перед каждым применением настроек.
          </div>

          {backups.length === 0 ? (
            <div style={{ color: 'var(--text-secondary)', padding: '8px 0' }}>
              Резервных копий пока нет.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 190, overflowY: 'auto' }}>
              {backups.slice(0, 8).map((b) => (
                <div
                  key={b.filePath}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: '8px 12px',
                    background: 'var(--bg-main)',
                    borderRadius: 8,
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 13 }}>{b.fileName}</div>
                    <div style={{ color: 'var(--text-secondary)', fontSize: 12 }}>
                      {new Date(b.createdAt).toLocaleString('ru-RU')}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ minHeight: 34, padding: '0 12px', fontSize: 13 }}
                    onClick={() => onRestoreBackup(b.filePath)}
                  >
                    <RotateCcw size={14} />
                    Восстановить
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </>
  );
};
