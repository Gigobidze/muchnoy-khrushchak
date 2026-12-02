import { getStore } from '@netlify/blobs';
import { collectCatalog, initialCatalog } from './catalog.mjs';
import { selectedSources, sourceBatchSize } from './source-directory.mjs';
import { readRecord, startJob, writeRecord } from './storage.mjs';

export function scheduledScan(batch) {
  return async () => {
    const sources = selectedSources(process.env.BOT_SOURCE_IDS)
      .slice(batch * sourceBatchSize, (batch + 1) * sourceBatchSize);
    if (!sources.length) return new Response(null, { status: 204 });
    const store = getStore('muchnoy-khrushchak');
    if (!await startJob(store, 'scan')) return new Response(null, { status: 204 });
    const previous = await readRecord(store, 'catalog');
    const { catalog, changed, failed } = await collectCatalog(previous?.data ?? initialCatalog, sources);
    if ((!previous || changed) && !await writeRecord(store, 'catalog', catalog, previous)) {
      throw new Error('Каталог изменился во время проверки.');
    }
    console.log('New events:', catalog.sequence - (previous?.data.sequence ?? 0), 'Unavailable sources:', failed.join(', ') || 'none');
    return new Response(null, { status: 204 });
  };
}
