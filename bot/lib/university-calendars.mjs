import '../../desktop/web/news-parser.js';

const parser = globalThis.KhrushchakNewsParser;
const entities = { laquo: '«', raquo: '»', ndash: '–', mdash: '—', auml: 'ä', ouml: 'ö', uuml: 'ü',
  Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', szlig: 'ß', eacute: 'é', Eacute: 'É' };
const clean = value => parser.clean(String(value ?? '').replace(/&([a-z]+);/gi, (whole, entity) => entities[entity] ?? whole));
const attr = (tag, name) => tag.match(new RegExp('\\b' + name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\')', 'i'))?.slice(1).find(Boolean) ?? '';
const link = html => attr(String(html?.match(/<a\b[^>]*>/i)?.[0] ?? ''), 'href');
const russianMonths = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];

function dates(value) {
  const found = [];
  for (const match of value.matchAll(/\b(?:20\d\d-\d\d-\d\d|\d{1,2}\.\d{1,2}\.20\d\d|\d{1,2}\s+(?:января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря)\s+20\d\d|(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2},?\s+20\d\d)\b/gi)) {
    const raw = match[0];
    const numeric = /^(?:(\d{1,2})\.(\d{1,2})\.(20\d\d))$/.exec(raw);
    const russian = /^(\d{1,2})\s+([а-яё]+)\s+(20\d\d)$/i.exec(raw);
    const iso = numeric ? [numeric[3], numeric[2].padStart(2, '0'), numeric[1].padStart(2, '0')].join('-')
      : russian ? [russian[3], String(russianMonths.indexOf(russian[2].toLowerCase()) + 1).padStart(2, '0'), russian[1].padStart(2, '0')].join('-')
      : raw;
    const stamp = Date.parse(/^\d{4}-\d\d-\d\d$/.test(iso) ? iso + 'T00:00:00Z' : iso + ' UTC');
    if (!Number.isFinite(stamp)) continue;
    const date = new Date(stamp).toISOString().slice(0, 10);
    if (/^\d{4}-\d\d-\d\d$/.test(iso) && date !== iso) continue;
    if (!found.includes(date)) found.push(date);
  }
  return found;
}

function calendarType(title, category) {
  if (/educational program|довузовская подготовка|weiterbildung/i.test(category)) return 'education';
  if (/guest lecture|\bseminars?\b|\bworkshops?\b|\bwebinars?\b|Vorlesung|Kolloquium|Vortrag/i.test(title + ' ' + category)) return 'seminar';
  if (/conferences?|Tagung|Konferenz/i.test(title + ' ' + category)) return 'conference';
  if (/интеллектуальн\p{L}*\s+турнир|wettbewerb/i.test(title)) return 'competition';
  const fromTitle = parser.eventType(title);
  return fromTitle || 'event';
}

export function parseUniversityCalendar(body, source, now) {
  const today = new Date(now).toISOString().slice(0, 10);
  if (source.calendar === 'msu-rss') {
    return parser.parse(body, source, 'all', now).flatMap(item => {
      const start = item.isEvent ? dates(item.title)[0] ?? '' : '';
      return !start || start >= today ? [{ ...item, start, directEvent: Boolean(start) }] : [];
    });
  }
  const base = source.feedUrl;
  const items = new Map();
  function push({ title, href, text, category = '', publishedDates = [] }) {
    const url = parser.url(href, base);
    title = clean(title).slice(0, 250);
    if (!url || title.length < 6 || (publishedDates.at(-1) && publishedDates.at(-1) < today)) return;
    const registration = parser.registrationInfo([text]);
    items.set(parser.key(url), {
      title, url, start: publishedDates[0] ?? '', end: publishedDates[1] ?? '',
      published: '', text: clean(text).slice(0, 1200), sourceId: source.id, sourceName: source.name, sourceUrl: source.url,
      directEvent: true, isEvent: true, eventType: calendarType(title, category), registration,
      deadline: registration.closes?.date ?? '',
    });
  }

  if (source.calendar === 'msu-lomonosov') {
    for (const match of body.matchAll(/<article\b[^>]*\bevent-card\b[^>]*>([\s\S]*?)<\/article>/gi)) {
      const card = match[1];
      const organizer = clean(card.match(/<span\b[^>]*itemprop=["']org["'][^>]*>([\s\S]*?)<\/span>/i)?.[1]);
      if (!/МГУ|Московск\p{L}* государственн\p{L}* университет/iu.test(organizer)) continue;
      const title = card.match(/<h2\b[^>]*\bevent-card__name\b[^>]*>([\s\S]*?)<\/h2>/i)?.[1];
      const times = [...card.matchAll(/<time\b[^>]*itemprop=["'](?:startDate|endDate)["'][^>]*>/gi)]
        .map(time => attr(time[0], 'datetime'));
      const publishedDates = dates(times.join(' '));
      if (title && publishedDates.length) push({ title, href: link(title), text: clean(card), publishedDates });
    }
    return [...items.values()].sort((a, b) => a.start.localeCompare(b.start)).slice(0, 35);
  } else if (source.calendar === 'nu') {
    for (const match of body.matchAll(/<article\b([^>]*\bnu-event-card\b[^>]*)>([\s\S]*?)<\/article>/gi)) {
      if (/\bnu-event-card-ended\b/i.test(match[1])) continue;
      const card = match[2];
      const title = card.match(/<div\b[^>]*\bnu-event-title\b[^>]*>([\s\S]*?)<\/div>/i)?.[1];
      const category = clean(card.match(/<div\b[^>]*\bnu-event-category\b[^>]*>([\s\S]*?)<\/div>/i)?.[1]);
      if (!title || /entertainment|sports/i.test(category)) continue;
      const date = clean(card.match(/<div\b[^>]*\bnu-event-date-row\b[^>]*>([\s\S]*?)<\/div>/i)?.[1]);
      push({ title, href: link(title), text: clean(card), category, publishedDates: dates(date) });
    }
  } else if (source.calendar === 'helsinki') {
    for (const match of body.matchAll(/<ds-card\b([^>]*\bhy-eventz-card\b[^>]*)>([\s\S]*?)<\/ds-card>/gi)) {
      const title = attr(match[1], 'ds-heading');
      const date = clean(match[2].match(/<span\b[^>]*\bhy-eventz-card__date\b[^>]*>([\s\S]*?)<\/span>/i)?.[1] ?? match[2]);
      const printedDates = dates(date);
      const unqualifiedStart = /^\d{1,2}\.\d{1,2}\.\s*[-–—]\s*\d{1,2}\.\d{1,2}\.20\d\d/.test(date);
      push({ title, href: attr(match[1], 'ds-url'), text: title + '. ' + clean(match[2]),
        publishedDates: unqualifiedStart && printedDates.length === 1 ? ['', printedDates[0]] : printedDates });
    }
  } else if (source.calendar === 'hse') {
    const cards = body.split(/<div\b[^>]*class=["']ann-cards__item["'][^>]*>/i);
    for (const card of cards.slice(1)) {
      const title = card.match(/<h3\b[^>]*\bann-card__title\b[^>]*>([\s\S]*?)<\/h3>/i)?.[1];
      if (!title) continue;
      const category = clean(card.match(/<a\b[^>]*ann-tag_fill[^>]*>([\s\S]*?)<\/a>/i)?.[1]);
      if (/спорт|развлеч/i.test(category)) continue;
      const announced = clean(card.match(/<div\b[^>]*\bann-card__info\b[^>]*>([\s\S]*?)<\/div>/i)?.[1]);
      const date = clean(card.split(/<div\b[^>]*class=["']ann-card["']/i)[0]);
      const label = /научн/i.test(category) ? 'Научные мероприятия' : '';
      push({ title, href: link(title), text: [clean(title), label, announced].filter(Boolean).join('. '), category,
        publishedDates: dates(date) });
    }
  } else if (source.calendar === 'goettingen') {
    for (const row of body.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
      for (const anchor of row[1].matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
        const href = attr(anchor[1], 'href');
        const url = URL.parse(parser.url(href, base));
        if (!url?.searchParams.has('cid')) continue;
        const date = url.searchParams.get('date') || clean(row[1]);
        push({ title: anchor[2], href, text: clean(row[1]), publishedDates: dates(date) });
      }
    }
  }
  return [...items.values()].slice(0, 35);
}
