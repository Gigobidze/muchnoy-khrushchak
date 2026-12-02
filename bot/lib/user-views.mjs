import { educationLevels, facets, formats, profileFields } from './personal.mjs';
import { registrationWindow } from './registration.mjs';
import { bold, button, catalogButton, clip, escaped, eventAudience, eventDate, eventPrice, menuButton, registrationDate, urlButton, view } from './views.mjs';

const self = () => button('‹ Личное', 'personal');
const action = (label, route) => [button(label, route)];
const prompt = (text, example) => ({ text, reply_markup: { force_reply: true, input_field_placeholder: example } });
const facetLabels = { price: 'Стоимость', audience: 'Аудитория', format: 'Формат', topic: 'Тематика' };

export function personalView(state, status = '') {
  return view('★ ' + bold('Личное') + (status ? '\n\n' + escaped(status) : ''), [
    [button('Избранное · ' + state.favorites.length, 'list:favorites:0'), button('Сравнение · ' + state.comparing.length + '/3', 'compare')],
    [button('Мои ссылки · ' + state.links.length, 'links:0'), button('Мои карточки', 'list:imported:0')],
    [button('Профиль', 'profile'), button('Сохранённые источники', 'directory:star:0')],
    [button('Импорт JSON', 'import'), button('Экспорт JSON', 'export')],
    [menuButton()],
  ]);
}

export function facetsView(filters, field) {
  if (!field) {
    return view(bold('Фильтры карточек'), [
      ...Object.entries(facetLabels).map(([key, title]) => action(title + (filters[key] ? ' · ' + facets[key][filters[key]] : ''), 'facet:' + key)),
      [button('Сбросить', 'facet:clear'), catalogButton()],
    ]);
  }
  const choices = Object.entries(facets[field]).map(([value, name]) =>
    button((filters[field] === value ? '✓ ' : '') + name, 'facet:' + field + ':' + value));
  const rows = Array.from({ length: Math.ceil(choices.length / 2) }, (_, index) => choices.slice(index * 2, index * 2 + 2));
  return view(bold(facetLabels[field]), [...rows, action('Любое значение', 'facet:' + field + ':all'), action('‹ К фильтрам', 'facets')]);
}

export function compareView(events) {
  const items = events.slice(0, 3);
  const text = items.map(event => [
    bold(clip(event.title, 130)),
    'Для кого · ' + escaped(clip(eventAudience(event), 150)),
    'Стоимость · ' + escaped(clip(eventPrice(event), 155)),
    'Формат · ' + escaped(formats[event.format] || 'Не указан'),
    'Даты · ' + escaped(eventDate(event) || 'Не указаны'),
    'Регистрация до · ' + escaped(registrationDate(registrationWindow(event).closes, true)),
  ].join('\n')).join('\n\n');
  return view(bold('Сравнение мероприятий') + '\n\n' + (text || 'Добавь до трёх карточек кнопкой «Сравнить».'),
    [...items.map(event => action(clip(event.title, 35), 'event:' + event.sequence + ':all:0')),
      items.length ? action('Очистить сравнение', 'compare:clear') : [], [self(), catalogButton()]]);
}

export function profileView(profile, showLevel = false) {
  if (showLevel) return view(bold('Уровень учёбы'), [
    ...Object.entries(educationLevels).filter(([level]) => level !== 'open')
      .map(([level, title]) => action((profile.level === level ? '✓ ' : '') + title, 'profile:level:' + level)),
    action('Не указывать', 'profile:level:skip'), action('‹ Профиль', 'profile'),
  ]);
  const lines = [
    bold('Профиль'), '',
    'Уровень учёбы · ' + escaped(educationLevels[profile.level] || 'Не указан'),
    ...Object.entries(profileFields).map(([field, label]) => label + ' · ' + escaped(profile[field] || 'Не указано')),
  ];
  return view(lines.join('\n'), [action('Уровень учёбы', 'profile:level'),
    ...Object.entries(profileFields).map(([field, label]) => action(label, 'profile:edit:' + field)), [self()]]);
}

export const promptText = {
  link: 'Пришли одну публичную HTTPS-ссылку.',
  import: 'Пришли файл JSON из Хрущака или вставь его содержимое ответом на это сообщение.',
  source: 'Пришли название источника и его публичную HTTPS-ссылку на двух строках.',
};
export const linkInput = () => prompt(promptText.link, 'https://…');
export const importInput = () => prompt(promptText.import, 'JSON или файл .json');
export const customSourceInput = () => prompt(promptText.source, 'Название, затем ссылка');
export const eventNoteInput = id => prompt('Заметка к карточке #' + id + '\nНапиши текст. Отправь «-», чтобы очистить.', 'Личная заметка');
export const linkNoteInput = id => prompt('Заметка к ссылке #' + id + '\nНапиши текст. Отправь «-», чтобы очистить.', 'Личная заметка');
export const profileInput = field => prompt('Профиль · ' + profileFields[field] + '\nОтправь «-», чтобы очистить.', profileFields[field]);

export function linksView(links, requestedPage, status = '') {
  const pages = Math.max(1, Math.ceil(links.length / 5));
  const page = Math.min(requestedPage, pages - 1);
  const items = links.slice(page * 5, (page + 1) * 5);
  return view(bold('Мои ссылки') + (status ? '\n\n' + escaped(status) : '') +
    (items.length ? '\nСтраница ' + (page + 1) + ' из ' + pages : '\n\nСохранённых ссылок пока нет.'), [
    action('＋ Сохранить ссылку', 'link:add'),
    ...items.map(link => action(clip(link.title || new URL(link.url).hostname + new URL(link.url).pathname, 36), 'link:open:' + link.id)),
    [page > 0 && button('‹ Назад', 'links:' + (page - 1)), page + 1 < pages && button('Дальше ›', 'links:' + (page + 1))].filter(Boolean), [self()],
  ]);
}

export function linkView(link, status = '') {
  if (!link) return view('Ссылка уже удалена.', [action('‹ Мои ссылки', 'links:0')]);
  return view([
    bold(clip(link.title || new URL(link.url).hostname, 130)), status && escaped(status),
    link.note && bold('Моя заметка') + '\n' + escaped(clip(link.note, 500)),
  ].filter(Boolean).join('\n\n'), [
    [urlButton('↗ Открыть', link.url)].filter(Boolean),
    [button('📝 Заметка', 'link:note:' + link.id), button('Разобрать страницу', 'link:parse:' + link.id)],
    link.eventId ? action('Карточка', 'event:' + link.eventId + ':all:0') : [],
    [button('Удалить ссылку', 'link:remove:' + link.id), button('‹ Мои ссылки', 'links:0')],
  ]);
}

export function exportView() {
  return view(bold('Экспорт JSON'), [
    action('Каталог и анонсы', 'export:catalog'), action('Избранное, ссылки и заметки', 'export:personal'), [self()],
  ]);
}

export function sourceGroupsView(groups) {
  return view('🗂 ' + bold('Источники по организациям') + '\n\nВыбери университет или организацию, чтобы открыть его сайты и каналы.', [
    ...groups.map(group => action(group.name + ' · ' + group.items.length, 'directory:' + group.id + ':0')),
    [button('★ Сохранённые', 'directory:star:0'), button('＋ Мои источники', 'custom')],
    [button('Настройка автосбора', 'source-help'), menuButton()],
  ]);
}

export function customSourcesView(sources, status = '') {
  return view(bold('Мои источники') + '\n\n' + (status ? escaped(status) : 'Добавь до пяти лент. Кнопка «Проверить» загрузит анонсы в «Мои карточки».'),
    [action('＋ Добавить источник', 'custom:add'),
      ...sources.map(source => action(clip(source.name, 40), 'custom:open:' + source.id)), [button('‹ Источники', 'sources'), menuButton()]]);
}

export function customSourceView(source, status = '') {
  if (!source) return customSourcesView([], status || 'Источник недоступен.');
  return view(bold(source.name) + (status ? '\n\n' + escaped(status) : ''), [
    action('Проверить', 'custom:scan:' + source.id),
    [urlButton('↗ Открыть источник', source.url)].filter(Boolean),
    [button('Удалить', 'custom:remove:' + source.id), button('‹ Мои источники', 'custom')],
  ]);
}

export function linkDirectoryView(items, group, requestedPage, state, title, monitored = new Set()) {
  const pages = Math.max(1, Math.ceil(items.length / 6));
  const page = Math.min(requestedPage, pages - 1);
  const sections = items.slice(page * 6, (page + 1) * 6);
  const route = group === 'news' ? 'list:news:' : 'directory:' + group + ':';
  const marker = group !== 'news' && items.some(item => monitored.has(item.id)) ? '\n● В автосборе' : '';
  return view(bold(title) + (sections.length ? '\nСтраница ' + (page + 1) + ' из ' + pages + marker : '\n\nПока пусто.'), [
    ...sections.map(item => [
      urlButton((monitored.has(item.id) ? '● ' : '↗ ') + clip(item.name ?? item.title, 38), item.url),
      group !== 'news' && button(state.sources.includes(item.id) ? '★' : '☆', ['source-star', item.id, group, page].join(':')),
    ].filter(Boolean)),
    [page > 0 && button('‹ Назад', route + (page - 1)), page + 1 < pages && button('Дальше ›', route + (page + 1))].filter(Boolean),
    group === 'news' ? [catalogButton(), menuButton()] : [button('‹ Организации', 'sources'), menuButton()],
  ]);
}
