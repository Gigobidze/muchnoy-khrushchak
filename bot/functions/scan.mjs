import { getStore } from '@netlify/blobs';
import { collectCatalog, initialCatalog, selectedSources } from '../lib/catalog.mjs';
import { readRecord, startJob, writeRecord } from '../lib/storage.mjs';

export default async function scan() {
  const store = getStore('muchnoy-khrushchak');
  if (!await startJob(store, 'scan')) return new Response(null, { status: 204 });
  const previous = await readRecord(store, 'catalog');
  const { catalog, changed, failed } = await collectCatalog(previous?.data ?? initialCatalog, selectedSources(process.env.BOT_SOURCE_IDS));
  if ((!previous || changed) && !await writeRecord(store, 'catalog', catalog, previous)) {
    throw new Error('Каталог изменился во время проверки.');
  }
  console.log('New events:', catalog.sequence - (previous?.data.sequence ?? 0), 'Unavailable sources:', failed.join(', ') || 'none');
  return new Response(null, { status: 204 });
}
