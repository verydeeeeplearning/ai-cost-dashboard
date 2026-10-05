from pathlib import Path
import json
from playwright.sync_api import sync_playwright

out = Path(__file__).parent / 'repair-evidence'
out.mkdir(exist_ok=True)
checks = {}
with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={'width': 390, 'height': 844})
    page.goto('http://127.0.0.1:56120/?data=default#costs')
    page.get_by_test_id('edit-assumptions').click()
    page.locator('#labor-cost').fill('900')
    page.get_by_test_id('apply-assumptions').click()
    checks['partial_amount'] = page.get_by_test_id('total-cost').inner_text()
    checks['partial_unknown'] = '미확인 항목 1개' in page.locator('main').inner_text()
    assert checks['partial_amount'] == '5,400만 원' and checks['partial_unknown']
    page.screenshot(path=str(out / 'partial-result.png'), full_page=True)
    page.get_by_test_id('edit-assumptions').click()
    checks['blank_preserved'] = page.locator('#education-cost').input_value() == ''
    assert checks['blank_preserved']
    page.screenshot(path=str(out / 'partial-dialog.png'))
    page.locator('#dialog-close').click()
    page.locator('#menu-toggle').click()
    page.screenshot(path=str(out / 'menu-open.png'))
    page.locator('#menu-close').click()
    checks['touch_close'] = not page.locator('body').evaluate("el=>el.classList.contains('menu-open')")
    checks['close_focus'] = page.locator('#menu-toggle').evaluate('el=>el===document.activeElement')
    page.locator('#menu-toggle').click()
    page.locator('[data-nav="costs"]').click()
    checks['current_nav_close'] = not page.locator('body').evaluate("el=>el.classList.contains('menu-open')")
    assert checks['touch_close'] and checks['close_focus'] and checks['current_nav_close']
    page.screenshot(path=str(out / 'menu-closed.png'))
    page.set_viewport_size({'width': 320, 'height': 844})
    page.goto('http://127.0.0.1:56120/?data=worst#efficiency')
    page.locator('#outcome-requests').fill('1')
    page.locator('#outcome-pass-rate').fill('0.1')
    checks['fraction_count'] = page.locator('#outcome-count').inner_text()
    assert '0.001건' in checks['fraction_count']
    page.screenshot(path=str(out / 'large-cost-320.png'), full_page=True)
    page.goto('http://127.0.0.1:56120/?fixture=complete#efficiency')
    page.locator('#outcome-requests').fill('1000000000')
    page.locator('#outcome-pass-rate').fill('100')
    checks['sub_won'] = page.locator('#cost-per-outcome').inner_text()
    assert checks['sub_won'] == '1원 미만'
    page.screenshot(path=str(out / 'sub-won.png'), full_page=True)
    browser.close()
(out / 'checks.json').write_text(json.dumps(checks, ensure_ascii=False, indent=2), encoding='utf-8')
print(json.dumps(checks, ensure_ascii=True))
