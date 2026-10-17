# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: enterprise-local-shares\shares.spec.ts >> 공유 감사 실패는 전체 rollback하며 같은 명령 재시도가 하나의 참조와 취소 사건을 만든다
- Location: test\e2e\enterprise-local-shares\shares.spec.ts:165:5

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: 200
Received: 404
```

# Test source

```ts
  1   | import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
  2   | import { createHash, randomUUID } from 'node:crypto'
  3   | import { mkdir, readFile, writeFile } from 'node:fs/promises'
  4   | import type { EnterpriseReviewExportReceipt } from '@/application/enterprise/ports/enterprise-review-export'
  5   | const headers = { Authorization: 'Bearer synthetic-session', Origin: 'http://127.0.0.1:3196' }
  6   | const output = 'output/enterprise-local-shares/evidence'
  7   | async function stats(request: APIRequestContext) {
  8   |   return (await request.get('/__ui-fixture/stats', { headers })).json()
  9   | }
  10  | async function control(request: APIRequestContext, data: unknown) {
> 11  |   expect((await request.post('/__ui-fixture/control', { headers, data })).status()).toBe(200)
      |                                                                                     ^ Error: expect(received).toBe(expected) // Object.is equality
  12  | }
  13  | async function save(page: Page, request: APIRequestContext) {
  14  |   await page.goto('/enterprise/synthetic-server/review-output')
  15  |   await expect(page.getByTestId('server-review-report')).toBeVisible()
  16  |   await page.getByLabel('파일 형식').selectOption('csv')
  17  |   await page.getByRole('button', { name: '고정 출력 저장', exact: true }).click()
  18  |   await page.getByRole('button', { name: '출력 저장 확인', exact: true }).click()
  19  |   await expect(page.getByTestId('export-receipt')).toBeVisible()
  20  |   const s = await stats(request),
  21  |     id = new URL(page.url()).searchParams.get('exportId')!
  22  |   const response = await request.get(
  23  |     `/api/organizations/${s.reviewTarget.scope.organizationId}/enterprise/review-exports/${id}?dataMode=demo`,
  24  |     { headers },
  25  |   )
  26  |   expect(response.status()).toBe(200)
  27  |   return response.json() as Promise<EnterpriseReviewExportReceipt>
  28  | }
  29  | async function create(page: Page, twice = false) {
  30  |   await page.getByRole('button', { name: '공유 참조 만들기', exact: true }).click()
  31  |   const confirm = page.getByRole('button', { name: '공유 생성 확인', exact: true })
  32  |   if (twice)
  33  |     await confirm.evaluate((el) => {
  34  |       ;(el as HTMLButtonElement).click()
  35  |       ;(el as HTMLButtonElement).click()
  36  |     })
  37  |   else await confirm.click()
  38  |   await expect(page.getByTestId('review-share-state')).toContainText('조회할 수 있는 공유 참조')
  39  |   return (await page
  40  |     .getByRole('link', { name: '공유 조회 링크', exact: true })
  41  |     .getAttribute('href'))!
  42  | }
  43  | async function snapshot(page: Page, request: APIRequestContext, name: string, extra: unknown = {}) {
  44  |   await mkdir(output, { recursive: true })
  45  |   await page.screenshot({ path: `${output}/${name}.png`, fullPage: true })
  46  |   await writeFile(
  47  |     `${output}/${name}.json`,
  48  |     JSON.stringify({ extra, stats: await stats(request) }, null, 2),
  49  |   )
  50  | }
  51  | test.beforeEach(async ({ request }) => {
  52  |   await control(request, {
  53  |     permissions: { read: 'allowed', process: 'allowed', internal_report: 'allowed' },
  54  |     failure: false,
  55  |     rendererDisabled: false,
  56  |     auditFailure: false,
  57  |     role: 'admin',
  58  |     memberStatus: 'active',
  59  |   })
  60  | })
  61  | test('공유 생성·취소·반복 클릭과 원본 파일 보존을 실제 브라우저에서 대사한다', async ({
  62  |   page,
  63  |   request,
  64  | }) => {
  65  |   const receipt = await save(page, request),
  66  |     before = await stats(request)
  67  |   await page.getByRole('button', { name: '공유 참조 만들기', exact: true }).click()
  68  |   await page.keyboard.press('Escape')
  69  |   expect((await stats(request)).counts).toEqual(before.counts)
  70  |   const href = await create(page, true),
  71  |     created = await stats(request)
  72  |   expect(created.counts.shares - before.counts.shares).toBe(1)
  73  |   expect(created.counts.share_events - before.counts.share_events).toBe(1)
  74  |   expect(created.counts.audit - before.counts.audit).toBe(1)
  75  |   await page.getByRole('link', { name: '공유 조회 링크', exact: true }).click()
  76  |   await expect(page.getByTestId('share-file-metadata')).toContainText(receipt.contentHash)
  77  |   const event = page.waitForEvent('download')
  78  |   await page.getByRole('button', { name: '공유 원본 다운로드', exact: true }).click()
  79  |   const downloaded = await event
  80  |   await mkdir(output, { recursive: true })
  81  |   await downloaded.saveAs(`${output}/shared-original.csv`)
  82  |   expect(
  83  |     createHash('sha256')
  84  |       .update(await readFile(`${output}/shared-original.csv`))
  85  |       .digest('hex'),
  86  |   ).toBe(receipt.contentHash)
  87  |   await page.reload()
  88  |   await expect(page.getByTestId('share-file-metadata')).toContainText(receipt.contentHash)
  89  |   expect((await stats(request)).counts).toEqual(created.counts)
  90  |   await snapshot(page, request, '01-active', {
  91  |     receipt,
  92  |     href,
  93  |     before: before.counts,
  94  |     created: created.counts,
  95  |   })
  96  |   await page.getByRole('button', { name: '공유 참조 취소', exact: true }).click()
  97  |   await page.getByRole('button', { name: '공유 변경 돌아가기', exact: true }).click()
  98  |   expect((await stats(request)).counts).toEqual(created.counts)
  99  |   await page.getByRole('button', { name: '공유 참조 취소', exact: true }).click()
  100 |   await page.getByRole('button', { name: '공유 취소 확인', exact: true }).evaluate((el) => {
  101 |     ;(el as HTMLButtonElement).click()
  102 |     ;(el as HTMLButtonElement).click()
  103 |   })
  104 |   await expect(page.getByTestId('review-share-state')).toContainText('취소되었습니다')
  105 |   await expect(page.getByRole('button', { name: '공유 원본 다운로드', exact: true })).toBeDisabled()
  106 |   const after = await stats(request),
  107 |     shareId = new URL(href, 'http://127.0.0.1:3196').searchParams.get('shareId')!,
  108 |     base = `/api/organizations/${receipt.organizationId}/enterprise/review-shares/${shareId}`
  109 |   expect(after.counts.share_events - created.counts.share_events).toBe(1)
  110 |   expect(after.counts.audit - created.counts.audit).toBe(1)
  111 |   for (const key of ['receipts', 'artifacts', 'tca', 'economic'])
```