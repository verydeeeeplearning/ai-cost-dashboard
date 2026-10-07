import { enterpriseReviewReportSchema } from '@/infrastructure/persistence/enterprise-review-schema'
import { seedReviewFixedEngines } from '../../../support/enterprise-reviews-fixed-engines'
import { randomUUID } from 'node:crypto'
import { afterEach, describe, expect, it } from 'vitest'
import {
  createEnterpriseReviewFixture,
  seedReviewContractFixture,
  REVIEW_PRIVATE_AMOUNT,
} from '../../../support/enterprise-reviews'
import { callRoute } from '../../../support/http'
import { ORG_ID, SECOND_ORG_ID, USER_ID } from '../../../support/platform-db'
import { fixedEvidenceRevision } from '../../../support/enterprise-evidence'
import { ExportPortfolioReview } from '@/application/enterprise/use-cases/export-portfolio-review'
import type {
  EnterpriseReviewPage,
  EnterpriseReviewReport,
} from '@/application/enterprise/dtos/enterprise-reviews'
let f: Awaited<ReturnType<typeof createEnterpriseReviewFixture>>
afterEach(async () => f?.database.close())
const base = `/api/organizations/${ORG_ID}/enterprise/reviews`
async function ready(mode: 'demo' | 'customer' = 'demo') {
  f = await createEnterpriseReviewFixture(mode)
}
function reportPath(
  kind = 'portfolio',
  runId = f.frozen.id,
  projection = 'permitted',
  fingerprint = f.frozen.document.fingerprint,
) {
  return `${base}/${kind}/${runId}?dataMode=${f.scope.dataMode}&expectedFingerprint=${fingerprint}&projection=${projection}`
}
async function call(
  handler: keyof typeof f.routes,
  path: string,
  extra: Record<string, string> = {},
) {
  const params = {
    organizationId: ORG_ID,
    ...(handler === 'list' ? {} : { reportKind: 'portfolio', runId: f.frozen.id }),
    ...extra,
  }
  if (handler !== 'exportCsv' && handler !== 'printableReport')
    return callRoute(f.routes[handler], f.request(path), params)
  const response = await f.routes[handler](f.request(path), { params: Promise.resolve(params) })
  const text = await response.text()
  return {
    status: response.status,
    headers: response.headers,
    body: response.headers.get('content-type')?.includes('application/json')
      ? (JSON.parse(text) as unknown)
      : text,
  }
}
async function full(projection = 'full') {
  return call('readReport', reportPath('portfolio', f.frozen.id, projection))
}
async function rightsChange(uses: Partial<typeof f.rights.permissions>) {
  const rights = fixedEvidenceRevision({
    ...f.rights,
    id: randomUUID(),
    parentRevisionId: f.rights.id,
    revisionNo: 2,
    permissions: { ...f.rights.permissions, ...uses },
  })
  // source rights are written through the existing production write UoW, never by GET.
  await f.writeUnitOfWork.writeSnapshot((tx) =>
    tx.evidence.saveRightsRevision(f.evidenceContext, {
      revision: rights,
      expectedRevisionId: f.rights.id,
      expectedGeneration: 1,
    }),
  )
}
async function snapshot() {
  const rows = await f.database.client.query<{ data: unknown }>(
    `select json_build_object('portfolio',(select json_agg(t order by id) from enterprise_portfolio_evaluations t),'decisions',(select json_agg(t order by id) from enterprise_decision_records t),'authorizations',(select json_agg(t order by id) from enterprise_portfolio_authorizations t),'budgets',(select json_agg(t order by id) from enterprise_budget_links t),'signals',(select json_agg(t order by id) from observation_revisions t where record_kind='review_signal'),'audit',(select count(*) from audit_events),'idempotency',(select count(*) from idempotency_keys)) as data`,
  )
  return rows.rows[0]!.data
}
describe('실제 DB·HTTP 전사 목록·고정 보고·허용 CSV', () => {
  it('같은 고정 Portfolio1/Decision1 ID·hash만 읽고 GET으로 사건·감사·업무행을 쓰지 않는다', async () => {
    await ready()
    const before = await snapshot()
    f.queries.length = 0
    const page = await call('list', `${base}?dataMode=demo&targetKind=portfolio`)
    expect(page.status, JSON.stringify(page.body)).toBe(200)
    expect((page.body as EnterpriseReviewPage).items[0]?.fixed?.fingerprint).toBe(
      f.frozen.document.fingerprint,
    )
    const report = await full()
    expect(report.status, JSON.stringify(report.body)).toBe(200)
    const value = report.body as EnterpriseReviewReport
    expect(value.document).toEqual(f.frozen.document)
    expect(value.engineRefs.map((r) => r.kind)).toEqual(['portfolio', 'decision'])
    expect(value.outputPolicy).toMatchObject({
      projection: 'full',
      version: 'enterprise-review-output/1',
      maskedFields: [],
    })
    expect(value.returnPosition).toMatchObject({
      scope: f.scope,
      selection: { kind: 'portfolio', runId: f.frozen.id },
      path: `/enterprise/${ORG_ID}/reviews`,
    })
    expect(report.headers.get('cache-control')).toBe('private, no-store')
    expect(await snapshot()).toEqual(before)
    expect(
      f.queries.filter((q) => /^(insert|update|delete|truncate|create|alter)\b/i.test(q.trim())),
    ).toEqual([])
    const fixedReport = (await full()).body as EnterpriseReviewReport
    for (const changed of [
      { ...fixedReport, unknownField: true },
      { ...fixedReport, fixed: { ...fixedReport.fixed, resultHash: 'f'.repeat(64) } },
      { ...fixedReport, fixed: { ...fixedReport.fixed, kind: 'economic' } },
      { ...fixedReport, engineRefs: [] },
      {
        ...fixedReport,
        returnPosition: {
          ...fixedReport.returnPosition,
          period: { ...fixedReport.period, end: '2030-01-01T00:00:00Z' },
        },
      },
      {
        ...fixedReport,
        outputPolicy: { ...fixedReport.outputPolicy, projection: 'restricted', maskedFields: [] },
        document: null,
      },
    ])
      expect(enterpriseReviewReportSchema.safeParse(changed).success).toBe(false)
    expect(f.logs.join('')).not.toContain(REVIEW_PRIVATE_AMOUNT)
  })
  it('같은 시각의 별도 고정 실행을 stable key 순서로 읽고 filter·mode·scope·서명변조 cursor를 거부한다', async () => {
    await ready()
    const second = await f.investments.revisePortfolio(f.context, {
      scope: f.scope,
      fields: { ...f.portfolio.revision, name: '다른 고정 조합' },
    })
    const input = {
        scope: f.scope,
        portfolioId: second.identity.id,
        revisionId: second.revision.id,
      },
      preview = await f.investments.preview(f.context, input)
    await f.investments.freeze(f.context, {
      ...input,
      expectedGeneration: 1,
      previewFingerprint: preview.fingerprint,
    })
    const first = await call('list', `${base}?dataMode=demo&targetKind=portfolio&limit=1`)
    expect(first.status, JSON.stringify(first.body)).toBe(200)
    const a = first.body as EnterpriseReviewPage
    expect(a.nextCursor).not.toBeNull()
    const suffix = `&cursor=${encodeURIComponent(a.nextCursor!)}`,
      next = await call('list', `${base}?dataMode=demo&targetKind=portfolio&limit=1${suffix}`),
      b = next.body as EnterpriseReviewPage
    expect(next.status, JSON.stringify(next.body)).toBe(200)
    expect(b.items).toHaveLength(1)
    expect(b.items[0]!.key).not.toBe(a.items[0]!.key)
    expect([a.items[0]!.key, b.items[0]!.key]).toEqual([a.items[0]!.key, b.items[0]!.key].sort())
    for (const filter of [
      'dataMode=demo&targetKind=portfolio&limit=2',
      'dataMode=customer&targetKind=portfolio&limit=1',
      'dataMode=demo&targetKind=portfolio&limit=1&search=other',
      'dataMode=demo&targetKind=portfolio&limit=1&status=selected',
      'dataMode=demo&targetKind=portfolio&limit=1&periodStart=2026-10-01T00:00:00Z&periodEnd=2027-10-01T00:00:00Z&timeZone=UTC',
    ])
      expect(await call('list', `${base}?${filter}${suffix}`)).toMatchObject({ status: 422 })
    expect(
      await call(
        'list',
        `${base}?dataMode=demo&targetKind=portfolio&limit=1&cursor=${encodeURIComponent(a.nextCursor!.slice(0, -2) + 'zz')}`,
      ),
    ).toMatchObject({ status: 422 })
    const payload = JSON.parse(
      (await f.dependencies.cursorSigner.verify(a.nextCursor!))!,
    ) as Record<string, unknown>
    for (const forged of [
      { ...payload, actorUserId: randomUUID() },
      { ...payload, expiresAt: f.time },
      { ...payload, asOf: '2030-01-01T00:00:00Z' },
      { ...payload, sort: 'amount_desc' },
      { ...payload, extra: true },
      { ...payload, after: { createdAt: f.time, key: 'portfolio:latest' } },
    ]) {
      const token = await f.dependencies.cursorSigner.sign(JSON.stringify(forged))
      expect(
        await call(
          'list',
          `${base}?dataMode=demo&targetKind=portfolio&limit=1&cursor=${encodeURIComponent(token)}`,
        ),
      ).toMatchObject({ status: 422 })
    }
    expect(
      await call('list', `${base}?dataMode=demo&targetKind=portfolio&limit=1${suffix}`, {
        organizationId: SECOND_ORG_ID,
      }),
    ).toMatchObject({ status: 422 })
  })
  it('CSV는 명시 full/restricted·고정 fingerprint·안전 셀·비공개 headers를 사용한다', async () => {
    await ready()
    const path = reportPath('portfolio', f.frozen.id, 'full').replace(
        `/portfolio/${f.frozen.id}?`,
        `/portfolio/${f.frozen.id}/csv?`,
      ),
      response = await f.routes.exportCsv(f.request(path), {
        params: Promise.resolve({
          organizationId: ORG_ID,
          reportKind: 'portfolio',
          runId: f.frozen.id,
        }),
      })
    expect(response.status).toBe(200)
    const text = await response.text()
    expect(text).toContain(REVIEW_PRIVATE_AMOUNT)
    expect(text).toContain(`"'=SUM(1,2) 합성 고정 보고"`)
    expect(response.headers.get('x-fixed-fingerprint')).toBe(f.frozen.document.fingerprint)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(response.headers.get('content-disposition')).toContain(f.frozen.id)
    expect(await call('exportCsv', reportPath())).toMatchObject({ status: 422 })
  })
  it('현재 DB viewer 회수가 과거 admin actor의 원금·총액·차액·비율·순위를 모두 가린다', async () => {
    await ready()
    const before = await full()
    expect(JSON.stringify(before.body)).toContain(REVIEW_PRIVATE_AMOUNT)
    await f.database.client.query(
      "update memberships set roles=array['viewer']::text[] where organization_id=$1 and user_id=$2",
      [ORG_ID, USER_ID],
    )
    const report = await full('permitted')
    expect(report.status, JSON.stringify(report.body)).toBe(200)
    const r = report.body as EnterpriseReviewReport
    expect(r.document).toBeNull()
    expect(r.outputPolicy.projection).toBe('restricted')
    expect(JSON.stringify(r)).not.toContain(REVIEW_PRIVATE_AMOUNT)
    expect(r.projectionHash).not.toBe((before.body as EnterpriseReviewReport).projectionHash)
    expect(r.fixed.fingerprint).toBe((before.body as EnterpriseReviewReport).fixed.fingerprint)
    expect(await full('full')).toMatchObject({ status: 403 })
    const page = await call('list', `${base}?dataMode=demo&targetKind=portfolio&status=restricted`)
    expect((page.body as EnterpriseReviewPage).items[0]?.status).toBe('restricted')
    expect(
      await call('list', `${base}?dataMode=demo&targetKind=portfolio&status=frozen`),
    ).toMatchObject({ status: 200, body: { items: [] } })
  })
  it('source internal_report 회수는 고정 read 목록을 유지하고 full CSV/print를 차단한다', async () => {
    await ready()
    await rightsChange({ internal_report: 'denied' })
    expect((await call('list', `${base}?dataMode=demo&targetKind=portfolio`)).body).toMatchObject({
      items: [{ status: 'frozen' }],
    })
    expect(await full('full')).toMatchObject({ status: 403 })
    expect((await full('permitted')).body).toMatchObject({
      document: null,
      outputPolicy: { projection: 'restricted' },
    })
    const response = await f.routes.exportCsv(
      f.request(reportPath('portfolio', f.frozen.id, 'restricted')),
      {
        params: Promise.resolve({
          organizationId: ORG_ID,
          reportKind: 'portfolio',
          runId: f.frozen.id,
        }),
      },
    )
    expect(response.status).toBe(200)
    expect(await response.text()).not.toContain(REVIEW_PRIVATE_AMOUNT)
    const print = await f.routes.printableReport(
      f.request(reportPath('portfolio', f.frozen.id, 'full')),
      {
        params: Promise.resolve({
          organizationId: ORG_ID,
          reportKind: 'portfolio',
          runId: f.frozen.id,
        }),
      },
    )
    expect(print.status).toBe(403)
  })
  it('응답 전 새 snapshot의 역할 회수가 숫자 canary를 내보내지 않는다', async () => {
    await ready()
    f.setSnapshotHook(async (n) => {
      if (n === 2)
        await f.database.client.query(
          "update memberships set roles=array['viewer']::text[] where organization_id=$1 and user_id=$2",
          [ORG_ID, USER_ID],
        )
    })
    const report = await full('permitted')
    expect(report.status, JSON.stringify(report.body)).toBe(200)
    expect((report.body as EnterpriseReviewReport).document).toBeNull()
    expect(JSON.stringify(report.body)).not.toContain(REVIEW_PRIVATE_AMOUNT)
  })
  it('read 권리 회수는 목록에서도 상태를 restricted로 만들며 업무행을 저장하지 않는다', async () => {
    await ready()
    await rightsChange({ read: 'denied' })
    const before = await snapshot()
    const page = await call('list', `${base}?dataMode=demo&targetKind=portfolio`)
    expect(page.status, JSON.stringify(page.body)).toBe(200)
    expect((page.body as EnterpriseReviewPage).items[0]?.status).toBe('restricted')
    expect(await full('full')).toMatchObject({ status: 403 })
    expect(await snapshot()).toEqual(before)
  })
  it('current source state access_restricted가 과거 금액을 보고에서 차단한다', async () => {
    await ready()
    const state = fixedEvidenceRevision({
      ...f.state,
      id: randomUUID(),
      revisionNo: 2,
      parentRevisionId: f.state.id,
      state: 'access_restricted' as const,
    })
    await f.writeUnitOfWork.writeSnapshot((tx) =>
      tx.evidence.saveSourceState(f.evidenceContext, {
        revision: state,
        expectedRevisionId: f.state.id,
        expectedGeneration: 1,
      }),
    )
    expect(await full('full')).toMatchObject({ status: 403 })
    expect(JSON.stringify((await full('permitted')).body)).not.toContain(REVIEW_PRIVATE_AMOUNT)
  })
  it('fingerprint409·누락422·다른mode/조직/format ID404·unknown/duplicate query400을 거부한다', async () => {
    await ready()
    expect(await full('full')).toMatchObject({ status: 200 })
    expect(
      await call('readReport', reportPath('portfolio', f.frozen.id, 'full', 'f'.repeat(64))),
    ).toMatchObject({ status: 409, body: { code: 'FINGERPRINT_CHANGED' } })
    expect(
      await call('readReport', `${base}/portfolio/${f.frozen.id}?dataMode=demo`),
    ).toMatchObject({ status: 422 })
    expect(
      await call('readReport', reportPath().replace('dataMode=demo', 'dataMode=customer')),
    ).toMatchObject({ status: 404 })
    expect(await call('readReport', reportPath(), { organizationId: SECOND_ORG_ID })).toMatchObject(
      { status: 404 },
    )
    expect(await call('readReport', reportPath(), { reportKind: 'decision' })).toMatchObject({
      status: 404,
    })
    for (const q of [
      'dataMode=demo&unknown=1',
      'dataMode=demo&dataMode=demo',
      'dataMode=demo&sort=cost_desc',
      'dataMode=demo&periodStart=2026-01-01',
      'dataMode=demo&limit=101',
    ])
      expect(await call('list', `${base}?${q}`)).toMatchObject({ status: 400 })
  })
  it('반환 위치는 같은 조직·기간·선택이며 external/다른조직/경로변조를 거부한다', async () => {
    await ready()
    for (const path of [
      'https://other.test/a',
      '//other.test',
      `/enterprise/${SECOND_ORG_ID}/reviews`,
      `/enterprise/${ORG_ID}/reviews/../services`,
    ])
      expect(
        await call('readReport', reportPath() + `&returnPath=${encodeURIComponent(path)}`),
      ).toMatchObject({ status: 422 })
    const period = { ...f.period, end: '2027-09-01T00:00:00Z' }
    expect(
      await call(
        'readReport',
        reportPath() + `&returnPeriod=${encodeURIComponent(JSON.stringify(period))}`,
      ),
    ).toMatchObject({ status: 422 })
  })
  it('고정 이후 새 portfolio head를 만들어도 과거 보고 금액·fingerprint를 교체하지 않는다', async () => {
    await ready()
    const original = f.frozen.document
    await f.investments.revisePortfolio(f.context, {
      scope: f.scope,
      entityId: f.portfolio.identity.id,
      expectedRevisionId: f.portfolio.revision.id,
      expectedGeneration: 1,
      fields: { ...f.portfolio.revision, name: '새 편집 이름' },
    })
    const report = await full()
    expect(report.status, JSON.stringify(report.body)).toBe(200)
    expect((report.body as EnterpriseReviewReport).document).toEqual(original)
    const page = await call('list', `${base}?dataMode=demo&targetKind=portfolio`)
    expect((page.body as EnterpriseReviewPage).items[0]?.status).toBe('revision_changed')
  })
  it('검색 문자를 SQL로 해석하지 않고 기간·target 종류 필터만 현재 범위에 적용한다', async () => {
    await ready()
    expect(
      await call('list', `${base}?dataMode=demo&search=${encodeURIComponent("' OR 1=1 --")}`),
    ).toMatchObject({ status: 200, body: { items: [] } })
    expect(
      await call(
        'list',
        `${base}?dataMode=demo&targetKind=portfolio&periodStart=2026-01-01T00%3A00%3A00Z&periodEnd=2026-02-01T00%3A00%3A00Z&timeZone=UTC`,
      ),
    ).toMatchObject({ status: 200, body: { items: [] } })
    const page = await call('list', `${base}?dataMode=demo&targetKind=decision_case`)
    expect(page.status).toBe(200)
    expect(
      (page.body as EnterpriseReviewPage).items.every((i) => i.targetKind === 'decision_case'),
    ).toBe(true)
  })
  it('HTML print는 escaped 고정 자료이며 PDF adapter가 없거나 HTML bytes면 PDF 완료를 허용하지 않는다', async () => {
    await ready()
    const response = await f.routes.printableReport(f.request(reportPath()), {
      params: Promise.resolve({
        organizationId: ORG_ID,
        reportKind: 'portfolio',
        runId: f.frozen.id,
      }),
    })
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('text/html')
    expect(await response.text()).toContain('고정 실행')
    const input = {
      scope: f.scope,
      kind: 'portfolio' as const,
      runId: f.frozen.id,
      expectedFingerprint: f.frozen.document.fingerprint,
      projection: 'full' as const,
    }
    await expect(
      new ExportPortfolioReview(f.dependencies).pdf(f.context, input),
    ).rejects.toMatchObject({ code: 'UNSUPPORTED_SCHEMA_VERSION' })
    await expect(
      new ExportPortfolioReview({
        ...f.dependencies,
        pdfRenderer: {
          render: async () => ({
            mimeType: 'application/pdf' as const,
            bytes: new TextEncoder().encode('<html>print</html>'),
          }),
        },
      }).pdf(f.context, input),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  })
  it('customer mode 합성 fixture도 같은 실제 DB·허용 출력이며 실고객 실현 효과로 승격하지 않는다', async () => {
    await ready('customer')
    const report = await full()
    expect(report.status, JSON.stringify(report.body)).toBe(200)
    expect(report.body).toMatchObject({
      scope: { dataMode: 'customer' },
      syntheticDependency: true,
    })
    expect((report.body as EnterpriseReviewReport).document).toEqual(f.frozen.document)
  })
  it('TC3·Economic1도 실제 고정 typed 실행·hash를 그대로 읽고 GET으로 업무행을 바꾸지 않는다', async () => {
    await ready()
    const fixed = await seedReviewFixedEngines(f)
    const before = await snapshot()
    for (const [kind, record, fingerprint] of [
      ['tca', fixed.tca, fixed.tca.document.fingerprint],
      ['economic', fixed.economic, fixed.economic.payloadHash],
    ] as const) {
      const read = await call(
        'readReport',
        `${base}/${kind}/${record.id}?dataMode=demo&expectedFingerprint=${fingerprint}&projection=full`,
        { reportKind: kind, runId: record.id },
      )
      expect(read.status, JSON.stringify(read.body)).toBe(200)
      const report = read.body as EnterpriseReviewReport
      expect(report.document).toEqual(record.document)
      expect(report.fixed).toMatchObject({
        kind,
        runId: record.id,
        fingerprint,
        format: record.document.format,
        version: record.document.version,
        inputHash:
          kind === 'economic' ? fixed.economic.document.inputHash : fixed.tca.document.inputHash,
        resultHash: record.document.resultHash,
      })
      expect(report.fixed.fingerprintBasis).toBe(
        kind === 'economic' ? 'revision_payload_hash' : 'document_fingerprint',
      )
      expect(report.syntheticDependency).toBe(true)
      expect(report.engineRefs).toEqual([report.fixed])
      const csv = await call(
        'exportCsv',
        `${base}/${kind}/${record.id}/csv?dataMode=demo&expectedFingerprint=${fingerprint}&projection=full`,
        { reportKind: kind, runId: record.id },
      )
      expect(csv.status).toBe(200)
      expect(String(csv.body)).toContain(fingerprint)
      expect(
        await call(
          'readReport',
          `${base}/${kind}/${record.id}?dataMode=customer&expectedFingerprint=${fingerprint}`,
          { reportKind: kind, runId: record.id },
        ),
      ).toMatchObject({ status: 404 })
    }
    const listed = await call('list', `${base}?dataMode=demo&targetKind=business_service`)
    expect(listed.status, JSON.stringify(listed.body)).toBe(200)
    expect((listed.body as EnterpriseReviewPage).items.map((row) => row.report?.kind)).toEqual(
      expect.arrayContaining(['tca', 'economic']),
    )
    expect(await snapshot()).toEqual(before)
  }, 60000)
  it('TC3·Economic1의 원천 read/internal_report 권리 회수는 비용·ROI·차액을 함께 가린다', async () => {
    await ready()
    const fixed = await seedReviewFixedEngines(f)
    await rightsChange({ internal_report: 'denied' })
    for (const [kind, record, fingerprint] of [
      ['tca', fixed.tca, fixed.tca.document.fingerprint],
      ['economic', fixed.economic, fixed.economic.payloadHash],
    ] as const) {
      const url = `${base}/${kind}/${record.id}?dataMode=demo&expectedFingerprint=${fingerprint}`
      const params = { reportKind: kind, runId: record.id }
      const permitted = await call('readReport', url, params)
      expect(permitted.status, JSON.stringify(permitted.body)).toBe(200)
      expect(permitted.body).toMatchObject({
        document: null,
        outputPolicy: { projection: 'restricted' },
      })
      expect(JSON.stringify(permitted.body)).not.toContain(REVIEW_PRIVATE_AMOUNT)
      expect(await call('readReport', `${url}&projection=full`, params)).toMatchObject({
        status: 403,
      })
      const csv = await call(
        'exportCsv',
        `${base}/${kind}/${record.id}/csv?dataMode=demo&expectedFingerprint=${fingerprint}&projection=restricted`,
        params,
      )
      expect(csv.status).toBe(200)
      expect(String(csv.body)).not.toContain(REVIEW_PRIVATE_AMOUNT)
    }
  }, 60000)
  it('제한 이름 검색·PDF 렌더 중 역할 회수도 문서나 원금 canary를 복원하지 못한다', async () => {
    await ready()
    const original = (await full()).body as EnterpriseReviewReport
    await f.database.client.query(
      "update memberships set roles=array['viewer']::text[] where organization_id=$1 and user_id=$2",
      [ORG_ID, USER_ID],
    )
    const search = await call(
      'list',
      `${base}?dataMode=demo&targetKind=portfolio&search=${encodeURIComponent(f.portfolio.revision.name)}`,
    )
    expect(search.status).toBe(200)
    expect((search.body as EnterpriseReviewPage).items).toEqual([])
    await f.database.client.query(
      "update memberships set roles=array['admin']::text[] where organization_id=$1 and user_id=$2",
      [ORG_ID, USER_ID],
    )
    // 이 renderer는 권한 회수의 타이밍만 대체한다. 실제 PDF bytes 완성 증거가 아니다.
    await expect(
      new ExportPortfolioReview({
        ...f.dependencies,
        pdfRenderer: {
          render: async () => {
            await f.database.client.query(
              "update memberships set roles=array['viewer']::text[] where organization_id=$1 and user_id=$2",
              [ORG_ID, USER_ID],
            )
            return {
              mimeType: 'application/pdf' as const,
              bytes: new TextEncoder().encode('%PDF-timing-test-only'),
            }
          },
        },
      }).pdf(f.context, {
        scope: f.scope,
        kind: 'portfolio',
        runId: f.frozen.id,
        expectedFingerprint: f.frozen.document.fingerprint,
        projection: 'full',
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    expect(original.document).not.toBeNull()
  })
  it.each(['selected', 'deferred', 'validation_requested'] as const)(
    '현재 선택 기록 %s를 GET에서 파생하고 사건을 추가하지 않는다',
    async (disposition) => {
      await ready()
      await f.investments.decide(f.context, {
        scope: f.scope,
        portfolioId: f.portfolio.identity.id,
        evaluationRunId: f.frozen.id,
        fingerprint: f.frozen.document.fingerprint,
        reason: '실고객 성과가 아닌 합성 검토 상태 시험',
        expectedCurrentDecisionId: null,
        disposition,
        followUpConditions: disposition === 'selected' ? [] : ['합성 자료 재검토'],
      })
      const before = await snapshot()
      const result = await call(
        'list',
        `${base}?dataMode=demo&targetKind=portfolio&status=${disposition}`,
      )
      expect(result.status, JSON.stringify(result.body)).toBe(200)
      expect((result.body as EnterpriseReviewPage).items).toMatchObject([
        { status: disposition, fixed: { runId: f.frozen.id } },
      ])
      expect(await snapshot()).toEqual(before)
    },
  )
  it('자원·계약의 현재 head를 draft로 읽으며 역할 제한 계약 이름과 검색은 노출하지 않는다', async () => {
    await ready()
    const resource = await f.investments.reviseResource(f.context, {
      scope: f.scope,
      fields: {
        name: '합성 자원 목록',
        lifecycle: 'planned',
        kind: 'gpu',
        period: f.period,
        unit: 'gpu_hour',
        populationId: 'review-cohort',
        capacity: null,
        currency: 'KRW',
        costLines: [],
      },
    })
    const contract = await seedReviewContractFixture(f)
    const before = await snapshot()
    for (const [kind, created] of [
      ['resource_pool', resource],
      ['commercial_contract', contract],
    ] as const) {
      const result = await call('list', `${base}?dataMode=demo&targetKind=${kind}`)
      expect(result.status, JSON.stringify(result.body)).toBe(200)
      expect((result.body as EnterpriseReviewPage).items).toMatchObject([
        {
          targetId: created.identity.id,
          revisionId: created.revision.id,
          status: 'draft',
          fixed: null,
          syntheticDependency: true,
        },
      ])
    }
    expect(await snapshot()).toEqual(before)
    await f.database.client.query(
      "update memberships set roles=array['viewer']::text[] where organization_id=$1 and user_id=$2",
      [ORG_ID, USER_ID],
    )
    const masked = await call('list', `${base}?dataMode=demo&targetKind=commercial_contract`)
    expect(masked.status, JSON.stringify(masked.body)).toBe(200)
    expect((masked.body as EnterpriseReviewPage).items).toMatchObject([
      { status: 'restricted', name: '접근이 제한된 항목' },
    ])
    const search = await call(
      'list',
      `${base}?dataMode=demo&targetKind=commercial_contract&search=${encodeURIComponent(contract.revision.name)}`,
    )
    expect((search.body as EnterpriseReviewPage).items).toEqual([])
  })
  it('신규 process만 회수해도 허용 read/internal_report의 과거 고정 금액은 보존한다', async () => {
    await ready()
    const before = (await full()).body as EnterpriseReviewReport
    await rightsChange({ process: 'denied' })
    const result = await full()
    expect(result.status, JSON.stringify(result.body)).toBe(200)
    expect((result.body as EnterpriseReviewReport).document).toEqual(before.document)
    expect((result.body as EnterpriseReviewReport).fixed).toEqual(before.fixed)
  })
  it('기존 public synthetic 선언 계약은 실제 공개 capture로 승격하지 않고 합성으로 읽는다', async () => {
    await ready()
    const created = await f.investments.reviseContract(f.context, {
      scope: f.scope,
      fields: {
        name: '명시 선언 가정',
        counterparty: '가상 공급자',
        status: 'hypothesis',
        currency: 'KRW',
        effectivePeriod: f.period,
        publicPriceReleaseId: null,
        executedAt: null,
        renewalNoticeAt: null,
        renewalNoticeTimeZone: null,
        termination: 'unknown',
        recognitionPolicyRevisionId: null,
        paymentEvents: [],
        evidence: [
          {
            scope: 'public',
            dataType: 'synthetic_fixture',
            revisionId: 'declared-review-assumption-v1',
            applicabilityRevisionId: 'declared-review-target-v1',
          },
        ],
      },
    })
    const before = await snapshot()
    const result = await call('list', `${base}?dataMode=demo&targetKind=commercial_contract`)
    expect(result.status, JSON.stringify(result.body)).toBe(200)
    expect((result.body as EnterpriseReviewPage).items).toMatchObject([
      { targetId: created.identity.id, syntheticDependency: true, status: 'draft', fixed: null },
    ])
    expect(await snapshot()).toEqual(before)
  })
  it('renderer 중 source 권리가 만료되면 시작 시각의 허락으로 PDF bytes를 반환하지 않는다', async () => {
    await ready()
    const expiresAt = new Date(f.context.now.getTime() + 1000).toISOString()
    const rights = fixedEvidenceRevision({
      ...f.rights,
      id: randomUUID(),
      parentRevisionId: f.rights.id,
      revisionNo: 2,
      validUntil: expiresAt,
    })
    await f.writeUnitOfWork.writeSnapshot((tx) =>
      tx.evidence.saveRightsRevision(f.evidenceContext, {
        revision: rights,
        expectedRevisionId: f.rights.id,
        expectedGeneration: 1,
      }),
    )
    let at = f.context.now
    await expect(
      new ExportPortfolioReview({
        ...f.dependencies,
        authorizationNow: () => at,
        pdfRenderer: {
          render: async () => {
            at = new Date(expiresAt)
            return {
              mimeType: 'application/pdf' as const,
              bytes: new TextEncoder().encode('%PDF-timing-test-only'),
            }
          },
        },
      }).pdf(f.context, {
        scope: f.scope,
        kind: 'portfolio',
        runId: f.frozen.id,
        expectedFingerprint: f.frozen.document.fingerprint,
        projection: 'full',
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })
})
