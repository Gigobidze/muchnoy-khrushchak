'use strict';
(function(){
 let data=null,running=false,cancelled=false,dirty=false;
 const P=KhrushchakNewsParser,time=s=>s?new Date(s).toLocaleString('ru-RU'):'ещё не было';
 const get=async()=>{data=await api('news-state',{});return data;};
 function status(){if(!data)return;const n=data.config;const status=$('newsStatus');status.textContent=running?'Проверяю источники…':`Последняя успешная проверка: ${time(n.lastCompleted)}. Автосбор ${n.enabled?'включён':'выключен'}. Следующая проверка: ${n.enabled?time(n.nextCheckAt):'вручную'}.`;
  $('newsRunBtn').disabled=running;$('newsStopBtn').classList.toggle('hidden',!running);
  const error=n.lastError;replace($('newsLastReport'),node('p',{},`Последняя проверка: новостей ${n.lastFound||0}, новых событий ${n.lastAdded||0}.`),error?node('p',{class:'fit-warning'},error):null,...(n.sourceResults||[]).map(r=>node('p',{class:'muted'},(r.name||r.id)+': '+(r.ok?'прочитано публикаций: '+(r.found??1):r.error))));
 }
 function newsList(){if(!data)return;const q=$('newsQuery').value.toLowerCase(),mode=$('newsFilter').value,items=data.config.items||[];const shown=items.filter(i=>(!q||(i.title+' '+i.text+' '+i.sourceName).toLowerCase().includes(q))&&(mode==='all'||mode==='events'&&i.isEvent||mode==='pending'&&i.isEvent&&!i.eventId)).sort((a,b)=>(Date.parse(b.published)||0)-(Date.parse(a.published)||0)||String(b.seenAt).localeCompare(String(a.seenAt)));
  $('newsCount').textContent=`Показано ${shown.length} из ${items.length}`;
  replace($('newsList'),...shown.map(i=>node('article',{class:'news-card'},node('div',{class:'tag-row'},node('span',{class:'tag'},i.sourceName),node('span',{class:'tag neutral'},i.eventId?'Добавлено в каталог':i.isEvent?'Анонс · требует проверки':'Новость')),
   node('h3',{},link(i.title,i.url)),node('p',{},i.text.slice(0,320)),node('p',{class:'muted'},i.published?'Опубликовано: '+time(i.published):'Дата публикации не определена'),i.error?node('p',{class:'muted'},'Условия требуют уточнения: '+i.error):null,
   node('div',{class:'button-row'},link('Открыть публикацию ↗',i.url,'text-btn'),i.eventId?node('button',{class:'outline',onclick:async()=>{await load();const e=state.events.find(e=>e.id===i.eventId);if(e)details(e);}},'Досье события'):i.isEvent?node('button',{class:'outline',disabled:running?'disabled':null,onclick:()=>captureOne(i)},'Добавить событие'):null))),shown.length?null:node('div',{class:'empty'},node('h3',{},'Пока нет новостей'),node('p',{},'Запусти проверку источников или измени фильтр.')));
 }
 function directory(){if(!data)return;const q=$('itmoQuery').value.toLowerCase(),kind=$('itmoKind').value,cat=$('itmoCategory').value,star=$('itmoOnlyFavorites').checked,n=data.config;
  const items=data.sources.filter(s=>s.scope==='itmo'&&(!q||(s.name+' '+s.description+' '+s.url+' '+s.category).toLowerCase().includes(q))&&(kind==='all'||(kind==='telegram'?s.kind.startsWith('telegram'):s.kind==='website'))&&(cat==='all'||s.category===cat)&&(!star||n.sourceFavorites.includes(s.id)));
  $('itmoCount').textContent=`Показано ${items.length} из ${data.sources.filter(s=>s.scope==='itmo').length} ресурсов ИТМО`;
  replace($('itmoGrid'),...items.map(s=>node('article',{class:'source-card'},node('div',{class:'card-top'},node('span',{class:'tag'},s.category),node('button',{class:'icon-btn favorite'+(n.sourceFavorites.includes(s.id)?' active':''),'aria-label':(n.sourceFavorites.includes(s.id)?'Убрать источник из избранного: ':'В избранные источники: ')+s.name,onclick:async()=>{try{await api('news-source-favorite',{id:s.id});await refresh();}catch(e){toast(e.message,true);}}},n.sourceFavorites.includes(s.id)?'★':'☆')),
   node('h3',{},s.name),node('p',{},s.description),link(s.kind.startsWith('telegram')?'Открыть в Telegram ↗':new URL(s.url).hostname+' ↗',s.url,'text-btn'),node('p',{class:'muted'},s.verification,s.verifiedAt?' · '+dateLabel(s.verifiedAt):''),s.evidence&&s.evidence!==s.url?link('Откуда взята ссылка ↗',s.evidence,'source-link'):null,
   s.reader?node('label',{class:'check-label source-toggle'},node('input',{type:'checkbox',checked:n.selected.includes(s.id),onchange:async ev=>{try{const selected=ev.target.checked?[...n.selected,s.id]:n.selected.filter(x=>x!==s.id);if(selected.length>25)throw Error('Для одного запуска можно выбрать до 25 источников.');await api('news-settings',{enabled:n.enabled,intervalHours:n.intervalHours,eventMode:n.eventMode,selected});await refresh(true);}catch(e){ev.target.checked=!ev.target.checked;toast(e.message,true);}}}),'Читать новости автоматически'):node('p',{class:'muted'},'Справочная ссылка · открывается отдельно'))));
 }
 function settings(){if(!data||dirty)return;const n=data.config;$('newsEnabled').checked=n.enabled;$('newsInterval').value=String(n.intervalHours);$('newsEventMode').value=n.eventMode;
  replace($('newsSourceChoices'),...data.sources.filter(s=>s.reader).map(s=>node('label',{class:'check-label'},node('input',{type:'checkbox',value:s.id,checked:n.selected.includes(s.id),onchange:()=>{dirty=true;}}),s.name)));
  const categories=[...new Set(data.sources.filter(s=>s.scope==='itmo').map(s=>s.category))].sort((a,b)=>a.localeCompare(b,'ru')),value=$('itmoCategory').value;replace($('itmoCategory'),node('option',{value:'all'},'Все разделы'),...categories.map(c=>node('option',{value:c},c)));if(categories.includes(value))$('itmoCategory').value=value;
 }
 async function refresh(reset=false){await get();if(reset)dirty=false;settings();status();newsList();directory();}
 async function run(force=false){if(running)return;let begin;try{begin=await api('news-begin',{force});if(begin.skipped){if(force)toast(begin.reason==='running'?'Проверка уже запущена в другом окне.':'Проверка пока не требуется.');return;}}catch(e){if(force)toast(e.message,true);return;}
  running=true;cancelled=false;const results=[],all=[];let added=0,found=0,error='';
  try{
   await get();status();newsList();
   const sources=begin.sources;
   for(let offset=0;offset<sources.length&&!cancelled;offset+=2){
    const batch=await Promise.all(sources.slice(offset,offset+2).map(async source=>{try{const r=await api('news-fetch',{runId:begin.runId,sourceId:source.id});const items=P.parse(r.body,source,begin.config.eventMode);if(!items.length)throw Error('На странице не найдены публикации поддерживаемого формата.');results.push({id:source.id,name:source.name,ok:true,found:items.length,error:''});return items;}catch(e){results.push({id:source.id,name:source.name,ok:false,found:0,error:e.message.slice(0,300)});return [];}}));all.push(...batch.flat());$('newsStatus').textContent=`Проверено источников: ${Math.min(offset+2,sources.length)} / ${sources.length}`;
   }
   const known=new Map(begin.config.items.map(i=>[P.key(i.url),i]));
   const feeds=new Map(sources.map(source=>[source.id,source]));
   const readable=item=>P.canReadArticle(item.url,feeds.get(item.sourceId));
   const unique=new Map();
   for(const item of all){
    const key=P.key(item.url),old=unique.get(key);
    if(!old||(!readable(old)&&readable(item)))unique.set(key,item);
   }
   const items=[...unique.values()].filter(item=>!known.get(P.key(item.url))?.eventId);
   const pending=items.filter(item=>!known.get(P.key(item.url))?.articleChecked&&readable(item));
   const queues=new Map(sources.map(source=>[source.id,[]]));
   pending.sort((a,b)=>Number(known.has(P.key(a.url)))-Number(known.has(P.key(b.url)))||Number(b.isEvent)-Number(a.isEvent));
   for(const item of pending){const queue=queues.get(item.sourceId);if(queue.length<5)queue.push(item);}
   const articles=Array.from({length:5},(_,i)=>[...queues.values()].map(queue=>queue[i]).filter(Boolean)).flat().slice(0,24);
   const reviewed=new Map();
   for(let offset=0;offset<articles.length&&!cancelled;offset+=4){
    $('newsStatus').textContent='Читаю публикации: '+Math.min(offset+4,articles.length)+' / '+articles.length;
    await Promise.all(articles.slice(offset,offset+4).map(async item=>{
     try{
      const response=await api('news-fetch',{runId:begin.runId,sourceId:item.sourceId,articleUrl:item.url});
      reviewed.set(P.key(item.url),P.article(response.body,item,begin.config.eventMode));
     }catch(error){reviewed.set(P.key(item.url),{...item,isEvent:P.canCaptureFromListing(item),error:error.message.slice(0,300)});}
    }));
   }
   const today=new Date().toISOString().slice(0,10);
   const selected=items.map(item=>{
    const key=P.key(item.url),old=known.get(key);
    if(reviewed.has(key))return reviewed.get(key);
    if(old?.articleChecked){
     const lastDay=old.end||old.start||old.deadline;
     return lastDay&&lastDay<today?{...old,isEvent:false}:old;
    }
    return readable(item)?{...item,isEvent:false}:item;
   }).sort((a,b)=>Number(b.isEvent)-Number(a.isEvent)||Number(b.articleChecked||false)-Number(a.articleChecked||false)||
    Number(known.has(P.key(a.url)))-Number(known.has(P.key(b.url)))||String(b.published).localeCompare(String(a.published))).slice(0,100);
   let budget=12;
   for(let i=0;i<selected.length&&!cancelled;i++){
    const item=selected[i],old=known.get(P.key(item.url));found++;
    if(old&&!item.isEvent&&!old.isEvent&&old.title===item.title&&old.text===item.text&&Boolean(old.articleChecked)===Boolean(item.articleChecked)&&old.error===(item.error||''))continue;
    const capture=item.isEvent&&budget>0;if(capture)budget--;
    const result=await api('news-item',{runId:begin.runId,item,capture});added+=result.added||0;$('newsStatus').textContent=`Обработано публикаций: ${i+1} / ${selected.length}. Добавлено событий: ${added}`;
   }
  }catch(e){error=e.message;}
  finally{
   if(!cancelled)try{await api('news-finish',{runId:begin.runId,results,added,found,error});}catch(e){error=error||e.message;}
   running=false;await refresh();await load();if(force)toast(cancelled?'Проверка остановлена. Сохранённые находки остались в базе.':error?error:`Проверка завершена. Новых событий: ${added}.`,Boolean(error));
  }
 }
 async function captureOne(item){
  if(running)return;let begin,finished=false;running=true;cancelled=false;status();newsList();
  try{begin=await api('news-begin',{force:true,single:true});if(begin.skipped)throw Error('Дождись завершения текущей проверки.');const result=await api('news-item',{runId:begin.runId,item:{...item,isEvent:true},capture:true});await api('news-finish',{runId:begin.runId,results:[{name:item.sourceName,ok:true}],added:result.added,found:1,error:result.error||''});finished=true;await load();toast(result.eventId?'Событие сохранено в каталоге.':result.error||'Условия не удалось прочитать.',!result.eventId);}
  catch(e){toast(cancelled?'Проверка остановлена.':e.message,!cancelled);}
  finally{if(begin?.runId&&!finished&&!cancelled)try{await api('news-cancel',{});}catch{}running=false;await refresh();}
 }
 async function init(){
  for(const id of ['newsQuery','newsFilter'])$(id).addEventListener(id==='newsQuery'?'input':'change',newsList);
  for(const id of ['itmoQuery','itmoKind','itmoCategory','itmoOnlyFavorites'])$(id).addEventListener(id==='itmoQuery'?'input':'change',directory);
  for(const id of ['newsEnabled','newsInterval','newsEventMode'])$(id).addEventListener('change',()=>{dirty=true;});
  $('newsRunBtn').addEventListener('click',()=>run(true));$('newsStopBtn').addEventListener('click',async()=>{cancelled=true;try{await api('news-cancel',{});}catch{};$('newsStatus').textContent='Останавливаю проверку после текущего запроса…';});
  $('newsSettingsForm').addEventListener('submit',async e=>{e.preventDefault();const selected=[...$('newsSourceChoices').querySelectorAll('input:checked')].map(x=>x.value);try{if(selected.length>25)throw Error('Выбери до 25 источников.');await api('news-settings',{enabled:$('newsEnabled').checked,intervalHours:Number($('newsInterval').value),eventMode:$('newsEventMode').value,selected});await refresh(true);toast('Настройки автосбора сохранены.');run(false);}catch(error){toast(error.message,true);}});
  $('itmoAddSourceForm').addEventListener('submit',async e=>{e.preventDefault();try{await api('news-source-add',{name:$('itmoSourceName').value,url:$('itmoSourceUrl').value,reader:$('itmoSourceReader').value,scope:$('itmoSourceScope').value});e.target.reset();await refresh(true);toast('Источник сохранён. Его можно выбрать для автосбора.');}catch(error){toast(error.message,true);}});
  try{await refresh();run(false);}catch(error){$('newsStatus').textContent='Не удалось загрузить настройки: '+error.message;}
  setInterval(()=>{if(!document.hidden)run(false);},60000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)run(false);});
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
