import { createHash, randomUUID } from 'node:crypto'
import { afterEach, describe, expect, it } from 'vitest'
import { createEnterpriseReviewShareRoutes } from '@/infrastructure/http/routes/enterprise-review-shares-api'
import { createEnterpriseReviewExportRoutes } from '@/infrastructure/http/routes/enterprise-review-exports-api'
import { DrizzleEnterpriseReviewExportUnitOfWork } from '@/infrastructure/db/enterprise-review-export-unit-of-work'
import { ChromiumEnterpriseReviewPdfRenderer } from '@/infrastructure/enterprise/enterprise-review-pdf'
import type { EnterpriseReviewExportReceipt } from '@/application/enterprise/ports/enterprise-review-export'
import type { EnterpriseReviewShare } from '@/application/enterprise/ports/enterprise-review-share'
import {
  createEnterpriseReviewFixture,
  REVIEW_PRIVATE_AMOUNT,
} from '../../../support/enterprise-reviews'
import { fixedEvidenceRevision } from '../../../support/enterprise-evidence'
import { callRoute } from '../../../support/http'
import { ORG_ID, SECOND_ORG_ID, SECOND_USER_ID } from '../../../support/platform-db'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseReviewExportUnitOfWork } from '@/application/enterprise/ports/enterprise-review-export'
import { createPgliteBackup, restoreBackup, decryptBackup } from '@/infrastructure/db/backup'
import { DrizzleEnterpriseReviewShareRepository } from '@/infrastructure/db/repositories/enterprise-review-share-repository'
import { canonicalJson } from '@/application/mappers/canonical-json'
let f: Awaited<ReturnType<typeof createEnterpriseReviewFixture>>
afterEach(async () => f?.database.close())
const base = () => `/api/organizations/${ORG_ID}/enterprise/review-shares`
async function ready() {
  f = await createEnterpriseReviewFixture('demo')
  const unitOfWork = new DrizzleEnterpriseReviewExportUnitOfWork(f.database.db)
  const deps = {
    ...f.dependencies,
    unitOfWork,
    exportWriterEnabled: true,
    pdfRenderer: new ChromiumEnterpriseReviewPdfRenderer(),
    artifactHasher: {
      sha256Bytes: async (b: Uint8Array) => createHash('sha256').update(b).digest('hex'),
    },
    idempotency: { ...f.dependencies.idempotency, unitOfWork },
  }
  const exports = createEnterpriseReviewExportRoutes(deps)
  const made = await callRoute(
    exports.create,
    f.request(
      `/api/organizations/${ORG_ID}/enterprise/review-exports`,
      'POST',
      {
        dataMode: 'demo',
        logicalCommandId: randomUUID(),
        kind: 'portfolio',
        runId: f.frozen.id,
        expectedFingerprint: f.frozen.document.fingerprint,
        projection: 'full',
        artifactFormat: 'csv',
      },
      randomUUID(),
    ),
    { organizationId: ORG_ID },
  )
  expect(made.status, JSON.stringify(made.body)).toBe(201)
  return {
    deps,
    routes: createEnterpriseReviewShareRoutes(deps),
    receipt: made.body as EnterpriseReviewExportReceipt,
  }
}
function command(r: EnterpriseReviewExportReceipt) {
  return {
    dataMode: 'demo',
    logicalCommandId: randomUUID(),
    exportId: r.id,
    expectedContentHash: r.contentHash,
  }
}
function create(
  routes: ReturnType<typeof createEnterpriseReviewShareRoutes>,
  body: ReturnType<typeof command>,
  key = randomUUID(),
) {
  return callRoute(routes.create, f.request(base(), 'POST', body, key), { organizationId: ORG_ID })
}
function read(
  routes: ReturnType<typeof createEnterpriseReviewShareRoutes>,
  id: string,
  download = false,
  org = ORG_ID,
  query = 'dataMode=demo',
) {
  return (download ? routes.download : routes.read)(
    f.request(`${base().replace(ORG_ID, org)}/${id}${download ? '/download' : ''}?${query}`),
    { params: Promise.resolve({ organizationId: org, shareId: id }) },
  )
}
function revoke(
  routes: ReturnType<typeof createEnterpriseReviewShareRoutes>,
  id: string,
  logicalCommandId: string = randomUUID(),
  key = randomUUID(),
) {
  return callRoute(
    routes.revoke,
    f.request(`${base()}/${id}/revoke`, 'POST', { dataMode: 'demo', logicalCommandId }, key),
    { organizationId: ORG_ID, shareId: id },
  )
}
async function counts() {
  return (
    await f.database.client.query(
      "select (select count(*) from enterprise_review_shares) shares,(select count(*) from enterprise_review_share_events) events,(select count(*) from audit_events where action in ('enterprise.review_export_shared','enterprise.review_export_share_revoked')) audits",
    )
  ).rows[0]
}
describe('현재 인증만 사용한 로컬 출력 참조와 불변 취소', () => {
  it('정식 저장 출력만 참조하며 GET·반복 명령은 권한 grant나 새 사건을 만들지 않는다', async () => {
    const { routes, receipt } = await ready(),
      body = command(receipt),
      key = randomUUID(),
      made = await create(routes, body, key),
      share = made.body as EnterpriseReviewShare
    expect(made.status, JSON.stringify(made.body)).toBe(201)
    expect(await counts()).toEqual({ shares: 1, events: 1, audits: 1 })
    expect((await create(routes, body, key)).body).toEqual(share)
    expect((await create(routes, body)).body).toEqual(share)
    const before = await counts(),
      response = await read(routes, share.id, true)
    expect(response.status).toBe(200)
    const bytes = new Uint8Array(await response.arrayBuffer())
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(receipt.contentHash)
    expect(new TextDecoder().decode(bytes)).toContain(REVIEW_PRIVATE_AMOUNT)
    expect(await counts()).toEqual(before)
    expect((await read(routes, share.id)).headers.get('cache-control')).toBe('private, no-store')
  })
  it('취소는 단일 불변 사건이며 재전송 뒤에도 원래 receipt·파일·평가는 그대로다', async () => {
    const { routes, receipt } = await ready(),
      made = await create(routes, command(receipt)),
      share = made.body as EnterpriseReviewShare
    const before = (
      await f.database.client.query(
        'select r.payload,a.artifact_base64 from enterprise_review_export_receipts r join enterprise_review_export_artifacts a on a.receipt_id=r.id',
      )
    ).rows
    const logical = randomUUID(),
      key = randomUUID(),
      cancel = await revoke(routes, share.id, logical, key)
    expect(cancel.status, JSON.stringify(cancel.body)).toBe(200)
    expect((cancel.body as EnterpriseReviewShare).revokedAt).not.toBeNull()
    expect((await revoke(routes, share.id, logical, key)).body).toEqual(cancel.body)
    expect((await revoke(routes, share.id)).body).toEqual(cancel.body)
    expect((await read(routes, share.id, true)).status).toBe(404)
    expect(await counts()).toEqual({ shares: 1, events: 2, audits: 2 })
    expect(
      (
        await f.database.client.query(
          'select r.payload,a.artifact_base64 from enterprise_review_export_receipts r join enterprise_review_export_artifacts a on a.receipt_id=r.id',
        )
      ).rows,
    ).toEqual(before)
  })
  it('원천 권리 회수와 역할 회수는 URL을 알아도 금액과 성공 replay를 차단한다', async () => {
    const { routes, receipt } = await ready(),
      body = command(receipt),
      key = randomUUID(),
      share = (await create(routes, body, key)).body as EnterpriseReviewShare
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
    const denied = await read(routes, share.id, true)
    expect(denied.status).toBe(403)
    expect(await denied.text()).not.toContain(REVIEW_PRIVATE_AMOUNT)
    expect((await create(routes, body, key)).status).toBe(403)
    expect((await revoke(routes, share.id)).status).toBe(200)
    await f.database.client.exec(
      `update memberships set status='removed', removed_at=now() where organization_id='${ORG_ID}'`,
    )
    expect((await read(routes, share.id)).status).toBe(404)
  })
  it('다른 조직·mode·중복 query·위조 hash·외부 수신처·추가 필드를 거부한다', async () => {
    const { routes, receipt } = await ready(),
      share = (await create(routes, command(receipt))).body as EnterpriseReviewShare
    expect((await read(routes, share.id, true, SECOND_ORG_ID)).status).toBe(404)
    expect((await read(routes, share.id, true, ORG_ID, 'dataMode=customer')).status).toBe(404)
    expect((await read(routes, share.id, true, ORG_ID, 'dataMode=demo&dataMode=demo')).status).toBe(
      400,
    )
    expect(
      (await create(routes, { ...command(receipt), expectedContentHash: '0'.repeat(64) })).status,
    ).toBe(409)
    const extra = await callRoute(
      routes.create,
      f.request(
        base(),
        'POST',
        { ...command(receipt), email: 'synthetic@example.test' },
        randomUUID(),
      ),
      { organizationId: ORG_ID },
    )
    expect(extra.status).toBe(400)
    expect(await counts()).toEqual({ shares: 1, events: 1, audits: 1 })
  })
  it('다른 현재 사용자·익명·비활성 writer·취소된 생성 replay를 거부하며 미완료 명령은 사건0이다', async () => {
    const { deps, routes, receipt } = await ready(),
      body = command(receipt),
      key = randomUUID(),
      made = await create(routes, body, key),
      share = made.body as EnterpriseReviewShare
    const other = createEnterpriseReviewShareRoutes({
      ...deps,
      currentActor: {
        current: async () => ({
          kind: 'user' as const,
          userId: SECOND_USER_ID,
          verifiedEmail: 'member@example.com',
          memberships: [],
          platformRoles: [],
        }),
      },
    })
    expect((await revoke(other, share.id)).status).toBe(403)
    const anon = createEnterpriseReviewShareRoutes({
      ...deps,
      currentActor: { current: async () => ({ kind: 'anonymous' as const }) },
    })
    expect((await create(anon, command(receipt))).status).toBe(401)
    expect((await read(anon, share.id, true)).status).toBe(401)
    const disabled = createEnterpriseReviewShareRoutes({ ...deps, exportWriterEnabled: false })
    expect((await create(disabled, command(receipt))).status).toBe(422)
    expect((await read(disabled, share.id, true)).status).toBe(200)
    expect((await create(routes, { ...command(receipt), exportId: randomUUID() })).status).toBe(404)
    expect((await read(routes, randomUUID())).status).toBe(404)
    expect((await revoke(routes, randomUUID())).status).toBe(404)
    expect((await revoke(routes, share.id, share.logicalCommandId)).status).toBe(409)
    expect(await counts()).toEqual({ shares: 1, events: 1, audits: 1 })
    await revoke(routes, share.id)
    expect((await create(routes, body, key)).status).toBe(404)
    expect((await read(routes, share.id)).status).toBe(200)
    expect(await counts()).toEqual({ shares: 1, events: 2, audits: 2 })
  })
  it('같은 등록 감사의 실패는 생성과 취소를 원자 rollback하고 같은 key 재시도를 허용한다', async () => {
    const { deps, routes, receipt } = await ready()
    const failed: EnterpriseReviewExportUnitOfWork = {
      ...deps.unitOfWork,
      readSnapshot: (work) => deps.unitOfWork.readSnapshot(work),
      writeSnapshot: (work) =>
        deps.unitOfWork.writeSnapshot((tx) =>
          work({
            ...tx,
            audit: {
              ...tx.audit,
              append: async () => {
                throw new PlatformError('INTEGRITY_VIOLATION')
              },
            },
          }),
        ),
      run: (work) =>
        deps.unitOfWork.run((tx) =>
          work({
            ...tx,
            audit: {
              ...tx.audit,
              append: async () => {
                throw new PlatformError('INTEGRITY_VIOLATION')
              },
            },
          }),
        ),
    }
    const fail = createEnterpriseReviewShareRoutes({
      ...deps,
      unitOfWork: failed,
      idempotency: { ...deps.idempotency, unitOfWork: failed },
    })
    const body = command(receipt),
      key = randomUUID()
    expect((await create(fail, body, key)).status).toBe(500)
    expect(await counts()).toEqual({ shares: 0, events: 0, audits: 0 })
    const share = (await create(routes, body, key)).body as EnterpriseReviewShare,
      logical = randomUUID(),
      cancelKey = randomUUID()
    expect((await revoke(fail, share.id, logical, cancelKey)).status).toBe(500)
    expect(await counts()).toEqual({ shares: 1, events: 1, audits: 1 })
    expect((await read(routes, share.id, true)).status).toBe(200)
    expect((await revoke(routes, share.id, logical, cancelKey)).status).toBe(200)
    expect(await counts()).toEqual({ shares: 1, events: 2, audits: 2 })
  })
  it('참조와 취소 사건을 실제 암호화 restore로 대사한다', async () => {
    const { routes, receipt } = await ready(),
      share = (await create(routes, command(receipt))).body as EnterpriseReviewShare
    await revoke(routes, share.id)
    const archive = await createPgliteBackup(f.database.client, 'synthetic-local-review-share')
    expect(await restoreBackup(archive, 'synthetic-local-review-share')).toEqual(
      decryptBackup(archive, 'synthetic-local-review-share').snapshot,
    )
  }, 120000)
  it('독립 fixture의 자기일치 미등록필드 손상을 strict restore가 거부한다', async () => {
    const { routes, receipt } = await ready(),
      share = (await create(routes, command(receipt))).body as EnterpriseReviewShare
    await revoke(routes, share.id)
    const row = (
      await f.database.client.query<{ payload: object }>(
        'select payload from enterprise_review_shares where id=$1',
        [share.id],
      )
    ).rows[0]
    if (!row) throw new Error('격리 참조 원본이 필요합니다.')
    const bad = { ...row.payload, unregisteredField: '합성 변조' },
      hash = createHash('sha256').update(canonicalJson(bad)).digest('hex')
    await f.database.client.exec(
      'alter table enterprise_review_shares disable trigger review_shares_immutable',
    )
    try {
      await f.database.client.query(
        'update enterprise_review_shares set payload=$1::jsonb,payload_hash=$2 where id=$3',
        [JSON.stringify(bad), hash, share.id],
      )
    } finally {
      await f.database.client.exec(
        'alter table enterprise_review_shares enable trigger review_shares_immutable',
      )
    }
    await expect(
      restoreBackup(
        await createPgliteBackup(f.database.client, 'synthetic-local-review-share'),
        'synthetic-local-review-share',
      ),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    await expect(
      new DrizzleEnterpriseReviewShareRepository(f.database.db).insert(share, {
        ...f.scope,
        id: randomUUID(),
        shareId: share.id,
        actorUserId: share.createdBy,
        logicalCommandId: share.logicalCommandId,
        commandHash: share.commandHash,
        action: 'created',
        occurredAt: share.createdAt,
      }),
    ).rejects.toThrow('쓰기 transaction')
  }, 120000)
})
