"""Certificación de solo lectura de Colabora en producción (HC-AUTOMATION-02).
No envía el formulario (el CAPTCHA es para personas) y corta todo envío a GA4:
solo se leen los eventos de depuración del propio navegador."""
import json, re, sys
from pathlib import Path
from playwright.sync_api import sync_playwright

BASE = 'https://hilocofrade.es'
out = Path(sys.argv[1] if len(sys.argv) > 1 else 'qa-colabora'); out.mkdir(parents=True, exist_ok=True)
BLOCK = ('google-analytics', 'googletagmanager', '/_vercel/insights', 'doubleclick', 'challenges.cloudflare.com')
SECRETS = ['Persona Prueba Inventada', 'prueba.hc@example.org', 'TEXTO-LIBRE-SECRETO-123']
report = {'runs': []}

with sync_playwright() as p:
    browser = p.chromium.launch()
    for start in ('/colabora', '/colabora?ficha=/hermandades/hermandad-de-la-macarena&categoria=igualas'):
        ctx = browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale='es-ES')
        ctx.add_init_script("try{localStorage.setItem('hc_analytics_consent_v1','granted')}catch(e){}")
        page = ctx.new_page()
        captured = []
        page.expose_function('__qaEvent', lambda raw: captured.append(json.loads(raw)))
        page.add_init_script("""setInterval(() => { const d = window.__hiloAnalyticsDebug; if (d && !d.__qa) { const push = d.events.push.bind(d.events); d.events.forEach(e => window.__qaEvent(JSON.stringify(e))); d.events.push = (...a) => { a.forEach(e => window.__qaEvent(JSON.stringify(e))); return push(...a) }; d.__qa = true } }, 15)""")
        posts = []
        page.on('request', lambda req: posts.append(req.url) if req.method == 'POST' else None)
        page.route('**/*', lambda r: r.abort() if any(b in r.request.url for b in BLOCK) else r.continue_())
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)[:200]))
        resp = page.goto(BASE + start, wait_until='networkidle', timeout=90000)
        run = {'start': start, 'status': resp.status if resp else None}
        run['page'] = page.evaluate("""() => {
          const ts = document.querySelector('.cf-turnstile');
          const file = document.querySelector('input[type=file][name=attachments]');
          return {
            open: !/aún no están abiertas/i.test(document.body.innerText),
            turnstile: !!ts, testKey: ts ? /^1x0000|^2x0000|^3x0000/.test(ts.getAttribute('data-sitekey') || '') : null,
            honeypot: !!document.querySelector('input[name=website]'),
            categories: [...document.querySelectorAll('input[name=category]')].map(i => i.value),
            profiles: [...document.querySelectorAll('select[name=contributor_profile] option')].map(o => o.value).filter(Boolean),
            checked: document.querySelector('input[name=category]:checked')?.value || '',
            fileAccept: file ? file.getAttribute('accept') : null,
            overflow: document.documentElement.scrollWidth - window.innerWidth,
          }
        }""")
        if not run['page']['checked'] and run['page']['categories']:
            page.locator('input[name=category]').first.check(force=True)
        page.wait_for_timeout(400)
        run['afterCategory'] = page.evaluate("""() => ({ turnstile: !!document.querySelector('.cf-turnstile'), testKey: /^[123]x0000/.test(document.querySelector('.cf-turnstile')?.getAttribute('data-sitekey') || ''), profiles: [...document.querySelectorAll('select[name=contributor_profile] option')].map(o => o.value).filter(Boolean), fileAccept: document.querySelector('input[type=file][name=attachments]')?.getAttribute('accept') || null })""")
        prof = page.locator('select[name=contributor_profile]')
        if prof.count():
            options = run['page']['profiles']
            options = page.evaluate("() => [...document.querySelectorAll('select[name=contributor_profile] option')].map(o => o.value).filter(Boolean)")
            if options: prof.select_option(options[-1])
        # Datos personales y texto libre inventados: no deben llegar a la analítica.
        for selector, value in (('input[name=contact_name]', SECRETS[0]), ('input[name=contact_email]', SECRETS[1]), ('textarea', SECRETS[2])):
            loc = page.locator(selector)
            if loc.count():
                try: loc.first.fill(value)
                except Exception: pass
        page.wait_for_timeout(300)
        page.screenshot(path=str(out / f"colabora-{'ficha' if 'ficha' in start else 'directo'}.jpg"), type='jpeg', quality=65, full_page=False)
        page.goto(BASE + '/', wait_until='domcontentloaded')  # salir sin enviar → abandono
        page.wait_for_timeout(800)
        events = captured
        run['events'] = [e for e in events if str(e.get('name', '')).startswith('colabora_')] if isinstance(events, list) else events
        blob = json.dumps(events, ensure_ascii=False)
        run['leaks'] = [s for s in SECRETS if s.split('@')[0] in blob or s in blob]
        run['emailPattern'] = bool(re.search(r'[\w.+-]+@[\w-]+\.[\w.]+', blob))
        run['formPosts'] = [u for u in posts if 'hilocofrade.es' in u]
        run['pageErrors'] = errors
        report['runs'].append(run)
        ctx.close()
    browser.close()
(out / 'results.json').write_text(json.dumps(report, ensure_ascii=False, indent=1))
print(json.dumps(report, ensure_ascii=False)[:4000])
