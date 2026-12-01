"""Saved-link persistence, failure recovery and upgrade tests. Disposable data only."""
import json
import subprocess
import sys
import time
from pathlib import Path
from urllib.request import build_opener, ProxyHandler, Request
from urllib.error import HTTPError
from urllib.parse import urlsplit

exe=Path(sys.argv[1]).resolve()
data_dir=Path(sys.argv[2]).resolve()
catalog=Path(__file__).parent.parent/'catalog.json'
data_dir.mkdir(parents=True,exist_ok=True)
db=data_dir/'catalog.json'
assert not db.exists(), 'Choose a new disposable test directory.'
legacy={'version':1,'curationVersion':2,'events':json.loads(catalog.read_text(encoding='utf-8')),'favorites':[],'model':'gpt-6.2-astra','profile':{'university':'Test University','level':'bachelor','year':'1','studyCountry':'Germany','citizenship':'Portugal','age':'20','topics':['biology'],'extra':'keep this profile'}}
db.write_text(json.dumps(legacy),encoding='utf-8')
opener=build_opener(ProxyHandler({}))
checks=0
process=None

def start():
    global process,base,origin
    previous=(data_dir/'session.url').read_text(encoding='utf-8-sig') if (data_dir/'session.url').exists() else ''
    process=subprocess.Popen([str(exe),'--headless','--data-dir='+str(data_dir)],stdout=subprocess.PIPE,stderr=subprocess.PIPE,creationflags=subprocess.CREATE_NO_WINDOW)
    for _ in range(100):
        if process.poll() is not None:
            raise RuntimeError(process.stderr.read().decode('cp1251',errors='replace'))
        if (data_dir/'session.url').exists():
            base=(data_dir/'session.url').read_text(encoding='utf-8-sig')
            if base!=previous:
                origin='{0.scheme}://{0.netloc}'.format(urlsplit(base));return
        time.sleep(.05)
    raise TimeoutError('Local instance did not start.')

def stop():
    global process
    if process and process.poll() is None:
        process.terminate();process.wait(timeout=10)

def req(route,body=None,expected=200):
    global checks
    request=Request(base+'api/'+route,data=None if body is None else json.dumps(body).encode(),headers={'Content-Type':'application/json','Origin':origin})
    try:response=opener.open(request,timeout=100)
    except HTTPError as ex:response=ex
    result=json.loads(response.read().decode())
    assert response.status==expected,(route,response.status,result)
    checks+=1
    return result

try:
    start()
    state=req('state');assert state['links']==[] and state['profile']['extra']=='keep this profile' and state['version']=='1.3.0'
    added=req('links-add',{'text':'https://events.example.invalid/Hackathon#details\nhttps://events.example.invalid/Hackathon#faq\nhttp://events.example.invalid/competition\njavascript:alert(1)\nhttps://127.0.0.1/','note':'<b>test note</b>'})
    assert added['added']==2 and added['duplicates']==1 and len(added['rejected'])==2
    first,second=added['ids'];state=req('state');assert len(state['links'])==2
    assert all(l['status']=='saved' and l['note']=='<b>test note</b>' for l in state['links'])
    assert len(json.loads(db.read_text())['links'])==2,'Links must be on disk before parsing.'
    duplicate=req('links-add',{'text':'https://events.example.invalid/Hackathon','note':'do not overwrite existing note'})
    assert duplicate['added']==0 and duplicate['duplicates']==1 and duplicate['ids']==[first]
    req('links-note',{'id':first,'note':'updated note'})
    failed=req('links-parse',{'id':first,'mode':'free'})
    assert not failed['ok'] and failed['error']
    state=req('state');saved=next(l for l in state['links'] if l['id']==first)
    assert saved['status']=='error' and saved['lastAttempt'] and saved['note']=='updated note' and len(state['events'])==len(legacy['events'])
    req('links-parse',{'id':second,'mode':'ai'},400)
    state=req('state');assert next(l for l in state['links'] if l['id']==second)['status']=='saved'
    req('links-add',{'text':'\n'.join('https://events.example.invalid/'+str(i) for i in range(51))},400)
    existing=req('links-add',{'text':state['events'][0]['sources'][0]['url']})
    state=req('state');known=next(l for l in state['links'] if l['id']==existing['ids'][0]);assert known['status']=='parsed' and known['eventIds']==[state['events'][0]['id']]
    stop();start()
    restarted=req('state');assert len(restarted['links'])==3 and restarted['profile']==state['profile']
    assert next(l for l in restarted['links'] if l['id']==first)['status']=='error'
    stop()
    raw=json.loads(db.read_text());next(l for l in raw['links'] if l['id']==second)['status']='processing';db.write_text(json.dumps(raw),encoding='utf-8')
    start();recovered=req('state');assert next(l for l in recovered['links'] if l['id']==second)['status']=='saved'
    if '--live' in sys.argv:
        live=req('links-add',{'text':'https://gh27.bat.or.th/'})
        parsed=req('links-parse',{'id':live['ids'][0],'mode':'free'});assert parsed['ok'],parsed
        final=req('state');record=next(l for l in final['links'] if l['id']==live['ids'][0]);assert record['status']=='parsed' and record['eventIds']
        print('PASS live public-page parsing and event linkage; no paid API requests')
    print(f'PASS {checks} API checks: legacy upgrade, batch save, duplicates, unsafe URLs, notes, errors, persistence, restart recovery')
finally:
    stop()
