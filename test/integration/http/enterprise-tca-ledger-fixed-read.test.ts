import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createEnterpriseTcaLedgerRoutes } from '@/infrastructure/http/routes/enterprise-tca-ledgers-api'
import type { EnterpriseTcaApiDependencies } from '@/infrastructure/http/routes/enterprise-tca-api'
import type { RouteHandler } from '@/infrastructure/http/route'
import { parsePlatformConfig } from '@/infrastructure/config/platform-config'
import { DrizzleIdempotencyStore } from '@/infrastructure/db/repositories/idempotency-store'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { ReviewEnterpriseSourceRights } from '@/application/enterprise/use-cases/review-source-rights'
import { computeTcaRevisionHash } from '@/infrastructure/persistence/tca-ledger-schema'
import { projectSupportCharge } from '@/application/tca/project-support-charge'
import type { SupportChargePolicyRevision } from '@/domain/tca/support-charge-revision'
import { enterpriseRevisionHash } from '@/application/enterprise/revision-hash'
import { createEnterpriseLineageFixedRecords } from '../../support/enterprise-lineage-fixed-records'
import { EVIDENCE_TIME, evidenceRights } from '../../support/enterprise-evidence'
import { ORG_ID, SECOND_ORG_ID } from '../../support/platform-db'

describe('고정 TC에서 identity를 모르는 원장 revision의 권한 있는 상세 조회', () => {
  let f: Awaited<ReturnType<typeof createEnterpriseLineageFixedRecords>>
  let old: Awaited<ReturnType<typeof f.saveRecords>>
  let deps: EnterpriseTcaApiDependencies
  beforeEach(async () => {
    f = await createEnterpriseLineageFixedRecords()
    old = await f.saveRecords(true)
    const config = parsePlatformConfig({
      DATABASE_URL: 'postgresql://postgres@localhost:5433/postgres?sslmode=disable',
      NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_fixture',
      CLERK_SECRET_KEY: 'sk_test_fixture',
    })
    if (!config.ok) throw new Error('합성 설정 오류')
    deps = {
      config: config.config,
      requestId: randomUUID,
      now: () => 0,
      requestNow: () => new Date(EVIDENCE_TIME),
      log: () => {},
      currentActor: { current: async () => f.actor },
      unitOfWork: f.uow,
      currentAccess: f.currentAccess,
      hasher: f.deps.hasher,
      ids: f.deps.ids,
      capabilities: enterpriseCapabilities({ tca: true }),
      idempotency: {
        unitOfWork: f.uow,
        store: new DrizzleIdempotencyStore(f.database.db),
        hasher: f.deps.hasher,
      },
    }
  }, 60000)
  afterEach(async () => f?.database.close())
  async function read(
    query = `dataMode=demo&expectedLedgerHash=${old.ledger.payloadHash}`,
    org = ORG_ID,
    revisionId = old.ledger.id,
  ) {
    const route = (createEnterpriseTcaLedgerRoutes(deps) as unknown as Record<string, RouteHandler>)
      .tcaLedgerReadFixed
    expect(route, '고정 revision만으로 원장 identity를 서버에서 해석하는 실제 handler').toBeTypeOf(
      'function',
    )
    if (!route) throw new Error('고정 revision handler 누락')
    return route(
      new Request(
        `https://example.test/api/organizations/${org}/enterprise/tca-ledger-revisions/${revisionId}?${query}`,
      ),
      {
        params: Promise.resolve({ organizationId: org, revisionId }),
      },
    )
  }
  async function rights(process: 'allowed' | 'denied', read: 'allowed' | 'denied') {
    const control = await f.uow.readSnapshot((tx) =>
      tx.evidence.getSourceControl({ ...f.scope, scope: 'organization' }, f.source.id),
    )
    if (!control?.currentRightsRevisionId) throw new Error('고정 source 권리 누락')
    return new ReviewEnterpriseSourceRights(f.deps).execute(
      f.actor,
      f.context,
      f.source.id,
      { ...evidenceRights, permissions: { ...evidenceRights.permissions, process, read } },
      { revisionId: control.currentRightsRevisionId, generation: control.rightsGeneration },
    )
  }
  async function counts() {
    return (
      await f.database.client.query<{
        ledgers: number
        evaluations: number
        audits: number
        keys: number
      }>(`select
      (select count(*)::int from tca_ledger_revisions) as ledgers,
      (select count(*)::int from tca_evaluations) as evaluations,
      (select count(*)::int from audit_events) as audits,
      (select count(*)::int from idempotency_keys) as keys`)
    ).rows[0]!
  }
  it('고정 hash로 identity를 찾고 최신 head가 바뀌어도 과거 상세를 그대로 돌려주며 GET은 쓰지 않는다', async () => {
    const nextValue = {
      ...old.ledger,
      id: randomUUID(),
      parentRevisionId: old.ledger.id,
      revisionNo: 2,
      createdAt: '2026-10-08T00:00:00Z',
    }
    const next = { ...nextValue, payloadHash: computeTcaRevisionHash(nextValue) }
    await f.uow.writeSnapshot(async (tx) =>
      expect(
        await tx.costLedgers.saveLedgerRevision(f.scope, {
          revision: next,
          expectedRevisionId: old.ledger.id,
          expectedGeneration: 1,
        }),
      ).toBe(true),
    )
    const before = await counts()
    const result = await read()
    expect(result.status).toBe(200)
    expect(result.headers.get('cache-control')).toBe('private, no-store')
    const view = await result.json()
    expect(view).toMatchObject({
      ledgerId: old.ledger.entityId,
      generation: 2,
      revision: { id: old.ledger.id, payloadHash: old.ledger.payloadHash },
      boundary: { id: old.boundary.id, payloadHash: old.boundary.payloadHash },
    })
    expect(view.revision.lines[0]).toMatchObject({
      id: old.line.id,
      payloadHash: old.line.payloadHash,
      assumptions: old.line.assumptions,
      ownerRole: old.line.ownerRole,
    })
    expect(await counts()).toEqual(before)
  })
  it('wrong hash·중복 query·조직·mode를 거부하고 source process 회수는 과거 read에 소급하지 않는다', async () => {
    expect((await read(`dataMode=demo&expectedLedgerHash=${'0'.repeat(64)}`)).status).toBe(409)
    expect(
      (await read(`dataMode=demo&dataMode=demo&expectedLedgerHash=${old.ledger.payloadHash}`))
        .status,
    ).toBe(400)
    expect(
      (await read(`dataMode=customer&expectedLedgerHash=${old.ledger.payloadHash}`)).status,
    ).toBe(404)
    expect((await read(undefined, SECOND_ORG_ID)).status).toBe(404)
    await rights('denied', 'allowed')
    expect((await read()).status).toBe(200)
    await rights('denied', 'denied')
    const denied = await read()
    expect(denied.status).toBe(403)
    expect(JSON.stringify(await denied.json())).not.toContain(old.ledger.entityId)
  })
  it('첫 snapshot 뒤 read 권리가 회수되면 fresh revalidation이 상세 응답을 차단한다', async () => {
    let calls = 0
    deps = {
      ...deps,
      currentAccess: {
        requireReadAccess: async (request) => {
          const actor = await f.currentAccess.requireReadAccess(request)
          if (++calls === 1) await rights('allowed', 'denied')
          return actor
        },
      },
    }
    const before = await counts()
    const denied = await read()
    expect(denied.status).toBe(403)
    expect(JSON.stringify(await denied.json())).not.toContain(old.line.ownerRole)
    const after = await counts()
    expect(after.ledgers).toBe(before.ledgers)
    expect(after.evaluations).toBe(before.evaluations)
    expect(after.keys).toBe(before.keys)
  })
  it('지원료 행만 남은 원장도 간접 원천의 현재 read 회수 뒤 신규·기존 상세 조회를 차단한다', async () => {
    const value: SupportChargePolicyRevision = {
      ...f.scope,
      id: randomUUID(),
      entityId: randomUUID(),
      revisionNo: 1,
      parentRevisionId: null,
      schemaVersion: 1,
      payloadHash: '0'.repeat(64),
      createdBy: old.ledger.createdBy,
      createdAt: old.ledger.createdAt,
      boundaryRevisionId: old.boundary.id,
      name: '합성 간접 원천 지원료',
      policy: {
        version: 1,
        kind: 'fixed',
        currency: 'KRW',
        amount: '500000',
        rateBasis: 'declared_assumption',
        minimumAmount: null,
        maximumAmount: null,
      },
      evidence: [],
      assumptions: ['실제 고객 계약이 아닌 고정 합성 지원료'],
    }
    const policy = { ...value, payloadHash: await enterpriseRevisionHash(value, f.deps.hasher) }
    const proof = await projectSupportCharge(
      {
        boundary: old.boundary,
        ledger: old.ledger,
        policy,
        baseLineRevisionIds: [],
        dependencies: [],
        metadata: {
          calculationId: randomUUID(),
          lineId: randomUUID(),
          entityId: randomUUID(),
          economicEventId: randomUUID(),
          createdBy: old.ledger.createdBy,
          createdAt: old.ledger.createdAt,
          cashDate: null,
        },
      },
      f.deps.hasher,
    )
    const nextValue = {
      ...old.ledger,
      id: randomUUID(),
      revisionNo: 2,
      parentRevisionId: old.ledger.id,
      lines: [proof.line],
    }
    const next = { ...nextValue, payloadHash: computeTcaRevisionHash(nextValue) }
    await f.uow.writeSnapshot(async (tx) => {
      if (!tx.supportCharges) throw new Error('production support port 누락')
      await tx.supportCharges.insertPolicy({
        ...f.scope,
        id: policy.entityId,
        currentRevisionId: null,
        generation: 0,
        createdAt: policy.createdAt,
        updatedAt: policy.createdAt,
        createdBy: policy.createdBy,
      })
      expect(
        await tx.supportCharges.savePolicyRevision({
          revision: policy,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }),
      ).toBe(true)
      await tx.supportCharges.insertCalculation(proof.calculation, proof.line)
      await tx.costLedgers.insertCostLineRevision(proof.line)
      expect(
        await tx.costLedgers.saveLedgerRevision(f.scope, {
          revision: next,
          expectedRevisionId: old.ledger.id,
          expectedGeneration: 1,
        }),
      ).toBe(true)
    })
    const query = `dataMode=demo&expectedLedgerHash=${next.payloadHash}`
    expect((await read(query, ORG_ID, next.id)).status).toBe(200)
    await rights('allowed', 'denied')
    const denied = await read(query, ORG_ID, next.id)
    expect(denied.status).toBe(403)
    expect(JSON.stringify(await denied.json())).not.toContain(proof.line.entityId)
    const known = createEnterpriseTcaLedgerRoutes(deps).tcaLedgerRead
    expect(
      (
        await known(
          new Request(
            `https://example.test/api/organizations/${ORG_ID}/enterprise/tca-ledgers/${next.entityId}?dataMode=demo&revisionId=${next.id}`,
          ),
          { params: Promise.resolve({ organizationId: ORG_ID, ledgerId: next.entityId }) },
        )
      ).status,
    ).toBe(403)
    expect(
      (await f.uow.readSnapshot((tx) => tx.costLedgers.getLedgerRevision(f.scope, next.id)))
        ?.payloadHash,
    ).toBe(next.payloadHash)
  })
})
