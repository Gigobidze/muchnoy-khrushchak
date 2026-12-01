import { randomUUID, timingSafeEqual } from 'node:crypto';
import { upcoming } from './catalog.mjs';
import { readRecord, updateSubscriptions } from './storage.mjs';

const types = {
  hackathon: 'Хакатон',
  olympiad: 'Олимпиада',
  competition: 'Конкурс',
  conference: 'Конференция',
  seminar: 'Семинар / лекция',
  education: 'Школа / интенсив',
  event: 'Мероприятие',
};
const subscriberLimit = 24;
const eventListLimit = 6;

export const commands = [
  { command: 'start', description: 'Как пользоваться ботом' },
  { command: 'events', description: 'Последние анонсы или поиск по слову' },
  { command: 'sources', description: 'Список сайтов и лент' },
  { command: 'subscribe', description: 'Получать новые анонсы' },
  { command: 'unsubscribe', description: 'Отключить рассылку' },
];

export function validSecret(expected, received) {
  if (!expected || !received) return false;
  const first = Buffer.from(expected);
  const second = Buffer.from(received);
  return first.length === second.length && timingSafeEqual(first, second);
}

export async function telegramRequest(token, method, data, fetcher = fetch) {
  if (!/^\d+:[A-Za-z0-9_-]+$/.test(token ?? '')) throw new Error('Не настроен токен Telegram-бота.');
  let response;
  let result;
  try {
    response = await fetcher('https://api.telegram.org/bot' + token + '/' + method, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
      signal: AbortSignal.timeout(5_000),
    });
    result = await response.json();
  } catch {
    throw new Error('Telegram API недоступен.');
  }
  if (!response.ok || !result.ok) {
    const code = result.error_code || response.status;
    throw Object.assign(new Error('Telegram API вернул код ' + code + '.'), { code });
  }
  return result.result;
}

export function sendMessage(token, chatId, text) {
  return telegramRequest(token, 'sendMessage', {
    chat_id: chatId,
    text,
    link_preview_options: { is_disabled: true },
  });
}

function displayDate(date) {
  return date.split('-').reverse().join('.');
}

export function renderEvents(heading, events) {
  const sections = [heading];
  for (const event of events.slice(0, eventListLimit)) {
    const dates = event.start ? displayDate(event.start) + (event.end ? ' — ' + displayDate(event.end) : '') : '';
    const block = [
      event.title,
      [types[event.type] ?? types.event, event.source, dates].filter(Boolean).join(' · '),
      event.deadline && 'Регистрация до ' + displayDate(event.deadline),
      event.text,
      event.url.length <= 1_000 && event.url,
      event.eventUrl && event.eventUrl.length <= 700 && 'Страница мероприятия: ' + event.eventUrl,
    ].filter(Boolean).join('\n');
    if (sections.join('\n\n').length + block.length > 3_800) break;
    sections.push(block);
  }
  const remaining = events.length - sections.length + 1;
  if (remaining > 0) sections.push('Ещё анонсов в каталоге: ' + remaining + '.');
  return sections.join('\n\n');
}

export async function answerUpdate(update, store, sources, send) {
  const message = update?.message;
  const chatId = message?.chat?.id;
  if (message?.chat?.type !== 'private' || !Number.isSafeInteger(chatId) || chatId <= 0) return;
  const match = typeof message.text === 'string' && message.text.match(/^\/([a-z]+)(?:@[a-z0-9_]+)?(?:\s+([\s\S]*))?$/i);
  if (!match) return;
  const command = match[1].toLowerCase();
  const key = String(chatId);
  let answer;
  switch (command) {
    case 'start':
    case 'help':
      answer = 'Мучной Хрущак собирает анонсы университетов и научных центров.\n\n' +
        '/events — свежие анонсы\n/events семинар — поиск\n/sources — ленты\n' +
        '/subscribe — получать новые анонсы\n/unsubscribe — отключить рассылку';
      break;
    case 'events': {
      const { events = [] } = (await readRecord(store, 'catalog'))?.data ?? {};
      const words = (match[2] ?? '').trim().toLowerCase().slice(0, 100).split(/\s+/).filter(Boolean);
      const found = upcoming(events).filter(event => {
        const searchable = [event.title, event.source, types[event.type], event.text].join(' ').toLowerCase();
        return words.every(word => searchable.includes(word));
      });
      answer = found.length ? renderEvents('Свежие анонсы', found) : 'Подходящих анонсов пока нет.';
      break;
    }
    case 'sources':
      answer = ['Источники автосбора', ...sources.map(source => source.name + '\n' + source.url)].join('\n\n');
      break;
    case 'subscribe': {
      const cursor = (await readRecord(store, 'catalog'))?.data.sequence ?? 0;
      const joined = randomUUID();
      answer = await updateSubscriptions(store, subscriptions => {
        if (subscriptions[key]) return { changed: false, value: 'Рассылка уже включена.' };
        if (Object.keys(subscriptions).length >= subscriberLimit) {
          return { changed: false, value: 'Список подписчиков заполнен. Анонсы доступны через /events.' };
        }
        subscriptions[key] = { cursor, joined };
        return { changed: true, value: 'Рассылка включена. Пришлю новые анонсы после проверки источников.' };
      });
      break;
    }
    case 'unsubscribe':
      answer = await updateSubscriptions(store, subscriptions => {
        const changed = Boolean(subscriptions[key]);
        delete subscriptions[key];
        return { changed, value: 'Рассылка отключена.' };
      });
      break;
    default:
      answer = 'Список команд доступен через /start.';
  }
  await send(chatId, answer);
}

export async function deliverNews(store, send, now = Date.now()) {
  const [catalogRecord, subscriptionsRecord] = await Promise.all([
    readRecord(store, 'catalog'), readRecord(store, 'subscriptions'),
  ]);
  if (!catalogRecord || !subscriptionsRecord) return 0;
  const { events, sequence } = catalogRecord.data;
  const subscribers = Object.entries(subscriptionsRecord.data)
    .filter(([, subscriber]) => subscriber.cursor < sequence);
  const active = upcoming(events, now);
  const updates = [];
  let delivered = 0;
  for (let offset = 0; offset < subscribers.length; offset += 8) {
    await Promise.all(subscribers.slice(offset, offset + 8).map(async ([id, subscriber]) => {
      const events = active.filter(event => event.sequence > subscriber.cursor);
      try {
        if (events.length) {
          await send(Number(id), renderEvents('Новые мероприятия', events));
          delivered++;
        }
        updates.push({ id, joined: subscriber.joined, cursor: sequence });
      } catch (error) {
        if (error.code === 403) updates.push({ id, joined: subscriber.joined, blocked: true });
        else console.warn('Telegram delivery will be retried:', error.code ?? 'network');
      }
    }));
  }
  if (updates.length) {
    await updateSubscriptions(store, subscriptions => {
      let changed = false;
      for (const update of updates) {
        const current = subscriptions[update.id];
        if (current?.joined !== update.joined) continue;
        if (update.blocked) delete subscriptions[update.id];
        else current.cursor = Math.max(current.cursor, update.cursor);
        changed = true;
      }
      return { changed };
    });
  }
  return delivered;
}
