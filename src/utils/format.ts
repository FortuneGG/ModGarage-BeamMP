export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 МБ';
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) {
    return `${gb.toFixed(1).replace('.', ',')} ГБ`;
  }
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) {
    return `${Math.round(mb)} МБ`;
  }
  const kb = Math.max(1, Math.round(bytes / 1024));
  return `${kb} КБ`;
}

export function pluralize(
  n: number,
  one: string,
  few: string,
  many: string
): string {
  const abs = Math.abs(n) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) return many;
  if (last > 1 && last < 5) return few;
  if (last === 1) return one;
  return many;
}

export function formatUptime(startedAt: number | null, now = Date.now()): string {
  if (!startedAt) return 'Сервер остановлен';
  const diffSec = Math.max(0, Math.floor((now - startedAt) / 1000));
  const hours = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  if (hours > 0) {
    return `Сервер работает ${hours} ч ${mins} мин`;
  }
  if (mins > 0) {
    return `Сервер работает ${mins} мин`;
  }
  return `Сервер работает ${diffSec} сек`;
}

export function slugifyArchiveName(serverName: string): string {
  const map: Record<string, string> = {
    а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh',
    з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o',
    п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts',
    ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
  };
  const translit = serverName
    .toLowerCase()
    .split('')
    .map((ch) => (ch in map ? map[ch] : ch))
    .join('')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  return `${translit || 'beammp-modpack'}.zip`;
}

export function formatModTypeRu(type: 'vehicle' | 'map' | 'mod'): string {
  if (type === 'vehicle') return 'Машина';
  if (type === 'map') return 'Карта';
  return 'Мод';
}
