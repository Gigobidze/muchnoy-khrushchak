import { collectCatalog, initialCatalog, inspectSavedPage, sourceDirectory } from './catalog.mjs';
import { seedCards } from './event-data.mjs';
import { addCustomSource, addLink, calendarFile, changePersonal, educationLevels, exportData, facets,
  importData, portableEvent, profileFields, readPersonal, toggle } from './personal.mjs';
import { pinnedPublicFetch } from './public-page.mjs';
import { isRelevantAnnouncement, isRelevantHeadline } from './relevance.mjs';
import { cities, groupedSources, organizations, sourceCity } from './source-directory.mjs';
import { eventListView, eventView } from './views.mjs';
import { compareView, customSourceInput, customSourcesView, customSourceView, eventNoteInput, exportView, facetsView, importInput, linkDirectoryView, linkInput, linkNoteInput,
  linksView, linkView, personalView, profileInput, profileView, promptText, sourceGroupsView } from './user-views.mjs';

const documentLimit = 4_000_000;
const staticActions = new Set(['personal', 'facets', 'compare', 'compare:clear', 'profile', 'profile:level',
  'link:add', 'import', 'export', 'custom', 'custom:add']);
const boundedNote = text => text.trim() === '-' ? '' : text.trim().slice(0, 500);
export const documentView = (filename, type, content) => ({ document: { filename, type, content } });

export function extraAction(value) {
  if (typeof value !== 'string' || Buffer.byteLength(value) > 64) return null;
  if (staticActions.has(value)) return { command: 'workspace', value };
  const [name, first, second] = value.split(':');
  if (name === 'facet' && (value === 'facet:clear' || (Object.hasOwn(facets, first) &&
      (!second || second === 'all' || Object.hasOwn(facets[first], second))))) return { command: 'workspace', value };
  const validGroup = group => ['star', 'all', 'city-hamburg', 'city-lueneburg'].includes(group) || Object.hasOwn(organizations, group);
  if (/^(?:list:(?:base|news|favorites|imported)|links):\d{1,3}$/.test(value) ||
      /^directory:[a-z0-9-]+:\d{1,3}$/.test(value) && validGroup(first) ||
      /^source-star:[a-z0-9-]{1,36}:[a-z0-9-]+:\d{1,3}$/.test(value) && validGroup(second) ||
      /^link:(?:open|note|parse|remove):[a-f0-9]{20}$/.test(value) ||
      /^custom:(?:open|scan|remove):[a-f0-9]{20}$/.test(value) ||
      /^export:(?:catalog|personal)$/.test(value) ||
      (name === 'profile' && ((first === 'level' && (second === 'skip' || Object.hasOwn(educationLevels, second))) ||
        (first === 'edit' && Object.hasOwn(profileFields, second))))) return { command: 'workspace', value };
  return null;
}

export function personalInput(message) {
  const text = message?.text;
  const prompt = message?.reply_to_message?.from?.is_bot ? message.reply_to_message.text : '';
  if (message?.document && (prompt === promptText.import || /\.json$/i.test(message.document.file_name ?? ''))) {
    return { command: 'input', kind: 'import-file', file: message.document };
  }
  if (typeof text !== 'string') return null;
  if (prompt === promptText.import) return { command: 'input', kind: 'import', text };
  if (prompt === promptText.link) return { command: 'input', kind: 'link', text };
  if (prompt === promptText.source) return { command: 'input', kind: 'source', text };
  const note = /^Заметка к (карточке|ссылке) #([a-f0-9]+)\n/.exec(prompt ?? '');
  if (note) return { command: 'input', kind: note[1] === 'карточке' ? 'event-note' : 'link-note', id: note[2], text };
  const field = Object.keys(profileFields).find(key => prompt?.startsWith('Профиль · ' + profileFields[key] + '\n'));
  return field ? { command: 'input', kind: 'profile', field, text } : null;
}

export async function cardCollection(store, chatId) {
  const [record, personal] = await Promise.all([readRecordCatalog(store), readPersonal(store, chatId)]);
  const rawEvents = record.events ?? [];
  const byUrl = new Map(rawEvents.map(event => [event.url, event]));
  const events = rawEvents.filter(isRelevantAnnouncement);
  const news = (record.news ?? []).filter(item => isRelevantHeadline(item, byUrl.get(item.url)));
  return { events, personal, total: [...events, ...personal.events, ...seedCards], news };
}

async function readRecordCatalog(store) {
  return (await store.getWithMetadata('catalog', { type: 'json', consistency: 'strong' }))?.data ?? {};
}

async function inputView(action, store, chatId, client) {
  const { personal, total } = await cardCollection(store, chatId);
  if (action.kind === 'import' || action.kind === 'import-file') {
    let data;
    try {
      if (action.kind === 'import-file') {
        if (action.file.file_size > documentLimit || typeof action.file.file_id !== 'string') throw Error();
        data = await client.downloadJson(action.file.file_id);
      } else {
        if (Buffer.byteLength(action.text) > documentLimit) throw Error();
        data = JSON.parse(action.text);
      }
    } catch {
      return personalView(personal, 'Пришли корректный JSON-файл размером до 4 МБ.');
    }
    const changed = await changePersonal(store, chatId, state => importData(state, data, total));
    return personalView(changed.state, changed.result ?
      'Импортировано карточек: ' + changed.result.added + '. Ссылок: ' + changed.result.links + '.' : 'В JSON отсутствуют карточки или ссылки.');
  }
  const { kind, id, text, field } = action;
  if (kind === 'source') {
    const saved = await changePersonal(store, chatId, state => addCustomSource(state, text));
    return saved.result ? customSourceView(saved.result, 'Источник сохранён.') :
      customSourcesView(saved.state.customSources, 'Нужны название и публичный HTTPS-адрес. Лимит — пять источников.');
  }
  if (kind === 'link') {
    const saved = await changePersonal(store, chatId, state => addLink(state, text));
    return saved.result ? linkView(saved.result, 'Ссылка сохранена.') : linksView(saved.state.links, 0, 'Укажи публичный адрес, начинающийся с HTTPS.');
  }
  if (kind === 'profile') {
    const value = boundedNote(text).slice(0, 100);
    if (field === 'age' && value && !/^(?:[1-9]\d?|1[01]\d|120)$/.test(value)) return profileInput(field);
    const saved = await changePersonal(store, chatId, state => { state.profile[field] = value; });
    return profileView(saved.state.profile);
  }
  if (kind === 'link-note') {
    const saved = await changePersonal(store, chatId, state => {
      const link = state.links.find(item => item.id === id);
      if (link) link.note = boundedNote(text);
      return link;
    });
    return linkView(saved.result);
  }
  const event = total.find(item => item.sequence === Number(id));
  if (!event) return personalView(personal, 'Карточка недоступна.');
  const saved = await changePersonal(store, chatId, state => {
    const note = boundedNote(text);
    if (note) state.notes[id] = note;
    else delete state.notes[id];
  });
  return eventView(event, 'all', 0, 'all', Date.now(), saved.state);
}

export async function cardAction(action, store, chatId) {
  const { personal, total } = await cardCollection(store, chatId);
  const { eventId, verb, filter, page, registration } = action;
  const event = total.find(item => item.sequence === eventId);
  const render = (state = personal, tab = 'main') => eventView(event, filter, page, registration, Date.now(), state, tab);
  if (!event) return render();
  if (verb === 'note') return eventNoteInput(eventId);
  if (verb === 'calendar') {
    const file = calendarFile(event);
    return file ? documentView('khrushchak-deadline.ics', 'text/calendar', file) : render();
  }
  if (verb === 'favorite' || verb === 'compare') {
    const changed = await changePersonal(store, chatId, state => verb === 'favorite'
      ? toggle(state.favorites, eventId) : toggle(state.comparing, eventId, 3));
    if (verb === 'compare' && changed.result === 'full') {
      return compareView(changed.state.comparing.map(id => total.find(item => item.sequence === id)).filter(Boolean));
    }
    return render(changed.state);
  }
  return render(personal, verb);
}

function directory(items, group, state) {
  if (group === 'star') return items.filter(source => state.sources.includes(source.id));
  return items.filter(source => (source.organization ?? 'other') === group);
}

async function scanPersonalSource(source, store, chatId, total) {
  const now = Date.now();
  const attempt = await changePersonal(store, chatId, state => {
    const selected = state.customSources.find(item => item.id === source.id);
    if (!selected || (state.lastSourceCheck ?? 0) > now - 60_000) return false;
    state.lastSourceCheck = now;
    return true;
  });
  if (!attempt.result) return customSourceView(source, 'Следующая проверка доступна через минуту.');
  let catalog;
  try {
    ({ catalog } = await collectCatalog({ ...initialCatalog, reviewed: source.reviewed }, [source], pinnedPublicFetch));
  } catch {
    return customSourceView(source, 'Источник недоступен или формат ленты не распознан.');
  }
  const saved = await changePersonal(store, chatId, state => {
    const selected = state.customSources.find(item => item.id === source.id);
    if (!selected) return 0;
    selected.reviewed = catalog.reviewed.slice(0, 150);
    return importData(state, { events: catalog.events.map(portableEvent) }, total)?.added ?? 0;
  });
  return customSourceView(source, 'Новых карточек: ' + saved.result + '. Открой «Личное → Мои карточки».');
}

export async function workspaceView(action, store, sources, chatId, client) {
  if (action.command === 'input') return inputView(action, store, chatId, client);
  const [name, first, second, third] = action.value.split(':');
  let { personal, total, news } = await cardCollection(store, chatId);
  const allSources = [...new Map([...sourceDirectory, ...sources].map(source => [source.id, source])).values()];
  const monitored = new Set(sources.map(source => source.id));
  const groups = groupedSources(allSources);
  const localCity = group => ['hamburg', 'lueneburg'].includes(sourceCity(group)) ? sourceCity(group) : '';
  const groupView = (group, page) => {
    if (group === 'all') return sourceGroupsView(groups.filter(item => !localCity(item.id)), null, page);
    if (group.startsWith('city-')) {
      const city = group.slice(5);
      return sourceGroupsView(groups.filter(item => localCity(item.id) === city), { id: city, name: cities[city] }, page);
    }
    return linkDirectoryView(directory(allSources, group, personal), group, page, personal,
      group === 'star' ? 'Сохранённые источники' : organizations[group], monitored, localCity(group));
  };
  switch (name) {
    case 'personal': return personalView(personal);
    case 'facets': return facetsView(personal.filters);
    case 'facet':
      if (first === 'clear' || second) {
        const changed = await changePersonal(store, chatId, state => {
          if (first === 'clear') state.filters = {};
          else if (second === 'all') delete state.filters[first];
          else if (first === 'topic') {
            const selected = [].concat(state.filters.topic ?? []);
            toggle(selected, second);
            state.filters.topic = selected;
          } else state.filters[first] = second;
        });
        return facetsView(changed.state.filters, first === 'topic' && second !== 'all' ? 'topic' : undefined);
      }
      return facetsView(personal.filters, first);
    case 'compare':
      if (first === 'clear') ({ state: personal } = await changePersonal(store, chatId, state => { state.comparing = []; }));
      return compareView(personal.comparing.map(id => total.find(event => event.sequence === id)).filter(Boolean));
    case 'list':
      if (first === 'news') return linkDirectoryView(news, 'news', Number(second), personal, 'Новости из источников');
      if (first === 'base') return eventListView('Встроенная база', seedCards, first, Number(second));
      if (first === 'imported') return eventListView('Мои карточки', personal.events, first, Number(second));
      return eventListView('Избранное', personal.favorites.map(id => total.find(event => event.sequence === id)).filter(Boolean), first, Number(second));
    case 'sources': return groupView('all', 0);
    case 'directory': return groupView(first, Number(second));
    case 'source-star':
      if (allSources.some(source => source.id === first)) {
        ({ state: personal } = await changePersonal(store, chatId, state => toggle(state.sources, first)));
      }
      return groupView(second, Number(third));
    case 'profile':
      if (first === 'level' && second) ({ state: personal } = await changePersonal(store, chatId, state => { state.profile.level = second === 'skip' ? '' : second; }));
      if (first === 'edit') return profileInput(second);
      return profileView(personal.profile, first === 'level' && !second);
    case 'custom': {
      if (!first) return customSourcesView(personal.customSources);
      if (first === 'add') return customSourceInput();
      const source = personal.customSources.find(item => item.id === second);
      if (!source) return customSourcesView(personal.customSources, 'Источник недоступен.');
      if (first === 'scan') return scanPersonalSource(source, store, chatId, total);
      if (first === 'remove') {
        const saved = await changePersonal(store, chatId, state => { state.customSources = state.customSources.filter(item => item.id !== second); });
        return customSourcesView(saved.state.customSources);
      }
      return customSourceView(source);
    }
    case 'links': return linksView(personal.links, Number(first));
    case 'link': {
      if (first === 'add') return linkInput();
      const link = personal.links.find(item => item.id === second);
      if (!link) return linksView(personal.links, 0, 'Ссылка уже удалена.');
      if (first === 'note') return linkNoteInput(link.id);
      if (first === 'remove') {
        const changed = await changePersonal(store, chatId, state => { state.links = state.links.filter(item => item.id !== second); });
        return linksView(changed.state.links, 0);
      }
      if (first === 'parse') {
        let parsed;
        try { parsed = await inspectSavedPage(link.url); } catch { return linkView(link, 'Страница недоступна или её содержимое не распознано.'); }
        const changed = await changePersonal(store, chatId, state => {
          const current = state.links.find(item => item.id === second);
          if (!current) return null;
          let found = [...state.events, ...total].find(item => item.url === parsed.url);
          if (!found && state.events.length < 200) {
            found = { ...parsed, sequence: state.nextEvent++ };
            state.events.unshift(found);
          }
          current.title = parsed.title;
          current.eventId = found?.sequence;
          return current;
        });
        return linkView(changed.result, changed.result?.eventId ? 'Страница разобрана.' : 'Личный каталог заполнен.');
      }
      return linkView(link);
    }
    case 'import': return importInput();
    case 'export': return first ? documentView('khrushchak-' + first + '.json', 'application/json', exportData(total, personal, first === 'personal')) : exportView();
    default: return personalView(personal);
  }
}
