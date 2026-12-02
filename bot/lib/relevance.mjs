const academicTypes = new Set(['hackathon', 'olympiad', 'competition', 'conference', 'seminar', 'education', 'open-day']);
export const isOpenDay = title => /д(?:ень|ни|ня)\s+открытых дверей|tag(?:e)? der offenen t[üu]r|hochschulinformationstag|studieninfotag|schnuppertag|\b(?:unitag|open days?|open house|campus day)\b/iu.test(title);
const formalTitle = /хакатон|олимпиад|(?:кейс|case)[\s-]*(?:чемпионат|competition)|конференци|симпозиум|семинар|вебинар|лекци[яиюйе]|(?:зимн|летн|научн|образовательн)\p{L}*\s+школ|\b(?:hackathons?|codeathons?|olympiads?|conferences?|symposia|symposium|workshops?|seminars?|lectures?|webinars?|winter school|summer school|doctoral defen[cs]e|Vorlesung|Vortrag|Tagung|Konferenz|Kolloquium)\b/iu;
const academicContext = /научн|наук[аиуе]|уч[её]н(?:ых|ый|ые|ого)|исследован|исследовател|диссертаци|студенческ\p{L}*\s+стартап|день открыт[ыо]х дверей|профориентаци|ярмарк\p{L}*\s+задач|научпоп|биоинформ|биотех|биоинжен|молекул|геноми|экологи|фотоник|робототех|программирован|машинн\p{L}*\s+обучени|искусственн\p{L}*\s+интеллект|карьера\s+в\s+ИТ|forschung|wissenschaft|molekular|mathematik|archäolog|\b(?:research(?:ers?)?|scientists?|scientific|bioinformatics|biotechnology|genomics|ecology|robotics|science|machine learning|computer science|technology transfer|academic|open day|molecular|mathematics|physics|chemistry|QCD|graph neural networks)\b/iu;
const leisureTitle = /(?:^|[^\p{L}])(?:[её]лк\p{L}*|новогодн\p{L}*|рождественск\p{L}*|дискотек\p{L}*|караоке|кинопоказ\p{L}*|киноклуб\p{L}*|квартирник\p{L}*|вечеринк\p{L}*|концерт\p{L}*|футбол\p{L}*|волейбол\p{L}*|баскетбол\p{L}*)|праздник\s+(?:для|к нам)|нов(?:ый|ого|ым|ому|ом)\s+год(?:а|ом|у|е)?(?:$|[^\p{L}])|конкурс\s+(?:костюм|мем|фотограф)|\b(?:christmas tree|christmas party|holiday party|new year(?:'s)?(?: eve)? (?:party|celebration)|karaoke|movie night|football|volleyball|basketball)\b/iu;
const reportTitle = /итоги\s+(?:мероприятия|конференции|хакатона|олимпиады|конкурса)|(?:уже\s+)?(?:прош(?:[её]л|л[аои])|состоял(?:ся|ась|ось|ись)|завершил(?:ся|ась|ось|ись))|(?:winners announced|conference recap|was held|took place)/iu;
const forwardTitle = /регистрац\p{L}*\s+открыт|при[её]м\s+заяв|приглашаем|успейте\s+(?:подать|зарегистр)|preregistration|applications?\s+(?:are\s+)?open/i;

export function isLeisureHeadline(title) {
  return leisureTitle.test(title) && !isOpenDay(title) && !(formalTitle.test(title) && academicContext.test(title));
}

export function isRelevantAnnouncement(item) {
  const title = String(item.title ?? item.name ?? '');
  if (isLeisureHeadline(title) || (!isOpenDay(title) && /\b(?:Weihnachtsmarkt|Weihnachtsfeier|Glühmarkt|Konzert|Fußball)\b/iu.test(title)) ||
      (reportTitle.test(title) && !forwardTitle.test(title))) return false;
  const type = item.eventType || item.type;
  if (academicTypes.has(type) || isOpenDay(title) || formalTitle.test(title) || academicContext.test(title)) return true;
  const text = [item.text, item.summary].filter(Boolean).join(' ').slice(0, 1800);
  return academicContext.test(text) && formalTitle.test(text);
}

export function isRelevantHeadline(item, event) {
  if (isLeisureHeadline(item.title ?? '')) return false;
  const url = URL.parse(item.url ?? '');
  const direct = item.directEvent || (url && (
    url.hostname === 'itmo.events' && /^\/events\/\d+\/?$/.test(url.pathname) ||
    url.hostname === 'news.itmo.ru' && /\/announce\/\d+\/?$/.test(url.pathname)
  ));
  if (event) return isRelevantAnnouncement(event);
  return direct ? isRelevantAnnouncement(item) : true;
}
