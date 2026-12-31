import React, { useState } from 'react';
import { Eye, EyeOff, FolderOpen } from 'lucide-react';
import { AppSettings } from '../../shared/types';

interface SetupWizardProps {
  initialSettings: AppSettings;
  initialAuthKey?: string;
  initialPort?: number;
  canClose: boolean;
  onClose: () => void;
  onComplete: (payload: {
    serverDir: string;
    gameDir: string;
    authKey: string;
    port: number;
  }) => Promise<void>;
}

export const SetupWizard: React.FC<SetupWizardProps> = ({
  initialSettings,
  initialAuthKey = '',
  initialPort = 30814,
  canClose,
  onClose,
  onComplete,
}) => {
  const [step, setStep] = useState<1 | 2>(1);
  const [serverDir, setServerDir] = useState(initialSettings.serverDir || '');
  const [gameDir, setGameDir] = useState(initialSettings.gameDir || '');
  const [authKey, setAuthKey] = useState(initialAuthKey);
  const [port, setPort] = useState(initialPort);
  const [showKey, setShowKey] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const pickServerDir = async () => {
    const dir = await window.modGarage.pickFolder('Выберите папку сервера BeamMP');
    if (dir) {
      setServerDir(dir);
      setError('');
    }
  };

  const pickGameDir = async () => {
    const dir = await window.modGarage.pickFolder('Выберите папку игры BeamNG.drive');
    if (dir) setGameDir(dir);
  };

  const handleNext = () => {
    if (!serverDir.trim()) {
      setError('Укажите папку, где находится BeamMP-Server.exe (или пустую папку для сервера).');
      return;
    }
    setError('');
    setStep(2);
  };

  const handleFinish = async () => {
    if (!port || port < 1 || port > 65535) {
      setError('Укажите корректный порт от 1 до 65535 (по умолчанию 30814).');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onComplete({
        serverDir: serverDir.trim(),
        gameDir: gameDir.trim(),
        authKey: authKey.trim(),
        port,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось сохранить настройки');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="wizard-backdrop" role="dialog" aria-modal="true" aria-label="Мастер первого запуска">
      <div className="wizard-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div className="brand" style={{ marginBottom: 0 }}>
            ModGarage <span>для BeamMP</span>
          </div>
          <span style={{ color: 'var(--text-secondary)', fontSize: 13 }}>
            Шаг {step} из 2
          </span>
        </div>

        <div className="step-dots">
          <div className={`step-dot ${step >= 1 ? 'active' : ''}`} />
          <div className={`step-dot ${step >= 2 ? 'active' : ''}`} />
        </div>

        {error && <div className="alert-banner error">{error}</div>}

        {step === 1 ? (
          <>
            <div>
              <h2 style={{ margin: 0, fontSize: 22 }}>Где лежит ваш сервер?</h2>
              <div className="field-hint" style={{ marginTop: 4 }}>
                Укажите папку с BeamMP-Server.exe. Также можно указать корень BeamNG.drive — мы автоматически загрузим стандартные машины и карты.
              </div>
            </div>

            <div className="field-group">
              <b>Папка сервера BeamMP *</b>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  type="text"
                  className="input dark"
                  style={{ flex: 1 }}
                  value={serverDir}
                  placeholder="Например, C:\BeamMP-Server"
                  onChange={(e) => setServerDir(e.target.value)}
                />
                <button type="button" className="btn btn-secondary" onClick={pickServerDir}>
                  <FolderOpen size={16} />
                  Обзор
                </button>
              </div>
            </div>

            <div className="field-group">
              <b>Папка игры BeamNG.drive (необязательно)</b>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  type="text"
                  className="input dark"
                  style={{ flex: 1 }}
                  value={gameDir}
                  placeholder="C:\Program Files (x86)\Steam\steamapps\common\BeamNG.drive"
                  onChange={(e) => setGameDir(e.target.value)}
                />
                <button type="button" className="btn btn-secondary" onClick={pickGameDir}>
                  <FolderOpen size={16} />
                  Обзор
                </button>
              </div>
              <span className="field-hint">
                Нужна для парсинга стандартных машин и карт из корня игры.
              </span>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 8 }}>
              {canClose && (
                <button type="button" className="btn btn-secondary" onClick={onClose}>
                  Закрыть
                </button>
              )}
              <button type="button" className="btn btn-primary" onClick={handleNext}>
                Далее
              </button>
            </div>
          </>
        ) : (
          <>
            <div>
              <h2 style={{ margin: 0, fontSize: 22 }}>Ключ доступа и порт</h2>
              <div className="field-hint" style={{ marginTop: 4 }}>
                Ключ нужен для регистрации сервера в BeamMP. Его можно изменить позже в настройках.
              </div>
            </div>

            <div className="field-group">
              <b>AuthKey</b>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  type={showKey ? 'text' : 'password'}
                  className="input dark"
                  style={{ flex: 1 }}
                  value={authKey}
                  placeholder="Вставьте AuthKey (можно оставить пустым и добавить позже)"
                  onChange={(e) => setAuthKey(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ padding: '0 12px' }}
                  onClick={() => setShowKey((s) => !s)}
                >
                  {showKey ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              <span className="field-hint">
                Получить бесплатно на{' '}
                <a
                  href="#keymaster"
                  onClick={(e) => {
                    e.preventDefault();
                    window.modGarage.openExternal('https://keymaster.beammp.com/');
                  }}
                >
                  keymaster.beammp.com
                </a>
              </span>
            </div>

            <label className="field-group">
              <b>Порт сервера</b>
              <input
                type="number"
                className="input dark"
                value={port}
                min={1}
                max={65535}
                onChange={(e) => setPort(parseInt(e.target.value, 10) || 30814)}
              />
              <span className="field-hint">
                Стандартный порт BeamMP — 30814 (TCP и UDP).
              </span>
            </label>

            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, marginTop: 8 }}>
              <button type="button" className="btn btn-secondary" onClick={() => setStep(1)}>
                Назад
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleFinish}
                disabled={saving}
              >
                {saving ? 'Сохранение...' : 'Завершить настройку'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
