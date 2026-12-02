import { getStore } from '@netlify/blobs';
import { startJob } from '../lib/storage.mjs';
import { deliverNews, telegramClient, telegramRequest } from '../lib/telegram.mjs';

export default async function notify() {
  const store = getStore('muchnoy-khrushchak');
  if (!await startJob(store, 'notify')) return new Response(null, { status: 204 });
  const client = telegramClient((method, body) => telegramRequest(process.env.TELEGRAM_BOT_TOKEN, method, body));
  const delivered = await deliverNews(store, client.send);
  console.log('Digests sent:', delivered);
  return new Response(null, { status: 204 });
}
