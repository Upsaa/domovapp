#!/usr/bin/env python3
"""Проверка на приложението в истински браузър (Playwright + Chrome).

    npm run build
    node node_modules/vite/bin/vite.js preview --port 4173 --strictPort   # в друг терминал
    python3 scripts/e2e.py [папка за снимки]

Всяка стъпка е случай, който веднъж е бил грешка. Данните са измислени.
"""
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

URL = 'http://localhost:4173'
ROOT = Path(__file__).resolve().parent.parent
SHOTS = Path(sys.argv[1]) if len(sys.argv) > 1 else None
EXAMPLE = next((ROOT / 'static/shablon').glob('domovapp-primer-*.xlsx'))
DB = """async () => {
  const d = await new Promise(r => { const q = indexedDB.open('domovapp'); q.onsuccess = () => r(q.result); });
  const all = await new Promise(r => { const q = d.transaction('books').objectStore('books').getAll(); q.onsuccess = () => r(q.result); });
  d.close();
  const b = all.find(x => x.id === localStorage.getItem('domovapp.current'));
  const pays = b.entries.filter(e => e.op.c === 'payments').map(e => e.op.r);
  return { entries: b.entries.length, pays: pays.length, receipts: pays.map(p => p.receipt), last: b.entries.at(-1).text, settings: b.entries[0].op.settings, books: all.length };
}"""
failed = []


def ok(name, cond, info=''):
    print(('✓ ' if cond else '✗ ') + name, '' if cond else info)
    if not cond:
        failed.append(name)


def shot(page, name):
    if SHOTS:
        SHOTS.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=SHOTS / f'{name}.png', full_page=True)


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    # Датата е замразена, за да не зависи проверката от деня: 5 януари 2027.
    ctx = browser.new_context(viewport={'width': 1200, 'height': 900}, locale='bg-BG', timezone_id='Europe/Sofia')
    ctx.clock.set_fixed_time('2027-01-05T12:00:00+02:00')
    a = ctx.new_page()
    outside, errors = set(), []
    ctx.on('request', lambda r: outside.add(r.url) if not r.url.startswith((URL, 'data:', 'blob:')) else None)
    a.on('pageerror', lambda e: errors.append(str(e)))

    # Импорт на примера
    a.goto(URL + '/import')
    a.locator('input[type=file]').set_input_files(EXAMPLE)
    a.get_by_role('button', name='Внеси 14 имота').click()
    a.wait_for_url('**/app')
    a.wait_for_timeout(400)
    shot(a, '1-tablo')
    ok('импортът отваря таблото', a.get_by_text('Във фонд „Ремонт“').count() == 1)

    def pay(page, unit, amount, double=False):
        page.locator('form select').first.select_option(index=unit)
        page.locator('input[placeholder="35,00"]').first.fill(amount)
        b = page.get_by_role('button', name='Запиши плащането')
        b.dblclick() if double else b.click()
        page.wait_for_timeout(350)

    # А1: два раздела
    b = ctx.new_page()
    for t in (a, b):
        t.goto(URL + '/app/payments')
        t.wait_for_timeout(500)
    ok('полето „Прибрал парите“ показва избрания човек', a.get_by_label('Прибрал парите').input_value() == 'main')
    pay(a, 1, '11')
    pay(b, 2, '22')
    s = a.evaluate(DB)
    ok('А1: два раздела — двете плащания са записани с различни номера', s['pays'] == 12 and len(set(s['receipts'][-2:])) == 2, s)
    ok('А1: първият раздел вижда плащането от втория', a.get_by_text('22,00').count() > 0)

    # А1: сблъсък без известие между разделите
    a.evaluate("() => { BroadcastChannel.prototype.postMessage = () => {}; }")
    b.evaluate("() => { BroadcastChannel.prototype.postMessage = () => {}; }")
    pay(a, 1, '12')
    pay(b, 2, '23')
    ok('А1: при сблъсък нищо не се губи и се казва', a.evaluate(DB)['pays'] == 13 and b.get_by_text('променена в друг раздел').count() == 1, a.evaluate(DB))

    # А2: двоен клик
    n = b.evaluate(DB)['pays']
    pay(b, 3, '33', double=True)
    ok('А2: двоен клик е едно плащане', b.evaluate(DB)['pays'] == n + 1, b.evaluate(DB))
    shot(b, '2-razpiska')
    ok('А12: разписката има име, адрес и сума', all(b.locator('.receipt').get_by_text(t).count() for t in ('бл. 7 (пример)', 'ул. Примерна 7', '33,00')))

    # А3: неуспешен запис
    b.evaluate("() => { IDBObjectStore.prototype.put = () => { throw new DOMException('full', 'QuotaExceededError'); }; }")
    n = b.evaluate(DB)['pays']
    pay(b, 4, '44')
    ok('А3: неуспешен запис се казва и не се показва като записан', b.get_by_text('Не е записано').count() == 1 and b.evaluate(DB)['pays'] == n and '44,00' not in b.locator('table').first.inner_text())
    b.close()

    # Общ собственик
    a.goto(URL + '/app/units')
    a.wait_for_timeout(400)
    a.goto(URL + '/app')
    a.wait_for_timeout(400)
    a.get_by_role('button', name='Имот Г1').click()
    a.wait_for_timeout(200)
    ok('RG-33: гаражът показва общия собственик', a.get_by_text('Общ собственик с 5').count() == 1)
    a.locator('a[href*="unit?id="]').first.click()
    a.wait_for_timeout(500)
    shot(a, '3-obsht-sobstvenik')
    ok('RG-33: таблица по имоти и за какво', a.get_by_role('cell', name='Ток гаражи').count() == 1)

    # Разделяне на сума между имотите
    a.goto(URL + '/app/payments')
    a.wait_for_timeout(400)
    v = a.locator('form select').first.locator('option', has_text='Г1').get_attribute('value')
    a.locator('form select').first.select_option(v)
    a.locator('input[placeholder="35,00"]').first.fill('100')
    a.get_by_role('button', name='Раздели сумата между имотите').click()
    got = [x.input_value() for x in a.locator('input[placeholder="35,00"]').all()]
    ok('RG-33: сумата се разделя без остатък', abs(sum(float(x.replace(',', '.')) for x in got) - 100) < 1e-9, got)

    # Приключване и отваряне
    a.goto(URL + '/app/expenses')
    a.wait_for_timeout(400)
    ok('А4: текущият месец не може да се приключи преди края си', a.get_by_role('button', name='Приключи януари 2027').is_disabled())
    a.on('dialog', lambda d: d.accept('грешен имот') if d.type == 'prompt' else d.accept())
    for m in ('октомври', 'ноември', 'декември'):
        a.locator('input[type=month]').fill({'октомври': '2026-10', 'ноември': '2026-11', 'декември': '2026-12'}[m])
        a.get_by_role('button', name=f'Приключи {m}').click()
        a.wait_for_timeout(250)
    shot(a, '4-priklyuchen')
    a.get_by_role('button', name='Отвори пак декември').click()
    a.wait_for_timeout(300)
    ok('RG-37: последният месец се отваря с причина', 'Отворен пак' in a.evaluate(DB)['last'], a.evaluate(DB)['last'])
    a.get_by_role('button', name='Покажи категориите').click()
    ok('А9: етажите без категория се виждат', a.get_by_text('без етаж 1').count() == 1)
    a.get_by_role('button', name='Промени').nth(1).click()
    shot(a, '5-kategorii')

    # Настройки: нов вход
    a.goto(URL + '/app/settings')
    a.wait_for_timeout(400)
    a.get_by_role('button', name='+ Вход').click()
    a.get_by_label('Нов вход').fill('В')
    a.get_by_label('до №', exact=True).fill('6')
    a.get_by_role('button', name='Добави входа').click()
    a.wait_for_timeout(300)
    ok('А10: вход се добавя от настройките', a.evaluate(DB)['last'] == 'Имот 6', a.evaluate(DB)['last'])
    ok('А5: началните суми са заключени', a.get_by_label('Пари в касата при старта').is_disabled())
    shot(a, '6-nastroyki')

    # Съветник
    a.goto(URL + '/new')
    a.wait_for_timeout(300)
    a.get_by_label('Име (как я наричате)').fill('Тестов вход')
    a.get_by_label('До номер').fill('8')
    a.get_by_label('Етажи', exact=True).fill('4')
    a.get_by_label('Гаражи').fill('2')
    a.get_by_label('Както са решили собствениците').check()
    a.get_by_label('Етажи, които не плащат Ток асансьор').fill('1')
    a.get_by_label('Законовият минимум').check()
    a.get_by_label('Събира се отделно').check()
    shot(a, '7-savetnik')
    a.get_by_role('button', name='Създай (10 имота)').click()
    a.wait_for_url('**/app/units')
    st = a.evaluate(DB)['settings']
    ok('съветник: фондът е отделен и гаражите не го плащат', st['fund']['collect'] == 'separate' and 'garage' not in st['fund']['onlyKinds'], st)
    a.goto(URL + '/app/payments')
    a.wait_for_timeout(400)
    ok('RG-35: при отделен фонд се пита за какво е плащането', a.get_by_label('За какво').count() == 1)
    a.goto(URL + '/app')
    a.wait_for_timeout(300)
    ok('А7: фондът за 2027 е 6,60 €', '52,80' in a.inner_text('body'), a.inner_text('body')[:400])

    # А11: без интернет
    a.goto(URL + '/')
    a.evaluate("Promise.race([navigator.serviceWorker.ready.then(() => 1), new Promise((_, no) => setTimeout(() => no('service worker не се инсталира'), 15000))])")
    a.reload()
    a.wait_for_timeout(500)
    ctx.set_offline(True)
    a.goto(URL + '/app/history')
    a.wait_for_timeout(700)
    ok('А11: работи без интернет', a.get_by_role('heading', name='История').count() == 1)
    ctx.set_offline(False)
    ok('А11: няма заявки навън', not outside, outside)

    a.set_viewport_size({'width': 380, 'height': 800})
    for r in ('/new', '/app', '/app/payments', '/app/settings', '/app/expenses'):
        a.goto(URL + r)
        a.wait_for_timeout(300)
        w = a.evaluate('document.documentElement.scrollWidth')
        ok(f'телефон: {r} се събира в екрана', w <= 380, w)
    shot(a, '8-telefon')
    ok('няма грешки в страницата', not errors, errors)
    browser.close()

sys.exit(1 if failed else 0)
