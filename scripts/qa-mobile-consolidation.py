"""Auditoría móvil de solo lectura sobre producción (HC-TECH-CONSOLIDATION-2027-01).

Recorre una muestra fija de páginas en cuatro anchos y mide, con un navegador
real: desbordamiento horizontal, CLS y LCP de laboratorio, titular visible,
imágenes rotas, objetivos táctiles pequeños y la vuelta atrás desde el
Programa de Mano. Una petición cada vez, sin carga agresiva.

Uso: python scripts/qa-mobile-consolidation.py OUT_DIR
"""
import json
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

BASE = 'https://hilocofrade.es'
WIDTHS = [360, 390, 430, 768]
PAGES = [
    '/',
    '/hermandades',
    '/hermandades/las-aguas-sevilla',
    '/hermandades/prendimiento-dos-hermanas',
    '/hermandades/san-benito',
    '/hermandades/hermandad-de-los-panaderos',
    '/imagenes/sayon-de-la-soga-hermandad-de-los-panaderos',
    '/imagenes/virgen-soledad-marchena',
    '/pasos/paso-palio-regla-coronada-panaderos',
    '/bandas/banda-cornetas-tambores-santisimo-cristo-tres-caidas-sevilla',
    '/marchas/amarguras-manuel-font-de-anta',
    '/autores/antonio-castillo-lastrucci',
    '/semana-santa-sevilla-2027',
    '/semana-santa-sevilla-2027/madrugada',
    '/agenda-cofrade',
    '/igualas-y-ensayos',
    '/hermandades/localidad/marchena',
]
SCREENSHOT_WIDTH = 390

MEASURE = r"""
async () => {
  const vw = window.innerWidth;
  const doc = document.documentElement;
  const overflowPx = Math.max(0, doc.scrollWidth - vw);
  const offenders = [];
  for (const el of document.querySelectorAll('body *')) {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    const style = getComputedStyle(el);
    if (style.position === 'fixed' || style.visibility === 'hidden') continue;
    if (r.right > vw + 1 || r.left < -1) {
      let p = el.parentElement, clipped = false;
      while (p && p !== document.body) {
        const ps = getComputedStyle(p);
        if (/(hidden|auto|scroll|clip)/.test(ps.overflowX)) { clipped = true; break; }
        p = p.parentElement;
      }
      if (!clipped) offenders.push({ tag: el.tagName.toLowerCase(), cls: String(el.className || '').slice(0, 80), right: Math.round(r.right), text: (el.innerText || '').trim().slice(0, 40) });
    }
  }
  const h1 = document.querySelector('h1');
  let h1Info = null;
  if (h1) {
    const r = h1.getBoundingClientRect();
    const lh = parseFloat(getComputedStyle(h1).lineHeight) || 1;
    h1Info = { top: Math.round(r.top + window.scrollY), bottom: Math.round(r.bottom + window.scrollY), lines: Math.round(r.height / lh), clipped: h1.scrollWidth > h1.clientWidth + 1, inFirstViewport: (r.bottom + window.scrollY) <= window.innerHeight };
  }
  const imgs = [...document.images];
  const broken = imgs.filter((i) => i.complete && i.naturalWidth === 0 && i.getAttribute('src')).map((i) => i.currentSrc || i.src).slice(0, 5);
  const small = [];
  for (const el of document.querySelectorAll('a[href], button')) {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    if (getComputedStyle(el).visibility === 'hidden') continue;
    if (r.width < 24 || r.height < 24) small.push((el.innerText || el.getAttribute('aria-label') || '').trim().slice(0, 30));
  }
  return { overflowPx, offenders: offenders.slice(0, 6), offenderCount: offenders.length, h1: h1Info, imgs: imgs.length, broken, smallTargets: small.length, smallTargetSamples: small.slice(0, 5), docHeight: doc.scrollHeight };
}
"""

VITALS_INIT = r"""
window.__cls = 0; window.__lcp = null; window.__lcpEl = '';
new PerformanceObserver((list) => { for (const e of list.getEntries()) { if (!e.hadRecentInput) window.__cls += e.value; } }).observe({ type: 'layout-shift', buffered: true });
new PerformanceObserver((list) => { const e = list.getEntries().at(-1); if (e) { window.__lcp = e.startTime; const el = e.element; window.__lcpEl = el ? (el.tagName.toLowerCase() + '.' + String(el.className || '').slice(0, 60)) : ''; } }).observe({ type: 'largest-contentful-paint', buffered: true });
"""


def scroll_through(page):
    height = page.evaluate('document.documentElement.scrollHeight')
    y = 0
    while y < min(height, 20000):
        y += 600
        page.evaluate(f'window.scrollTo(0, {y})')
        page.wait_for_timeout(120)
    page.evaluate('window.scrollTo(0, 0)')
    page.wait_for_timeout(300)


def audit_page(browser, path, width, shots_dir):
    context = browser.new_context(viewport={'width': width, 'height': 800 if width < 700 else 1024}, device_scale_factor=2, is_mobile=width < 700, has_touch=width < 700, locale='es-ES', user_agent=None)
    context.add_init_script(VITALS_INIT)
    page = context.new_page()
    started = time.time()
    response = page.goto(BASE + path, wait_until='load', timeout=60000)
    page.wait_for_timeout(1500)
    lcp = page.evaluate('window.__lcp')
    lcp_el = page.evaluate('window.__lcpEl')
    measures = page.evaluate(MEASURE)
    shot = None
    if width == SCREENSHOT_WIDTH:
        name = (path.strip('/').replace('/', '__') or 'home') + f'-{width}.jpg'
        page.screenshot(path=str(shots_dir / name), type='jpeg', quality=55, full_page=False)
        shot = name
    scroll_through(page)
    cls = page.evaluate('window.__cls')
    result = {
        'path': path, 'width': width, 'status': response.status if response else None,
        'cache': (response.headers.get('x-vercel-cache') if response else None),
        'loadSeconds': round(time.time() - started, 2),
        'labLcpMs': round(lcp) if lcp else None, 'lcpElement': lcp_el,
        'labCls': round(cls, 4), **measures, 'screenshot': shot,
    }
    context.close()
    return result


def back_navigation(browser):
    """Programa de Mano: abrir una salida, ir a su Hermandad y volver."""
    context = browser.new_context(viewport={'width': 390, 'height': 800}, device_scale_factor=2, is_mobile=True, has_touch=True, locale='es-ES')
    page = context.new_page()
    out = {}
    page.goto(BASE + '/semana-santa-sevilla-2027/madrugada', wait_until='load', timeout=60000)
    page.wait_for_timeout(1000)
    card = page.locator('li#madrugada--hermandad-de-la-macarena')
    out['cardFound'] = card.count() == 1
    if not out['cardFound']:
        context.close()
        return out
    card.scroll_into_view_if_needed()
    page.wait_for_timeout(400)
    # Abre la tarjeta si es plegable.
    summary = card.locator('summary, button[aria-expanded]').first
    if summary.count():
        summary.click()
        page.wait_for_timeout(600)
    out['urlAfterOpen'] = page.url
    out['scrollBefore'] = page.evaluate('window.scrollY')
    links = card.locator('a[href^="/hermandades/"]')
    out['brotherhoodLinks'] = links.count()
    out['continueLinks'] = card.locator('a[href^="/semana-santa-sevilla-2027/"]').count()
    if links.count():
        target = links.first.get_attribute('href')
        out['clicked'] = target
        links.first.click()
        page.wait_for_load_state('load')
        page.wait_for_timeout(1200)
        out['landed'] = page.url
        page.go_back()
        page.wait_for_load_state('load')
        page.wait_for_timeout(1500)
        out['urlAfterBack'] = page.url
        out['scrollAfter'] = page.evaluate('window.scrollY')
        box = page.locator('li#madrugada--hermandad-de-la-macarena').bounding_box()
        out['cardTopAfterBack'] = round(box['y']) if box else None
        out['cardVisibleAfterBack'] = bool(box and -50 <= box['y'] <= 800)
        open_state = page.evaluate("""() => { const li = document.querySelector('li#madrugada--hermandad-de-la-macarena'); const d = li && li.querySelector('details'); const b = li && li.querySelector('[aria-expanded]'); return d ? d.open : (b ? b.getAttribute('aria-expanded') : null); }""")
        out['cardOpenAfterBack'] = open_state
        page.screenshot(path='qa-mobile/shots/programa-back-390.jpg', type='jpeg', quality=55)
    context.close()
    return out


def main():
    out_dir = Path(sys.argv[1] if len(sys.argv) > 1 else 'qa-mobile')
    shots = out_dir / 'shots'
    shots.mkdir(parents=True, exist_ok=True)
    results = []
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for path in PAGES:
            for width in WIDTHS:
                try:
                    r = audit_page(browser, path, width, shots)
                except Exception as error:  # noqa: BLE001
                    r = {'path': path, 'width': width, 'error': str(error)[:300]}
                results.append(r)
                print('QA', json.dumps(r, ensure_ascii=False), flush=True)
                time.sleep(1)
        try:
            nav = back_navigation(browser)
        except Exception as error:  # noqa: BLE001
            nav = {'error': str(error)[:300]}
        print('NAV', json.dumps(nav, ensure_ascii=False), flush=True)
        browser.close()
    (out_dir / 'results.json').write_text(json.dumps({'pages': results, 'backNavigation': nav}, ensure_ascii=False, indent=1))


if __name__ == '__main__':
    main()
