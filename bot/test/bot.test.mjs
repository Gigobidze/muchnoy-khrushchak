import assert from 'node:assert/strict';
import test from 'node:test';
import { collectCatalog, initialCatalog, selectedSources } from '../lib/catalog.mjs';
import { answerUpdate, deliverNews, telegramClient, telegramRequest, updateTypes } from '../lib/telegram.mjs';
import { startJob } from '../lib/storage.mjs';
import { matchesRegistration, registrationStatus } from '../lib/registration.mjs';
import { inspectDetails, seedCards } from '../lib/event-data.mjs';
import { cardCollection } from '../lib/workspace.mjs';
import { isRelevantAnnouncement } from '../lib/relevance.mjs';
import { groupedSources, matchesSourceScope, sourceBatchSize, sourceDirectory } from '../lib/source-directory.mjs';
import { changeSubscription } from '../lib/subscriptions.mjs';
import { fitsFacets } from '../lib/personal.mjs';
import { eventTopics } from '../lib/topics.mjs';
import { parseUniversityCalendar } from '../lib/university-calendars.mjs';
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

test('ITMO calendar skips leisure listings and still keeps scientific and educational events', async () => {
  const itmo = { id: 'itmo-events', name: 'ITMO.Events', url: 'https://itmo.events/', feedUrl: 'https://itmo.events/', reader: 'html' };
  const holiday = itmo.url + 'events/101';
  const academic = itmo.url + 'events/102';
  const generic = itmo.url + 'events/103';
  const retrieved = [];
  const fetcher = async address => {
    retrieved.push(address);
    if (address === itmo.url) return new Response('<main><a href="/events/101">ЁЛКА ИТМО 2026</a>' +
      '<a href="/events/102">Хакатон по биоинформатике</a><a href="/events/103">Открытая встреча сообщества</a></main>');
    const title = address === academic ? 'Хакатон по биоинформатике' : 'Открытая встреча сообщества';
    return new Response('<article><h1>' + title + '</h1><p>Мероприятие состоится ' + future + '. Приглашаем всех желающих на встречу в кампусе.</p></article>');
  };
  const { catalog } = await collectCatalog(initialCatalog, [itmo], fetcher, now);
  assert.deepEqual(catalog.events.map(event => event.url), [academic]);
  assert.deepEqual(catalog.news.map(item => item.url), [academic]);
  assert(!retrieved.includes(holiday));
  assert(retrieved.includes(generic));
  assert(isRelevantAnnouncement({ title: 'Бар молодых учёных', type: 'event' }));
  assert(isRelevantAnnouncement({ title: 'Новогодний хакатон по биоинформатике', type: 'hackathon' }));
  assert(!isRelevantAnnouncement({ title: 'Конкурс костюмов на Новый год', type: 'competition' }));
  assert(!isRelevantAnnouncement({ title: 'Прошла конференция молодых учёных', type: 'conference' }));
  const store = memoryStore();
  await store.setJSON('catalog', {
    ...catalog, events: [...catalog.events, { title: 'ЁЛКА ИТМО 2026', type: 'event', url: holiday, sequence: 20 }],
    news: [...catalog.news, { title: 'ЁЛКА ИТМО 2026', url: holiday }],
  });
  const visible = await cardCollection(store, 42);
  assert(visible.events.every(event => event.url !== holiday));
  assert(visible.news.every(item => item.url !== holiday));
  assert.equal((await store.getWithMetadata('catalog')).data.events.length, 2);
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

test('default tracking covers the requested organizations and fits the scheduled batches', () => {
  const active = selectedSources();
  assert(active.length <= 5 * sourceBatchSize);
  assert(sourceDirectory.filter(item => item.city === 'hamburg').length >= 60);
  for (const id of ['uhh-local', 'tuhh-local', 'desy-local', 'leuphana-local', 'ikgn-local']) {
    assert(active.some(source => source.id === id), id);
  }
  const groups = groupedSources(sourceDirectory);
  assert.equal(groups.find(group => group.id === 'itmo').items.length, 48);
  assert.equal(active.filter(item => item.organization === 'itmo').length, 3);
  for (const id of ['msu', 'hse', 'nu', 'helsinki', 'goettingen']) {
    assert(active.some(source => source.organization === id));
    assert(groups.find(group => group.id === id).items.length >= 2);
  }
  for (const id of ['skoltech', 'almazov', 'mgimo', 'kfu', 'sirius', 'ysu', 'aua', 'tsu', 'ilia', 'mit', 'stanford']) {
    assert(active.some(source => source.organization === id), id);
  }
  assert.equal(active.filter(item => item.organization === 'telegram').length, 5);
  assert(groups.find(group => group.id === 'msu').items.some(item => item.id === 'msu-sciclub' && !item.reader));
});

test('public event feeds preserve registration dates and skip news, vacancies and expired postings', async () => {
  const [channel] = selectedSources('tg-studygrants');
  const when = Date.parse('2026-12-02T10:00:00Z');
  const post = (id, body) => '<div class="tgme_widget_message_wrap"><div data-post="studygrants/' + id +
    '"><div class="tgme_widget_message_text">' + body + '</div><time datetime="2026-12-01T10:00:00Z"></time></div></div>';
  const feed = post(21, '<b>Стипендия на обучение физике за рубежом</b><br>Приём заявок открыт. Дедлайн 14 января.') +
    post(22, 'Вакансия в лабораторию<br>Работа по биологии. Подать заявку до 08.12.2026.') +
    post(23, 'Научный семинар<br>Регистрация до 30 ноября 2026.') +
    post(24, 'Новость рынка: компания заключила сделку по биотехнологиям.');
  const { catalog } = await collectCatalog(initialCatalog, [channel], async () => new Response(feed), when);
  assert.equal(catalog.events.length, 1);
  assert.equal(catalog.news.length, 1);
  assert.equal(catalog.events[0].registration.closes.date, '2027-01-14');
  assert(fitsFacets(catalog.events[0], { topic: 'education' }));
  assert(!fitsFacets(catalog.events[0], { topic: 'biotech' }));
});

test('US calendars use confirmed online attendance and thematic filters support older cards', async () => {
  const [source] = selectedSources('stanford-online');
  const when = Date.parse('2026-12-02T10:00:00Z');
  const record = (slug, title, experience, category) => ({ event: {
    title, experience, localist_url: 'https://events.stanford.edu/event/' + slug,
    description_text: 'Data Science for Public Health', filters: { event_types: [{ name: category }] },
    event_instances: [{ event_instance: { start: '2026-12-04T10:00:00-08:00' } }],
  } });
  const body = JSON.stringify({ events: [
    record('health', 'Data Science and Public Health Seminar', 'virtual', 'Lecture/Presentation/Talk'),
    record('term', 'End of quarter', 'virtual', 'Academic Dates'),
    record('campus', 'Computer science seminar on campus', 'inperson', 'Class/Seminar'),
  ] });
  const { catalog } = await collectCatalog(initialCatalog, [source], async address =>
    new Response(address === source.feedUrl ? body : null, { status: address === source.feedUrl ? 200 : 503 }), when);
  assert.equal(catalog.events.length, 1);
  assert.equal(catalog.events[0].format, 'online');
  assert.deepEqual(eventTopics(catalog.events[0]).sort(), ['computing', 'medicine']);
  assert(fitsFacets({ title: 'Международное право на семинаре', topics: ['other'] }, { topic: 'politics-law' }));
});

test('official university calendar formats yield event links and published days', async () => {
  const when = Date.parse('2026-12-02T08:00:00Z');
  const samples = {
    msu: '<article class="event-card"><h2 class="event-card__name"><a href="/rus/event/123/">Научная конференция по биоинформатике</a></h2>' +
      '<time itemprop="startDate" datetime="2026-12-04"></time><span itemprop="org">МГУ</span></article>' +
      '<article class="event-card"><h2 class="event-card__name"><a href="/rus/event/234/">Научная конференция</a></h2>' +
      '<time itemprop="startDate" datetime="2026-12-04"></time><span itemprop="org">Другая организация</span></article>',
    hse: '<div class="ann-cards__item" data-id="1"><span>2026-12-04</span><div class="ann-card"><h3 class="ann-card__title">' +
      'Научная конференция <a href="https://we.hse.ru/announcements/123.html">по экономике</a></h3></div></div>',
    nu: '<article class="nu-event-card"><div class="nu-event-title"><a href="/eventsm/conference/">Graduate school conference</a></div>' +
      '<div class="nu-event-category">Conferences</div><div class="nu-event-date-row">Fri, Dec 4, 2026 - Sat, Dec 5, 2026</div></article>' +
      '<article class="nu-event-card nu-event-card-ended"><div class="nu-event-title"><a href="/eventsm/ended/">Old conference already ended</a></div></article>',
    helsinki: '<ds-card class="hy-eventz-card" ds-heading="Molecular biology lecture" ds-url="https://tapahtumat.helsinki.fi/en-FI/page/abc">' +
      '<span class="hy-eventz-card__date">4.12.2026 at 15.00</span></ds-card>',
    goettingen: '<tr><td><a href="/en/50226.html?cid=123&amp;date=2026-12-04">F&uuml;hrung im Forschungslabor</a></td><td>04.12.2026</td></tr>',
  };
  for (const [id, markup] of Object.entries(samples)) {
    const source = selectedSources().find(item => item.organization === id);
    const items = parseUniversityCalendar(markup, source, when);
    assert.equal(items.length, 1, id);
    assert.equal(items[0].start, '2026-12-04', id);
    assert(isRelevantAnnouncement(items[0]), id);
    const { catalog } = await collectCatalog(initialCatalog, [source], async address =>
      new Response(address === source.feedUrl ? markup : 'Unavailable', { status: address === source.feedUrl ? 200 : 503 }), when);
    assert.equal(catalog.events[0].sourceId, source.id, id);
    assert.equal(catalog.events[0].start, '2026-12-04', id);
  }
  const [source] = selectedSources('msu-bio');
  const itemUrl = 'https://bio.msu.ru/2026/12/02/test-seminar';
  const { catalog } = await collectCatalog(initialCatalog, [source], async address => new Response(address === source.feedUrl
    ? '<rss><channel><item><title>Научная конференция по биоинформатике</title><link>' + itemUrl + '</link></item></channel></rss>'
    : '<article><h1>Научная конференция по биоинформатике</h1><p>Конференция состоится 2026-12-04. Приглашаем студентов и исследователей.</p></article>'), when);
  assert(catalog.events.some(event => event.url === itemUrl));
});

test('existing events gain registration dates without changing IDs or subscription sequence', async () => {
  const saved = { sequence: 17, events: [
    { sequence: 17, url: post, source: source.name, title: 'Научный хакатон', type: 'hackathon', start: future, deadline: '' },
  ], reviewed: [[post, now + 86400000]] };
  const fetcher = async address => {
    if (address === source.url) return new Response('Unavailable', { status: 503 });
    assert.equal(address, post);
    return new Response('<article><h1>Научный хакатон</h1><p>Хакатон состоится ' + future +
      '.</p><p>Регистрация с ' + future + ' в 10:00 МСК до ' + future + ' в 22:30 МСК.</p></article>');
  };
  const result = await collectCatalog(saved, [source], fetcher, now);
  assert.equal(result.catalog.sequence, 17);
  assert.equal(result.catalog.events.length, 1);
  assert.equal(result.catalog.events[0].sequence, 17);
  assert.equal(result.catalog.events[0].registration.opens.time, '10:00');
  assert.equal(result.catalog.events[0].registration.closes.time, '22:30');
  assert.equal(saved.events[0].registration, undefined);
});

test('Sirius application deadlines are read from program pages and restored on existing cards', async () => {
  const [sirius] = selectedSources('sirius-events');
  const when = Date.parse('2026-12-02T08:00:00Z');
  const title = 'Медиаосвещение культурных событий';
  const programPath = '/admission/educational-modules-and-activities/drugie-programmi/mediaosveshchenie-kulturnykh-sobytiy/';
  const url = new URL(programPath, sirius.url).href.replace(/\/$/, '');
  const feed = `<a class="events_item" href="${programPath}"><div>Набор открыт</div>
    <div class="events_item-date">14–21 декабря 2026</div><div class="events_item-title">${title}</div>
    <div class="events_item-category">Другие программы</div></a>`;
  const program = `<main><div class="pg_block_title">${title}</div>
    <div class="pg_block_text">Короткая образовательная программа для специалистов по медиакоммуникациям</div>
    <div class="pg_block_date">14–21 декабря 2026</div><a href="/register/">Подать заявку</a>`;
  const deadlineLabel = '<div class="pg_block_date_text">Срок подачи заявки: <span class="pg_block_date">8 декабря 2026</span></div>';
  const scan = (catalog, deadline) => collectCatalog(catalog, [sirius], async address =>
    new Response(address === sirius.feedUrl ? feed : program + deadline + '</main>'), when);

  const { catalog: before } = await scan(initialCatalog, '');
  assert.equal(before.events.length, 1);
  assert.deepEqual(before.events[0].registration, {});
  before.reviewed.push(['details:' + url, when + 86400000]);

  for (const saved of [initialCatalog, before]) {
    const { catalog } = await scan(saved, deadlineLabel);
    assert.equal(catalog.events.length, 1);
    const [event] = catalog.events;
    assert.equal(event.sequence, before.events[0].sequence);
    assert.equal(event.start, '2026-12-14');
    assert.equal(event.end, '2026-12-21');
    assert.equal(event.deadline, '2026-12-08');
    assert.deepEqual(event.registration, { closes: { date: '2026-12-08' } });
  }
});

test('registration filters use the published time zone and keep incomplete windows uncertain', () => {
  const opens = { date: '2026-12-10', time: '10:00', zone: 'МСК' };
  const closes = { date: '2026-12-10', time: '22:30', zone: 'МСК' };
  const event = { registration: { opens, closes } };
  assert.equal(registrationStatus(event, Date.parse('2026-12-10T06:59:00Z')), 'upcoming');
  assert.equal(registrationStatus(event, Date.parse('2026-12-10T07:00:00Z')), 'open');
  assert.equal(registrationStatus(event, Date.parse('2026-12-10T19:30:00Z')), 'closed');
  assert.equal(registrationStatus({ deadline: '2026-12-10' }, Date.parse('2026-12-10T12:00:00Z')), 'unknown');
  assert(matchesRegistration(event, 'soon', Date.parse('2026-12-08T12:00:00Z')));
  assert(!matchesRegistration(event, 'soon', Date.parse('2026-12-01T12:00:00Z')));
});

test('cards extract explicit price, audience, team and format with field-level sources', async () => {
  const parsed = await inspectDetails('<article><p>К участию приглашаются школьники, бакалавры и магистранты.</p>' +
    '<p>Стоимость участия: 1 500 рублей.</p><p>Формат мероприятия: онлайн.</p>' +
    '<p>Команды от 3 до 5 человек.</p><p>Требования к участникам: возраст старше 16 лет.</p></article>',
  { url: post, title: 'Хакатон' });
  assert.deepEqual(parsed.audience, ['school', 'bachelor', 'master']);
  assert.equal(parsed.price, 'paid');
  assert.equal(parsed.format, 'online');
  assert.equal(parsed.facts.price.url, post);
  assert.match(parsed.facts.price.text, /1 500/);
  assert.match(parsed.facts.teamSize.text, /3 до 5/);
  assert.equal(parsed.facts.eligibility.url, post);
  assert.equal((await inspectDetails('<article>Участие бесплатное.</article>', { url: post })).price, 'free');
  assert.equal((await inspectDetails('<article>Стоимость участия: 0 руб.</article>', { url: post })).price, 'free');
  const ambiguous = await inspectDetails('<article>Спикеры — бакалавры. Участие не является бесплатным.</article>', { url: post });
  assert.deepEqual(ambiguous.audience, []);
  assert.notEqual(ambiguous.price, 'free');
  assert.equal(seedCards.length, 93);
});

test('private commands, fresh-only subscriptions and digest retry persist across invocations', async () => {
  const store = memoryStore();
  const messages = [];
  const send = async (id, screen) => messages.push({ id, ...screen });
  const command = (text, id = 15, type = 'private') => answerUpdate({ message: { chat: { id, type }, text } }, store, [source], { send });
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
  assert(messages.at(-1).reply_markup.inline_keyboard.flat().some(button => button.callback_data === 'directory:itmo:0'));
  assert.equal(await deliverNews(store, async () => { throw Object.assign(new Error('Retry later'), { code: 429 }); }, now), 0);
  assert.equal(await deliverNews(store, send, now), 1);
  assert.match(messages.at(-1).text, /Новая конференция/);
  assert.doesNotMatch(messages.at(-1).text, /Старая лекция/);
  assert(messages.at(-1).reply_markup.inline_keyboard.flat().some(button => button.callback_data === 'sub:off'));
  assert.equal(await deliverNews(store, send, now), 0);
  await command('/unsubscribe');
  assert.equal((await store.getWithMetadata('subscriptions')).data['15'], undefined);
  assert.equal(await deliverNews(store, send, now), 0);
});

test('inline navigation edits the same message, filters, opens details, searches and toggles subscriptions', async () => {
  const store = memoryStore();
  const requests = [];
  const client = telegramClient(async (method, body) => requests.push({ method, body }));
  const send = message => answerUpdate({ message: { chat: { type: 'private', id: 15 }, ...message } }, store, [source], client);
  const click = data => answerUpdate({ callback_query: {
    id: 'query-id', from: { id: 15 }, data, message: { message_id: 7, chat: { id: 15, type: 'private' } },
  } }, store, [source], client);
  const buttons = response => response.body.reply_markup.inline_keyboard.flat();
  const events = Array.from({ length: 5 }, (_, i) => ({
    sequence: i + 1, title: 'Доклад <код> & данные ' + (i + 1), type: i === 4 ? 'seminar' : 'conference',
    source: 'Лаборатория', url: post, eventUrl: 'https://example.org/event', text: 'Текст <публикации>',
    start: future, end: '', deadline: future,
  }));
  await store.setJSON('catalog', { events, sequence: 5 });
  assert.deepEqual(updateTypes, ['message', 'callback_query']);
  await send({ text: '/start' });
  assert.equal(requests.at(-1).method, 'sendMessage');
  assert.equal(requests.at(-1).body.parse_mode, 'HTML');
  assert(buttons(requests.at(-1)).some(button => button.callback_data === 'catalog:all:0'));

  await click('catalog:all:0');
  assert.deepEqual(requests.slice(-2).map(item => item.method), ['answerCallbackQuery', 'editMessageText']);
  assert.equal(requests.at(-1).body.message_id, 7);
  assert.match(requests.at(-1).body.text, /Страница 1 из \d+/);
  await click('catalog:all:1');
  assert.match(requests.at(-1).body.text, /Страница 2 из \d+/);
  await click('event:5:all:1');
  assert.match(requests.at(-1).body.text, /<b>Доклад &lt;код&gt; &amp; данные 5<\/b>/);
  assert.match(requests.at(-1).body.text, /<b>Регистрация до<\/b>/);
  assert(buttons(requests.at(-1)).some(button => button.url === post));
  assert(buttons(requests.at(-1)).some(button => button.callback_data === 'catalog:all:1'));

  await click('filters');
  const choose = title => click(buttons(requests.at(-1)).find(button => button.text === title).callback_data);
  await choose('Конференции');
  await choose('Семинары');
  assert(buttons(requests.at(-1)).some(button => button.text === '✓ Конференции'));
  assert(buttons(requests.at(-1)).some(button => button.text === '✓ Семинары'));
  await choose('Показать');
  assert.match(requests.at(-1).body.text, /Конференции, Семинары/);
  assert(buttons(requests.at(-1)).some(button => button.callback_data === 'catalog:mc:1'));
  await click('catalog:seminar:0');
  assert.equal(buttons(requests.at(-1)).filter(button => button.callback_data.startsWith('event:')).length, 1);
  await click('registration:seminar');
  assert(buttons(requests.at(-1)).some(button => button.callback_data === 'catalog:seminar:0:soon'));
  await click('catalog:seminar:0:unknown');
  assert(buttons(requests.at(-1)).some(button => button.callback_data === 'event:5:seminar:0:unknown'));
  await click('sources');
  assert(buttons(requests.at(-1)).some(button => button.callback_data === 'source-help'));
  assert(buttons(requests.at(-1)).some(button => button.text === 'ИТМО (ITMO) · 48'));
  assert(buttons(requests.at(-1)).every(button => !button.url));
  await click('directory:city-lueneburg:0');
  assert(buttons(requests.at(-1)).some(button => button.callback_data === 'directory:leuphana:0'));
  assert(buttons(requests.at(-1)).some(button => button.callback_data === 'subs:city:0:lueneburg:on'));
  await click('directory:itmo:0');
  assert.match(requests.at(-1).body.text, /Страница 1 из 8/);
  assert(buttons(requests.at(-1)).some(button => button.callback_data === 'directory:itmo:1'));
  await click('directory:helsinki:0');
  assert.match(requests.at(-1).body.text, /University of Helsinki/);
  assert(buttons(requests.at(-1)).some(button => button.url === 'https://www.helsinki.fi/en/faculty-science/news/events'));
  await click('search');
  assert.equal(requests.at(-1).method, 'sendMessage');
  assert.equal(requests.at(-1).body.reply_markup.force_reply, true);
  await send({ text: 'данные 5', reply_to_message: { from: { is_bot: true }, text: requests.at(-1).body.text } });
  assert.match(requests.at(-1).body.text, /<b>Поиск<\/b>/);
  assert(buttons(requests.at(-1)).some(button => button.callback_data === 'event:5:all:0'));
  await click('sub:on');
  assert(buttons(requests.at(-1)).some(button => button.callback_data === 'sub:off'));
  await click('sub:off');
  assert(buttons(requests.at(-1)).some(button => button.callback_data === 'sub:on'));
  await click('catalog:unknown:0');
  assert.equal(requests.at(-1).method, 'answerCallbackQuery');
});

test('city, organization and region subscriptions deliver matching announcements and news once', async () => {
  const store = memoryStore();
  await store.setJSON('catalog', { events: [], sequence: 10, news: [], newsSequence: 4 });
  const subscribe = (dimension, key) => changeSubscription(store, 15, { dimension, key, change: 'on' });
  await subscribe('org', 'uhh');
  await subscribe('city', 'hamburg');
  await subscribe('region', 'europe');
  assert(matchesSourceScope({ sourceId: 'nu-events' }, ['region:asia', 'region:cis']));
  assert(!matchesSourceScope({ sourceId: 'mit-online' }, ['region:europe']));
  const openDay = {
    title: 'Tag der offenen Tür', type: 'open-day', sequence: 11,
    start: future, sourceId: 'uhh-local', url: 'https://www.uni-hamburg.de/open-day.html',
  };
  await store.setJSON('catalog', {
    events: [openDay, { ...openDay, sourceId: 'mit-online', sequence: 12, title: 'Open House MIT' }],
    sequence: 12, newsSequence: 7, news: [
      { ...openDay, sequence: 5 },
      { title: 'Новости Leuphana', sourceId: 'leuphana-local', url: 'https://www.leuphana.de/news.html', sequence: 6 },
      { title: 'Новости MIT', sourceId: 'mit-online', url: 'https://calendar.mit.edu/news.html', sequence: 7 },
    ],
  });
  const deliveries = [];
  assert.equal(await deliverNews(store, async (_id, screen) => deliveries.push(screen), now), 1);
  assert.equal(await deliverNews(store, async (_id, screen) => deliveries.push(screen), now), 0);
  assert.match(deliveries[0].text, /Tag der offenen Tür/);
  assert.match(deliveries[0].text, /Новости Leuphana/);
  assert.doesNotMatch(deliveries[0].text, /MIT/);
  assert.equal(deliveries[0].text.match(/Tag der offenen Tür/g).length, 1);
});

test('German calendar retains an open day with its official date', () => {
  const [source] = selectedSources('tuhh-local');
  const html = '<div class="termin"><h2><a href="/visit">Tag der offenen Tür im Campus</a>' +
    '<a href="/events/einzeln.php?id=15240" title="Einzelansicht"></a></h2>' +
    '<p class="datum"><strong>05.12.2026</strong></p></div>';
  const [event] = parseUniversityCalendar(html, source, Date.parse('2026-12-02T10:00:00Z'));
  assert.equal(event.eventType, 'open-day');
  assert.equal(event.start, '2026-12-05');
  assert(isRelevantAnnouncement(event));
});

test('concurrent scheduled invocations share a lease', async () => {
  const store = memoryStore();
  const attempts = await Promise.all([startJob(store, 'scan', now), startJob(store, 'scan', now)]);
  assert.equal(attempts.filter(Boolean).length, 1);
  assert.equal(await startJob(store, 'scan', now + 50_000), true);
});

test('personal cards, filters, favorites, comparison, links, notes, JSON and ICS work between chat updates', async () => {
  const store = memoryStore();
  const requests = [];
  const client = telegramClient(async (method, body) => requests.push({ method, body }));
  const chat = id => ({ id, type: 'private' });
  const click = (data, id = 15) => answerUpdate({ callback_query: {
    id: 'query-id', from: { id }, data, message: { message_id: 7, chat: chat(id) },
  } }, store, [source], client);
  const say = (text, reply, id = 15) => answerUpdate({ message: {
    chat: chat(id), text, ...(reply ? { reply_to_message: { from: { is_bot: true }, text: reply } } : {}),
  } }, store, [source], client);
  const last = () => requests.at(-1).body;
  await store.setJSON('catalog', { events: [{
    sequence: 1, title: 'Пробный хакатон', type: 'hackathon', url: post, source: source.name, text: '',
    price: 'paid', audience: ['bachelor'], format: 'online', start: future, deadline: future,
    facts: { price: { text: '1 500 рублей', url: post }, teamSize: { text: '3–5 человек', url: post } },
    registration: { closes: { date: future, time: '21:00', zone: 'МСК' } },
  }], sequence: 1 });
  await click('event:1:all:0');
  assert.match(last().text, /Стоимость<\/b>  1 500 рублей/);
  assert.match(last().text, /Для кого<\/b>  Бакалавриат/);
  await click('card:1:rules:all:0:all');
  assert.match(last().text, /3–5 человек/);
  assert.match(last().text, /href="https:\/\/example.org\/news\/update"/);
  await click('card:1:favorite:all:0:all');
  await click('list:favorites:0');
  assert.match(last().text, /Пробный хакатон/);
  await click('list:favorites:0', 16);
  assert.match(last().text, /Пока пусто/);
  await click('card:1:compare:all:0:all');
  await click('compare');
  assert.match(last().text, /1 500 рублей/);
  await click('card:1:note:all:0:all');
  await say('Заметка участника', last().text);
  assert.match(last().text, /Заметка участника/);
  await click('event:1:all:0', 16);
  assert.doesNotMatch(last().text, /Заметка участника/);
  await click('link:add');
  await say('https://example.net/info?utm_source=x&utm_medium=y', last().text);
  assert.match(last().text, /Ссылка сохранена/);
  const state = (await store.getWithMetadata('user:15')).data;
  assert.equal(state.links[0].url, 'https://example.net/info');
  await click('custom:add');
  await say('Новая лента\nhttps://example.net/feed.xml', last().text);
  assert.match(last().text, /Источник сохранён/);
  assert((await store.getWithMetadata('user:15')).data.customSources.length === 1);
  await click('facet:price:free');
  await click('catalog:hackathon:0');
  assert.doesNotMatch(last().text, /Пробный хакатон/);
  await click('import');
  await say(JSON.stringify({ events: [{ name: 'Личная карточка', url: 'https://example.net/import' }] }), last().text);
  assert.match(last().text, /Импортировано карточек: 1/);
  await click('export:personal');
  assert.equal(requests.at(-1).method, 'sendDocument');
  const exported = JSON.parse(last().document.content);
  assert(exported.events.some(event => event.name === 'Личная карточка'));
  assert(exported.notes['1'] === 'Заметка участника');
  assert(!('profile' in exported));
  await click('card:1:calendar:all:0:all');
  assert.match(last().document.content, /DTSTART:\d{8}T180000Z/);
});

test('Telegram files use multipart upload and bounded JSON downloads', async () => {
  let uploaded;
  await telegramRequest('0:fixture', 'sendDocument', { chat_id: 12, document: {
    filename: 'catalog.json', type: 'application/json', content: '{"title":"Тест"}',
  } }, async (url, options) => {
    const form = await new Request(url, options).formData();
    uploaded = await form.get('document').text();
    assert.equal(form.get('chat_id'), '12');
    return Response.json({ ok: true, result: true });
  });
  assert.equal(uploaded, '{"title":"Тест"}');
  const data = await telegramRequest('0:fixture', 'downloadJson', { path: 'documents/file_1.json' }, async (url, options) => {
    assert.equal(options.method, 'GET');
    assert.match(url, /\/file\/bot0:fixture\/documents\/file_1\.json$/);
    return Response.json({ events: [] });
  });
  assert.deepEqual(data, { events: [] });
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
