import existing from '../../desktop/web/discovery-sources.json' with { type: 'json' };

export const organizations = {
  itmo: 'ИТМО (ITMO)',
  msu: 'МГУ им. М. В. Ломоносова',
  hse: 'НИУ ВШЭ',
  nu: 'Nazarbayev University',
  helsinki: 'University of Helsinki',
  goettingen: 'University of Göttingen',
  jinr: 'ОИЯИ',
  biohackathons: 'Biohackathons community',
  eubic: 'EuBIC-MS',
  elixir: 'ELIXIR',
  mlh: 'Major League Hacking',
  other: 'Другие источники',
};

const existingOrganizations = {
  'jinr-news': 'jinr',
  'global-biohackathons': 'biohackathons',
  'global-eubic': 'eubic',
  'global-tess': 'elixir',
  'global-mlh': 'mlh',
};

const sources = [
  ['msu-bio', 'msu', 'Биофак МГУ — объявления', 'https://bio.msu.ru/category/announcement/', 'rss', 'msu-rss', 'https://bio.msu.ru/category/announcement/feed/'],
  ['msu-cs-events', 'msu', 'ВМК МГУ — события', 'https://cs.msu.ru/news/events', 'html'],
  ['msu-lomonosov', 'msu', 'Научный портал «Ломоносов»', 'https://conf.msu.ru/', 'html', 'msu-lomonosov'],
  ['msu-main', 'msu', 'МГУ — новости и анонсы', 'https://msu.ru/', 'html'],
  ['msu-iaas', 'msu', 'ИСАА МГУ — анонсы', 'https://iaas.msu.ru/press/novosti/anonsy/', 'html'],
  ['hse-events', 'hse', 'Научные мероприятия ВШЭ', 'https://www.hse.ru/announcements/scientific_actions', 'html', 'hse'],
  ['hse-all-events', 'hse', 'Общий календарь ВШЭ', 'https://www.hse.ru/announcements', 'html', 'hse'],
  ['hse-school', 'hse', 'Календарь «Вышка школьникам»', 'https://shkolnikam.hse.ru/calendar', 'html'],
  ['hse-olympiads', 'hse', 'Олимпиады ВШЭ', 'https://olymp.hse.ru/', ''],
  ['nu-events', 'nu', 'Nazarbayev University — календарь', 'https://nu.edu.kz/inf-media/events-page/', 'html', 'nu'],
  ['nu-news', 'nu', 'Nazarbayev University — новости', 'https://nu.edu.kz/news-en/', 'html'],
  ['nu-engineering', 'nu', 'NU School of Engineering — новости и события', 'https://soe.nu.edu.kz/news_events', 'html'],
  ['helsinki-events', 'helsinki', 'Faculty of Science — мероприятия', 'https://www.helsinki.fi/en/faculty-science/news/events', 'html', 'helsinki'],
  ['helsinki-conferences', 'helsinki', 'University of Helsinki — конференции', 'https://www.helsinki.fi/en/conferences', 'html'],
  ['helsinki-news', 'helsinki', 'University of Helsinki — новости', 'https://www.helsinki.fi/en/news', 'html'],
  ['goettingen-events', 'goettingen', 'University of Göttingen — календарь', 'https://www.uni-goettingen.de/en/50226.html', 'html', 'goettingen'],
  ['goettingen-news', 'goettingen', 'University of Göttingen — новости', 'https://www.uni-goettingen.de/en/589252.html', 'html'],
].map(([id, organization, name, url, reader, calendar, feedUrl]) => ({
  id, organization, name, url, reader, feedUrl: feedUrl ?? url, ...(calendar ? { calendar } : {}),
  ...(calendar === 'helsinki' ? { articleOrigins: ['https://tapahtumat.helsinki.fi'] } : {}),
}));

export const sourceDirectory = [
  ...existing.map(source => ({
    ...source, organization: source.scope === 'itmo' ? 'itmo' : existingOrganizations[source.id] ?? 'other',
  })),
  ...sources,
];

const defaultIds = [
  'itmo-events', 'itmo-announces', 'itmo-biotech-tg', 'msu-lomonosov', 'hse-events', 'nu-events',
  'helsinki-events', 'goettingen-events', 'jinr-news', 'global-biohackathons',
];

export function selectedSources(value) {
  const ids = value?.trim() ? [...new Set(value.split(',').map(id => id.trim()).filter(Boolean))] : defaultIds;
  const chosen = ids.map(id => sourceDirectory.find(source => source.id === id && source.reader));
  if (!ids.length || ids.length > 10 || chosen.some(source => !source)) {
    throw new Error('BOT_SOURCE_IDS: укажите до 10 идентификаторов читаемых лент.');
  }
  return chosen;
}

export function groupedSources(sources) {
  return Object.entries(organizations).flatMap(([id, name]) => {
    const items = sources.filter(source => (source.organization ?? 'other') === id);
    return items.length ? [{ id, name, items }] : [];
  });
}
