"""HC-AUTOMATION-03 · Recuperación de fichas: todas las de igualás y ensayos del
sitemap y una muestra de otras familias. Solo GET, 2 a la vez."""
import json, re, sys, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

BASE = 'https://hilocofrade.es'
out = Path(sys.argv[1] if len(sys.argv) > 1 else 'qa-fichas'); out.mkdir(parents=True, exist_ok=True)
UA = {'User-Agent': 'HiloCofradeQA/1.0 (+https://hilocofrade.es; certificacion de solo lectura)'}

def get(url, timeout=40):
    started = time.time()
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout) as r:
            body = r.read()
            return r.status, body.decode('utf-8', 'replace'), round(time.time() - started, 2)
    except urllib.error.HTTPError as e:
        return e.code, '', round(time.time() - started, 2)
    except Exception as e:
        return str(type(e).__name__), '', round(time.time() - started, 2)

status, index, _ = get(f'{BASE}/sitemap.xml')
locs = re.findall(r'<loc>([^<]+)</loc>', index)
maps = [u for u in locs if u.endswith('.xml')]
urls = [u for u in locs if not u.endswith('.xml')]
for m in maps:
    s, body, _ = get(m)
    urls += [u for u in re.findall(r'<loc>([^<]+)</loc>', body) if not u.endswith('.xml')]
urls = sorted(set(urls))
igualas = sorted({u for u in urls if '/igualas-y-ensayos/' in u})
families = {}
for u in urls:
    path = u.replace(BASE, '')
    fam = path.split('/')[1] if path.count('/') >= 2 else 'raiz'
    families.setdefault(fam, []).append(u)
sample = []
for fam, items in sorted(families.items()):
    if fam == 'igualas-y-ensayos': continue
    sample += items[:2] + items[-1:]
targets = igualas + sorted(set(sample))
with ThreadPoolExecutor(max_workers=2) as pool:
    results = list(pool.map(lambda u: (u, *get(u)[::2]), targets))
by = {}
for u, s, t in results: by.setdefault(str(s), []).append(u)
report = {
  'sitemapIndex': status, 'sitemaps': len(maps), 'urls': len(urls),
  'igualas': {'total': len(igualas), 'status': {k: len([u for u in v if u in igualas]) for k, v in by.items()}},
  'sample': {'total': len(set(sample)), 'status': {k: len([u for u in v if u not in igualas]) for k, v in by.items()}},
  'notOk': [(u, s) for u, s, t in results if s != 200][:60],
  'slowest': sorted([(t, u) for u, s, t in results], reverse=True)[:5],
  'cuatrovitas': [(u, s) for u, s, t in results if 'cuatrovitas-2026' in u],
}
(out / 'results.json').write_text(json.dumps(report, ensure_ascii=False, indent=1))
print(json.dumps(report, ensure_ascii=False)[:3000])
