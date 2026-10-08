import { beforeAll, afterAll, describe, it, expect } from 'vitest'
import { randomUUID } from 'node:crypto'
import { createBillingProductionFixture } from '../../support/billing-production'
import { CompareBillingScope } from '@/application/enterprise/use-cases/compare-billing-scope'
import { DrizzleUnitOfWork } from '@/infrastructure/db/unit-of-work'
import { ConfirmBillingImport } from '@/application/platform/use-cases/billing/confirm-billing-import'
import { PlatformError } from '@/application/platform/platform-errors'
import { createBillingProductionRoutes } from '@/infrastructure/http/routes/enterprise-billing-scope-api'
import { sql } from 'drizzle-orm'
describe('실제 청구 admission·매핑·제한 비용 비교 HTTP', () => {
  let f: Awaited<ReturnType<typeof createBillingProductionFixture>>
  let preview: Awaited<ReturnType<typeof f.commands.preview>>
  let mapping: Awaited<ReturnType<typeof f.commands.save>>
  const base = 'http://localhost/api/organizations/'
  beforeAll(async () => {
    f = await createBillingProductionFixture()
  }, 180000)
  afterAll(async () => f?.database.close())
  const request = (path: string, body?: unknown, key = randomUUID()) =>
    new Request(
      `${base}${f.scope.organizationId}/enterprise/${path}`,
      body === undefined
        ? {}
        : {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              'Idempotency-Key': key,
              authorization: 'Bearer mock-local-billing',
              origin: 'http://localhost',
            },
            body: JSON.stringify(body),
          },
    )
  const ctx = (params: Record<string, string> = {}) => ({
    params: Promise.resolve({ organizationId: f.scope.organizationId, ...params }),
  })
  it('서버 고정 CSV preview와 native E02 원문/권리/admission을 같은 DB에 저장한다', async () => {
    const response = await f.routes.demoImport(
      request('billing-demo-imports', { fixtureId: 'B-CASH-BASE' }),
      ctx(),
    )
    expect(response.status).toBe(201)
    preview = await response.json()
    expect(preview.admission.origin).toBe('bundled_synthetic_fixture')
    expect(preview.admission.syntheticDependency).toBe(true)
    expect(preview.admission.rawBytesHash).toBe(preview.import.fileHash)
    const stored = await f.deps.unitOfWork.readSnapshot((tx) =>
      tx.billingMappings.admission(f.scope, preview.admission.id),
    )
    expect(stored).toEqual(preview.admission)
  })
  it('클라이언트 금액·mode·CSV·synthetic 표시는 strict 입력에서 거부한다', async () => {
    for (const poison of [
      { amount: '1' },
      { dataMode: 'customer' },
      { syntheticDependency: false },
      { csv: 'customer data' },
    ]) {
      const response = await f.routes.demoImport(
        request('billing-demo-imports', { fixtureId: 'B-CASH-BASE', ...poison }),
        ctx(),
      )
      expect(response.status).toBe(400)
    }
  })
  it('매핑은 실제 고정 원장/서비스/정의/비용행/hash를 저장하고 확정 청구를 비교한다', async () => {
    const response = await f.routes.createMapping(
      request('billing-scope-mappings', f.fields([preview.admission.id])),
      ctx(),
    )
    expect(response.status).toBe(201)
    mapping = await response.json()
    await f.confirmation.execute(f.context, preview.import.id, {
      fileHash: preview.import.fileHash,
      expectedCurrentImportIds: [],
    })
    const result = await f.routes.comparison(
      request(
        `billing-scope-comparisons?dataMode=demo&mappingRevisionId=${mapping.revision.id}&join=cost_only`,
      ),
      ctx(),
    )
    expect(result.status).toBe(200)
    expect(result.headers.get('cache-control')).toBe('private, no-store')
    const body = await result.json()
    expect(body.costComparison).toMatchObject({
      status: 'calculated',
      actual: '25',
      wholeTca: false,
    })
    expect(body.saving).toBeNull()
    expect(body.realizedRoi.status).toBe('unknown')
    expect(body.lineage.sources[0].parser.normalizedHash).toBe(
      preview.admission.parser.normalizedHash,
    )
  })
  it('재방문 고정 mapping과 fingerprint 일치를 확인하고 오래된 fingerprint를 거부한다', async () => {
    const response = await f.routes.readMapping(
      request(
        `billing-scope-mappings/${mapping.mappingId}?dataMode=demo&revisionId=${mapping.revision.id}`,
      ),
      ctx({ mappingId: mapping.mappingId }),
    )
    expect(response.status).toBe(200)
    expect((await response.json()).revision).toEqual(mapping.revision)
    const compare = new CompareBillingScope(f.deps),
      selection = {
        ...f.scope,
        serviceId: mapping.revision.serviceId,
        provider: mapping.revision.provider,
        externalAccountId: mapping.revision.externalAccountId,
        costKind: mapping.revision.costKind,
        period: mapping.revision.period,
        mappingRevisionId: mapping.revision.id,
        join: 'cost_only' as const,
      }
    const first = await compare.execute(f.context, selection)
    expect(await compare.execute(f.context, selection, first.dataFingerprint)).toEqual(first)
    await expect(compare.execute(f.context, selection, '0'.repeat(64))).rejects.toMatchObject({
      code: 'REVISION_CONFLICT',
    })
  })
  it('다른 mode/조직과 중복query를 거부한다', async () => {
    const response = await f.routes.readMapping(
      request(`billing-scope-mappings/${mapping.mappingId}?dataMode=customer`),
      ctx({ mappingId: mapping.mappingId }),
    )
    expect(response.status).toBe(404)
    const dup = await f.routes.comparison(
      request(
        `billing-scope-comparisons?dataMode=demo&dataMode=demo&mappingRevisionId=${mapping.revision.id}&join=cost_only`,
      ),
      ctx(),
    )
    expect(dup.status).toBe(400)
  })
  it('현재 mapping에 포함되지 않은 새 admission을 암묵적으로 매핑하지 않는다', async () => {
    const corrected = await f.commands.preview(
      f.context,
      f.scope.organizationId,
      'B-CASH-CORRECTED',
    )
    await new ConfirmBillingImport(new DrizzleUnitOfWork(f.database.db)).execute(
      f.context,
      corrected.import.id,
      {
        fileHash: corrected.import.fileHash,
        expectedCurrentImportIds: [preview.import.id],
        replace: true,
      },
    )
    const response = await f.routes.comparison(
      request(
        `billing-scope-comparisons?dataMode=demo&mappingRevisionId=${mapping.revision.id}&join=cost_only`,
      ),
      ctx(),
    )
    expect((await response.json()).costComparison).toMatchObject({
      status: 'unknown',
      reasonCode: 'BILLING_MAPPING_MISSING',
    })
  })
  it('default-off writer는 저장 전 422를 반환한다', async () => {
    const old = f.deps.capabilities
    expect(old.billing_scope).toBe(true)
    const disabled = new (
      await import('@/application/enterprise/use-cases/billing-production')
    ).BillingProduction({ ...f.deps, capabilities: { ...old, billing_scope: false } })
    await expect(
      disabled.preview(f.context, f.scope.organizationId, 'B-CASH-BASE'),
    ).rejects.toBeInstanceOf(PlatformError)
  })
  it('동일 UUID 재시도는 같은 admission을 반환하고 commit 직후 자격회수 시 응답을 숨긴다', async () => {
    const key = randomUUID(),
      body = { fixtureId: 'B-CASH-BASE' },
      first = await f.routes.demoImport(request('billing-demo-imports', body, key), ctx()),
      second = await f.routes.demoImport(request('billing-demo-imports', body, key), ctx())
    expect(first.status).toBe(201)
    expect(second.status).toBe(201)
    expect(await second.json()).toEqual(await first.json())
    const original = f.deps.unitOfWork,
      wrapped = {
        readSnapshot: original.readSnapshot.bind(original),
        revalidateReadAccess: original.revalidateReadAccess.bind(original),
        run: async <T>(work: Parameters<typeof original.run<T>>[0]) => {
          const result = await original.run(work)
          await f.database.db.execute(
            sql`update memberships set status='removed',removed_at=${f.context.now} where organization_id=${f.scope.organizationId} and user_id=${f.context.actor.userId}`,
          )
          return result
        },
      },
      routes = createBillingProductionRoutes({
        ...f.deps,
        unitOfWork: wrapped,
        currentActor: { current: async () => f.context.actor },
        config: {
          database: {
            url: 'postgresql://fixture.invalid/local',
            host: 'fixture.invalid',
            poolMax: 1,
            unpooledUrl: null,
          },
          auth: { publishableKey: 'pk_mock', secretKey: 'sk_mock', webhookSigningSecret: null },
          required: [],
          platformAdminEmails: [],
        },
        requestNow: () => f.context.now,
        requestId: randomUUID,
        now: () => 0,
        log: () => {},
        idempotency: {
          store: new (
            await import('@/infrastructure/db/repositories/idempotency-store')
          ).DrizzleIdempotencyStore(f.database.db),
          unitOfWork: wrapped,
          hasher: f.deps.hasher,
        },
      })
    try {
      const hidden = await routes.demoImport(
        request('billing-demo-imports', { fixtureId: 'B-CASH-PARTIAL' }),
        ctx(),
      )
      expect(hidden.status).toBe(404)
      expect(await hidden.json()).not.toHaveProperty('admission')
    } finally {
      await f.database.db.execute(
        sql`update memberships set status='active',removed_at=null where organization_id=${f.scope.organizationId} and user_id=${f.context.actor.userId}`,
      )
    }
  })
})
