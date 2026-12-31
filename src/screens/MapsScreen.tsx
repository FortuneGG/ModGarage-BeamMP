import React, { useMemo, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import { LibraryItem } from '../../shared/types';
import { formatBytes } from '../utils/format';

interface MapsScreenProps {
  items: LibraryItem[];
  activeMapPath: string;
  onSelectMap: (map: LibraryItem) => void;
  onDeleteMap: (map: LibraryItem) => void;
  onRemoveGameMap: (map: LibraryItem) => Promise<void>;
  onGoAdd: () => void;
  onGoGameMaps: () => void;
  onGoGameModMaps: () => void;
}

export const MapsScreen: React.FC<MapsScreenProps> = ({
  items,
  activeMapPath,
  onSelectMap,
  onDeleteMap,
  onRemoveGameMap,
  onGoAdd,
  onGoGameMaps,
  onGoGameModMaps,
}) => {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();

  // Strictly separated: custom mod maps on server
  const modMaps = useMemo(() => {
    return items
      .filter((i) => i.type === 'map' && !i.isStandard && !i.isGameMod)
      .filter(
        (m) =>
          !q ||
          m.name.toLowerCase().includes(q) ||
          m.fileName.toLowerCase().includes(q)
      )
      .sort((a, b) => {
        const aActive = a.mapPath?.toLowerCase() === activeMapPath.toLowerCase();
        const bActive = b.mapPath?.toLowerCase() === activeMapPath.toLowerCase();
        if (aActive !== bActive) return aActive ? -1 : 1;
        return a.name.localeCompare(b.name, 'ru');
      });
  }, [items, q, activeMapPath]);

  // Strictly separated: standard game maps that were added to server (or currently active)
  const addedGameMaps = useMemo(() => {
    return items
      .filter(
        (i) =>
          i.type === 'map' &&
          i.isStandard &&
          (i.addedToServer ||
            (i.mapPath && i.mapPath.toLowerCase() === activeMapPath.toLowerCase()))
      )
      .filter(
        (m) =>
          !q ||
          m.name.toLowerCase().includes(q) ||
          m.fileName.toLowerCase().includes(q)
      )
      .sort((a, b) => {
        const aActive = a.mapPath?.toLowerCase() === activeMapPath.toLowerCase();
        const bActive = b.mapPath?.toLowerCase() === activeMapPath.toLowerCase();
        if (aActive !== bActive) return aActive ? -1 : 1;
        return a.name.localeCompare(b.name, 'ru');
      });
  }, [items, q, activeMapPath]);

  const renderMapCard = (map: LibraryItem, isMod: boolean) => {
    const isActive =
      Boolean(map.mapPath) &&
      map.mapPath!.toLowerCase() === activeMapPath.toLowerCase();

    return (
      <div key={map.id} className={`map-card ${isActive ? 'active' : ''}`}>
        <div className="map-thumb">
          {map.previewDataUrl ? (
            <img src={map.previewDataUrl} alt={map.name} />
          ) : null}

          {isMod ? (
            <button
              type="button"
              className="btn btn-danger-ghost"
              title="Удалить карту из библиотеки"
              onClick={() => onDeleteMap(map)}
              style={{
                position: 'absolute',
                top: 8,
                right: 8,
                background: 'rgba(26, 33, 42, 0.78)',
                borderRadius: 8,
              }}
            >
              <Trash2 size={16} />
            </button>
          ) : !isActive ? (
            <button
              type="button"
              className="btn btn-danger-ghost"
              title="Убрать из списка карт сервера"
              onClick={() => onRemoveGameMap(map)}
              style={{
                position: 'absolute',
                top: 8,
                right: 8,
                background: 'rgba(26, 33, 42, 0.78)',
                borderRadius: 8,
              }}
            >
              <X size={16} />
            </button>
          ) : null}
        </div>

        <div className="map-card-body">
          <div>
            <b style={{ fontSize: 16 }}>{map.name}</b>
            <div style={{ color: 'var(--text-secondary)', marginTop: 2 }}>
              {isMod
                ? `Мод сервера, ${formatBytes(map.sizeBytes)}`
                : 'Стандартная из корня игры'}
            </div>
          </div>

          <button
            type="button"
            className={`btn ${isActive ? 'btn-primary' : 'btn-secondary'}`}
            style={{ width: '100%' }}
            onClick={() => onSelectMap(map)}
          >
            {isActive ? 'Текущая карта' : 'Выбрать карту'}
          </button>
        </div>
      </div>
    );
  };

  return (
    <>
      <div className="page-header">
        <div className="page-header-text">
          <h1 className="page-title">Карты</h1>
          <div className="page-subtitle">
            На сервере может быть только одна активная карта
          </div>
        </div>

        <input
          className="input"
          aria-label="Поиск"
          placeholder="Поиск по названию"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          style={{ width: 220 }}
        />

        <button
          type="button"
          className="btn btn-secondary"
          onClick={onGoGameModMaps}
        >
          Модовые карты из папки модов
        </button>

        <button
          type="button"
          className="btn btn-secondary"
          onClick={onGoGameMaps}
        >
          Стандартные из игры
        </button>

        <button type="button" className="btn btn-primary" onClick={onGoAdd}>
          Добавить .zip карту
        </button>
      </div>

      {/* SECTION 1: Server Mod Maps (.zip) */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div className="section-header-row">
          <div>
            <h2 className="section-heading">Модовые карты сервера (.zip)</h2>
            <div className="section-sub">
              Пользовательские карты, загруженные на сервер
            </div>
          </div>
          <span className="section-sub">{modMaps.length} шт.</span>
        </div>

        {modMaps.length === 0 ? (
          <div
            className="card"
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
            }}
          >
            <div style={{ color: 'var(--text-secondary)' }}>
              {q
                ? 'Модовых карт по запросу не найдено.'
                : 'Модовые карты ещё не добавлены. Загрузите .zip-архив карты, и она появится в этом разделе.'}
            </div>
            {!q && (
              <button
                type="button"
                className="btn btn-secondary"
                style={{ minHeight: 38 }}
                onClick={onGoAdd}
              >
                Добавить .zip карту
              </button>
            )}
          </div>
        ) : (
          <div className="maps-grid">
            {modMaps.map((m) => renderMapCard(m, true))}
          </div>
        )}
      </div>

      {/* SECTION 2: Standard Game Maps added from BeamNG.drive root */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
          marginTop: 8,
        }}
      >
        <div className="section-header-row">
          <div>
            <h2 className="section-heading">
              Стандартные карты из корня игры
            </h2>
            <div className="section-sub">
              Карты, добавленные вами из раздела «Из игры BeamNG»
            </div>
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ minHeight: 36, padding: '0 12px', fontSize: 13 }}
            onClick={onGoGameMaps}
          >
            + Добавить карту из игры
          </button>
        </div>

        {addedGameMaps.length === 0 ? (
          <div
            className="card"
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
            }}
          >
            <div style={{ color: 'var(--text-secondary)' }}>
              Стандартные карты из игры не добавлены. Нажмите «Добавить карту из игры», чтобы выбрать нужные.
            </div>
            <button
              type="button"
              className="btn btn-outline-accent"
              style={{ minHeight: 38 }}
              onClick={onGoGameMaps}
            >
              Выбрать из корня игры
            </button>
          </div>
        ) : (
          <div className="maps-grid">
            {addedGameMaps.map((m) => renderMapCard(m, false))}
          </div>
        )}
      </div>
    </>
  );
};
