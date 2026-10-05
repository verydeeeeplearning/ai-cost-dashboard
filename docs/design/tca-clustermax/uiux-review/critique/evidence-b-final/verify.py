from pathlib import Path
import json
from playwright.sync_api import sync_playwright

OUT = Path(__file__).parent
BASE = 'http://127.0.0.1:56120/'
results = []

def check(name, ok, evidence):
    results.append({'name': name, 'passed': bool(ok), 'evidence': evidence})

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    context = browser.new_context(viewport={'width': 320, 'height': 900}, device_scale_factor=1)
    page = context.new_page()
    page.goto(BASE + '?data=worst#efficiency')
    page.locator('#outcome-requests').wait_for()
    (OUT / 'initial-snapshot.yml').write_text(page.locator('body').aria_snapshot(), encoding='utf-8')
    page.get_by_role('button', name='화면 테마 전환').click()
    page.locator('#outcome-requests').fill('1')
    page.locator('#outcome-pass-rate').fill('0.1')
    value = page.locator('#cost-per-outcome').inner_text()
    count = page.locator('#outcome-count').inner_text()
    metrics = page.locator('#cost-per-outcome').evaluate('(e)=>({text:e.textContent,whiteSpace:getComputedStyle(e).whiteSpace,fontSize:getComputedStyle(e).fontSize,lineHeight:getComputedStyle(e).lineHeight,height:e.getBoundingClientRect().height,client:e.clientWidth,scroll:e.scrollWidth})')
    check('B1 large amount stays on one line at 320 dark', metrics['whiteSpace']=='nowrap' and metrics['height'] <= float(metrics['lineHeight'].replace('px','')) + 1, metrics)
    check('B2 positive fractional outcomes preserved', count == '예상 통과 결과 0.001건', {'count':count,'cost':value})
    graph = page.locator('.bar-line .num').evaluate_all('(els)=>els.map(e=>({text:e.textContent,client:e.clientWidth,scroll:e.scrollWidth}))')
    check('B3 graph numeric cells contain their values', all(x['scroll'] <= x['client'] + 1 for x in graph), graph)
    width = page.evaluate('({width:innerWidth,client:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,theme:document.documentElement.dataset.theme})')
    check('320 dark document does not overflow', width['width']==320 and width['scroll']<=width['client'] and width['theme']=='dark', width)
    page.locator('.result-line').screenshot(path=str(OUT/'large-result-320-dark.png'))
    page.locator('#sensitivity-chart').screenshot(path=str(OUT/'large-chart-320-dark.png'))
    page.screenshot(path=str(OUT/'efficiency-extreme-320-dark-full.png'), full_page=True)
    page.get_by_role('link', name='비용 명세', exact=True).click()
    page.get_by_role('link', name='Goodput·결과 비용', exact=True).click()
    check('B2 fractional outcome survives render',page.locator('#outcome-count').inner_text()=='예상 통과 결과 0.001건',page.locator('#outcome-count').inner_text())
    for requests,rate,expected in [('1','0','산출 불가'),('1','100',None),('0','80','입력 확인'),('1000000001','80','입력 확인'),('1','101','입력 확인'),('1','0.11','입력 확인'),('1','','입력 확인')]:
        page.locator('#outcome-requests').fill(requests)
        page.locator('#outcome-pass-rate').fill(rate)
        actual=page.locator('#cost-per-outcome').inner_text()
        error=page.locator('#efficiency-error').inner_text()
        check('numeric boundary requests='+requests+' pass='+rate, actual==expected if expected else actual not in ('입력 확인','산출 불가','0원'), {'cost':actual,'error':error})
    check('B4 efficiency error states precision and upper bound', '1~1,000,000,000' in error and '소수 첫째 자리' in error, error)
    page.goto(BASE+'?fixture=complete#efficiency')
    page.locator('#outcome-requests').fill('1000000000')
    page.locator('#outcome-pass-rate').fill('100')
    subwon = {'cost':page.locator('#cost-per-outcome').inner_text(),'chart':page.locator('#sensitivity-chart').inner_text(),'count':page.locator('#outcome-count').inner_text()}
    check('B2 positive subwon cost not displayed as zero',subwon['cost']=='1원 미만' and '0원' not in subwon['chart'],subwon)
    page.locator('.result-line').screenshot(path=str(OUT/'subwon-result-320.png'))
    page.goto(BASE+'?data=worst#costs')
    page.get_by_test_id('edit-assumptions').click()
    original=page.locator('#labor-cost').input_value()
    page.get_by_test_id('apply-assumptions').click()
    check('B5 unchanged worst fixture accepted',original=='123456.79' and not page.locator('#detail-dialog').is_visible(),{'labor':original,'dialogOpen':page.locator('#detail-dialog').is_visible()})
    page.get_by_test_id('edit-assumptions').click()
    for value in ['123456.789','-42.5','1000000.01']:
        page.locator('#labor-cost').fill(value)
        page.get_by_test_id('apply-assumptions').click()
        error=page.locator('#assumptions-error').inner_text()
        check('B4 cost invalid '+value,page.locator('#detail-dialog').is_visible() and '소수 둘째 자리' in error and '1,000,000' in error,error)
    page.locator('#detail-dialog').screenshot(path=str(OUT/'cost-validation-320.png'))
    for value in ['0','1000000']:
        page.locator('#labor-cost').fill(value)
        page.locator('#education-cost').fill(value)
        page.get_by_test_id('apply-assumptions').click()
        check('cost boundary accepted '+value,not page.locator('#detail-dialog').is_visible(),page.locator('.scope-line').inner_text())
        if value=='0':
            page.get_by_test_id('edit-assumptions').click()
    page.get_by_role('link',name='Goodput·결과 비용',exact=True).click()
    page.locator('#outcome-requests').fill('1')
    page.locator('#outcome-pass-rate').fill('0.1')
    maximum=page.locator('#cost-per-outcome').evaluate('(e)=>({text:e.textContent,client:e.clientWidth,scroll:e.scrollWidth,height:e.getBoundingClientRect().height,lineHeight:getComputedStyle(e).lineHeight})')
    check('largest accepted cost remains one-line and available',maximum['height']<=float(maximum['lineHeight'].replace('px',''))+1 and maximum['text']=='20,045,000,000,000원',maximum)
    check('max cost document has no horizontal overflow',page.evaluate('document.documentElement.scrollWidth<=document.documentElement.clientWidth'),page.evaluate('({width:innerWidth,scroll:document.documentElement.scrollWidth})'))
    page.locator('.result-line').screenshot(path=str(OUT/'maximum-result-320.png'))
    page.goto(BASE+'?fixture=complete#home')
    home={'action':page.get_by_test_id('home-costs').inner_text(),'tasks':page.locator('.task-list').inner_text()}
    check('completed home wording follows complete state',home['action']=='비용 가정 검토' and '입력한 비용 가정을 검토합니다' in home['tasks'] and '전체 비용의 빈 항목' not in home['tasks'],home)
    page.screenshot(path=str(OUT/'home-complete-320-full.png'),full_page=True)
    page.goto(BASE+'?data=default#home')
    check('incomplete home still prompts missing costs',page.get_by_test_id('home-costs').inner_text()=='미확인 비용 확인',page.get_by_test_id('home-costs').inner_text())
    context.close()
    browser.close()

(OUT/'results.json').write_text(json.dumps(results,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps({'passed':sum(x['passed'] for x in results),'total':len(results),'failures':[x for x in results if not x['passed']]},ensure_ascii=False))
