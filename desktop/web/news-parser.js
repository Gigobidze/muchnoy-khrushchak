'use strict';
(function(scope){
 const MAX_ITEMS=35;
 const decode=s=>String(s||'').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi,(m,k)=>{if(k[0]==='#'){const n=parseInt(k.slice(k[1]?.toLowerCase()==='x'?2:1),k[1]?.toLowerCase()==='x'?16:10);return n>0&&n<=0x10ffff?String.fromCodePoint(n):'';}return({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '})[k.toLowerCase()]||m;});
 const clean=s=>decode(String(s||'').replace(/<(script|style|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi,' ').replace(/<[^>]+>/g,' ')).replace(/\s+/g,' ').trim();
 function url(raw,base){try{const u=new URL(decode(raw),base);if(u.protocol==='http:'&&(!u.port||u.port==='80')){u.protocol='https:';u.port='';}if(u.protocol!=='https:'||u.username||u.password||u.port&&u.port!=='443')return '';u.hash='';for(const key of [...u.searchParams.keys()])if(/^utm_/i.test(key)||['gclid','fbclid','msclkid'].includes(key))u.searchParams.delete(key);return u.href;}catch{return '';}}
 function key(raw){const s=url(raw);if(!s)return '';const u=new URL(s);if(u.hostname==='t.me')u.pathname=u.pathname.replace(/^\/s\//,'/').toLowerCase();return u.href.replace(/\/$/,'');}
 const textTag=(s,name)=>{const m=s.match(new RegExp('<(?:[\\w-]+:)?'+name+'\\b[^>]*>([\\s\\S]*?)<\\/(?:[\\w-]+:)?'+name+'>','i'));return m?decode(m[1]).trim():'';};
 const attr=(s,name)=>decode((String(s).match(new RegExp('(?:^|\\s)'+name+'\\s*=\\s*["\x27]([^"\x27]*)["\x27]','i'))||[])[1]||'');
 function date(s){const n=Date.parse(s);return Number.isFinite(n)?new Date(n).toISOString():'';}
 function outgoing(html,base){const links=[];for(const m of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)){const href=url(attr(m[1],'href'),base);if(!href)continue;const u=new URL(href);if(['t.me','telegram.me','vk.com','youtube.com','youtu.be','twitter.com','x.com'].includes(u.hostname))continue;if(/privacy|cookie|login|account|mailto|\.pdf$/i.test(href))continue;const label=clean(m[2]);links.push({url:href,score:(/itmo\.events\/events\/|\/competitions\/[^/]+|\/challenges\/[^/]+/i.test(href)?8:0)+(/регистрац|участв|подать|register|apply|official|hackathon|challenge/i.test(label)?5:0)});}return links.sort((a,b)=>b.score-a.score).find(l=>l.score>=5)?.url||'';}
 const eventWords=/хакатон|олимпиад|конкурс|чемпионат|турнир|hack(?:athon|@|[a-z]+)?\b|challenge|competition|contest|olympiad/i;
 const otherEvents=/конференц|школ[аыуе]|семинар|воркшоп|лекци|мастер.класс|фестивал|conference|workshop|summer school|winter school|meetup|sprint/i;
 function isEvent(item,mode='competitions',now=Date.now()){
  const text=item.title+' '+item.text;if(!eventWords.test(text)&&!(mode==='all'&&(otherEvents.test(text)||item.directEvent)))return false;
  if(item.published&&Date.parse(item.published)<now-120*86400000)return false;
  const years=(text.match(/\b20\d{2}\b/g)||[]).map(Number);if(years.length&&Math.max(...years)<new Date(now).getUTCFullYear())return false;
  if(mode==='competitions'&&(/be fit|гимнастик|бальн.{0,15}танц|воркаут|футбол|теннис|шахмат/i.test(item.title)||otherEvents.test(item.title)&&!eventWords.test(item.title)))return false;
  const archive=/подвел[аи]? итоги|подвели итоги|по итогам|итоги (?:конкурса|хакатона|олимпиады)|победител|приз[её]р|лауреат|завершился|состоялся|прош[её]л|winners announced|competition results|took place|was held/i.test(item.title);
  const call=/открыт.{0,30}(?:регистрац|при[её]м)|регистрац.{0,30}открыт|продолжается регистрац|подать заяв|при[её]м заяв|приглашаем|пройд[её]т|состоится|register now|applications? (?:are )?open|call for|apply now/i.test(text);
  const headline=eventWords.test(item.title)||(mode==='all'&&(otherEvents.test(item.title)||item.directEvent));
  return (!archive||call)&&(headline||call);
 }
 function parse(body,source,mode='competitions',now=Date.now()){
  body=String(body||'');if(/<!DOCTYPE[^>]*\[|<!ENTITY/i.test(body))throw Error('Лента содержит неподдерживаемые XML-сущности.');
  if(/^(?:Just a moment|One moment|Access denied|Checking your browser|Enable JavaScript)/i.test(clean(body)))throw Error('Источник требует проверки в браузере.');
  const result=[];
  function push(raw){const target=url(raw.url,source.feedUrl||source.url);const title=clean(raw.title).slice(0,250);if(!target||title.length<8)return;result.push({url:target,title,text:clean(raw.text).slice(0,1400),published:date(raw.published),sourceId:source.id,sourceName:source.name,sourceUrl:source.url,eventUrl:raw.eventUrl?url(raw.eventUrl,source.url):'',directEvent:Boolean(raw.directEvent)});}
  if(source.reader==='telegram'){
   const starts=[...body.matchAll(/<div\b[^>]*class=["'][^"']*tgme_widget_message_wrap[^"']*["'][^>]*>/gi)].map(m=>m.index);
   for(let i=0;i<starts.length;i++){
    const block=body.slice(starts[i],starts[i+1]||body.length),post=attr((block.match(/<div\b[^>]*data-post=["'][^"']+["'][^>]*>/i)||[])[0],'data-post');
    if(!/^[a-zA-Z0-9_]+\/\d+$/.test(post))continue;
    const m=block.match(/<div\b[^>]*class=["'][^"']*tgme_widget_message_text[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);if(!m)continue;
    const text=clean(m[1]);push({url:'https://t.me/'+post,title:text.split(/(?<=[.!?])\s/)[0].slice(0,220),text,published:attr((block.match(/<time\b[^>]*>/i)||[])[0],'datetime'),eventUrl:outgoing(m[1],'https://t.me/'+post)});
   }
   if(!starts.length)throw Error('Публичные сообщения канала недоступны. Приватные каналы не читаются.');
  }else if(/<(?:rss\b|feed\b|rdf:RDF\b)/i.test(body)){
   for(const m of body.matchAll(/<(?:item|entry)\b[^>]*>([\s\S]*?)<\/(?:item|entry)>/gi)){
    const part=m[1];let href=textTag(part,'link');if(!href){const links=[...part.matchAll(/<link\b([^>]*)\/?\s*>/gi)];href=links.map(x=>({href:attr(x[1],'href'),rel:attr(x[1],'rel')})).find(x=>x.href&&(!x.rel||x.rel==='alternate'))?.href||'';}
    const content=textTag(part,'description')||textTag(part,'summary')||textTag(part,'content');
    push({url:href,title:textTag(part,'title'),text:content,published:textTag(part,'pubDate')||textTag(part,'published')||textTag(part,'updated')||textTag(part,'date'),eventUrl:outgoing(content,href)});
   }
  }else{
   const base=source.feedUrl||source.url;
   const past=body.search(/<h[1-6]\b[^>]*>\s*Прошедшие события/i);if(past>=0)body=body.slice(0,past);
   for(const m of body.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)){
    const href=url(attr(m[1],'href'),base),title=clean(m[2]);if(!href||title.length<12||title.length>500||key(href)===key(base))continue;
    const u=new URL(href);if(/\.(pdf|jpg|png|svg|zip)$/i.test(u.pathname)||/privacy|policy|login|sign.?in|calendar.google/i.test(href))continue;
    const sourceHost=new URL(source.url).hostname;
    const specific=/\/news\/[^/]+|\/announce\/\d+|\/events\/\d+|\/event\/[^/]+/.test(u.pathname);
    const heading=/<h[1-6]\b/i.test(m[2]);
    if(!specific&&!(eventWords.test(title)&&(/20\d{2}/.test(title)||heading)))continue;
    if(!specific&&!eventWords.test(title))continue;
    if(/^(?:все (?:новости|события)|all (?:news|events)|подробнее|читать далее|register|registration|sign up|contact|privacy)$/i.test(title))continue;
    if(/news\.itmo\.ru|biotech\.itmo\.ru/.test(sourceHost)&&!specific)continue;
    push({url:href,title,text:title,directEvent:/itmo\.events\/events\/\d+/.test(href)});
   }
  }
  const unique=new Map();for(const item of result){const k=key(item.url),old=unique.get(k);if(!old||item.text.length>old.text.length)unique.set(k,item);}
  return [...unique.values()].filter(item=>{const years=(item.title.match(/\b20\d{2}\b/g)||[]).map(Number);return (!years.length||Math.max(...years)>=new Date(now).getUTCFullYear())&&(!item.published||Date.parse(item.published)>=now-120*86400000);}).slice(0,MAX_ITEMS).map(item=>({...item,isEvent:isEvent(item,mode,now)}));
 }
 scope.KhrushchakNewsParser={parse,isEvent,key,clean,url};
})(globalThis);
