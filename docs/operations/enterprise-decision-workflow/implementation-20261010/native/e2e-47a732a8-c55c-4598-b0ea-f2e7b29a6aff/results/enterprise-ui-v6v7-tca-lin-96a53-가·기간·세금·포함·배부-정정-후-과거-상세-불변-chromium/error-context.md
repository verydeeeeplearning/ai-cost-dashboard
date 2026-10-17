# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: enterprise-ui-v6v7\tca-lineage.spec.ts >> TC 고정 원장 상세: 동일revision/hash의 담당·가정·수량단가·기간·세금·포함·배부, 정정 후 과거 상세 불변
- Location: test\e2e\enterprise-ui-v6v7\tca-lineage.spec.ts:6:5

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByRole('region', { name: '서버 비용 가정 원장 편집' })
Expected: visible
Timeout: 5000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" getByRole('region', { name: '서버 비용 가정 원장 편집' }) with timeout 5000ms
  - waiting for getByRole('region', { name: '서버 비용 가정 원장 편집' })

```

```yaml
- link "본문으로 이동":
  - /url: "#main-content"
- navigation "전사 의사결정 메뉴":
  - text: AI 비용 의사결정 대시보드
  - link "전사 현황":
    - /url: /enterprise/synthetic-server/screens/overview
  - link "업무·안건":
    - /url: /enterprise/synthetic-server/screens/service
  - link "대안·비용":
    - /url: /enterprise/synthetic-server/screens/comparison
  - link "자원·계약":
    - /url: /enterprise/synthetic-server/screens/resources
  - link "투자·승인":
    - /url: /enterprise/synthetic-server/screens/portfolio
  - link "실적·근거":
    - /url: /enterprise/synthetic-server/screens/actuals
  - button "메뉴 접기" [expanded]
- banner:
  - heading "비용·경제성" [level=1]
  - text: 합성 시연 데이터
  - paragraph: 합성 자료 · 로컬 서버 고정 개정
  - text: 금액 기준
  - combobox "금액 기준" [disabled]:
    - option "기준 미확인" [selected]
    - option "현금 기준"
    - option "기간 비용 기준"
  - text: 비용 화면에서 경계 개정 후 전환 표시 통화
  - combobox "표시 통화" [disabled]:
    - option "통화 미확인" [selected]
  - text: 편집 중
  - button "검토안 고정" [disabled]
  - text: 화면별 서버 저장 버튼을 이용합니다.
- main:
  - strong: 전용 로컬 서버 저장
  - text: 합성 자료를 실제 typed HTTP handler·격리 DB에 저장합니다. 고객 연동·실인증·운영 인수는 별도입니다.
  - navigation "서버 11개 화면":
    - link "업무·검토 요약":
      - /url: /enterprise/synthetic-server/screens/overview
    - link "대안 비교":
      - /url: /enterprise/synthetic-server/screens/comparison
    - link "업무 정의·요구 조건":
      - /url: /enterprise/synthetic-server/screens/service
    - link "비용·경제성":
      - /url: /enterprise/synthetic-server/screens/economics
    - link "운영 공수·수요·재투입":
      - /url: /enterprise/synthetic-server/screens/operations
    - link "공유 자원":
      - /url: /enterprise/synthetic-server/screens/resources
    - link "계약 조건":
      - /url: /enterprise/synthetic-server/screens/contracts
    - link "투자 조합":
      - /url: /enterprise/synthetic-server/screens/portfolio
    - link "고정 검토·선택":
      - /url: /enterprise/synthetic-server/screens/reviews
    - link "실적 정정":
      - /url: /enterprise/synthetic-server/screens/actuals
    - link "상품 조건":
      - /url: /enterprise/synthetic-server/screens/product
  - alert: 지정한 전용 localhost 합성 서버가 필요합니다.
- alert
```

# Test source

```ts
  1   | import { test, expect } from '@playwright/test'
  2   | import { mkdir, writeFile } from 'node:fs/promises'
  3   | import { click, laborUnknown } from './repair-flows'
  4   | const headers = { Authorization: 'Bearer synthetic-session' },
  5   |   base = '/api/organizations/00000000-0000-4000-8000-000000000201/enterprise'
  6   | test('TC 고정 원장 상세: 동일revision/hash의 담당·가정·수량단가·기간·세금·포함·배부, 정정 후 과거 상세 불변', async ({
  7   |   page,
  8   |   request,
  9   | }) => {
  10  |   await page.goto('/enterprise/synthetic-server/screens/economics')
> 11  |   await expect(page.getByRole('region', { name: '서버 비용 가정 원장 편집' })).toBeVisible()
      |                                                                      ^ Error: expect(locator).toBeVisible() failed
  12  |   await laborUnknown(page)
  13  |   const ledgerId = new URL(page.url()).searchParams.get('editableLedger')!,
  14  |     old = await (
  15  |       await request.get(`${base}/tca-ledgers/${ledgerId}?dataMode=demo`, { headers })
  16  |     ).json(),
  17  |     labor = old.revision.lines.find((x: { categoryId: string }) => x.categoryId === 'personnel')
  18  |   await click(page, '서버 TC 고정 저장')
  19  |   await click(page, '고정 저장 확인')
  20  |   await expect(page.getByTestId('tca-fingerprint')).toBeVisible()
  21  |   const run = new URL(page.url()).searchParams.get('tcaRun')!,
  22  |     fingerprint = await page.getByTestId('tca-fingerprint').innerText(),
  23  |     fixed = page.getByRole('region', { name: '서버 고정 TC 결과' }),
  24  |     button = fixed.getByRole('button', { name: '총비용 근거 상세', exact: true })
  25  |   await button.click()
  26  |   const drawer = page.getByRole('dialog', { name: '고정 비용 근거 상세' })
  27  |   await expect(drawer).toContainText(`원장 ID ${ledgerId}`)
  28  |   await expect(drawer).toContainText(`책임 역할 ${labor.ownerRole}`)
  29  |   await expect(drawer).toContainText('수량 6')
  30  |   await expect(drawer).toContainText('단가 9000000 KRW')
  31  |   await expect(drawer).toContainText('인식 정책')
  32  |   await expect(drawer).toContainText('세금 정책')
  33  |   await expect(drawer).toContainText('포함 관계')
  34  |   await expect(drawer).toContainText('배부 범위 unallocated')
  35  |   await expect(drawer).toContainText(labor.assumptions[0])
  36  |   await page.keyboard.press('Escape')
  37  |   await expect(button).toBeFocused()
  38  |   await page.getByLabel('담당 역할 · 인력', { exact: true }).fill('정정된 편집 담당')
  39  |   await click(page, '비용 가정 원장 개정 저장')
  40  |   await expect(page.getByTestId('editable-ledger-revision')).toContainText('세대 2')
  41  |   await page.reload()
  42  |   await expect(page.getByTestId('tca-fingerprint')).toHaveText(fingerprint)
  43  |   await button.click()
  44  |   await expect(drawer).toContainText(`책임 역할 ${labor.ownerRole}`)
  45  |   await expect(drawer).not.toContainText('정정된 편집 담당')
  46  |   const out = `${process.env.ENTERPRISE_UI_REPAIR_OUTPUT}/tca-lineage`
  47  |   await mkdir(out, { recursive: true })
  48  |   await page.screenshot({ path: `${out}/fixed-old-after-correction.png`, fullPage: true })
  49  |   await writeFile(
  50  |     `${out}/proof.json`,
  51  |     JSON.stringify(
  52  |       {
  53  |         scope: 'synthetic actor / actual fixed historical ledger GET and TC GET',
  54  |         ledgerId,
  55  |         oldLedger: old.revision.id,
  56  |         run,
  57  |         fingerprint,
  58  |         body: await drawer.innerText(),
  59  |       },
  60  |       null,
  61  |       2,
  62  |     ),
  63  |   )
  64  |   await page.keyboard.press('Escape')
  65  |   const mismatches = []
  66  |   for (const binding of ['ledger', 'boundary', 'line'] as const) {
  67  |     await page.route(`**/tca-ledgers/${ledgerId}?**`, async (route) => {
  68  |       const response = await route.fetch(),
  69  |         value = await response.json()
  70  |       if (binding === 'ledger') value.revision.payloadHash = 'f'.repeat(64)
  71  |       else if (binding === 'boundary') value.boundary.payloadHash = 'f'.repeat(64)
  72  |       else for (const line of value.revision.lines) line.payloadHash = 'f'.repeat(64)
  73  |       await route.fulfill({ response, json: value })
  74  |     })
  75  |     await page.reload()
  76  |     await expect(page.getByTestId('tca-fingerprint')).toHaveText(fingerprint)
  77  |     await button.click()
  78  |     await expect(drawer).toContainText('이 결과와 같은 고정 원장 개정의 현재 읽기가 필요합니다.')
  79  |     await expect(drawer).not.toContainText(`책임 역할 ${labor.ownerRole}`)
  80  |     await expect(drawer.getByTestId(`fixed-line-details-${labor.sourceLineKey}`)).toHaveCount(0)
  81  |     mismatches.push({ binding, detailedFieldsHidden: true, fingerprintPreserved: fingerprint })
  82  |     await page.keyboard.press('Escape')
  83  |     await page.unroute(`**/tca-ledgers/${ledgerId}?**`)
  84  |   }
  85  |   await writeFile(
  86  |     `${out}/hash-mismatches.json`,
  87  |     JSON.stringify(
  88  |       { scope: 'browser transport negative fixture; server rows unchanged', mismatches },
  89  |       null,
  90  |       2,
  91  |     ),
  92  |   )
  93  |   const denied = await request.post('/__ui-fixture/control', {
  94  |     headers,
  95  |     data: { memberStatus: 'removed' },
  96  |   })
  97  |   expect(denied.status()).toBe(200)
  98  |   await fixed.getByRole('button', { name: '현재 권한으로 TC 다시 조회', exact: true }).click()
  99  |   await expect(page.getByTestId('tca-fingerprint')).toHaveCount(0)
  100 |   await expect(page.getByRole('dialog', { name: '고정 비용 근거 상세' })).toHaveCount(0)
  101 |   expect(await page.locator('main').innerText()).not.toContain(`책임 역할 ${labor.ownerRole}`)
  102 |   const restored = await request.post('/__ui-fixture/control', {
  103 |     headers,
  104 |     data: { memberStatus: 'active' },
  105 |   })
  106 |   expect(restored.status()).toBe(200)
  107 | })
  108 | 
```