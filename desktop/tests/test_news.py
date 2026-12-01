import json,subprocess,time,sys
from pathlib import Path
from urllib.request import build_opener,ProxyHandler,Request
from urllib.parse import urlsplit
from urllib.error import HTTPError
R=Path(__file__).parent
data=R/('news-api-'+str(time.time_ns()));data.mkdir()
exe=Path(next((a for a in sys.argv[1:] if not a.startswith('--')),R.parent/'dist/Мучной Хрущак.exe')).resolve()
p=subprocess.Popen([str(exe),'--headless','--data-dir='+str(data.resolve())],creationflags=subprocess.CREATE_NO_WINDOW)
opener=build_opener(ProxyHandler({}));checks=0
try:
 for _ in range(100):
  if (data/'session.url').exists():break
  if p.poll() is not None:raise Exception('App exited')
  time.sleep(.05)
 base=(data/'session.url').read_text(encoding='utf-8-sig');origin='{0.scheme}://{0.netloc}'.format(urlsplit(base))
 def req(action,body=None,status=200):
  global checks
  request=Request(base+'api/'+action,data=None if body is None else json.dumps(body).encode(),headers={'Origin':origin,'Content-Type':'application/json'})
  try:response=opener.open(request,timeout=100)
  except HTTPError as error:response=error
  result=json.load(response);assert response.status==status,(action,response.status,result);checks+=1;return result
 assert req('state')['version']=='1.3.0'
 n=req('news-state',{});assert len(n['sources'])==53 and sum(s['scope']=='itmo' for s in n['sources'])==48 and len(n['config']['selected'])==10 and n['config']['eventMode']=='all'
 req('news-source-add',dict(name='Forbidden',url='https://127.0.0.1/'),400)
 req('news-source-add',dict(name='Private channel',url='https://t.me/+invite'),400)
 custom=req('news-source-add',dict(name='Fixture RSS',url='https://example.org/rss',reader='rss',scope='global'))['id']
 req('news-source-add',dict(name='Duplicate',url='https://example.org/rss?utm_source=x'),400)
 req('news-source-favorite',dict(id='itmo-biotech-tg'))
 req('news-settings',dict(enabled=False,intervalHours=6,eventMode='competitions',selected=['itmo-events',custom]))
 assert req('news-begin',dict(force=False))['skipped']
 run=req('news-begin',dict(force=True));assert not run['skipped']
 assert req('news-begin',dict(force=True))['reason']=='running'
 req('news-fetch',dict(runId='wrong',sourceId='itmo-events'),400)
 req('news-fetch',dict(runId=run['runId'],sourceId='itmo-root-tg'),400)
 req('news-fetch',dict(runId=run['runId'],sourceId=custom,articleUrl='https://example.net/news/1'),400)
 item=dict(url='https://example.org/news/fixture',title='Bioinformatics Hackathon fixture 2027',text='Applications open.',published='2026-12-01T10:00:00Z',sourceId=custom,isEvent=True,eventUrl='')
 result=req('news-item',dict(runId=run['runId'],item=item,capture=False));assert not result['eventId'] and result['added']==0
 assert len(req('state')['events'])==93
 req('news-item',dict(runId=run['runId'],item={**item,'url':'https://example.org/news/fixture?utm_source=x'},capture=False))
 assert len(req('news-state',{})['config']['items'])==1
 telegram=dict(url='https://t.me/itmobiotech/999999',title='Bio Hackathon 2027',text='Undergraduate students aged 18 or over. Participation is free. Teams of 3 students.',sourceId='itmo-biotech-tg',isEvent=True)
 t=req('news-item',dict(runId=run['runId'],item=telegram,capture=True));assert t['eventId'] and not t['error']
 e=next(e for e in req('state')['events'] if e['id']==t['eventId']);assert 'Undergraduate' in e['facts']['audience']['text'] and e['facts']['audience']['url']==telegram['url']
 seminar=dict(url='https://t.me/itmobiotech/999998',title='Научный семинар',text='Приглашаем студентов на научный семинар.',
              sourceId='itmo-biotech-tg',isEvent=True,articleChecked=True,eventType='seminar',
              start='2027-01-08',end='2027-01-09',deadline='2026-12-20',published='2026-12-01T10:00:00Z')
 s=req('news-item',dict(runId=run['runId'],item=seminar,capture=True));assert s['added']==1
 e=next(e for e in req('state')['events'] if e['id']==s['eventId'])
 assert (e['type'],e['start'],e['end'],e['deadline'])==('seminar','2027-01-08','2027-01-09','2026-12-20')
 assert all(e['facts'][field]['url']==seminar['url'] for field in ('type','dates','deadline'))
 assert req('news-item',dict(runId=run['runId'],item=seminar,capture=True))['added']==0
 added=0
 if '--live' in sys.argv:
  response=req('news-fetch',dict(runId=run['runId'],sourceId='itmo-events'));assert 'events/' in response['body']
  import re
  event_url='https://itmo.events/events/'+re.search(r'/events/(\d+)',response['body']).group(1)
  live=dict(url=event_url,eventUrl=event_url,title='ITMO event live test',text='Live source test.',sourceId='itmo-events',isEvent=True)
  first=req('news-item',dict(runId=run['runId'],item=live,capture=True));assert first['eventId'];added=first['added']
  again=req('news-item',dict(runId=run['runId'],item={**live,'url':live['url']+'?utm_source=duplicate'},capture=True));assert again['eventId']==first['eventId'] and again['added']==0
  e=next(e for e in req('state')['events'] if e['id']==first['eventId']);assert e['discoveredFrom']==live['url'];assert not e['start'].startswith('2026-12-01') or e['facts']['dates']['url']
  print('PASS live Windows news feed → candidate → catalog → duplicate suppression')
 req('news-finish',dict(runId=run['runId'],results=[dict(name='Fixture',ok=True)],added=added,found=1))
 n=req('news-state',{});assert n['config']['lastCompleted'] and n['config']['nextCheckAt']
 run=req('news-begin',dict(force=True));req('news-cancel',{});req('news-item',dict(runId=run['runId'],item=item,capture=False),400)
 disk=json.loads((data/'catalog.json').read_text(encoding='utf-8'));assert disk['news']['enabled']==False and 'itmo-biotech-tg' in disk['news']['sourceFavorites'] and disk['news']['customSources']
 print('PASS',checks,'Windows news API checks: source registry, settings, private URL rejection, run locks, cancellation, queue budget, persistence and canonical news dedup')
finally:p.terminate();p.wait(timeout=10)
