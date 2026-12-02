import '../../android/assets/mobile-core.js';
import seed from '../../desktop/seed.json' with { type: 'json' };
import { eventTopics } from './topics.mjs';

const core = globalThis.KhrushchakCore;
export const seedCards = seed.events.map((event, index) => ({
  ...event, sequence: 1_000_000 + index, title: event.name,
  url: event.sources[0]?.url ?? '', source: event.organizer, text: event.summary,
}));

const audienceMatchers = [
  ['school', /школьник|учащ.{0,12}школ|старшеклассник|\bhigh[- ]school\b|\bsecondary school\b/i],
  ['bachelor', /бакалавр|\bundergraduates?\b|\bbachelor/i],
  ['master', /магистран|магистратур|\bmaster(?:'s|s)?\b/i],
  ['phd', /аспиран|докторан|\bph\.?d\b|\bdoctoral\b/i],
  ['open', /люб(?:ой|ого|ые|ых)\s+(?:уровень|уровня|желающ)|все\s+желающ|для\s+всех\s+желающ|\bopen to (?:anyone|everyone|all levels)\b/i],
];
const audienceCue = /приглаша|допуска|ориентирова|аудитори|участв|заявк|предназнач|адресован|(?:^|[\s(])для[\s:]|are welcome|open to|eligible|audience|designed for|aimed at/i;
const feeCue = /стоимость\s+(?:участия|регистрации)|(?:регистрационн|организационн)\S*\s+взнос|плат[аыу]\s+за\s+участи|бесплатн\S*\s+участи|участие.{0,25}(?:стоит|бесплат|платн)|registration fee|participation fee|entry fee|ticket price|participation (?:is )?(?:free|paid)|free to (?:enter|attend|participate)/i;
const currency = /(?:\d[\d.,\s]*\s*(?:₽|руб(?:\.|лей)?|RUB|USD|EUR|GBP|€|\$|£)|[€$£]\s*\d[\d.,\s]*)/gi;
const free = /(?:\bfree\b|бесплатн|без\s+(?:взноса|оплаты))/i;
const negativeFree = /(?:не\s+(?:является\s+)?бесплатн|not\s+free|no\s+free)/i;
const paid = /(?:участие\s+(?:является\s+)?платн|participation (?:is )?paid)/i;

function sentences(html) {
  const cleanBody = String(html).replace(/<(?:nav|footer|aside|script|style|noscript)\b[^>]*>[\s\S]*?<\/(?:nav|footer|aside|script|style|noscript)>/gi, ' ');
  const body = cleanBody.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i)?.[1] ??
    cleanBody.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] ?? cleanBody;
  return body.split(/<\/(?:p|li|div|section|h[1-6]|tr)\s*>|<br\b[^>]*>|(?<=[a-zа-яё]{3})\.\s+(?=[A-ZА-ЯЁ])|[!?]\s+/u)
    .map(core.clean).filter(line => line && line.length <= 1200).slice(0, 250);
}

function formatFrom(lines) {
  const candidates = lines.filter(line => /формат|проводится|провед[её]н|пройд[её]т|состоится|место проведения|will be held|takes place|held (?:in|on)|attendance|format/i.test(line));
  const online = candidates.some(line => /онлайн|дистанционн|\bonline\b|\bremote\b/i.test(line));
  const offline = candidates.some(line => /(?:^|[\s(])очно|офлайн|оффлайн|in.person|\boffline\b/i.test(line));
  if (candidates.some(line => /гибрид|hybrid/i.test(line)) || online && offline) return 'hybrid';
  return online ? 'online' : offline ? 'offline' : 'unknown';
}

export async function inspectDetails(html, item) {
  if (!core.safeUrl(item.url)) return {};
  const lines = sentences(html);
  const parsed = await core.parseHtml(html, item.url, item.title, item.text);
  const facts = Object.fromEntries(core.FIELDS.flatMap(key => {
    const fact = parsed.facts[key];
    return fact?.url && !['type'].includes(key) ? [[key, { ...fact, text: fact.text.replace(/^Фрагмент страницы:\s*/, '').slice(0, 450) }]] : [];
  }));
  const evidence = line => ({ text: line.slice(0, 450), url: item.url, state: 'extracted' });
  const audienceLines = lines.filter(line => audienceCue.test(line) &&
    audienceMatchers.some(([, regex]) => regex.test(line)) && !/(?:не допускаются|не могут участвовать|not eligible)/i.test(line));
  const audience = audienceMatchers.filter(([, regex]) => audienceLines.some(line => regex.test(line))).map(([level]) => level);
  if (audienceLines.length) facts.audience = evidence(audienceLines.join(' '));
  const fees = lines.filter(line => feeCue.test(line));
  const amounts = line => Array.from(line.matchAll(currency), match => match[0].replace(/[^\d]/g, ''));
  const freeLine = fees.find(line => free.test(line) && !negativeFree.test(line) || amounts(line).some(value => /^0+$/.test(value)));
  const costLine = fees.find(line => amounts(line).some(value => /[1-9]/.test(value)) || paid.test(line));
  const price = (freeLine && costLine) || (parsed.price === 'free' && costLine) || (parsed.price === 'paid' && freeLine)
    ? 'unknown' : parsed.price !== 'unknown' ? parsed.price : freeLine ? 'free' : costLine ? 'paid' : 'unknown';
  if (fees.length && (parsed.price === 'unknown' || price === 'unknown')) facts.price = evidence(fees.join(' '));
  const format = item.format || (parsed.format !== 'unknown' ? parsed.format : formatFrom(lines));
  const topics = eventTopics({ ...item, summary: parsed.summary });
  if (!facts.reputation) {
    const reputation = lines.find(line => /аккредитован|признан.{0,35}(?:университет|ассоциаци)|отбор.{0,20}(?:международн|национальн)|accredited|recognized by/i.test(line));
    if (reputation) facts.reputation = evidence(reputation);
  }
  const result = { facts, audience, price, format, topics, organizer: parsed.organizer };
  if (facts.description?.text) result.summary = facts.description.text;
  return result;
}

export function quickDetails(item) {
  const text = core.clean([item.title, item.text].filter(Boolean).join('\n'));
  const escaped = text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  return inspectDetails('<article><p>' + escaped + '</p></article>', item);
}

export function mergeDetails(event, details) {
  if (!details) return;
  event.facts = { ...event.facts, ...details.facts };
  if (details.price !== 'unknown' || !event.price || details.facts?.price) event.price = details.price ?? 'unknown';
  if (details.format !== 'unknown' || !event.format) event.format = details.format ?? 'unknown';
  if (details.audience?.length || !event.audience) event.audience = details.audience ?? [];
  if (details.topics?.length) event.topics = eventTopics({ ...event, topics: [...(event.topics ?? []), ...details.topics] });
  if (details.organizer) event.organizer = details.organizer;
  if (details.summary) event.summary = details.summary;
}
