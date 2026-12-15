"""Certificación de solo lectura: bloque «Otros besamanos» de la ruta de la Esperanza en móvil."""
import json
import re
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

URL = 'https://hilocofrade.es/agenda-cofrade/besamanos-esperanza'
out = Path(sys.argv[1] if len(sys.argv) > 1 else 'qa-esperanza')
out.mkdir(parents=True, exist_ok=True)
BLOCK = ('google-analytics', 'googletagmanager', '/_vercel/insights', 'doubleclick')

BLOCK_INFO = """() => {
  const h3 = [...document.querySelectorAll('h3')].find(h => /Otros besamanos/.test(h.textContent));
  const block = h3 ? h3.parentElement : null;
  const btns = block ? [...block.querySelectorAll('button[aria-pressed]')] : [];
  const sizes = btns.map(b => { const r = b.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; });
  const items = block ? [...block.querySelectorAll('li')].map(li => li.innerText.replace(/\\s+/g, ' ').trim().slice(0, 110)) : [];
  return {
    title: h3 ? h3.textContent.replace(/\\s+/g, ' ').trim() : null,
    items,
    buttons: btns.length,
    buttonLabels: btns.slice(0, 12).map(b => (b.getAttribute('aria-label') || b.innerText).trim().slice(0, 70)),
    minButton: sizes.length ? sizes.reduce((m, s) => [Math.min(m[0], s[0]), Math.min(m[1], s[1])], [999, 999]) : null,
    overflow: document.documentElement.scrollWidth - window.innerWidth,
  };
}"""

report = {'url': URL, 'runs': []}
with sync_playwright() as p:
    browser = p.chromium.launch()
    for width in (375, 390):
        ctx = browser.new_context(viewport={'width': width, 'height': 812}, device_scale_factor=2,
                                  is_mobile=True, has_touch=True, locale='es-ES')
        page = ctx.new_page()
        page.route('**/*', lambda r: r.abort() if any(b in r.request.url for b in BLOCK) else r.continue_())
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)[:200]))
        resp = page.goto(URL, wait_until='networkidle', timeout=90000)
        run = {'width': width, 'status': resp.status if resp else None, 'days': []}
        chips = page.locator('nav[aria-label="Días de la ruta"] button')
        run['chips'] = [re.sub(r'\s+', ' ', t).strip() for t in chips.all_inner_texts()]
        for day in ('17', '18', '19', '20'):
            chip = chips.filter(has=page.locator('b', has_text=re.compile(rf'^{day}$')))
            if chip.count() == 0:
                run['days'].append({'day': day, 'chip': False})
                continue
            chip.first.click()
            page.wait_for_timeout(500)
            info = page.evaluate(BLOCK_INFO)
            info['day'] = day
            if day == '19' and info['title']:
                h3 = page.locator('h3', has_text='Otros besamanos').first
                h3.scroll_into_view_if_needed()
                page.wait_for_timeout(300)
                page.screenshot(path=str(out / f'esperanza-19-otros-{width}.jpg'), type='jpeg', quality=70)
                toggle = h3.locator('xpath=..').locator('button[aria-pressed]').first
                if toggle.count():
                    label = (toggle.get_attribute('aria-label') or toggle.inner_text()).strip()
                    toggle.click()
                    page.wait_for_timeout(400)
                    bar = page.locator('[role="region"][aria-label="Mi ruta"]')
                    info['toggle'] = {
                        'label': label[:80],
                        'pressed': toggle.get_attribute('aria-pressed'),
                        'bar': re.sub(r'\s+', ' ', bar.first.inner_text()).strip()[:140] if bar.count() else None,
                    }
                    page.screenshot(path=str(out / f'esperanza-19-mi-ruta-{width}.jpg'), type='jpeg', quality=70)
                    toggle.click()
                    page.wait_for_timeout(300)
                    info['toggle']['afterSecondClick'] = toggle.get_attribute('aria-pressed')
                    info['toggle']['barAfter'] = bar.count()
            run['days'].append(info)
        run['pageErrors'] = errors
        report['runs'].append(run)
        ctx.close()
    browser.close()

(out / 'results.json').write_text(json.dumps(report, ensure_ascii=False, indent=1))
print(json.dumps(report, ensure_ascii=False)[:3000])
