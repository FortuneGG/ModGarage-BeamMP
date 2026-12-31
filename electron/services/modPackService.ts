import fs from 'fs';
import path from 'path';
import archiver from 'archiver';
import { LibraryItem, ModPackOptions, ServerConfig } from '../../shared/types';
import { serializeServerConfigToml } from './tomlService';

export async function buildModPack(params: {
  outputPath: string;
  items: LibraryItem[];
  config: ServerConfig;
  options: ModPackOptions;
  onProgress: (percent: number) => void;
}): Promise<{ outputPath: string; totalBytes: number }> {
  const { outputPath, items, config, options, onProgress } = params;

  const selectedItems = items.filter((item) => {
    if (item.isStandard || item.isGameMod || !item.enabledOnServer) return false;
    if (item.type === 'vehicle') return options.includeVehicles;
    if (item.type === 'map') return options.includeMaps;
    if (item.type === 'mod') return options.includeMods;
    return false;
  });

  const totalInputBytes = selectedItems.reduce((acc, i) => acc + (i.sizeBytes || 0), 0) + 4096;

  return new Promise((resolve, reject) => {
    const output = fs.createWriteStream(outputPath);
    const archive = archiver('zip', { zlib: { level: 1 } }); // Fast level since mods are already zipped

    let settled = false;
    const fail = (err: unknown) => {
      if (settled) return;
      settled = true;
      reject(err instanceof Error ? err : new Error(String(err)));
    };

    output.on('close', () => {
      if (settled) return;
      settled = true;
      onProgress(100);
      resolve({ outputPath, totalBytes: archive.pointer() });
    });

    output.on('error', fail);
    archive.on('error', fail);

    archive.on('progress', (prog) => {
      const processed = prog.fs.processedBytes || 0;
      const pct = Math.min(99, Math.round((processed / Math.max(1, totalInputBytes)) * 100));
      onProgress(pct);
    });

    archive.pipe(output);

    for (const item of selectedItems) {
      if (item.filePath && fs.existsSync(item.filePath)) {
        archive.file(item.filePath, { name: `mods/${item.fileName}` });
      }
    }

    if (options.includeReadme) {
      const readme = [
        `Мод-пак для сервера BeamMP: ${config.Name}`,
        '==================================================',
        '',
        'Как установить:',
        '1. Распакуйте содержимое папки mods/ из этого архива.',
        '2. Скопируйте .zip-файлы в папку модов BeamNG.drive:',
        '   %LOCALAPPDATA%\\BeamNG.drive\\<версия>\\mods\\',
        '   (или просто подключитесь к серверу — BeamMP скачает недостающие моды сам).',
        '',
        `Порт сервера: ${config.Port}`,
        `Активная карта: ${config.Map}`,
        `Включено файлов: ${selectedItems.length}`,
        '',
        'Собрано в ModGarage для BeamMP.',
        'Примечание: AuthKey владельца сервера никогда не включается в этот архив.',
        '',
      ].join('\r\n');
      archive.append(readme, { name: 'README.txt' });
    }

    if (options.includeConfigWithoutKey) {
      // STRICT SECURITY GUARANTEE: AuthKey is ALWAYS stripped!
      const safeToml = serializeServerConfigToml(config, { stripAuthKey: true });
      archive.append(safeToml, { name: 'ServerConfig.toml' });
    }

    onProgress(5);
    archive.finalize().catch(fail);
  });
}
