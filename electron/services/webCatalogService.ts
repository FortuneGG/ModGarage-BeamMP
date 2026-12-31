import {
  ModCatalogSite,
  ModType,
  RemoteDownloadLink,
  RemoteModDetails,
  RemoteModItem,
} from '../../shared/types';

export const DEFAULT_MOD_SITES: ModCatalogSite[] = [
  {
    id: 'gtmods-beamng',
    name: 'GTMods.ru',
    baseUrl: 'https://gtmods.ru/beamng-drive-mods/',
    carsUrl: 'https://gtmods.ru/beamng-drive-mods/beamng-drive-cars/',
    mapsUrl: 'https://gtmods.ru/beamng-drive-mods/beamng-drive-maps/',
    isDefault: true,
  },
];

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&laquo;/g, '«')
    .replace(/&raquo;/g, '»')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripTags(html: string): string {
  return decodeHtmlEntities(html.replace(/<[^>]+>/g, ' '));
}

function resolveUrl(href: string, baseUrl: string): string {
  try {
    return new URL(href.trim(), baseUrl).toString();
  } catch {
    return href.trim();
  }
}

function guessModType(url: string, title: string, category: string): ModType {
  const hay = `${url} ${title} ${category}`.toLowerCase();
  if (
    /maps|карт|level|track|трасс|город|остров|полигон/.test(hay) &&
    !/автомобил|машин|cars|truck|грузовик/.test(category.toLowerCase())
  ) {
    return 'map';
  }
  if (
    /cars|vehicle|truck|tractor|bus|moto|автомобил|машин|грузовик|трактор|автобус|мотоцикл|прицеп/.test(
      hay
    )
  ) {
    return 'vehicle';
  }
  return 'mod';
}

function buildPageUrl(baseUrl: string, page: number): string {
  if (page <= 1) return baseUrl;
  const trimmed = baseUrl.replace(/\/+$/, '');
  if (baseUrl.includes('?')) {
    return `${baseUrl}&page=${page}`;
  }
  return `${trimmed}/page/${page}/`;
}

async function fetchHtml(url: string): Promise<string> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'ru-RU,ru;q=0.9,en;q=0.8',
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Сайт вернул ошибку HTTP ${res.status}`);
    }
    return await res.text();
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Превышено время ожидания ответа от сайта');
    }
    throw err instanceof Error ? err : new Error('Не удалось загрузить страницу сайта');
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Parser specialized for DLE-based Russian mod sites like gtmods.ru
 */
function parseDleNewsItems(
  html: string,
  pageUrl: string,
  siteId: string
): RemoteModItem[] {
  const items: RemoteModItem[] = [];
  const blocks = html.split(
    /<div[^>]+class=["'][^"']*\bnews-item\b(?![-_])[^"']*["'][^>]*>/i
  );
  if (blocks.length <= 1) return [];

  for (let i = 1; i < blocks.length; i++) {
    const chunk = blocks[i].slice(0, 2600);

    const titleMatch =
      chunk.match(
        /<a[^>]+class=["'][^"']*news-item-title[^"']*["'][^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i
      ) ||
      chunk.match(
        /<a[^>]+href=["']([^"']+)["'][^>]+class=["'][^"']*news-item-title[^"']*["'][^>]*>([\s\S]*?)<\/a>/i
      );

    if (!titleMatch) continue;
    const url = resolveUrl(titleMatch[1], pageUrl);
    const title = stripTags(titleMatch[2]);
    if (!title || title.length < 2) continue;

    const imgMatch =
      chunk.match(/<img[^>]+(?:data-src|src)=["']([^"']+)["']/i);
    const imageUrl = imgMatch ? resolveUrl(imgMatch[1], pageUrl) : undefined;

    const dateMatch = chunk.match(
      /<div[^>]+class=["'][^"']*news-item-date[^"']*["'][^>]*>([\s\S]*?)<\/div>/i
    );
    const date = dateMatch ? stripTags(dateMatch[1]) : undefined;

    const catMatch = chunk.match(
      /<div[^>]+class=["'][^"']*news-item-text1[^"']*["'][^>]*>([\s\S]*?)<\/div>/i
    );
    const category = catMatch ? stripTags(catMatch[1]) : '';

    items.push({
      id: `${siteId}:${url}`,
      siteId,
      title,
      url,
      imageUrl,
      category,
      date,
      type: guessModType(url, title, category),
    });
  }

  return items;
}

/**
 * Generic fallback parser for any custom mod site added by the user.
 * Looks for <article> cards or <a> tags wrapping images/headings.
 */
function parseGenericModCards(
  html: string,
  pageUrl: string,
  siteId: string
): RemoteModItem[] {
  const seen = new Set<string>();
  const items: RemoteModItem[] = [];
  const origin = new URL(pageUrl).origin;

  // 1. Try <article> blocks first
  const articles = html.match(/<article[\s\S]*?<\/article>/gi) || [];
  for (const art of articles) {
    const linkMatch = art.match(/<a[^>]+href=["']([^"'#]+)["'][^>]*>/i);
    if (!linkMatch) continue;
    const url = resolveUrl(linkMatch[1], pageUrl);
    if (seen.has(url) || !url.startsWith(origin)) continue;

    const headingMatch =
      art.match(/<h[1-4][^>]*>([\s\S]*?)<\/h[1-4]>/i) ||
      art.match(/<a[^>]+title=["']([^"']+)["']/i);
    const imgMatch = art.match(/<img[^>]+(?:data-src|src)=["']([^"']+)["']/i);
    const altMatch = art.match(/<img[^>]+alt=["']([^"']+)["']/i);

    const title = stripTags(
      (headingMatch && headingMatch[1]) || (altMatch && altMatch[1]) || ''
    );
    if (!title || title.length < 3) continue;

    seen.add(url);
    items.push({
      id: `${siteId}:${url}`,
      siteId,
      title,
      url,
      imageUrl: imgMatch ? resolveUrl(imgMatch[1], pageUrl) : undefined,
      type: guessModType(url, title, ''),
    });
  }

  if (items.length >= 3) return items;

  // 2. Fallback: find anchors that contain an <img> (common card layout on mod portals)
  const imgLinks = html.matchAll(
    /<a[^>]+href=["']([^"'#]+)["'][^>]*>([\s\S]{0,600}?<img[^>]+(?:data-src|src)=["']([^"']+)["'][^>]*>[\s\S]{0,400}?)<\/a>/gi
  );
  for (const m of imgLinks) {
    const rawHref = m[1];
    const inner = m[2];
    const rawImg = m[3];
    const url = resolveUrl(rawHref, pageUrl);
    if (seen.has(url) || url === pageUrl) continue;
    if (/\/(page|tag|user|author|login|register|search)\b/i.test(url)) continue;

    const altMatch = inner.match(/alt=["']([^"']+)["']/i);
    const titleAttr = m[0].match(/title=["']([^"']+)["']/i);
    const text = stripTags(inner);
    const title = decodeHtmlEntities(
      (text.length >= 4 ? text : '') ||
        (altMatch && altMatch[1]) ||
        (titleAttr && titleAttr[1]) ||
        ''
    );
    if (!title || title.length < 4 || title.length > 140) continue;

    seen.add(url);
    items.push({
      id: `${siteId}:${url}`,
      siteId,
      title,
      url,
      imageUrl: resolveUrl(rawImg, pageUrl),
      type: guessModType(url, title, ''),
    });

    if (items.length >= 40) break;
  }

  return items;
}

export async function fetchCatalogPage(params: {
  site: ModCatalogSite;
  category: 'all' | 'vehicle' | 'map';
  page: number;
  search?: string;
}): Promise<{ items: RemoteModItem[]; hasNextPage: boolean; pageUrl: string }> {
  const { site, category, page, search } = params;

  let targetBase = site.baseUrl;
  if (category === 'vehicle' && site.carsUrl) targetBase = site.carsUrl;
  if (category === 'map' && site.mapsUrl) targetBase = site.mapsUrl;

  const pageUrl = buildPageUrl(targetBase, page);
  const html = await fetchHtml(pageUrl);

  let items = parseDleNewsItems(html, pageUrl, site.id);
  if (items.length === 0) {
    items = parseGenericModCards(html, pageUrl, site.id);
  }

  // Filter locally if user typed a search query or chose a category without a dedicated URL
  const q = (search || '').trim().toLowerCase();
  if (q) {
    items = items.filter(
      (i) =>
        i.title.toLowerCase().includes(q) ||
        (i.category || '').toLowerCase().includes(q)
    );
  }
  if (category === 'vehicle' && !site.carsUrl) {
    items = items.filter((i) => i.type === 'vehicle');
  } else if (category === 'map' && !site.mapsUrl) {
    items = items.filter((i) => i.type === 'map');
  }

  const nextPageUrlPattern = new RegExp(`page/${page + 1}/|[?&]page=${page + 1}\\b`, 'i');
  const hasNextPage = nextPageUrlPattern.test(html) || items.length >= 10;

  return { items, hasNextPage, pageUrl };
}

export async function fetchRemoteModDetails(modUrl: string): Promise<RemoteModDetails> {
  const html = await fetchHtml(modUrl);

  const h1Match = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = stripTags(
    (h1Match && h1Match[1]) || (titleMatch && titleMatch[1]) || 'Мод'
  );

  const ogImg = html.match(
    /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i
  );
  const imageUrl = ogImg ? resolveUrl(ogImg[1], modUrl) : undefined;

  const metaDesc = html.match(
    /<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i
  );
  const description = metaDesc ? decodeHtmlEntities(metaDesc[1]) : '';

  const downloadLinks: RemoteDownloadLink[] = [];
  const seenUrls = new Set<string>();

  const anchorMatches = html.matchAll(
    /<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi
  );

  for (const m of anchorMatches) {
    let href = m[1].trim();
    const label = stripTags(m[2]);
    if (!href || href.startsWith('javascript:') || href.startsWith('#')) continue;

    // Unwrap gtmods.ru/gogo.php?site=... redirect links
    const gogoMatch = href.match(/[?&]site=(https?:\/\/.+)$/i);
    if (gogoMatch) {
      try {
        href = decodeURIComponent(gogoMatch[1]);
      } catch {
        href = gogoMatch[1];
      }
    } else {
      href = resolveUrl(href, modUrl);
    }

    const isDirectZip = /\.zip(\?|$)/i.test(href);
    const isHoster =
      /modsfire\.com|sharemods\.com|modland\.net\/download|mediafire\.com|mega\.nz|drive\.google\.com|disk\.yandex|uploadhaven|workupload|gofile\.io|pixeldrain\.com/i.test(
        href
      );
    const looksLikeDownloadText =
      /скачать|download/i.test(label) && !/\.html$/i.test(href);

    if (isDirectZip || isHoster || looksLikeDownloadText) {
      if (seenUrls.has(href)) continue;
      seenUrls.add(href);
      downloadLinks.push({
        label: label || (isDirectZip ? 'Скачать .zip' : 'Скачать файл'),
        url: href,
        isDirectZip,
      });
    }
  }

  return {
    title,
    description,
    imageUrl,
    downloadLinks,
  };
}
