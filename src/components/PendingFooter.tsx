import React from 'react';
import { formatBytes, pluralize } from '../utils/format';

interface PendingFooterProps {
  pendingCount: number;
  clientDownloadBytes: number;
  serverRunning: boolean;
  applying: boolean;
  showPackLink: boolean;
  onOpenPack: () => void;
  onCancel: () => void;
  onApply: () => void;
}

export const PendingFooter: React.FC<PendingFooterProps> = ({
  pendingCount,
  clientDownloadBytes,
  serverRunning,
  applying,
  showPackLink,
  onOpenPack,
  onCancel,
  onApply,
}) => {
  if (pendingCount === 0) {
    return (
      <footer className="clean-footer">
        <div style={{ flex: 1, color: 'var(--text-secondary)' }}>
          Все изменения применены · Клиенты скачают{' '}
          <strong style={{ color: 'var(--text-primary)' }}>
            {formatBytes(clientDownloadBytes)}
          </strong>
        </div>
        {showPackLink && (
          <button
            type="button"
            className="btn btn-outline-accent"
            onClick={onOpenPack}
          >
            Собрать мод-пак (.zip)
          </button>
        )}
      </footer>
    );
  }

  const word = pluralize(pendingCount, 'изменение ждёт', 'изменения ждут', 'изменений ждут');

  return (
    <footer className="pending-footer">
      <div style={{ flex: 1, minWidth: 220 }}>
        <b>
          {pendingCount} {word} применения
        </b>
        <div style={{ color: 'var(--text-warm)' }}>
          Клиенты скачают {formatBytes(clientDownloadBytes)}.
          {serverRunning
            ? ' Сервер перезапустится.'
            : ' Настройки сохранятся в ServerConfig.toml.'}
        </div>
      </div>

      {showPackLink && (
        <button
          type="button"
          className="btn btn-outline-accent"
          onClick={onOpenPack}
        >
          Собрать мод-пак (.zip)
        </button>
      )}

      <button
        type="button"
        className="btn btn-secondary"
        onClick={onCancel}
        disabled={applying}
      >
        Отменить
      </button>

      <button
        type="button"
        className="btn btn-primary"
        onClick={onApply}
        disabled={applying}
      >
        {applying ? 'Применение...' : 'Применить на сервер'}
      </button>
    </footer>
  );
};
