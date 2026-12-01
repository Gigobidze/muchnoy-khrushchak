import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import '../assets/mobile-core.js';
import '../assets/news-parser.js';
import '../assets/mobile-discovery.js';
const K=KhrushchakCore,P=KhrushchakNewsParser;
const seed=JSON.parse(await fs.readFile(new URL('../assets/seed.json',import.meta.url),'utf8'));
const sources=JSON.parse(await fs.readFile(new URL('../assets/discovery-sources.json',import.meta.url),'utf8'));
let disk=structuredClone(seed),net=0,paid=0;
const platform={async request(action,body={}){
 if(action==='state.read')return structuredClone(disk);
 if(action==='state.write'){disk=structuredClone(body.state);return {ok:true};}
 if(action==='secret.status')return false;
 if(action==='asset.read')return JSON.stringify(body.name==='seed.json'?seed:sources);
 if(action==='network.ai'){paid++;throw Error('Paid API must never be automatic');}
 if(action==='network.get'){net++;if(body.url==='https://example.org/blocked')throw Error('Fixture HTTP 403');return {body:`<title>Bioinformatics Hackathon fixture 2027</title><p>Undergraduate students aged 18 or over.</p><p>Registration deadline: 7 December 2026.</p><script type="application/ld+json">{"@type":"Event","name":"Bioinformatics Hackathon fixture 2027","startDate":"2027-01-08","eventAttendanceMode":"https://schema.org/OnlineEventAttendanceMode"}</script>`,url:body.url};}
 throw Error(action);
}};
const core=await new K.MobileCore(platform).init();let n=await core.api('news-state');assert.equal(n.sources.length,52);assert.equal(n.sources.filter(s=>s.scope==='itmo').length,48);assert(n.config.enabled);assert.equal(n.config.selected.length,8);
await assert.rejects(core.api('news-source-add',{name:'Private',url:'https://127.0.0.1/'}),/публичная/);
await assert.rejects(core.api('news-source-add',{name:'Private channel',url:'https://t.me/+invite'}),/публичный/);
await core.api('news-source-favorite',{id:'itmo-biotech-tg'});assert((await core.api('news-state')).config.sourceFavorites.includes('itmo-biotech-tg'));
const custom=await core.api('news-source-add',{name:'Fixture RSS',url:'https://example.org/rss',reader:'rss',scope:'global'});assert(custom.id.startsWith('custom-'));
await assert.rejects(core.api('news-source-add',{name:'Duplicate',url:'https://example.org/rss?utm_source=duplicate'}),/уже есть/);
await core.api('news-settings',{enabled:false,intervalHours:6,eventMode:'competitions',selected:['itmo-events',custom.id]});assert((await core.api('news-begin',{force:false})).skipped);
let run=await core.api('news-begin',{force:true});assert(!run.skipped);assert.equal((await core.api('news-begin',{force:true})).reason,'running');
await assert.rejects(core.api('news-fetch',{runId:'wrong',sourceId:'itmo-events'}),/прервана/);
await assert.rejects(core.api('news-fetch',{runId:run.runId,sourceId:'itmo-root-tg'}),/не выбран/);
await core.api('news-fetch',{runId:run.runId,sourceId:'itmo-events'});
const item={url:'https://example.org/announce/1',eventUrl:'https://example.org/hackathon?utm_source=feed',title:'Bioinformatics Hackathon fixture 2027',text:'Applications open, teams of undergraduate students.',sourceId:custom.id,published:'2026-12-01T10:00:00Z',isEvent:true};
let result=await core.api('news-item',{runId:run.runId,item,capture:false});assert.equal(result.added,0);assert.equal(result.eventId,'');assert(core.state.news.items[0].isEvent);
result=await core.api('news-item',{runId:run.runId,item,capture:true});assert.equal(result.added,1);const id=result.eventId;const event=core.state.events.find(e=>e.id===id);assert.equal(event.start,'2027-01-08');assert.notEqual(event.start,item.published.slice(0,10));assert.equal(event.discoveredFrom,item.url);assert(event.sources.some(s=>s.url===item.url));
const second=await core.api('news-item',{runId:run.runId,item:{...item,url:'https://example.org/announce/2',eventUrl:'https://example.org/hackathon?utm_source=other'},capture:true});assert.equal(second.added,0);assert.equal(second.eventId,id);assert.equal(core.state.events.length,seed.events.length+1);
const closed=await core.api('news-item',{runId:run.runId,item:{...item,url:'https://example.org/announce/3',eventUrl:'https://example.org/blocked'},capture:true});assert(closed.eventId);assert(closed.error);assert(core.state.links.some(l=>l.url==='https://example.org/blocked'));
const beforeTelegram=net;const telegram=await core.api('news-item',{runId:run.runId,item:{url:'https://t.me/itmobiotech/999999',title:'Bio Hackathon 2027',text:'Undergraduate students aged 18 or over. Participation is free. Teams of 3 students. Online competition.',sourceId:'itmo-biotech-tg',isEvent:true},capture:true});assert(telegram.eventId);assert.equal(net,beforeTelegram);const te=core.state.events.find(e=>e.id===telegram.eventId);assert(te.facts.audience.text.includes('Undergraduate'));assert.equal(te.facts.audience.url,'https://t.me/itmobiotech/999999');
await core.api('news-finish',{runId:run.runId,results:[{name:'Fixture RSS',ok:true}],added:2,found:3});n=await core.api('news-state');assert.equal(n.config.lastAdded,2);assert(n.config.lastCompleted);assert(Date.parse(n.config.nextCheckAt)>Date.now());assert((await core.api('news-begin',{force:false})).skipped);
run=await core.api('news-begin',{force:true});await core.api('news-cancel',{});await assert.rejects(core.api('news-item',{runId:run.runId,item,capture:true}),/прервана/);
const restarted=await new K.MobileCore(platform).init();n=await restarted.api('news-state');assert.equal(n.config.items.length,4);assert(n.config.sourceFavorites.includes('itmo-biotech-tg'));assert.equal(n.config.enabled,false);assert.equal(paid,0);assert(net>0);
assert.equal(P.isEvent({title:'Hackathon 2018',text:'',published:''},'competitions'),false);assert.equal(P.isEvent({title:'ИТМО — среди победителей конкурса',text:'Итоги соревнования',published:''},'competitions'),false);
console.log('PASS news: 48 ITMO resources + international sources; persistent settings/favorites/custom feeds; run lease/cancel; automatic ingestion, queue budget, source evidence, no date confusion, canonical dedup, failed-page fallback and zero paid calls');
