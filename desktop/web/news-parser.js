'use strict';
(function(scope){
 const MAX_ITEMS=35;
 const decode=s=>String(s||'').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi,(m,k)=>{if(k[0]==='#'){const n=parseInt(k.slice(k[1]?.toLowerCase()==='x'?2:1),k[1]?.toLowerCase()==='x'?16:10);return n>0&&n<=0x10ffff?String.fromCodePoint(n):'';}return({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '})[k.toLowerCase()]||m;});
 const clean=s=>decode(String(s||'').replace(/<(script|style|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi,' ').replace(/<[^>]+>/g,' ')).replace(/\s+/g,' ').trim();
 function url(raw,base){try{const u=new URL(decode(raw),base);if(u.protocol==='http:'&&(!u.port||u.port==='80')){u.protocol='https:';u.port='';}if(u.protocol!=='https:'||u.username||u.password||u.port&&u.port!=='443')return '';u.hash='';for(const key of [...u.searchParams.keys()])if(/^utm_/i.test(key)||['gclid','fbclid','msclkid'].includes(key))u.searchParams.delete(key);return u.href;}catch{return '';}}
 function key(raw){const s=url(raw);if(!s)return '';const u=new URL(s);if(u.hostname==='t.me')u.pathname=u.pathname.replace(/^\/s\//,'/').toLowerCase();return u.href.replace(/\/$/,'');}
 const textTag=(s,name)=>{const m=s.match(new RegExp('<(?:[\\w-]+:)?'+name+'\\b[^>]*>([\\s\\S]*?)<\\/(?:[\\w-]+:)?'+name+'>','i'));return m?decode(m[1]).trim():'';};
 const attr=(s,name)=>{
  const m=String(s||'').match(new RegExp('(?:^|\\s)'+name+'\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s"\'=<>`]+))','i'));
  return decode(m?.[1]??m?.[2]??m?.[3]??'');
 };
 function date(s){const n=Date.parse(s);return Number.isFinite(n)?new Date(n).toISOString():'';}
 function outgoing(html,base,requireEventPage=false){
  const links=[];
  for(const anchor of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)){
   const href=url(attr(anchor[1],'href'),base);
   if(!href||key(href)===key(base))continue;
   const target=new URL(href);
   if(['t.me','telegram.me','vk.com','youtube.com','youtu.be','twitter.com','x.com'].includes(target.hostname))continue;
   if(/privacy|cookie|login|account|\.pdf$/i.test(href))continue;
   const eventPage=/\/(?:events?|competitions|challenges)\/[^/]+\/?$/i.test(target.pathname);
   const label=clean(anchor[2]),action=/регистрац|участв|подать|register|apply|official|hackathon|challenge/i.test(label);
   if(requireEventPage&&!(eventPage&&(action||key(label)===key(href))))continue;
   links.push({url:href,score:(eventPage?8:0)+(action?5:0)});
  }
  return links.sort((a,b)=>b.score-a.score).find(link=>link.score>=5)?.url||'';
 }
 const eventTypes=[
  ['hackathon',/хакатон|hackathon|\bhack@/i],
  ['olympiad',/олимпиад|\bolympiad/i],
  ['competition',/конкурс|чемпионат|турнир|\b(?:challenge|competition|contest)\b/i],
  ['conference',/конференц|симпозиум|научн\S*\s+форум|\b(?:conference|sympo[sz]ium|congress|tagung|konferenz|kongress)\b/i],
  ['seminar',/семинар|вебинар|воркшоп|лекци[яиюй]|лекци[её]й|мастер.класс|\b(?:seminar|webinar|workshop|lecture|colloquium|vortrag|kolloquium)\b|vorlesung/i],
  ['education',/(?:летн|зимн|научн|образовательн)\S*\s+(?:школ|сесси)|интенсив|\b(?:summer|winter) school\b/i],
  ['open-day',/д(?:ень|ни|ня)\s+открытых дверей|tag(?:e)? der offenen t[üu]r|hochschulinformationstag|studieninfotag|schnuppertag|\b(?:unitag|open days?|open house|campus day)\b/i],
  ['event',/фестивал|кругл\S*\s+стол|заседани|выставк|мероприяти|встреч[аиуе]\s+(?:молодых|с\s+уч[её]н)|\b(?:festival|meetup|roundtable|exhibition)\b/i]
 ];
 const competitive=new Set(['hackathon','olympiad','competition']);
 function eventType(text){
  let type='',first=Infinity;
  for(const [kind,pattern] of eventTypes){
   const index=String(text).search(pattern);
   if(index>=0&&index<first){type=kind;first=index;}
  }
  return type;
 }
 const archive=/подв[её]л[аи]? итоги|подвели итоги|по итогам|итоги (?:конкурса|хакатона|олимпиады)|победител|приз[её]р|лауреат|завершил[аои]?[сc][ья]|состоял[аои]?[сc][ья]|прош[её]л[аои]?|winners announced|competition results|took place|was held|has concluded/i;
 const cancelled=/отмен[её]н[аоы]?|не состоится|is cancelle?d|has been cancelle?d|abgesagt|verschoben|fällt aus/i;
 const announcement=/открыт.{0,30}(?:регистрац|при[её]м)|регистрац.{0,30}открыт|продолжается регистрац|подать заяв|при[её]м заяв|приглаша(?:ем|ет|ют|ются)|пройд[её]т|состоится|будет провед[её]н|регистрация до|register now|applications? (?:are )?open|call for|apply now|will (?:take place|be held)|takes? place on|join us|upcoming/i;
 const deadlineCue=/(?:крайний\s+)?срок\s+(?:подачи\s+)?(?:заяв(?:ок|ки|лений)|регистрации)\s*[:–—-]|дедлайн|(?:регистрац|заяв|при[её]м).{0,100}?(?:до|по)\s|(?:конец|окончание|закрытие)\s+(?:регистрац|при[её]ма заяв)|регистрац\S*\s+(?:закрывается|заканчивается)|applications? close|registration (?:closes|ends)|(?:registration|applications?).{0,120}?(?:until|through)\s|(?:apply|register) by|deadline/i;
 const registrationStart=/старт\s+(?:регистрац|при[её]ма заяв)|(?:начало|открытие)\s+(?:регистрац|при[её]ма заяв)|(?:регистрац\S*|при[её]м заявок)\s*[:—-]?\s*(?:(?:открывается|начинается|стартует|откроется|начн[её]тся)\s*(?:с\s+)?|(?:будет открыт[ао]?\s+)?с\s+)|(?:registration|applications?)\s+(?:opens?|starts?|begins?|from)\b/i;
 const eventDateCue=/пройд[её]т|состоится|будет провед[её]н|дат[аы] проведения|(?:^|\s)когда\s*:|will (?:take place|be held)|takes? place|event dates?|findet.{0,90}statt|(?:datum|wann|termin)\s*:/i;
 const months='января февраля марта апреля мая июня июля августа сентября октября ноября декабря'.split(' ');
 const englishMonths='january february march april may june july august september october november december'.split(' ');
 function isoDay(value){
  const day=String(value||'').slice(0,10);
  return /^\d{4}-\d{2}-\d{2}$/.test(day)&&date(day).slice(0,10)===day?day:'';
 }
 function dateMention(text){
  const match=String(text).match(/(?:\b(20\d{2}-\d{2}-\d{2})(?!\d)|\b(\d{1,2})\.(\d{1,2})\.(20\d{2})\b|(?:^|[\s(])(\d{1,2})(?:\s*[-–—]\s*(\d{1,2}))?\s+(января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря)\s+(20\d{2})(?!\d))/i);
  const dateOf=(year,month,day)=>isoDay([year,String(month).padStart(2,'0'),String(day).padStart(2,'0')].join('-'));
  const result=(part,days)=>({days,from:part.index,to:part.index+part[0].length});
  if(!match){
   const english=String(text).match(/\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2})(?:\s*[-–—]\s*(\d{1,2}))?,?\s+(20\d{2})\b/i);
   if(!english)return null;
   const month=englishMonths.indexOf(english[1].toLowerCase())+1;
   return result(english,[dateOf(english[4],month,english[2]),english[3]?dateOf(english[4],month,english[3]):'']);
  }
  if(match[1])return result(match,[isoDay(match[1])]);
  if(match[2])return result(match,[dateOf(match[4],match[3],match[2])]);
  const month=months.indexOf(match[7].toLowerCase())+1;
  return result(match,[dateOf(match[8],month,match[5]),match[6]?dateOf(match[8],month,match[6]):'']);
 }
 function mentionedDate(text){return dateMention(text)?.days||[];}
 function registrationMoment(text,closing){
  const found=dateMention(text);
  if(!found?.days[0])return null;
  const zonePattern=String.raw`(?:по московскому времени|мск|msk|(?:utc|gmt)(?:\s*[+−-]\d{1,2}(?::?\d{2})?)?|[+−-]\d{2}:?\d{2}|z)(?![a-zа-яё\d])`;
  const clock=String.raw`([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?(?:\s*(AM|PM)\b)?`;
  const after=new RegExp(String.raw`^(?:\s*(?:года|г\.))?[\s,T]*(?:(?:в|до|at|by)\s+)?`+clock+String.raw`(?:\s*[(,]?\s*(`+zonePattern+String.raw`))?`,'i')
   .exec(text.slice(found.to));
  const before=after||new RegExp(String.raw`(?:^|[\s(])`+clock+String.raw`(?:\s*[(,]?\s*(`+zonePattern+String.raw`)\s*\)?)?[\s,]*$`,'i')
   .exec(text.slice(0,found.from));
  if(!before||before[3]&&(Number(before[1])>12||Number(before[1])===0))return {date:closing&&found.days[1]||found.days[0]};
  let hour=Number(before[1]);
  if(before[3])hour=hour%12+(/^pm$/i.test(before[3])?12:0);
  const rawZone=before[4]?.replace(/\s+/g,'').replace('−','-').toUpperCase()||'';
  const zone=/^(МСК|MSK|ПОМОСКОВСКОМУВРЕМЕНИ)$/.test(rawZone)?'МСК':rawZone;
  return {date:closing&&found.days[1]||found.days[0],time:String(hour).padStart(2,'0')+':'+before[2],...(zone?{zone}:{})};
 }
 function registrationInfo(lines,schema){
  const action=[schema?.potentialAction].flat().find(item=>[item?.['@type']].flat().some(type=>/(^|\/)RegisterAction$/.test(type||'')));
  let opens=action?.startTime?registrationMoment(String(action.startTime),false):null;
  let closes=action?.endTime?registrationMoment(String(action.endTime),true):null;
  const sentences=lines.flatMap(line=>String(line??'').split(/(?<=[а-яёa-z]{3})\.\s+(?=[А-ЯЁA-Z])|[!?]\s+/u));
  for(const line of sentences){
   if(!opens){
    const cue=registrationStart.exec(line);
    if(cue){
     const tail=line.slice(cue.index+cue[0].length).split(/(?:\s|^)(?:до|по|until|through)\s+/i)[0];
     opens=registrationMoment(tail,false);
    }
   }
   if(!closes){
    const cue=deadlineCue.exec(line);
    if(cue)closes=registrationMoment(line.slice(cue.index+cue[0].length),true);
   }
   if(opens&&closes)break;
  }
  if(opens&&closes&&opens.date>closes.date)return {closes};
  return {...(opens?{opens}:{}),...(closes?{closes}:{})};
 }
 function content(body){
  const html=body.replace(/<!--[\s\S]*?-->|<(nav|footer|aside|form|script|style|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi,' ');
  return textTag(html,'article')||textTag(html,'main')||textTag(html,'body')||html;
 }
 function eventSchema(body){
  function* entries(value){
   if(Array.isArray(value)){for(const entry of value)yield* entries(entry);return;}
   if(!value||typeof value!=='object')return;
   yield value;
   yield* entries(value['@graph']);
   yield* entries(value.mainEntity);
  }
  for(const script of body.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){
   if(attr(script[1],'type').toLowerCase()!=='application/ld+json')continue;
   try{
    for(const entry of entries(JSON.parse(script[2]))){
     const types=[entry['@type']].flat().filter(type=>typeof type==='string');
     if(types.some(type=>/Event$/.test(type))&&typeof entry.name==='string'&&isoDay(entry.startDate))return entry;
    }
   }catch{}
  }
  return null;
 }
 function article(body,item,mode='all',now=Date.now()){
  body=String(body||'');
  checkPage(body);
  const main=content(body),text=clean(main).slice(0,30000),schema=eventSchema(body);
  if(text.length<70&&!schema)throw Error('На странице не найден текст публикации.');
  const headline=clean(textTag(main,'h1')||textTag(body,'h1'))||item.title;
  const paragraphs=main.split(/<\/(?:p|li|div|section|h[1-6]|time)\s*>|<br\b[^>]*>|(?<=[!?])\s+/i).map(clean).filter(Boolean);
  const eventParagraph=paragraphs.find(line=>eventType(line)&&announcement.test(line)&&!archive.test(line)&&!cancelled.test(line));
  const dated=paragraphs.find(line=>eventDateCue.test(line)&&!archive.test(line)&&!cancelled.test(line)&&!deadlineCue.test(line)&&mentionedDate(line)[0]);
  const registration=registrationInfo(paragraphs,schema);
  const deadline=registration.closes?.date||'';
  const dateHeading=item.directEvent&&paragraphs.slice(0,6).find(line=>
   /^\d{1,2}(?:\s*[-–—]\s*\d{1,2})?\s+[а-яё]+\s+20\d{2}(?:\s*г\.?)?$/i.test(line));
  const [start='',end='']=schema?[isoDay(schema.startDate),isoDay(schema.endDate)]:mentionedDate(dated||dateHeading||'');
  const summary=clean(schema?.description)||(eventParagraph&&text.indexOf(eventParagraph)>350?eventParagraph+' '+text:text).slice(0,1400);
  const quotedName=eventParagraph?.match(/«([^»]{5,160})»/)?.[1];
  const title=clean(schema?.name)||(!eventType(headline)&&quotedName)||headline;
  const eventKind=eventType(title)||eventType(headline)||eventType(eventParagraph||'')||eventType(summary)||(schema||item.directEvent?'event':'');
  const published=[...body.matchAll(/<meta\b([^>]*)>/gi)].map(m=>m[1]).find(attrs=>attr(attrs,'property')==='article:published_time');
  const publicationTime=[...body.matchAll(/<time\b([^>]*)>/gi)].map(m=>m[1]).find(attrs=>attr(attrs,'itemprop')==='datePublished');
  const publicationLabel=body.match(/<div\b[^>]*class=["'][^"']*\bpage-info__date\b[^"']*["'][^>]*>([^<]+)<\/div>/i)?.[1];
  const status=String(schema?.eventStatus||'');
  const linkedEvent=outgoing(main,item.url,true);
  const publicationDate=date(attr(published,'content')||attr(publicationTime,'datetime')||mentionedDate(publicationLabel||'')[0]);
  const enriched={...item,title:title.slice(0,250),text:summary.slice(0,1400),published:publicationDate||item.published,
   eventType:eventKind,start,end,deadline,registration,eventUrl:item.eventUrl||(key(linkedEvent)!==key(item.url)?linkedEvent:''),articleChecked:true};
  const fresh=!enriched.published||Date.parse(enriched.published)>=now-120*86400000;
  const today=new Date(now).toISOString().slice(0,10);
  const upcoming=(end||start)>=today;
  const hasEvidence=upcoming||(!start&&(!deadline||deadline>=today)&&Boolean(eventParagraph||announcement.test(headline)||item.directEvent&&announcement.test(text)));
  const relevant=mode==='all'?Boolean(eventKind):competitive.has(eventKind);
  const cancelledNotice=paragraphs.some(line=>eventType(line)&&cancelled.test(line));
  enriched.isEvent=relevant&&fresh&&!cancelled.test(headline)&&!cancelledNotice&&!/EventCancelled|EventPostponed/i.test(status)&&
   (!archive.test(headline)||upcoming)&&hasEvidence;
  return enriched;
 }
 function isEvent(item,mode='competitions',now=Date.now()){
  const text=item.title+' '+item.text,headline=eventType(item.title),kind=headline||eventType(item.text);
  if(!(mode==='all'?(kind||item.directEvent):competitive.has(kind)))return false;
  if(item.published&&Date.parse(item.published)<now-120*86400000)return false;
  const years=(text.match(/\b20\d{2}\b/g)||[]).map(Number);if(years.length&&Math.max(...years)<new Date(now).getUTCFullYear())return false;
  if(mode==='competitions'&&/be fit|гимнастик|бальн.{0,15}танц|воркаут|футбол|теннис|шахмат/i.test(item.title))return false;
  return !archive.test(item.title)&&!cancelled.test(item.title)&&(Boolean(headline)||(mode==='all'&&item.directEvent)||announcement.test(text));
 }
 function checkPage(body){
  if(/^(?:Just a moment|One moment|Access denied|Checking your browser|Enable JavaScript)/i.test(clean(body)))throw Error('Источник требует проверки в браузере.');
 }
 function canCaptureFromListing(item){
  return item.isEvent&&(item.directEvent||announcement.test(item.title+' '+item.text)&&!archive.test(item.text));
 }
 function canReadArticle(target,source){
  const articleUrl=url(target);
  if(source.reader==='telegram'||!articleUrl)return false;
  const origin=new URL(articleUrl).origin;
  return [source.url,source.feedUrl].some(link=>link&&new URL(link).origin===origin);
 }
 function parse(body,source,mode='competitions',now=Date.now()){
  body=String(body||'');if(/<!DOCTYPE[^>]*\[|<!ENTITY/i.test(body))throw Error('Лента содержит неподдерживаемые XML-сущности.');
  checkPage(body);
  const result=[];
  function push(raw){const target=url(raw.url,source.feedUrl||source.url);const title=clean(raw.title).slice(0,250);if(!target||title.length<8)return;result.push({url:target,title,text:clean(raw.text).slice(0,1400),published:date(raw.published),sourceId:source.id,sourceName:source.name,sourceUrl:source.url,eventUrl:raw.eventUrl?url(raw.eventUrl,source.url):'',directEvent:Boolean(raw.directEvent),...(raw.lines?{lines:raw.lines}:{})});}
  if(source.reader==='telegram'){
   const starts=[...body.matchAll(/<div\b[^>]*class=["'][^"']*tgme_widget_message_wrap[^"']*["'][^>]*>/gi)].map(m=>m.index);
   for(let i=0;i<starts.length;i++){
    const block=body.slice(starts[i],starts[i+1]||body.length),post=attr((block.match(/<div\b[^>]*data-post=["'][^"']+["'][^>]*>/i)||[])[0],'data-post');
    if(!/^[a-zA-Z0-9_]+\/\d+$/.test(post))continue;
    const m=block.match(/<div\b[^>]*class=["'][^"']*tgme_widget_message_text[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);if(!m)continue;
    const text=clean(m[1]), lines=source.eventPostsOnly?m[1].split(/<br\b[^>]*>/i).map(clean).filter(Boolean).slice(0,80):[];
    const title=lines[0]?.length>=8?lines[0]:text.split(/(?<=[.!?])\s/)[0];
    push({url:'https://t.me/'+post,title:title.slice(0,220),text,published:attr((block.match(/<time\b[^>]*>/i)||[])[0],'datetime'),eventUrl:outgoing(m[1],'https://t.me/'+post),lines:lines.length?lines:null});
   }
   if(!starts.length)throw Error('Публичные сообщения канала недоступны. Приватные каналы не читаются.');
  }else if(/<(?:rss\b|feed\b|rdf:RDF\b)/i.test(body)){
   for(const m of body.matchAll(/<(?:item|entry)\b[^>]*>([\s\S]*?)<\/(?:item|entry)>/gi)){
    const part=m[1];let href=textTag(part,'link');if(!href){const links=[...part.matchAll(/<link\b([^>]*)\/?\s*>/gi)];href=links.map(x=>({href:attr(x[1],'href'),rel:attr(x[1],'rel')})).find(x=>x.href&&(!x.rel||x.rel==='alternate'))?.href||'';}
    const content=textTag(part,'description')||textTag(part,'summary')||textTag(part,'content');
    push({url:href,title:textTag(part,'title'),text:content,published:textTag(part,'pubDate')||textTag(part,'published')||textTag(part,'date')||textTag(part,'updated'),eventUrl:outgoing(content,url(href,source.feedUrl||source.url))});
   }
  }else{
   const base=source.feedUrl||source.url;
   const past=body.search(/<h[1-6]\b[^>]*>\s*Прошедшие события/i);if(past>=0)body=body.slice(0,past);
   const html=body.replace(/<!--[\s\S]*?-->|<(nav|footer|aside|form|script|style|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi,' ');
   for(const m of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)){
    const href=url(attr(m[1],'href'),base),title=clean(m[2]);if(!href||title.length<12||title.length>500||key(href)===key(base))continue;
    const u=new URL(href);if(/\.(pdf|jpg|png|svg|zip)$/i.test(u.pathname)||/privacy|policy|login|sign.?in|calendar.google/i.test(href))continue;
    const specific=/\/(?:news|novosti|posts?|articles?|announce(?:ments?)?|anonsy?|events?|calendar|veranstaltungen|termine?|aktuelles|meldungen|pressemitteilungen|veranstaltungskalender)\/[^/]+(?:\/|$)|\/20\d\d\/\d\d\/[^/]+/i.test(u.pathname)||/^\?(?:p|news_id|event_id|event)=\d+$/.test(u.search);
    const heading=/<h[1-6]\b/i.test(m[2]);
    if(!specific&&!(eventType(title)&&(/20\d{2}/.test(title)||heading))&&!(heading&&canReadArticle(href,source)))continue;
    if(/^(?:все (?:новости|события)|all (?:news|events)|подробнее|читать далее|register|registration|sign up|contact|privacy)$/i.test(title))continue;
    if(!canReadArticle(href,source)&&!eventType(title))continue;
    push({url:href,title,text:title,directEvent:/\/(?:events?|announce(?:ments?)?)\/\d+\/?$/i.test(u.pathname)});
   }
  }
  const unique=new Map();for(const item of result){const k=key(item.url),old=unique.get(k);if(!old||item.text.length>old.text.length)unique.set(k,item);}
  return [...unique.values()].filter(item=>{const years=(item.title.match(/\b20\d{2}\b/g)||[]).map(Number);return (!years.length||Math.max(...years)>=new Date(now).getUTCFullYear())&&(!item.published||Date.parse(item.published)>=now-120*86400000);}).slice(0,MAX_ITEMS).map(item=>({...item,isEvent:isEvent(item,mode,now)}));
 }
 scope.KhrushchakNewsParser={parse,article,canReadArticle,canCaptureFromListing,eventType,isEvent,key,clean,url,registrationInfo};
})(globalThis);
