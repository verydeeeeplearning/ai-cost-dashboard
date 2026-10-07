import { randomUUID } from 'node:crypto'
import { createTestDatabase } from './db'
import { seedPlatformIdentity, ORG_ID, USER_ID } from './platform-db'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { DrizzleEnterpriseObservationUnitOfWork } from '@/infrastructure/db/enterprise-observation-unit-of-work'
import { BusinessServices } from '@/application/enterprise/use-cases/services'
import { Observations } from '@/application/enterprise/use-cases/observations'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { EnterpriseMeasurementParser } from '@/infrastructure/enterprise/measurement-parser'
import { EnterpriseRevenueParser } from '@/infrastructure/enterprise/revenue-parser'
import { recordEnterpriseObservationAudit } from '@/infrastructure/enterprise/observation-audit-recorder'
import { enterpriseMeasurementRevisionHash } from '@/infrastructure/persistence/enterprise-measurement-schema'
import { computeTcaRevisionHash } from '@/infrastructure/persistence/tca-ledger-schema'
import { unknownCost } from '@/domain/value-objects/cost-value'
import type { CostLineRevision } from '@/domain/tca/cost-line'
import { measurementDefinition, measurementDataset, outcomeRow } from './enterprise-measurements'
import {
  evidenceIdentity,
  evidenceSource,
  evidenceRights,
  evidenceAvailable,
  evidenceCapture,
  evidenceBytes,
  evidenceRevision,
  fixedEvidenceRevision,
} from './enterprise-evidence'
import { fixture as costFixture } from '../unit/domain/tca/ledger-fixture'

/** customer enum/각 typed synthetic flag의 계약 시험이다. 모든 금액·측정·근거는 물리적으로 합성 mock이며 고객 효과가 아니다. */
export async function createObservationGapEconomicFixture() {
  const database = await createTestDatabase()
  try {
    await seedPlatformIdentity(database)
    const scope = { organizationId: ORG_ID, dataMode: 'customer' as const }
    const context = {
      actor: {
        kind: 'user' as const,
        userId: USER_ID,
        verifiedEmail: 'owner@example.com',
        memberships: [{ organizationId: ORG_ID, roles: ['admin' as const] }],
        platformRoles: [],
      },
      now: new Date('2026-11-01T00:00:00.000Z'),
      requestId: 'observations-gap-economic-mock',
    }
    const hasher = new Sha256Hasher(),
      ids = { next: randomUUID }
    const period = { ...measurementDefinition.period, timeZone: 'UTC' }
    const service = await new BusinessServices({
      unitOfWork: new DrizzleEnterpriseUnitOfWork(database.db),
      hasher,
      ids,
      capabilities: enterpriseCapabilities({ services: true }),
    }).create(context, {
      scope,
      fields: {
        name: '경제성 synthetic flag 계약의 합성 업무',
        purpose: '격리 DB의 입력 메타데이터 시험',
        ownerRole: '합성 담당',
        consumerScope: '합성 수락 완료',
        organizationalUnitId: null,
        effectivePeriod: period,
      },
    })
    const unitOfWork = new DrizzleEnterpriseObservationUnitOfWork(database.db)
    const evidenceContext = { ...scope, scope: 'organization' as const }
    const source = fixedEvidenceRevision({
      ...evidenceSource,
      context: evidenceContext,
      sourceKind: 'telemetry' as const,
    })
    const rights = fixedEvidenceRevision({ ...evidenceRights, sourceKind: source.sourceKind })
    const evidence = fixedEvidenceRevision({
      ...evidenceRevision,
      context: evidenceContext,
      provenance: { sourceKind: source.sourceKind, syntheticDependency: true },
    })
    const state = fixedEvidenceRevision({ ...evidenceAvailable, context: evidenceContext })
    const capture = fixedEvidenceRevision({ ...evidenceCapture, context: evidenceContext })
    const definitionInput = {
      ...measurementDefinition,
      ...scope,
      id: randomUUID(),
      entityId: randomUUID(),
      serviceId: service.service.id,
      period,
      createdAt: context.now.toISOString(),
    }
    const definition = {
      ...definitionInput,
      payloadHash: enterpriseMeasurementRevisionHash(definitionInput),
    }
    await unitOfWork.writeSnapshot(async (tx) => {
      await tx.measurements.insertOutcomeDefinition(definition)
      await tx.evidence.insertSource({ ...evidenceIdentity, context: evidenceContext })
      if (
        !(await tx.evidence.saveSourceRevision(evidenceContext, {
          revision: source,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }))
      )
        throw new Error('합성 source seed 충돌')
      if (
        !(await tx.evidence.saveRightsRevision(evidenceContext, {
          revision: rights,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }))
      )
        throw new Error('합성 rights seed 충돌')
      if (
        !(await tx.evidence.saveSourceState(evidenceContext, {
          revision: state,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }))
      )
        throw new Error('합성 state seed 충돌')
      await tx.evidence.insertCapture(capture, evidenceBytes)
      await tx.evidence.insertEvidence(evidence)
      await tx.evidence.insertApplicability(
        fixedEvidenceRevision({
          id: randomUUID(),
          entityId: randomUUID(),
          revisionNo: 1,
          parentRevisionId: null,
          schemaVersion: 1,
          payloadHash: '0'.repeat(64),
          createdAt: context.now.toISOString(),
          createdBy: USER_ID,
          context: evidenceContext,
          evidenceContext,
          evidenceRevisionId: evidence.id,
          target: {
            type: 'business_service',
            entityId: service.service.id,
            revisionId: service.revision.id,
          },
          status: 'exact',
          reviewedAs: 'general_reference',
          differences: [],
          reason: '합성 경제성 계약의 업무 연결',
          reviewerId: USER_ID,
          reviewedAt: context.now.toISOString(),
        }),
      )
    })
    const dependencies = {
      unitOfWork,
      ids,
      hasher,
      capabilities: enterpriseCapabilities({ measurements: true, values: true }),
      measurementParser: new EnterpriseMeasurementParser(),
      revenueParser: new EnterpriseRevenueParser(),
      recordObservationAudit: recordEnterpriseObservationAudit,
    }
    const observations = new Observations(dependencies)
    async function dataset(synthetic: boolean) {
      const row = outcomeRow({
        serviceId: service.service.id,
        definitionRevisionId: definition.id,
        sourceRecordKey: randomUUID(),
        outcomeId: randomUUID(),
        period,
      })
      const fields = {
        serviceId: service.service.id,
        definitionRevisionId: definition.id,
        measurementKind: 'outcome' as const,
        sourceRevisionId: source.id,
        mappingRevisionId: randomUUID(),
        parserVersion: 'enterprise-measurement-json/1',
        period,
        populationId: definition.populationId,
        unit: definition.unit,
        cohort: {
          ...measurementDataset([]).cohort,
          cohortId: randomUUID(),
          expectedPopulationCount: '1',
        },
        datumBasis: 'assumed' as const,
        provenance: { sourceKind: source.sourceKind, syntheticDependency: synthetic },
        completeness: { kind: 'complete' as const },
      }
      const preview = await observations.previewMeasurement(context, {
        scope,
        fields,
        sourceText: JSON.stringify([row]),
        sourceLocation: 'upload:observations-gap-economic-mock',
      })
      const validated = await observations.validateMeasurement(context, {
        scope,
        importId: preview.import.id,
        expectedGeneration: 0,
        mappingRevisionId: fields.mappingRevisionId,
      })
      return observations.confirmMeasurement(context, {
        scope,
        importId: preview.import.id,
        expectedImportGeneration: 1,
        validationHash: validated.validationHash,
        expectedRevisionId: null,
        expectedGeneration: 0,
      })
    }
    async function ledger(synthetic: boolean, allUnknown = false) {
      const cost = costFixture(),
        now = context.now.toISOString()
      const meta = { ...scope, createdAt: now, createdBy: USER_ID }
      const boundaryInput = {
        ...cost.boundary,
        ...meta,
        id: randomUUID(),
        entityId: randomUUID(),
        period,
        target: {
          type: 'service' as const,
          serviceId: service.service.id,
          serviceRevisionId: service.revision.id,
        },
      }
      const boundary = { ...boundaryInput, payloadHash: computeTcaRevisionHash(boundaryInput) }
      const entities = new Map(cost.ledger.lines.map((line) => [line.entityId, randomUUID()]))
      const events = new Map(cost.ledger.lines.map((line) => [line.economicEventId, randomUUID()]))
      const lines = cost.ledger.lines.map((line) => {
        const input: CostLineRevision = {
          ...line,
          ...meta,
          id: randomUUID(),
          entityId: entities.get(line.entityId)!,
          boundaryRevisionId: boundary.id,
          economicEventId: events.get(line.economicEventId)!,
          includedInLineId: line.includedInLineId ? entities.get(line.includedInLineId)! : null,
          provenance: {
            sourceKind: synthetic ? 'synthetic_fixture' : 'user_assumption',
            syntheticDependency: synthetic,
          },
          originalAmount:
            allUnknown && line.inclusion !== 'included_in_other'
              ? unknownCost('GAP_AMOUNT_MISSING', [line.sourceLineKey + '.amount'])
              : line.originalAmount,
          servicePeriod: { ...line.servicePeriod, start: period.start, timeZone: period.timeZone },
        }
        return { ...input, payloadHash: computeTcaRevisionHash(input) }
      })
      const ledgerInput = {
        ...cost.ledger,
        ...meta,
        id: randomUUID(),
        entityId: randomUUID(),
        boundaryRevisionId: boundary.id,
        lines,
      }
      const fixed = { ...ledgerInput, payloadHash: computeTcaRevisionHash(ledgerInput) }
      await unitOfWork.writeSnapshot(async (tx) => {
        await tx.costLedgers.insertLedger({
          ...scope,
          id: fixed.entityId,
          currentRevisionId: null,
          generation: 0,
          createdAt: now,
          updatedAt: now,
          createdBy: USER_ID,
        })
        await tx.costLedgers.insertBoundaryRevision(boundary)
        for (const line of lines) await tx.costLedgers.insertCostLineRevision(line)
        if (
          !(await tx.costLedgers.saveLedgerRevision(scope, {
            revision: fixed,
            expectedRevisionId: null,
            expectedGeneration: 0,
          }))
        )
          throw new Error('합성 ledger seed 충돌')
      })
      return fixed
    }
    async function claim(synthetic: boolean) {
      return observations.revise(context, {
        scope,
        expectedRevisionId: null,
        expectedGeneration: 0,
        fields: {
          recordKind: 'value_claim',
          serviceId: service.service.id,
          period,
          currency: 'KRW',
          recognitionBasis: 'period_cost',
          scopeKey: 'tca',
          kind: 'cash_saving',
          amount: '60000000',
          effectKey: randomUUID(),
          duplicateResolution: 'representative',
          state: 'draft',
          evidenceRevisionIds: [evidence.id],
          adjustments: [],
          syntheticDependency: synthetic,
        },
      })
    }
    return { scope, context, database, service, dependencies, observations, dataset, ledger, claim }
  } catch (error) {
    await database.close()
    throw error
  }
}
