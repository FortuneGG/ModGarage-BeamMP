import React, { useMemo, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import { LibraryItem } from '../../shared/types';
import { formatBytes } from '../utils/format';

interface LibraryScreenProps {
  mode: 'vehicle' | 'mod';
  items: LibraryItem[];
  stagedEnabledIds: Set<string>;
  onToggleEnabled: (id: string) => void;
  onDeleteItem: (item: LibraryItem) => void;
  onRemoveGameItem: (item: LibraryItem) => Promise<void>;
  onGoAdd: () => void;
  onGoGameContent: () => void;
}

export const LibraryScreen: React.FC<LibraryScreenProps> = ({
  mode,
  items,
  stagedEnabledIds,
  onToggleEnabled,
  onDeleteItem,
  onRemoveGameItem,
  onGoAdd,
  onGoGameContent,
}) => {
  const [query, setQuery] = useState('');

  const isVehicles = mode === 'vehicle';
  const title = isVehicles ? 'Машины' : 'Моды';
  const addLabel = isVehicles ? 'Добавить .zip' : 'Добавить мод';

  const customItems = useMemo(
    () =>
      items
        .filter((i) => i.type === mode && !i.isStandard && !i.isGameMod)
        .sort((a, b) => a.name.localeCompare(b.name, 'ru')),
    [items, mode]
  );

  // Only standard game vehicles explicitly added by the user to the server
  const addedGameVehicles = useMemo(
    () =>
      isVehicles
        ? items
            .filter((i) => i.type === 'vehicle' && i.isStandard && i.addedToServer)
            .sort((a, b) => a.name.localeCompare(b.name, 'ru'))
        : [],
    [items, isVehicles]
  );

  const enabledCustomCount = useMemo(
    () => customItems.filter((i) => stagedEnabledIds.has(i.id)).length,
    [customItems, stagedEnabledIds]
  );

  const q = query.trim().toLowerCase();

  const filteredCustom = useMemo(() => {
    if (!q) return customItems;
    return customItems.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.author.toLowerCase().includes(q) ||
        item.fileName.toLowerCase().includes(q)
    );
  }, [customItems, q]);

  const filteredAddedGame = useMemo(() => {
    if (!q) return addedGameVehicles;
    return addedGameVehicles.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.fileName.toLowerCase().includes(q)
    );
  }, [addedGameVehicles, q]);

  return (
    <>
      <div className="page-header">
        <div className="page-header-text">
          <h1 className="page-title">{title}</h1>
          <div className="page-subtitle">
            {isVehicles
              ? `Модов сервера: ${customItems.length} (${enabledCustomCount} вкл.) · Из корня игры: ${addedGameVehicles.length}`
              : `${customItems.length} в библиотеке, ${enabledCustomCount} на сервере`}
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

        {isVehicles && (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onGoGameContent}
          >
            Добавить из корня игры
          </button>
        )}

        <button type="button" className="btn btn-primary" onClick={onGoAdd}>
          {addLabel}
        </button>
      </div>

      {/* SECTION 1: Server Mods (.zip) */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="section-header-row">
          <div>
            <h2 className="section-heading">
              {isVehicles ? 'Модовые машины сервера (.zip)' : 'Моды сервера (.zip)'}
            </h2>
            <div className="section-sub">
              Файлы из библиотеки сервера и папки Resources/Client
            </div>
          </div>
          <span className="section-sub">
            {filteredCustom.length} шт.
          </span>
        </div>

        {filteredCustom.length === 0 ? (
          <div
            className="card"
            style={{ alignItems: 'center', padding: 32, textAlign: 'center' }}
          >
            <b style={{ fontSize: 15 }}>
              {q
                ? 'Моды по запросу не найдены'
                : isVehicles
                ? 'На сервере пока нет модовых машин'
                : 'На сервере пока нет модов'}
            </b>
            <div style={{ color: 'var(--text-secondary)', maxWidth: 420 }}>
              {q
                ? 'Попробуйте изменить поисковый запрос.'
                : 'Перетащите .zip-архивы на вкладке «Добавить файлы» — они появятся здесь и не будут смешиваться с контентом из игры.'}
            </div>
            {!q && (
              <button type="button" className="btn btn-primary" onClick={onGoAdd}>
                {addLabel}
              </button>
            )}
          </div>
        ) : (
          <div className="list-stack">
            {filteredCustom.map((item) => {
              const isEnabled = stagedEnabledIds.has(item.id);
              const hasConflict = Boolean(
                item.conflictWith && item.conflictWith.length > 0
              );

              return (
                <div key={item.id} className="library-row">
                  <span className="thumb-vehicle">
                    {item.previewDataUrl ? (
                      <img src={item.previewDataUrl} alt={item.name} />
                    ) : null}
                  </span>

                  <span style={{ flex: 1, minWidth: 180 }}>
                    <b style={{ fontSize: 16 }}>{item.name}</b>
                    <br />
                    <span style={{ color: 'var(--text-secondary)' }}>
                      Версия {item.version}, автор {item.author}
                    </span>{' '}
                    {item.updateAvailableVersion && (
                      <span
                        style={{ color: 'var(--status-warn)', fontWeight: 600 }}
                      >
                        Есть обновление ({item.updateAvailableVersion})
                      </span>
                    )}
                    {hasConflict && (
                      <span
                        style={{ color: 'var(--status-warn)', fontWeight: 600 }}
                      >
                        Конфликт с {item.conflictWith!.join(', ')}
                      </span>
                    )}
                  </span>

                  <span
                    style={{
                      color: 'var(--text-secondary)',
                      minWidth: 74,
                      textAlign: 'right',
                    }}
                  >
                    {item.sizeBytes > 0 ? formatBytes(item.sizeBytes) : '—'}
                  </span>

                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      minWidth: 120,
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="checkbox"
                      className="checkbox-native"
                      checked={isEnabled}
                      onChange={() => onToggleEnabled(item.id)}
                    />
                    На сервере
                  </label>

                  <button
                    type="button"
                    className="btn btn-danger-ghost"
                    title="Удалить из библиотеки"
                    aria-label={`Удалить ${item.name}`}
                    onClick={() => onDeleteItem(item)}
                  >
                    <Trash2 size={17} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* SECTION 2: Added from BeamNG.drive game root (strictly separated) */}
      {isVehicles && (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
            marginTop: 8,
          }}
        >
          <div className="section-header-row">
            <div>
              <h2 className="section-heading">
                Добавленные из корня игры BeamNG.drive
              </h2>
              <div className="section-sub">
                Стандартные машины, выбранные вами в разделе «Из игры BeamNG»
              </div>
            </div>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ minHeight: 36, padding: '0 12px', fontSize: 13 }}
              onClick={onGoGameContent}
            >
              + Выбрать машины из игры
            </button>
          </div>

          {filteredAddedGame.length === 0 ? (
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
                  ? 'Среди добавленных машин из игры ничего не найдено.'
                  : 'Вы ещё не добавили стандартные машины из корня игры. Откройте «Из игры BeamNG», чтобы выбрать нужные.'}
              </div>
              {!q && (
                <button
                  type="button"
                  className="btn btn-outline-accent"
                  style={{ minHeight: 38 }}
                  onClick={onGoGameContent}
                >
                  Открыть «Из игры BeamNG»
                </button>
              )}
            </div>
          ) : (
            <div className="list-stack">
              {filteredAddedGame.map((car) => (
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
                      Стандартная из корня игры · {car.fileName}
                    </span>
                  </span>

                  <span style={{ color: 'var(--status-info)', fontSize: 13, fontWeight: 600 }}>
                    ● В списке сервера
                  </span>

                  <button
                    type="button"
                    className="btn btn-danger-ghost"
                    title="Убрать из списка сервера"
                    aria-label={`Убрать ${car.name}`}
                    onClick={() => onRemoveGameItem(car)}
                  >
                    <X size={17} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
};
