import { enterpriseTestArtifactDirectory } from '../../../support/enterprise-test-storage'
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { afterEach, describe, expect, it } from 'vitest'
import { createEnterpriseReviewExportRoutes } from '@/infrastructure/http/routes/enterprise-review-exports-api'
import { DrizzleEnterpriseReviewExportUnitOfWork } from '@/infrastructure/db/enterprise-review-export-unit-of-work'
import { ChromiumEnterpriseReviewPdfRenderer } from '@/infrastructure/enterprise/enterprise-review-pdf'
import type {
  EnterpriseReviewExportReceipt,
  EnterpriseReviewExportUnitOfWork,
} from '@/application/enterprise/ports/enterprise-review-export'
import {
  createEnterpriseReviewFixture,
  REVIEW_PRIVATE_AMOUNT,
} from '../../../support/enterprise-reviews'
import { fixedEvidenceRevision } from '../../../support/enterprise-evidence'
import { callRoute } from '../../../support/http'
import { ORG_ID, SECOND_ORG_ID } from '../../../support/platform-db'
let f: Awaited<ReturnType<typeof createEnterpriseReviewFixture>>
afterEach(async () => f?.database.close())
async function ready() {
  f = await createEnterpriseReviewFixture('demo')
  const unitOfWork = new DrizzleEnterpriseReviewExportUnitOfWork(f.database.db)
  const deps = {
    ...f.dependencies,
    unitOfWork,
    exportWriterEnabled: true,
    pdfRenderer: new ChromiumEnterpriseReviewPdfRenderer(),
    artifactHasher: {
      sha256Bytes: async (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex'),
    },
    idempotency: { ...f.dependencies.idempotency, unitOfWork },
  }
  return { deps, routes: createEnterpriseReviewExportRoutes(deps) }
}
const path = () => `/api/organizations/${ORG_ID}/enterprise/review-exports`
function body(overrides: object = {}) {
  return {
    dataMode: 'demo',
    logicalCommandId: randomUUID(),
    kind: 'portfolio',
    runId: f.frozen.id,
    expectedFingerprint: f.frozen.document.fingerprint,
    projection: 'full',
    artifactFormat: 'csv',
    returnPath: '/enterprise/synthetic-server/screens/reviews',
    ...overrides,
  }
}
async function revoked() {
  const rights = fixedEvidenceRevision({
    ...f.rights,
    id: randomUUID(),
    parentRevisionId: f.rights.id,
    revisionNo: 2,
    permissions: { ...f.rights.permissions, internal_report: 'denied' as const },
  })
  await f.writeUnitOfWork.writeSnapshot((tx) =>
    tx.evidence.saveRightsRevision(f.evidenceContext, {
      revision: rights,
      expectedRevisionId: f.rights.id,
      expectedGeneration: 1,
    }),
  )
}
async function counts() {
  return (
    await f.database.client.query(
      "select (select count(*) from enterprise_review_export_receipts) receipts,(select count(*) from enterprise_review_export_artifacts) artifacts,(select count(*) from audit_events where action='enterprise.evaluation_exported') audits",
    )
  ).rows[0]
}
async function create(
  routes: ReturnType<typeof createEnterpriseReviewExportRoutes>,
  command = body(),
  key = randomUUID(),
) {
  return callRoute(routes.create, f.request(path(), 'POST', command, key), {
    organizationId: ORG_ID,
  })
}
async function download(
  routes: ReturnType<typeof createEnterpriseReviewExportRoutes>,
  id: string,
  organizationId = ORG_ID,
  query = 'dataMode=demo',
) {
  return routes.download(
    f.request(
      `/api/organizations/${organizationId}/enterprise/review-exports/${id}/download?${query}`,
    ),
    { params: Promise.resolve({ organizationId, exportId: id }) },
  )
}
describe('영속 고정 출력 HTTP·감사·멱등과 현재 권리', () => {
  it('CSV를 원자 저장하고 같은 key/다른key의 같은 logical command는 한 파일과 감사만 남긴다', async () => {
    const { routes } = await ready(),
      command = body(),
      key = randomUUID(),
      first = await create(routes, command, key)
    expect(first.status, JSON.stringify(first.body)).toBe(201)
    const r = first.body as EnterpriseReviewExportReceipt
    expect(await counts()).toEqual({ receipts: 1, artifacts: 1, audits: 1 })
    expect((await create(routes, command, key)).body).toEqual(r)
    expect((await create(routes, command, randomUUID())).body).toEqual(r)
    expect(
      (await create(routes, { ...command, projection: 'restricted' }, randomUUID())).status,
    ).toBe(409)
    const before = await counts(),
      one = await download(routes, r.id),
      bytes = new Uint8Array(await one.arrayBuffer()),
      two = await download(routes, r.id)
    expect(one.status).toBe(200)
    expect(two.status).toBe(200)
    expect(new Uint8Array(await two.arrayBuffer())).toEqual(bytes)
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(r.contentHash)
    expect(one.headers.get('cache-control')).toBe('private, no-store')
    expect(one.headers.get('x-fixed-fingerprint')).toBe(r.fixed.fingerprint)
    expect(new TextDecoder().decode(bytes)).toContain(REVIEW_PRIVATE_AMOUNT)
    expect(await counts()).toEqual(before)
    const metadata = await callRoute(
      routes.receiptRead,
      f.request(`${path()}/${r.id}?dataMode=demo`),
      { organizationId: ORG_ID, exportId: r.id },
    )
    expect(metadata.body).toEqual(r)
    expect(JSON.stringify(metadata.body)).not.toContain(REVIEW_PRIVATE_AMOUNT)
  })
  it('현재 권리 회수 뒤 기존 receipt·bytes는 불변이나 GET/download와 성공 replay는403이다', async () => {
    const { routes } = await ready(),
      command = body(),
      key = randomUUID(),
      first = await create(routes, command, key),
      r = first.body as EnterpriseReviewExportReceipt
    expect(first.status).toBe(201)
    const saved = await f.database.client.query(
      'select r.payload,r.payload_hash,a.artifact_base64 from enterprise_review_export_receipts r join enterprise_review_export_artifacts a on a.receipt_id=r.id',
    )
    await revoked()
    expect((await download(routes, r.id)).status).toBe(403)
    expect((await create(routes, command, key)).status).toBe(403)
    expect((await create(routes, { ...command, logicalCommandId: randomUUID() })).status).toBe(403)
    expect(
      (
        await f.database.client.query(
          'select r.payload,r.payload_hash,a.artifact_base64 from enterprise_review_export_receipts r join enterprise_review_export_artifacts a on a.receipt_id=r.id',
        )
      ).rows,
    ).toEqual(saved.rows)
    expect(await counts()).toEqual({ receipts: 1, artifacts: 1, audits: 1 })
  })
  it('restricted는 금액 원문 없이 저장하며 writer를 꺼도 기존 고정 reader/download는 유지한다', async () => {
    const { deps, routes } = await ready()
    await revoked()
    const made = await create(routes, body({ projection: 'restricted' })),
      r = made.body as EnterpriseReviewExportReceipt
    expect(made.status, JSON.stringify(made.body)).toBe(201)
    const readOnly = createEnterpriseReviewExportRoutes({ ...deps, exportWriterEnabled: false })
    expect((await create(readOnly, body())).status).toBe(422)
    const file = await download(readOnly, r.id)
    expect(file.status).toBe(200)
    expect(await file.text()).not.toContain(REVIEW_PRIVATE_AMOUNT)
    expect(r.outputPolicy.projection).toBe('restricted')
    expect(await counts()).toEqual({ receipts: 1, artifacts: 1, audits: 1 })
  })
  it('실제 Chromium PDF를 한 번 저장한 뒤 renderer 없이 동일 bytes/hash로 재방문 다운로드한다', async () => {
    const { deps, routes } = await ready(),
      command = body({ artifactFormat: 'pdf' }),
      made = await create(routes, command),
      r = made.body as EnterpriseReviewExportReceipt
    expect(made.status, JSON.stringify(made.body)).toBe(201)
    const after = createEnterpriseReviewExportRoutes({
      ...deps,
      pdfRenderer: {
        render: async () => {
          throw new Error('재방문 렌더링 금지')
        },
      },
    })
    expect((await create(after, command)).body).toEqual(r)
    const file = await download(after, r.id),
      bytes = new Uint8Array(await file.arrayBuffer())
    expect(file.status).toBe(200)
    expect(file.headers.get('content-type')).toBe('application/pdf')
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-')
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(r.contentHash)
    expect(new Uint8Array(await (await download(after, r.id)).arrayBuffer())).toEqual(bytes)
    const evidencePath = enterpriseTestArtifactDirectory('review-exports-api')
    await mkdir(evidencePath, { recursive: true })
    await writeFile(`${evidencePath}/stored-review.pdf`, bytes)
    await writeFile(
      `${evidencePath}/stored-receipt.json`,
      JSON.stringify(
        {
          receipt: r,
          proof: 'actual Chromium → production UoW stored bytes → renderer absent HTTP download',
          data: 'synthetic demo',
          bytes: bytes.length,
          sha256: createHash('sha256').update(bytes).digest('hex'),
        },
        null,
        2,
      ) + '\n',
    )
  }, 60000)
  it('렌더링 뒤 권리 회수와 size 초과·abort는 receipt/artifact/완료 감사0을 유지한다', async () => {
    const { deps } = await ready()
    const routes = createEnterpriseReviewExportRoutes({
      ...deps,
      pdfRenderer: {
        render: async () => {
          await revoked()
          return {
            mimeType: 'application/pdf' as const,
            bytes: new TextEncoder().encode('%PDF-합성 반례'),
          }
        },
      },
    })
    expect((await create(routes, body({ artifactFormat: 'pdf' }))).status).toBe(403)
    const large = createEnterpriseReviewExportRoutes({
      ...deps,
      pdfRenderer: {
        render: async () => {
          const bytes = new Uint8Array(10 * 1024 * 1024 + 1)
          bytes.set(new TextEncoder().encode('%PDF-'))
          return { mimeType: 'application/pdf' as const, bytes }
        },
      },
    })
    expect(
      (await create(large, body({ artifactFormat: 'pdf', projection: 'restricted' }))).status,
    ).toBe(413)
    const abort = new AbortController()
    abort.abort()
    const request = new Request(f.request(path(), 'POST', body({ projection: 'restricted' })), {
      signal: abort.signal,
    })
    expect(
      (await routes.create(request, { params: Promise.resolve({ organizationId: ORG_ID }) }))
        .status,
    ).toBeGreaterThanOrEqual(400)
    expect(await counts()).toEqual({ receipts: 0, artifacts: 0, audits: 0 })
  })
  it('실제 tx.audit 실패500은 receipt·artifact·성공 멱등을 rollback하며 같은key 재시도가 성공한다', async () => {
    const { deps, routes } = await ready(),
      original = deps.unitOfWork
    const broken: EnterpriseReviewExportUnitOfWork = {
      readSnapshot: original.readSnapshot.bind(original),
      writeSnapshot: (work) =>
        original.writeSnapshot((tx) =>
          work({
            ...tx,
            audit: {
              append: async () => {
                throw new Error('합성 감사 거부')
              },
            },
          }),
        ),
      run: (work) =>
        original.writeSnapshot((tx) =>
          work({
            ...tx,
            audit: {
              append: async () => {
                throw new Error('합성 감사 거부')
              },
            },
          }),
        ),
    }
    const fail = createEnterpriseReviewExportRoutes({
        ...deps,
        unitOfWork: broken,
        idempotency: { ...deps.idempotency, unitOfWork: broken },
      }),
      command = body(),
      key = randomUUID()
    expect((await create(fail, command, key)).status).toBe(500)
    expect(await counts()).toEqual({ receipts: 0, artifacts: 0, audits: 0 })
    expect((await create(routes, command, key)).status).toBe(201)
  })
  it('다른org/mode와 중복·미등록 query·추가 body·잘못된 fingerprint·복귀 path를 거부한다', async () => {
    const { routes } = await ready(),
      made = await create(routes),
      r = made.body as EnterpriseReviewExportReceipt
    for (const [org, query, status] of [
      [SECOND_ORG_ID, 'dataMode=demo', 404],
      [ORG_ID, 'dataMode=customer', 404],
      [ORG_ID, 'dataMode=demo&dataMode=demo', 400],
      [ORG_ID, 'dataMode=demo&amount=1', 400],
    ] as const) {
      const response = await download(routes, r.id, org, query)
      expect(response.status).toBe(status)
      expect(await response.text()).not.toContain(REVIEW_PRIVATE_AMOUNT)
    }
    expect((await create(routes, body({ amount: '913725' }))).status).toBe(400)
    expect((await create(routes, body({ expectedFingerprint: '0'.repeat(64) }))).status).toBe(409)
    expect(
      (await create(routes, body({ returnPath: 'https://outside.test/collect' }))).status,
    ).toBe(422)
    expect((await create(routes, body({ projection: 'permitted' }))).status).toBe(422)
    expect(await counts()).toEqual({ receipts: 1, artifacts: 1, audits: 1 })
  })
})
