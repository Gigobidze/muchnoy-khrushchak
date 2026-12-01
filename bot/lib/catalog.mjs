import '../../desktop/web/news-parser.js';
import registry from '../../desktop/web/discovery-sources.json' with { type: 'json' };

const parser = globalThis.KhrushchakNewsParser;
const pageLimit = 3_000_000;
const requestTimeout = 11_000;
const articlesPerSource = 2;
const reviewedLimit = 800;
const eventLimit = 300;
const hour = 3_600_000;

export const initialCatalog = { events: [], reviewed: [], sequence: 0 };

export function selectedSources(value) {
  const readable = registry.filter(source => source.reader);
  if (!value?.trim()) return readable.filter(source => source.auto);
  const ids = [...new Set(value.split(',').map(id => id.trim()).filter(Boolean))];
  if (!ids.length || ids.length > 10 || ids.some(id => !readable.some(source => source.id === id))) {
    throw new Error('BOT_SOURCE_IDS: укажите до 10 идентификаторов читаемых лент.');
  }
  return ids.map(id => readable.find(source => source.id === id));
}

async function fetchPage(address, source, fetcher) {
  const signal = AbortSignal.timeout(requestTimeout);
  const origins = new Set([source.url, source.feedUrl].map(url => new URL(url).origin));
  for (let hop = 0; hop < 4; hop++) {
    const url = parser.url(address);
    if (!url || !origins.has(new URL(url).origin)) throw new Error('Перенаправление за пределы сайта источника.');
    const response = await fetcher(url, {
      redirect: 'manual',
      signal,
      headers: {
        'User-Agent': 'Muchnoy-Khrushchak/1.0 (event announcement reader)',
        Accept: 'text/html,application/rss+xml,application/atom+xml,application/xml;q=0.9,*/*;q=0.3',
        'Accept-Encoding': 'identity',
      },
    });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location');
      await response.body?.cancel();
      if (!location) throw new Error('Перенаправление без адреса.');
      address = parser.url(location, url);
      continue;
    }

    const type = response.headers.get('content-type') ?? '';
    if (!response.ok || !response.body || /application\/pdf/i.test(type) ||
        Number(response.headers.get('content-length')) > pageLimit) {
      await response.body?.cancel();
      throw new Error('Страница недоступна или превышает ограничение загрузки.');
    }
    const reader = response.body.getReader();
    const bytes = new Uint8Array(pageLimit);
    let length = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (length + value.length > pageLimit) throw new Error('Страница слишком большая.');
        bytes.set(value, length);
        length += value.length;
      }
    } finally {
      try { await reader.cancel(); } catch { /* The request may already have timed out. */ }
    }
    const body = bytes.subarray(0, length);
    if (body[0] === 255 && body[1] === 254) return new TextDecoder('utf-16le').decode(body);
    if (body[0] === 254 && body[1] === 255) return new TextDecoder('utf-16be').decode(body);
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(body);
    } catch {
      const meta = new TextDecoder().decode(body.subarray(0, 12000)).match(/<meta[^>]+charset\s*=\s*["']?([\w-]+)/i);
      const header = type.match(/charset\s*=\s*["']?([\w-]+)/i);
      for (const charset of [meta?.[1], header?.[1], 'windows-1251']) {
        if (!charset || /^utf-?8$/i.test(charset)) continue;
        try { return new TextDecoder(charset).decode(body); } catch { /* Try the next encoding. */ }
      }
      throw new Error('Кодировка страницы не распознана.');
    }
  }
  throw new Error('Слишком много перенаправлений.');
}

export async function collectCatalog(previous, sources, fetcher = fetch, now = Date.now()) {
  const reviewed = new Map(previous.reviewed);
  const loaded = new Map();
  const reports = await Promise.all(sources.map(async source => {
    let items;
    try {
      const page = await fetchPage(source.feedUrl, source, fetcher);
      items = parser.parse(page, source, 'all', now);
    } catch (error) {
      return { id: source.id, items: [], failed: true, reason: error.cause?.code ?? error.message };
    }

    const unseen = items.filter(item => (reviewed.get(parser.key(item.url)) ?? 0) <= now);
    const canRead = item => parser.canReadArticle(item.url, source);
    const ready = unseen.filter(item => !canRead(item));
    const articles = unseen.filter(canRead).sort((a, b) => Number(b.isEvent) - Number(a.isEvent)).slice(0, articlesPerSource);
    const scanned = await Promise.all(articles.map(async item => {
      try {
        const key = parser.key(item.url);
        if (!loaded.has(key)) loaded.set(key, fetchPage(item.url, source, fetcher));
        return parser.article(await loaded.get(key), item, 'all', now);
      } catch {
        return { ...item, isEvent: false, retryAfter: now + 6 * hour };
      }
    }));
    return { id: source.id, items: [...ready, ...scanned], failed: false };
  }));
  const successful = reports.filter(report => !report.failed);
  if (!successful.length) {
    throw new Error('Ни один источник не удалось прочитать. ' + reports.map(report => report.id + ': ' + report.reason).join(', '));
  }

  const events = [...previous.events];
  let sequence = previous.sequence;
  const newReviews = new Map();
  const known = new Set(events.flatMap(event => [parser.key(event.url), parser.key(event.eventUrl)].filter(Boolean)));
  const candidates = successful.flatMap(report => report.items).sort((a, b) => Number(!!b.articleChecked) - Number(!!a.articleChecked));
  for (const item of candidates) {
    const url = parser.key(item.url), eventUrl = parser.key(item.eventUrl);
    if (!newReviews.has(url)) newReviews.set(url, item.retryAfter ?? now + 7 * 24 * hour);
    if (!item.isEvent || known.has(url) || eventUrl && known.has(eventUrl)) continue;
    known.add(url);
    if (eventUrl) known.add(eventUrl);
    events.unshift({
      sequence: ++sequence,
      url,
      eventUrl,
      title: item.title,
      source: item.sourceName,
      type: item.eventType || parser.eventType(item.title) || 'event',
      start: item.start || '',
      end: item.end || '',
      deadline: item.deadline || '',
      text: item.text === item.title ? '' : item.text.slice(0, 210),
    });
  }
  const catalog = {
    events: events.slice(0, eventLimit),
    reviewed: [...newReviews, ...previous.reviewed.filter(([url]) => !newReviews.has(url))].slice(0, reviewedLimit),
    sequence,
  };
  return { catalog, changed: newReviews.size > 0, failed: reports.filter(report => report.failed).map(report => report.id) };
}

export function upcoming(events, now = Date.now()) {
  const today = new Date(now).toISOString().slice(0, 10);
  return events.filter(event => {
    const lastDate = event.end || event.start || event.deadline;
    return !lastDate || lastDate >= today;
  });
}
