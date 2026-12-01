'use strict';
const $ = id => document.getElementById(id);
const topics = { biology: 'Биология', bioinformatics: 'Биоинформатика', ecology: 'Экология', biotech: 'Биотехнологии', other: 'Другие области' };
const types = { hackathon: 'Хакатон', olympiad: 'Олимпиада', competition: 'Конкурс', education: 'Школа / интенсив', conference: 'Конференция', seminar: 'Семинар / лекция', event: 'Мероприятие' };
const formats = { online: 'Онлайн', offline: 'Оффлайн', hybrid: 'Гибрид', unknown: 'Формат не указан' };
const levels = { school: 'Школьники', bachelor: 'Бакалавриат', master: 'Магистратура', phd: 'PhD', open: 'Без требования к ступени' };
const labels = { description: 'Что делать', type: 'Тип мероприятия', audience: 'Для кого', eligibility: 'Условия допуска', dates: 'Когда проходит', deadline: 'Приём заявок', price: 'Стоимость участия', participants: 'Число участников', teamSize: 'Размер команды', format: 'Формат и этапы', location: 'Место проведения', flight: 'Перелёт / проезд', accommodation: 'Проживание', meals: 'Питание', otherCosts: 'Другие расходы', certificate: 'Сертификаты и награды', reputation: 'Репутация и охват' };
const kindNames={event:'Мероприятие',directory:'Каталог',organization:'Организация',resource:'Материал / форма',unavailable:'Источник недоступен'};
const statusNames = { checked: 'Проверено по источникам', partial: 'Авторазбор · проверь контекст', ai: 'AI-разбор · проверь', candidate: 'Найдено · на проверку' };
const sourceDirectory = [
 ['iGEM', 'Синтетическая биология, школьные и университетские команды. Следующий сезон и категории проверяй в правилах.', 'https://competition.igem.org/', 'biotech'],
 ['Biodesign Challenge', 'Биотехнологии, искусство и дизайн. Программа для школьных и университетских команд.', 'https://www.biodesignchallenge.org/', 'biotech'],
 ['ELIXIR BioHackathon Europe', 'Биоинформатика и открытая научная инфраструктура. Научная совместная работа, а не обязательно конкурс с дипломом.', 'https://biohackathon-europe.org/', 'bioinformatics'],
 ['DBCLS BioHackathon', 'Интеграция биологических данных, базы знаний и вычислительная биология.', 'https://www.biohackathon.org/', 'bioinformatics'],
 ['International Biology Olympiad', 'Международная школьная олимпиада. Есть национальный отбор и ограничения для студентов вузов.', 'https://www.ibo-info.org/en/', 'biology'],
 ['Regeneron ISEF', 'Исследовательские проекты школьников. Допуск через аффилированные научные ярмарки.', 'https://www.societyforscience.org/isef/', 'biology'],
 ['GENIUS Olympiad', 'Проекты школьников по окружающей среде. Правила финала, взносы и расходы нужно проверять отдельно.', 'https://geniusolympiad.org/', 'ecology'],
 ['Major League Hacking', 'Каталог студенческих хакатонов. География события не означает допуск из любой страны.', 'https://www.mlh.com/seasons/2027/events', 'other'],
 ['Devpost', 'Каталог хакатонов и проектных соревнований. Проверяй организатора и юридические правила каждого события.', 'https://devpost.com/hackathons', 'other'],
 ['Kaggle Competitions', 'Соревнования по анализу данных, в том числе по биологии и экологии. Допуск зависит от правил соревнования.', 'https://www.kaggle.com/competitions', 'bioinformatics'],
 ['COMAP MCM / ICM', 'Командное математическое моделирование. Междисциплинарные задачи могут включать экологию и биологию.', 'https://www.contest.comap.com/undergraduate/contests/mcm/', 'other'],
 ['Biohackathons community', 'Календарь сообщества биоинформатиков. Это каталог; первичные условия проверяй у организаторов.', 'https://biohackathons.github.io/', 'bioinformatics']
];
let state = { events: [], favorites: [], links: [], profile: {}, keyConfigured: false };
let view = 'catalog', activeTopic = 'all', selected = new Set(), busy = false, toastTimer, stopLinkQueue = false;
function node(tag, attrs = {}, ...children) {
 const el = document.createElement(tag);
 for (const [key, val] of Object.entries(attrs)) {
  if (key === 'class') el.className = val;
  else if (key.startsWith('on')) el.addEventListener(key.slice(2), val);
  else if (key === 'checked') el.checked = Boolean(val);
  else if (key === 'text') el.textContent = val;
  else if (val != null) el.setAttribute(key, val);
 }
 for (const child of children.flat(Infinity)) if (child != null) el.append(child instanceof Node ? child : document.createTextNode(String(child)));
 return el;
}
function replace(el,...children) { el.replaceChildren(...children.flat(Infinity).filter(x=>x!=null)); }
function safeUrl(s) { try { const u = new URL(s); return u.protocol === 'https:' && !u.username && !u.password ? u.href : ''; } catch { return ''; } }
function link(text, url, cls = '') { const href = safeUrl(url); return href ? node('a', { href, class: cls, target: '_blank', rel: 'noreferrer noopener' }, text) : node('span', {}, text); }
function cite(f) { return f && safeUrl(f.url) ? link('Источник ↗', f.url, 'source-link') : null; }
function fact(e, k) { return e.facts?.[k] || { text: 'Не указано', url: '' }; }
function known(f) { return Boolean(f && f.url && f.state!=='unknown' && f.state!=='na' && !/^(не указано|не подтверждено)/i.test(f.text)); }
function dateLabel(s) { if (!/^\d{4}-\d{2}-\d{2}$/.test(s || '')) return 'Дата не объявлена'; const [y, m, d] = s.split('-'); return `${d}.${m}.${y}`; }
function today() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; }
function expired(e) { const t = today(); return Boolean(e.archived || e.registrationClosed || (e.end && e.end < t) || (!e.end && e.start && e.start < t) || (e.deadline && e.deadline < t)); }
function schoolOnly(e) { return ['bachelor','master','phd'].includes(state.profile.level) && e.audience?.length > 0 && e.audience.every(x => x === 'school'); }
function toast(text, error = false) { clearTimeout(toastTimer); $('toast').className = 'toast' + (error ? ' error' : ''); $('toast').textContent = text; toastTimer = setTimeout(() => $('toast').classList.add('hidden'), 5500); }
async function api(action, body) { return (await window.mobileReady).api(action, body); }

async function load() { state = await api('state'); state.links ||= []; updateCounts(); fillForms(); render(); renderLinks(); }
function updateCounts() { $('catalogCount').textContent = state.events.length; $('favoriteCount').textContent = state.favorites.length; $('linkCount').textContent = (state.links || []).length; $('compareCount').textContent = selected.size; }
function fillForms() {
 const form = $('profileForm');
 for (const name of ['level','year','university','age','studyCountry','citizenship','extra']) if (form.elements[name]) form.elements[name].value = state.profile[name] || '';
 form.querySelectorAll('[name="topics"]').forEach(x => x.checked = (state.profile.topics || []).includes(x.value));
 $('settingsForm').elements.model.value = state.model || 'gpt-6.2-astra';
 $('keyStatus').textContent = state.keyConfigured ? 'Ключ подключён. Чтобы оставить его, не заполняй поле. Ключ никогда не показывается в интерфейсе.' : 'Ключ пока не подключён. Обычный поиск доступен без него.';
}
function setView(next) {
 view = next;
 document.querySelectorAll('.view').forEach(x => x.classList.add('hidden'));
 const isList = next === 'catalog' || next === 'favorites';
 $(isList ? 'catalogView' : next + 'View').classList.remove('hidden');
 document.querySelectorAll('.nav').forEach(x => x.classList.toggle('active', x.dataset.view === next));
 const names = { news:'Новости', itmo:'ИТМО', catalog: 'Найти своё', favorites: 'Избранное', links: 'Мои ссылки', sources: 'Источники', profile: 'Мой профиль', settings: 'Настройки', more: 'Ещё' };
 $('breadcrumb').textContent = next === 'catalog' ? 'Мучной Хрущак' : names[next];
 document.querySelectorAll('.mobile-nav [data-view]').forEach(x=>x.classList.toggle('active',x.dataset.view===next||(x.dataset.view==='more'&&!['catalog','links','favorites'].includes(next))));
 $('listTitle').textContent = next === 'favorites' ? 'Твоё избранное' : 'Пора попробовать';
 if (isList) render();
 if (next === 'links') renderLinks();
 window.scrollTo({ top: 0, behavior: 'instant' });
}
function filtered() {
 const query = $('localQuery').value.trim().toLocaleLowerCase();
 const from = $('fromDate').value, to = $('toDate').value;
 const result = state.events.filter(e => {
  const kind=e.entityKind||'event',selectedKind=$('kindFilter').value;if(selectedKind!=='all'&&(selectedKind==='reference'?kind==='event':kind!==selectedKind))return false;
  if (view === 'favorites' && !state.favorites.includes(e.id)) return false;
  if (activeTopic !== 'all' && !e.topics?.includes(activeTopic)) return false;
  if (query && ![e.name,e.organizer,e.summary,...(e.topics || []).map(x => topics[x])].join(' ').toLocaleLowerCase().includes(query)) return false;
  for (const [id, field] of [['typeFilter','type'],['formatFilter','format'],['priceFilter','price']]) if ($(id).value !== 'all' && $(id).value !== e[field]) return false;
  const audience = $('audienceFilter').value;
  if (audience === 'unknown' && e.audience?.length) return false;
  if (!['all','unknown'].includes(audience) && !e.audience?.includes(audience) && !e.audience?.includes('open')) return false;
  if (!$('showPast').checked && expired(e)) return false;
  if (!e.start) { if (!$('includeUnknown').checked) return false; }
  else if ((from && (e.end || e.start) < from) || (to && e.start > to)) return false;
  return true;
 });
 const priority = e => (e.topics || []).filter(t => state.profile.topics?.includes(t)).length;
 const sort = $('sortFilter').value;
 result.sort((a, b) => sort === 'checked' ? (b.checked || '').localeCompare(a.checked || '') : sort === 'deadline' ? (a.deadline || '9999').localeCompare(b.deadline || '9999') : sort === 'date' ? (a.start || '9999').localeCompare(b.start || '9999') : Number(schoolOnly(a)) - Number(schoolOnly(b)) || priority(b)-priority(a) || (a.deadline || '9999').localeCompare(b.deadline || '9999'));
 return result;
}
function render() {
 const events = filtered(); $('cards').replaceChildren(...events.map(card));
 $('empty').classList.toggle('hidden', events.length !== 0);
 $('resultCount').textContent = `Показано ${events.length} из ${view === 'favorites' ? state.favorites.length : state.events.length} · сроки по местной дате`;
 updateCounts();
}
function card(e) {
 const fav = state.favorites.includes(e.id), bio = e.topics?.includes('bioinformatics');
 const initials = e.name.replace(/[^\p{L}\p{N} ]/gu,'').split(' ').filter(Boolean).slice(0,2).map(s => s[0]).join('').toUpperCase();
 const top = node('div', { class: 'card-top' }, node('div', { class: 'event-monogram' + (bio ? ' blue' : e.topics?.includes('ecology') ? ' gold' : '') }, initials),
  node('div', { class: 'card-top-right' }, node('span', { class: 'status-chip' + (e.status === 'ai' ? ' ai' : ''), title: 'Проверка: ' + dateLabel((e.checked || '').slice(0,10)) }, statusNames[e.status] || statusNames.candidate), node('button', { class: 'icon-btn favorite' + (fav ? ' active' : ''), title: fav ? 'Убрать из избранного' : 'В избранное', 'aria-label': (fav ? 'Убрать из избранного: ' : 'В избранное: ') + e.name, onclick: () => favorite(e) }, fav ? '★' : '☆')));
 const isEvent=!e.entityKind||e.entityKind==='event';const confirmed=Object.values(e.facts||{}).filter(f=>known(f)&&f.state==='verified').length;
 const pills = [node('span', { class: 'tag neutral' }, isEvent?(types[e.type] || 'Конкурс'):(kindNames[e.entityKind]||'Источник')), ...(e.topics || []).slice(0,2).map(t => node('span', { class: 'tag' }, topics[t] || t))];
 const mini = (icon, text, f) => node('div', {}, node('i', {}, icon), node('span', { title: text }, text), f?.url ? link('↗', f.url) : null);
 const price = e.price === 'free' ? 'Бесплатно' : e.price === 'paid' ? 'Платно · см. условия' : 'Стоимость не указана';
 return node('article', { class: 'event-card' }, top,
  node('div', { class: 'card-category' }, e.edition || 'Сезон уточняется'), node('h3', {}, node('button', { onclick: () => details(e) }, e.name)),
  node('div', { class: 'card-organizer' }, e.organizer || 'Организатор требует проверки'), node('p', { class: 'card-summary' }, e.summary), node('div', { class: 'tag-row' }, pills),
  schoolOnly(e) ? node('div', { class: 'fit-warning' }, 'Школьное мероприятие: твой уровень обучения не подходит') : null,
  isEvent && expired(e) ? node('div', { class: 'fit-warning' }, 'Мероприятие прошло или приём заявок завершён') : null,
  isEvent?node('div',{class:'coverage'},e.curationVersion?`Подтверждено полей: ${confirmed} / 17`:'Автоизвлечение: условия требуют проверки'):node('div',{class:'coverage'},'Справочная ссылка · условия у отдельных событий'),
  isEvent?node('div', { class: 'card-facts' }, mini('◷', e.start ? dateLabel(e.start) + (e.end && e.end !== e.start ? ' — ' + dateLabel(e.end) : '') : known(fact(e,'dates'))?fact(e,'dates').text.slice(0,150):'Даты уточняются', fact(e,'dates')), mini('◎', formats[e.format] || formats.unknown, fact(e,'format')), mini('◇', price, fact(e,'price')), mini('♙', e.audience?.length ? e.audience.map(x => levels[x]).join(', ') : 'Уровень не указан', fact(e,'audience'))):node('div',{class:'reference-note'},e.entityKind==='unavailable'?'Источник не удалось прочитать; условия не подтверждены.':'У этой страницы нет единого срока, стоимости и состава участников.'),
  node('div', { class: 'card-bottom' }, node('label', {}, node('input', { type: 'checkbox', checked: selected.has(e.id), 'aria-label': 'Сравнить ' + e.name, onchange: ev => { if(ev.target.checked && selected.size >= 3){ev.target.checked=false;toast('Можно сравнить до трёх мероприятий.');return;} if(ev.target.checked)selected.add(e.id);else selected.delete(e.id);updateCounts();} }), 'Сравнить'),
   node('span', { title: e.deadlineTime || '' }, isEvent?(e.deadline ? 'Заявки до ' + dateLabel(e.deadline) : 'Сроки: см. досье'):'Справочный источник'), node('button', { onclick: () => details(e) }, 'Досье ↗')));
}
async function favorite(e) { try { const data = await api('favorite', { id: e.id }); state.favorites = data.favorites; render(); } catch (error) { toast(error.message, true); } }
function factsTable(e, fields) { return fields.map(key => { const f = fact(e,key); return node('div', { class: 'fact-line' }, node('div', { class: 'fact-label' }, labels[key]), node('div', { class: 'fact-value' + (known(f) ? '' : ' unknown') }, f.text || 'Нужно уточнить у организатора', f.state==='extracted'?node('small',{class:'evidence-label'},'Автоматически извлечённый фрагмент; проверь контекст'):null, cite(f))); }); }
function details(e) {
 const content = $('detailContent');const isEvent=!e.entityKind||e.entityKind==='event';
 const quality=Object.values(e.facts||{}).filter(f=>known(f)&&f.state==='verified').length;
 const sourceList = e.sources?.map((s, i) => node('li', {}, link(s.title || new URL(s.url).hostname, s.url), node('span', { class: 'source-kind' }, s.kind === 'official' ? 'первоисточник, указанный в карточке' : 'источник требует проверки'))) || [];
 replace(content,node('h2', { class: 'dialog-title' }, e.name), node('div', { class: 'muted' }, (e.organizer || 'Организатор уточняется') + ' · ' + (e.edition || 'Сезон уточняется')),
  node('p', { class: 'detail-lead' }, e.summary), node('div', { class: 'detail-meta' }, node('span', { class: 'tag' }, statusNames[e.status] || statusNames.candidate), node('span', { class: 'tag neutral' }, 'Проверка: ' + dateLabel((e.checked || '').slice(0,10)))),
  node('div',{class:'coverage detail-coverage'},isEvent?(e.curationVersion?`Подтверждено ${quality} из 17 полей. Остальные отмечены как неизвестные или неприменимые.`:'Автоматический разбор: фрагменты требуют проверки по источнику.'):e.entityKind==='unavailable'?'Источник не удалось прочитать. Нужна действующая ссылка с условиями.':'Это справочная ссылка. Даты, стоимость и допуск определяются конкретным мероприятием.'),
  e.note ? node('div', { class: 'detail-note' }, e.note) : null,
  schoolOnly(e) ? node('div', { class: 'fit-warning' }, 'По указанному в карточке уровню это мероприятие для школьников. Проверь право участия: ты уже учишься в бакалавриате.') : null,
  node('h3', { class: 'fact-group' }, 'СУТЬ И ДОПУСК'), factsTable(e,isEvent?['description','type','audience','eligibility','participants','teamSize']:['description','type','reputation']),
  isEvent?[node('h3', { class: 'fact-group' }, 'ВРЕМЯ И ФОРМАТ'), factsTable(e,['dates','deadline','format','location'])]:null,
  isEvent?[node('h3', { class: 'fact-group' }, 'БЮДЖЕТ И ПОДДЕРЖКА'), factsTable(e,['price','flight','accommodation','meals','otherCosts'])]:null,
  isEvent?[node('h3', { class: 'fact-group' }, 'РЕЗУЛЬТАТ И РЕПУТАЦИЯ'), factsTable(e,['certificate','reputation'])]:null,
  node('p', { class: 'muted' }, 'Нет единого признания сертификатов во всей Европе и США. Значимость участия, финала и награды различается; решение принимает конкретный вуз или работодатель.'),
  node('div', { class: 'detail-actions' }, e.sources?.[0] ? link('Открыть источник ↗',e.sources[0].url,'primary') : null,
   node('button', { class: 'outline', onclick: () => { $('detailDialog').close(); search(e.sources[0].url, 'inspect', 'ai'); } }, 'Обновить через AI · API'),
   e.deadline ? node('button', { class: 'outline', onclick: () => exportCalendar(e) }, 'Дедлайн в календарь') : null),
  node('h3', { class: 'fact-group' }, 'ИСТОЧНИКИ'), node('ol', { class: 'sources-list' }, sourceList),
  node('p', { class: 'muted' }, 'AI может ошибаться. Наличие ссылки позволяет проверить утверждение, но не гарантирует его истинность. Неизвестные расходы не считаются покрытыми.'));
 $('detailDialog').showModal();
}
function compare() {
 const events = state.events.filter(e => selected.has(e.id));
 if(events.length < 2){toast('Выбери два или три мероприятия флажком «Сравнить».');return;}
 const head = node('thead',{},node('tr',{},node('th',{},'Условие'),...events.map(e=>node('th',{},e.name))));
 const rows = Object.keys(labels).filter(x=>x!=='description').map(k=>node('tr',{},node('td',{},labels[k]),...events.map(e=>{const f=fact(e,k);return node('td',{},f.text,cite(f));})));
 $('compareContent').replaceChildren(node('div',{class:'comparison'},node('table',{},head,node('tbody',{},rows))));$('compareDialog').showModal();
}
async function search(query, action = 'search', mode = $('searchMode').value) {
 if (busy) { toast('Поиск уже выполняется.'); return; }
 if(mode === 'ai' && !state.keyConfigured){setView('settings');toast('Сначала подключи свой API-ключ. AI-запросы оплачиваются отдельно.');return;}
 busy=true;$('searchBtn').disabled=true;$('searchProgress').classList.remove('hidden');$('searchReport').classList.add('hidden');
 $('progressTitle').textContent=mode==='ai'?'Исследую источники и составляю досье…':'Ищу страницы и извлекаю доступную разметку…';
 try {
  const data = await api(action,{query,mode});const fresh=await api('state');state=fresh;updateCounts();
  setView('catalog');
  if(data.found){resetFilters();$('sortFilter').value='checked';render();}
  $('searchReport').className='search-report';$('searchReport').textContent=`Найдено ${data.found}, добавлено ${data.added}. ${data.warnings?.join(' ') || 'Карточки обновлены. Условия со ссылками доступны в досье.'}`;
 } catch(error) {$('searchReport').className='search-report error';$('searchReport').textContent=error.message;}
 finally {busy=false;$('searchBtn').disabled=false;$('searchProgress').classList.add('hidden');}
}
function resetFilters() {
 activeTopic='all';$('localQuery').value='';['typeFilter','audienceFilter','formatFilter','priceFilter'].forEach(id=>$(id).value='all');$('fromDate').value='';$('toDate').value='';$('includeUnknown').checked=true;$('showPast').checked=false;$('sortFilter').value='relevance';
 document.querySelectorAll('[data-topic]').forEach(x=>x.classList.toggle('active',x.dataset.topic==='all'));render();
}
async function download(name,text,type) { return window.MobileAppPlatform.request('file.save',{name,text,mime:type.split(';')[0]}); }
async function exportEvents() {const events=filtered();if(!events.length){toast('Нет карточек для экспорта.');return;}try{await download('Хрущак-подборка-'+today()+'.json',JSON.stringify({format:'khrushchak-events',version:1,exportedAt:new Date().toISOString(),events},null,2),'application/json;charset=utf-8');toast(`Экспортировано карточек: ${events.length}.`);}catch(error){toast(error.message,true);}}

function icsEscape(s) { return String(s || '').replace(/\\/g,'\\\\').replace(/\r?\n/g,'\\n').replace(/,/g,'\\,').replace(/;/g,'\\;'); }
function icsFold(line) { const encoder=new TextEncoder();let lines=[],part='';for(const char of line){if(encoder.encode(part+char).length>73){lines.push(part);part=' '+char;}else part+=char;}lines.push(part);return lines.join('\r\n'); }
async function exportCalendar(e) {
 const date=e.deadline.replaceAll('-',''); const next=new Date(e.deadline+'T12:00:00');next.setDate(next.getDate()+1);const end=[next.getFullYear(),String(next.getMonth()+1).padStart(2,'0'),String(next.getDate()).padStart(2,'0')].join('');
 const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Khrushchak//Student Events//RU','CALSCALE:GREGORIAN','BEGIN:VEVENT','UID:'+e.id+'-deadline@khrushchak.local','DTSTAMP:'+new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d+Z$/,'Z'),'DTSTART;VALUE=DATE:'+date,'DTEND;VALUE=DATE:'+end,'SUMMARY:'+icsEscape('Дедлайн: '+e.name),'DESCRIPTION:'+icsEscape('Запись на весь день. Точное время и часовой пояс: '+(e.deadlineTime || 'проверь у организатора')+'. '+fact(e,'deadline').text),'URL:'+safeUrl(fact(e,'deadline').url || e.sources[0].url),'END:VEVENT','END:VCALENDAR'];
 try{await download(e.name.replace(/[^\p{L}\p{N} -]/gu,'').slice(0,60)+'-дедлайн.ics',lines.map(icsFold).join('\r\n')+'\r\n','text/calendar;charset=utf-8');toast('Файл календаря сохранён. Точное время — в описании.');}catch(error){toast(error.message,true);}
}
function visibleLinks() {
 const q=$('savedLinkQuery').value.trim().toLocaleLowerCase(),status=$('savedLinkStatus').value;
 return (state.links || []).filter(l=>(status==='all'||l.status===status)&&(!q||[l.title,l.url,l.note].join(' ').toLocaleLowerCase().includes(q))).sort((a,b)=>(b.added || '').localeCompare(a.added || ''));
}
function renderLinks() {
 const links=visibleLinks();$('savedLinkTotal').textContent=(state.links || []).length;
 const status={saved:'Сохранена',processing:'Разбирается…',parsed:'Разобрана',error:'Нужен повтор'};
 $('savedLinksList').replaceChildren(...links.map(l=>{
  const linked=(l.eventIds || []).map(id=>state.events.find(e=>e.id===id)).filter(Boolean);
  const notes=node('div',{class:'saved-link-note-editor hidden'});
  const editNote=()=>{
   if(!notes.classList.contains('hidden')){notes.classList.add('hidden');return;}
   const textarea=node('textarea',{rows:3,maxlength:2000,'aria-label':'Заметка к ссылке '+l.title});textarea.value=l.note || '';
   notes.replaceChildren(textarea,node('button',{class:'outline',onclick:async()=>{try{await api('links-note',{id:l.id,note:textarea.value});l.note=textarea.value;renderLinks();toast('Заметка сохранена.');}catch(e){toast(e.message,true);}}},'Сохранить заметку'));notes.classList.remove('hidden');textarea.focus();
  };
  const parse=node('button',{class:'outline',onclick:()=>parseLinks([l.id])},l.status==='error'?'Повторить разбор':l.status==='parsed'?'Обновить разбор':'Разобрать');parse.disabled=busy;
  return node('article',{class:'saved-link-card'},
   node('div',{class:'saved-link-top'},node('div',{},node('h3',{},l.title || new URL(l.url).hostname),link(l.url,l.url,'saved-link-url')),node('span',{class:'link-status '+l.status},status[l.status] || status.saved)),
   l.note?node('p',{class:'saved-link-note'},l.note):null,
   l.error?node('div',{class:'saved-link-error'},l.error,' Ссылка остаётся в базе.'):null,
   node('div',{class:'saved-link-actions'},node('span',{class:'muted'},'Добавлена '+dateLabel((l.added || '').slice(0,10))+(l.lastAttempt?' · разбор '+dateLabel(l.lastAttempt.slice(0,10)):'')),
    ...linked.map(e=>node('button',{class:'text-btn',onclick:()=>details(e)},'Досье ↗')),
    node('button',{class:'text-btn',onclick:editNote},l.note?'Изменить заметку':'Добавить заметку'),parse),notes);
 }));
 $('noSavedLinks').classList.toggle('hidden',links.length!==0);
 const pending=(state.links || []).filter(l=>l.status==='saved'||l.status==='error').length;
 $('parsePendingLinks').textContent='Разобрать неготовые'+(pending?' · '+pending:'');$('parsePendingLinks').disabled=busy||pending===0;
}
async function parseLinks(ids) {
 if(busy){toast('Поиск или разбор уже идёт. Ссылки сохранены — можно разобрать их позже.');return;}
 const mode=$('linkParseMode').value;
 if(mode==='ai'&&!state.keyConfigured){toast('Ссылки сохранены. Для AI-разбора добавь свой API-ключ в настройках или выбери обычный режим.');return;}
 const queue=[...new Set(ids)];if(!queue.length)return;
 busy=true;stopLinkQueue=false;$('searchBtn').disabled=true;$('linksProgress').classList.remove('hidden');renderLinks();
 let done=0,failed=0,stopped=false;
 try {
  for(let i=0;i<queue.length;i++){
   if(stopLinkQueue){stopped=true;break;}
   $('linksProgressTitle').textContent=`Разбираю ${i+1} из ${queue.length}${mode==='ai'?' · платный AI':''}…`;
   const saved=state.links.find(l=>l.id===queue[i]);if(saved){saved.status='processing';renderLinks();}
   const result=await api('links-parse',{id:queue[i],mode});if(result.ok)done++;else failed++;
   state=await api('state');updateCounts();renderLinks();render();
  }
  $('linksReport').className='search-report';$('linksReport').textContent=`Разобрано: ${done}. Нужен повтор: ${failed}.${stopped?' Очередь остановлена; остальные ссылки сохранены.':''} Карточки доступны по кнопке «Досье» и в общем каталоге.`;
 }catch(error){$('linksReport').className='search-report error';$('linksReport').textContent=error.message+' Сохранённые ссылки остаются в базе.';}
 finally{busy=false;$('searchBtn').disabled=false;$('linksProgress').classList.add('hidden');try{state=await api('state');}catch{}updateCounts();renderLinks();}
}
async function saveLinks(ev) {
 ev.preventDefault();$('saveLinksBtn').disabled=true;
 try {
  const result=await api('links-add',{text:$('linksInput').value,note:$('linksNote').value});
  $('linksInput').value=result.rejected.map(x=>x.input).join('\n');
  state=await api('state');updateCounts();renderLinks();
  $('linksReport').className='search-report'+(result.rejected.length?' error':'');
  $('linksReport').textContent=`Сохранено новых: ${result.added}. Уже в базе: ${result.duplicates}.${result.rejected.length?' Не приняты: '+result.rejected.length+'. '+result.rejected[0].reason+' Они оставлены в поле ввода.':''}`;
  toast(`Ссылки в базе: +${result.added}${result.duplicates?', повторы пропущены: '+result.duplicates:''}`);
  if($('parseAfterSave').checked){const pending=result.ids.filter(id=>state.links.some(l=>l.id===id&&l.status!=='parsed'));if(pending.length)await parseLinks(pending);}
 }catch(error){$('linksReport').className='search-report error';$('linksReport').textContent=error.message;}
 finally{$('saveLinksBtn').disabled=false;}
}
document.querySelectorAll('[data-view]').forEach(x=>x.addEventListener('click',()=>setView(x.dataset.view)));
document.querySelector('.brand').addEventListener('click',ev=>{ev.preventDefault();setView('catalog');});
document.querySelectorAll('[data-topic]').forEach(x=>x.addEventListener('click',()=>{activeTopic=x.dataset.topic;document.querySelectorAll('[data-topic]').forEach(b=>b.classList.toggle('active',b===x));render();}));
['localQuery','kindFilter','typeFilter','audienceFilter','formatFilter','priceFilter','fromDate','toDate','includeUnknown','showPast','sortFilter'].forEach(id=>$(id).addEventListener(id==='localQuery'?'input':'change',render));
$('resetFilters').addEventListener('click',resetFilters);$('compareBtn').addEventListener('click',compare);
$('searchForm').addEventListener('submit',ev=>{ev.preventDefault();search($('searchInput').value);});
$('searchMode').addEventListener('change',()=>{$('searchHelp').textContent=$('searchMode').value==='ai'?'Отправляет запрос и профиль в OpenAI · два платных API-запроса · источники в карточках':'Без ключа · сканирует встроенный список сайтов по теме · детали требуют проверки';});
$('inspectBtn').addEventListener('click',()=>{setView('links');$('saveLinksForm').classList.remove('mobile-collapsed');$('linksInput').focus();});
$('saveLinksForm').addEventListener('submit',saveLinks);
$('savedLinkQuery').addEventListener('input',renderLinks);$('savedLinkStatus').addEventListener('change',renderLinks);
$('parsePendingLinks').addEventListener('click',()=>parseLinks((state.links || []).filter(l=>l.status==='saved'||l.status==='error').map(l=>l.id)));
$('stopLinkQueue').addEventListener('click',()=>{stopLinkQueue=true;toast('Очередь остановится после текущей страницы. Остальные ссылки сохранены.');});
$('linkParseMode').addEventListener('change',()=>{$('linkModeHelp').textContent=$('linkParseMode').value==='ai'?'AI-разбор отправляет ссылку и профиль в OpenAI. Каждая ссылка использует два платных API-запроса.':'Ссылка сохраняется до начала разбора. Обычный режим извлекает доступную разметку сайта; остальные сведения можно уточнить через AI.';});
$('exportLinksBtn').addEventListener('click',async()=>{const links=visibleLinks();if(!links.length){toast('Пока нет ссылок для скачивания.');return;}try{await download('Хрущак-ссылки-'+today()+'.txt',links.map(l=>l.url).join('\r\n')+'\r\n','text/plain;charset=utf-8');toast('Список ссылок сохранён.');}catch(error){toast(error.message,true);}});

document.querySelectorAll('.close-dialog').forEach(b=>b.addEventListener('click',()=>b.closest('dialog').close()));
document.querySelectorAll('dialog').forEach(d=>d.addEventListener('click',ev=>{if(ev.target===d){const r=d.getBoundingClientRect();if(ev.clientX<r.left||ev.clientX>r.right||ev.clientY<r.top||ev.clientY>r.bottom)d.close();}}));
$('profileForm').addEventListener('submit',async ev=>{ev.preventDefault();const fd=new FormData(ev.target);const profile=Object.fromEntries(fd.entries());profile.topics=fd.getAll('topics');try{await api('profile',profile);state.profile=profile;render();toast('Профиль сохранён в твоей копии.');}catch(error){toast(error.message,true);}});
$('settingsForm').addEventListener('submit',async ev=>{ev.preventDefault();const model=ev.target.elements.model.value.trim(),key=ev.target.elements.key.value.trim();try{const data=await api('settings',key?{model,key}:{model});state.model=model;state.keyConfigured=data.keyConfigured;ev.target.elements.key.value='';fillForms();toast('Настройки сохранены.');}catch(error){toast(error.message,true);}});
$('removeKey').addEventListener('click',async()=>{try{await api('settings',{model:state.model,key:''});state.keyConfigured=false;$('settingsForm').elements.key.value='';fillForms();toast('Ключ удалён из этой копии.');}catch(error){toast(error.message,true);}});
$('exportBtn').addEventListener('click',exportEvents);$('importBtn').addEventListener('click',()=>$('importFile').click());
$('importFile').addEventListener('change',async ev=>{const file=ev.target.files[0];if(!file)return;try{if(file.size>12000000)throw new Error('Файл должен быть меньше 12 МБ.');const text=await file.text();if(file.name.toLowerCase().endsWith('.txt')){const result=await api('links-add',{text,note:'Импорт из файла'});await load();setView('links');toast(`Добавлено ссылок: ${result.added}. Повторов: ${result.duplicates}.`);}else{const data=JSON.parse(text),events=Array.isArray(data)?data:data.events;if(!Array.isArray(events))throw new Error('Нужен экспорт карточек или резервная копия Хрущака.');const result=await api('import',{events,links:data.links||[],favorites:data.favorites||[]});await load();toast(`Добавлено карточек: ${result.added}; ссылок: ${result.linksAdded||0}.`);}}catch(error){toast(error.message,true);}finally{ev.target.value='';}});

$('sourceGrid').replaceChildren(...sourceDirectory.map(([name,description,url,topic])=>node('article',{class:'source-card'},node('span',{class:'tag'},topics[topic]),node('h3',{},name),node('p',{},description),link(new URL(url).hostname+' ↗',url))));
async function ping(){try{await api('ping',{});}catch{}}
load().then(ping).catch(error=>{$('cards').replaceChildren(node('div',{class:'error-state'},'Не удалось загрузить базу. Закрой и снова открой приложение. '+error.message));});
setInterval(ping,20000);
