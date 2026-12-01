"""Integration checks against a running, disposable local instance. No paid calls."""
import json
import sys
from pathlib import Path
from urllib.request import build_opener, ProxyHandler, Request
from urllib.error import HTTPError
from urllib.parse import urlsplit

base = Path(sys.argv[1]).read_text(encoding='utf-8-sig').strip()
origin = '{0.scheme}://{0.netloc}'.format(urlsplit(base))
opener = build_opener(ProxyHandler({}))
checks = 0

def req(route, body=None, *, source=origin, expected=200):
    global checks
    headers = {'Content-Type': 'application/json'}
    if source is not None:
        headers['Origin'] = source
    r = Request(base+'api/'+route, data=None if body is None else json.dumps(body).encode(),headers=headers)
    try:
        response = opener.open(r,timeout=140)
    except HTTPError as ex:
        response = ex
    data = json.loads(response.read().decode())
    assert response.status == expected, (route,response.status,data)
    checks += 1
    return data

s=req('state')
assert len(s['events']) >= 9 and not s['keyConfigured']
assert 'key' not in s and s['profile']['citizenship'] == ''
first=s['events'][0]['id']
req('favorite',{'id':first},source=None,expected=403)
req('favorite',{'id':first},source='https://untrusted.example',expected=403)
assert first in req('favorite',{'id':first})['favorites']
assert first not in req('favorite',{'id':first})['favorites']
req('profile',{'university':'Тестовый университет','level':'bachelor','year':'1','studyCountry':'Германия','citizenship':'Португалия','age':'20','topics':['biology','bioinformatics','ecology','biotech'],'extra':''})
saved=req('state')
assert saved['profile']['citizenship']=='Португалия' and saved['profile']['studyCountry']=='Германия'
req('settings',{'model':'gpt-6.2-astra','key':'sk-test-only-not-a-real-key'})
assert req('state')['keyConfigured']
req('settings',{'model':'gpt-6.2-astra','key':''})
assert not req('state')['keyConfigured']
req('search',{'query':'biology','mode':'ai'},expected=400)
req('inspect',{'query':'https://127.0.0.1/','mode':'free'},expected=400)
req('import',{'events':[{'name':'Invalid','sources':[{'url':'javascript:alert(1)'}]}]},expected=400)
before=len(req('state')['events'])
req('import',{'events':s['events']})
assert len(req('state')['events'])==before
for e in req('state')['events']:
    urls={x['url'] for x in e['sources']}
    assert set(e['facts']) == set('description type audience eligibility dates deadline price participants teamSize format location flight accommodation meals otherCosts certificate reputation'.split())
    assert all(not f['url'] or f['url'] in urls for f in e['facts'].values())
if '--live' in sys.argv:
    result=req('search',{'query':'bioinformatics hackathon','mode':'free'})
    assert result['found']>0
    print('LIVE',json.dumps(result,ensure_ascii=False))
print(f'PASS {checks} local API checks; profile, persistence, import, favorites, encrypted key, origin protection, evidence links')
