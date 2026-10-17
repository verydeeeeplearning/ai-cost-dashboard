import { afterAll, beforeAll, expect, it } from 'vitest'
import { createPresentationFixture } from '../../../support/enterprise-presentation'
import { callRoute } from '../../../support/http'
import { USER_ID } from '../../../support/platform-db'
import { createPublicEconomicBootstrapRoutes } from '@/infrastructure/http/routes/enterprise-public-economic-bootstrap-api'
import { createPublicEconomicReferenceRoutes } from '@/infrastructure/http/routes/enterprise-public-economic-references-api'
import { PublishedPublicEconomicRegistry } from '@/infrastructure/enterprise/published-public-economic-registry'
import { DrizzlePublishedPublicEconomicBindingReader } from '@/infrastructure/db/repositories/published-public-economic-binding-reader'
import { ReadPublicEconomicAccess } from '@/application/enterprise/use-cases/read-public-economic-access'
import { createEnterpriseEvidenceRoutes } from '@/infrastructure/http/routes/enterprise-evidence-api'
import type { PublicEconomicInputReader } from '@/application/enterprise/ports/public-economic-references'

let f: Awaited<ReturnType<typeof createPresentationFixture>>
beforeAll(async () => {
  f = await createPresentationFixture()
})
afterAll(async () => {
  await f?.database.close()
})

it('정상 HTTP가 공개 출처·업무 권한을 확인하고 피크 GPU의 인스턴스 시간 비용을 계산합니다', async () => {
  const requestNow = () => new Date(),
    clock = { now: () => requestNow().toISOString() }
  await f.database.client.query(
    "insert into platform_roles(user_id,role,source) values($1,'price_publisher','environment')",
    [USER_ID],
  )
  const observations = { ...f.observationDeps, requestNow }
  const capture = createPublicEconomicBootstrapRoutes({
    ...observations,
    evidence: {
      uow: { run: observations.unitOfWork.run.bind(observations.unitOfWork) },
      clock,
      ids: f.deps.ids,
      hasher: f.deps.hasher,
    },
  })
  const registry = new PublishedPublicEconomicRegistry(
    new DrizzlePublishedPublicEconomicBindingReader(f.database.db),
  )
  const routes = createPublicEconomicReferenceRoutes({
    ...f.deps,
    requestNow,
    reader: registry,
    access: new ReadPublicEconomicAccess(f.deps.unitOfWork),
    clock,
  })
  const params = { organizationId: f.input.organizationId }
  const base = `/api/organizations/${params.organizationId}/enterprise/public-economic-references`
  const service = f.input.services.find((s) => s.key === 'U02')!
  const body = {
    dataMode: 'demo',
    service: { entityId: service.entityId, revisionId: service.revisionId },
    period: {
      start: '2026-10-01T00:00:00+09:00',
      end: '2026-11-01T00:00:00+09:00',
      timeZone: 'Asia/Seoul',
    },
    policy: 'observed_snapshot/1',
    benchmarkReference: {
      kind: 'benchmark',
      revisionId: 'inferencex-2026-09-29',
      itemId: '["minimaxm3","h100","vllm","fp8","none",false,"fixed",8192,1024,"2026-06-15"]',
    },
    priceReference: {
      kind: 'gpu_price',
      revisionId: 'aws-ec2-price-list-tokyo-20261009203134',
      itemId: 'p5.48xlarge:linux:on_demand',
    },
    priceConditions: {
      provider: 'AWS',
      channel: 'aws_ec2',
      region: 'ap-northeast-1',
      instanceType: 'p5.48xlarge',
      pricingCondition: 'on_demand',
    },
    workload: {
      model: 'minimaxm3',
      hardwareId: 'h100',
      framework: 'vllm',
      precision: 'fp8',
      inputTokens: '8192',
      outputTokens: '1024',
    },
    operatingPoint: { userTokensPerSecond: '50.23541', concurrency: 16 },
    requests: '200000',
    hours: '744',
    utilization: '0.65',
    headroomFactor: '1.2',
    peakWindow: { requests: '1800', seconds: '60' },
  }
  const post = (value: object) =>
    callRoute(routes.gpuCostPreview, f.request(base + '/gpu-cost-preview', 'POST', value), params)
  expect((await post(body)).status).toBeGreaterThanOrEqual(400)
  expect(
    await callRoute(
      capture.prepare,
      f.request(base + '/prepare', 'POST', { dataMode: 'demo' }),
      params,
    ),
  ).toMatchObject({ status: 201 })
  const unrelated = await registry.readFixed({
    ...body.benchmarkReference,
    kind: 'benchmark',
    itemId: '["minimaxm3","h100","vllm","fp8","mtp",false,"fixed",8192,1024,"2026-06-13"]',
  })
  expect(unrelated?.sourceRevisionId).toBeNull()
  const result = await post(body)
  expect(result).toMatchObject({
    status: 200,
    body: {
      cost: { status: 'calculated', value: { amount: '3890227.2', currency: 'USD' } },
      profile: { instanceCount: '76', billedHoursPerInstance: '744', gpusPerInstance: 8 },
      quantity: '56544',
      unit: 'instance_hour',
      capacity: { provisionedGpus: '608', throughputTokenBasis: 'input_plus_output' },
      persisted: false,
      actualCallExecuted: false,
    },
  })
  expect(result.headers.get('cache-control')).toBe('private, no-store')
  const wrongDimension: PublicEconomicInputReader = {
    list: () => registry.list(),
    listFixedItems: (r) => registry.listFixedItems(r),
    readFixed: (r) => registry.readFixed(r),
    readInput: async (r) => {
      const value = await registry.readInput(r)
      return value?.kind === 'gpu_price'
        ? { ...value, price: { ...value.price, dimension: 'input_token' } }
        : value
    },
  }
  const invalidPriceRoutes = createPublicEconomicReferenceRoutes({
    ...f.deps,
    requestNow,
    reader: wrongDimension,
    access: new ReadPublicEconomicAccess(f.deps.unitOfWork),
    clock,
  })
  expect(
    await callRoute(
      invalidPriceRoutes.gpuCostPreview,
      f.request(base + '/gpu-cost-preview', 'POST', body),
      params,
    ),
  ).toMatchObject({ status: 409, body: { code: 'VALIDATION_REQUIRED' } })
  const references = (
    result.body as {
      references: {
        kind: 'benchmark' | 'gpu_price'
        revisionId: string
        itemId: string
        expectedNormalizedHash: string
      }[]
    }
  ).references
  for (const reference of references) {
    const saved = await callRoute(
      capture.captureCapacity,
      f.request(base + '/capacity-capture', 'POST', { dataMode: 'demo', reference }),
      params,
    )
    expect(saved).toMatchObject({ status: 201, body: { originalPageBytesPreserved: false } })
    const id = (saved.body as { id: string }).id
    const raw = await f.deps.unitOfWork.readSnapshot(async (tx) => {
      const evidence = await tx.evidence.getEvidence({ scope: 'public' }, id)
      expect(evidence!.provenance.syntheticDependency).toBe(false)
      const bytes = await tx.evidence.readCaptureBytes(
        { scope: 'public' },
        evidence!.captureRevisionId,
        clock.now(),
      )
      return JSON.parse(new TextDecoder().decode(bytes!))
    })
    expect(raw).toMatchObject({
      format: 'ai-cost-dashboard/public-capacity-numeric-reference',
      value: { kind: reference.kind },
      originalPageBytesPreserved: false,
    })
    expect(
      await callRoute(
        capture.captureCapacity,
        f.request(base + '/capacity-capture', 'POST', { dataMode: 'demo', reference }),
        params,
      ),
    ).toMatchObject({ status: 201, body: { id } })
  }
  const repeat = await post(body)
  expect((repeat.body as { fingerprint: string }).fingerprint).toBe(
    (result.body as { fingerprint: string }).fingerprint,
  )
  expect(await post({ ...body, peakWindow: null })).toMatchObject({
    status: 200,
    body: {
      cost: { status: 'unknown', reasonCode: 'PEAK_WINDOW_NOT_DECLARED' },
      profile: null,
      quantity: null,
    },
  })
  expect(
    (await post({ ...body, priceConditions: { ...body.priceConditions, region: 'us-east-1' } }))
      .status,
  ).toBeGreaterThanOrEqual(400)
  expect((await post({ ...body, hours: '745' })).status).toBeGreaterThanOrEqual(400)
  expect(
    (
      await post({
        ...body,
        service: { ...body.service, revisionId: '00000000-0000-4000-8000-000000000000' },
      })
    ).status,
  ).toBe(404)
  const sourceRevisionId = (result.body as { metadata: { sourceRevisionId: string }[] })
    .metadata[1]!.sourceRevisionId
  const current = await f.deps.unitOfWork.readSnapshot(async (tx) => {
    const control = await tx.evidence.getSourceControl({ scope: 'public' }, sourceRevisionId)
    return tx.evidence.getRightsRevision({ scope: 'public' }, control!.currentRightsRevisionId!)
  })
  const access = new ReadPublicEconomicAccess(f.deps.unitOfWork)
  let reads = 0
  const raced = createPublicEconomicReferenceRoutes({
    ...f.deps,
    requestNow,
    reader: registry,
    clock,
    access: {
      readCurrent: async (ref) => {
        const stale = await access.readCurrent(ref)
        if (++reads === 8) {
          expect(
            await callRoute(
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
            ),
          ).toMatchObject({ status: 201 })
        }
        return stale
      },
    },
  })
  expect(
    await callRoute(
      raced.gpuCostPreview,
      f.request(base + '/gpu-cost-preview', 'POST', body),
      params,
    ),
  ).toMatchObject({ status: 403, body: { code: 'EVIDENCE_ACCESS_REVOKED' } })
  expect(reads).toBe(8)
  expect(await post(body)).toMatchObject({ status: 403, body: { code: 'EVIDENCE_ACCESS_REVOKED' } })
  expect(
    await callRoute(
      capture.captureCapacity,
      f.request(base + '/capacity-capture', 'POST', { dataMode: 'demo', reference: references[1] }),
      params,
    ),
  ).toMatchObject({ status: 422, body: { code: 'VALIDATION_BLOCKED' } })
}, 120000)
