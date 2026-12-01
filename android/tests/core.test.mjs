import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import '../assets/mobile-core.js';
const K=globalThis.KhrushchakCore;
const seed=JSON.parse(await fs.readFile(new URL('../assets/seed.json',import.meta.url),'utf8'));
assert.equal(seed.links.length,74);assert.equal(new Set(seed.links.map(l=>K.linkKey(l.url))).size,74);assert.equal(seed.events.length,93);assert.equal(seed.profile.citizenship,'');assert(!('key' in seed));
let disk=structuredClone(seed),secret='',writes=0,networkCalls=0;
const fake={async request(action,body={}){
 if(action==='state.read')return structuredClone(disk);
 if(action==='state.write'){disk=structuredClone(body.state);writes++;return {ok:true};}
 if(action==='asset.read'&&body.name==='seed.json')return JSON.stringify(seed);
 if(action==='secret.status')return Boolean(secret);
 if(action==='secret.save'){secret=body.key;return {ok:true};}
 if(action==='network.get'){networkCalls++;if(body.url==='https://example.org/mobile-fixture')return {body:`<title>Bio Fixture</title><script type="application/ld+json">{"@type":"Event","name":"Bioinformatics fixture","startDate":"2027-03-01","endDate":"2027-03-02","description":"bioinformatics test","eventAttendanceMode":"https://schema.org/OnlineEventAttendanceMode","offers":{"price":0,"priceCurrency":"EUR"}}</script>`};throw Error('offline fixture');}
 throw Error('Unsupported mock action '+action);
}};
const core=await new K.MobileCore(fake).init();
assert.equal((await core.api('state')).links.length,74);
const paste='[https://example.org/mobile-fixture](https://example.org/mobile-fixture?utm_source=chatgpt.com)\nhttps://example.org/mobile-fixture#details';
const saved=await core.api('links-add',{text:paste,note:'my note'});assert.equal(saved.added,1);assert.equal(saved.duplicates,1);assert.equal(disk.links.length,75);assert.equal(networkCalls,0,'Save must persist without network.');
const id=saved.ids[0];await core.api('links-note',{id,note:'updated note'});
const parsed=await core.api('links-parse',{id,mode:'free'});assert(parsed.ok);let state=await core.api('state');let link=state.links.find(l=>l.id===id);assert.equal(link.status,'parsed');assert.equal(link.note,'updated note');const event=state.events.find(e=>e.id===link.eventIds[0]);assert.equal(event.price,'free');assert.equal(event.format,'online');assert.equal(event.start,'2027-03-01');assert.equal(event.facts.flight.text,'Не указано');
const unknown=await K.parseHtml('<title>Unknown fee</title>','https://example.org/unknown');assert.equal(unknown.price,'unknown');assert.equal(unknown.start,'');
const invalidDate=await K.normalize({...unknown,start:'2027-02-31'});assert.equal(invalidDate.start,'');
const failed=await core.api('links-add',{text:'https://example.org/unreachable'});assert.equal((await core.api('links-parse',{id:failed.ids[0],mode:'free'})).ok,false);state=await core.api('state');assert.equal(state.links.find(l=>l.id===failed.ids[0]).status,'error');
const forbidden=await core.api('links-add',{text:'https://127.0.0.1/'});assert.equal(forbidden.added,0);assert.equal(forbidden.rejected.length,1);assert.equal(K.safeUrl('javascript:alert(1)'),'');assert.equal(K.safeUrl('https://user:password@example.org/'),'');assert.notEqual(K.linkKey('https://example.org/Event'),K.linkKey('https://example.org/event'));
await assert.rejects(core.api('links-parse',{id,mode:'ai'}),/ключ/i);
await core.api('settings',{model:'gpt-6.2-astra',key:'test-not-real'});assert.equal((await core.api('state')).keyConfigured,true);assert(!JSON.stringify(disk).includes('test-not-real'),'Secret must not enter the state database.');await core.api('settings',{model:'gpt-6.2-astra',key:''});
await core.api('favorite',{id:event.id});const restarted=await new K.MobileCore(fake).init();assert((await restarted.api('state')).favorites.includes(event.id));assert.equal((await restarted.api('state')).links.find(l=>l.id===id).note,'updated note');
const backup=await core.api('backup');assert.equal(backup.links.length,76);assert(!('profile'in backup));assert(!('key'in backup));
const count=core.state.events.length;const imported=await core.api('import',{events:backup.events,links:backup.links,favorites:backup.favorites});assert.equal(imported.added,0);assert.equal(core.state.events.length,count);assert.equal(core.state.links.length,76);
const allowed=new Set(['https://example.org/unknown']);const ungrounded=await K.normalize({...unknown,start:'2030-01-01',facts:{...unknown.facts,dates:{text:'2030-01-01',url:'https://fabricated.example/event'}}},allowed);assert.equal(ungrounded.start,'');assert.equal(ungrounded.facts.dates.url,'');
const response={output:[{type:'web_search_call',action:{sources:[{type:'url',url:'https://example.org/rules'}]}},{type:'message',content:[{type:'output_text',text:'Research',annotations:[{type:'url_citation',url:'https://example.org/event'}]}]}]};assert.equal(K.responseSources(response).size,2);assert.equal(K.responseText(response),'Research');assert.equal(K.schema().properties.events.items.properties.facts.required.length,17);
disk.links[0].status='processing';const recovered=await new K.MobileCore(fake).init();assert.equal(recovered.state.links[0].status,'saved');assert(writes>10);
console.log('PASS mobile core: 74 shipped links, 93 cards, durable save, metadata, duplicates, URL safety, parsing, unknown fields, errors, favorites, restart, backup/import, separate secrets and evidence validation');
const plain=await K.parseHtml('<title>Bio Hackathon</title><p>Undergraduate students aged 18 or over may apply.</p><p>Registration deadline: 7 December 2026.</p><p>Travel costs and accommodation are paid by participants.</p><p>Teams of 3 to 5 participants.</p><footer>Flights included for everyone</footer>','https://example.org/plain');
assert(plain.facts.audience.url&&plain.facts.deadline.url&&plain.facts.teamSize.url);assert(plain.facts.flight.text.includes('paid by participants'));assert.equal(plain.facts.flight.state,'extracted');assert.equal(plain.start,'');
await assert.rejects(K.parseHtml('<title>One moment, please...</title>','https://example.org/challenge'),/браузере/);
await assert.rejects(K.parseHtml('<title>�����</title>','https://example.org/corrupt'),/кодировке/);
const original=JSON.parse(await fs.readFile(new URL('./legacy-seed.json',import.meta.url),'utf8'));
disk=structuredClone(original);const alias=Object.keys(seed.idAliases)[0];disk.favorites=[alias];disk.links[0].note='preserve my private note';disk.profile.university='Migration test university';
disk.events.push({...structuredClone(seed.events[0]),id:'custom-user-id',name:'Custom user event',sources:[{url:'https://example.org/custom',title:'custom',kind:'candidate'}],curationVersion:0});
const migrated=await new K.MobileCore(fake).init();assert.equal(migrated.state.curationVersion,2);assert.equal(migrated.state.events.length,94);assert(migrated.state.favorites.includes(seed.idAliases[alias]));assert.equal(migrated.state.links[0].note,'preserve my private note');assert.equal(migrated.state.profile.university,'Migration test university');assert(!JSON.stringify(migrated.state.events).includes('�'));
assert.equal((await migrated.api('import',{events:seed.events})).added,0,'Importing the repaired catalog must not duplicate curated editions.');
const again=await new K.MobileCore(fake).init();assert.equal(again.state.events.length,94);assert.equal(again.state.links.length,74);
console.log('PASS quality repair: ordinary HTML, blocked and corrupt pages, 91→93 migration, alias favorites, private notes/profile/custom events, idempotent restart/import');
