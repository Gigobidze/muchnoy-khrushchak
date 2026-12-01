export function readRecord(store, key) {
  return store.getWithMetadata(key, { type: 'json', consistency: 'strong' });
}

export async function writeRecord(store, key, value, previous) {
  const condition = previous ? { onlyIfMatch: previous.etag } : { onlyIfNew: true };
  return (await store.setJSON(key, value, condition)).modified;
}

export async function startJob(store, name, now = Date.now()) {
  const key = 'lease-' + name;
  const previous = await readRecord(store, key);
  if (previous?.data.until > now) return false;
  return writeRecord(store, key, { until: now + 45_000 }, previous);
}

export async function updateSubscriptions(store, update) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const previous = await readRecord(store, 'subscriptions');
    const subscriptions = previous?.data ?? {};
    const result = update(subscriptions);
    if (!result.changed || await writeRecord(store, 'subscriptions', subscriptions, previous)) return result.value;
  }
  throw new Error('Не удалось сохранить подписку из-за одновременного изменения.');
}
