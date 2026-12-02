import '../../desktop/web/news-parser.js';
import { isRelevantAnnouncement } from './relevance.mjs';
import { calendarDates } from './university-calendars.mjs';

const parser = globalThis.KhrushchakNewsParser;
const application = /при[её]м\s+заяв|регистрац|дедлайн|(?:подать|оставить)\s+заяв|набор(?:\s+[^.!?]{1,40})?\s+открыт|набор\s+участ|apply\s+(?:now|by)|applications?\s+(?:are\s+)?open|deadline|register\s+(?:now|by)|call for (?:papers|applications)/iu;
const invitation = /приглаша|пригласить|пройд[её]т|состоится|стартует|проводит|join us|will be held|takes place|upcoming|save the date/iu;
const opportunity = /стипенди|исследовательск\p{L}*\s+(?:программ|стажировк)|обмен\p{L}*\s+(?:студент|учащ)|летн\p{L}*\s+программ|\b(?:scholarships?|research (?:program|internship)|student exchange|fellowship)\b/iu;
const announcedEducation = /курс\p{L}*|школ\p{L}*|программ\p{L}*|\b(?:course|school|bootcamp|program(?:me)?)\b/iu;
const report = /^(?:[^\p{L}]*)(?:ваканси|дайджест|итог|подборк|прош[её]л|обзор|подать заявку|как получить|где учиться|\d+\s+(?:полные\s+)?стипенди|\b(?:vacanc\w*|job opening|recap|roundup)\b)|завершил[аои]?[сc][ья]|was held|took place|registration (?:is )?closed|[её]м заявок заверш[её]н|регистрация закрыта/iu;
const enrolment = /поступлен|набор|admissions?|open enrolment/i;
const cancel = /(?:мероприятие|лекция|конференция|вебинар)\s+отмен[её]н|не состоится|\b(?:is|was|has been) cancel(?:l)?ed\b/iu;
const months = 'января февраля марта апреля мая июня июля августа сентября октября ноября декабря'.split(' ');
const dateLabel = new RegExp('^\\s*[^\\p{L}\\p{N}]*?(?:\\d{1,2}(?:\\s*[-–—]\\s*\\d{1,2})?\\s+(?:' +
  months.join('|') + ')|20\\d\\d-\\d\\d-\\d\\d)|^(?:📅|📆|🗓)|^(?:когда|дата проведения)\\s*:', 'iu');
const shortDate = new RegExp('(\\d{1,2})\\s+(' + months.join('|') + ')(?![\\p{L}\\d]|\\s+20\\d\\d)', 'giu');
const escape = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

function datedLine(line, published, isHeadline) {
  if (!isHeadline && !dateLabel.test(line) && !application.test(line) && !invitation.test(line)) return line;
  return line.replace(shortDate, (date, _day, month) => {
    const currentMonth = published.getUTCMonth();
    const eventMonth = months.indexOf(month.toLowerCase());
    const rollover = currentMonth >= 9 && eventMonth <= 2 ? 1 : currentMonth <= 2 && eventMonth >= 9 ? -1 : 0;
    return date + ' ' + (published.getUTCFullYear() + rollover);
  });
}

export function parseChannelEvents(body, source, now) {
  const today = new Date(now).toISOString().slice(0, 10);
  return parser.parse(body, source, 'all', now).flatMap(item => {
    const { lines = [item.title, item.text], ...post } = item;
    post.title = lines.find(line => line.length >= 8 && !/^#[\p{L}\p{N}_]+$/u.test(line) && !dateLabel.test(line))?.slice(0, 220) ?? post.title;
    const opening = [post.title, ...lines.slice(0, 3)].join(' ');
    const recent = Date.parse(post.published) >= now - 60 * 86400000;
    if (report.test(post.title) || cancel.test(post.text) || !recent) return [];
    const published = new Date(post.published);
    const dated = lines.map(line => datedLine(line, published, line === post.title));
    const content = dated.join(' ');
    const registration = parser.registrationInfo(dated);
    const funding = opportunity.test(post.title) && application.test(content);
    const education = (announcedEducation.test(post.title) || enrolment.test(post.title) && announcedEducation.test(opening)) &&
      application.test(content);
    const type = parser.eventType(post.title) || parser.eventType(opening) || (funding || education ? 'education' : '');
    const headlineDates = !application.test(post.title) ? calendarDates(datedLine(post.title, published, true)) : [];
    const labelledDates = dated.filter(line => dateLabel.test(line) && !application.test(line)).map(calendarDates).find(days => days.length) ?? [];
    const [listedStart, listedEnd] = headlineDates.length ? headlineDates : labelledDates;
    if (!type || !(application.test(content) || invitation.test(content) || listedStart)) return [];
    if (post.title.endsWith('?') && !registration.closes && !listedStart) return [];
    let announcement = post;
    try {
      announcement = parser.article('<article>' + dated.map(line => '<p>' + escape(line) + '</p>').join('') + '</article>', post, 'all', now);
    } catch { /* The public post may have a short text caption. */ }
    const start = announcement.start || listedStart || '';
    const end = announcement.end || listedEnd || '';
    const lastDate = end || start || registration.closes?.date;
    if (lastDate && lastDate < today) return [];
    const event = { ...announcement, title: post.title, text: content.slice(0, 1400), eventType: type, start, end,
      directEvent: true, isEvent: true, registration, deadline: registration.closes?.date ?? '' };
    return isRelevantAnnouncement(event) ? [event] : [];
  });
}
