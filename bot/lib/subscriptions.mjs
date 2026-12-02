import { randomUUID } from 'node:crypto';
import { cities, organizations, regions, sourceCity } from './source-directory.mjs';
import { readRecord, updateSubscriptions } from './storage.mjs';
import { bold, button, clip, escaped, menuButton, view } from './views.mjs';

const pages = { org: 'Организации', city: 'Города', region: 'Регионы' };
const labels = { org: organizations, city: cities, region: regions };
const subscriberLimit = 24;
const pageSize = 9;
const label = scope => {
  const [dimension, key] = scope.split(':');
  return labels[dimension]?.[key];
};

export function subscriptionsAction(value) {
  if (typeof value !== 'string' || Buffer.byteLength(value) > 64) return null;
  const match = /^subs:(org|city|region):([0-9]{1,3})(?::([a-zA-Z0-9-]+):(on|off))?$/.exec(value);
  if (!match || match[3] && !Object.hasOwn(labels[match[1]], match[3])) return null;
  const [, dimension, page, key, change] = match;
  return { command: 'subscriptions', dimension, page: Number(page), key, change };
}

export async function changeSubscription(store, id, action) {
  const catalog = (await readRecord(store, 'catalog'))?.data;
  const initial = { cursor: catalog?.sequence ?? 0, newsCursor: catalog?.newsSequence ?? 0, joined: randomUUID() };
  return updateSubscriptions(store, subscriptions => {
    const current = subscriptions[id];
    if (action === 'off') {
      if (current) delete subscriptions[id];
      return { changed: Boolean(current), value: { message: 'Рассылка отключена.' } };
    }
    if (!current && Object.keys(subscriptions).length >= subscriberLimit) {
      return { changed: false, value: { message: 'Список подписчиков заполнен.' } };
    }
    if (action === 'all') {
      if (current && !current.scopes?.length) return { changed: false, value: { subscriber: current, message: 'Рассылка уже включена.' } };
      subscriptions[id] = initial;
      return { changed: true, value: { subscriber: initial, message: 'Включена рассылка всех анонсов.' } };
    }
    const scope = action.dimension + ':' + action.key;
    const old = current?.scopes ?? [];
    const scopes = action.change === 'on' ? [...new Set([...old, scope])] : old.filter(key => key !== scope);
    if (scopes.length === old.length) return { changed: false, value: { subscriber: current } };
    if (scopes.length) subscriptions[id] = { ...initial, ...(old.length ? {
      cursor: current.cursor, newsCursor: current.newsCursor,
    } : {}), scopes };
    else delete subscriptions[id];
    return { changed: true, value: { subscriber: subscriptions[id] } };
  });
}

export function subscriptionView(subscriber, sources, action, message = '') {
  const { dimension, page = 0, key: selectedKey } = action;
  const scopes = subscriber?.scopes ?? [];
  const status = scopes.length ? 'Выбрано ' + scopes.length + '\n' + scopes.slice(0, 7).map(scope => '• ' + label(scope)).join('\n')
    : subscriber ? 'Рассылка всех анонсов включена.' : 'Рассылка отключена.';
  if (!dimension) return view(bold('Подписки') + '\n\n' + escaped(message || status) +
    '\n\nВыбери организации, города или регионы. Достаточно совпадения с одной подпиской.', [
    ...Object.entries(pages).map(([id, name]) => [button(name, 'subs:' + id + ':0')]),
    [button('Все анонсы', 'sub:on'), button('Отключить', 'sub:off')], [menuButton()],
  ]);
  const monitored = new Set(sources.map(source => source.organization));
  const covered = new Set([...monitored].map(sourceCity));
  const choices = Object.entries(labels[dimension]).filter(([key]) =>
    dimension === 'region' || (dimension === 'org' ? monitored : covered).has(key) || scopes.includes(dimension + ':' + key));
  const maxPage = Math.max(0, Math.ceil(choices.length / pageSize) - 1);
  const selectedIndex = choices.findIndex(([key]) => key === selectedKey);
  const currentPage = selectedIndex < 0 ? Math.min(maxPage, page) : Math.floor(selectedIndex / pageSize);
  const routes = 'subs:' + dimension + ':';
  return view(bold(pages[dimension]) + '\n\n' + escaped(message || '✓ отмечает включённую подписку.'), [
    ...choices.slice(currentPage * pageSize, (currentPage + 1) * pageSize).map(([key, name]) => {
      const selected = scopes.includes(dimension + ':' + key);
      return [button((selected ? '✓ ' : '＋ ') + clip(name, 49), routes + currentPage + ':' + key + ':' + (selected ? 'off' : 'on'))];
    }),
    [currentPage > 0 && button('‹ Назад', routes + (currentPage - 1)),
      currentPage < maxPage && button('Дальше ›', routes + (currentPage + 1))].filter(Boolean),
    [button('‹ Подписки', 'subscriptions'), menuButton()],
  ]);
}
