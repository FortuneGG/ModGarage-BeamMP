import React, { useMemo, useState } from 'react';
import { FolderOpen, RefreshCw, Plus, Check } from 'lucide-react';
import { LibraryItem } from '../../shared/types';
import { formatBytes, formatModTypeRu } from '../utils/format';

export type GameContentTab = 'gameMods' | 'gameModMaps' | 'vehicles' | 'maps';

interface GameContentScreenProps {
  initialTab?: GameContentTab;
  items: LibraryItem[];
  gameDir: string;
  gameModsDir: string;
  gameDetected: boolean;
  activeMapPath: string;
  onToggleGameItem: (item: LibraryItem, added: boolean) => Promise<void>;
  onBulkAddGameItems: (items: LibraryItem[], added: boolean) => Promise<void>;
  onImportGameMod: (item: LibraryItem, makeActiveMap?: boolean) => Promise<void>;
  onSelectMap: (map: LibraryItem) => void;
  onPickGameDir: () => Promise<void>;
  onPickGameModsDir: () => Promise<void>;
  onRescan: () => Promise<void>;
}

export const GameContentScreen: React.FC<GameContentScreenProps> = ({
  initialTab = 'gameMods',
  items,
  gameDir,
  gameModsDir,
  gameDetected,
  activeMapPath,
  onToggleGameItem,
  onBulkAddGameItems,
  onImportGameMod,
  onSelectMap,
  onPickGameDir,
  onPickGameModsDir,
  onRescan,
}) => {
  const [tab, setTab] = useState<GameContentTab>(initialTab);
  const [modTypeFilter, setModTypeFilter] = useState<'all' | 'vehicle' | 'map' | 'mod'>('all');
  const [query, setQuery] = useState('');
  const [importingId, setImportingId] = useState<string | null>(null);

  const gameMods = useMemo(
    () =>
      items
        .filter((i) => i.isGameMod)
        .sort((a, b) => a.name.localeCompare(b.name, 'ru')),
    [items]
  );

  const gameModMaps = useMemo(
    () => gameMods.filter((i) => i.type === 'map'),
    [gameMods]
  );

  const filteredGameModMaps = useMemo(() => {
    const qLower = query.trim().toLowerCase();
    if (!qLower) return gameModMaps;
    return gameModMaps.filter(
      (m) =>
        m.name.toLowerCase().includes(qLower) ||
        m.fileName.toLowerCase().includes(qLower) ||
        m.author.toLowerCase().includes(qLower)
    );
  }, [gameModMaps, query]);

  const gameVehicles = useMemo(
    () =>
      items
        .filter((i) => i.isStandard && i.type === 'vehicle')
        .sort((a, b) => a.name.localeCompare(b.name, 'ru')),
    [items]
  );

  const gameMaps = useMemo(
    () =>
      items
        .filter((i) => i.isStandard && i.type === 'map')
        .sort((a, b) => a.name.localeCompare(b.name, 'ru')),
    [items]
  );

  const q = query.trim().toLowerCase();

  const filteredGameMods = useMemo(() => {
    return gameMods.filter((m) => {
      if (modTypeFilter !== 'all' && m.type !== modTypeFilter) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.fileName.toLowerCase().includes(q) ||
        m.author.toLowerCase().includes(q)
      );
    });
  }, [gameMods, modTypeFilter, q]);

  const filteredVehicles = useMemo(() => {
    if (!q) return gameVehicles;
    return gameVehicles.filter(
      (v) =>
        v.name.toLowerCase().includes(q) ||
        v.fileName.toLowerCase().includes(q)
    );
  }, [gameVehicles, q]);

  const filteredMaps = useMemo(() => {
    if (!q) return gameMaps;
    return gameMaps.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.fileName.toLowerCase().includes(q)
    );
  }, [gameMaps, q]);

  const addedVehiclesCount = gameVehicles.filter((v) => v.addedToServer).length;
  const addedMapsCount = gameMaps.filter(
    (m) =>
      m.addedToServer ||
      (m.mapPath && m.mapPath.toLowerCase() === activeMapPath.toLowerCase())
  ).length;

  const currentStdList = tab === 'vehicles' ? filteredVehicles : filteredMaps;
  const allCurrentAdded =
    currentStdList.length > 0 && currentStdList.every((i) => i.addedToServer);

  const handleImportClick = async (mod: LibraryItem, makeActiveMap = false) => {
    setImportingId(mod.id);
    try {
      await onImportGameMod(mod, makeActiveMap);
    } finally {
      setImportingId(null);
    }
  };

  return (
    <>
      <div className="page-header">
        <div className="page-header-text">
          <h1 className="page-title">Из игры BeamNG</h1>
          <div className="page-subtitle">
            {gameDetected
              ? `Игра: ${gameDir}`
              : 'Укажите папку BeamNG.drive для стандартных машин и карт'}
            {gameModsDir ? ` · Папка модов: ${gameModsDir}` : ''}
          </div>
        </div>

        <button type="button" className="btn btn-primary" onClick={onPickGameModsDir}>
          <FolderOpen size={16} />
          {gameModsDir ? 'Сменить папку модов' : 'Указать папку модов'}
        </button>

        <button type="button" className="btn btn-secondary" onClick={onPickGameDir}>
          <FolderOpen size={16} />
          {gameDir ? 'Папка игры' : 'Выбрать папку игры'}
        </button>

        <button type="button" className="btn btn-secondary" onClick={onRescan}>
          <RefreshCw size={16} />
          Обновить
        </button>
      </div>

      {!gameDetected && (
        <div className="alert-banner warn">
          <div>
            <b>Корневая папка BeamNG.drive не подключена</b>
            <div style={{ marginTop: 4 }}>
              Выберите папку игры (обычно{' '}
              <code>C:\Program Files (x86)\Steam\steamapps\common\BeamNG.drive</code>),
              чтобы загрузить стандартные машины, карты и моды из папки <code>mods/</code>.
            </div>
          </div>
        </div>
      )}

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <div className="filter-pills">
          <button
            type="button"
            className={`pill-btn ${tab === 'gameMods' ? 'active' : ''}`}
            onClick={() => setTab('gameMods')}
          >
            Моды из игры ({gameMods.length})
          </button>
          <button
            type="button"
            className={`pill-btn ${tab === 'gameModMaps' ? 'active' : ''}`}
            onClick={() => setTab('gameModMaps')}
          >
            Модовые карты ({gameModMaps.length})
          </button>
          <button
            type="button"
            className={`pill-btn ${tab === 'vehicles' ? 'active' : ''}`}
            onClick={() => setTab('vehicles')}
          >
            Стандартные машины ({gameVehicles.length})
            {addedVehiclesCount > 0 ? ` · +${addedVehiclesCount}` : ''}
          </button>
          <button
            type="button"
            className={`pill-btn ${tab === 'maps' ? 'active' : ''}`}
            onClick={() => setTab('maps')}
          >
            Стандартные карты ({gameMaps.length})
            {addedMapsCount > 0 ? ` · +${addedMapsCount}` : ''}
          </button>
        </div>

        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <input
            className="input"
            aria-label="Поиск по контенту игры"
            placeholder="Поиск по названию"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{ width: 220 }}
          />

          {(tab === 'vehicles' || tab === 'maps') && currentStdList.length > 0 && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => onBulkAddGameItems(currentStdList, !allCurrentAdded)}
            >
              {allCurrentAdded ? 'Убрать все' : 'Добавить все'}
            </button>
          )}
        </div>
      </div>

      {/* TAB 1: Modded vehicles, maps, and mods from BeamNG game root & user mods folder */}
      {tab === 'gameMods' && (
        <>
          <div className="filter-pills">
            <button
              type="button"
              className={`pill-btn ${modTypeFilter === 'all' ? 'active' : ''}`}
              onClick={() => setModTypeFilter('all')}
            >
              Все ({gameMods.length})
            </button>
            <button
              type="button"
              className={`pill-btn ${modTypeFilter === 'vehicle' ? 'active' : ''}`}
              onClick={() => setModTypeFilter('vehicle')}
            >
              Модовые машины ({gameMods.filter((m) => m.type === 'vehicle').length})
            </button>
            <button
              type="button"
              className={`pill-btn ${modTypeFilter === 'map' ? 'active' : ''}`}
              onClick={() => setModTypeFilter('map')}
            >
              Модовые карты ({gameMods.filter((m) => m.type === 'map').length})
            </button>
            <button
              type="button"
              className={`pill-btn ${modTypeFilter === 'mod' ? 'active' : ''}`}
              onClick={() => setModTypeFilter('mod')}
            >
              Другие моды ({gameMods.filter((m) => m.type === 'mod').length})
            </button>
          </div>

          {filteredGameMods.length === 0 ? (
            <div
              className="card"
              style={{ alignItems: 'center', padding: 40, textAlign: 'center' }}
            >
              <b style={{ fontSize: 16 }}>
                {q ? 'Моды по запросу не найдены' : 'Моды в папках BeamNG.drive не найдены'}
              </b>
              <div style={{ color: 'var(--text-secondary)', maxWidth: 480 }}>
                ModGarage ищет .zip-моды в указанной вами отдельной папке модов, в{' '}
                <code>mods/</code> корня BeamNG.drive и в{' '}
                <code>%LOCALAPPDATA%\BeamNG.drive\&lt;версия&gt;\mods</code>.
              </div>
              {!q && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={onPickGameModsDir}
                >
                  <FolderOpen size={16} />
                  Указать папку с модами BeamNG
                </button>
              )}
            </div>
          ) : (
            <div className="list-stack">
              {filteredGameMods.map((mod) => {
                const alreadyAdded = Boolean(mod.addedToServer);
                const busy = importingId === mod.id;

                return (
                  <div key={mod.id} className="library-row">
                    <span className="thumb-vehicle">
                      {mod.previewDataUrl ? (
                        <img src={mod.previewDataUrl} alt={mod.name} />
                      ) : null}
                    </span>

                    <span style={{ flex: 1, minWidth: 180 }}>
                      <b style={{ fontSize: 16 }}>{mod.name}</b>
                      <br />
                      <span style={{ color: 'var(--text-secondary)' }}>
                        {formatModTypeRu(mod.type)} · v{mod.version}, автор {mod.author} ·{' '}
                        {mod.gameModSource || 'BeamNG'}
                      </span>
                    </span>

                    <span
                      style={{
                        color: 'var(--text-secondary)',
                        minWidth: 74,
                        textAlign: 'right',
                      }}
                    >
                      {formatBytes(mod.sizeBytes)}
                    </span>

                    <button
                      type="button"
                      className={`btn ${alreadyAdded ? 'btn-secondary' : 'btn-primary'}`}
                      style={{ minWidth: 185 }}
                      disabled={alreadyAdded || busy}
                      onClick={() => handleImportClick(mod)}
                    >
                      {alreadyAdded ? (
                        <>
                          <Check size={16} />
                          Уже на сервере
                        </>
                      ) : busy ? (
                        'Копирование...'
                      ) : (
                        <>
                          <Plus size={16} />
                          Добавить на сервер
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* TAB 1B: Dedicated Modded Maps from separate mods folder / BeamNG mods */}
      {tab === 'gameModMaps' &&
        (filteredGameModMaps.length === 0 ? (
          <div
            className="card"
            style={{ alignItems: 'center', padding: 40, textAlign: 'center' }}
          >
            <b style={{ fontSize: 16 }}>
              {q
                ? 'Модовые карты по запросу не найдены'
                : 'Модовые карты в папке модов не найдены'}
            </b>
            <div style={{ color: 'var(--text-secondary)', maxWidth: 480 }}>
              Укажите отдельную папку с вашими <code>.zip</code> модами — все архивы с
              картами (<code>levels/...</code>) появятся здесь и их можно будет добавить на
              сервер в один клик.
            </div>
            {!q && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={onPickGameModsDir}
              >
                <FolderOpen size={16} />
                Указать папку с модами
              </button>
            )}
          </div>
        ) : (
          <div className="maps-grid">
            {filteredGameModMaps.map((map) => {
              const alreadyAdded = Boolean(map.addedToServer);
              const isActive =
                Boolean(map.mapPath) &&
                map.mapPath!.toLowerCase() === activeMapPath.toLowerCase();
              const busy = importingId === map.id;

              return (
                <div
                  key={map.id}
                  className={`map-card ${isActive ? 'active' : ''}`}
                >
                  <div className="map-thumb">
                    {map.previewDataUrl ? (
                      <img src={map.previewDataUrl} alt={map.name} />
                    ) : null}
                    <span
                      style={{
                        position: 'absolute',
                        top: 8,
                        left: 8,
                        background: 'rgba(26, 33, 42, 0.86)',
                        color: 'var(--accent)',
                        padding: '3px 8px',
                        borderRadius: 6,
                        fontSize: 12,
                        fontWeight: 600,
                      }}
                    >
                      {map.gameModSource || 'Папка модов'}
                    </span>
                  </div>

                  <div className="map-card-body">
                    <div>
                      <b style={{ fontSize: 16 }}>{map.name}</b>
                      <div
                        style={{
                          color: 'var(--text-secondary)',
                          marginTop: 2,
                          fontSize: 13,
                        }}
                      >
                        Модовая карта · {formatBytes(map.sizeBytes)}
                      </div>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <button
                        type="button"
                        className={`btn ${isActive ? 'btn-primary' : 'btn-primary'}`}
                        style={{ width: '100%' }}
                        disabled={busy || isActive}
                        onClick={() => handleImportClick(map, true)}
                      >
                        {isActive
                          ? 'Текущая карта сервера'
                          : busy
                          ? 'Копирование...'
                          : alreadyAdded
                          ? 'Сделать активной'
                          : 'Добавить и выбрать картой'}
                      </button>

                      {!alreadyAdded && (
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ width: '100%', minHeight: 38, fontSize: 13 }}
                          disabled={busy}
                          onClick={() => handleImportClick(map, false)}
                        >
                          <Plus size={15} />
                          Только добавить в библиотеку
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ))}

      {/* TAB 2: Standard vehicles from content/vehicles */}
      {tab === 'vehicles' &&
        (filteredVehicles.length === 0 ? (
          <div
            className="card"
            style={{ alignItems: 'center', padding: 40, textAlign: 'center' }}
          >
            <b style={{ fontSize: 16 }}>
              {gameDetected
                ? 'Машины по запросу не найдены'
                : 'Стандартные машины ещё не загружены'}
            </b>
            <div style={{ color: 'var(--text-secondary)', maxWidth: 440 }}>
              {gameDetected
                ? 'Попробуйте изменить поисковый запрос.'
                : 'Укажите корневую папку BeamNG.drive, и все машины из content/vehicles появятся здесь.'}
            </div>
            {!gameDetected && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={onPickGameDir}
              >
                Выбрать папку BeamNG.drive
              </button>
            )}
          </div>
        ) : (
          <div className="list-stack">
            {filteredVehicles.map((car) => {
              const isAdded = Boolean(car.addedToServer);
              return (
                <div key={car.id} className="library-row">
                  <span className="thumb-vehicle">
                    {car.previewDataUrl ? (
                      <img src={car.previewDataUrl} alt={car.name} />
                    ) : null}
                  </span>

                  <span style={{ flex: 1, minWidth: 180 }}>
                    <b style={{ fontSize: 16 }}>{car.name}</b>
                    <br />
                    <span style={{ color: 'var(--text-secondary)' }}>
                      Стандартная машина · {car.fileName}
                    </span>
                  </span>

                  <span
                    style={{
                      color: 'var(--text-secondary)',
                      minWidth: 74,
                      textAlign: 'right',
                    }}
                  >
                    {car.sizeBytes > 0 ? formatBytes(car.sizeBytes) : '—'}
                  </span>

                  <button
                    type="button"
                    className={`btn ${isAdded ? 'btn-secondary' : 'btn-primary'}`}
                    style={{ minWidth: 185 }}
                    onClick={() => onToggleGameItem(car, !isAdded)}
                  >
                    {isAdded ? (
                      <>
                        <Check size={16} />
                        Добавлена (убрать)
                      </>
                    ) : (
                      <>
                        <Plus size={16} />
                        Добавить на сервер
                      </>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        ))}

      {/* TAB 3: Standard maps from content/levels */}
      {tab === 'maps' &&
        (filteredMaps.length === 0 ? (
          <div
            className="card"
            style={{ alignItems: 'center', padding: 40, textAlign: 'center' }}
          >
            <b style={{ fontSize: 16 }}>Карты не найдены</b>
            <div style={{ color: 'var(--text-secondary)' }}>
              Попробуйте изменить запрос или укажите папку BeamNG.drive.
            </div>
          </div>
        ) : (
          <div className="maps-grid">
            {filteredMaps.map((map) => {
              const isActive =
                Boolean(map.mapPath) &&
                map.mapPath!.toLowerCase() === activeMapPath.toLowerCase();
              const isAdded = Boolean(map.addedToServer) || isActive;

              return (
                <div key={map.id} className={`map-card ${isActive ? 'active' : ''}`}>
                  <div className="map-thumb">
                    {map.previewDataUrl ? (
                      <img src={map.previewDataUrl} alt={map.name} />
                    ) : null}
                  </div>

                  <div className="map-card-body">
                    <div>
                      <b style={{ fontSize: 16 }}>{map.name}</b>
                      <div style={{ color: 'var(--text-secondary)', marginTop: 2 }}>
                        Стандартная из игры
                        {map.sizeBytes > 0 ? ` · ${formatBytes(map.sizeBytes)}` : ''}
                      </div>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <button
                        type="button"
                        className={`btn ${isActive ? 'btn-primary' : 'btn-secondary'}`}
                        style={{ width: '100%' }}
                        onClick={() => onSelectMap(map)}
                      >
                        {isActive ? 'Текущая карта сервера' : 'Выбрать активной'}
                      </button>

                      {!isActive && (
                        <button
                          type="button"
                          className={`btn ${isAdded ? 'btn-secondary' : 'btn-outline-accent'}`}
                          style={{ width: '100%', minHeight: 38, fontSize: 13 }}
                          onClick={() => onToggleGameItem(map, !isAdded)}
                        >
                          {isAdded ? 'В списке карт (убрать)' : '+ Добавить в карты сервера'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ))}
    </>
  );
};
