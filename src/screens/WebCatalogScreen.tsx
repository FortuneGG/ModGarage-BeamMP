import React, { useCallback, useEffect, useState } from 'react';
import {
  Download,
  ExternalLink,
  Globe,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import {
  ModCatalogSite,
  RemoteDownloadProgress,
  RemoteModDetails,
  RemoteModItem,
} from '../../shared/types';
import { formatModTypeRu } from '../utils/format';

interface WebCatalogScreenProps {
  onModAutoImported: (name: string) => Promise<void>;
  onNotify: (text: string, kind: 'info' | 'success' | 'error') => void;
}

export const WebCatalogScreen: React.FC<WebCatalogScreenProps> = ({
  onModAutoImported,
  onNotify,
}) => {
  const [sites, setSites] = useState<ModCatalogSite[]>([]);
  const [activeSiteId, setActiveSiteId] = useState<string>('gtmods-beamng');
  const [category, setCategory] = useState<'all' | 'vehicle' | 'map'>('all');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');

  const [items, setItems] = useState<RemoteModItem[]>([]);
  const [hasNextPage, setHasNextPage] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Add site form
  const [showAddSite, setShowAddSite] = useState(false);
  const [newName, setNewName] = useState('');
  const [newBaseUrl, setNewBaseUrl] = useState('');
  const [newCarsUrl, setNewCarsUrl] = useState('');
  const [newMapsUrl, setNewMapsUrl] = useState('');

  // Selected mod detail modal
  const [selectedMod, setSelectedMod] = useState<RemoteModItem | null>(null);
  const [modDetails, setModDetails] = useState<RemoteModDetails | null>(null);
  const [loadingDetails, setLoadingDetails] = useState(false);

  // Active download progress
  const [downloadProg, setDownloadProg] = useState<RemoteDownloadProgress | null>(null);

  useEffect(() => {
    window.modGarage.getCatalogSites().then((list) => {
      setSites(list);
      if (list.length > 0) {
        setActiveSiteId((prev) =>
          list.some((s) => s.id === prev) ? prev : list[0].id
        );
      }
    });

    const unsub = window.modGarage.onDownloadProgress((prog) => {
      setDownloadProg(prog);
      if (prog.status === 'done' && prog.importedName) {
        onModAutoImported(prog.importedName);
      } else if (prog.status === 'error' && prog.error) {
        onNotify(prog.error, 'error');
      }
    });
    return unsub;
  }, [onModAutoImported, onNotify]);

  const loadPage = useCallback(
    async (
      siteId: string,
      cat: 'all' | 'vehicle' | 'map',
      pageNum: number,
      q: string
    ) => {
      if (!siteId) return;
      setLoading(true);
      setError('');
      try {
        const res = await window.modGarage.fetchCatalogPage({
          siteId,
          category: cat,
          page: pageNum,
          search: q,
        });
        if (res.ok) {
          setItems(res.items);
          setHasNextPage(res.hasNextPage);
        } else {
          setItems([]);
          setError(res.error || 'Не удалось загрузить каталог');
        }
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (sites.length > 0 && activeSiteId) {
      loadPage(activeSiteId, category, page, search);
    }
  }, [sites.length, activeSiteId, category, page, loadPage]);

  const handleAddSite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBaseUrl.trim()) {
      onNotify('Укажите URL сайта для парсинга', 'error');
      return;
    }
    const updated = await window.modGarage.addCatalogSite({
      name: newName.trim(),
      baseUrl: newBaseUrl.trim(),
      carsUrl: newCarsUrl.trim() || undefined,
      mapsUrl: newMapsUrl.trim() || undefined,
    });
    setSites(updated);
    const created = updated[updated.length - 1];
    if (created) {
      setActiveSiteId(created.id);
      setPage(1);
    }
    setNewName('');
    setNewBaseUrl('');
    setNewCarsUrl('');
    setNewMapsUrl('');
    setShowAddSite(false);
    onNotify('Сайт добавлен в список парсинга', 'success');
  };

  const handleRemoveSite = async (site: ModCatalogSite) => {
    if (site.isDefault) return;
    const ok = window.confirm(`Удалить сайт «${site.name}» из списка?`);
    if (!ok) return;
    const updated = await window.modGarage.removeCatalogSite(site.id);
    setSites(updated);
    if (activeSiteId === site.id && updated.length > 0) {
      setActiveSiteId(updated[0].id);
      setPage(1);
    }
  };

  const handleOpenMod = async (mod: RemoteModItem) => {
    setSelectedMod(mod);
    setModDetails(null);
    setLoadingDetails(true);
    try {
      const res = await window.modGarage.getRemoteModDetails(mod.url);
      if (res.ok && res.details) {
        setModDetails(res.details);
      } else {
        onNotify(res.error || 'Не удалось получить ссылки для скачивания', 'error');
      }
    } finally {
      setLoadingDetails(false);
    }
  };

  const handleDownloadLink = async (url: string, isDirectZip: boolean) => {
    const res = await window.modGarage.downloadRemoteLink(url, isDirectZip);
    if (!res.ok && res.error) {
      onNotify(res.error, 'error');
    } else if (res.openedWindow) {
      onNotify(
        'Открыто окно скачивания — нажмите «Скачать» на странице, и .zip сам добавится на сервер',
        'info'
      );
    }
  };

  return (
    <>
      <div className="page-header">
        <div className="page-header-text">
          <h1 className="page-title">Скачать моды</h1>
          <div className="page-subtitle">
            Парсинг машин, карт и модов с сайтов с автодобавлением в библиотеку
          </div>
        </div>

        <button
          type="button"
          className="btn btn-primary"
          onClick={() => setShowAddSite((s) => !s)}
        >
          <Plus size={16} />
          Добавить сайт
        </button>

        <button
          type="button"
          className="btn btn-secondary"
          disabled={loading}
          onClick={() => loadPage(activeSiteId, category, page, search)}
        >
          <RefreshCw size={16} />
          Обновить
        </button>
      </div>

      {/* Download progress banner */}
      {downloadProg && (
        <div
          className="card"
          style={{
            border: '1px solid var(--accent)',
            padding: '14px 18px',
            gap: 8,
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 10,
            }}
          >
            <div>
              <b>
                {downloadProg.status === 'downloading'
                  ? `Скачивание: ${downloadProg.fileName} (${downloadProg.percent}%)`
                  : downloadProg.status === 'importing'
                  ? `Импорт в библиотеку сервера: ${downloadProg.fileName}`
                  : downloadProg.status === 'done'
                  ? `Готово! «${downloadProg.importedName || downloadProg.fileName}» добавлен в библиотеку`
                  : `Ошибка загрузки: ${downloadProg.error || downloadProg.fileName}`}
              </b>
            </div>
            {(downloadProg.status === 'done' || downloadProg.status === 'error') && (
              <button
                type="button"
                className="btn btn-secondary"
                style={{ minHeight: 32, padding: '0 10px', fontSize: 12 }}
                onClick={() => setDownloadProg(null)}
              >
                Скрыть
              </button>
            )}
          </div>
          {downloadProg.status !== 'error' && (
            <progress
              className="mg-progress"
              value={downloadProg.percent}
              max={100}
              style={{ width: '100%' }}
            />
          )}
        </div>
      )}

      {/* Add custom site form */}
      {showAddSite && (
        <form className="card" onSubmit={handleAddSite}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <h2 className="card-title">Добавить сайт для парсинга</h2>
            <button
              type="button"
              className="btn btn-danger-ghost"
              onClick={() => setShowAddSite(false)}
            >
              <X size={18} />
            </button>
          </div>

          <div className="two-col-grid">
            <label className="field-group">
              <b>Название сайта</b>
              <input
                type="text"
                className="input dark"
                placeholder="Например, Modland или ModsGaming"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />
            </label>

            <label className="field-group">
              <b>URL раздела всех модов *</b>
              <input
                type="url"
                required
                className="input dark"
                placeholder="https://example.com/beamng-mods/"
                value={newBaseUrl}
                onChange={(e) => setNewBaseUrl(e.target.value)}
              />
            </label>

            <label className="field-group">
              <b>URL раздела машин (необязательно)</b>
              <input
                type="url"
                className="input dark"
                placeholder="https://example.com/beamng-cars/"
                value={newCarsUrl}
                onChange={(e) => setNewCarsUrl(e.target.value)}
              />
            </label>

            <label className="field-group">
              <b>URL раздела карт (необязательно)</b>
              <input
                type="url"
                className="input dark"
                placeholder="https://example.com/beamng-maps/"
                value={newMapsUrl}
                onChange={(e) => setNewMapsUrl(e.target.value)}
              />
            </label>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setShowAddSite(false)}
            >
              Отмена
            </button>
            <button type="submit" className="btn btn-primary">
              Сохранить сайт
            </button>
          </div>
        </form>
      )}

      {/* Site selector */}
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
          {sites.map((site) => (
            <div
              key={site.id}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
            >
              <button
                type="button"
                className={`pill-btn ${activeSiteId === site.id ? 'active' : ''}`}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                onClick={() => {
                  setActiveSiteId(site.id);
                  setPage(1);
                }}
              >
                <Globe size={14} />
                {site.name}
              </button>
              {!site.isDefault && (
                <button
                  type="button"
                  className="btn btn-danger-ghost"
                  style={{ minHeight: 30, padding: '0 6px' }}
                  title="Удалить сайт"
                  onClick={() => handleRemoveSite(site)}
                >
                  <Trash2 size={14} />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Category tabs + search */}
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
            className={`pill-btn ${category === 'all' ? 'active' : ''}`}
            onClick={() => {
              setCategory('all');
              setPage(1);
            }}
          >
            Все моды
          </button>
          <button
            type="button"
            className={`pill-btn ${category === 'vehicle' ? 'active' : ''}`}
            onClick={() => {
              setCategory('vehicle');
              setPage(1);
            }}
          >
            Машины
          </button>
          <button
            type="button"
            className={`pill-btn ${category === 'map' ? 'active' : ''}`}
            onClick={() => {
              setCategory('map');
              setPage(1);
            }}
          >
            Карты
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadPage(activeSiteId, category, page, search);
          }}
          style={{ display: 'flex', gap: 8 }}
        >
          <input
            className="input"
            placeholder="Фильтр на странице..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ width: 220 }}
          />
          <button type="submit" className="btn btn-secondary">
            Найти
          </button>
        </form>
      </div>

      {error && (
        <div className="alert-banner error">
          <div>
            <b>Не удалось загрузить каталог</b>
            <div style={{ marginTop: 4 }}>{error}</div>
          </div>
        </div>
      )}

      {loading ? (
        <div className="card" style={{ alignItems: 'center', padding: 48 }}>
          <div style={{ color: 'var(--text-secondary)' }}>
            Загрузка и парсинг страницы...
          </div>
        </div>
      ) : items.length === 0 ? (
        <div
          className="card"
          style={{ alignItems: 'center', padding: 40, textAlign: 'center' }}
        >
          <b style={{ fontSize: 16 }}>Моды на этой странице не найдены</b>
          <div style={{ color: 'var(--text-secondary)' }}>
            Попробуйте сбросить фильтр, перейти на другую страницу или проверить URL сайта.
          </div>
        </div>
      ) : (
        <div className="maps-grid">
          {items.map((mod) => (
            <div key={mod.id} className="map-card">
              <div className="map-thumb">
                {mod.imageUrl ? (
                  <img
                    src={mod.imageUrl}
                    alt={mod.title}
                    loading="lazy"
                  />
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
                  {formatModTypeRu(mod.type)}
                </span>
              </div>

              <div className="map-card-body">
                <div>
                  <b style={{ fontSize: 15, display: 'block', lineHeight: 1.3 }}>
                    {mod.title}
                  </b>
                  <div
                    style={{
                      color: 'var(--text-secondary)',
                      fontSize: 12,
                      marginTop: 4,
                    }}
                  >
                    {mod.category || mod.date || 'BeamNG.drive'}
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ flex: 1, minHeight: 40 }}
                    onClick={() => handleOpenMod(mod)}
                  >
                    <Download size={15} />
                    Скачать
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ minHeight: 40, padding: '0 12px' }}
                    title="Открыть страницу мода в браузере"
                    onClick={() => window.modGarage.openExternal(mod.url)}
                  >
                    <ExternalLink size={15} />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Pagination */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 12,
          paddingTop: 8,
        }}
      >
        <button
          type="button"
          className="btn btn-secondary"
          disabled={page <= 1 || loading}
          onClick={() => setPage((p) => Math.max(1, p - 1))}
        >
          ← Назад
        </button>
        <span style={{ color: 'var(--text-secondary)' }}>Страница {page}</span>
        <button
          type="button"
          className="btn btn-secondary"
          disabled={!hasNextPage || loading}
          onClick={() => setPage((p) => p + 1)}
        >
          Вперёд →
        </button>
      </div>

      {/* Download modal for selected mod */}
      {selectedMod && (
        <div
          className="wizard-backdrop"
          onClick={() => setSelectedMod(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="wizard-card"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: 560 }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                gap: 12,
              }}
            >
              <div>
                <h2 style={{ margin: 0, fontSize: 20 }}>
                  {modDetails?.title || selectedMod.title}
                </h2>
                <div className="field-hint" style={{ marginTop: 4 }}>
                  {selectedMod.category || formatModTypeRu(selectedMod.type)}
                </div>
              </div>
              <button
                type="button"
                className="btn btn-danger-ghost"
                onClick={() => setSelectedMod(null)}
              >
                <X size={20} />
              </button>
            </div>

            {(modDetails?.imageUrl || selectedMod.imageUrl) && (
              <div
                style={{
                  height: 190,
                  borderRadius: 10,
                  overflow: 'hidden',
                  background: '#11161c',
                }}
              >
                <img
                  src={modDetails?.imageUrl || selectedMod.imageUrl}
                  alt={selectedMod.title}
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
              </div>
            )}

            {loadingDetails ? (
              <div style={{ color: 'var(--text-secondary)', padding: '12px 0' }}>
                Поиск ссылок для скачивания...
              </div>
            ) : modDetails && modDetails.downloadLinks.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div className="field-hint">
                  Нажмите на ссылку — скачанный <code>.zip</code> автоматически
                  попадёт в библиотеку вашего сервера:
                </div>
                {modDetails.downloadLinks.map((dl) => (
                  <button
                    key={dl.url}
                    type="button"
                    className="btn btn-primary"
                    style={{ width: '100%', justifyContent: 'space-between' }}
                    onClick={() => {
                      handleDownloadLink(dl.url, dl.isDirectZip);
                      setSelectedMod(null);
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <Download size={16} />
                      {dl.label}
                    </span>
                    <span style={{ fontSize: 12, opacity: 0.8 }}>
                      {dl.isDirectZip ? 'Прямой .zip' : 'Встроенный загрузчик'}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <div style={{ color: 'var(--text-secondary)' }}>
                Прямые ссылки для скачивания не найдены автоматически. Откройте
                страницу мода в браузере и перетащите скачанный <code>.zip</code> во
                вкладку «Добавить файлы».
              </div>
            )}

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                gap: 10,
                marginTop: 4,
              }}
            >
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => window.modGarage.openExternal(selectedMod.url)}
              >
                <ExternalLink size={15} />
                Открыть на сайте
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setSelectedMod(null)}
              >
                Закрыть
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
