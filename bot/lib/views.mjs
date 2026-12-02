import { matchesRegistration, registrationStatus, registrationWindow } from './registration.mjs';
import { educationLevels, formats, prices } from './personal.mjs';
import { eventTopics, topics } from './topics.mjs';
import { isOpenDay } from './relevance.mjs';

export const labels = {
  hackathon: 'Хакатон',
  olympiad: 'Олимпиада',
  competition: 'Конкурс',
  conference: 'Конференция',
  seminar: 'Семинар / лекция',
  education: 'Школа / интенсив',
  event: 'Мероприятие',
  'open-day': 'День открытых дверей',
};

const filters = {
  all: 'Все',
  hackathon: 'Хакатоны',
  olympiad: 'Олимпиады',
  conference: 'Конференции',
  seminar: 'Семинары',
  competition: 'Конкурсы',
  education: 'Школы',
  event: 'Другие мероприятия',
  'open-day': 'Дни открытых дверей',
};
const categoryKeys = Object.keys(filters).filter(key => key !== 'all');
const categoryBit = key => 1 << categoryKeys.indexOf(key);
function categoryMask(value) {
  if (value === 'all') return 0;
  if (categoryKeys.includes(value)) return categoryBit(value);
  if (!/^m[0-9a-f]{1,2}$/.test(value)) return -1;
  const mask = Number.parseInt(value.slice(1), 16);
  return mask > 0 && mask < (1 << categoryKeys.length) ? mask : -1;
}
const encodeCategories = mask => mask ? 'm' + mask.toString(16) : 'all';
const registrationFilters = {
  all: 'Любой статус',
  open: 'Приём идёт',
  upcoming: 'Откроется позже',
  soon: 'Дедлайн в ближайшие 7 дней',
  closed: 'Приём завершён',
  unknown: 'Сроки неясны',
};
const pageSize = 4;
export const button = (text, callback_data) => ({ text, callback_data });
export const menuButton = () => button('⌂ Меню', 'home');
const regSuffix = registration => registration === 'all' ? '' : ':' + registration;
export const catalogButton = (filter = 'all', page = 0, label = '📅 Каталог', registration = 'all') =>
  button(label, 'catalog:' + filter + ':' + page + regSuffix(registration));
const searchButton = () => button('🔎 Поиск', 'search');
export const clip = (value, size) => {
  const chars = Array.from(String(value ?? '').replace(/\s+/g, ' ').trim());
  return chars.length > size ? chars.slice(0, size - 1).join('') + '…' : chars.join('');
};
export const escaped = value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
export const bold = value => '<b>' + escaped(value) + '</b>';
const day = value => /^\d{4}-\d{2}-\d{2}$/.test(value) ? value.split('-').reverse().join('.') : '';

export function urlButton(text, value) {
  const url = URL.parse(value ?? '');
  if (url?.protocol !== 'https:' || url.username || url.password || url.href.length > 1500) return null;
  return { text, url: url.href };
}

export function view(text, rows) {
  return { text, parse_mode: 'HTML', reply_markup: { inline_keyboard: rows.filter(row => row.length) } };
}

export function eventDate(event) {
  const start = day(event.start);
  const end = day(event.end);
  return start && end && end !== start ? start + ' — ' + end : start || end;
}

export function registrationDate(moment, showMissing) {
  if (!day(moment?.date)) return 'Не указано';
  const date = day(moment.date);
  if (!moment.time) return date + (showMissing ? ' · время не указано' : '');
  const zone = moment.zone === 'Z' ? 'UTC' : moment.zone;
  return date + ' в ' + moment.time + (zone ? ' ' + zone : showMissing ? ' · часовой пояс не указан' : '');
}

export function eventAudience(event) {
  const audience = (event.audience ?? []).map(level => educationLevels[level]).filter(Boolean);
  return audience.length ? audience.join(', ') : event.facts?.audience?.text || 'Не указано';
}

export function eventPrice(event) {
  return event.facts?.price?.text || prices[event.price] || 'Не указано';
}

function entries(events) {
  return events.map((event, index) => {
    const when = eventDate(event);
    const { opens, closes } = registrationWindow(event);
    return [
      bold((index + 1) + '. ' + clip(event.title, 150)),
      escaped([labels[event.type] ?? labels.event, clip(event.source, 45)].filter(Boolean).join(' · ')),
      when && '📅 ' + bold(when),
      escaped([event.price && event.price !== 'unknown' ? prices[event.price] : '', event.audience?.length ? clip(eventAudience(event), 65) : ''].filter(Boolean).join(' · ')),
      [opens && 'С ' + bold(registrationDate(opens, false)), closes && 'До ' + bold(registrationDate(closes, false))].filter(Boolean).join('\n'),
    ].filter(Boolean).join('\n');
  }).join('\n\n');
}

function detailButtons(events, filter, page, registration = 'all') {
  return events.map((event, i) => [
    button((i + 1) + ' · ' + clip(event.title, 32), 'event:' + event.sequence + ':' + filter + ':' + page + regSuffix(registration)),
  ]);
}

export function homeView(subscribed, status) {
  return view([
    '🔬 ' + bold('Мучной Хрущак'),
    'Анонсы университетов и научных центров.',
    status ? bold(status) : 'Рассылка: ' + bold(subscribed ? 'включена' : 'выключена'),
  ].join('\n\n'), [
    [catalogButton(), searchButton()],
    [button('📚 Встроенная база', 'list:base:0'), button('📰 Новости', 'list:news:0')],
    [button('🗂 Источники', 'sources'), button('★ Личное', 'personal')],
    [button('🔔 Подписки', 'subscriptions'), subscribed ? button('🔕 Отключить', 'sub:off') : button('Все анонсы', 'sub:on')],
  ]);
}

export function catalogView(events, filter, requestedPage, registration = 'all', now = Date.now()) {
  const mask = categoryMask(filter);
  const categories = categoryKeys.filter(key => mask & categoryBit(key));
  const matching = events.filter(event => (!mask || categories.includes(isOpenDay(event.title) ? 'open-day' : event.type)) &&
    matchesRegistration(event, registration, now));
  const pageCount = Math.max(1, Math.ceil(matching.length / pageSize));
  const page = Math.min(requestedPage, pageCount - 1);
  const items = matching.slice(page * pageSize, (page + 1) * pageSize);
  const summary = filter === 'all' ? 'Страница ' + (page + 1) + ' из ' + pageCount
    : categories.map(key => filters[key]).join(', ') + ' · страница ' + (page + 1) + ' из ' + pageCount;
  const registrationLabel = registration === 'all' ? '' : '\nРегистрация: ' + bold(registrationFilters[registration]);
  return view('📅 ' + bold('Свежие анонсы') + '\n' + escaped(summary) + registrationLabel + '\n\n' +
    (items.length ? entries(items) : 'По этим фильтрам пока пусто.'), [
    ...detailButtons(items, filter, page, registration),
    [page > 0 && catalogButton(filter, page - 1, '‹ Назад', registration),
      page + 1 < pageCount && catalogButton(filter, page + 1, 'Дальше ›', registration)].filter(Boolean),
    [button('☷ Категории', ['categories', filter, registration].join(':')), button('⏳ Регистрация', 'registration:' + filter)],
    [button('Фильтры карточек', 'facets'), searchButton(), menuButton()],
  ]);
}

export function filtersView(registration = 'all', filter = 'all') {
  const mask = categoryMask(filter);
  const options = categoryKeys.map(key => button(
    (mask & categoryBit(key) ? '✓ ' : '') + filters[key],
    ['categories', encodeCategories(mask ^ categoryBit(key)), registration].join(':'),
  ));
  return view('☷ ' + bold('Категории'), [
    options.slice(0, 2), options.slice(2, 4), options.slice(4, 6), options.slice(6),
    [catalogButton(filter, 0, 'Показать', registration), catalogButton('all', 0, 'Сбросить', registration)], [menuButton()],
  ]);
}

export function registrationFilterView(filter) {
  const options = Object.entries(registrationFilters).map(([status, name]) => catalogButton(filter, 0, name, status));
  return view('⏳ ' + bold('Фильтр по регистрации'), [[options[0]], options.slice(1, 3), [options[3]], options.slice(4), [menuButton()]]);
}

const factLabels = {
  description: 'Описание', type: 'Тип', audience: 'Аудитория', eligibility: 'Требования к участникам', dates: 'Даты',
  deadline: 'Срок подачи', price: 'Стоимость участия', participants: 'Число участников', teamSize: 'Размер команды',
  format: 'Формат', location: 'Место проведения', flight: 'Проезд и перелёт', accommodation: 'Проживание',
  meals: 'Питание', otherCosts: 'Другие расходы', certificate: 'Награды и сертификаты', reputation: 'Репутация и признание',
};

function detailFacts(event, keys) {
  return keys.map(key => {
    const fact = event.facts?.[key];
    if (!fact || !fact.url && !['verified', 'na'].includes(fact.state)) return bold(factLabels[key]) + ' · Не указано';
    const url = urlButton('', fact.url)?.url;
    const source = url ? ' · <a href="' + escaped(url).replaceAll('"', '&quot;') + '">источник</a>' : '';
    return bold(factLabels[key]) + source + '\n' + escaped(clip(fact.text, 245));
  }).join('\n\n');
}

export function eventView(event, filter, page, registration = 'all', now = Date.now(), personal = {}, tab = 'main') {
  const back = [catalogButton(filter, page, '‹ К списку', registration), menuButton()];
  if (!event) return view(bold('Анонс уже недоступен.'), [back]);
  const { opens, closes } = registrationWindow(event);
  const links = [
    event.eventUrl !== event.url && urlButton('↗ Страница мероприятия', event.eventUrl),
    urlButton('↗ Исходная публикация', event.url),
  ].filter(Boolean);
  const action = (label, verb) => button(label, ['card', event.sequence, verb, filter, page, registration].join(':'));
  const panels = tab === 'main'
    ? [action('Участие и команда', 'rules'), action('Расходы и награды', 'costs')]
    : [action('‹ Карточка', 'main'), tab === 'rules' ? action('Расходы и награды', 'costs') : action('Участие и команда', 'rules')];
  if (tab !== 'main') {
    const keys = tab === 'rules' ? ['type', 'audience', 'eligibility', 'participants', 'teamSize', 'format', 'location', 'dates', 'deadline']
      : ['price', 'flight', 'accommodation', 'meals', 'otherCosts', 'certificate', 'reputation'];
    return view(bold(clip(event.title, 150)) + '\n\n' + detailFacts(event, keys), [panels, back]);
  }
  const note = personal.notes?.[event.sequence];
  const level = personal.profile?.level;
  const eligible = level && (event.audience ?? []).length ? (event.audience.includes(level) || event.audience.includes('open')
    ? 'Уровень учёбы совпадает с указанной аудиторией.' : 'Твой уровень учёбы отсутствует в указанной аудитории.') : '';
  return view([
    bold(clip(event.title, 250)),
    escaped(labels[event.type] ?? labels.event),
    eventDate(event) && '📅 ' + bold('Дата') + '  ' + escaped(eventDate(event)),
    '\n⏳ ' + bold('Регистрация') + ' · ' + escaped(registrationFilters[registrationStatus(event, now)]),
    'Начало  ' + bold(registrationDate(opens, true)),
    bold('Регистрация до') + '  ' + bold(registrationDate(closes, true)),
    '\n' + bold('Для кого') + '  ' + escaped(clip(eventAudience(event), 230)),
    bold('Стоимость') + '  ' + escaped(clip(eventPrice(event), 230)),
    bold('Формат') + '  ' + escaped(formats[event.format] || 'Не указан'),
    bold('Тематика') + '  ' + escaped(eventTopics(event).map(key => topics[key]).join(', ')),
    eligible && escaped(eligible),
    event.source && '🗂 ' + bold('Источник') + '  ' + escaped(clip(event.source, 100)),
    (event.summary || event.text) && '\n' + escaped(clip(event.summary || event.text, 550)),
    note && '\n📝 ' + bold('Моя заметка') + '\n' + escaped(clip(note, 270)),
  ].filter(Boolean).join('\n'), [
    panels,
    [action(personal.favorites?.includes(event.sequence) ? '★ В избранном' : '☆ В избранное', 'favorite'),
      action(personal.comparing?.includes(event.sequence) ? '✓ В сравнении' : '＋ Сравнить', 'compare')],
    [action('📝 Заметка', 'note'), closes?.date && action('📅 В календарь', 'calendar')].filter(Boolean),
    ...links.map(link => [link]), back,
  ]);
}

export function eventListView(title, events, group, requestedPage) {
  const pages = Math.max(1, Math.ceil(events.length / pageSize));
  const page = Math.min(requestedPage, pages - 1);
  const items = events.slice(page * pageSize, (page + 1) * pageSize);
  return view(bold(title) + (pages > 1 ? '\nСтраница ' + (page + 1) + ' из ' + pages : '') + '\n\n' +
    (items.length ? entries(items) : 'Пока пусто.'), [
    ...detailButtons(items, 'all', 0),
    [page > 0 && button('‹ Назад', 'list:' + group + ':' + (page - 1)),
      page + 1 < pages && button('Дальше ›', 'list:' + group + ':' + (page + 1))].filter(Boolean),
    [button('★ Личное', 'personal'), menuButton()],
  ]);
}

export function sourcesHelpView() {
  return view([
    bold('Как добавить источник'),
    'Владелец бота добавляет общую ленту в <code>bot/lib/source-directory.mjs</code>. Личную ленту можно добавить через «Мои источники».',
    'Укажи уникальный <code>id</code>, название <code>name</code>, адрес <code>url</code> и адрес чтения <code>feedUrl</code>. Для страницы укажи <code>reader: html</code>, для RSS/Atom — <code>reader: rss</code>.',
    'Добавь идентификаторы в <code>BOT_SOURCE_IDS</code> и опубликуй проект заново. Можно выбрать до 50 лент.',
  ].join('\n\n'), [[button('‹ К источникам', 'sources'), menuButton()]]);
}

export const searchPrompt = 'Введи слово или тему для поиска.';

export function searchInputView() {
  return {
    text: searchPrompt,
    reply_markup: { force_reply: true, input_field_placeholder: 'Например, биоинформатика' },
  };
}

export function searchResultsView(events, query) {
  const items = events.slice(0, 6);
  return view('🔎 ' + bold('Поиск') + ' · ' + escaped(clip(query, 100)) + '\n\n' +
    (items.length ? entries(items) : 'Подходящих анонсов пока нет.') +
    (events.length > items.length ? '\n\nПервые ' + items.length + ' из ' + events.length + ' совпадений.' : ''), [
    ...detailButtons(items, 'all', 0), [searchButton(), catalogButton()], [menuButton()],
  ]);
}

export function digestView(events, news = []) {
  const items = events.slice(0, pageSize);
  const headlines = news.slice(0, pageSize);
  const calendar = items.length ? bold('Новые мероприятия') + '\n\n' + entries(items) : '';
  const articles = headlines.length ? bold('Новости из подписок') + '\n\n' + headlines.map(item =>
    '• ' + escaped(clip(item.title, 105)) + ' · ' + escaped(clip(item.source, 45))).join('\n') : '';
  return view('🔔 ' + [calendar, articles].filter(Boolean).join('\n\n') +
    (events.length > items.length ? '\n\nВ каталоге ещё ' + (events.length - items.length) + ' новых анонсов.' : ''), [
    ...detailButtons(items, 'all', 0),
    ...headlines.map(item => [urlButton('↗ ' + clip(item.title, 40), item.url)].filter(Boolean)),
    ...(news.length > headlines.length ? [[button('Все новости', 'list:news:0')]] : []),
    [catalogButton(), button('🔔 Подписки', 'subscriptions'), button('🔕 Отписаться', 'sub:off')],
  ]);
}

export function decodeAction(data) {
  if (typeof data !== 'string' || Buffer.byteLength(data) > 64) return null;
  if (['home', 'filters', 'sources', 'source-help', 'search', 'sub:on', 'sub:off', 'subscriptions'].includes(data)) return { command: data };
  const categories = /^categories:([a-z0-9-]+):([a-z]+)$/.exec(data);
  if (categories && categoryMask(categories[1]) >= 0 && Object.hasOwn(registrationFilters, categories[2])) {
    return { command: 'filters', filter: categories[1], registration: categories[2] };
  }
  const card = /^card:([1-9]\d{0,14}):(main|rules|costs|favorite|compare|note|calendar):([a-z0-9-]+):(\d{1,3}):([a-z]+)$/.exec(data);
  if (card && categoryMask(card[3]) >= 0 && Object.hasOwn(registrationFilters, card[5])) {
    return { command: 'card', eventId: Number(card[1]), verb: card[2], filter: card[3], page: Number(card[4]), registration: card[5] };
  }
  const menu = /^(filters|registration):([a-z0-9-]+)$/.exec(data);
  if (menu?.[1] === 'filters' && Object.hasOwn(registrationFilters, menu[2])) return { command: menu[1], registration: menu[2] };
  if (menu?.[1] === 'registration' && categoryMask(menu[2]) >= 0) return { command: menu[1], filter: menu[2] };
  const match = /^(?:(catalog)|(event):([1-9]\d{0,14})):([a-z0-9-]+):(\d{1,3})(?::([a-z]+))?$/.exec(data);
  if (!match || categoryMask(match[4]) < 0 || match[6] && !Object.hasOwn(registrationFilters, match[6])) return null;
  return { command: match[1] ?? match[2], eventId: Number(match[3]), filter: match[4], page: Number(match[5]), registration: match[6] };
}
