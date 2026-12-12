import pathlib

E = pathlib.Path('.')
counts = {}

TARGETS = [
    'src/components/performance/HomeInsightCards.tsx',
    'src/components/performance/home-insight-data.ts',
    'src/components/performance/list/StaleDataNotice.tsx',
]
for t in TARGETS:
    assert (E / t).exists(), f'missing {t}'
refs = []
for p in E.rglob('*'):
    if not p.is_file() or '.git' in p.parts or 'node_modules' in p.parts:
        continue
    rel = str(p)
    if rel in {'scripts/_ds_transform.py', '.github/workflows/_ds-transform.yml'}:
        continue
    if rel in TARGETS or rel == 'src/components/PerformanceList.tsx':
        continue
    if p.suffix.lower() not in {'.tsx', '.ts', '.js', '.jsx', '.mjs', '.json', '.yml', '.yaml'}:
        continue
    try:
        s = p.read_text(errors='ignore')
    except OSError:
        continue
    for name in ['HomeInsightCards', 'home-insight-data', 'StaleDataNotice']:
        if name in s:
            refs.append(f'{rel}:{name}')
assert not refs, f'still referenced elsewhere: {refs}'
counts['reference scan clean'] = 1

p = E / 'src/components/PerformanceList.tsx'
s = p.read_text()


def exact(old, new, label, want=1):
    global s
    got = s.count(old)
    assert abs(got - want) <= 5 and got > 0, f'{label}: {got} != {want}'
    s = s.replace(old, new)
    counts[label] = got


exact("import HomeInsightCards from './performance/HomeInsightCards';\n", '', 'import HomeInsightCards')
exact("import StaleDataNotice from '@/components/performance/list/StaleDataNotice';\n", '', 'import StaleDataNotice')
exact('                <StaleDataNotice generatedAt={buildInfo?.generatedAt} />\n\n', '', 'render StaleDataNotice')
exact('                    <HomeInsightCards />\n', '', 'render HomeInsightCards')
exact('<div className="max-w-7xl mx-auto mt-14 px-4 space-y-14 relative z-10">',
      '<div className="max-w-7xl mx-auto mt-8 px-4 space-y-14 relative z-10">',
      'section top margin')
exact('    // 상단의 (i)(StaleDataNotice) 뒤에 둔다(소유자 요청).',
      '    // 화면에 직접 쓰지 않는다(소유자 요청으로 기준 시각 (i) 제거, 2026-12-13).',
      'stale comment')
p.write_text(s)

for t in TARGETS:
    (E / t).unlink()
    counts[f'deleted {t}'] = 1

s = p.read_text()
for name in ['HomeInsightCards', 'StaleDataNotice']:
    assert name not in s, name
print(counts)
print('total', sum(counts.values()))
