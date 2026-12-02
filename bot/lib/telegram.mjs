import { randomUUID, timingSafeEqual } from 'node:crypto';
import { upcoming } from './catalog.mjs';
import { readRecord, updateSubscriptions } from './storage.mjs';
import { fitsFacets } from './personal.mjs';
import { isRelevantAnnouncement } from './relevance.mjs';
import { matchesSourceScope } from './source-directory.mjs';
import { changeSubscription, subscriptionsAction, subscriptionView } from './subscriptions.mjs';
import { cardAction, cardCollection, extraAction, personalInput, workspaceView } from './workspace.mjs';
import { catalogView, decodeAction, digestView, eventView, filtersView, homeView, labels, registrationFilterView,
  searchInputView, searchPrompt, searchResultsView, sourcesHelpView } from './views.mjs';

export const updateTypes = ['message', 'callback_query'];

export const commands = [
  { command: 'start', description: 'Как пользоваться ботом' },
  { command: 'events', description: 'Последние анонсы или поиск по слову' },
  { command: 'sources', description: 'Список сайтов и лент' },
  { command: 'subscribe', description: 'Получать новые анонсы' },
  { command: 'unsubscribe', description: 'Отключить рассылку' },
  { command: 'personal', description: 'Избранное, сравнение и заметки' },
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
  const download = method === 'downloadJson';
  let url = 'https://api.telegram.org/bot' + token + '/' + method;
  if (download) {
    const path = data.path;
    if (typeof path !== 'string' || !/^[a-z0-9_/-]+\.[a-z0-9]+$/i.test(path)) throw new Error('Путь Telegram-файла повреждён.');
    url = 'https://api.telegram.org/file/bot' + token + '/' + path;
  }
  const options = { method: download ? 'GET' : 'POST', signal: AbortSignal.timeout(download ? 10_000 : 5_000) };
  if (method === 'sendDocument') {
    const { document, chat_id } = data;
    const boundary = 'khr-' + randomUUID();
    const { filename, type, content } = document;
    if (!/^[a-z0-9_.-]+$/i.test(filename) || !/^(?:text\/calendar|application\/json)$/.test(type)) throw new Error('Неверный формат файла.');
    options.headers = { 'Content-Type': 'multipart/form-data; boundary=' + boundary };
    options.body = [
      '--' + boundary, 'Content-Disposition: form-data; name="chat_id"', '', String(chat_id),
      '--' + boundary, 'Content-Disposition: form-data; name="document"; filename="' + filename + '"',
      'Content-Type: ' + type, '', content, '--' + boundary + '--', '',
    ].join('\r\n');
  } else if (!download) {
    options.headers = { 'Content-Type': 'application/json' };
    options.body = JSON.stringify(data);
  }
  try {
    response = await fetcher(url, options);
    if (download) {
      if (!response.ok || !response.body || Number(response.headers.get('content-length')) > 4_000_000) throw Error();
      const reader = response.body.getReader();
      const chunks = [];
      let bytes = 0;
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          bytes += value.length;
          if (bytes > 4_000_000) throw Error();
          chunks.push(value);
        }
      } finally {
        await reader.cancel().catch(() => {});
      }
      return JSON.parse(Buffer.concat(chunks).toString('utf8').replace(/^\uFEFF/, ''));
    }
    result = await response.json();
  } catch {
    throw new Error('Telegram API недоступен.');
  }
  if (!response.ok || !result.ok) {
    const code = result.error_code || response.status;
    throw Object.assign(new Error('Telegram API вернул код ' + code + '.'), { code, description: result.description });
  }
  return result.result;
}

export function telegramClient(request) {
  const withPreviewDisabled = { link_preview_options: { is_disabled: true } };
  const send = (chatId, screen) => request('sendMessage', { ...screen, ...withPreviewDisabled, chat_id: chatId });
  return {
    send,
    document: (chatId, document) => request('sendDocument', { chat_id: chatId, document }),
    async downloadJson(fileId) {
      const file = await request('getFile', { file_id: fileId });
      if (file.file_size > 4_000_000) throw Error('Файл слишком большой.');
      return request('downloadJson', { path: file.file_path });
    },
    async edit(chatId, messageId, screen) {
      try {
        await request('editMessageText', { ...screen, ...withPreviewDisabled, chat_id: chatId, message_id: messageId });
      } catch (error) {
        if (error.code === 400 && /message is not modified/i.test(error.description)) return;
        if (error.code === 400 && /message to edit not found|message can.t be edited/i.test(error.description)) {
          await send(chatId, screen);
          return;
        }
        throw error;
      }
    },
    async acknowledge(id) {
      try {
        await request('answerCallbackQuery', { callback_query_id: id });
      } catch (error) {
        if (error.code !== 400) throw error;
      }
    },
  };
}

function commandFrom(message) {
  const input = personalInput(message);
  if (input) return input;
  if (typeof message?.text !== 'string') return null;
  const match = /^\/([a-z]+)(?:@[a-z0-9_]+)?(?:\s+([\s\S]*))?$/i.exec(message.text);
  if (!match) {
    if (message.reply_to_message?.from?.is_bot && message.reply_to_message.text === searchPrompt) {
      return { command: 'find', query: message.text };
    }
    return null;
  }
  const command = match[1].toLowerCase();
  const query = match[2]?.trim();
  if (command === 'events') return query ? { command: 'find', query } : { command: 'catalog' };
  if (command === 'sources') return { command };
  if (['personal', 'profile', 'import', 'export'].includes(command)) return { command: 'workspace', value: command };
  if (command === 'subscribe' || command === 'unsubscribe') return { command: command === 'subscribe' ? 'sub:on' : 'sub:off' };
  return { command: 'home' };
}

async function resolveView(action, store, sources, chatId, client) {
  const { command, filter = 'all', page = 0, registration = 'all' } = action;
  switch (command) {
    case 'workspace':
    case 'input': return workspaceView(action, store, sources, chatId, client);
    case 'card': return cardAction(action, store, chatId);
    case 'search': return searchInputView();
    case 'filters': return filtersView(registration, filter);
    case 'registration': return registrationFilterView(filter);
    case 'sources': return workspaceView({ command: 'workspace', value: 'sources' }, store, sources, chatId, client);
    case 'source-help': return sourcesHelpView();
    case 'sub:on':
    case 'sub:off': {
      const result = await changeSubscription(store, chatId, command === 'sub:on' ? 'all' : 'off');
      return homeView(Boolean(result.subscriber), result.message);
    }
    case 'subscriptions': {
      const result = action.change ? await changeSubscription(store, chatId, action)
        : { subscriber: (await readRecord(store, 'subscriptions'))?.data[chatId] };
      return subscriptionView(result.subscriber, sources, action, result.message);
    }
    case 'catalog':
    case 'find':
    case 'event': {
      const { personal, total } = await cardCollection(store, chatId);
      if (command === 'event') return eventView(total.find(event => event.sequence === action.eventId), filter, page, registration, Date.now(), personal);
      const seen = new Set();
      const unique = total.filter(event => {
        const key = event.url + '|' + event.title.toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      const active = upcoming(unique);
      if (command === 'catalog') {
        const dataset = registration === 'closed' ? unique.filter(event => !event.entityKind || event.entityKind === 'event') : active;
        return catalogView(dataset.filter(event => fitsFacets(event, personal.filters)), filter, page, registration);
      }
      const query = action.query.trim().slice(0, 100);
      const words = query.toLowerCase().split(/\s+/).filter(Boolean);
      const activeIds = new Set(active.map(event => event.sequence));
      const results = [...active, ...unique.filter(event => !activeIds.has(event.sequence))].filter(event => {
        const searchable = [event.title, event.source, event.organizer, labels[event.type], event.text, event.summary,
          event.facts?.audience?.text].join(' ').toLowerCase();
        return fitsFacets(event, personal.filters) && words.every(word => searchable.includes(word));
      });
      return searchResultsView(results, query);
    }
    default: {
      const subscriptions = (await readRecord(store, 'subscriptions'))?.data ?? {};
      return homeView(Boolean(subscriptions[chatId]));
    }
  }
}

export async function answerUpdate(update, store, sources, client) {
  const callback = update?.callback_query;
  const message = callback?.message ?? update?.message;
  const id = message?.chat?.id;
  if (message?.chat?.type !== 'private' || !Number.isSafeInteger(id) || id <= 0) return;
  if (callback && (callback.from?.id !== id || typeof callback.id !== 'string')) return;
  const action = callback ? decodeAction(callback.data) ?? subscriptionsAction(callback.data) ?? extraAction(callback.data) : commandFrom(message);
  if (callback) await client.acknowledge(callback.id);
  if (!action) return;
  const screen = await resolveView(action, store, sources, id, client);
  if (screen.document) {
    await client.document(id, screen.document);
  } else if (callback && !screen.reply_markup?.force_reply && Number.isSafeInteger(message.message_id)) {
    await client.edit(id, message.message_id, screen);
  } else {
    await client.send(id, screen);
  }
}

export async function deliverNews(store, send, now = Date.now()) {
  const [catalogRecord, subscriptionsRecord] = await Promise.all([
    readRecord(store, 'catalog'), readRecord(store, 'subscriptions'),
  ]);
  if (!catalogRecord || !subscriptionsRecord) return 0;
  const { events, sequence, news = [], newsSequence = 0 } = catalogRecord.data;
  const subscribers = Object.entries(subscriptionsRecord.data)
    .filter(([, subscriber]) => subscriber.cursor < sequence || (subscriber.scopes?.length && (subscriber.newsCursor ?? 0) < newsSequence));
  const active = upcoming(events.filter(isRelevantAnnouncement), now);
  const updates = [];
  let delivered = 0;
  for (let offset = 0; offset < subscribers.length; offset += 8) {
    await Promise.all(subscribers.slice(offset, offset + 8).map(async ([id, subscriber]) => {
      const scopes = subscriber.scopes ?? [];
      const events = active.filter(event => event.sequence > subscriber.cursor && (!scopes.length || matchesSourceScope(event, scopes)));
      const eventUrls = new Set(events.flatMap(event => [event.url, event.eventUrl]));
      const headlines = scopes.length ? news.filter(item => item.sequence > (subscriber.newsCursor ?? 0) &&
        !eventUrls.has(item.url) && matchesSourceScope(item, scopes)) : [];
      try {
        if (events.length || headlines.length) {
          await send(Number(id), digestView(events, headlines));
          delivered++;
        }
        updates.push({ id, joined: subscriber.joined, cursor: sequence, newsCursor: newsSequence });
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
        else {
          current.cursor = Math.max(current.cursor, update.cursor);
          if (current.scopes?.length) current.newsCursor = Math.max(current.newsCursor ?? 0, update.newsCursor);
        }
        changed = true;
      }
      return { changed };
    });
  }
  return delivered;
}
