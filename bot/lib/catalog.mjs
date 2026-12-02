import '../../desktop/web/news-parser.js';
import { inspectDetails, mergeDetails, quickDetails } from './event-data.mjs';
import { pinnedPublicFetch } from './public-page.mjs';
import { isLeisureHeadline, isRelevantAnnouncement, isRelevantHeadline } from './relevance.mjs';
import { parseUniversityCalendar } from './university-calendars.mjs';
import { parseChannelEvents } from './channel-events.mjs';

const parser = globalThis.KhrushchakNewsParser;
const pageLimit = 3_000_000;
const requestTimeout = 11_000;
const articlesPerSource = 2;
const reviewedLimit = 800;
const eventLimit = 500;
const hour = 3_600_000;

export const initialCatalog = { events: [], reviewed: [], news: [], sequence: 0, newsSequence: 0 };
export { selectedSources, sourceDirectory } from './source-directory.mjs';

async function fetchPage(address, source, fetcher) {
  const signal = AbortSignal.timeout(requestTimeout);
  const origins = new Set([source.url, source.feedUrl].map(url => new URL(url).origin).concat(source.articleOrigins ?? []));
  for (let hop = 0; hop < 4; hop++) {
    const url = parser.url(address);
    if (!url || !origins.has(new URL(url).origin)) throw new Error('Перенаправление за пределы сайта источника.');
    const response = await fetcher(url, {
      redirect: 'manual',
      signal,
      headers: {
        'User-Agent': 'Muchnoy-Khrushchak/1.0 (event announcement reader)',
        Accept: 'text/html,application/json,application/rss+xml,application/atom+xml,application/xml;q=0.9,*/*;q=0.3',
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
    const needsRegistration = event => source.calendar === 'sirius' && !event.registration?.closes;
    const migrationKey = event => (needsRegistration(event) ? 'sirius-registration:' : 'details:') + parser.key(event.url);
    let items = [];
    let reason = '';
    try {
      const page = await fetchPage(source.feedUrl, source, fetcher);
      items = source.calendar ? parseUniversityCalendar(page, source, now)
        : source.eventPostsOnly ? parseChannelEvents(page, source, now) : parser.parse(page, source, 'all', now);
    } catch (error) {
      reason = error.cause?.code ?? error.message;
    }

    const unseen = items.filter(item => !isLeisureHeadline(item.title) && (reviewed.get(parser.key(item.url)) ?? 0) <= now);
    const canRead = item => parser.canReadArticle(item.url, source) ||
      source.articleOrigins?.includes(URL.parse(item.url)?.origin);
    const ready = unseen.filter(item => !canRead(item));
    const old = previous.events.find(event => (event.sourceId ?? event.source) === (event.sourceId ? source.id : source.name) &&
      (!event.detailsChecked || !event.registration || needsRegistration(event)) && isRelevantAnnouncement(event) &&
      canRead(event) && (reviewed.get(migrationKey(event)) ?? 0) <= now);
    const articles = unseen.filter(item => canRead(item) && (!old || parser.key(item.url) !== parser.key(old.url)))
      .sort((a, b) => Number(b.isEvent && isRelevantAnnouncement(b)) - Number(a.isEvent && isRelevantAnnouncement(a)) ||
        Number(b.isEvent) - Number(a.isEvent)).slice(0, articlesPerSource - Number(Boolean(old)));
    if (old) articles.push({ ...old, sourceId: source.id, backfill: migrationKey(old) });
    const scanned = await Promise.all(articles.map(async item => {
      try {
        const key = parser.key(item.url);
        if (!loaded.has(key)) loaded.set(key, fetchPage(item.url, source, fetcher));
        const page = await loaded.get(key);
        const article = parser.article(page, item, 'all', now);
        if (source.calendar && item.directEvent && item.isEvent) {
          const cancelled = /отмен[её]н|не состоится|abgesagt|verschoben|fällt aus|cancelled|canceled|postponed/i.test(article.title + ' ' + article.text);
          Object.assign(article, {
            title: item.title,
            start: item.start || article.start,
            end: item.end || article.end,
            eventType: item.eventType === 'open-day' ? item.eventType
              : article.eventType && article.eventType !== 'event' ? article.eventType : item.eventType,
            registration: { ...item.registration, ...article.registration },
            deadline: article.deadline || item.deadline,
            isEvent: !cancelled,
          });
        }
        try {
          article.details = await inspectDetails(page, article);
        } catch { /* The announcement can still be saved if its extra fields cannot be extracted. */ }
        return article;
      } catch {
        const calendarEntry = source.calendar && (source.calendar !== 'msu-rss' || item.directEvent);
        return { ...item, isEvent: Boolean(calendarEntry && item.isEvent), retryAfter: now + 6 * hour };
      }
    }));
    const headlines = source.reader === 'telegram' ? items.slice(-12).reverse() : items.slice(0, 12);
    return { id: source.id, items: [...ready, ...scanned], failed: Boolean(reason), reason, headlines };
  }));
  const successful = reports.filter(report => !report.failed);
  if (!successful.length && !reports.some(report => report.items.some(item => item.articleChecked))) {
    throw new Error('Ни один источник не удалось прочитать. ' + reports.map(report => report.id + ': ' + report.reason).join(', '));
  }

  const events = previous.events.map(event => ({ ...event }));
  let sequence = previous.sequence;
  const newReviews = new Map();
  const known = new Map();
  for (const event of events) {
    known.set(parser.key(event.url), event);
    if (event.eventUrl) known.set(parser.key(event.eventUrl), event);
  }
  const candidates = reports.flatMap(report => report.items).sort((a, b) => Number(!!b.articleChecked) - Number(!!a.articleChecked));
  for (const item of candidates) {
    const url = parser.key(item.url), eventUrl = parser.key(item.eventUrl);
    const reviewKey = item.backfill || url;
    if (!newReviews.has(reviewKey)) newReviews.set(reviewKey, item.retryAfter ?? now + 7 * 24 * hour);
    if (item.backfill && !item.articleChecked) continue;
    const existing = known.get(url) ?? known.get(eventUrl);
    const registration = item.registration ?? parser.registrationInfo([item.title, item.text]);
    if (existing) {
      if (item.articleChecked || Object.keys(registration).length) {
        existing.registration = { ...existing.registration };
        for (const [boundary, moment] of Object.entries(registration)) {
          const prior = existing.registration[boundary];
          existing.registration[boundary] = prior?.date === moment.date
            ? { ...prior, ...moment, ...(prior.time && moment.time && prior.time !== moment.time ? { zone: moment.zone } : {}) }
            : moment;
        }
        existing.deadline = registration.closes?.date || existing.deadline;
      }
      if (item.details) {
        mergeDetails(existing, item.details);
        existing.detailsChecked = true;
      }
      continue;
    }
    if (!item.isEvent || !isRelevantAnnouncement(item)) continue;
    const event = {
      sequence: ++sequence,
      url,
      eventUrl,
      title: item.title,
      source: item.sourceName,
      sourceId: item.sourceId,
      type: item.eventType || parser.eventType(item.title) || 'event',
      ...(item.format ? { format: item.format } : {}),
      start: item.start || '',
      end: item.end || '',
      deadline: registration.closes?.date || item.deadline || '',
      ...(item.articleChecked || Object.keys(registration).length ? { registration } : {}),
      text: item.text === item.title ? '' : item.text.slice(0, 210),
    };
    const details = item.details ?? await quickDetails(item).catch(() => null);
    mergeDetails(event, details);
    event.detailsChecked = Boolean(item.details);
    events.unshift(event);
    known.set(url, event);
    if (eventUrl) known.set(eventUrl, event);
  }
  const oldNews = previous.news ?? [];
  let newsSequence = previous.newsSequence ?? 0;
  const seenNews = new Set(previous.seenNews ?? oldNews.map(item => item.url));
  const news = new Map([...oldNews].reverse().filter(item => isRelevantHeadline(item, known.get(parser.key(item.url)))).map(item => [item.url, item]));
  for (const item of reports.flatMap(report => report.headlines).reverse()) {
    const url = parser.key(item.url);
    if (!url || seenNews.has(url) || !isRelevantHeadline(item, known.get(url))) continue;
    seenNews.add(url);
    news.set(url, { url, title: item.title, source: item.sourceName, sourceId: item.sourceId, published: item.published, sequence: ++newsSequence });
  }
  const headlines = [...news.values()].reverse().slice(0, 650);
  const oldUrls = new Set(oldNews.map(item => item.url));
  const newsChanged = headlines.length !== oldNews.length || headlines.some(item => !oldUrls.has(item.url));
  const catalog = {
    events: events.slice(0, eventLimit),
    reviewed: [...newReviews, ...previous.reviewed.filter(([url]) => !newReviews.has(url))].slice(0, reviewedLimit),
    news: newsChanged ? headlines : oldNews,
    seenNews: [...seenNews].slice(-3000),
    newsSequence,
    sequence,
  };
  return { catalog, changed: newReviews.size > 0 || newsChanged, failed: reports.filter(report => report.failed).map(report => report.id) };
}

export function upcoming(events, now = Date.now()) {
  const today = new Date(now).toISOString().slice(0, 10);
  return events.filter(event => {
    if (event.archived || event.entityKind && event.entityKind !== 'event') return false;
    const lastDate = event.end || event.start || event.deadline;
    return !lastDate || lastDate >= today;
  });
}

export async function inspectSavedPage(url) {
  const source = { url, feedUrl: url };
  const body = await fetchPage(url, source, pinnedPublicFetch);
  const article = parser.article(body, { url, title: new URL(url).hostname, published: '', text: '' }, 'all');
  const details = await inspectDetails(body, article);
  return {
    title: article.title, url, eventUrl: article.eventUrl, text: article.text,
    type: article.eventType || 'event', start: article.start, end: article.end,
    deadline: article.deadline, registration: article.registration, ...details,
  };
}
