import hashlib,json,sys,zipfile
from pathlib import Path
apk=Path(sys.argv[1])
with zipfile.ZipFile(apk) as z:
    names=set(z.namelist())
    assert {'AndroidManifest.xml','classes.dex','resources.arsc','assets/index.html','assets/mobile-core.js','assets/mobile-shell.js','assets/mobile.css','assets/seed.json','assets/mobile-discovery.js','assets/discovery-sources.json','assets/news-parser.js','assets/news-ui.js'}<=names
    assert not any(n.endswith(('.p12','.jks','.keystore')) or 'signing-password' in n or 'api-key.bin' in n for n in names)
    seed=json.loads(z.read('assets/seed.json'))
    assert len(seed['links'])==74 and len(seed['events'])==93 and seed['curationVersion']==2
    assert len({l['url'] for l in seed['links']})==74
    assert all(not seed['profile'].get(k) for k in ['university','age','citizenship','studyCountry'])
    assert 'key' not in seed and 'apiKey' not in seed
    for n in names:
        if n.startswith('assets/'):
            data=z.read(n)
            assert b'mobile.example.invalid' not in data and b'UI verification only' not in data,n
    sources=json.loads(z.read('assets/discovery-sources.json'))
    assert len(sources)==52 and len([s for s in sources if s['scope']=='itmo'])==48
    assert {'https://t.me/itmobiotech','https://t.me/CSNKOV','https://t.me/itmosno'} <= {s['url'] for s in sources}
    known_ids={e['id'] for e in seed['events']}
    assert all(all(event_id in known_ids for event_id in l.get('eventIds',[])) for l in seed['links'])
print('PASS APK assets: 74 unique URLs, 93 cards, valid card references, no test records, user profile or signing/API credentials')
print('APK SHA-256:',hashlib.sha256(apk.read_bytes()).hexdigest())
