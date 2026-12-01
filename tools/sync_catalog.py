"""Copy the edited desktop seed to the other bundled catalog files."""
import json
from pathlib import Path

root = Path(__file__).resolve().parents[1]
seed = json.loads((root / 'desktop/seed.json').read_text(encoding='utf-8-sig'))
for name, data in [('android/assets/seed.json', seed), ('desktop/catalog.json', seed['events'])]:
    (root / name).write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print('Synchronized Android seed and Windows catalog from desktop/seed.json.')
