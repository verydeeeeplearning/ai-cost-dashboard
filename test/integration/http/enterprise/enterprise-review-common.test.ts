import { enterpriseTestArtifactDirectory } from '../../../support/enterprise-test-storage'
import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { DrizzleEnterpriseReviewUnitOfWork } from '@/infrastructure/db/enterprise-review-unit-of-work'
import { ChromiumEnterpriseReviewPdfRenderer } from '@/infrastructure/enterprise/enterprise-review-pdf'
import { createEnterpriseReviewPdfRoutes } from '@/infrastructure/http/routes/enterprise-review-pdf-api'
import { createEnterpriseReviewRoutes } from '@/infrastructure/http/routes/enterprise-reviews-api'
import { createEnterpriseReviewFixture } from '../../../support/enterprise-reviews'
import { seedReviewFixedEngines } from '../../../support/enterprise-reviews-fixed-engines'
import { fixedEvidenceRevision } from '../../../support/enterprise-evidence'

let fixture: Awaited<ReturnType<typeof createEnterpriseReviewFixture>>
afterEach(async () => fixture?.database.close())
async function ready(mode: 'demo' | 'customer' = 'demo') {
  fixture = await createEnterpriseReviewFixture(mode)
  const unitOfWork = new DrizzleEnterpriseReviewUnitOfWork(fixture.database.db)
  return { ...fixture.dependencies, unitOfWork }
}
function params(kind: string, runId: string) {
  return {
    params: Promise.resolve({
      organizationId: fixture.scope.organizationId,
      reportKind: kind,
      runId,
    }),
  }
}
function request(kind: string, runId: string, fingerprint: string, projection = 'full') {
  return new Request(
    `http://localhost/api/organizations/${fixture.scope.organizationId}/enterprise/reviews/${kind}/${runId}/pdf?dataMode=${fixture.scope.dataMode}&expectedFingerprint=${fingerprint}&projection=${projection}&returnPath=${encodeURIComponent('/enterprise/synthetic-server/screens/reviews')}`,
  )
}
describe('정식 읽기 UoW와 실제 Chromium A4 고정 출력', () => {
  it('네 고정 형식을 같은 production UoW로 읽고 실제 PDF의 hash·한글·A4를 복원한다', async () => {
    const deps = await ready(),
      engines = await seedReviewFixedEngines(fixture),
      renderer = new ChromiumEnterpriseReviewPdfRenderer(),
      routes = createEnterpriseReviewPdfRoutes({ ...deps, pdfRenderer: renderer })
    const folder = enterpriseTestArtifactDirectory('enterprise-review-common')
    await mkdir(folder, { recursive: true })
    const records = [
      ['portfolio', fixture.frozen.id, fixture.frozen.document.fingerprint],
      ['decision', fixture.evaluation.id, fixture.evaluation.document.fingerprint],
      ['tca', engines.tca.id, engines.tca.document.fingerprint],
      ['economic', engines.economic.id, engines.economic.payloadHash],
    ] as const
    for (const [kind, id, fingerprint] of records) {
      const response = await routes.pdf(request(kind, id, fingerprint), params(kind, id))
      expect(response.status, await response.clone().text()).toBe(200)
      expect(response.headers.get('content-type')).toBe('application/pdf')
      expect(response.headers.get('cache-control')).toBe('private, no-store')
      expect(response.headers.get('x-fixed-fingerprint')).toBe(fingerprint)
      const path = resolve(folder, `${kind}.pdf`)
      await writeFile(path, new Uint8Array(await response.arrayBuffer()))
      const check = JSON.parse(
        execFileSync(
          'python',
          [
            '-c',
            `import fitz,json,sys; d=fitz.open(sys.argv[1]); print(json.dumps({'pages':len(d),'width':d[0].rect.width,'height':d[0].rect.height,'text':'\\n'.join(p.get_text() for p in d)},ensure_ascii=True))`,
            path,
          ],
          { encoding: 'utf8' },
        ),
      )
      expect(check.pages).toBeGreaterThan(0)
      expect(check.width).toBeCloseTo(595.28, 0)
      expect(check.height).toBeCloseTo(841.89, 0)
      expect(check.text).toContain(id)
      expect(check.text.replaceAll(/\s/g, '')).toContain(fingerprint)
      expect(check.text).toContain('합성')
      expect(check.text).toContain('고정')
      expect(check.text).toContain('/enterprise/synthetic-server/screens/reviews')
    }
  }, 120_000)
  it('명시 정책·고정 지문이 없거나 중복·미등록 query이면 PDF를 렌더링하지 않는다', async () => {
    const deps = await ready()
    let renders = 0
    const routes = createEnterpriseReviewPdfRoutes({
      ...deps,
      pdfRenderer: {
        render: async () => {
          renders++
          throw new Error('호출하면 안 된다')
        },
      },
    })
    for (const projection of ['permitted', '']) {
      const response = await routes.pdf(
        request('portfolio', fixture.frozen.id, fixture.frozen.document.fingerprint, projection),
        params('portfolio', fixture.frozen.id),
      )
      expect(response.status).toBe(422)
    }
    expect(renders).toBe(0)
    const valid = request('portfolio', fixture.frozen.id, fixture.frozen.document.fingerprint)
    for (const [append, status] of [
      ['&dataMode=demo', 400],
      ['&amount=913725', 400],
      ['&returnFilter=%7B', 400],
    ] as const) {
      const response = await routes.pdf(
        new Request(valid.url + append),
        params('portfolio', fixture.frozen.id),
      )
      expect(response.status).toBe(status)
    }
    const withoutFingerprint = new URL(valid.url)
    withoutFingerprint.searchParams.delete('expectedFingerprint')
    expect(
      (await routes.pdf(new Request(withoutFingerprint), params('portfolio', fixture.frozen.id)))
        .status,
    ).toBe(422)
    expect(renders).toBe(0)
  })
  it('실제 렌더링 중 권리를 회수하면 새 snapshot에서 PDF를 차단하고 원래 고정 문서를 보존한다', async () => {
    const deps = await ready(),
      renderer = new ChromiumEnterpriseReviewPdfRenderer()
    let rendered = 0
    const routes = createEnterpriseReviewPdfRoutes({
      ...deps,
      pdfRenderer: {
        render: async (report) => {
          const value = await renderer.render(report)
          rendered++
          const rights = fixedEvidenceRevision({
            ...fixture.rights,
            id: randomUUID(),
            parentRevisionId: fixture.rights.id,
            revisionNo: 2,
            permissions: { ...fixture.rights.permissions, internal_report: 'denied' as const },
          })
          await fixture.writeUnitOfWork.writeSnapshot((tx) =>
            tx.evidence.saveRightsRevision(fixture.evidenceContext, {
              revision: rights,
              expectedRevisionId: fixture.rights.id,
              expectedGeneration: 1,
            }),
          )
          return value
        },
      },
    })
    const response = await routes.pdf(
      request('portfolio', fixture.frozen.id, fixture.frozen.document.fingerprint),
      params('portfolio', fixture.frozen.id),
    )
    expect(rendered).toBe(1)
    expect(response.status).toBe(403)
    expect(response.headers.get('content-type')).toContain('application/json')
    const read = await deps.unitOfWork.readSnapshot((tx) =>
      tx.enterpriseReviews.getFixed(fixture.scope, 'portfolio', fixture.frozen.id),
    )
    expect(read?.document).toEqual(fixture.frozen.document)
  }, 60_000)
  it('restricted PDF는 금액 원문을 제거하고 GET 다운로드는 승인·감사·멱등 행을 만들지 않는다', async () => {
    const deps = await ready(),
      renderer = new ChromiumEnterpriseReviewPdfRenderer()
    const before = await fixture.database.client.query(
      'select (select count(*) from audit_events) audit,(select count(*) from idempotency_keys) idempotency',
    )
    const routes = createEnterpriseReviewPdfRoutes({ ...deps, pdfRenderer: renderer })
    const response = await routes.pdf(
      request('portfolio', fixture.frozen.id, fixture.frozen.document.fingerprint, 'restricted'),
      params('portfolio', fixture.frozen.id),
    )
    expect(response.status).toBe(200)
    const after = await fixture.database.client.query(
      'select (select count(*) from audit_events) audit,(select count(*) from idempotency_keys) idempotency',
    )
    expect(after.rows).toEqual(before.rows)
    const reports = createEnterpriseReviewRoutes(deps)
    const report = await reports.readReport(
      request('portfolio', fixture.frozen.id, fixture.frozen.document.fingerprint, 'restricted'),
      params('portfolio', fixture.frozen.id),
    )
    expect((await report.json()).document).toBeNull()
  }, 60_000)
  it('고객 모드 fixture의 보고 복귀를 시연 화면으로 바꾸지 않는다', async () => {
    const deps = await ready('customer')
    let renders = 0
    const routes = createEnterpriseReviewPdfRoutes({
      ...deps,
      pdfRenderer: {
        render: async () => {
          renders++
          throw new Error('호출하면 안 된다')
        },
      },
    })
    const response = await routes.pdf(
      request('portfolio', fixture.frozen.id, fixture.frozen.document.fingerprint),
      params('portfolio', fixture.frozen.id),
    )
    expect(response.status).toBe(422)
    expect(renders).toBe(0)
  })
})
