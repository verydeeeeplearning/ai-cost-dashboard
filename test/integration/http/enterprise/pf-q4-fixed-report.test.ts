import { enterpriseTestArtifactDirectory } from '../../../support/enterprise-test-storage'
import { execFileSync } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { afterEach, describe, it, expect } from 'vitest'
import { createPfQ4ReviewFixture } from '../../../support/enterprise-pf-q4-review'
import { createEnterpriseReviewRoutes } from '@/infrastructure/http/routes/enterprise-reviews-api'
import { createEnterpriseReviewPdfRoutes } from '@/infrastructure/http/routes/enterprise-review-pdf-api'
import { ChromiumEnterpriseReviewPdfRenderer } from '@/infrastructure/enterprise/enterprise-review-pdf'
import type { EnterpriseReviewReport } from '@/application/enterprise/dtos/enterprise-reviews'

let f: Awaited<ReturnType<typeof createPfQ4ReviewFixture>> | undefined
afterEach(async () => f?.database.close())
function request(suffix = '', projection = 'full') {
  if (!f) throw new Error('fixture 필요')
  return new Request(
    `http://localhost/api/organizations/${f.scope.organizationId}/enterprise/reviews/portfolio/${f.fixed.id}${suffix}?dataMode=demo&expectedFingerprint=${f.fixed.document.fingerprint}&projection=${projection}&returnPath=${encodeURIComponent('/enterprise/synthetic-server/screens/reviews')}`,
  )
}
const params = () => ({
  params: Promise.resolve({
    organizationId: f!.scope.organizationId,
    reportKind: 'portfolio',
    runId: f!.fixed.id,
  }),
})
async function report() {
  const response = await createEnterpriseReviewRoutes(f!.reviewDependencies).readReport(
    request(),
    params(),
  )
  expect(response.status).toBe(200)
  return (await response.json()) as EnterpriseReviewReport
}
async function pdf() {
  const routes = createEnterpriseReviewPdfRoutes({
    ...f!.reviewDependencies,
    pdfRenderer: new ChromiumEnterpriseReviewPdfRenderer(),
  })
  const response = await routes.pdf(request('/pdf'), params())
  expect(response.status, await response.clone().text()).toBe(200)
  const folder = enterpriseTestArtifactDirectory('pf-q4-fixed-report')
  await mkdir(folder, { recursive: true })
  const file = resolve(folder, 'P01.pdf')
  await writeFile(file, new Uint8Array(await response.arrayBuffer()))
  const parsed = JSON.parse(
    execFileSync(
      'python',
      [
        '-c',
        `import fitz,json,sys; d=fitz.open(sys.argv[1]); d[0].get_pixmap(matrix=fitz.Matrix(1.4,1.4)).save(sys.argv[2]); print(json.dumps({'pages':len(d),'width':d[0].rect.width,'height':d[0].rect.height,'text':chr(10).join(p.get_text() for p in d)},ensure_ascii=True))`,
        file,
        resolve(folder, 'P01-page1.png'),
      ],
      { encoding: 'utf8' },
    ),
  ) as { pages: number; width: number; height: number; text: string }
  await writeFile(resolve(folder, 'report.json'), JSON.stringify(await report(), null, 2))
  await writeFile(resolve(folder, 'parsed.json'), JSON.stringify(parsed, null, 2))
  return parsed
}
describe('PF-Q4 실제 고정 원장과 P01 합성 출력', () => {
  it('A+C+S는 같은 저장 실행의 현금1000만원·7800분/130시간·품질미확인·승인전을 출력한다', async () => {
    f = await createPfQ4ReviewFixture()
    expect(f.fixed.document.result.costs.cash).toEqual({
      status: 'calculated',
      value: { amount: '10000000', currency: 'KRW' },
    })
    expect(f.fixed.document.result.humanMinutesByRole.engineer).toBe('7800')
    expect(f.fixed.document.result.syntheticDependency).toBe(true)
    expect(f.fixed.document.result.status).toBe('unknown')
    expect(f.fixed.document.result.sourceEconomicEventIds).toHaveLength(3)
    expect(f.fixed.document.result.inputManifest.choices.map((c) => c.id)).toEqual(
      f.choices.map((c) => c.id).sort(),
    )
    expect(
      (await f.database.client.query('select id from enterprise_portfolio_decisions')).rows,
    ).toHaveLength(0)
    expect(
      (await f.database.client.query('select id from enterprise_portfolio_authorizations')).rows,
    ).toHaveLength(0)
    expect(
      (await f.database.client.query('select id from enterprise_budget_links')).rows,
    ).toHaveLength(0)
    const value = await report()
    expect(value.fixed.fingerprint).toBe(f.fixed.document.fingerprint)
    expect(value.engineRefs).toHaveLength(4)
    expect(
      value.engineRefs
        .filter((ref) => ref.kind === 'decision')
        .map((ref) => ref.runId)
        .sort(),
    ).toEqual(f.cases.map((c) => c.evaluation.id).sort())
    const rendered = await pdf(),
      text = rendered.text.replaceAll(/\s/g, '')
    expect(rendered.width).toBeCloseTo(595.28, 0)
    expect(rendered.height).toBeCloseTo(841.89, 0)
    expect(text).toContain('A+C+S')
    expect(text).toContain('10000000KRW')
    expect(text).toContain('7800분(130시간)')
    expect(text).toContain('품질·기술실측미확인')
    expect(text).toContain('연결한고정입력')
    for (const ref of value.engineRefs) expect(text).toContain(ref.fingerprint)
    expect(text).toContain(value.fixed.fingerprint)
  }, 90000)
  it('현재 조합을A+S로정정해도과거고정보고의manifest·hash·1000만원·130시간은변하지않는다', async () => {
    f = await createPfQ4ReviewFixture()
    const original = await report()
    await f.investments.revisePortfolio(f.context, {
      scope: f.scope,
      entityId: f.portfolio.identity.id,
      expectedRevisionId: f.portfolio.revision.id,
      expectedGeneration: 1,
      fields: {
        ...f.fields,
        selectedChoiceIds: [f.choices[0]!.id, f.choices[2]!.id],
        constraints: [],
      },
    })
    expect(await report()).toEqual(original)
    const rendered = await pdf(),
      text = rendered.text.replaceAll(/\s/g, '')
    expect(text).toContain('10000000KRW')
    expect(text).toContain('7800분(130시간)')
    expect(text).toContain(original.fixed.fingerprint)
    const restricted = await createEnterpriseReviewRoutes(f.reviewDependencies).readReport(
      request('', 'restricted'),
      params(),
    )
    expect((await restricted.json()).document).toBeNull()
  }, 90000)
})
