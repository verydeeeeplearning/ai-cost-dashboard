import { test, expect } from '@playwright/test'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { PARITY_SCENARIOS } from '../../support/scenarios'
import { enterpriseUiArtifactPath } from '../../support/enterprise-ui-runtime-paths'

const raw = '시험용 원문입니다. 실제 외부 계약이나 이용 조건이 아닙니다.'
const output = enterpriseUiArtifactPath(
  '.data/evidence-acceptance-v1-v2-followup/security-browser/evidence',
)
const encode = (input: unknown) =>
  Buffer.from(JSON.stringify({ version: 1, scenario: input })).toString('base64url')
const hash = (bytes: string | Uint8Array) => createHash('sha256').update(bytes).digest('hex')

test('C07 실제 Next 공개 s → 보고 화면 → JSON 파일과 브라우저 저장소에 내부 원문이 없다', async ({
  page,
}) => {
  const input = PARITY_SCENARIOS[0]![1]
  const encoded = encode(input)
  const navigation = await page.goto('/report?s=' + encoded)
  expect(navigation?.status()).toBe(200)
  const exportButton = page.getByRole('button', { name: /JSON/ })
  await expect(exportButton).toBeVisible()
  await expect(exportButton).toBeEnabled()
  const rendered = await page.locator('main').innerText()
  expect(rendered).toContain('기준')
  expect(rendered).not.toContain(raw)
  const storage = await page.evaluate(() => ({
    local: Object.fromEntries(Object.entries(localStorage)),
    session: Object.fromEntries(Object.entries(sessionStorage)),
  }))
  expect(JSON.stringify(storage)).not.toContain(raw)
  const pending = page.waitForEvent('download')
  await exportButton.click()
  const download = await pending
  await mkdir(output, { recursive: true })
  const file = output + '/public-s-report.json'
  await download.saveAs(file)
  const bytes = await readFile(file)
  expect(bytes.toString()).not.toContain(raw)
  const doc = JSON.parse(bytes.toString())
  expect(doc.format).toBe('ai-cost-dashboard/result')
  await page.screenshot({ path: output + '/public-s-report.png', fullPage: true })
  await writeFile(
    output + '/public-s-report-proof.json',
    JSON.stringify(
      {
        productBaseline: '4100210013e64103328e4c6eef8b3bf8d2f8f419',
        path: '/report?s=<public fixed plan>',
        httpStatus: navigation?.status(),
        actual: 'Next / Chromium / bundled real reference / real browser JSON export',
        synthetic: 'plan demand; isolated synthetic local server identity',
        inputHash: hash(JSON.stringify(input)),
        document: {
          format: doc.format,
          version: doc.version,
          byteLength: bytes.byteLength,
          hash: hash(bytes),
        },
        renderedHash: hash(rendered),
        storage,
      },
      null,
      2,
    ) + '\n',
  )
})

for (const kind of ['contract', 'organization_fx'] as const) {
  test(
    'C07 실제 Next는 내부 ' +
      kind +
      '를 포함한 수동 s를 오류로 표시하고 보고/파일을 생성하지 않는다',
    async ({ page }) => {
      const input = {
        ...PARITY_SCENARIOS[0]![1],
        schemaVersion: 6,
        references: {
          publicReleaseId: PARITY_SCENARIOS[0]![1].releaseId,
          contractReleaseId: kind === 'contract' ? 'synthetic-private-contract' : null,
          contractPolicy: kind === 'contract' ? 'contract_required' : 'public_only',
          valuationDate: '2026-10-07',
          exchangeRateRevisionId: null,
          throughputSelections: [],
          ...(kind === 'organization_fx'
            ? { exchangeRate: { rate: '1400', asOf: '2026-10-07', provider: 'organization' } }
            : {}),
        },
      }
      await page.goto('/report?s=' + encode(input))
      const expectedCode =
        kind === 'contract'
          ? 'SHARE_STATE_CONTRACT_BLOCKED'
          : 'SHARE_STATE_PRIVATE_REFERENCE_BLOCKED'
      await expect(page.locator('main').getByRole('alert')).toContainText(expectedCode)
      await expect(page.getByRole('button', { name: /JSON/ })).toHaveCount(0)
      const rendered = await page.locator('main').innerText()
      expect(rendered).not.toContain(raw)
      expect(rendered).not.toContain('synthetic-private-contract')
      const storage = await page.evaluate(() => Object.fromEntries(Object.entries(sessionStorage)))
      expect(JSON.stringify(storage)).not.toContain('synthetic-private-contract')
      await mkdir(output, { recursive: true })
      await page.screenshot({ path: output + '/private-s-' + kind + '.png', fullPage: true })
      await writeFile(
        output + '/private-s-' + kind + '.json',
        JSON.stringify(
          {
            productBaseline: '4100210013e64103328e4c6eef8b3bf8d2f8f419',
            expectedCode,
            actual: 'Next / Chromium / public decoder reject',
            synthetic: 'typed negative private reference input; no customer contract',
            alert: await page.locator('main').getByRole('alert').innerText(),
            exportButtons: 0,
            renderedHash: hash(rendered),
            storage,
          },
          null,
          2,
        ) + '\n',
      )
    },
  )
}
