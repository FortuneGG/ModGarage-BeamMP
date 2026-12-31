import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AppSettings,
  BackupEntry,
  LibraryItem,
  PreLaunchCheck,
  ServerConfig,
  ServerRuntimeState,
} from '../shared/types';
import { Sidebar, ScreenId } from './components/Sidebar';
import { PendingFooter } from './components/PendingFooter';
import { ToastMessage, ToastStack } from './components/Toast';
import { SetupWizard } from './components/SetupWizard';
import { LibraryScreen } from './screens/LibraryScreen';
import { MapsScreen } from './screens/MapsScreen';
import { AddFilesScreen } from './screens/AddFilesScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { ConsoleScreen } from './screens/ConsoleScreen';
import { ModPackScreen } from './screens/ModPackScreen';
import { GameContentScreen, GameContentTab } from './screens/GameContentScreen';
import { WebCatalogScreen } from './screens/WebCatalogScreen';
import { ModSyncScreen } from './screens/ModSyncScreen';

const EMPTY_CONFIG: ServerConfig = {
  Name: 'Мой сервер BeamMP',
  Description: '',
  MaxPlayers: 8,
  MaxCars: 2,
  AuthKey: '',
  Port: 30814,
  Private: true,
  AllowGuests: false,
  LogChat: true,
  Map: '/levels/west_coast_usa/info.json',
  ResourceFolder: 'Resources',
  Tags: 'Freeroam',
  Debug: false,
};

const EMPTY_RUNTIME: ServerRuntimeState = {
  status: 'stopped',
  startedAt: null,
  players: [],
  logs: [],
  exeFound: false,
};

const CONFIG_DIFF_KEYS: Array<keyof ServerConfig> = [
  'Name',
  'Description',
  'MaxPlayers',
  'MaxCars',
  'AuthKey',
  'Port',
  'Private',
  'AllowGuests',
  'LogChat',
  'Map',
];

export const App: React.FC = () => {
  const [screen, setScreen] = useState<ScreenId>('vehicles');
  const [gameTab, setGameTab] = useState<GameContentTab>('gameMods');
  const [appSettings, setAppSettings] = useState<AppSettings>({
    serverDir: '',
    gameDir: '',
    setupCompleted: false,
  });
  const [loading, setLoading] = useState(true);
  const [wizardOpen, setWizardOpen] = useState(false);

  const [items, setItems] = useState<LibraryItem[]>([]);
  const [gameDetected, setGameDetected] = useState(false);
  const [backups, setBackups] = useState<BackupEntry[]>([]);

  const [appliedConfig, setAppliedConfig] = useState<ServerConfig>(EMPTY_CONFIG);
  const [draftConfig, setDraftConfig] = useState<ServerConfig>(EMPTY_CONFIG);

  const [appliedEnabledIds, setAppliedEnabledIds] = useState<Set<string>>(new Set());
  const [stagedEnabledIds, setStagedEnabledIds] = useState<Set<string>>(new Set());

  const [runtime, setRuntime] = useState<ServerRuntimeState>(EMPTY_RUNTIME);
  const [preCheck, setPreCheck] = useState<PreLaunchCheck | null>(null);
  const [applying, setApplying] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const notify = useCallback(
    (text: string, kind: 'info' | 'success' | 'error' = 'info') => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev, { id, text, kind }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    []
  );

  const refreshPreCheck = useCallback(async () => {
    const check = await window.modGarage.getPreLaunchCheck();
    setPreCheck(check);
  }, []);

  const refreshAll = useCallback(async () => {
    const [settings, lib, srvState] = await Promise.all([
      window.modGarage.getSettings(),
      window.modGarage.loadLibrary(),
      window.modGarage.getServerState(),
    ]);

    setAppSettings(settings);
    setItems(lib.items);
    setGameDetected(lib.gameDetected);
    setBackups(lib.backups);
    setAppliedConfig(lib.config);
    setDraftConfig(lib.config);

    const enabledSet = new Set(
      lib.items
        .filter((i) => !i.isStandard && !i.isGameMod && i.enabledOnServer)
        .map((i) => i.id)
    );
    setAppliedEnabledIds(enabledSet);
    setStagedEnabledIds(new Set(enabledSet));
    setRuntime(srvState);

    if (!settings.setupCompleted) {
      setWizardOpen(true);
    }

    const check = await window.modGarage.getPreLaunchCheck();
    setPreCheck(check);
    setLoading(false);
  }, []);

  useEffect(() => {
    refreshAll();
    const unsub = window.modGarage.onServerState((nextState) => {
      setRuntime(nextState);
    });
    return unsub;
  }, [refreshAll]);

  // Compute pending changes count
  const pendingCount = useMemo(() => {
    let diff = 0;

    // Mod toggle diffs
    const allIds = new Set([...appliedEnabledIds, ...stagedEnabledIds]);
    for (const id of allIds) {
      if (appliedEnabledIds.has(id) !== stagedEnabledIds.has(id)) {
        diff += 1;
      }
    }

    // Config field diffs
    for (const key of CONFIG_DIFF_KEYS) {
      if (appliedConfig[key] !== draftConfig[key]) {
        diff += 1;
      }
    }

    return diff;
  }, [appliedEnabledIds, stagedEnabledIds, appliedConfig, draftConfig]);

  // Total download size for clients (all custom mods currently staged as enabled)
  const clientDownloadBytes = useMemo(() => {
    return items
      .filter((i) => !i.isStandard && !i.isGameMod && stagedEnabledIds.has(i.id))
      .reduce((acc, i) => acc + (i.sizeBytes || 0), 0);
  }, [items, stagedEnabledIds]);

  const counts = useMemo(
    () => ({
      vehicles: items.filter(
        (i) => i.type === 'vehicle' && !i.isGameMod && (!i.isStandard || i.addedToServer)
      ).length,
      maps: items.filter(
        (i) =>
          i.type === 'map' &&
          !i.isGameMod &&
          (!i.isStandard ||
            i.addedToServer ||
            (i.mapPath && i.mapPath.toLowerCase() === (draftConfig.Map || '').toLowerCase()))
      ).length,
      mods: items.filter((i) => i.type === 'mod' && !i.isStandard && !i.isGameMod).length,
      gameContent: items.filter((i) => i.isStandard || i.isGameMod).length,
    }),
    [items, draftConfig.Map]
  );

  const activeMapName = useMemo(() => {
    const found = items.find(
      (i) =>
        i.type === 'map' &&
        i.mapPath &&
        i.mapPath.toLowerCase() === (draftConfig.Map || '').toLowerCase()
    );
    return found ? found.name : draftConfig.Map || 'Не выбрана';
  }, [items, draftConfig.Map]);

  const handleToggleEnabled = (id: string) => {
    setStagedEnabledIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectMap = (map: LibraryItem) => {
    if (!map.mapPath) return;
    setDraftConfig((prev) => ({ ...prev, Map: map.mapPath! }));

    // If selecting a standard map from game root, also add it to server maps list
    if (map.isStandard && !map.addedToServer) {
      window.modGarage.setGameItemsAdded([map.id], true).then(() => {
        setItems((prev) =>
          prev.map((i) => (i.id === map.id ? { ...i, addedToServer: true } : i))
        );
      });
    }

    // Ensure only the selected mod map (if mod) is enabled on server
    setStagedEnabledIds((prev) => {
      const next = new Set(prev);
      for (const item of items) {
        if (item.type === 'map' && !item.isStandard) {
          next.delete(item.id);
        }
      }
      if (!map.isStandard) {
        next.add(map.id);
      }
      return next;
    });
  };

  const handleToggleGameItem = async (item: LibraryItem, added: boolean) => {
    await window.modGarage.setGameItemsAdded([item.id], added);
    setItems((prev) =>
      prev.map((i) =>
        i.id === item.id
          ? { ...i, addedToServer: added, enabledOnServer: added }
          : i
      )
    );
    notify(
      added
        ? `«${item.name}» добавлена на сервер`
        : `«${item.name}» убрана со списка сервера`,
      added ? 'success' : 'info'
    );
  };

  const handleBulkAddGameItems = async (targetItems: LibraryItem[], added: boolean) => {
    const ids = targetItems.map((i) => i.id);
    if (ids.length === 0) return;
    await window.modGarage.setGameItemsAdded(ids, added);
    const idSet = new Set(ids);
    setItems((prev) =>
      prev.map((i) =>
        idSet.has(i.id)
          ? { ...i, addedToServer: added, enabledOnServer: added }
          : i
      )
    );
    notify(
      added
        ? `Добавлено на сервер: ${ids.length}`
        : `Убрано со списка сервера: ${ids.length}`,
      added ? 'success' : 'info'
    );
  };

  const handleImportGameMod = async (mod: LibraryItem, makeActiveMap = false) => {
    try {
      // If already in server library and user clicked "Сделать активной"
      const existing = items.find(
        (i) =>
          !i.isStandard &&
          !i.isGameMod &&
          i.fileName.toLowerCase() === mod.fileName.toLowerCase()
      );
      const target = existing || (await window.modGarage.importZip(mod.filePath));

      setStagedEnabledIds((prev) => {
        const next = new Set(prev);
        if (makeActiveMap && target.type === 'map') {
          for (const it of items) {
            if (it.type === 'map' && !it.isStandard && !it.isGameMod) {
              next.delete(it.id);
            }
          }
        }
        next.add(target.id);
        return next;
      });

      if (makeActiveMap && target.mapPath) {
        setDraftConfig((prev) => ({ ...prev, Map: target.mapPath! }));
      }

      if (!existing) {
        setItems((prev) => [
          ...prev.map((i) =>
            i.id === mod.id ? { ...i, addedToServer: true } : i
          ),
          target,
        ]);
      }

      notify(
        makeActiveMap
          ? `Карта «${target.name}» добавлена и выбрана активной (нажмите «Применить на сервер»)`
          : `«${target.name}» скопирован в библиотеку сервера (нажмите «Применить на сервер»)`,
        'success'
      );
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Не удалось добавить мод на сервер',
        'error'
      );
    }
  };

  const handlePickGameDir = async () => {
    const dir = await window.modGarage.pickFolder('Выберите корневую папку BeamNG.drive');
    if (dir) {
      await handleChangePaths({ gameDir: dir });
    }
  };

  const handlePickGameModsDir = async () => {
    const dir = await window.modGarage.pickFolder('Выберите отдельную папку с модами BeamNG.drive');
    if (dir) {
      await handleChangePaths({ gameModsDir: dir });
    }
  };

  const handleDeleteItem = async (item: LibraryItem) => {
    const ok = window.confirm(
      `Удалить «${item.name}» (${item.fileName}) из библиотеки и с сервера?`
    );
    if (!ok) return;

    await window.modGarage.deleteLibraryItem(item.id);
    setStagedEnabledIds((prev) => {
      const next = new Set(prev);
      next.delete(item.id);
      return next;
    });
    notify(`Файл «${item.name}» удалён из библиотеки`, 'info');
    await refreshAll();
  };

  const handleCancelChanges = () => {
    setDraftConfig(appliedConfig);
    setStagedEnabledIds(new Set(appliedEnabledIds));
    notify('Неприменённые изменения отменены', 'info');
  };

  const handleApplyChanges = async () => {
    setApplying(true);
    try {
      const res = await window.modGarage.applyChanges({
        enabledIds: Array.from(stagedEnabledIds),
        config: draftConfig,
        restartIfRunning: true,
      });

      if (res.success) {
        notify(
          res.restarted
            ? 'Изменения применены, резервная копия создана, сервер перезапущен'
            : 'Изменения применены и сохранены в ServerConfig.toml (создана резервная копия)',
          'success'
        );
        await refreshAll();
      } else {
        notify(res.error || 'Не удалось применить изменения', 'error');
      }
    } finally {
      setApplying(false);
    }
  };

  const handleImported = async (item: LibraryItem, replaced: boolean) => {
    notify(
      replaced
        ? `Файл «${item.name}» успешно заменён`
        : `«${item.name}» добавлен в библиотеку`,
      'success'
    );
    const lib = await window.modGarage.loadLibrary();
    setItems(lib.items);
    setGameDetected(lib.gameDetected);
  };

  const handleChangePaths = async (patch: Partial<AppSettings>) => {
    const next = { ...appSettings, ...patch };
    await window.modGarage.saveSettings(next);
    notify('Путь обновлён, библиотека пересканирована', 'success');
    await refreshAll();
  };

  const handleRestoreBackup = async (backupPath: string) => {
    const ok = window.confirm('Восстановить ServerConfig.toml из этой резервной копии?');
    if (!ok) return;
    try {
      await window.modGarage.restoreBackup(backupPath);
      notify('Настройки восстановлены из резервной копии', 'success');
      await refreshAll();
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Не удалось восстановить копию',
        'error'
      );
    }
  };

  const handleWizardComplete = async (payload: {
    serverDir: string;
    gameDir: string;
    authKey: string;
    port: number;
  }) => {
    await window.modGarage.completeSetup(payload);
    setWizardOpen(false);
    notify('Настройка завершена! Библиотека загружена.', 'success');
    await refreshAll();
  };

  const handleCopyAddress = async () => {
    const addr = await window.modGarage.getServerAddress(appliedConfig.Port);
    try {
      await navigator.clipboard.writeText(addr);
      notify(`Адрес скопирован: ${addr}`, 'success');
    } catch {
      notify(`Адрес сервера: ${addr}`, 'info');
    }
  };

  const handleLaunchBeamMP = async () => {
    const res = await window.modGarage.launchBeamMP();
    if (res.canceled) return;
    if (res.ok) {
      notify('BeamMP запускается!', 'success');
      if (res.exePath && res.exePath !== appSettings.beammpLauncherPath) {
        setAppSettings((prev) => ({ ...prev, beammpLauncherPath: res.exePath }));
      }
    } else {
      notify(res.error || 'Не удалось запустить BeamMP', 'error');
    }
  };

  const handleCheckPort = async () => {
    const res = await window.modGarage.checkPort(appliedConfig.Port);
    setPreCheck((prev) =>
      prev
        ? { ...prev, portStatus: res.status, portMessage: res.message }
        : prev
    );
  };

  if (loading) {
    return (
      <div
        style={{
          height: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'var(--bg-main)',
          color: 'var(--text-secondary)',
        }}
      >
        Загрузка ModGarage...
      </div>
    );
  }

  return (
    <div className="app-shell">
      <ToastStack
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />

      {wizardOpen && (
        <SetupWizard
          initialSettings={appSettings}
          initialAuthKey={appliedConfig.AuthKey}
          initialPort={appliedConfig.Port}
          canClose={appSettings.setupCompleted}
          onClose={() => setWizardOpen(false)}
          onComplete={handleWizardComplete}
        />
      )}

      <Sidebar
        activeScreen={screen}
        onNavigate={(next) => {
          setScreen(next);
          if (next === 'console') refreshPreCheck();
        }}
        counts={counts}
        serverConfig={draftConfig}
        runtime={runtime}
        activeMapName={activeMapName}
        onLaunchBeamMP={handleLaunchBeamMP}
      />

      <main className="main-area">
        <div className="page-scroll">
          {screen === 'vehicles' && (
            <LibraryScreen
              mode="vehicle"
              items={items}
              stagedEnabledIds={stagedEnabledIds}
              onToggleEnabled={handleToggleEnabled}
              onDeleteItem={handleDeleteItem}
              onRemoveGameItem={(item) => handleToggleGameItem(item, false)}
              onGoAdd={() => setScreen('add')}
              onGoGameContent={() => {
                setGameTab('vehicles');
                setScreen('game');
              }}
            />
          )}

          {screen === 'mods' && (
            <LibraryScreen
              mode="mod"
              items={items}
              stagedEnabledIds={stagedEnabledIds}
              onToggleEnabled={handleToggleEnabled}
              onDeleteItem={handleDeleteItem}
              onRemoveGameItem={(item) => handleToggleGameItem(item, false)}
              onGoAdd={() => setScreen('add')}
              onGoGameContent={() => {
                setGameTab('vehicles');
                setScreen('game');
              }}
            />
          )}

          {screen === 'maps' && (
            <MapsScreen
              items={items}
              activeMapPath={draftConfig.Map}
              onSelectMap={handleSelectMap}
              onDeleteMap={handleDeleteItem}
              onRemoveGameMap={(map) => handleToggleGameItem(map, false)}
              onGoAdd={() => setScreen('add')}
              onGoGameMaps={() => {
                setGameTab('maps');
                setScreen('game');
              }}
              onGoGameModMaps={() => {
                setGameTab('gameModMaps');
                setScreen('game');
              }}
            />
          )}

          {screen === 'game' && (
            <GameContentScreen
              key={gameTab}
              initialTab={gameTab}
              items={items}
              gameDir={appSettings.gameDir}
              gameModsDir={appSettings.gameModsDir || ''}
              gameDetected={gameDetected}
              activeMapPath={draftConfig.Map}
              onToggleGameItem={handleToggleGameItem}
              onBulkAddGameItems={handleBulkAddGameItems}
              onImportGameMod={handleImportGameMod}
              onSelectMap={handleSelectMap}
              onPickGameDir={handlePickGameDir}
              onPickGameModsDir={handlePickGameModsDir}
              onRescan={refreshAll}
            />
          )}

          {screen === 'add' && (
            <AddFilesScreen
              onImported={handleImported}
              onNotify={notify}
            />
          )}

          {screen === 'catalog' && (
            <WebCatalogScreen
              onModAutoImported={async (name) => {
                notify(
                  `Мод «${name}» скачан и добавлен в библиотеку сервера!`,
                  'success'
                );
                await refreshAll();
              }}
              onNotify={notify}
            />
          )}

          {screen === 'sync' && (
            <ModSyncScreen
              onNotify={notify}
              onLaunchBeamMP={handleLaunchBeamMP}
            />
          )}

          {screen === 'settings' && (
            <SettingsScreen
              config={draftConfig}
              appSettings={appSettings}
              backups={backups}
              onChangeConfig={(patch) =>
                setDraftConfig((prev) => ({ ...prev, ...patch }))
              }
              onChangePaths={handleChangePaths}
              onRestoreBackup={handleRestoreBackup}
              onOpenWizard={() => setWizardOpen(true)}
            />
          )}

          {screen === 'console' && (
            <ConsoleScreen
              config={appliedConfig}
              runtime={runtime}
              preCheck={preCheck}
              onStart={async () => {
                const res = await window.modGarage.startServer();
                if (!res.ok) {
                  notify(res.error || 'Не удалось запустить сервер', 'error');
                }
              }}
              onStop={async () => {
                await window.modGarage.stopServer();
                notify('Сервер остановлен', 'info');
              }}
              onRestart={async () => {
                const res = await window.modGarage.restartServer();
                if (res.ok) notify('Сервер перезапущен', 'success');
                else notify(res.error || 'Ошибка перезапуска', 'error');
              }}
              onSendCommand={async (cmd) => {
                const res = await window.modGarage.sendServerCommand(cmd);
                if (!res.ok) notify(res.error || 'Ошибка отправки команды', 'error');
              }}
              onKickPlayer={async (name) => {
                const res = await window.modGarage.kickPlayer(name);
                if (res.ok) notify(`Игрок ${name} удалён с сервера`, 'info');
                else notify(res.error || 'Не удалось выгнать игрока', 'error');
              }}
              onCheckPort={handleCheckPort}
              onCopyAddress={handleCopyAddress}
              onLaunchBeamMP={handleLaunchBeamMP}
            />
          )}

          {screen === 'pack' && (
            <ModPackScreen
              items={items}
              config={appliedConfig}
              onNotify={notify}
            />
          )}
        </div>

        <PendingFooter
          pendingCount={pendingCount}
          clientDownloadBytes={clientDownloadBytes}
          serverRunning={runtime.status === 'running'}
          applying={applying}
          showPackLink={screen !== 'pack'}
          onOpenPack={() => setScreen('pack')}
          onCancel={handleCancelChanges}
          onApply={handleApplyChanges}
        />
      </main>
    </div>
  );
};

export default App;
