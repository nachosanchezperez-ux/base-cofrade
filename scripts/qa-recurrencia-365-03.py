"""Certificación de solo lectura en producción (HC-RECURRENCIA-365-03).

- Mi Hilo en móvil (375 y 390 px): vacío y con seguimientos de prueba en
  localStorage (solo en este navegador efímero).
- Buscador de capataces en /pregunta y cobertura vía /api/tira-del-hilo
  (una petición cada vez, con pausa).
- Eventos analíticos: consentimiento concedido solo en este navegador y
  peticiones a Google Analytics y Vercel bloqueadas, así que no se envía nada.
  Se leen de window.__hiloAnalyticsDebug.

Uso: python scripts/qa-recurrencia-365-03.py OUT_DIR
"""
import json
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

BASE = 'https://hilocofrade.es'
BLOCK = ('google-analytics.com', 'googletagmanager.com', 'analytics.google.com', '/_vercel/insights', '/_vercel/speed-insights', 'doubleclick.net')
FOLLOWS = {
    'hc:mis-hermandades:v1': [{'slug': 'hermandad-de-la-macarena', 'name': 'La Macarena', 'municipality': 'Sevilla'}],
    'hc:mis-bandas:v1': [{'slug': 'banda-del-sol', 'name': 'Banda del Sol', 'municipality': 'Sevilla'}],
    'hc:mis-localidades:v1': [{'slug': 'lebrija', 'name': 'Lebrija', 'municipality': ''}],
}
DAYS = ['viernes de dolores', 'sabado de pasion', 'domingo de ramos', 'lunes santo', 'martes santo', 'miercoles santo',
        'jueves santo', 'madrugada', 'viernes santo', 'sabado santo', 'domingo de resurreccion']

MEASURE = r"""
() => {
  const vw = window.innerWidth;
  const overflow = Math.max(0, document.documentElement.scrollWidth - vw);
  const small = [];
  for (const el of document.querySelectorAll('a[href], button, input, textarea, select, summary')) {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height || getComputedStyle(el).visibility === 'hidden') continue;
    if (r.width < 24 || r.height < 24) small.push(((el.innerText || el.getAttribute('aria-label') || el.tagName) + '').trim().slice(0, 40) + ` ${Math.round(r.width)}x${Math.round(r.height)}`);
  }
  const broken = [...document.images].filter((i) => i.complete && i.naturalWidth === 0 && i.getAttribute('src')).length;
  const cal = [...document.querySelectorAll('a[href*="/calendario/"], a[href^="webcal:"], a[href*="calendar.google"]')].map((a) => a.getAttribute('href').slice(0, 120));
  const text = (document.querySelector('main') || document.body).innerText;
  return { overflow, smallTargets: small.length, smallSamples: small.slice(0, 8), broken, calendarLinks: cal.slice(0, 6), mainTextStart: text.replace(/\s+/g, ' ').slice(0, 400), docHeight: document.documentElement.scrollHeight };
}
"""


def context(browser, width, follows=False):
    ctx = browser.new_context(viewport={'width': width, 'height': 812}, device_scale_factor=2, is_mobile=True, has_touch=True, locale='es-ES')
    ctx.route('**/*', lambda route: route.abort() if any(b in route.request.url for b in BLOCK) else route.continue_())
    init = "localStorage.setItem('hc_analytics_consent_v1','granted');"
    if follows:
        for key, value in FOLLOWS.items():
            init += f"localStorage.setItem({json.dumps(key)}, {json.dumps(json.dumps(value))});"
    ctx.add_init_script(init)
    return ctx


def events(page):
    return page.evaluate("() => (window.__hiloAnalyticsDebug && window.__hiloAnalyticsDebug.events) || []")


def shot(page, out, name):
    page.screenshot(path=str(out / name), type='jpeg', quality=55)
    return name


def mi_hilo(browser, out):
    results = []
    for width in (375, 390):
        for follows in (False, True):
            ctx = context(browser, width, follows)
            page = ctx.new_page()
            page.goto(BASE + '/mi-hilo', wait_until='load', timeout=60000)
            page.wait_for_timeout(2500)
            m = page.evaluate(MEASURE)
            m.update({'width': width, 'follows': follows, 'screenshot': shot(page, out, f"mi-hilo-{'con' if follows else 'vacio'}-{width}.jpg")})
            if follows and width == 390:
                page.screenshot(path=str(out / 'mi-hilo-con-390-completa.jpg'), type='jpeg', quality=45, full_page=True)
                more = page.locator('button:has-text("Ver las")').first
                if more.count():
                    more.click()
                    page.wait_for_timeout(600)
                    m['afterMore'] = page.evaluate(MEASURE)['docHeight']
                cal = page.locator('a[href^="webcal:"]').first
                if cal.count():
                    page.evaluate("() => document.querySelectorAll('a[href^=\"webcal:\"]').forEach((a) => a.addEventListener('click', (e) => e.preventDefault()))")
                    cal.click()
                    page.wait_for_timeout(300)
            m['events'] = events(page)
            results.append(m)
            print('MIHILO', json.dumps(m, ensure_ascii=False)[:1500], flush=True)
            ctx.close()
            time.sleep(1)
    return results


def follow_from_ficha(browser, out):
    ctx = context(browser, 390)
    page = ctx.new_page()
    page.goto(BASE + '/hermandades/hermandad-de-la-macarena', wait_until='load', timeout=60000)
    page.wait_for_timeout(1500)
    btn = page.locator('button[aria-pressed]').first
    res = {'found': btn.count() > 0}
    if btn.count():
        btn.scroll_into_view_if_needed()
        res['before'] = btn.get_attribute('aria-pressed')
        btn.click()
        page.wait_for_timeout(500)
        res['after'] = btn.get_attribute('aria-pressed')
        res['url'] = page.url
        res['stored'] = page.evaluate("() => localStorage.getItem('hc:mis-hermandades:v1')")
        res['events'] = events(page)
        btn.click()
        page.wait_for_timeout(300)
        res['afterUnfollow'] = page.evaluate("() => localStorage.getItem('hc:mis-hermandades:v1')")
    print('FOLLOW', json.dumps(res, ensure_ascii=False), flush=True)
    ctx.close()
    return res


def foremen_ui(browser, out):
    res = []
    for width in (375, 390):
        ctx = context(browser, width)
        page = ctx.new_page()
        page.goto(BASE + '/pregunta?q=' + 'capataces%20del%20Domingo%20de%20Ramos%202027', wait_until='load', timeout=60000)
        try:
            page.wait_for_selector('form[aria-label="Filtrar el listado de capataces"]', timeout=30000)
        except Exception:  # noqa: BLE001
            pass
        page.wait_for_timeout(1500)
        m = page.evaluate(MEASURE)
        m.update({'width': width, 'filters': page.locator('form[aria-label="Filtrar el listado de capataces"]').count(), 'screenshot': shot(page, out, f'capataces-{width}.jpg')})
        if width == 390:
            page.screenshot(path=str(out / 'capataces-390-completa.jpg'), type='jpeg', quality=45, full_page=True)
        m['events'] = events(page)
        res.append(m)
        print('FOREMEN_UI', json.dumps(m, ensure_ascii=False)[:1500], flush=True)
        ctx.close()
    return res


def foremen_coverage(browser):
    ctx = context(browser, 390)
    page = ctx.new_page()
    page.goto(BASE + '/pregunta', wait_until='load', timeout=60000)
    rows = []
    for scope in ('', ' provincia'):
        for year in (2027, 2026):
            for day in DAYS:
                q = f'capataces del {day} {year}{scope}'
                data = page.evaluate("""async (q) => { const r = await fetch('/api/tira-del-hilo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question: q }) }); return { status: r.status, body: await r.json() } }""", q)
                body = data['body'] or {}
                items = body.get('items') or []
                metas = [i.get('meta', '') for i in items]
                row = {
                    'q': q, 'status': data['status'], 'kind': body.get('kind'), 'roster': bool(body.get('foremenRoster')),
                    'answer': (body.get('answer') or '')[:260], 'items': len(items),
                    'sinConfirmar': sum('Sin confirmar' in m for m in metas), 'sinDato': sum('Sin dato documentado' in m for m in metas),
                    'vigente': sum('Vigente en ficha' in m for m in metas), 'referencia2026': sum('Referencia de 2026' in m for m in metas),
                }
                rows.append(row)
                print('COVER', json.dumps(row, ensure_ascii=False), flush=True)
                time.sleep(4.6)  # límite público: 15 preguntas por minuto
    ctx.close()
    return rows


def main():
    out = Path(sys.argv[1] if len(sys.argv) > 1 else 'qa-365-03')
    out.mkdir(parents=True, exist_ok=True)
    report = {}
    with sync_playwright() as p:
        browser = p.chromium.launch()
        only = sys.argv[2] if len(sys.argv) > 2 else ''
        for name, fn in (('miHilo', lambda: mi_hilo(browser, out)), ('follow', lambda: follow_from_ficha(browser, out)),
                         ('foremenUi', lambda: foremen_ui(browser, out)), ('foremenCoverage', lambda: foremen_coverage(browser))):
            if only and name != only:
                continue
            try:
                report[name] = fn()
            except Exception as error:  # noqa: BLE001
                report[name] = {'error': str(error)[:400]}
                print('ERROR', name, str(error)[:400], flush=True)
        browser.close()
    (out / (f'results-{only}.json' if only else 'results.json')).write_text(json.dumps(report, ensure_ascii=False, indent=1))


if __name__ == '__main__':
    main()
