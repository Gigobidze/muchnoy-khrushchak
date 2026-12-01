import { getStore } from '@netlify/blobs';
import { startJob } from '../lib/storage.mjs';
import { deliverNews, sendMessage } from '../lib/telegram.mjs';

export default async function notify() {
  const store = getStore('muchnoy-khrushchak');
  if (!await startJob(store, 'notify')) return new Response(null, { status: 204 });
  const delivered = await deliverNews(store, (id, text) => sendMessage(process.env.TELEGRAM_BOT_TOKEN, id, text));
  console.log('Digests sent:', delivered);
  return new Response(null, { status: 204 });
}
