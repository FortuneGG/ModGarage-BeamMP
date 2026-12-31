import React, { useEffect, useMemo, useState } from 'react';
import { LibraryItem, ModPackProgress, ServerConfig } from '../../shared/types';
import { formatBytes, pluralize, slugifyArchiveName } from '../utils/format';

interface ModPackScreenProps {
  items: LibraryItem[];
  config: ServerConfig;
  onNotify: (text: string, kind: 'info' | 'success' | 'error') => void;
}

export const ModPackScreen: React.FC<ModPackScreenProps> = ({
  items,
  config,
  onNotify,
}) => {
  const [includeVehicles, setIncludeVehicles] = useState(true);
  const [includeMaps, setIncludeMaps] = useState(true);
  const [includeMods, setIncludeMods] = useState(true);
  const [includeReadme, setIncludeReadme] = useState(true);
  const [includeConfigWithoutKey, setIncludeConfigWithoutKey] = useState(false);
  const [archiveName, setArchiveName] = useState(() =>
    slugifyArchiveName(config.Name)
  );
  const [progress, setProgress] = useState<ModPackProgress>({
    percent: 0,
    status: 'idle',
  });

  useEffect(() => {
    const unsub = window.modGarage.onModPackProgress((p) => {
      setProgress((prev) => ({ ...prev, percent: p.percent, status: p.status }));
    });
    return unsub;
  }, []);

  const enabledCustom = useMemo(
    () => items.filter((i) => !i.isStandard && !i.isGameMod && i.enabledOnServer),
    [items]
  );

  const vehicles = useMemo(
    () => enabledCustom.filter((i) => i.type === 'vehicle'),
    [enabledCustom]
  );
  const maps = useMemo(
    () => enabledCustom.filter((i) => i.type === 'map'),
    [enabledCustom]
  );
  const mods = useMemo(
    () => enabledCustom.filter((i) => i.type === 'mod'),
    [enabledCustom]
  );

  const vehiclesBytes = vehicles.reduce((acc, i) => acc + i.sizeBytes, 0);
  const mapsBytes = maps.reduce((acc, i) => acc + i.sizeBytes, 0);
  const modsBytes = mods.reduce((acc, i) => acc + i.sizeBytes, 0);

  const totalBytes =
    (includeVehicles ? vehiclesBytes : 0) +
    (includeMaps ? mapsBytes : 0) +
    (includeMods ? modsBytes : 0) +
    (includeReadme ? 2048 : 0) +
    (includeConfigWithoutKey ? 2048 : 0);

  const handleBuild = async () => {
    setProgress({ percent: 2, status: 'building' });
    const res = await window.modGarage.buildModPack({
      includeVehicles,
      includeMaps,
      includeMods,
      includeReadme,
      includeConfigWithoutKey,
      archiveName: archiveName.trim() || 'beammp-modpack.zip',
    });

    if (res.canceled) {
      setProgress({ percent: 0, status: 'idle' });
      return;
    }

    if (res.ok && res.outputPath) {
      setProgress({ percent: 100, status: 'done', outputPath: res.outputPath });
      onNotify('Мод-пак успешно собран!', 'success');
    } else {
      setProgress({
        percent: 0,
        status: 'error',
        error: res.error || 'Не удалось собрать архив',
      });
      onNotify(res.error || 'Не удалось собрать мод-пак', 'error');
    }
  };

  const vehWord = pluralize(vehicles.length, 'штука', 'штуки', 'штук');

  return (
    <>
      <div>
        <h1 className="page-title">Мод-пак для друга</h1>
        <div className="page-subtitle">
          Один .zip со всем, что установлено на вашем сервере
        </div>
      </div>

      <section className="card" style={{ gap: 8 }}>
        <label className="checkbox-row">
          <input
            type="checkbox"
            className="checkbox-native"
            checked={includeVehicles}
            onChange={(e) => setIncludeVehicles(e.target.checked)}
          />
          <span style={{ flex: 1 }}>
            <b>
              Машины, {vehicles.length} {vehWord}
            </b>
          </span>
          <span style={{ color: 'var(--text-secondary)' }}>
            {formatBytes(vehiclesBytes)}
          </span>
        </label>

        <label className="checkbox-row">
          <input
            type="checkbox"
            className="checkbox-native"
            checked={includeMaps}
            onChange={(e) => setIncludeMaps(e.target.checked)}
          />
          <span style={{ flex: 1 }}>
            <b>Карты из модов ({maps.length})</b>
          </span>
          <span style={{ color: 'var(--text-secondary)' }}>
            {formatBytes(mapsBytes)}
          </span>
        </label>

        <label className="checkbox-row">
          <input
            type="checkbox"
            className="checkbox-native"
            checked={includeMods}
            onChange={(e) => setIncludeMods(e.target.checked)}
          />
          <span style={{ flex: 1 }}>
            <b>Остальные моды ({mods.length})</b>
          </span>
          <span style={{ color: 'var(--text-secondary)' }}>
            {formatBytes(modsBytes)}
          </span>
        </label>

        <label className="checkbox-row">
          <input
            type="checkbox"
            className="checkbox-native"
            checked={includeReadme}
            onChange={(e) => setIncludeReadme(e.target.checked)}
          />
          <span style={{ flex: 1 }}>
            <b>Инструкция по установке</b>
          </span>
          <span style={{ color: 'var(--text-secondary)' }}>README.txt</span>
        </label>

        <label className="checkbox-row">
          <input
            type="checkbox"
            className="checkbox-native"
            checked={includeConfigWithoutKey}
            onChange={(e) => setIncludeConfigWithoutKey(e.target.checked)}
          />
          <span style={{ flex: 1 }}>
            <b>Настройки сервера без AuthKey</b>
          </span>
          <span style={{ color: 'var(--text-secondary)' }}>
            ServerConfig.toml
          </span>
        </label>
      </section>

      <section className="card" style={{ gap: 12 }}>
        <label className="field-group">
          <b>Имя архива</b>
          <input
            type="text"
            className="input dark"
            value={archiveName}
            onChange={(e) => setArchiveName(e.target.value)}
          />
        </label>

        <div style={{ color: 'var(--text-secondary)' }}>
          Примерно {formatBytes(totalBytes)}. Ваш AuthKey в архив не попадёт.
        </div>

        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-primary"
            style={{ minHeight: 48, padding: '0 24px', fontSize: 15 }}
            disabled={progress.status === 'building'}
            onClick={handleBuild}
          >
            {progress.status === 'building'
              ? `Сборка... ${progress.percent}%`
              : 'Собрать .zip'}
          </button>

          {progress.status === 'done' && progress.outputPath && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => window.modGarage.showItemInFolder(progress.outputPath!)}
            >
              Показать в папке
            </button>
          )}
        </div>

        <progress
          className="mg-progress"
          value={progress.percent}
          max={100}
          aria-label="Сборка архива"
          style={{ width: '100%' }}
        />

        {progress.status === 'done' && progress.outputPath && (
          <div style={{ color: 'var(--status-info)', fontSize: 13 }}>
            Готово: {progress.outputPath}
          </div>
        )}
      </section>
    </>
  );
};
