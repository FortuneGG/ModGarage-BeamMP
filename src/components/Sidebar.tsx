import React from 'react';
import { ServerConfig, ServerRuntimeState } from '../../shared/types';

export type ScreenId =
  | 'vehicles'
  | 'maps'
  | 'mods'
  | 'add'
  | 'game'
  | 'settings'
  | 'console'
  | 'pack';

interface SidebarProps {
  activeScreen: ScreenId;
  onNavigate: (screen: ScreenId) => void;
  counts: {
    vehicles: number;
    maps: number;
    mods: number;
    gameContent: number;
  };
  serverConfig: ServerConfig;
  runtime: ServerRuntimeState;
  activeMapName: string;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeScreen,
  onNavigate,
  counts,
  serverConfig,
  runtime,
  activeMapName,
}) => {
  const statusColor =
    runtime.status === 'running'
      ? 'var(--status-info)'
      : runtime.status === 'error'
      ? 'var(--status-error)'
      : 'var(--text-secondary)';

  const statusText =
    runtime.status === 'running'
      ? `● Запущен, ${runtime.players.length} из ${serverConfig.MaxPlayers} игроков`
      : runtime.status === 'starting'
      ? '● Запускается...'
      : runtime.status === 'error'
      ? '● Ошибка запуска'
      : '○ Остановлен';

  return (
    <aside className="sidebar">
      <div className="brand">
        ModGarage <span>для BeamMP</span>
      </div>

      <div className="nav-section-label">Библиотека сервера</div>

      <button
        type="button"
        className={`nav-item ${activeScreen === 'vehicles' ? 'active' : ''}`}
        onClick={() => onNavigate('vehicles')}
      >
        <span>Машины</span>
        <span className="nav-badge">{counts.vehicles}</span>
      </button>

      <button
        type="button"
        className={`nav-item ${activeScreen === 'maps' ? 'active' : ''}`}
        onClick={() => onNavigate('maps')}
      >
        <span>Карты</span>
        <span className="nav-badge">{counts.maps}</span>
      </button>

      <button
        type="button"
        className={`nav-item ${activeScreen === 'mods' ? 'active' : ''}`}
        onClick={() => onNavigate('mods')}
      >
        <span>Моды</span>
        <span className="nav-badge">{counts.mods}</span>
      </button>

      <button
        type="button"
        className={`nav-item ${activeScreen === 'add' ? 'active' : ''}`}
        onClick={() => onNavigate('add')}
      >
        <span>Добавить файлы</span>
        <span className="nav-badge">+</span>
      </button>

      <div className="nav-section-label">Корень игры</div>

      <button
        type="button"
        className={`nav-item ${activeScreen === 'game' ? 'active' : ''}`}
        onClick={() => onNavigate('game')}
      >
        <span>Из игры BeamNG</span>
        <span className="nav-badge">{counts.gameContent}</span>
      </button>

      <div className="nav-section-label">Управление</div>

      <button
        type="button"
        className={`nav-item ${activeScreen === 'settings' ? 'active' : ''}`}
        onClick={() => onNavigate('settings')}
      >
        <span>Настройки сервера</span>
      </button>

      <button
        type="button"
        className={`nav-item ${activeScreen === 'console' ? 'active' : ''}`}
        onClick={() => onNavigate('console')}
      >
        <span>Запуск и консоль</span>
      </button>

      <div
        className="sidebar-status-card"
        onClick={() => onNavigate('console')}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') onNavigate('console');
        }}
        title="Перейти к запуску и консоли"
      >
        <b>Сервер «{serverConfig.Name || 'BeamMP'}»</b>
        <span style={{ color: statusColor }}>{statusText}</span>
        <span style={{ color: 'var(--text-secondary)' }}>
          Карта: {activeMapName}
        </span>
      </div>
    </aside>
  );
};
