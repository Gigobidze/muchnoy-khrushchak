export function registrationWindow(event) {
  const { opens, closes } = event.registration ?? {};
  return { opens, closes: closes ?? (event.deadline ? { date: event.deadline } : null) };
}

function offset(zone) {
  if (zone === 'МСК') return '+03:00';
  if (['Z', 'UTC', 'GMT'].includes(zone)) return 'Z';
  const match = /^(?:UTC|GMT)?([+-])(\d{1,2})(?::?([0-5]\d))?$/.exec(zone ?? '');
  if (!match || Number(match[2]) > 14 || Number(match[2]) === 14 && Number(match[3] ?? 0) > 0) return '';
  return match[1] + match[2].padStart(2, '0') + ':' + (match[3] ?? '00');
}

function instant(moment) {
  if (!moment?.time) return NaN;
  const zoneOffset = offset(moment.zone);
  return zoneOffset ? Date.parse(moment.date + 'T' + moment.time + ':00' + zoneOffset) : NaN;
}
export function deadlineInstant(event) { return instant(registrationWindow(event).closes); }

function relative(moment, now) {
  if (!moment?.date) return null;
  const exact = instant(moment);
  if (Number.isFinite(exact)) return exact > now ? 1 : -1;
  const today = new Date(now).toISOString().slice(0, 10);
  return moment.date === today ? null : moment.date > today ? 1 : -1;
}

export function registrationStatus(event, now = Date.now()) {
  if (event.registrationClosed) return 'closed';
  const { opens, closes } = registrationWindow(event);
  if (opens && closes && (opens.date > closes.date || instant(opens) > instant(closes))) return 'unknown';
  const start = relative(opens, now), end = relative(closes, now);
  if (end === -1) return 'closed';
  if (start === 1) return 'upcoming';
  if (start === -1 && end === 1) return 'open';
  return 'unknown';
}

export function matchesRegistration(event, filter, now) {
  if (filter === 'all') return true;
  if (filter !== 'soon') return registrationStatus(event, now) === filter;
  const { closes } = registrationWindow(event);
  if (relative(closes, now) !== 1) return false;
  const sevenDays = now + 7 * 86400000;
  const deadline = instant(closes);
  return Number.isFinite(deadline) ? deadline <= sevenDays : closes.date <= new Date(sevenDays).toISOString().slice(0, 10);
}
