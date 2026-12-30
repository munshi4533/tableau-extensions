#!/usr/bin/env python3
"""Builds everything that is generated from extensions/*/extension.json:

  manifests/<Name>.trex             -> points to GitHub Pages (share these with users / Tableau Server)
  manifests/localhost/<Name>.trex   -> points to http://localhost:<port> (testing on Tableau Desktop)
  extensions/<id>/dev/*-preview.html -> browser previews with sample data (no Tableau needed)
  extensions.json                   -> list of all extensions (used by the landing page)
  index.html                        -> landing page of the GitHub Pages site

Usage:
  python3 tools/build.py                 # uses githubUser from repo.json
  python3 tools/build.py <github-user>   # also saves it into repo.json
"""
import base64
import hashlib
import html
import json
import pathlib
import re
import sys
import urllib.parse

ROOT = pathlib.Path(__file__).resolve().parent.parent
EXT_DIR = ROOT / 'extensions'
OUT = ROOT / 'manifests'
RESERVED_IDS = {'tooltip', 'detail'}      # Tableau adds these tiles itself
MAX_ENCODINGS = 4                          # Tableau limit for custom encodings
ROLES = {'continuous-measure', 'discrete-dimension', 'continuous-dimension', 'discrete-measure'}
DATA_TYPES = {'numeric', 'temporal', 'string', 'boolean'}


def esc(s):
    return html.escape(str(s), quote=True)


def load_repo():
    cfg = json.loads((ROOT / 'repo.json').read_text())
    if len(sys.argv) > 1:
        cfg['githubUser'] = sys.argv[1]
        (ROOT / 'repo.json').write_text(json.dumps(cfg, indent=2) + '\n')
    return cfg


def load_extensions():
    exts = []
    for f in sorted(EXT_DIR.glob('*/extension.json')):
        meta = json.loads(f.read_text())
        meta['id'] = f.parent.name
        validate(meta)
        exts.append(meta)
    return exts


def validate(m):
    where = f"extensions/{m['id']}/extension.json"
    for key in ('name', 'manifestName', 'version', 'entry', 'icon'):
        if not m.get(key):
            sys.exit(f'{where}: "{key}" is required')
    encs = m.get('encodings', [])
    if len(encs) > MAX_ENCODINGS:
        sys.exit(f'{where}: {len(encs)} encodings, Tableau allows at most {MAX_ENCODINGS} (Tooltip and Detail are built in)')
    ids = [e['id'] for e in encs]
    if len(ids) != len(set(ids)):
        sys.exit(f'{where}: encoding ids must be unique')
    # Tableau refuses a manifest where two encodings share an icon ("Cannot use the same icon for more than one encoding")
    icons = [e['icon'] for e in encs if e.get('icon')]
    dup = sorted({i for i in icons if icons.count(i) > 1})
    if dup:
        sys.exit(f'{where}: icon {", ".join(dup)} is used by more than one encoding; Tableau allows each icon once (or leave "icon" out)')
    for e in encs:
        if e['id'].lower() in RESERVED_IDS:
            sys.exit(f'{where}: encoding id "{e["id"]}" is reserved by Tableau')
        bad = set(e.get('roles', [])) - ROLES
        if bad:
            sys.exit(f'{where}: unknown role(s) {bad}')
        if e.get('dataType') and e['dataType'] not in DATA_TYPES:
            sys.exit(f'{where}: unknown dataType "{e["dataType"]}"')
    if not (EXT_DIR / m['id'] / m['icon']).exists():
        sys.exit(f'{where}: icon file "{m["icon"]}" not found')


def encoding_xml(e):
    x = [f'    <encoding id="{esc(e["id"])}">',
         f'      <display-name resource-id="{esc(e["id"])}-name">{esc(e["name"])}</display-name>']
    if e.get('dataType'):
        x += ['      <data-spec>', f'        <data-type>{e["dataType"]}</data-type>', '      </data-spec>']
    if e.get('roles'):
        x += ['      <role-spec>'] + [f'        <role-type>{r}</role-type>' for r in e['roles']] + ['      </role-spec>']
    if e.get('maxCount'):
        x.append(f'      <fields max-count="{int(e["maxCount"])}"/>')
    if e.get('icon'):
        x.append(f'      <encoding-icon token="{esc(e["icon"])}"/>')
    if e.get('tooltip'):
        x.append(f'      <tooltip resource-id="{esc(e["id"])}-tooltip">{esc(e["tooltip"])}</tooltip>')
    x.append('    </encoding>')
    return '\n'.join(x)


def manifest(m, repo, url, local):
    a = repo['author']
    icon = base64.b64encode((EXT_DIR / m['id'] / m['icon']).read_bytes()).decode()
    ext_id = f"{repo['idPrefix']}.{re.sub(r'[^a-z0-9]', '', m['id'].lower())}" + ('.dev' if local else '')
    name = m['name'] + (' (dev)' if local else '')
    encs = '\n'.join(encoding_xml(e) for e in m.get('encodings', []))
    res = [f'    <resource id="name"><text locale="en_US">{esc(name)}</text></resource>']
    for e in m.get('encodings', []):
        res.append(f'    <resource id="{esc(e["id"])}-name"><text locale="en_US">{esc(e["name"])}</text></resource>')
        if e.get('tooltip'):
            res.append(f'    <resource id="{esc(e["id"])}-tooltip"><text locale="en_US">{esc(e["tooltip"])}</text></resource>')
    menu = ('    <!-- Adds the "Format Extension" button (calls the configure callback) -->\n'
            '    <context-menu>\n      <configure-context-menu-item />\n    </context-menu>\n') if m.get('formatDialog') else ''
    # "kind": "dashboard" = a dashboard extension (an object on the dashboard, no worksheet / data needed)
    tag = 'dashboard-extension' if m.get('kind') == 'dashboard' else 'worksheet-extension'
    perms = '' if m.get('kind') == 'dashboard' else '    <permissions>\n      <permission>full data</permission>\n    </permissions>\n'
    return f'''<?xml version="1.0" encoding="utf-8"?>
<!-- GENERATED by tools/build.py from extensions/{m['id']}/extension.json. Do not edit by hand. -->
<manifest manifest-version="0.1" xmlns="http://www.tableau.com/xml/extension_manifest">
  <{tag} id="{ext_id}" extension-version="{esc(m['version'])}">
    <default-locale>en_US</default-locale>
    <name resource-id="name"/>
    <description>{esc(m.get('description', ''))}</description>
    <author name="{esc(a['name'])}" email="{esc(a['email'])}" organization="{esc(a['organization'])}" website="{esc(a['website'])}"/>
    <min-api-version>{m.get('minApiVersion', '1.11')}</min-api-version>
    <source-location>
      <url>{esc(url)}</url>
    </source-location>
    <icon>{icon}</icon>
{perms}{menu}{encs}
  </{tag}>
  <resources>
{chr(10).join(res)}
  </resources>
</manifest>
'''


def stamp_versions(m):
    """Cache-busting: every local .js/.css reference in the extension's pages gets ?v=<version>,
    and the page gets <meta name="ext-version">. Tableau (and GitHub Pages) cache files hard;
    a new version number makes them fetch the new code."""
    ext = EXT_DIR / m['id']
    ver = m['version']
    ref = re.compile(r'((?:src|href)="(?:\./|\.\./)[^"?]+\.(?:js|css))(?:\?v=[^"]*)?"')
    for page in ext.glob('*.html'):
        html = page.read_text()
        out = ref.sub(lambda mm: f'{mm.group(1)}?v={ver}"', html)
        meta = f'<meta name="ext-version" content="{ver}" />'
        if 'name="ext-version"' in out:
            out = re.sub(r'<meta name="ext-version" content="[^"]*" />', meta, out)
        else:
            out = out.replace('<meta charset="utf-8" />', '<meta charset="utf-8" />\n  ' + meta, 1)
        if out != html:
            page.write_text(out)


def build_previews(m):
    """dev/<page>-preview.html = the real page with the Tableau library swapped for the mock.
    A <base href="../"> keeps every relative path of the real page working unchanged."""
    ext = EXT_DIR / m['id']
    dev = ext / 'dev'
    dev.mkdir(exist_ok=True)
    lib_tag = re.compile(r'<script[^>]*tableau\.extensions[^>]*></script>')
    for i, page in enumerate(m.get('previewPages', [m['entry']])):
        src = (ext / page).read_text()
        if i == 0:   # main viz page: mock API + this extension's sample data
            mock = ('<script src="../../shared/dev/mock-tableau.js"></script>\n'
                    '  <script src="dev/scenarios.js"></script>')
        else:        # dialog pages run inside the mock's overlay iframe
            mock = '<script>window.tableau = window.parent.__mockDialogTableau;</script>'
        if not lib_tag.search(src):
            sys.exit(f'extensions/{m["id"]}/{page}: no tableau.extensions script tag found')
        out = lib_tag.sub(mock, src, count=1)
        out = out.replace('<head>', '<head>\n  <base href="../" />\n  <!-- GENERATED preview (tools/build.py): sample data instead of Tableau -->', 1)
        out = re.sub(r'<title>(.*?)</title>', r'<title>\1 (preview)</title>', out, count=1)
        name = 'preview.html' if i == 0 else page.replace('.html', '-preview.html')
        (dev / name).write_text(out)


CATS = ['Trends over time', 'KPIs', 'Tables', 'Rankings & breakdowns', 'Funnels & flows', 'Guides']
PICK = [  # "which one should I use?" → extension ids
    ('A measure over time, split by a dimension (stacked / 100%)', 'time-chart'),
    ('One KPI headline with its trend and growth', 'smooth-trend'),
    ('Explore a trend: switch measures, filter, break down into lines', 'trend-explorer'),
    ('Several different measures on one chart (lines / bars / own axis)', 'multi-trend'),
    ('Balances (end of period, not a sum) by account', 'balance-chart'),
    ('This month so far vs last month and the usual month', 'month-compare'),
    ('Did a campaign work? Before vs after a start date', 'campaign-impact'),
    ('A row of KPI cards (MTD, last month, last day)', 'kpi-card'),
    ('All KPIs in one searchable list with a big chart', 'kpi-explorer'),
    ('Metrics × months table with heat, breakdowns, Top N', 'kpi-table'),
    ('A crosstab: rows by dimensions × days / weeks / months', 'trend-table'),
    ('A big flat list of records (20k+ rows) to sort and filter', 'smart-table'),
    ('Rank categories (top N, % of total, drill-down)', 'bar-list'),
    ('A straight funnel from measures (started → approved → disbursed)', 'funnel'),
    ('Where applications drop out, stage by stage, and why', 'stage-flow'),
    ('A branching funnel by dimensions (who has / funded / bracket)', 'flow-funnel'),
]


def landing(exts, repo):
    """index.html = tools/landing.html filled in: an index on the left, one big sample per extension on the right.
    A click on a picture runs that sample in place (dev/preview.html in a frame, same scenario and settings as the picture)."""
    host = f"https://{repo['githubUser']}.github.io"
    byid = {m['id']: m for m in exts}
    picks = [i for _, i in PICK]
    cat_of = lambda m: m.get('gallery', {}).get('category', 'Other')
    rank = lambda m: (CATS.index(cat_of(m)) if cat_of(m) in CATS else 99, picks.index(m['id']) if m['id'] in picks else 99, m['name'])
    order = sorted(exts, key=rank)
    heights = json.loads((ROOT / 'tools' / 'gallery_heights.json').read_text())   # picture heights (default 560)
    cards, index, last = [], [], None
    for m in order:
        g = m.get('gallery', {}); i = esc(m['id']); name = esc(m['name']); cat = cat_of(m)
        q = {k: v for k, v in (('scenario', g.get('scenario')), ('cfg', json.dumps(g['cfg'], separators=(',', ':')) if g.get('cfg') else None)) if v}
        prev = f"extensions/{i}/dev/preview.html" + (esc('?' + urllib.parse.urlencode(q)) if q else '')
        h = heights.get(m['id'], 560)
        pic = EXT_DIR / m['id'] / 'sample.jpg'
        stamp = hashlib.md5(pic.read_bytes()).hexdigest()[:8] if pic.exists() else ''   # a new picture = a new address, so browsers never show an old one
        text = esc(' '.join([m['name'], cat, g.get('bestFor', ''), m.get('description', '')] + [q for q, x in PICK if x == m['id']]).lower())
        shelves = ''.join(f'<tr><th scope="row">{esc(e.get("name", e["id"]))}</th><td>{esc(e.get("tooltip", ""))}</td></tr>' for e in m.get('encodings', []))
        setup = f'<details class="setup"><summary>What goes on each shelf</summary><table>{shelves}</table></details>' if shelves else ''
        page = next((g for g in (f"guides/{m['id']}.html", f"extensions/{m['id']}/guide.html") if (ROOT / g).exists()), None)   # tools/guides.js writes guides/
        guide = f'<a href="{esc(page)}">How to use, with pictures</a>' if page else ''
        if cat != last:
            index.append(f'<h2 class="cat">{esc(cat)}</h2>'); last = cat
        index.append(f'<a href="#{i}" data-for="{i}">{name}</a>')
        cards.append(f'''      <article class="ext" id="{i}" data-text="{text}">
        <header><h2>{name}</h2><span class="ver">v{esc(m['version'])}</span></header>
        <p class="best">{esc(g.get('bestFor', '') or m.get('description', ''))}</p>
        <div class="stage" style="--h:{h}">
          <a class="shot" href="{prev}" aria-label="Run the {name} sample here"><img src="extensions/{i}/sample.jpg?v={stamp}" width="1000" height="{h}" alt="{name} with sample data"{' loading="lazy"' if cards else ''} /><span class="play">Try it here</span></a>
        </div>
        <div class="actions">
          <a class="btn" href="manifests/{esc(m['manifestName'])}.trex" download>Download .trex</a>
          <button type="button" class="try" data-on="Show the picture" data-off="Try it here">Try it here</button>
          <a href="{prev}" target="_blank" rel="noopener">Open full screen</a>
          {guide}
        </div>
        {setup}
      </article>''')
    chooser = ''.join(f'<li><a href="#{esc(i)}"><span>{esc(q)}</span><b>{esc(byid[i]["name"])}</b></a></li>' for q, i in PICK if i in byid)
    out = (ROOT / 'tools' / 'landing.html').read_text()
    for k, v in {'COUNT': str(len(exts)), 'INDEX': '\n        '.join(index), 'CARDS': '\n'.join(cards), 'CHOOSER': chooser, 'HOST': esc(host), 'REPO': esc(f"https://github.com/{repo['githubUser']}/{repo['repoName']}")}.items():
        out = out.replace('{{' + k + '}}', v)
    return out


def main():
    repo = load_repo()
    exts = load_extensions()
    (OUT / 'localhost').mkdir(parents=True, exist_ok=True)
    base = f"https://{repo['githubUser']}.github.io/{repo['repoName']}"
    local = f"http://localhost:{repo.get('localPort', 8765)}"
    registry = []
    for m in exts:
        stamp_versions(m)
        # One stable, general link per extension (no version in it): .../extensions/<folder>/
        path = f"extensions/{m['id']}/" + ('' if m['entry'] == 'index.html' else m['entry'])
        (OUT / f"{m['manifestName']}.trex").write_text(manifest(m, repo, f'{base}/{path}', False))
        (OUT / 'localhost' / f"{m['manifestName']}.trex").write_text(manifest(m, repo, f'{local}/{path}', True))
        build_previews(m)
        registry.append({k: m.get(k) for k in ('id', 'name', 'version', 'description', 'manifestName')}
                        | {'trex': f"manifests/{m['manifestName']}.trex", 'preview': f"extensions/{m['id']}/dev/preview.html"})
        print(f"  ✓ {m['name']} v{m['version']}")
    (ROOT / 'extensions.json').write_text(json.dumps(registry, indent=2) + '\n')
    (ROOT / 'index.html').write_text(landing(exts, repo))
    if repo['githubUser'] == 'YOUR-GITHUB-USERNAME':
        print('\n  ! repo.json still has YOUR-GITHUB-USERNAME. Run: python3 tools/build.py <your-github-username>')
    print(f'\nBuilt {len(exts)} extension(s). GitHub Pages URL: {base}/')


if __name__ == '__main__':
    main()
