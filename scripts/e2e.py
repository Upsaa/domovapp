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
EXAMPLE = ROOT / 'static/shablon/domovapp-primer-popalnen.xlsx'
DB = """async () => {
  const d = await new Promise(r => { const q = indexedDB.open('domovapp'); q.onsuccess = () => r(q.result); });
  const all = await new Promise(r => { const q = d.transaction('books').objectStore('books').getAll(); q.onsuccess = () => r(q.result); });
  d.close();
  const b = all.find(x => x.id === localStorage.getItem('domovapp.current'));
  const pays = b.entries.filter(e => e.op.c === 'payments').map(e => e.op.r);
  return { raw: JSON.stringify(b.entries), people: b.people, entries: b.entries.length, pays: pays.length, receipts: pays.map(p => p.receipt), last: b.entries.at(-1).text, settings: b.entries[0].op.settings, books: all.length };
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
    shot(a, '0-vnasyane')
    a.get_by_role('link', name='Excel шаблон на Domovapp').click()
    a.wait_for_url('**/import/excel')
    a.get_by_role('button', name='Отвори примера тук').click()
    a.get_by_text('Данните могат да се внесат').wait_for()
    ok('примерът се отваря направо', a.get_by_text('Това е примерът с измислени данни').count() == 1)
    shot(a, '0-primer')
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
    ok('А1: два раздела — двете плащания са записани с различни номера', s['pays'] == 13 and len(set(s['receipts'][-2:])) == 2, s)
    ok('А1: първият раздел вижда плащането от втория', a.get_by_text('22,00').count() > 0)

    # А1: сблъсък без известие между разделите
    a.evaluate("() => { BroadcastChannel.prototype.postMessage = () => {}; }")
    b.evaluate("() => { BroadcastChannel.prototype.postMessage = () => {}; }")
    pay(a, 1, '12')
    pay(b, 2, '23')
    ok('А1: при сблъсък нищо не се губи и се казва', a.evaluate(DB)['pays'] == 14 and b.get_by_text('променена в друг раздел').count() == 1, a.evaluate(DB))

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

    # RG-41: личните данни са извън историята
    s = a.evaluate(DB)
    ok('RG-41: в историята няма имена и телефони', 'Примеров' not in s['raw'] and '0000 000' not in s['raw'] and len(s['people']) == 14)

    # RG-41: книга отпреди формат 4 и архив без имена
    a.goto(URL + '/')
    a.evaluate("""async () => {
      const d = await new Promise(r => { const q = indexedDB.open('domovapp'); q.onsuccess = () => r(q.result); });
      const s = d.transaction('books', 'readwrite').objectStore('books');
      const b = await new Promise(r => { const q = s.get(localStorage.getItem('domovapp.current')); q.onsuccess = () => r(q.result); });
      const old = structuredClone({ ...b, id: 'stara', name: 'Стара книга' });
      for (const e of old.entries) if (e.op.t === 'put' && e.op.c === 'units') e.op.r.contact = old.people[e.op.r.id];
      delete old.people;
      await new Promise(r => { const q = s.put(old); q.onsuccess = r; });
      d.close();
      sessionStorage.setItem('e2e', localStorage.getItem('domovapp.current'));
      localStorage.setItem('domovapp.current', 'stara');
    }""")
    a.goto(URL + '/app/units')
    a.wait_for_timeout(500)
    s = a.evaluate(DB)
    ok('RG-41: стара книга се почиства сама, а имената остават видими', 'Примеров' not in s['raw'] and len(s['people']) == 14, len(s['people'] or {}))
    a.goto(URL + '/app/settings')
    a.wait_for_timeout(300)
    with a.expect_download() as d:
        a.get_by_role('button', name='Архив без имена и телефони').click()
    text = Path(d.value.path()).read_text(encoding='utf-8')
    ok('RG-41: архивът без имена няма лични данни', 'Примеров' not in text and '0000 000' not in text and d.value.suggested_filename.endswith('-bez-imena.json'), d.value.suggested_filename)
    with a.expect_download() as d:
        a.get_by_role('button', name='Изтегли архив').last.click()
    ok('RG-41: пълният архив ги има', 'Иван Примеров' in Path(d.value.path()).read_text(encoding='utf-8'))
    a.evaluate("() => { localStorage.setItem('domovapp.current', sessionStorage.getItem('e2e')); }")

    # RG-39: промяна от месец
    a.goto(URL + '/app/units')
    a.wait_for_timeout(400)
    a.get_by_label('Промените важат от').fill('2026-12')
    a.get_by_label('Живущи 1', exact=True).first.fill('5')
    a.get_by_label('Живущи 1', exact=True).first.press('Tab')
    a.wait_for_timeout(300)
    ok('RG-39: промяната носи месеца си', a.evaluate(DB)['last'] == 'Имот 1: живущи → 5, от декември 2026 г.', a.evaluate(DB)['last'])
    a.get_by_label('Промените важат от').fill('2026-11')
    a.wait_for_timeout(200)
    ok('RG-39: по-ранният месец остава както е бил', a.get_by_label('Живущи 1', exact=True).first.input_value() == '2')
    a.get_by_role('button', name='Още').nth(1).click()
    a.get_by_label('Освободен от всички вноски').check()
    a.get_by_label('Причина и основание').fill('Ремонт на имота')
    a.get_by_label('До края на (по желание)').fill('2026-12')
    a.get_by_text('Контакт (по желание)').click()
    a.get_by_label('Име', exact=True).fill('')
    a.get_by_label('Телефон', exact=True).fill('')
    a.get_by_label('Имейл', exact=True).fill('')
    shot(a, '3-imot-ot-mesec')
    a.get_by_role('button', name='Запази').click()
    a.wait_for_timeout(300)
    s = a.evaluate(DB)
    ok('RG-39: освобождаване от–до', s['last'] == 'Имот 2: освободен: Ремонт на имота до декември 2026 г., от ноември 2026 г.', s['last'])
    ok('RG-41: изтритият контакт изчезва', len(s['people']) == 13 and 'Образцова' not in str(s))

    # RG-40: неплатена сметка
    a.goto(URL + '/app/expenses')
    a.wait_for_timeout(400)
    ok('RG-40: неплатената сметка чака', a.get_by_role('heading', name='Чака плащане (1)').count() == 1)
    shot(a, '4-chaka-plashtane')
    a.get_by_role('button', name='Платена', exact=True).click()
    a.get_by_role('button', name='Запиши', exact=True).click()
    a.wait_for_timeout(300)
    ok('RG-40: отбелязва се като платена', a.get_by_role('heading', name='Чака плащане').count() == 0 and 'Платена на 5.01.2027' in a.evaluate(DB)['last'], a.evaluate(DB)['last'])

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

    # RG-43: от друго приложение
    a.goto(URL + '/import/other')
    a.locator('input[type=file]').set_input_files([
        {'name': 'imoti.csv', 'mimeType': 'text/csv', 'buffer': 'Обект;Вход;Собственик;Обитатели;Общо дължимо\nАп. 1;А;Иван Примеров;2;12,50\nАп. 2;А;Мария Образцова;1;0\nГараж 1;А;Иван Примеров;0;3,00\nОбщо;;;3;15,50\n'.encode('cp1251')},
        {'name': 'smetki.csv', 'mimeType': 'text/csv', 'buffer': 'Дата;Категория;Сума;Доставчик\n05.12.2026;Почистване;40,00;Примерна фирма\n'.encode()}])
    a.get_by_label('Или поставете копирана таблица').fill('Имот\tНоември\tДекември\nАп. 1\t10\t10\nАп. 2\t\t7,50')
    a.get_by_role('button', name='Добави поставената таблица').click()
    kinds = [x.input_value() for x in a.locator('.t .spread select').all()]
    ok('RG-43: познава таблиците, и Windows-1251', kinds == ['units', 'expenses', 'gridPay'], kinds)
    a.locator('.t .spread select').nth(2).select_option('skip')
    a.get_by_label('Име на етажната собственост').fill('Пренесен вход')
    a.get_by_label('Пари в касата преди него (€)').fill('120')
    a.get_by_role('button', name='Провери данните').click()
    a.wait_for_timeout(200)
    shot(a, '9-drugo-prilozhenie')
    a.get_by_role('button', name='Внеси 3 имота').click()
    a.wait_for_url('**/app')
    a.wait_for_timeout(300)
    s = a.evaluate(DB)
    ok('RG-43: внасянето от чужди таблици създава книга', s['settings']['name'] == 'Пренесен вход' and s['settings']['startMonth'] == '2026-12' and len(s['people']) == 3, s)

    a.set_viewport_size({'width': 380, 'height': 800})
    for r in ('/import', '/import/other', '/import/excel', '/app/units', '/new', '/app', '/app/payments', '/app/settings', '/app/expenses'):
        a.goto(URL + r)
        a.wait_for_timeout(300)
        w = a.evaluate('document.documentElement.scrollWidth')
        ok(f'телефон: {r} се събира в екрана', w <= 380, w)
    shot(a, '8-telefon')
    ok('няма грешки в страницата', not errors, errors)
    browser.close()

sys.exit(1 if failed else 0)
