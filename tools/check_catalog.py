"""Validate the public seed and its synchronized copies. No network calls."""
import json
from pathlib import Path

root = Path(__file__).resolve().parents[1]
read = lambda name: json.loads((root / name).read_text(encoding='utf-8-sig'))
seed = read('desktop/seed.json')
assert seed == read('android/assets/seed.json'), 'Run tools/sync_catalog.py.'
assert seed['events'] == read('desktop/catalog.json'), 'Run tools/sync_catalog.py.'
assert not seed.get('favorites')
assert not any(seed['profile'].get(k) for k in ['level', 'year', 'university', 'age', 'studyCountry', 'citizenship', 'extra'])
assert not any(link.get('note') for link in seed['links'])
assert not any(k in seed for k in ['key', 'apiKey', 'keyConfigured'])
assert '\ufffd' not in json.dumps(seed, ensure_ascii=False)
fields = set('description type audience eligibility dates deadline price participants teamSize format location flight accommodation meals otherCosts certificate reputation'.split())
ids = {event['id'] for event in seed['events']}
assert len(ids) == len(seed['events'])
assert all(link['eventIds'] and set(link['eventIds']) <= ids for link in seed['links'])
for event in seed['events']:
    assert set(event['facts']) == fields, event['name']
    sources = {source['url'] for source in event['sources']}
    for fact in event['facts'].values():
        assert fact['state'] in ['verified', 'extracted', 'unknown', 'na']
        assert not fact['url'] or fact['url'] in sources, event['name']
        if fact['state'] == 'verified':
            assert fact['url'], event['name']
print(f"PASS public catalog: {len(seed['events'])} cards, {len(seed['links'])} links; consistent files, valid references, no private profile, notes or keys.")

a=read('desktop/web/discovery-sources.json');assert a==read('android/assets/discovery-sources.json')
assert len(a)==53 and len([s for s in a if s['scope']=='itmo'])==48
assert {'itmo-news', 'jinr-news'} <= {s['id'] for s in a if s['auto']}
assert len({s['id'] for s in a})==len(a)
assert {'https://t.me/itmobiotech','https://t.me/CSNKOV','https://t.me/itmosno'} <= {s['url'] for s in a}
for name in ['news-parser.js','news-ui.js']:
    assert (root/'desktop/web'/name).read_bytes()==(root/'android/assets'/name).read_bytes()
print('PASS synchronized parser, UI and 53 sources including university and research institute news.')
