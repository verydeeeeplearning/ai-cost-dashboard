import { randomUUID } from 'node:crypto'
import { beforeAll, afterAll, describe, it, expect, vi } from 'vitest'
import { createCustomerReviewMaterialProduction } from '../../support/customer-review-material-production'
import {
  createServerContainer,
  type ServerContainer,
} from '@/infrastructure/config/server-container'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import type { NextRouteHandler } from '@/infrastructure/http/route'
import type {
  CustomerReviewMaterialRevision,
  CustomerReviewEvaluationLink,
} from '@/domain/enterprise/customer-review-materials'
import { CreateEnterpriseCustomerReview } from '@/application/enterprise/use-cases/create-customer-review'
import { DrizzleCustomerReviewUnitOfWork } from '@/infrastructure/db/customer-review-unit-of-work'
const injected = vi.hoisted(() => ({
  db: null as PlatformDatabase | null,
  container: null as ServerContainer | null,
}))
vi.mock('@/infrastructure/db/client', async (original) => ({
  ...(await original<typeof import('@/infrastructure/db/client')>()),
  getDatabase: () => {
    if (!injected.db) throw new Error('Local isolated DB required')
    return { ok: true, db: injected.db }
  },
}))
vi.mock('@/infrastructure/config/server-container', async (original) => ({
  ...(await original<typeof import('@/infrastructure/config/server-container')>()),
  getServerContainer: () => {
    if (!injected.container) throw new Error('Local synthetic container required')
    return injected.container
  },
}))
describe('J08 actual thin Next entries/native composition/local synthetic DB', () => {
  let f: Awaited<ReturnType<typeof createCustomerReviewMaterialProduction>>,
    revise: NextRouteHandler,
    read: NextRouteHandler,
    evaluate: NextRouteHandler,
    readEvaluation: NextRouteHandler,
    material: CustomerReviewMaterialRevision,
    link: CustomerReviewEvaluationLink
  beforeAll(async () => {
    f = await createCustomerReviewMaterialProduction()
    injected.db = f.database.db as unknown as PlatformDatabase
    const container = createServerContainer(
      {
        DATABASE_URL:
          'postgresql://postgres@localhost:5585/local_synthetic_material?sslmode=disable',
        NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_fixture',
        CLERK_SECRET_KEY: 'sk_test_fixture',
      },
      { database: injected.db, log: () => {} },
    )
    injected.container = {
      ...container,
      identity: () => ({
        currentActor: f.deps.currentActor,
        identityProvider: {
          verifiedProfile: async () => {
            throw new Error('Live customer auth remains deferred')
          },
        },
      }),
    }
    for (const key of [
      'ENTERPRISE_CUSTOMER_REVIEW_WRITES_ENABLED',
      'ENTERPRISE_TCA_WRITES_ENABLED',
      'ENTERPRISE_VALUE_WRITES_ENABLED',
    ])
      vi.stubEnv(key, 'true')
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(f.context.now)
    const entries = await Promise.all([
      import('@/app/api/organizations/[organizationId]/enterprise/customer-reviews/[reviewId]/material-revisions/route'),
      import('@/app/api/organizations/[organizationId]/enterprise/customer-reviews/[reviewId]/material-revisions/[revisionId]/route'),
      import('@/app/api/organizations/[organizationId]/enterprise/customer-reviews/[reviewId]/evaluations/route'),
      import('@/app/api/organizations/[organizationId]/enterprise/customer-reviews/[reviewId]/evaluations/[evaluationLinkId]/route'),
    ])
    for (const entry of entries) {
      expect(entry.runtime).toBe('nodejs')
      expect(entry.dynamic).toBe('force-dynamic')
    }
    revise = entries[0].POST
    read = entries[1].GET
    evaluate = entries[2].POST
    readEvaluation = entries[3].GET
  }, 180000)
  afterAll(async () => {
    vi.useRealTimers()
    vi.unstubAllEnvs()
    injected.db = null
    injected.container = null
    await f?.database.close()
  })
  const request = (path: string, body?: unknown) =>
    new Request(
      `http://localhost/api/organizations/${f.scope.organizationId}/enterprise/customer-reviews/${f.initial.id}/${path}`,
      body === undefined
        ? {}
        : {
            method: 'POST',
            headers: {
              authorization: 'Bearer synthetic-local',
              origin: 'http://localhost',
              'content-type': 'application/json',
              'Idempotency-Key': randomUUID(),
            },
            body: JSON.stringify(body),
          },
    )
  const context = (params: Record<string, string> = {}) => ({
    params: Promise.resolve({
      organizationId: f.scope.organizationId,
      reviewId: f.initial.id,
      ...params,
    }),
  })
  it('production composition stores and strictly reads the new material revision', async () => {
    const response = await revise(request('material-revisions', f.fields()), context())
    expect(response.status).toBe(201)
    material = await response.json()
    expect(material.completeness).toBe('unknown')
    const found = await read(
      request(`material-revisions/${material.id}?dataMode=customer`),
      context({ revisionId: material.id }),
    )
    expect(found.status).toBe(200)
    expect(found.headers.get('cache-control')).toBe('private, no-store')
    expect(await found.json()).toEqual(material)
  })
  it('Next POST freezes a fresh actual TC Result3 and GET reconciles its immutable receipt', async () => {
    const response = await evaluate(
      request('evaluations', {
        materialRevisionId: material.id,
        expectedGeneration: 1,
        evaluationKind: 'tca',
      }),
      context(),
    )
    expect(response.status).toBe(201)
    link = await response.json()
    expect(link.run).toMatchObject({
      format: 'ai-cost-dashboard/result',
      version: 3,
      resultState: 'unknown',
      materialManifestHash: material.payloadHash,
    })
    const old = await readEvaluation(
      request(`evaluations/${link.id}?dataMode=customer`),
      context({ evaluationLinkId: link.id }),
    )
    expect(old.status).toBe(200)
    expect(await old.json()).toEqual(link)
  })
  it('Next/native dispatcher stores a new Economic1 from same-scope typed synthetic cost and outcome', async () => {
    const inputs = await f.seedTypedInputs(false),
      initial = await new CreateEnterpriseCustomerReview(f.deps.ids, {
        unitOfWork: new DrizzleCustomerReviewUnitOfWork(f.database.db),
        hasher: f.deps.hasher,
      }).execute(f.context, {
        scope: f.scope,
        fixtureId: 'OPS-MONTH',
        logicalCommandId: randomUUID(),
      })
    const response = await revise(
      request('material-revisions', {
        ...f.fields(),
        changes: [
          {
            requirementKey: initial.requirements[0]!.key,
            references: [
              {
                kind: 'tca_ledger',
                revisionId: inputs.ledger.id,
                payloadHash: inputs.ledger.payloadHash,
              },
              {
                kind: 'measurement_dataset',
                revisionId: inputs.dataset.id,
                payloadHash: inputs.dataset.payloadHash,
              },
            ],
          },
        ],
      }),
      context({ reviewId: initial.id }),
    )
    expect(response.status).toBe(201)
    const fixed: CustomerReviewMaterialRevision = await response.json()
    const result = await evaluate(
      request('evaluations', {
        materialRevisionId: fixed.id,
        expectedGeneration: 1,
        evaluationKind: 'economic',
      }),
      context({ reviewId: initial.id }),
    )
    expect(result.status).toBe(201)
    const saved: CustomerReviewEvaluationLink = await result.json()
    expect(saved.run).toMatchObject({
      format: 'ai-cost-dashboard/economic-evaluation',
      version: 1,
      resultState: 'partial',
      syntheticDependency: true,
    })
    expect(
      await (
        await readEvaluation(
          request(`evaluations/${saved.id}?dataMode=customer`),
          context({ reviewId: initial.id, evaluationLinkId: saved.id }),
        )
      ).json(),
    ).toEqual(saved)
  })
})
