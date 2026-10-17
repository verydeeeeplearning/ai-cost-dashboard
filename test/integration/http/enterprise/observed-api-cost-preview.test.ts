import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createPresentationFixture } from '../../../support/enterprise-presentation'
import { callRoute } from '../../../support/http'
import { USER_ID } from '../../../support/platform-db'
import { createPublicEconomicReferenceRoutes } from '@/infrastructure/http/routes/enterprise-public-economic-references-api'
import { createPublicEconomicBootstrapRoutes } from '@/infrastructure/http/routes/enterprise-public-economic-bootstrap-api'
import { PublishedPublicEconomicRegistry } from '@/infrastructure/enterprise/published-public-economic-registry'
import { DrizzlePublishedPublicEconomicBindingReader } from '@/infrastructure/db/repositories/published-public-economic-binding-reader'
import { ReadPublicEconomicAccess } from '@/application/enterprise/use-cases/read-public-economic-access'
import { createEnterpriseEvidenceRoutes } from '@/infrastructure/http/routes/enterprise-evidence-api'

describe('고정 공개 가격을 실제 업무의 조건부 API 비용으로 소비', () => {
  let f: Awaited<ReturnType<typeof createPresentationFixture>>
  beforeAll(async () => {
    f = await createPresentationFixture()
  })
  afterAll(async () => {
    await f?.database.close()
  })
  it('일반·캐시·TTL·배치를 계산하고 같은 범위의 조회는 쓰기를 만들지 않는다', async () => {
    const requestNow = () => new Date(),
      clock = { now: () => requestNow().toISOString() }
    await f.database.client.query(
      "insert into platform_roles(user_id,role,source) values($1,'price_publisher','environment')",
      [USER_ID],
    )
    const observationDeps = { ...f.observationDeps, requestNow }
    const prepared = await callRoute(
      createPublicEconomicBootstrapRoutes({
        ...observationDeps,
        evidence: {
          uow: { run: observationDeps.unitOfWork.run.bind(observationDeps.unitOfWork) },
          clock,
          ids: f.deps.ids,
          hasher: f.deps.hasher,
        },
      }).prepare,
      f.request(
        `/api/organizations/${f.input.organizationId}/enterprise/public-economic-references/prepare`,
        'POST',
        { dataMode: 'demo' },
      ),
      { organizationId: f.input.organizationId },
    )
    expect(prepared.status, JSON.stringify(prepared.body)).toBe(201)
    const reader = new PublishedPublicEconomicRegistry(
      new DrizzlePublishedPublicEconomicBindingReader(f.database.db),
    )
    const routes = createPublicEconomicReferenceRoutes({
      ...f.deps,
      requestNow,
      reader,
      access: new ReadPublicEconomicAccess(f.deps.unitOfWork),
      clock,
    })
    const ref = (suffix: string) => ({
      kind: 'api_price' as const,
      revisionId: 'claude-api-2026-10-16',
      itemId: `claude-haiku-4-5:${suffix}`,
    })
    const body = {
      dataMode: 'demo',
      service: {
        entityId: f.input.services[0]!.entityId,
        revisionId: f.input.services[0]!.revisionId,
      },
      period: f.dataset.planningPeriod,
      requests: '2000',
      inputTokensPerRequest: '3000',
      outputTokensPerRequest: '500',
      policy: 'observed_snapshot/1',
      billing: { cacheReadShare: '0', cacheWriteShare: '0', batchShare: '0' },
      prices: {
        input: ref('input_token:standard'),
        output: ref('output_token:standard'),
        cache: null,
        batch: null,
      },
    }
    const path = `/api/organizations/${f.input.organizationId}/enterprise/public-economic-references/api-cost-preview`,
      params = { organizationId: f.input.organizationId }
    const count = async () =>
      (await f.database.client.query<{ n: number }>('select count(*)::int n from audit_events'))
        .rows[0]!.n
    const before = await count()
    const plain = await callRoute(routes.apiCostPreview, f.request(path, 'POST', body), params)
    expect(plain.status, JSON.stringify(plain.body)).toBe(200)
    expect(plain.body).toMatchObject({
      cost: { status: 'calculated', value: { amount: '11', currency: 'USD' } },
      volume: { input: '6000000', output: '1000000' },
      persisted: false,
      actualCallExecuted: false,
      policy: 'observed_snapshot/1',
    })
    expect(plain.headers.get('cache-control')).toContain('no-store')
    const cacheBody = {
      ...body,
      requests: '1000',
      inputTokensPerRequest: '10000',
      outputTokensPerRequest: '1000',
      billing: { cacheReadShare: '0.6', cacheWriteShare: '0.1', batchShare: '0' },
      prices: {
        ...body.prices,
        cache: {
          read: ref('cache_read:standard'),
          write: ref('cache_write:standard:ttl300'),
          ttlSeconds: 300,
        },
      },
    }
    const cache = await callRoute(routes.apiCostPreview, f.request(path, 'POST', cacheBody), params)
    expect(cache.status, JSON.stringify(cache.body)).toBe(200)
    expect(cache.body).toMatchObject({
      cost: { status: 'calculated', value: { amount: '9.85', currency: 'USD' } },
    })
    const hour = await callRoute(
      routes.apiCostPreview,
      f.request(path, 'POST', {
        ...cacheBody,
        prices: {
          ...cacheBody.prices,
          cache: {
            ...cacheBody.prices.cache,
            write: ref('cache_write:standard:ttl3600'),
            ttlSeconds: 3600,
          },
        },
      }),
      params,
    )
    expect(hour.body).toMatchObject({
      cost: { status: 'calculated', value: { amount: '10.6', currency: 'USD' } },
    })
    const batch = await callRoute(
      routes.apiCostPreview,
      f.request(path, 'POST', {
        ...cacheBody,
        billing: { cacheReadShare: '0', cacheWriteShare: '0', batchShare: '1' },
        prices: {
          ...body.prices,
          batch: { input: ref('input_token:batch'), output: ref('output_token:batch') },
        },
      }),
      params,
    )
    expect(batch.body).toMatchObject({
      cost: { status: 'calculated', value: { amount: '7.5', currency: 'USD' } },
    })
    const replay = await callRoute(routes.apiCostPreview, f.request(path, 'POST', body), params)
    expect((replay.body as { fingerprint: string }).fingerprint).toBe(
      (plain.body as { fingerprint: string }).fingerprint,
    )
    const invalid = await callRoute(
      routes.apiCostPreview,
      f.request(path, 'POST', {
        ...cacheBody,
        billing: { ...cacheBody.billing, cacheWriteShare: '0.5' },
      }),
      params,
    )
    expect(invalid.status).toBe(422)
    const cross = await callRoute(
      routes.apiCostPreview,
      f.request(path, 'POST', {
        ...body,
        prices: {
          ...body.prices,
          output: {
            ...ref('output_token:standard'),
            itemId: 'claude-sonnet-4-6:output_token:standard',
          },
        },
      }),
      params,
    )
    expect(cross.status).toBeGreaterThanOrEqual(400)
    expect(await count()).toBe(before)
    const sourceRevisionId = (plain.body as { metadata: { sourceRevisionId: string }[] })
      .metadata[0]!.sourceRevisionId
    const current = await f.deps.unitOfWork.readSnapshot(async (tx) => {
      const control = await tx.evidence.getSourceControl({ scope: 'public' }, sourceRevisionId)
      return tx.evidence.getRightsRevision({ scope: 'public' }, control!.currentRightsRevisionId!)
    })
    const access = new ReadPublicEconomicAccess(f.deps.unitOfWork)
    let reads = 0
    const raceRoutes = createPublicEconomicReferenceRoutes({
      ...f.deps,
      requestNow,
      reader,
      clock,
      access: {
        readCurrent: async (reference) => {
          const stale = await access.readCurrent(reference)
          if (++reads === 8) {
            const revoked = await callRoute(
              createEnterpriseEvidenceRoutes({ ...f.evidenceDeps, requestNow, clock })
                .evidenceReviewRights,
              f.request(`/api/enterprise/evidence/sources/${sourceRevisionId}/rights`, 'POST', {
                context: { scope: 'public' },
                expected: { revisionId: current!.id, generation: current!.revisionNo },
                review: {
                  evidenceLocation: current!.evidenceLocation,
                  permissions: { ...current!.permissions, process: 'denied' },
                  validFrom: null,
                  validUntil: null,
                  attribution: current!.attribution,
                  restrictions: [],
                },
              }),
              { sourceRevisionId },
            )
            expect(revoked.status, JSON.stringify(revoked.body)).toBe(201)
          }
          return stale
        },
      },
    })
    const raced = await callRoute(raceRoutes.apiCostPreview, f.request(path, 'POST', body), params)
    expect(reads).toBe(8)
    expect(raced).toMatchObject({ status: 403, body: { code: 'EVIDENCE_ACCESS_REVOKED' } })
    expect(
      await callRoute(routes.apiCostPreview, f.request(path, 'POST', body), params),
    ).toMatchObject({ status: 403, body: { code: 'EVIDENCE_ACCESS_REVOKED' } })
    expect(await count()).toBe(before + 1)
  }, 120000)
})
