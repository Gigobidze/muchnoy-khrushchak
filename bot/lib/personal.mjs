import '../../android/assets/mobile-core.js';
import { createHash } from 'node:crypto';
import { readRecord, writeRecord } from './storage.mjs';
import { registrationWindow, deadlineInstant } from './registration.mjs';
import { eventTopics, topics } from './topics.mjs';

const core = globalThis.KhrushchakCore;
const personalLimit = 200;
export const educationLevels = {
  school: 'Школьники', bachelor: 'Бакалавриат', master: 'Магистратура', phd: 'Аспирантура', open: 'Все желающие',
};
export const prices = { free: 'Бесплатно', paid: 'Платно', unknown: 'Не указано' };
export const formats = { online: 'Онлайн', offline: 'Очно', hybrid: 'Гибрид', unknown: 'Не указано' };
export const facets = { price: prices, audience: educationLevels, format: formats, topic: topics };
export const profileFields = { university: 'Учебное заведение', year: 'Курс', country: 'Страна обучения', citizenship: 'Гражданство', age: 'Возраст' };
const bounded = (value, limit) => String(value ?? '').trim().slice(0, limit);
const empty = () => ({ favorites: [], comparing: [], links: [], notes: {}, sources: [], customSources: [], filters: {}, profile: {}, events: [], nextEvent: 2_000_000 });

export async function readPersonal(store, chatId) {
  return { ...empty(), ...(await readRecord(store, 'user:' + chatId))?.data };
}

export async function changePersonal(store, chatId, mutate) {
  const key = 'user:' + chatId;
  for (let attempt = 0; attempt < 8; attempt++) {
    const previous = await readRecord(store, key);
    const state = { ...empty(), ...previous?.data };
    const result = mutate(state);
    if (await writeRecord(store, key, state, previous)) return { state, result };
  }
  throw new Error('Не удалось сохранить личные настройки.');
}

export function toggle(values, value, limit = personalLimit) {
  const index = values.indexOf(value);
  if (index >= 0) { values.splice(index, 1); return 'removed'; }
  if (values.length >= limit) return 'full';
  values.unshift(value);
  return 'added';
}

export function fitsFacets(event, filters) {
  const selectedTopics = [].concat(filters.topic ?? []);
  return (!filters.price || (event.price || 'unknown') === filters.price) &&
    (!filters.format || (event.format || 'unknown') === filters.format) &&
    (!filters.audience || (event.audience ?? []).includes(filters.audience)) &&
    (!selectedTopics.length || eventTopics(event).some(topic => selectedTopics.includes(topic)));
}

export function allowedUrl(value) { return core.safeUrl(value); }

export function addLink(state, value) {
  const cleanUrl = allowedUrl(value);
  if (!cleanUrl) return null;
  const parsed = new URL(cleanUrl);
  parsed.hash = '';
  for (const key of [...parsed.searchParams.keys()]) {
    if (/^utm_/i.test(key) || ['fbclid', 'gclid'].includes(key.toLowerCase())) parsed.searchParams.delete(key);
  }
  const url = parsed.href;
  const previous = state.links.find(link => link.url === url);
  if (previous || state.links.length >= personalLimit) return previous ?? null;
  const link = { id: createHash('sha256').update(url).digest('hex').slice(0, 20), url, note: '' };
  state.links.unshift(link);
  return link;
}

export function addCustomSource(state, value) {
  const [name, rawUrl] = value.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const url = allowedUrl(rawUrl);
  if (!name || !url) return null;
  const existing = state.customSources.find(source => source.url === url);
  if (existing || state.customSources.length >= 5) return existing ?? null;
  const parsed = new URL(url);
  const channel = parsed.hostname === 't.me' && /^\/(?:s\/)?([a-z0-9_]{5,})\/?$/i.exec(parsed.pathname)?.[1];
  if (parsed.hostname === 't.me' && !channel) return null;
  const source = { id: createHash('sha256').update(url).digest('hex').slice(0, 20), name: bounded(name, 70), url,
    feedUrl: channel ? 'https://t.me/s/' + channel : url, reader: channel ? 'telegram' : 'html', reviewed: [] };
  state.customSources.unshift(source);
  return source;
}

export function portableEvent(event) {
  const sources = [...(event.sources ?? [])];
  for (const url of [event.url, event.eventUrl, ...Object.values(event.facts ?? {}).map(fact => fact.url)]) {
    if (allowedUrl(url) && !sources.some(source => source.url === url)) sources.push({ title: 'Публикация', url, kind: 'candidate' });
  }
  return {
    id: event.id ?? String(event.sequence), name: event.title, organizer: event.organizer || event.source || '',
    summary: event.summary || event.text || '', type: event.type || 'event', topics: eventTopics(event),
    audience: event.audience ?? [], start: event.start || '', end: event.end || '', deadline: event.deadline || '',
    price: event.price || 'unknown', format: event.format || 'unknown', facts: event.facts ?? {}, sources,
    entityKind: event.entityKind || 'event', archived: Boolean(event.archived), registrationClosed: Boolean(event.registrationClosed),
    registration: event.registration,
  };
}

export function exportData(events, state, personalOnly) {
  const referenced = new Set([...state.favorites, ...state.comparing, ...Object.keys(state.notes).map(Number), ...state.events.map(event => event.sequence)]);
  const included = personalOnly ? events.filter(event => referenced.has(event.sequence)) : events;
  return JSON.stringify({
    format: 'khrushchak-events', version: 1, exportedAt: new Date().toISOString(),
    events: included.map(portableEvent),
    ...(personalOnly ? {
      links: state.links,
      favorites: state.favorites.map(id => events.find(event => event.sequence === id)).filter(Boolean).map(event => portableEvent(event).id),
      notes: Object.fromEntries(included.filter(event => state.notes[event.sequence]).map(event => [portableEvent(event).id, state.notes[event.sequence]])),
    } : {}),
  }, null, 2);
}

function cleanMoment(value) {
  const date = core.datePart(value?.date);
  if (!date) return null;
  const time = /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value?.time) ? value.time : '';
  return { date, ...(time ? { time, zone: bounded(value.zone, 20) } : {}) };
}

export function importData(state, input, known) {
  const rawEvents = Array.isArray(input) ? input : input?.events;
  if (!Array.isArray(rawEvents) && !Array.isArray(input?.links)) return null;
  const index = new Map([...known, ...state.events].filter(event => event.url).map(event => [event.url, event.sequence]));
  const ids = new Map();
  let added = 0, links = 0;
  for (const raw of (rawEvents ?? []).slice(0, personalLimit)) {
    if (!raw || typeof raw !== 'object') continue;
    const title = bounded(raw.name ?? raw.title, 250);
    const sources = (Array.isArray(raw.sources) ? raw.sources : []).slice(0, 12).flatMap(source => {
      const url = allowedUrl(source?.url);
      return url ? [{ title: bounded(source.title, 120), url }] : [];
    });
    const url = sources[0]?.url ?? allowedUrl(raw.url);
    if (!title || !url) continue;
    if (index.has(url)) {
      ids.set(bounded(raw.id, 100), index.get(url));
      continue;
    }
    if (state.events.length >= personalLimit) break;
    const permitted = new Set([url, ...sources.map(source => source.url)]);
    const facts = Object.fromEntries(core.FIELDS.flatMap(key => {
      const fact = raw.facts?.[key], from = allowedUrl(fact?.url);
      return fact?.text && permitted.has(from) ? [[key, { text: bounded(fact.text, 450), url: from }]] : [];
    }));
    const sequence = state.nextEvent++;
    const select = (values, allowed) => (Array.isArray(values) ? values : []).filter(value => Object.hasOwn(allowed, value));
    const event = { sequence, id: bounded(raw.id, 100), title, url, sources, facts,
      source: bounded(raw.organizer ?? raw.source, 120), text: bounded(raw.summary ?? raw.text, 1000),
      type: ['hackathon', 'olympiad', 'conference', 'seminar', 'competition', 'education', 'event', 'open-day'].includes(raw.type) ? raw.type : 'event',
      price: Object.hasOwn(prices, raw.price) ? raw.price : 'unknown',
      format: Object.hasOwn(formats, raw.format) ? raw.format : 'unknown',
      start: core.datePart(raw.start), end: core.datePart(raw.end), deadline: core.datePart(raw.deadline),
      registration: { opens: cleanMoment(raw.registration?.opens), closes: cleanMoment(raw.registration?.closes) },
      audience: select(raw.audience, educationLevels), topics: select(raw.topics, topics),
      archived: raw.archived === true, registrationClosed: raw.registrationClosed === true,
    };
    state.events.unshift(event);
    index.set(url, sequence);
    ids.set(event.id, sequence);
    added++;
  }
  for (const inputLink of (Array.isArray(input?.links) ? input.links : []).slice(0, personalLimit)) {
    const count = state.links.length;
    const link = addLink(state, inputLink?.url);
    if (link && !link.note) link.note = bounded(inputLink.note, 500);
    if (state.links.length > count) links++;
  }
  for (const id of (Array.isArray(input?.favorites) ? input.favorites : []).slice(0, personalLimit)) {
    const sequence = ids.get(String(id));
    if (sequence && !state.favorites.includes(sequence) && state.favorites.length < personalLimit) state.favorites.push(sequence);
  }
  for (const [id, note] of Object.entries(input?.notes ?? {}).slice(0, personalLimit)) {
    const sequence = ids.get(id);
    if (sequence && !state.notes[sequence]) state.notes[sequence] = bounded(note, 500);
  }
  return { added, links };
}

const icsEscape = text => String(text ?? '').replaceAll('\\', '\\\\').replace(/\r?\n/g, '\\n').replaceAll(',', '\\,').replaceAll(';', '\\;');
function foldLine(line) {
  let current = '', rows = [];
  for (const char of line) {
    if (Buffer.byteLength(current + char) > 75) { rows.push(current); current = ' '; }
    current += char;
  }
  return [...rows, current].join('\r\n');
}

export function calendarFile(event) {
  const { closes } = registrationWindow(event);
  if (!closes?.date) return null;
  const time = deadlineInstant(event);
  const utc = date => date.toISOString().replace(/[-:]|\.\d{3}/g, '');
  const dateLine = Number.isFinite(time) ? 'DTSTART:' + utc(new Date(time)) : 'DTSTART;VALUE=DATE:' + closes.date.replaceAll('-', '');
  const context = closes.time ? '\nВремя в публикации: ' + closes.time + (closes.zone ? ' ' + closes.zone : '') : '';
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Khrushchak//Telegram//RU', 'BEGIN:VEVENT',
    'UID:' + createHash('sha256').update(event.url + closes.date).digest('hex').slice(0, 24) + '@khrushchak',
    'DTSTAMP:' + utc(new Date()), dateLine, 'SUMMARY:' + icsEscape('Дедлайн: ' + event.title),
    'DESCRIPTION:' + icsEscape(event.url + context), 'END:VEVENT', 'END:VCALENDAR'].map(foldLine).join('\r\n') + '\r\n';
}
