import existing from '../../desktop/web/discovery-sources.json' with { type: 'json' };
import { northGermany } from './north-germany.mjs';

export const organizations = {
  itmo: 'ИТМО (ITMO)',
  msu: 'МГУ им. М. В. Ломоносова',
  hse: 'НИУ ВШЭ',
  nu: 'Nazarbayev University',
  helsinki: 'University of Helsinki',
  goettingen: 'University of Göttingen',
  telegram: 'Telegram-каналы',
  skoltech: 'Сколтех',
  almazov: 'Институт медобразования Центра Алмазова',
  mgimo: 'МГИМО',
  kfu: 'Казанский федеральный университет',
  sirius: 'Университет «Сириус»',
  ysu: 'Ереванский государственный университет',
  aua: 'Американский университет Армении',
  tsu: 'Тбилисский государственный университет',
  ilia: 'Университет Ильи',
  mit: 'MIT',
  stanford: 'Stanford University',
  jinr: 'ОИЯИ',
  biohackathons: 'Biohackathons community',
  eubic: 'EuBIC-MS',
  elixir: 'ELIXIR',
  mlh: 'Major League Hacking',
  other: 'Другие источники',
  ...Object.fromEntries(northGermany.map(source => [source.organization, source.name])),
};

export const cities = {
  hamburg: 'Гамбург', lueneburg: 'Люнебург', moscow: 'Москва', petersburg: 'Санкт-Петербург',
  kazan: 'Казань', sirius: 'Сириус', dubna: 'Дубна', astana: 'Астана', helsinki: 'Хельсинки',
  goettingen: 'Гёттинген', yerevan: 'Ереван', tbilisi: 'Тбилиси', cambridge: 'Кембридж (США)', stanford: 'Стэнфорд',
};
export const regions = { europe: 'Европа', asia: 'Азия', cis: 'СНГ', northAmerica: 'Северная Америка' };
const organizationCities = {
  itmo: 'petersburg', almazov: 'petersburg', msu: 'moscow', hse: 'moscow', skoltech: 'moscow', mgimo: 'moscow',
  kfu: 'kazan', sirius: 'sirius', jinr: 'dubna', nu: 'astana', helsinki: 'helsinki', goettingen: 'goettingen',
  ysu: 'yerevan', aua: 'yerevan', tsu: 'tbilisi', ilia: 'tbilisi', mit: 'cambridge', stanford: 'stanford',
  ...Object.fromEntries(northGermany.map(source => [source.organization, source.city])),
};
const regionCities = {
  europe: ['hamburg', 'lueneburg', 'moscow', 'petersburg', 'kazan', 'sirius', 'dubna', 'helsinki', 'goettingen', 'tbilisi'],
  asia: ['astana', 'yerevan', 'tbilisi'],
  cis: ['moscow', 'petersburg', 'kazan', 'sirius', 'dubna', 'astana', 'yerevan'],
  northAmerica: ['cambridge', 'stanford'],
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
  ['skoltech-events', 'skoltech', 'Сколтех — мероприятия', 'https://www.skoltech.ru/en/events', 'html', 'skoltech'],
  ['almazov-events', 'almazov', 'Центр Алмазова — анонсы научных мероприятий', 'https://education.almazovcentre.ru/all-news/?tag=anonsymeroptijatiy', 'html'],
  ['almazov-tg', 'almazov', 'ИМО Центра Алмазова — официальный Telegram', 'https://t.me/imo_almazovcentre', 'telegram', '', 'https://t.me/s/imo_almazovcentre'],
  ['mgimo-events', 'mgimo', 'МГИМО — анонсы и объявления', 'https://mgimo.ru/about/news/announce/', 'html'],
  ['mgimo-tg', 'mgimo', 'МГИМО — официальный Telegram', 'https://t.me/mgimo_university', 'telegram', '', 'https://t.me/s/mgimo_university'],
  ['kfu-events', 'kfu', 'КФУ — научно-технические мероприятия', 'https://kpfu.ru/science/konferencii/perechen-nauchno-tehnicheskih-meropriyatij-kfu', 'html', 'kfu'],
  ['sirius-events', 'sirius', 'Сириус — открытые программы и мероприятия', 'https://siriusuniversity.ru/admission/educational-modules-and-activities/', 'html', 'sirius'],
  ['ysu-events', 'ysu', 'YSU — календарь мероприятий', 'https://www.ysu.am/en/events', 'html', 'ysu'],
  ['aua-events', 'aua', 'AUA — календарь мероприятий', 'https://newsroom.aua.am/events/category/events-calendar/', 'json', 'tribe', 'https://newsroom.aua.am/wp-json/tribe/events/v1/events?per_page=20'],
  ['tsu-events', 'tsu', 'TSU — календарь мероприятий', 'https://www.tsu.ge/en', 'html', 'tsu'],
  ['ilia-events', 'ilia', 'Ilia State University — мероприятия', 'https://iliauni.edu.ge/en/siaxleebi-8/gonisdziebebi-346', 'html', 'ilia', 'https://iliauni.edu.ge/en'],
  ['mit-online', 'mit', 'MIT — открытые онлайн-мероприятия', 'https://calendar.mit.edu/', 'json', 'localist', 'https://calendar.mit.edu/api/2/events?days=90&pp=60&experience=virtual'],
  ['stanford-online', 'stanford', 'Stanford — открытые онлайн-мероприятия', 'https://events.stanford.edu/', 'json', 'localist', 'https://events.stanford.edu/api/2/events?days=90&pp=60&experience=virtual'],
  ['tg-studygrants', 'telegram', '@studygrants', 'https://t.me/studygrants', 'telegram', '', 'https://t.me/s/studygrants'],
  ['tg-sci-career', 'telegram', '@sci_career', 'https://t.me/sci_career', 'telegram', '', 'https://t.me/s/sci_career'],
  ['tg-blastim', 'telegram', '@blastim', 'https://t.me/blastim', 'telegram', '', 'https://t.me/s/blastim'],
  ['tg-biotech-deal', 'telegram', '@BiotechDealWatch', 'https://t.me/BiotechDealWatch', 'telegram', '', 'https://t.me/s/BiotechDealWatch'],
  ['tg-worldabroad', 'telegram', '@worldabroad', 'https://t.me/worldabroad', 'telegram', '', 'https://t.me/s/worldabroad'],
  ['msu-sciclub', 'msu', 'Чат научного клуба ФББ МГУ', 'https://t.me/sciclub_fbb_msu', ''],
].map(([id, organization, name, url, reader, calendar, feedUrl]) => ({
  id, organization, name, url, reader, feedUrl: feedUrl ?? url, ...(calendar ? { calendar } : {}),
  ...(calendar === 'helsinki' ? { articleOrigins: ['https://tapahtumat.helsinki.fi'] } : {}),
  ...(reader === 'telegram' ? { eventPostsOnly: true } : {}),
}));

export const sourceDirectory = [
  ...existing.map(source => ({
    ...source, organization: source.scope === 'itmo' ? 'itmo' : existingOrganizations[source.id] ?? 'other',
  })),
  ...sources,
  ...northGermany,
];

export function sourceCity(organization) { return organizationCities[organization]; }

const bySourceId = new Map(sourceDirectory.map(source => [source.id, source]));
export function matchesSourceScope(item, scopes) {
  const organization = bySourceId.get(item.sourceId)?.organization;
  const city = sourceCity(organization);
  return scopes.some(scope =>
    scope === 'org:' + organization || scope === 'city:' + city ||
    (scope.startsWith('region:') && regionCities[scope.slice(7)]?.includes(city)));
}

const defaultIds = [
  'itmo-events', 'itmo-announces', 'itmo-biotech-tg', 'msu-lomonosov', 'hse-events', 'nu-events',
  'helsinki-events', 'goettingen-events', 'jinr-news', 'global-biohackathons',
  'tg-studygrants', 'tg-sci-career', 'tg-blastim', 'tg-biotech-deal', 'tg-worldabroad',
  'skoltech-events', 'almazov-tg', 'mgimo-tg', 'kfu-events', 'sirius-events',
  'ysu-events', 'aua-events', 'tsu-events', 'ilia-events', 'mit-online', 'stanford-online',
  ...northGermany.filter(source => source.reader).map(source => source.id),
];

export const sourceBatchSize = 10;
const sourceBatchCount = 5;

export function selectedSources(value) {
  const ids = value?.trim() ? [...new Set(value.split(',').map(id => id.trim()).filter(Boolean))] : defaultIds;
  const chosen = ids.map(id => sourceDirectory.find(source => source.id === id && source.reader));
  if (!ids.length || ids.length > sourceBatchCount * sourceBatchSize || chosen.some(source => !source)) {
    throw new Error('BOT_SOURCE_IDS: укажите до 50 идентификаторов читаемых лент.');
  }
  return chosen;
}

export function groupedSources(sources) {
  return Object.entries(organizations).flatMap(([id, name]) => {
    const items = sources.filter(source => (source.organization ?? 'other') === id);
    return items.length ? [{ id, name, items }] : [];
  });
}
