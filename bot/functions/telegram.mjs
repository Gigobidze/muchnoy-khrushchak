import { getStore } from '@netlify/blobs';
import { selectedSources } from '../lib/catalog.mjs';
import { answerUpdate, sendMessage, validSecret } from '../lib/telegram.mjs';

export default async function webhook(request) {
  if (request.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } });
  if (!validSecret(process.env.TELEGRAM_WEBHOOK_SECRET, request.headers.get('X-Telegram-Bot-Api-Secret-Token'))) {
    return new Response(null, { status: 403 });
  }
  if (Number(request.headers.get('content-length')) > 128_000) return new Response(null, { status: 413 });
  let update;
  try { update = await request.json(); } catch { return new Response(null, { status: 400 }); }
  const store = getStore('muchnoy-khrushchak');
  await answerUpdate(update, store, selectedSources(process.env.BOT_SOURCE_IDS),
    (id, text) => sendMessage(process.env.TELEGRAM_BOT_TOKEN, id, text));
  return new Response(null, { status: 204 });
}
