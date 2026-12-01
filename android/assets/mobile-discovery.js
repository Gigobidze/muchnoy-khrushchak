'use strict';
(function(scope){
 const K=scope.KhrushchakCore,P=scope.KhrushchakNewsParser,clone=x=>JSON.parse(JSON.stringify(x)),utc=()=>new Date().toISOString(),short=(s,n)=>String(s||'').slice(0,n);
 const defaults=()=>({enabled:true,intervalHours:6,eventMode:'all',lastAttempt:'',lastCompleted:'',nextCheckAt:'',runId:'',runningUntil:'',lastError:'',selected:null,sourceFavorites:[],customSources:[],items:[],sourceResults:[],lastAdded:0,lastFound:0});
 const due=s=>!Number.isFinite(Date.parse(s))||Date.parse(s)<=Date.now();
 const eventTypes={hackathon:'Хакатон',olympiad:'Олимпиада',competition:'Конкурс / соревнование',conference:'Конференция / симпозиум',seminar:'Семинар / лекция',education:'Школа / интенсив',event:'Мероприятие'};
 function applyEvidence(event,item){
  const put=(key,text)=>{event.facts[key]={text,url:item.url,state:'extracted'};};
  if(Object.prototype.hasOwnProperty.call(eventTypes,item.eventType)){event.type=item.eventType;put('type',eventTypes[item.eventType]);}
  if(!event.start&&item.start){
   event.start=item.start;
   if(item.end>=item.start)event.end=item.end;
   put('dates',event.start+(event.end?' — '+event.end:''));
  }
  if(!event.deadline&&item.deadline){event.deadline=item.deadline;put('deadline',item.deadline);}
 }
 K.MobileCore.prototype.discovery=async function(action,body){
  if(!this.discoverySources)this.discoverySources=JSON.parse(await this.platform.request('asset.read',{name:'discovery-sources.json'}));
  const n=this.state.news||=defaults();for(const [k,v]of Object.entries(defaults()))if(n[k]===undefined)n[k]=v;
  const sources=()=>[...this.discoverySources,...n.customSources];if(n.selected===null)n.selected=sources().filter(s=>s.auto).map(s=>s.id);
  const check=()=>{if(!body.runId||body.runId!==n.runId||due(n.runningUntil))throw Error('Проверка новостей уже завершена или прервана. Можно запустить снова.');};
  if(action==='news-state')return {config:clone(n),sources:clone(sources())};
  if(action==='news-settings'){
   const hours=Number(body.intervalHours);if(![1,6,12,24].includes(hours))throw Error('Интервал: 1, 6, 12 или 24 часа.');
   const valid=new Set(sources().filter(s=>s.reader).map(s=>s.id));n.enabled=Boolean(body.enabled);n.intervalHours=hours;
   const mode=body.eventMode==='all'?'all':'competitions';
   if(n.eventMode!==mode)for(const item of n.items)if(!item.eventId)item.articleChecked=false;
   n.eventMode=mode;n.selected=[...new Set((body.selected||[]).filter(id=>valid.has(id)))].slice(0,25);n.nextCheckAt='';if(!n.enabled)n.runId=n.runningUntil='';await this.save();return {ok:true};
  }
  if(action==='news-source-add'){
   let url=K.safeUrl(body.url),name=short(body.name,160).trim(),reader=body.reader==='rss'?'rss':'html',kind='website';if(!url||!name)throw Error('Нужны название и публичная HTTPS-ссылка.');let feedUrl=url;
   if(new URL(url).hostname==='t.me'){const m=new URL(url).pathname.match(/^\/(?:s\/)?([A-Za-z][A-Za-z0-9_]{3,})\/?$/);if(!m)throw Error('Укажи публичный Telegram-канал без приглашения или номера поста.');url='https://t.me/'+m[1];feedUrl='https://t.me/s/'+m[1];reader='telegram';kind='telegram';}
   if(sources().some(s=>P.key(s.url)===P.key(url)))throw Error('Этот источник уже есть в справочнике.');if(n.customSources.length>=100)throw Error('Можно добавить до 100 своих источников.');
   const source={id:'custom-'+crypto.randomUUID(),name,url,feedUrl,reader,kind,category:'Мои источники',scope:body.scope==='global'?'global':'itmo',description:'',evidence:'',verification:'Добавлен пользователем; принадлежность не проверена',verifiedAt:'',auto:false};n.customSources.push(source);if(n.selected.length<25)n.selected.push(source.id);await this.save();return {ok:true,id:source.id};
  }
  if(action==='news-source-favorite'){if(!sources().some(s=>s.id===body.id))throw Error('Источник не найден.');n.sourceFavorites=n.sourceFavorites.includes(body.id)?n.sourceFavorites.filter(id=>id!==body.id):[...n.sourceFavorites,body.id];await this.save();return {ok:true};}
  if(action==='news-cancel'){n.runId=n.runningUntil='';await this.save();return {ok:true};}
  if(action==='news-begin'){
   if(n.runId&&!due(n.runningUntil))return {skipped:true,reason:'running'};if(!body.force&&(!n.enabled||!due(n.nextCheckAt)))return {skipped:true,reason:'not-due'};if(!n.selected.length&&!body.single)throw Error('Выбери хотя бы один источник.');n.runId=crypto.randomUUID();n.lastAttempt=utc();n.runningUntil=new Date(Date.now()+15*60000).toISOString();n.nextCheckAt=n.runningUntil;n.lastError='';await this.save();return {skipped:false,runId:n.runId,config:clone(n),sources:clone(sources().filter(s=>n.selected.includes(s.id)&&s.reader))};
  }
  if(action==='news-fetch'){
   check();const source=sources().find(s=>s.id===body.sourceId&&n.selected.includes(s.id));
   if(!source?.reader)throw Error('Источник не выбран для чтения.');
   const url=body.articleUrl?K.safeUrl(body.articleUrl):source.feedUrl;
   if(body.articleUrl&&!P.canReadArticle(url,source))throw Error('Публикация должна находиться на выбранном сайте.');
   return this.platform.request('network.get',{url});
  }
  if(action==='news-item'){
   check();const raw=body.item||{},source=sources().find(s=>s.id===raw.sourceId),item={url:K.safeUrl(raw.url),eventUrl:K.safeUrl(raw.eventUrl),title:short(K.clean(raw.title),250),text:short(K.clean(raw.text),1400),published:short(raw.published,50),sourceId:raw.sourceId,sourceName:source?.name||'',sourceUrl:source?.url||'',isEvent:Boolean(raw.isEvent),directEvent:Boolean(raw.directEvent),eventId:'',error:short(K.clean(raw.error),300),seenAt:utc(),articleChecked:Boolean(raw.articleChecked),eventType:short(raw.eventType,20),start:K.datePart(raw.start),end:K.datePart(raw.end),deadline:K.datePart(raw.deadline)};if(!source||!item.url||!item.title)throw Error('Нет допустимого адреса или источника новости.');
   const previous=n.items.find(x=>P.key(x.url)===P.key(item.url));if(previous?.eventId)return {added:0,eventId:previous.eventId,duplicate:true};let added=0;
   if(item.isEvent&&body.capture!==false){if(this.busy)item.error='Поиск занят; событие можно добавить из новости позже.';else{this.busy=true;try{
    const target=item.eventUrl||item.url;
    const useAnnouncement=target===item.url||item.articleChecked;
    let e;try{e=new URL(target).hostname==='t.me'?await K.parseHtml('<p>'+item.text.replace(/[<>&]/g,' ')+'</p>',target,item.title,item.text):await this.page(target,useAnnouncement?item.title:'',useAnnouncement?item.text:'');}catch(error){e=await K.parseHtml('<p>'+item.text.replace(/[<>&]/g,' ')+'</p>',target,item.title,item.text);item.error=short(error.message,300);}
    if(target!==item.url&&!e.sources.some(s=>s.url===item.url))e.sources.push({title:'Исходный анонс: '+source.name,url:item.url,kind:'candidate'});
    applyEvidence(e,item);
    e.note='Автоматически найдено в «'+source.name+'». Дата публикации не считается датой мероприятия. Проверь допуск, сроки и расходы по источникам.'+(item.error?' Страница условий недоступна: '+item.error:'');e.status='partial';e.discoveredFrom=item.url;e.discoveredAt=item.seenAt;
    check();const existing=this.state.events.find(e=>e.sources.some(s=>P.key(s.url)===P.key(target)||P.key(s.url)===P.key(item.url)));if(existing)item.eventId=existing.id;else{added=await this.merge([e]);item.eventId=e.id;}
    if(!this.state.links.some(l=>P.key(l.url)===P.key(target))){const saved=await this.addLinks(target);const l=this.state.links.find(l=>l.id===saved.ids[0]);if(l){l.title=e.name;l.eventIds=[item.eventId];l.status='parsed';}}
   }catch(error){item.error=short(error.message,500);}finally{this.busy=false;}}}
   check();const i=n.items.findIndex(x=>P.key(x.url)===P.key(item.url));if(i<0)n.items.unshift(item);else n.items[i]=item;n.items=n.items.slice(0,300);await this.save();return {added,eventId:item.eventId,error:item.error,duplicate:false};
  }
  if(action==='news-finish'){
   check();n.sourceResults=(body.results||[]).slice(0,25);n.lastAdded=Number(body.added)||0;n.lastFound=Number(body.found)||0;n.lastError=short(body.error,900);const ok=n.sourceResults.some(r=>r.ok);if(ok)n.lastCompleted=utc();n.nextCheckAt=new Date(Date.now()+(ok?n.intervalHours*60:15)*60000).toISOString();n.runId=n.runningUntil='';await this.save();return {ok:true};
  }
  throw Error('Команда новостей не найдена.');
 };
})(globalThis);
