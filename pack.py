#!/usr/bin/env python3
"""Package an already compiled, tested checkout. Never walk .git, SDK or user data."""
import hashlib
import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parent
manifest = json.loads((ROOT / 'manifest.json').read_text(encoding='utf-8'))
version = manifest['version']
assert version == json.loads((ROOT / 'package.json').read_text(encoding='utf-8'))['version']
assert manifest['api_version'] == '2.0.1' and manifest['toolpkg_id'] == 'com.operit.environment_context_injector'
assert manifest['main'] == 'dist/main.js' and not manifest['enabled_by_default']
assert manifest['requires'] == [{'id': 'com.operit.character_cards', 'min_version': '0.2.12'}]
files = {'manifest.json', 'tsconfig.json', 'README.md', 'package.json', 'pack.py',
         'vendor/chinese-days.min.js', 'vendor/chinese-days.LICENSE'}
for module in ('calendar', 'host', 'main', 'shared', 'snapshot', 'wellbeing', 'ui/index.ui'):
    files.update({f'src/{module}.ts', f'dist/{module}.js'})
# The test runner uses Node-only code. It stays in the development checkout.
output = ROOT.parent / 'artifacts' / f'environment-context-injector-v{version}.toolpkg'
output.parent.mkdir(exist_ok=True)
with ZipFile(output, 'w') as z:
    for name in sorted(files):
        path = ROOT / name
        assert path.resolve().is_relative_to(ROOT) and path.stat().st_size > 0
        data = path.read_bytes()
        if name.startswith(('dist/', 'src/')):
            for term in (b'query_memory', b'memory.query', b'relatedMemory', b'RelatedMemories',
                         b'related-memory', b'Java.', b'SharedPreferences', b'getCallerCardId'):
                assert term not in data, (name, term)
        entry = ZipInfo(name)
        entry.external_attr = 0o100644 << 16
        z.writestr(entry, data, compress_type=ZIP_DEFLATED)
with ZipFile(output) as z:
    assert z.testzip() is None and sorted(z.namelist()) == sorted(files)
    assert all(z.read(name) == (ROOT / name).read_bytes() for name in files)
print(output.name, len(files), 'entries', output.stat().st_size, 'bytes')
print('SHA-256', hashlib.sha256(output.read_bytes()).hexdigest())
