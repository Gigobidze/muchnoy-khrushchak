'use strict';
(function(){
 const callbacks=new Map();let sequence=0;
 window.__nativeResult=function(id,raw){const pending=callbacks.get(id);if(!pending)return;callbacks.delete(id);clearTimeout(pending.timer);try{const envelope=JSON.parse(raw);if(envelope.ok)pending.resolve(envelope.data);else pending.reject(Error(envelope.error||'Не удалось выполнить действие.'));}catch(error){pending.reject(error);}};
 const native=Boolean(window.MobileShell&&typeof window.MobileShell.request==='function');
 let dbPromise;
 function browserDb(){if(!dbPromise)dbPromise=new Promise((resolve,reject)=>{const r=indexedDB.open('khrushchak-mobile-preview',1);r.onupgradeneeded=()=>r.result.createObjectStore('kv');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});return dbPromise;}
 async function browserRead(){const db=await browserDb();const value=await new Promise((resolve,reject)=>{const r=db.transaction('kv').objectStore('kv').get('state');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});if(value)return value;const seed=await (await fetch('seed.json')).json();await browserWrite(seed);return seed;}
 async function browserWrite(state){const db=await browserDb();return new Promise((resolve,reject)=>{const t=db.transaction('kv','readwrite');t.objectStore('kv').put(state,'state');t.oncomplete=()=>resolve({ok:true});t.onerror=()=>reject(t.error);});}
 const platform={request(action,body={}){
  if(native)return new Promise((resolve,reject)=>{const id='mobile-'+(++sequence),ms=action==='network.ai'?550000:180000;const timer=action==='file.save'?null:setTimeout(()=>{callbacks.delete(id);reject(Error('Не удалось дождаться ответа. Сохранённая база остаётся на устройстве.'));},ms);callbacks.set(id,{resolve,reject,timer});try{window.MobileShell.request(id,action,JSON.stringify(body));}catch(error){callbacks.delete(id);clearTimeout(timer);reject(error);}});
  if(action==='state.read')return browserRead();if(action==='state.write')return browserWrite(body.state);
  if(action==='secret.status')return Promise.resolve(false);if(action==='secret.save')return body.key?Promise.reject(Error('API-ключ вводится только в установленном Android-приложении.')):Promise.resolve({ok:true});
  if(action==='asset.read')return fetch(body.name).then(r=>r.text());
  if(action==='network.get')return fetch('_mobile_proxy?url='+encodeURIComponent(body.url)).then(async r=>{const data=await r.json();if(!r.ok)throw Error(data.error||'Источник недоступен.');return data;});
  if(action==='network.ai')return Promise.reject(Error('AI-поиск проверяется в установленном приложении с собственным API-ключом.'));
  if(action==='file.save'){const url=URL.createObjectURL(new Blob([body.text],{type:body.mime}));const a=document.createElement('a');a.href=url;a.download=body.name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);return Promise.resolve({ok:true});}
  if(action==='app.open'){window.open(body.url,'_blank','noopener,noreferrer');return Promise.resolve({ok:true});}
  return Promise.reject(Error('Действие недоступно.'));
 }};
 window.MobileAppPlatform=platform;
 window.mobileReady=new KhrushchakCore.MobileCore(platform).init();
 window.__receiveSharedText=function(text){const urls=KhrushchakCore.extractedLinks(text);if(!urls.length)return;document.getElementById('linksInput').value=urls.join('\n');document.getElementById('saveLinksForm').classList.remove('mobile-collapsed');if(typeof setView==='function')setView('links');document.getElementById('linksInput').focus();};
 window.__handleAndroidBack=function(){const dialog=document.querySelector('dialog[open]');if(dialog){dialog.close();return true;}if(typeof view!=='undefined'&&view!=='catalog'){setView('catalog');return true;}return false;};
 document.addEventListener('click',function(event){if(!native)return;const anchor=event.target.closest('a[href]');if(!anchor)return;const url=KhrushchakCore.safeUrl(anchor.href);if(!url||url.startsWith(location.origin))return;event.preventDefault();platform.request('app.open',{url}).catch(()=>{});});
 document.addEventListener('DOMContentLoaded',function(){
  document.getElementById('mobileMoreSources').addEventListener('click',()=>setView('sources'));
  document.getElementById('mobileMoreProfile').addEventListener('click',()=>setView('profile'));
  document.getElementById('mobileMoreSettings').addEventListener('click',()=>setView('settings'));
  document.getElementById('mobileImport').addEventListener('click',()=>document.getElementById('importFile').click());
  document.getElementById('mobileExport').addEventListener('click',()=>exportEvents());
  document.getElementById('mobileBackup').addEventListener('click',async()=>{try{const core=await mobileReady,data=await core.api('backup');await platform.request('file.save',{name:'Хрущак-резервная-копия-'+new Date().toISOString().slice(0,10)+'.json',mime:'application/json',text:JSON.stringify(data,null,2)});toast('Резервная копия сохранена.');}catch(error){toast(error.message,true);}});
  document.getElementById('mobileFilterToggle').addEventListener('click',function(){const panel=document.querySelector('.filter-panel');const opened=panel.classList.toggle('mobile-expanded');this.setAttribute('aria-expanded',String(opened));});
  document.getElementById('mobileAddLinks').addEventListener('click',function(){const form=document.getElementById('saveLinksForm');const opened=form.classList.toggle('mobile-collapsed');this.setAttribute('aria-expanded',String(!opened));if(!opened)document.getElementById('linksInput').focus();});
 });
})();
