import assert from 'node:assert/strict';
import test from 'node:test';
import { collectCatalog, initialCatalog, selectedSources } from '../lib/catalog.mjs';
import { answerUpdate, deliverNews } from '../lib/telegram.mjs';
import { startJob } from '../lib/storage.mjs';
import webhook from '../functions/telegram.mjs';

function memoryStore() {
  const records = new Map();
  let version = 0;
  return {
    async getWithMetadata(key) { return structuredClone(records.get(key) ?? null); },
    async setJSON(key, data, { onlyIfMatch, onlyIfNew } = {}) {
      const current = records.get(key);
      if ((onlyIfNew && current) || (onlyIfMatch && onlyIfMatch !== current?.etag)) return { modified: false };
      const etag = String(++version);
      records.set(key, { etag, data: structuredClone(data) });
      return { modified: true, etag };
    },
  };
}

const source = { id: 'lab', name: 'Научный центр', url: 'https://example.org/news/', feedUrl: 'https://example.org/news/', reader: 'html' };
const now = Date.now();
const future = new Date(now + 7 * 86400000).toISOString().slice(0, 10);
const post = 'https://example.org/news/update';
const closed = 'https://example.org/news/summary';
const pages = new Map([
  [source.url, '<main><a href="/news/update?utm_source=feed">Новости исследовательской группы</a><a href="/news/summary">Итоги работы центра</a></main>'],
  [post, '<article><h1>Новости исследовательской группы</h1><p>Научная конференция «Модели будущего» пройдёт ' + future + '. Приглашаем студентов и аспирантов.</p></article>'],
  [closed, '<article><h1>Итоги работы центра</h1><p>Семинар состоялся в прошлом месяце. Организаторы подвели итоги и опубликовали материалы.</p></article>'],
]);

test('scheduled parser saves an announcement from an article and ignores a report and repeated URLs', async () => {
  const requested = [];
  const fetcher = async address => {
    requested.push(address);
    assert(pages.has(address));
    return new Response(pages.get(address));
  };
  const { catalog } = await collectCatalog(initialCatalog, [source], fetcher, now);
  assert.deepEqual(requested, [source.url, post, closed]);
  assert.equal(catalog.events.length, 1);
  assert.equal(catalog.events[0].title, 'Модели будущего');
  assert.equal(catalog.events[0].start, future);
  assert.equal(catalog.events[0].type, 'conference');
  assert.equal(catalog.events[0].url, post);
  assert.equal(catalog.sequence, 1);
  const repeated = await collectCatalog(catalog, [source], fetcher, now + 3_600_000);
  assert.equal(repeated.catalog.events.length, 1);
  assert.deepEqual(requested.slice(3), [source.url]);
});

test('successful catalog reads continue when an article redirects outside the source', async () => {
  const requested = [];
  const fetcher = async address => {
    requested.push(address);
    if (address === post) return Response.redirect('https://outside.example/info');
    return new Response(pages.get(address));
  };
  const { catalog } = await collectCatalog(initialCatalog, [source], fetcher, now);
  assert.equal(catalog.events.length, 0);
  assert(!requested.includes('https://outside.example/info'));
  assert(catalog.reviewed.some(([url, retryAt]) => url === post && retryAt > now));
  assert(selectedSources().some(item => item.id === 'jinr-news'));
  assert.deepEqual(selectedSources('jinr-news,jinr-news').map(item => item.id), ['jinr-news']);
  assert.throws(() => selectedSources('unknown'), /BOT_SOURCE_IDS/);
});

test('private commands, fresh-only subscriptions and digest retry persist across invocations', async () => {
  const store = memoryStore();
  const messages = [];
  const send = async (id, text) => messages.push({ id, text });
  const command = (text, id = 15, type = 'private') => answerUpdate({ message: { chat: { id, type }, text } }, store, [source], send);
  const old = { sequence: 1, title: 'Старая лекция', text: '', url: 'https://example.org/older', type: 'seminar', source: source.name, start: '', end: '', deadline: '' };
  await store.setJSON('catalog', { events: [old], sequence: 1 });
  await command('/subscribe', 15, 'group');
  assert.equal(messages.length, 0);
  await command('/subscribe');
  await command('/subscribe');
  assert.match(messages[1].text, /уже включена/);
  const fresh = { ...old, sequence: 2, title: 'Новая конференция', type: 'conference', start: future, url: post };
  await store.setJSON('catalog', { events: [fresh, old], sequence: 2 });
  await command('/events конференция');
  assert.match(messages.at(-1).text, /Новая конференция/);
  assert.doesNotMatch(messages.at(-1).text, /Старая лекция/);
  await command('/sources');
  assert.match(messages.at(-1).text, /Научный центр/);
  assert.equal(await deliverNews(store, async () => { throw Object.assign(new Error('Retry later'), { code: 429 }); }, now), 0);
  assert.equal(await deliverNews(store, send, now), 1);
  assert.match(messages.at(-1).text, /Новая конференция/);
  assert.doesNotMatch(messages.at(-1).text, /Старая лекция/);
  assert.equal(await deliverNews(store, send, now), 0);
  await command('/unsubscribe');
  assert.equal((await store.getWithMetadata('subscriptions')).data['15'], undefined);
  assert.equal(await deliverNews(store, send, now), 0);
});

test('concurrent scheduled invocations share a lease', async () => {
  const store = memoryStore();
  const attempts = await Promise.all([startJob(store, 'scan', now), startJob(store, 'scan', now)]);
  assert.equal(attempts.filter(Boolean).length, 1);
  assert.equal(await startJob(store, 'scan', now + 50_000), true);
});

test('public webhook requires POST and a matching Telegram secret', async () => {
  const address = 'https://example.org/.netlify/functions/telegram';
  assert.equal((await webhook(new Request(address))).status, 405);
  assert.equal((await webhook(new Request(address, { method: 'POST', body: '{}' }))).status, 403);
  const oldSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
  process.env.TELEGRAM_WEBHOOK_SECRET = 'local-test-webhook-secret';
  try {
    const request = new Request(address, {
      method: 'POST', body: '{',
      headers: { 'X-Telegram-Bot-Api-Secret-Token': 'local-test-webhook-secret' },
    });
    assert.equal((await webhook(request)).status, 400);
  } finally {
    if (oldSecret === undefined) delete process.env.TELEGRAM_WEBHOOK_SECRET;
    else process.env.TELEGRAM_WEBHOOK_SECRET = oldSecret;
  }
});
