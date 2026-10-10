import { randomUUID } from 'node:crypto'
import { ProviderOfferings } from '@/application/providers/provider-offerings'
import { recordProviderAudit } from '@/application/providers/provider-audit-recorder'
import { ReviseEnterpriseEvidence } from '@/application/enterprise/use-cases/revise-evidence'
import { ReviewEnterpriseSourceRights } from '@/application/enterprise/use-cases/review-source-rights'
import { ChangeEnterpriseEvidenceState } from '@/application/enterprise/use-cases/change-evidence-state'
import { RecordEnterpriseEvidence } from '@/application/enterprise/use-cases/record-evidence'
import { RecordEnterpriseApplicability } from '@/application/enterprise/use-cases/record-applicability'
import { DrizzleProviderOfferingUnitOfWork } from '@/infrastructure/db/provider-offering-unit-of-work'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import {
  createProviderOfferingRoutes,
  type ProviderOfferingApiDependencies,
} from '@/infrastructure/http/routes/provider-offerings-api'
import { DrizzleIdempotencyStore } from '@/infrastructure/db/repositories/idempotency-store'
import type { RequestContext } from '@/application/platform/request-context'
import type { IdGenerator } from '@/application/ports/id-generator'
import type { TestDatabase } from './db'
import type { ProviderOfferingRecord } from '@/application/providers/dtos/provider-offerings'
import { createProjectHttpFixture } from './project-http'
import { ORG_ID } from './platform-db'

/** 정식 migration과 실제 role/rights/audit/멱등 저장소를 사용하는 합성 자료 fixture다. */
export async function createProviderProduction() {
  const f = await createProjectHttpFixture()
  const context = {
    actor: await f.deps.currentActor.current(),
    requestId: 'provider-native',
    now: new Date(),
  }
  return { ...f, ...providerProductionEnvironment(f, context) }
}

/** 격리 HTTP/브라우저가 같은 DB와 현재 시각의 합성 근거 생성 경로를 사용합니다. */
export function providerProductionEnvironment(
  f: {
    database: TestDatabase
    deps: Pick<
      ProviderOfferingApiDependencies,
      'config' | 'requestId' | 'now' | 'requestNow' | 'log' | 'currentActor' | 'hasher'
    > & { ids: IdGenerator }
  },
  context: RequestContext,
) {
  const scope = { organizationId: ORG_ID, dataMode: 'demo' as const }
  const unitOfWork = new DrizzleProviderOfferingUnitOfWork(f.database.db)
  const common = new DrizzleEnterpriseUnitOfWork(f.database.db)
  const now = context.now
  const deps = {
    ...f.deps,
    unitOfWork,
    writerEnabled: true,
    recordProviderAudit,
    requestNow: () => now,
    idempotency: {
      store: new DrizzleIdempotencyStore(f.database.db),
      hasher: f.deps.hasher,
      unitOfWork,
    },
  }
  const service = new ProviderOfferings(deps)
  const evidenceContext = { scope: 'organization' as const, ...scope }
  const evidenceDeps = {
    uow: common,
    clock: { now: () => now.toISOString() },
    ids: f.deps.ids,
    hasher: f.deps.hasher,
  }
  const fields = {
    providerKey: 'synthetic-local',
    providerName: '합성 공급사',
    region: 'fixture-region',
    sku: 'fixture-gpu',
    gpuModel: 'fixture-model',
    supportScope: 'unknown' as const,
    supportDetails: null,
    provenance: { sourceKind: 'synthetic_fixture' as const, syntheticDependency: true },
  }
  async function create() {
    return service.create(context, { scope, fields, logicalCommandId: randomUUID() })
  }
  async function capture(
    view: ProviderOfferingRecord,
    status: 'exact' | 'compatible' | 'not_applicable' = 'exact',
  ) {
    return common.run(async (tx) => {
      const text = '공급상품 시연용 합성 근거',
        location = 'document:provider-synthetic:' + randomUUID(),
        bytes = new TextEncoder().encode(text),
        rawBytesHash = await deps.hasher.sha256Hex(text)
      const { source } = await new ReviseEnterpriseEvidence(evidenceDeps).execute(
        context.actor,
        evidenceContext,
        {
          sourceId: null,
          expected: { revisionId: null, generation: 0 },
          correction: null,
          fields: {
            sourceKind: 'synthetic_fixture',
            publisher: '합성 검증 자료',
            sourceLocation: location,
            accessMethod: 'upload',
            sourceUnit: 'gpu_hour',
            sourceSchemaVersion: 'fixture/1',
            catalogSourceId: null,
          },
        },
        tx,
      )
      const rights = await new ReviewEnterpriseSourceRights(evidenceDeps).execute(
        context.actor,
        evidenceContext,
        source.id,
        {
          evidenceLocation: 'document:provider-local-policy',
          permissions: {
            read: 'allowed',
            store: 'allowed',
            process: 'allowed',
            internal_report: 'allowed',
            external_report: 'denied',
            redistribute: 'denied',
          },
          validFrom: null,
          validUntil: null,
          attribution: '합성 자료; 실제 고객 이용권 없음',
          restrictions: ['SYNTHETIC_ONLY'],
        },
        { revisionId: null, generation: 0 },
        tx,
      )
      const state = await new ChangeEnterpriseEvidenceState(evidenceDeps).execute(
        context.actor,
        evidenceContext,
        source.id,
        { state: 'available', reasonCode: 'SYNTHETIC_LOCAL_FIXTURE' },
        { revisionId: null, generation: 0 },
        tx,
      )
      const { capture, evidence } = await new RecordEnterpriseEvidence(evidenceDeps).execute(
        context.actor,
        evidenceContext,
        {
          sourceRevisionId: source.id,
          rightsRevisionId: rights.id,
          capture: {
            mode: 'stored',
            sourceLocation: location,
            storageLocation: 'native:' + rawBytesHash,
            bodyStored: true,
            rawBytesHash,
            capturedAt: now.toISOString(),
            mimeType: 'text/plain',
            encoding: 'utf-8',
            byteLength: bytes.length,
          },
          storage: { kind: 'native' },
          fields: {
            obtainedBy: 'estimated',
            method: '합성 native fixture',
            population: '시연 범위',
            measurementBoundary: '실제 고객 미연결',
            originalUnit: 'gpu_hour',
            completeness: 'complete',
            missingScope: null,
            referenceRevisionId: null,
            syntheticDependency: true,
          },
        },
        bytes,
        tx,
      )
      const app = await new RecordEnterpriseApplicability(evidenceDeps).execute(
        context.actor,
        evidenceContext,
        {
          evidenceContext,
          evidenceRevisionId: evidence.id,
          target: {
            type: 'provider_offering',
            entityId: view.offering.id,
            revisionId: view.revision.id,
          },
          status,
          reviewedAs: 'general_reference',
          differences: ['SYNTHETIC_ONLY'],
          reason: '이 상품 개정의 합성 근거',
        },
        tx,
      )
      return {
        source,
        rights,
        state,
        capture,
        evidence,
        app,
        link: {
          context: evidenceContext,
          evidenceRevisionId: evidence.id,
          applicabilityRevisionId: app.id,
        },
      }
    })
  }
  async function price(view: ProviderOfferingRecord, proof: Awaited<ReturnType<typeof capture>>) {
    return service.recordPrice(context, {
      scope,
      offeringId: view.offering.id,
      offeringRevisionId: view.revision.id,
      previousPriceRevisionId: null,
      logicalCommandId: randomUUID(),
      fields: {
        priceBasis: 'hypothesis',
        catalogId: null,
        unitPrice: { amount: '6.88', currency: 'USD', unit: 'gpu_hour' },
        period: {
          start: '2026-10-01T00:00:00.000Z',
          end: '2026-11-01T00:00:00.000Z',
          timeZone: 'UTC',
        },
        evidence: proof.link,
      },
    })
  }
  return {
    ...f,
    scope,
    unitOfWork,
    common,
    context,
    deps,
    service,
    evidenceDeps,
    evidenceContext,
    fields,
    create,
    capture,
    price,
    routes: createProviderOfferingRoutes(deps),
  }
}
