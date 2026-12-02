import '../../desktop/web/news-parser.js';

const parser = globalThis.KhrushchakNewsParser;
const entities = { laquo: '«', raquo: '»', ndash: '–', mdash: '—', auml: 'ä', ouml: 'ö', uuml: 'ü',
  Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', szlig: 'ß', eacute: 'é', Eacute: 'É' };
const clean = value => parser.clean(String(value ?? '').replace(/&([a-z]+);/gi, (whole, entity) => entities[entity] ?? whole));
const attr = (tag, name) => tag.match(new RegExp('\\b' + name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\')', 'i'))?.slice(1).find(Boolean) ?? '';
const link = html => attr(String(html?.match(/<a\b[^>]*>/i)?.[0] ?? ''), 'href');
const russianMonths = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const russianMonth = '(?:' + russianMonths.join('|') + ')';
const englishMonth = '(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)';
const field = (html, name) => html.match(new RegExp('<(div|span|p|h[1-6])\\b[^>]*class=["\'][^"\']*\\b' + name +
  '\\b[^"\']*["\'][^>]*>([\\s\\S]*?)<\\/\\1>', 'i'))?.[2] ?? '';
const earliestFirst = (a, b) => (a.start || a.end).localeCompare(b.start || b.end);
const germanMonths = ['jan', 'feb', 'mär', 'apr', 'mai', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dez'];

function germanCalendar(body, source, today, push) {
  const heading = card => card.match(/<h[23]\b[^>]*>([\s\S]*?)<\/h[23]>/i)?.[1];
  if (source.calendar === 'uhh') {
    for (const card of body.split(/(?=<div\b[^>]*class=["']veranstaltung\s)/i).slice(1)) {
      const tag = card.slice(0, card.indexOf('>'));
      const title = heading(card);
      const values = ['data-time-start', 'data-time-end'].map(name => attr(tag, name).replace(/^(\d{4})(\d\d)(\d\d)$/, '$1-$2-$3'));
      const publishedDates = dates(values.join(' '));
      if (title && publishedDates.length && !/Bewegungsangebote|Weihnachtsmarkt|Adventskalender/i.test(clean(title))) {
        const category = [...card.matchAll(/<span>([^<]+)<\/span><a class="tag type"/gi)].map(match => clean(match[1])).join(' ');
        push({ title, href: link(title), category, text: clean(card.split(/<div\b[^>]*class="monat"/i)[0]).slice(0, 900),
          publishedDates, explicitEvent: /workshop|vortrag|seminar|tagung/i.test(category) });
      }
    }
  } else if (source.calendar === 'leuphana') {
    for (const [, attrs, card] of body.matchAll(/<a\b([^>]*\bc-preview-item__link\b[^>]*)>([\s\S]*?)<\/a>/gi)) {
      const href = attr(attrs, 'href');
      const pathDate = /\/(20\d\d)\/(\d\d)\/(\d\d)\//.exec(href);
      if (pathDate) push({ title: field(card, 'c-preview-item__text'), href, publishedDates: dates(pathDate.slice(1).join('-')) });
    }
  } else if (source.calendar === 'tuhh') {
    for (const card of body.split(/<div\b[^>]*class=["']termin["'][^>]*>/i).slice(1)) {
      const title = heading(card);
      if (!title) continue;
      const href = [...title.matchAll(/<a\b([^>]*)>/gi)].map(match => attr(match[1], 'href')).find(url => url.includes('/events/einzeln.php?'));
      const publishedDates = dates(clean(field(card, 'datum')));
      if (publishedDates.length) push({ title, href, text: clean(card).slice(0, 1000), publishedDates });
    }
  } else if (source.calendar === 'ikgn') {
    for (const card of body.split(/<div\b[^>]*class=["']EventMeta EventMeta--list[^"']*["'][^>]*>/i).slice(1)) {
      const datesText = clean(card.match(/Datum:<\/span>([\s\S]*?)<\/div>/i)?.[1]);
      const year = datesText.match(/20\d\d/g)?.at(-1);
      if (!year) continue;
      const publishedDates = datesText.replace(/(\d{1,2})\.\s*([a-zäöü]+)\.?(?:\s+(20\d\d))?/gi,
        (_whole, day, month, explicitYear) => (explicitYear || year) + '-' +
          String(germanMonths.indexOf(month.toLowerCase().slice(0, 3)) + 1).padStart(2, '0') + '-' + day.padStart(2, '0'));
      const text = clean(card).slice(0, 850);
      push({ title: heading(card), href: link(card), text, publishedDates: dates(publishedDates),
        category: clean(card.match(/Kategorie:<\/span>\s*<span>([^<]*)/i)?.[1]) });
    }
  } else if (source.calendar === 'desy') {
    let publishedDates = [];
    for (const [, row] of body.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
      const date = row.match(/class=["']eventdate["'][^>]*>\s*<span>(\d\d)\.(\d\d)\./i);
      if (date) {
        const year = Number(today.slice(0, 4));
        const offset = Number(today.slice(5, 7)) === 12 && date[2] === '01' ? 1 : 0;
        publishedDates = dates([year + offset, date[2], date[1]].join('-'));
      }
      const title = row.match(/<a\b[^>]*@@events-view[^>]*>([\s\S]*?)<\/a>/i);
      if (!title || !publishedDates.length || !/\bHamburg\b/i.test(clean(row))) continue;
      const category = clean(field(row, 'eventtype'));
      if (!category || /prüfung|internal meeting/i.test(category)) continue;
      push({ title: title[1], href: link(title[0]), text: clean(row), category, publishedDates,
        explicitEvent: /lecture|seminar|colloqu|workshop/i.test(category) });
    }
  }
}

function dates(value) {
  value = value.replace(new RegExp('(\\d{1,2})(?:\\s+(' + russianMonth + '))?\\s*[-–—]\\s*(\\d{1,2})\\s+(' +
    russianMonth + ')\\s+(20\\d\\d)', 'gi'), (_whole, day, beginningMonth, end, month, year) =>
    [day, beginningMonth || month, year, end, month, year].join(' '));
  value = value.replace(new RegExp('(\\d{1,2})\\s+(' + englishMonth + '),?\\s+(20\\d\\d)', 'gi'), '$2 $1 $3');
  const found = [];
  for (const match of value.matchAll(/\b(?:20\d\d-\d\d-\d\d(?=T|\b)|(?:\d{1,2}\.\d{1,2}\.20\d\d|\d{1,2}\s+(?:января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря)\s+20\d\d|(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2},?\s+20\d\d)\b)/gi)) {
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

export { dates as calendarDates };

function calendarType(title, category) {
  if (/educational program|довузовская подготовка|weiterbildung/i.test(category)) return 'education';
  if (/guest lecture|\bseminars?\b|\bworkshops?\b|\bwebinars?\b|Vorlesung|Kolloquium|Vortrag/i.test(title + ' ' + category)) return 'seminar';
  if (/conferences?|Tagung|Konferenz/i.test(title + ' ' + category)) return 'conference';
  if (/научн\p{L}*\s+конгресс|\bcongress\b/i.test(title)) return 'conference';
  if (/интеллектуальн\p{L}*\s+турнир|wettbewerb/i.test(title)) return 'competition';
  const fromTitle = parser.eventType(title) || parser.eventType(category);
  return fromTitle || 'event';
}

function structuredEvents(body, source, today, push) {
  const page = JSON.parse(body);
  if (!Array.isArray(page.events)) throw new Error('В календаре нет массива мероприятий.');
  for (const row of page.events) {
    if (source.calendar === 'tribe') {
      if (row.status !== 'publish') continue;
      const category = (row.categories ?? []).map(item => item.name).join(' ');
      const date = dates([row.start_date, row.end_date].join(' '));
      if (date.length) push({ title: row.title, href: row.url, text: row.description, category, publishedDates: date,
        explicitEvent: /open class|open house|academic dialogue|lecture|workshop/i.test(row.title) });
      continue;
    }
    const event = row.event;
    if (!['virtual', 'hybrid'].includes(event?.experience) ||
        event.private || event.rejected || /cancelled|canceled|postponed/i.test(event.status ?? '')) continue;
    const category = (event.filters?.event_types ?? []).map(item => item.name).join(' ');
    if (/academic dates|career fair|sports|athletics|social event/i.test(category) ||
        /financial counseling|by appointment only|campus tour/i.test(event.title ?? '')) continue;
    const date = (event.event_instances ?? []).map(instance => dates([instance.event_instance?.start, instance.event_instance?.end].join(' ')))
      .find(days => days[0] && days.at(-1) >= today);
    if (!date) continue;
    push({ title: event.title, href: event.localist_url, text: event.description_text ?? event.description,
      category, publishedDates: date, format: event.experience === 'virtual' ? 'online' : 'hybrid',
      explicitEvent: /lecture|conference|symposium|seminar|presentation|workshop|training|forum/i.test(category) });
  }
}

function skoltechEvents(body, today, push) {
  const quoted = /"(?:\\.|[^"\\])*"/.source;
  const data = new RegExp('\\{id:\\d+,title:(' + quoted + '),[^{}]*?startDate:(' + quoted +
    '),finishDate:(' + quoted + '),link:(' + quoted + ')\\}', 'g');
  for (const [, rawTitle, rawStart, rawEnd, rawUrl] of body.matchAll(data)) {
    const publishedDates = dates(JSON.parse(rawStart) + ' ' + JSON.parse(rawEnd));
    push({ title: JSON.parse(rawTitle), href: JSON.parse(rawUrl), publishedDates });
  }
  for (const card of body.split(/<div\b[^>]*class=["']description_content["'][^>]*>/i).slice(1)) {
    const title = field(card, 'text--t2-h5');
    const date = clean(field(card, 'description_content--student'));
    const url = link(card);
    const month = date.match(new RegExp('^(' + englishMonth + ')\\s+\\d{1,2}', 'i'))?.[1];
    if (!title || !month) continue;
    const year = Number(today.slice(0, 4));
    const monthNumber = new Date(month + ' 1, 2020 UTC').getUTCMonth() + 1;
    const currentMonth = Number(today.slice(5, 7));
    const eventYear = year + (currentMonth === 12 && monthNumber <= 2 ? 1 : currentMonth <= 2 && monthNumber === 12 ? -1 : 0);
    const publishedDates = dates(date.replace(/^(.*?\d{1,2})(?=\s*[,–-]|$).*/, '$1 ' + eventYear));
    if (publishedDates.length) push({ title, href: url, publishedDates });
  }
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
  function push({ title, href, text = '', category = '', publishedDates = [], format, explicitEvent }) {
    const url = parser.url(href, base);
    title = clean(title).slice(0, 250);
    if (!url || title.length < 6 || /abgesagt|verschoben|fällt aus|cancelled|postponed/i.test(title) ||
        (publishedDates.at(-1) && publishedDates.at(-1) < today)) return;
    const eventType = calendarType(title, category);
    if (items.has(parser.key(url))) return;
    const registration = parser.registrationInfo([text]);
    items.set(parser.key(url), {
      title, url, start: publishedDates[0] ?? '', end: publishedDates[1] ?? '',
      published: '', text: clean([category, text].filter(Boolean).join('. ')).slice(0, 1200), sourceId: source.id, sourceName: source.name, sourceUrl: source.url,
      directEvent: true, isEvent: true, eventType: eventType === 'event' && explicitEvent ? 'seminar' : eventType, registration,
      ...(format ? { format } : {}),
      deadline: registration.closes?.date ?? '',
    });
  }

  if (['uhh', 'leuphana', 'tuhh', 'ikgn', 'desy'].includes(source.calendar)) {
    germanCalendar(body, source, today, push);
  } else if (['localist', 'tribe'].includes(source.calendar)) {
    structuredEvents(body, source, today, push);
    return [...items.values()].sort(earliestFirst).slice(0, 35);
  } else if (source.calendar === 'skoltech') {
    skoltechEvents(body, today, push);
  } else if (source.calendar === 'ysu') {
    for (const [, card] of body.matchAll(/<article\b[^>]*\bnode--type-event\b[^>]*>([\s\S]*?)<\/article>/gi)) {
      const title = card.match(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/i)?.[1];
      const time = card.match(/<time\b[^>]*>/i)?.[0] ?? '';
      const publishedDates = dates(attr(time, 'datetime'));
      if (publishedDates.length) push({ title, href: link(card), text: clean(card), publishedDates });
    }
  } else if (source.calendar === 'sirius' || source.calendar === 'tsu' || source.calendar === 'ilia') {
    for (const [, attrs, card] of body.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
      const cls = attr(attrs, 'class').split(/\s+/);
      const href = attr(attrs, 'href');
      if (source.calendar === 'sirius' && cls.includes('events_item')) {
        const category = clean(field(card, 'events_item-category'));
        const publishedDates = dates(clean(field(card, 'events_item-date')));
        if (publishedDates.length) push({ title: field(card, 'events_item-title'), href, text: clean(card),
          category: category + (parser.eventType(category) ? '' : '. Educational program'), publishedDates });
      } else if (source.calendar === 'tsu' && cls.includes('events-item')) {
        const date = clean(field(card, 'date')).match(/(\d{1,2})\/(\d{1,2})\s+(20\d\d)/);
        if (date) push({ title: field(card, 'title'), href, text: clean(card), publishedDates: dates(date.slice(1).join('.')) });
      } else if (source.calendar === 'ilia' && cls.includes('news_wrapper') && clean(field(card, 'news_type')) === 'Events') {
        const publishedDates = dates(clean(field(card, 'news_date')));
        if (publishedDates.length) push({ title: field(card, 'news_info'), href, text: clean(card), publishedDates });
      }
    }
  } else if (source.calendar === 'kfu') {
    for (const [, row] of body.matchAll(/<tr\b[^>]*\bkonf_tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
      const [, heading, date, , category] = [...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(match => match[1]);
      if (!heading || !date) continue;
      const title = heading.split(/<br\b|<i\b/i)[0];
      const publishedDates = dates(clean(date));
      if (publishedDates.length) push({ title, href: link(title) || link(heading), text: clean(heading), category: clean(category), publishedDates });
    }
  } else if (source.calendar === 'msu-lomonosov') {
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
