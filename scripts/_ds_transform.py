"""렛츠컬처 디자인시스템 이행 변환 (2026-12-12).

Next.js + Tailwind v4 구조라 이행은 세 층으로 한다.
1. src/app/layout.tsx: 토큰·기본형 링크, Noto Sans KR 굵기 900→800.
2. src/app/globals.css: 액센트 배리에이션 브리지 + Tailwind @theme
   스케일(text·radius·container)을 토큰에 연결 + 리터럴 치환.
3. src/**/*.tsx 클래스 치환. admin 디렉터리는 건드리지 않는다.
각 치환은 총 횟수를 assert로 검증하고 마지막에 횟수를 출력한다.
"""
import collections
import pathlib
import re

E = pathlib.Path('.')
counts = collections.Counter()

TOKENS_LINK = '<link rel="stylesheet" href="https://pyw31337.github.io/lets/sdk/lds-tokens.css?v=1.0.0" />'
BASE_LINK = '<link rel="stylesheet" href="https://pyw31337.github.io/lets/sdk/lds-base.css?v=1.0.0" />'


def exact(path, pairs, label):
    s = path.read_text()
    for old, new, want in pairs:
        got = s.count(old)
        assert got == want, f'{path}: {old!r} count {got} != {want}'
        s = s.replace(old, new)
        counts[label] += got
    path.write_text(s)


exact(E / 'src/app/layout.tsx', [
    ('        <link rel="preconnect" href="https://wsrv.nl" crossOrigin="" />',
     '        ' + TOKENS_LINK + '\n'
     '        ' + BASE_LINK + '\n'
     '        <link rel="preconnect" href="https://wsrv.nl" crossOrigin="" />', 1),
    ('  weight: ["300", "400", "500", "700", "900"],',
     '  weight: ["300", "400", "500", "700", "800"],', 1),
], 'layout token links/font weight')

FS = {'12': 'fs-caption, 12', '12.5': 'fs-caption, 12',
      '13': 'fs-sm, 13', '13.5': 'fs-sm, 13',
      '14': 'fs-body, 15', '14.5': 'fs-body, 15', '15': 'fs-body, 15',
      '16': 'fs-lg, 17', '18': 'fs-lg, 17',
      '21': 'fs-h3, 20'}
SP = {'4': 'sp-1, 4', '5': 'sp-1, 4',
      '6': 'sp-2, 8', '7': 'sp-2, 8', '8': 'sp-2, 8', '9': 'sp-2, 8',
      '10': 'sp-3, 12', '11': 'sp-3, 12', '12': 'sp-3, 12', '13': 'sp-3, 12',
      '14': 'sp-4, 16', '15': 'sp-4, 16', '16': 'sp-4, 16', '17': 'sp-4, 16',
      '18': 'sp-5, 20', '20': 'sp-5, 20',
      '22': 'sp-6, 24', '24': 'sp-6, 24', '26': 'sp-6, 24', '28': 'sp-6, 24',
      '30': 'sp-8, 32', '32': 'sp-8, 32', '34': 'sp-8, 32', '36': 'sp-8, 32',
      '38': 'sp-10, 40', '40': 'sp-10, 40',
      '44': 'sp-12, 48'}
RADIUS = {'4': 'r-sm, 6', '12': 'r-lg, 16', '16': 'r-lg, 16',
          '18': 'r-xl, 24',
          '99': 'r-full, 999', '999': 'r-full, 999'}
FW = {'900': '800'}


def tok(spec):
    name, val = spec.split(', ')
    return f'var(--lds-{name}, {val}px)'


def decl_sub(s, props, mapping, label):
    def repl(m):
        if 'clamp(' in m.group(2) or 'var(' in m.group(2) or 'calc(' in m.group(2):
            return m.group(0)

        def one(mm):
            v = mm.group(1)
            if v in mapping:
                counts[f'{label} {v}'] += 1
                return tok(mapping[v])
            return mm.group(0)
        return m.group(1) + re.sub(r'(?<![0-9.\-])([0-9]+(?:\.[0-9]+)?)px\b', one, m.group(2))
    return re.sub(r'((?:' + props + r')\s*:\s*)([^;}]+)', repl, s)


def literal_rules(s):
    s = decl_sub(s, r'font-size', FS, 'globals font-size')
    s = decl_sub(s, r'(?:margin|padding)(?:-[a-z]+)?|gap|row-gap|column-gap',
                 SP, 'globals spacing')
    s = decl_sub(s, r'border-radius', RADIUS, 'globals radius')

    def fw(m):
        if m.group(2) in FW:
            counts[f'globals font-weight {m.group(2)}'] += 1
            return m.group(1) + FW[m.group(2)]
        return m.group(0)
    s = re.sub(r'(font-weight\s*:\s*)([0-9]+)\b', fw, s)
    s, n = re.subn(r'(min-height\s*:\s*)44px\b', r'\g<1>var(--lds-hit, 44px)', s)
    counts['globals min-height 44'] += n
    return s


p = E / 'src/app/globals.css'
exact(p, [
    ('  --accent: #7c3aed;\n  --accent-foreground: #ffffff;',
     '  --accent: #7c3aed;\n  --accent-foreground: #ffffff;\n'
     '  /* 디자인시스템 이행: 액센트 배리에이션만 토큰으로 덮어쓴다. */\n'
     '  --lds-accent: var(--accent); --lds-accent-deep: #6d28d9;\n'
     '  --lds-accent-soft: #ede9fe; --lds-focus: var(--accent);', 1),
    ('  --font-sans: var(--font-noto-sans-kr), var(--font-geist-sans), Arial, Helvetica, sans-serif;',
     '  --font-sans: var(--font-noto-sans-kr), var(--font-geist-sans), Arial, Helvetica, sans-serif;\n'
     '  /* 디자인시스템 이행: Tailwind 스케일을 토큰 단계로 수렴.\n'
     '     폴백값은 토큰 값과 동일하다. */\n'
     '  --text-xs: var(--lds-fs-caption, 12px);\n'
     '  --text-sm: var(--lds-fs-sm, 13px);\n'
     '  --text-base: var(--lds-fs-body, 15px);\n'
     '  --text-lg: var(--lds-fs-lg, 17px);\n'
     '  --text-xl: var(--lds-fs-h3, 20px);\n'
     '  --text-2xl: var(--lds-fs-h2, 24px);\n'
     '  --text-3xl: var(--lds-fs-h1, 32px);\n'
     '  --text-4xl: var(--lds-fs-h1, 32px);\n'
     '  --text-5xl: 48px;\n'
     '  --text-6xl: 48px;\n'
     '  --radius-sm: var(--lds-r-sm, 6px);\n'
     '  --radius-md: var(--lds-r-sm, 6px);\n'
     '  --radius-lg: var(--lds-r-md, 10px);\n'
     '  --radius-xl: var(--lds-r-lg, 16px);\n'
     '  --radius-2xl: var(--lds-r-xl, 24px);\n'
     '  --radius-3xl: var(--lds-r-xl, 24px);\n'
     '  --container-7xl: var(--lds-page-max, 1320px);', 1),
    ('font-size: clamp(22px, 3.2vw, 30px)', 'font-size: clamp(20px, 3.2vw, 32px)', 1),
    ('font-size: clamp(21px, 3vw, 27px)', 'font-size: clamp(20px, 3vw, 24px)', 1),
    ('font-size: clamp(30px, 5vw, 46px)',
     'font-size: var(--lds-fs-display, clamp(32px, 5vw, 48px))', 1),
    ('font-size: clamp(21px,3vw,27px)', 'font-size: clamp(20px,3vw,24px)', 1),
    ('font-size: clamp(22px,3.4vw,32px)', 'font-size: clamp(20px,3.4vw,32px)', 1),
    ('font-size: clamp(19px,2.4vw,24px)', 'font-size: clamp(20px,2.4vw,24px)', 1),
    ('.myp { max-width: 1040px;', '.myp { max-width: var(--lds-page-max, 1320px);', 1),
    ('.ctv-in { max-width: 1000px;', '.ctv-in { max-width: var(--lds-page-max, 1320px);', 1),
    ('.alarm-keyword-input {\n  font-size: 16px;\n}',
     '.alarm-keyword-input {\n  font-size: var(--lds-input-fs, 16px);\n}', 1),
], 'globals mapping/special')
p.write_text(literal_rules(p.read_text()))

CLASS_SUBS = [
    (r'\bfont-black\b', 'font-extrabold', 'tsx font-black'),
    (r'\btext-\[10\.5px\]', 'text-xs', 'tsx text-[10.5px]'),
    (r'\btext-\[12px\]', 'text-xs', 'tsx text-[12px]'),
    (r'\btext-\[12\.5px\]', 'text-xs', 'tsx text-[12.5px]'),
    (r'\btext-\[13px\]', 'text-sm', 'tsx text-[13px]'),
    (r'\btext-\[13\.5px\]', 'text-sm', 'tsx text-[13.5px]'),
    (r'\btext-\[14\.5px\]', 'text-base', 'tsx text-[14.5px]'),
    (r'\btext-\[15px\]', 'text-base', 'tsx text-[15px]'),
    (r'\btext-\[22px\]', 'text-2xl', 'tsx text-[22px]'),
    (r'\btext-\[1\.25rem\]', 'text-xl', 'tsx text-[1.25rem]'),
    (r'\btext-\[1\.5rem\]', 'text-2xl', 'tsx text-[1.5rem]'),
    (r' 2xl:max-w-\[1800px\]', '', 'tsx 2xl container 1800'),
]
SPACING_SUBS = [
    (r'\b((?:[mp][xytrblse]?|gap|space-[xy])-)(1\.5)(?![0-9.])', '2', 'tsx spacing 1.5'),
    (r'\b((?:[mp][xytrblse]?|gap|space-[xy])-)(2\.5)(?![0-9.])', '3', 'tsx spacing 2.5'),
    (r'\b((?:[mp][xytrblse]?|gap|space-[xy])-)(3\.5)(?![0-9.])', '4', 'tsx spacing 3.5'),
]
EXPECTED = {
    'tsx font-black': 94,
    'tsx text-[10.5px]': 2,
    'tsx text-[12px]': 124,
    'tsx text-[12.5px]': 1,
    'tsx text-[13px]': 13,
    'tsx text-[13.5px]': 5,
    'tsx text-[14.5px]': 5,
    'tsx text-[15px]': 2,
    'tsx text-[22px]': 1,
    'tsx text-[1.25rem]': 1,
    'tsx text-[1.5rem]': 1,
    'tsx 2xl container 1800': 5,
    'tsx spacing 1.5': 95,
    'tsx spacing 2.5': 30,
    'tsx spacing 3.5': 6,
}

tsx_files = sorted(
    f for f in (E / 'src').rglob('*.tsx')
    if 'admin' not in f.parts
)
for f in tsx_files:
    s = f.read_text()
    orig = s
    for pat, new, label in CLASS_SUBS:
        s, n = re.subn(pat, new, s)
        counts[label] += n
    for pat, new, label in SPACING_SUBS:
        s, n = re.subn(pat, r'\g<1>' + new, s)
        counts[label] += n
    if s != orig:
        f.write_text(s)
        counts['tsx files changed'] += 1

for label, want in EXPECTED.items():
    assert abs(counts[label] - want) <= 5, f'{label}: {counts[label]} != {want}'

for k in sorted(counts):
    print(k, counts[k])
print('total', sum(counts.values()))
