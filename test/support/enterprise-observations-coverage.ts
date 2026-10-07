import { randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { migratePglite } from '@/infrastructure/db/migrate'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import { DrizzleEnterpriseObservationUnitOfWork } from '@/infrastructure/db/enterprise-observation-unit-of-work'
import { DrizzleIdempotencyStore } from '@/infrastructure/db/repositories/idempotency-store'
import { createEnterpriseObservationRoutes } from '@/infrastructure/http/routes/enterprise-observations-api'
import { recordEnterpriseObservationAudit } from '@/infrastructure/enterprise/observation-audit-recorder'
import { EnterpriseMeasurementParser } from '@/infrastructure/enterprise/measurement-parser'
import { EnterpriseRevenueParser } from '@/infrastructure/enterprise/revenue-parser'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { parsePlatformConfig } from '@/infrastructure/config/platform-config'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import type {
  ObservationDependencies,
  MeasurementPreviewFields,
} from '@/application/enterprise/use-cases/observations'
import type { ObservationFields } from '@/application/enterprise/dtos/observations'
import type { BusinessServiceRevision } from '@/domain/enterprise/business-service'
import type {
  EnterpriseApplicabilityRevision,
  EnterpriseSourceStateRevision,
} from '@/domain/enterprise/evidence-source'
import type { CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import { unknownCost } from '@/domain/value-objects/cost-value'
import type { EnterpriseSourceKind } from '@/domain/enterprise/context'
import type { EnterpriseSourceRightsRevision } from '@/domain/enterprise/source-rights'
import { computeBusinessServiceRevisionHash } from '@/infrastructure/persistence/business-service-schema'
import { enterpriseMeasurementRevisionHash } from '@/infrastructure/persistence/enterprise-measurement-schema'
import { computeTcaRevisionHash } from '@/infrastructure/persistence/tca-ledger-schema'
import { seedPlatformIdentity, ORG_ID, USER_ID } from './platform-db'
import type { TestDatabase } from './db'
import {
  measurementDefinition,
  measurementDataset,
  outcomeRow,
  MEASUREMENT_SERVICE_ID,
  MEASUREMENT_TIME,
} from './enterprise-measurements'
import {
  evidenceSource,
  evidenceIdentity,
  evidenceCapture,
  evidenceRevision,
  evidenceBytes,
  evidenceRights,
  evidenceAvailable,
  fixedEvidenceRevision,
} from './enterprise-evidence'
import { fixture as costFixture } from '../unit/domain/tca/ledger-fixture'

export const coverageScope = { organizationId: ORG_ID, dataMode: 'demo' as const }
export const coverageContextBase = {
  actor: {
    kind: 'user' as const,
    userId: USER_ID,
    verifiedEmail: null,
    memberships: [{ organizationId: ORG_ID, roles: ['admin' as const] }],
    platformRoles: [],
  },
  requestId: 'observation-coverage-synthetic',
  now: new Date(MEASUREMENT_TIME),
}

/** 기존 교차 fixture의 production 구성을 전용 경로에 재사용한다. customer 분류도 합성 계약 시험 자료다. */
export async function createObservationCoverageFixture(
  options: { dataMode?: 'demo' | 'customer'; sourceKind?: EnterpriseSourceKind } = {},
) {
  const coverageScope = { organizationId: ORG_ID, dataMode: options.dataMode ?? 'demo' }
  const coverageContext = { ...coverageContextBase }
  await mkdir(resolve('.data/observations-coverage'), { recursive: true })
  const dataDirectory = resolve('.data/observations-coverage', randomUUID())
  const client = new PGlite(dataDirectory)
  await client.waitReady
  const database: TestDatabase = { client, db: drizzle({ client }), close: () => client.close() }
  try {
    await migratePglite(database.db)
    await seedPlatformIdentity(database)
    const unitOfWork = new DrizzleEnterpriseObservationUnitOfWork(
      database.db as unknown as PlatformDatabase,
    )
    const evidenceContext = { ...coverageScope, scope: 'organization' as const }
    const period = { ...measurementDefinition.period, timeZone: 'UTC' }
    const definitionInput = { ...measurementDefinition, ...coverageScope, period }
    const definition = {
      ...definitionInput,
      payloadHash: enterpriseMeasurementRevisionHash(definitionInput),
    }
    const serviceInput: BusinessServiceRevision = {
      ...coverageScope,
      id: randomUUID(),
      entityId: MEASUREMENT_SERVICE_ID,
      revisionNo: 1,
      parentRevisionId: null,
      schemaVersion: 1,
      payloadHash: '0'.repeat(64),
      createdAt: MEASUREMENT_TIME,
      createdBy: USER_ID,
      name: '관측 교차검증 합성 업무',
      purpose: '실제 통합 저장 경로 검증',
      ownerRole: '업무 책임자',
      organizationalUnitId: null,
      consumerScope: '내부 합성 시험',
      lifecycleState: 'proposed',
      effectivePeriod: period,
      outcomeDefinitionRevisionIds: [],
      operatingModelRevisionId: null,
      requirementRevisionId: null,
    }
    const service = {
      ...serviceInput,
      payloadHash: computeBusinessServiceRevisionHash(serviceInput),
    }
    const source = fixedEvidenceRevision({
      ...evidenceSource,
      context: evidenceContext,
      sourceKind: options.sourceKind ?? 'synthetic_fixture',
    })
    let rights: EnterpriseSourceRightsRevision = fixedEvidenceRevision({
      ...evidenceRights,
      sourceKind: source.sourceKind,
    })
    let state: EnterpriseSourceStateRevision = fixedEvidenceRevision({
      ...evidenceAvailable,
      context: evidenceContext,
    })
    const capture = fixedEvidenceRevision({ ...evidenceCapture, context: evidenceContext })
    const evidence = fixedEvidenceRevision({
      ...evidenceRevision,
      context: evidenceContext,
      provenance: { sourceKind: source.sourceKind, syntheticDependency: true },
    })
    const applicability: EnterpriseApplicabilityRevision = fixedEvidenceRevision({
      id: randomUUID(),
      entityId: randomUUID(),
      revisionNo: 1,
      parentRevisionId: null,
      schemaVersion: 1,
      payloadHash: '0'.repeat(64),
      createdAt: evidence.createdAt,
      createdBy: USER_ID,
      context: evidenceContext,
      evidenceContext,
      evidenceRevisionId: evidence.id,
      target: { type: 'business_service', entityId: service.entityId, revisionId: service.id },
      status: 'exact',
      reviewedAs: 'general_reference',
      differences: [],
      reason: '같은 업무에 적용하는 합성 근거',
      reviewerId: USER_ID,
      reviewedAt: evidence.createdAt,
    })
    await unitOfWork.run(async (tx) => {
      await tx.services.insert({
        ...coverageScope,
        id: service.entityId,
        currentRevisionId: null,
        generation: 0,
        createdAt: MEASUREMENT_TIME,
        updatedAt: MEASUREMENT_TIME,
        createdBy: USER_ID,
        archivedAt: null,
      })
      if (
        !(await tx.services.saveRevision(coverageScope, {
          serviceId: service.entityId,
          revision: service,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }))
      )
        throw new Error('합성 업무 seed 충돌')
      await tx.measurements.insertOutcomeDefinition(definition)
      await tx.evidence.insertSource({ ...evidenceIdentity, context: evidenceContext })
      if (
        !(await tx.evidence.saveSourceRevision(evidenceContext, {
          revision: source,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }))
      )
        throw new Error('원천 seed 충돌')
      if (
        !(await tx.evidence.saveRightsRevision(evidenceContext, {
          revision: rights,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }))
      )
        throw new Error('권리 seed 충돌')
      if (
        !(await tx.evidence.saveSourceState(evidenceContext, {
          revision: state,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }))
      )
        throw new Error('상태 seed 충돌')
      await tx.evidence.insertCapture(capture, evidenceBytes)
      await tx.evidence.insertEvidence(evidence)
      await tx.evidence.insertApplicability(applicability)
    })
    const dependencies: ObservationDependencies = {
      unitOfWork,
      hasher: new Sha256Hasher(),
      ids: { next: randomUUID },
      capabilities: enterpriseCapabilities({ measurements: true, values: true, revenue: true }),
      measurementParser: new EnterpriseMeasurementParser(),
      revenueParser: new EnterpriseRevenueParser(),
      recordObservationAudit: recordEnterpriseObservationAudit,
    }
    const parsed = parsePlatformConfig({
      DATABASE_URL: 'postgresql://postgres@localhost:3183/postgres?sslmode=disable',
      NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_fixture',
      CLERK_SECRET_KEY: 'sk_test_fixture',
    })
    if (!parsed.ok) throw new Error('합성 HTTP config 오류')
    const logs: unknown[] = []
    const routes = createEnterpriseObservationRoutes({
      ...dependencies,
      config: parsed.config,
      requestId: randomUUID,
      now: () => 1,
      requestNow: () => coverageContext.now,
      log: (event) => {
        logs.push(event)
      },
      currentActor: { current: async () => coverageContext.actor },
      idempotency: {
        store: new DrizzleIdempotencyStore(database.db as unknown as PlatformDatabase),
        unitOfWork,
        hasher: dependencies.hasher,
      },
    })
    const datasetInput = measurementDataset([outcomeRow()])
    const measurementFields = (count = 1): MeasurementPreviewFields => ({
      serviceId: service.entityId,
      definitionRevisionId: definition.id,
      measurementKind: 'outcome',
      sourceRevisionId: source.id,
      mappingRevisionId: randomUUID(),
      parserVersion: 'enterprise-measurement-json/1',
      period,
      populationId: definition.populationId!,
      unit: definition.unit,
      cohort: { ...datasetInput.cohort, expectedPopulationCount: String(count) },
      datumBasis: 'assumed',
      provenance: { sourceKind: source.sourceKind, syntheticDependency: true },
      completeness: { kind: 'complete' },
    })
    const measurementText = (count = 1) =>
      JSON.stringify(
        Array.from({ length: count }, (_, index) =>
          outcomeRow({ sourceRecordKey: `cross-${index}`, outcomeId: `cross-${index}`, period }),
        ),
      )
    const valueFields = (
      change: Partial<Extract<ObservationFields, { recordKind: 'value_claim' }>> = {},
    ): Extract<ObservationFields, { recordKind: 'value_claim' }> => ({
      recordKind: 'value_claim',
      serviceId: service.entityId,
      period,
      currency: 'KRW',
      recognitionBasis: 'period_cost',
      scopeKey: 'tca',
      kind: 'cash_saving',
      amount: '60000000',
      effectKey: 'cross-effect',
      duplicateResolution: 'representative',
      state: 'draft',
      evidenceRevisionIds: [evidence.id],
      adjustments: [],
      syntheticDependency: true,
      ...change,
    })
    async function reviseRights(
      permissions: Partial<EnterpriseSourceRightsRevision['permissions']>,
    ) {
      const next = fixedEvidenceRevision({
        ...rights,
        id: randomUUID(),
        parentRevisionId: rights.id,
        revisionNo: rights.revisionNo + 1,
        permissions: { ...rights.permissions, ...permissions },
      })
      await unitOfWork.run(async ({ evidence: repo }) => {
        if (
          !(await repo.saveRightsRevision(evidenceContext, {
            revision: next,
            expectedRevisionId: rights.id,
            expectedGeneration: rights.revisionNo,
          }))
        )
          throw new Error('권리 정정 충돌')
      })
      rights = next
      return next
    }
    async function reviseState(
      change: Partial<
        Pick<EnterpriseSourceStateRevision, 'state' | 'reasonCode' | 'replacementRevisionId'>
      >,
    ) {
      const next = fixedEvidenceRevision({
        ...state,
        ...change,
        id: randomUUID(),
        parentRevisionId: state.id,
        revisionNo: state.revisionNo + 1,
      })
      await unitOfWork.run(async ({ evidence: repo }) => {
        if (
          !(await repo.saveSourceState(evidenceContext, {
            revision: next,
            expectedRevisionId: state.id,
            expectedGeneration: state.revisionNo,
          }))
        )
          throw new Error('상태 정정 충돌')
      })
      state = next
      return next
    }
    async function correctSource() {
      const next = fixedEvidenceRevision({
        ...source,
        id: randomUUID(),
        revisionNo: 2,
        parentRevisionId: source.id,
        sourceLocation: 'upload:corrected-cross-synthetic',
      })
      await unitOfWork.run(async ({ evidence: repo }) => {
        if (
          !(await repo.saveSourceRevision(evidenceContext, {
            revision: next,
            expectedRevisionId: source.id,
            expectedGeneration: 1,
          }))
        )
          throw new Error('원천 정정 충돌')
      })
      await reviseState({
        state: 'superseded',
        reasonCode: 'SOURCE_CORRECTED',
        replacementRevisionId: next.id,
      })
      return next
    }
    async function seedLedger(
      options: {
        boundary?: Partial<Pick<CostBoundaryRevision, 'period' | 'recognitionBasis' | 'target'>>
        missingApiAmount?: boolean
      } = {},
    ) {
      const cost = costFixture()
      const meta = { ...coverageScope, createdAt: MEASUREMENT_TIME, createdBy: USER_ID }
      const b = {
        ...cost.boundary,
        ...meta,
        period,
        target: {
          type: 'service' as const,
          serviceId: service.entityId,
          serviceRevisionId: service.id,
        },
      }
      const changedBoundary = { ...b, ...options.boundary }
      const boundary = { ...changedBoundary, payloadHash: computeTcaRevisionHash(changedBoundary) }
      const lines = cost.ledger.lines.map((line, index) => {
        const input = {
          ...line,
          ...meta,
          ...(index === 0 && options.missingApiAmount
            ? { originalAmount: unknownCost('API_AMOUNT_MISSING', ['apiAmount']) }
            : {}),
          evidence:
            index === 0
              ? [
                  {
                    ...coverageScope,
                    scope: 'organization' as const,
                    dataType: source.sourceKind,
                    revisionId: evidence.id,
                    applicabilityRevisionId: applicability.id,
                  },
                ]
              : line.evidence,
          servicePeriod: {
            ...line.servicePeriod,
            start: period.start,
            end: line.servicePeriod.end.replace('T00:00:00Z', 'T00:00:00.000Z'),
            timeZone: boundary.period.timeZone,
          },
        }
        return { ...input, payloadHash: computeTcaRevisionHash(input) }
      })
      const l = { ...cost.ledger, ...meta, lines }
      const ledger = { ...l, payloadHash: computeTcaRevisionHash(l) }
      await unitOfWork.run(async ({ costLedgers }) => {
        await costLedgers.insertLedger({
          ...coverageScope,
          id: ledger.entityId,
          currentRevisionId: null,
          generation: 0,
          createdAt: MEASUREMENT_TIME,
          updatedAt: MEASUREMENT_TIME,
          createdBy: USER_ID,
        })
        await costLedgers.insertBoundaryRevision(boundary)
        for (const line of lines) await costLedgers.insertCostLineRevision(line)
        if (
          !(await costLedgers.saveLedgerRevision(coverageScope, {
            revision: ledger,
            expectedRevisionId: null,
            expectedGeneration: 0,
          }))
        )
          throw new Error('원장 seed 충돌')
      })
      return { boundary, ledger }
    }
    return {
      database,
      scope: coverageScope,
      context: coverageContext,
      dataDirectory,
      unitOfWork,
      dependencies,
      routes,
      logs,
      definition,
      service,
      source,
      evidence,
      applicability,
      measurementFields,
      measurementText,
      valueFields,
      reviseRights,
      reviseState,
      correctSource,
      seedLedger,
      close: () => database.close(),
    }
  } catch (error) {
    await database.close()
    throw error
  }
}
