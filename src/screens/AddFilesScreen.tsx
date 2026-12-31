import React, { useCallback, useState } from 'react';
import { LibraryItem, UploadQueueItem } from '../../shared/types';
import { formatModTypeRu } from '../utils/format';

interface AddFilesScreenProps {
  onImported: (item: LibraryItem, replaced: boolean) => void;
  onNotify: (text: string, kind: 'info' | 'success' | 'error') => void;
}

export const AddFilesScreen: React.FC<AddFilesScreenProps> = ({
  onImported,
  onNotify,
}) => {
  const [dragging, setDragging] = useState(false);
  const [queue, setQueue] = useState<UploadQueueItem[]>([]);

  const processFilePaths = useCallback(
    async (paths: string[]) => {
      const zipPaths = paths.filter((p) => p.toLowerCase().endsWith('.zip'));
      const nonZipCount = paths.length - zipPaths.length;
      if (nonZipCount > 0) {
        onNotify(
          `Пропущено файлов не в формате .zip: ${nonZipCount}`,
          'error'
        );
      }

      for (const filePath of zipPaths) {
        const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        const fileName = filePath.split(/[\\/]/).pop() || filePath;

        setQueue((prev) => [
          {
            id,
            sourcePath: filePath,
            fileName,
            sizeBytes: 0,
            status: 'scanning',
            progress: 35,
          },
          ...prev,
        ]);

        const res = await window.modGarage.inspectZip(filePath);
        if (!res.ok || !res.info) {
          setQueue((prev) =>
            prev.map((q) =>
              q.id === id
                ? {
                    ...q,
                    status: 'error',
                    progress: 100,
                    errorMessage:
                      res.error || 'Архив повреждён или не является .zip',
                  }
                : q
            )
          );
          continue;
        }

        if (res.duplicate) {
          setQueue((prev) =>
            prev.map((q) =>
              q.id === id
                ? {
                    ...q,
                    status: 'duplicate',
                    progress: 100,
                    sizeBytes: res.info!.sizeBytes,
                    detectedType: res.info!.type,
                    detectedName: res.info!.name,
                    detectedVersion: res.info!.version,
                    detectedAuthor: res.info!.author,
                    existingId: res.duplicate!.id,
                    existingVersion: res.duplicate!.version,
                  }
                : q
            )
          );
          continue;
        }

        // Automatically import valid non-duplicate archive into library
        setQueue((prev) =>
          prev.map((q) =>
            q.id === id
              ? {
                  ...q,
                  progress: 75,
                  detectedType: res.info!.type,
                  detectedName: res.info!.name,
                }
              : q
          )
        );

        try {
          const imported = await window.modGarage.importZip(filePath);
          setQueue((prev) =>
            prev.map((q) =>
              q.id === id
                ? {
                    ...q,
                    status: 'ready',
                    progress: 100,
                    sizeBytes: imported.sizeBytes,
                    detectedType: imported.type,
                    detectedName: imported.name,
                    detectedVersion: imported.version,
                    detectedAuthor: imported.author,
                    existingId: imported.id,
                  }
                : q
            )
          );
          onImported(imported, false);
        } catch (err) {
          setQueue((prev) =>
            prev.map((q) =>
              q.id === id
                ? {
                    ...q,
                    status: 'error',
                    progress: 100,
                    errorMessage:
                      err instanceof Error
                        ? err.message
                        : 'Не удалось добавить архив в библиотеку',
                  }
                : q
            )
          );
        }
      }
    },
    [onImported, onNotify]
  );

  const handlePickFiles = async () => {
    const paths = await window.modGarage.pickZipFiles();
    if (paths.length > 0) {
      await processFilePaths(paths);
    }
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const files = Array.from(e.dataTransfer.files || []);
    const paths: string[] = [];
    for (const file of files) {
      try {
        const p = window.modGarage.getPathForFile(file);
        if (p) paths.push(p);
      } catch {
        // fallback ignored
      }
    }
    if (paths.length > 0) {
      await processFilePaths(paths);
    }
  };

  const handleReplace = async (item: UploadQueueItem) => {
    if (!item.existingId) return;
    setQueue((prev) =>
      prev.map((q) => (q.id === item.id ? { ...q, status: 'scanning', progress: 65 } : q))
    );
    try {
      const imported = await window.modGarage.importZip(item.sourcePath, item.existingId);
      setQueue((prev) =>
        prev.map((q) =>
          q.id === item.id
            ? {
                ...q,
                status: 'ready',
                progress: 100,
                detectedType: imported.type,
                detectedName: imported.name,
                existingId: imported.id,
              }
            : q
        )
      );
      onImported(imported, true);
    } catch (err) {
      setQueue((prev) =>
        prev.map((q) =>
          q.id === item.id
            ? {
                ...q,
                status: 'error',
                progress: 100,
                errorMessage: err instanceof Error ? err.message : 'Ошибка замены файла',
              }
            : q
        )
      );
    }
  };

  const handleRemoveFromQueue = async (item: UploadQueueItem) => {
    if (item.status === 'ready' && item.existingId) {
      await window.modGarage.deleteLibraryItem(item.existingId);
    }
    setQueue((prev) => prev.filter((q) => q.id !== item.id));
  };

  return (
    <>
      <div className="page-header">
        <div className="page-header-text">
          <h1 className="page-title">Добавить файлы</h1>
          <div className="page-subtitle">
            Тип определится сам: машина, карта или мод
          </div>
        </div>
      </div>

      <div
        className={`dropzone ${dragging ? 'dragging' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
      >
        <b style={{ fontSize: 22 }}>Перетащите .zip сюда</b>
        <span style={{ color: 'var(--text-secondary)' }}>
          Можно сразу несколько архивов
        </span>
        <button type="button" className="btn btn-primary" onClick={handlePickFiles}>
          Выбрать файлы
        </button>
      </div>

      {queue.length > 0 && (
        <div className="list-stack">
          {queue.map((item) => (
            <div
              key={item.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 14,
                padding: '14px 16px',
                background: 'var(--bg-card)',
                borderRadius: 10,
              }}
            >
              <div style={{ flex: 1 }}>
                <b>{item.fileName}</b>

                {item.status === 'scanning' && (
                  <div style={{ color: 'var(--text-secondary)' }}>
                    {item.detectedType
                      ? `${formatModTypeRu(item.detectedType)}, проверка и копирование ${item.progress}%`
                      : `Проверка архива ${item.progress}%`}
                  </div>
                )}

                {item.status === 'ready' && (
                  <div style={{ color: 'var(--status-info)' }}>
                    {formatModTypeRu(item.detectedType || 'mod')}, проверено, добавлено в библиотеку
                  </div>
                )}

                {item.status === 'duplicate' && (
                  <div style={{ color: 'var(--status-warn)' }}>
                    Этот мод уже есть в версии {item.existingVersion || '1.0'}
                    {item.detectedVersion && item.detectedVersion !== item.existingVersion
                      ? ` (в архиве версия ${item.detectedVersion})`
                      : ''}
                  </div>
                )}

                {item.status === 'error' && (
                  <div style={{ color: 'var(--status-error)' }}>
                    {item.errorMessage || 'Не удалось прочитать архив'}
                  </div>
                )}
              </div>

              {item.status === 'scanning' && (
                <progress
                  className="mg-progress"
                  value={item.progress}
                  max={100}
                  aria-label="Проверка архива"
                  style={{ width: 160 }}
                />
              )}

              {item.status === 'duplicate' && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => handleReplace(item)}
                >
                  Заменить
                </button>
              )}

              {(item.status === 'ready' || item.status === 'error') && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => handleRemoveFromQueue(item)}
                >
                  Убрать
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </>
  );
};
