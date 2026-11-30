#!/usr/bin/env python3
"""Static smoke checks for the NeedsList front-end package. No live Supabase calls."""
from pathlib import Path
from html.parser import HTMLParser
import re, shutil, subprocess, sys

ROOT = Path(__file__).resolve().parents[1]
HTML_FILES = sorted(ROOT.glob('*.html'))
errors, warnings = [], []

class Checker(HTMLParser):
    def __init__(self, file):
        super().__init__(); self.file=file; self.ids=set(); self.duplicates=[]; self.refs=[]
    def handle_starttag(self, tag, attrs):
        a=dict(attrs)
        if 'id' in a:
            if a['id'] in self.ids: self.duplicates.append(a['id'])
            self.ids.add(a['id'])
        attr = 'src' if tag == 'script' else 'href' if tag == 'link' else None
        if attr and a.get(attr): self.refs.append(a[attr])

for file in HTML_FILES:
    source_html=file.read_text(encoding='utf-8')
    parser=Checker(file.name)
    try: parser.feed(source_html)
    except Exception as exc: errors.append(f'{file.name}: HTML parse error: {exc}')
    # A script tag with src must not also contain inline code; browsers ignore that inline body.
    for match in re.finditer(r'<script\b([^>]*)>(.*?)</script>', source_html, re.I|re.S):
        if re.search(r'\bsrc\s*=', match.group(1), re.I) and match.group(2).strip():
            errors.append(f'{file.name}: inline code inside external script tag is ignored; split into separate script tags.')
    for item in parser.duplicates: errors.append(f'{file.name}: duplicate id="{item}"')
    for ref in parser.refs:
        if ref.startswith(('https://','http://','//','#','data:')): continue
        if not (ROOT / ref.split('#')[0]).exists(): errors.append(f'{file.name}: missing local reference {ref}')

node=shutil.which('node')
if node:
    for file in HTML_FILES:
        source=file.read_text(encoding='utf-8')
        scripts=re.findall(r'<script(?![^>]*\bsrc=)[^>]*>(.*?)</script>', source, re.I|re.S)
        for i,script in enumerate(scripts,1):
            p=subprocess.run([node,'--check'],input=script,text=True,capture_output=True)
            if p.returncode: errors.append(f'{file.name}: inline JS block {i}: {p.stderr.strip()}')
    for js in list(ROOT.glob('*.js')) + list((ROOT/'assets'/'js').glob('*.js')):
        p=subprocess.run([node,'--check',str(js)],text=True,capture_output=True)
        if p.returncode: errors.append(f'{js.name}: {p.stderr.strip()}')
else:
    warnings.append('Node.js not found: inline and standalone JavaScript syntax checks skipped.')

config=(ROOT/'assets/js/config.js').read_text(encoding='utf-8') if (ROOT/'assets/js/config.js').exists() else ''
if 'SUPABASE_URL' not in config or 'SUPABASE_ANON_KEY' not in config: errors.append('assets/js/config.js: Supabase public configuration is missing.')
if re.search(r'service_role|sb_secret_', config, re.I): errors.append('assets/js/config.js: possible privileged/secret key found; never publish it to GitHub Pages.')

# Security regression checks for privileged SQL helper functions.
full_sql=(ROOT/'sql/needslist_full.sql').read_text(encoding='utf-8')
low=full_sql.lower()
m=re.search(r'create or replace function public\.nl_need_history.*?\$\$;', full_sql, re.S|re.I)
history_sql=m.group(0) if m else ''
if not history_sql: errors.append('sql/needslist_full.sql: nl_need_history() is missing.')
elif 'security definer' in history_sql.lower() and history_sql.lower().count('public.nl_is_admin() or exists') < 2:
    errors.append('sql/needslist_full.sql: nl_need_history must scope both comment and audit branches to admin/own-enterprise access.')
elif 'public.nl_my_enterprise_id()' not in history_sql:
    errors.append('sql/needslist_full.sql: enterprise ownership guard missing from history function.')
if not re.search(r'author_id\s*=\s*\(select\s+auth\.uid\(\)\)', full_sql, re.I):
    errors.append('sql/needslist_full.sql: comment insert must require author_id = auth.uid() (no spoofing).')
for fn in ('nl_needs_guard','nl_comment_guard'):
    if fn not in low: errors.append(f'sql/needslist_full.sql: {fn} is missing.')

for name in ['manifest.webmanifest','service-worker.js','assets/js/pwa.js','offline.html']:
    if not (ROOT/name).exists(): errors.append(f'Missing PWA file: {name}')

# Every file listed in the service worker shell cache and in the manifest icons must exist (cache.addAll fails on a 404).
import json
sw=(ROOT/'service-worker.js').read_text(encoding='utf-8')
for ref in re.findall(r"'(\./[^']*)'", sw):
    if ref != './' and not (ROOT/ref[2:]).exists(): errors.append(f'service-worker.js: cached file missing: {ref}')
for icon in json.loads((ROOT/'manifest.webmanifest').read_text(encoding='utf-8')).get('icons', []):
    if not (ROOT/icon['src']).exists(): errors.append(f"manifest.webmanifest: icon missing: {icon['src']}")

print(f'HTML pages: {len(HTML_FILES)}')
print(f'Node.js: {node or "not installed"}')
for w in warnings: print('WARNING:',w)
for e in errors: print('ERROR:',e)
if errors: sys.exit(1)
print('PASS: static structure and available syntax checks completed.')
print('NOTE: this does not test Supabase credentials, RLS, RPCs, live CRUD, or mobile browser behavior.')
