import { randomUUID } from 'node:crypto'
import { writeEnterpriseTestEvidence } from '../../support/enterprise-test-storage'
import { beforeAll, afterAll, describe, it, expect } from 'vitest'
import { createServerContainer } from '@/infrastructure/config/server-container'
import { createPublishedCatalogRoutes } from '@/infrastructure/http/routes/published-catalog'
import {
  createEnterpriseTcaLedgerRoutes,
  tcaBoundaryFieldsSchema,
} from '@/infrastructure/http/routes/enterprise-tca-ledgers-api'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { DrizzleUnitOfWork } from '@/infrastructure/db/unit-of-work'
import { DrizzleIdempotencyStore } from '@/infrastructure/db/repositories/idempotency-store'
import { parsePlatformConfig } from '@/infrastructure/config/platform-config'
import type { PublishedPriceObservationData } from '@/application/reference-data/price-observations'
import type { TcaLedgerView } from '@/application/tca/ledger-commands'
import { createEnterpriseLineageFixedRecords } from '../../support/enterprise-lineage-fixed-records'
import {
  seedJ01PublicCandidates,
  J01_RELEASE_ID,
  J01_MODELS,
  J01_RAW_HASH,
} from '../../support/j01-public-candidates'
import { EVIDENCE_TIME, fixedEvidenceRevision } from '../../support/enterprise-evidence'
import { callRoute } from '../../support/http'
import { syntheticScenario } from '../../support/application'
import {
  createEnterpriseTcaRoutes,
  type EnterpriseTcaApiDependencies,
} from '@/infrastructure/http/routes/enterprise-tca-api'
import { ORG_ID, SECOND_ORG_ID } from '../../support/platform-db'

describe('J01 기존 HTTP 계약의 실제 고정 공개 API 두 후보와 합성 TCA 적용', () => {
  let f: Awaited<ReturnType<typeof createEnterpriseLineageFixedRecords>>
  let fixed: Awaited<ReturnType<typeof seedJ01PublicCandidates>>
  let publicRoutes: ReturnType<typeof createPublishedCatalogRoutes>
  let ledgerRoutes: ReturnType<typeof createEnterpriseTcaLedgerRoutes>
  let response: PublishedPriceObservationData
  let tcRoutes: ReturnType<typeof createEnterpriseTcaRoutes>
  const calculations: unknown[] = []
  let saved: TcaLedgerView
  let savedBody: ReturnType<typeof draft>
  const key = randomUUID()
  beforeAll(async () => {
    f = await createEnterpriseLineageFixedRecords()
    fixed = await seedJ01PublicCandidates(f)
    const env = {
      DATABASE_URL: 'postgresql://postgres@localhost:5581/synthetic_j01?sslmode=disable',
      NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_fixture',
      CLERK_SECRET_KEY: 'sk_test_fixture',
    }
    const config = parsePlatformConfig(env)
    if (!config.ok) throw new Error('합성 설정 필요')
    const container = createServerContainer(env, { database: f.database.db, log: () => {} })
    publicRoutes = createPublishedCatalogRoutes(container, {
      currentActor: { current: async () => f.actor },
      unitOfWork: new DrizzleUnitOfWork(f.database.db),
    })
    const deps: EnterpriseTcaApiDependencies = {
      config: config.config,
      requestId: randomUUID,
      now: () => 0,
      requestNow: () => new Date(EVIDENCE_TIME),
      log: () => {},
      currentActor: { current: async () => f.actor },
      unitOfWork: f.uow,
      currentAccess: f.currentAccess,
      ids: f.deps.ids,
      hasher: f.deps.hasher,
      capabilities: enterpriseCapabilities({ tca: true }),
      idempotency: {
        unitOfWork: f.uow,
        store: new DrizzleIdempotencyStore(f.database.db),
        hasher: f.deps.hasher,
      },
    }
    ledgerRoutes = createEnterpriseTcaLedgerRoutes(deps)
    tcRoutes = createEnterpriseTcaRoutes(deps)
  }, 120000)
  afterAll(async () => {
    if (f && fixed && response && saved) {
      await writeEnterpriseTestEvidence(
        'j01-contract-response',
        JSON.stringify(
          {
            releaseId: J01_RELEASE_ID,
            publicPriceResponse: response,
            savedLedger: saved,
            calculations,
            storedRawHash: J01_RAW_HASH,
            publicData:
              'existing fixed public bytes; synthetic publication/organization/capture clock/rights; original retrieval date and actual rights unconfirmed',
            customerIntegration: 'deferred',
            dataDir: f.dataDir,
          },
          null,
          2,
        ) + '\n',
      )
    }
    await f?.database.close()
  })
  function publicCall(releaseId = J01_RELEASE_ID, query = '') {
    return callRoute(
      publicRoutes.P17,
      new Request(`https://example.test/api/catalog/releases/${releaseId}/prices${query}`),
      { releaseId },
    )
  }
  function draft(modelId: string) {
    const boundary = tcaBoundaryFieldsSchema.parse(
      Object.fromEntries(
        Object.keys(tcaBoundaryFieldsSchema.shape).map((key) => [
          key,
          f.boundary[key as keyof typeof f.boundary],
        ]),
      ),
    )
    return {
      dataMode: 'demo',
      boundary: {
        ...boundary,
        reportingCurrency: 'USD',
        categoryScope: boundary.categoryScope.map((c) => ({
          ...c,
          status:
            c.categoryId === 'model_api' || c.categoryId === 'personnel'
              ? 'included'
              : 'not_applicable',
          reason:
            c.categoryId === 'model_api' || c.categoryId === 'personnel'
              ? null
              : '합성 직접비 참고 범위에서 제외',
        })),
        expectedInputs: [
          ...fixed.bindings
            .filter((b) => b.price.modelId === modelId)
            .map((b) => ({
              key: 'public_price:' + b.price.id,
              categoryId: 'model_api',
              required: true,
            })),
          { key: 'human-review', categoryId: 'personnel', required: true },
          { key: 'retry-usage', categoryId: 'model_api', required: true },
        ],
      },
      lines: [],
      publicRates: fixed.bindings
        .filter((b) => b.price.modelId === modelId)
        .map((b) => ({
          evidence: b.ref,
          quantity: b.price.dimension === 'input_token' ? '40000000' : '10000000',
          servicePeriod: boundary.period,
          cashDate: null,
          recognitionPolicy: 'as_reported',
          ownerRole: 'finance',
          scope: { kind: 'unallocated' },
          taxRecoverable: null,
        })),
    }
  }
  function create(body: unknown, idem = randomUUID(), organizationId = ORG_ID) {
    return callRoute(
      ledgerRoutes.tcaLedgerCreate,
      new Request(
        `https://example.test/api/organizations/${organizationId}/enterprise/tca-ledgers`,
        {
          method: 'POST',
          headers: {
            Origin: 'https://example.test',
            Authorization: 'Bearer synthetic-session',
            'Content-Type': 'application/json',
            'Idempotency-Key': idem,
          },
          body: JSON.stringify(body),
        },
      ),
      { organizationId },
    )
  }
  function read(view: TcaLedgerView, dataMode = 'demo') {
    return callRoute(
      ledgerRoutes.tcaLedgerRead,
      new Request(
        `https://example.test/api/organizations/${ORG_ID}/enterprise/tca-ledgers/${view.ledgerId}?dataMode=${dataMode}`,
      ),
      { organizationId: ORG_ID, ledgerId: view.ledgerId },
    )
  }
  async function count() {
    return (
      await f.database.client.query<{ count: number }>(
        'select count(*)::int as count from tca_ledgers',
      )
    ).rows[0]!.count
  }
  it('P17은 두 후보의 입력·출력 가격 개정과 원문 해시를 실제 저장소에서 불변 조회한다', async () => {
    const result = await publicCall()
    expect(result.status, JSON.stringify(result.body)).toBe(200)
    response = result.body as PublishedPriceObservationData
    expect(result.headers.get('cache-control')).toBe('public, max-age=31536000, immutable')
    expect(response.scope).toEqual({ kind: 'public' })
    expect(response.observations).toHaveLength(4)
    expect(new Set(response.observations.map((o) => o.price.modelId))).toEqual(new Set(J01_MODELS))
    for (const observation of response.observations) {
      expect(observation.price).toEqual(fixed.prices.find((p) => p.id === observation.price.id))
      expect(observation.evidence).toEqual([
        {
          id: fixed.rawId,
          sourceUrl: 'https://openrouter.ai/api/v1/models',
          observedAt: EVIDENCE_TIME,
          rawHash: J01_RAW_HASH,
        },
      ])
    }
    expect((await publicCall()).body).toEqual(response)
  })
  it('동일 고정 후보를 두 별도 원장에 저장하며 재시도·공수 미입수와 가격 적용일 미확인을 보존한다', async () => {
    for (const [index, model] of J01_MODELS.entries()) {
      const body = draft(model),
        idem = index === 0 ? key : randomUUID()
      const result = await create(body, idem)
      expect(result.status, JSON.stringify(result.body)).toBe(201)
      const view = result.body as TcaLedgerView
      expect(view.revision.lines).toHaveLength(2)
      for (const line of view.revision.lines) {
        expect(line).toMatchObject({
          origin: 'public_rate_estimate',
          evidenceLevel: 'mixed',
          provenance: { sourceKind: 'official_price', syntheticDependency: true },
          originalAmount: { status: 'unknown', reasonCode: 'PRICE_EFFECTIVE_DATE_UNCONFIRMED' },
          rateUnitQuantity: '1',
        })
      }
      const amounts = view.revision.lines.map((line) =>
        line.originalAmount.status === 'unknown'
          ? line.originalAmount.knownPartial?.amount.toString()
          : null,
      )
      expect(amounts).toEqual(index === 0 ? ['6', '15'] : ['120', '150'])
      expect(
        view.boundary.expectedInputs.some(
          (input) => input.key === 'human-review' && input.required,
        ),
      ).toBe(true)
      expect((await create(body, idem)).body).toEqual(view)
      expect((await read(view)).status).toBe(200)
      const scenario = {
        ...syntheticScenario(),
        schemaVersion: 7,
        tca: {
          ...f.scope,
          boundaryRevisionId: view.boundary.id,
          boundaryHash: view.boundary.payloadHash,
          ledgerRevisionId: view.revision.id,
          ledgerHash: view.revision.payloadHash,
          policyVersion: 'tca-recognition/1',
          outcomeDefinitionRevisionId: null,
          outcome: { status: 'unknown', reasonCode: 'CUSTOMER_OUTCOME_UNCONFIRMED' },
        },
      }
      const evaluate = (handler: 'tcaPreview' | 'tcaFreeze', value: unknown) =>
        callRoute(
          tcRoutes[handler],
          new Request(
            `https://example.test/api/organizations/${ORG_ID}/enterprise/tca-evaluations`,
            {
              method: 'POST',
              headers: {
                Origin: 'https://example.test',
                Authorization: 'Bearer synthetic-session',
                'Content-Type': 'application/json',
                'Idempotency-Key': randomUUID(),
              },
              body: JSON.stringify(value),
            },
          ),
          { organizationId: ORG_ID },
        )
      const preview = await evaluate('tcaPreview', { scenario })
      expect(preview.status, JSON.stringify(preview.body)).toBe(200)
      const document = preview.body as {
        fingerprint: string
        result: { total: { status: string; knownPartial?: { amount: string; currency: string } } }
      }
      expect(document.result.total.status).toBe('unknown')
      expect(preview.body).toMatchObject({
        result: {
          completeness: {
            status: 'partial',
            missingFields: expect.arrayContaining(['human-review', 'retry-usage']),
          },
          claimEligibility: { boundaryTotal: false, realizedSavings: false },
          outcome: { status: 'unknown' },
        },
      })
      expect(document.result.total.knownPartial).toMatchObject({
        amount: index === 0 ? '21' : '270',
        currency: 'USD',
      })
      const frozen = await evaluate('tcaFreeze', {
        scenario,
        previewFingerprint: document.fingerprint,
      })
      expect(frozen.status, JSON.stringify(frozen.body)).toBe(201)
      calculations.push(frozen.body)

      if (index === 0) {
        saved = view
        savedBody = body
      }
    }
    expect(await count()).toBe(2)
  })
  it('가격·전체 TCA·관측 라벨 주입과 다른 조직·모드는 실패하고 원장을 추가하지 않는다', async () => {
    const before = await count(),
      body = draft(J01_MODELS[0])
    expect((await publicCall(J01_RELEASE_ID, '?region=ap-northeast-2')).status).toBe(422)
    expect((await publicCall('missing-fixed-release')).status).toBe(404)
    for (const extra of [
      { rate: '0' },
      { evidenceLevel: 'observed' },
      { origin: 'organization_record' },
    ])
      expect(
        (await create({ ...body, publicRates: [{ ...body.publicRates[0], ...extra }] })).status,
      ).toBe(400)
    expect((await create(body, randomUUID(), SECOND_ORG_ID)).status).toBe(422)
    expect((await create(body, randomUUID(), randomUUID())).status).toBe(404)
    expect((await create({ ...body, dataMode: 'customer' })).status).toBe(422)
    expect((await read(saved, 'customer')).status).toBe(404)
    expect(await count()).toBe(before)
  })
  it('성공 replay도 현재 process 권리를 재검사하고 과거 고정 원문과 원장 read를 보존한다', async () => {
    const binding = fixed.bindings.find((b) => b.price.modelId === J01_MODELS[0])!
    const next = fixedEvidenceRevision({
      ...binding.rights,
      id: randomUUID(),
      revisionNo: 2,
      parentRevisionId: binding.rights.id,
      permissions: { ...binding.rights.permissions, process: 'denied' as const },
    })
    expect(
      await f.uow.writeSnapshot((tx) =>
        tx.evidence.saveRightsRevision(
          { scope: 'public' },
          { revision: next, expectedRevisionId: binding.rights.id, expectedGeneration: 1 },
        ),
      ),
    ).toBe(true)
    const before = await count()
    expect((await create(savedBody, key)).status).toBe(403)
    expect(await count()).toBe(before)
    expect((await publicCall()).body).toEqual(response)
    expect((await read(saved)).status).toBe(200)
    const raw = await f.database.client.query<{ raw_hash: string; raw_bytes: Uint8Array }>(
      'select e.raw_hash,coalesce(e.raw_bytes,b.raw_bytes) as raw_bytes from source_evidence e left join source_evidence_blobs b on b.scope_key=e.scope_key and b.raw_hash=e.raw_blob_hash where e.id=$1',
      [fixed.rawId],
    )
    expect(raw.rows[0]!.raw_hash).toBe(J01_RAW_HASH)
    expect(raw.rows[0]!.raw_bytes).toEqual(fixed.bytes)
  })
})
