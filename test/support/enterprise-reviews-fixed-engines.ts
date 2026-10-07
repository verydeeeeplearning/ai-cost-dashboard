import { randomUUID } from 'node:crypto'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { Observations } from '@/application/enterprise/use-cases/observations'
import { EvaluateEconomicValue } from '@/application/enterprise/use-cases/evaluate-economic-value'
import { evaluateTca } from '@/application/tca/evaluate-tca'
import { readTcaEvidenceBindings } from '@/application/tca/fixed-evidence'
import { DrizzleEnterpriseObservationUnitOfWork } from '@/infrastructure/db/enterprise-observation-unit-of-work'
import { EnterpriseMeasurementParser } from '@/infrastructure/enterprise/measurement-parser'
import { EnterpriseRevenueParser } from '@/infrastructure/enterprise/revenue-parser'
import { recordEnterpriseObservationAudit } from '@/infrastructure/enterprise/observation-audit-recorder'
import { computeTcaRevisionHash } from '@/infrastructure/persistence/tca-ledger-schema'
import { enterpriseMeasurementRevisionHash } from '@/infrastructure/persistence/enterprise-measurement-schema'
import { parseTcaScenarioInput } from '@/infrastructure/persistence/tca-scenario-schema'
import { calculatedCost } from '@/domain/value-objects/cost-value'
import { fixture as costFixture, money } from '../unit/domain/tca/ledger-fixture'
import { measurementDefinition, measurementDataset, outcomeRow } from './enterprise-measurements'
import { syntheticScenario } from './application'
import { USER_ID } from './platform-db'
import type { createEnterpriseReviewFixture } from './enterprise-reviews'
import { REVIEW_PRIVATE_AMOUNT } from './enterprise-reviews'

/** 실제 공통 UoW와 evaluator로 합성 고정 실행을 만든다. 보고 GET에서는 계산하지 않는다. */
export async function seedReviewFixedEngines(
  f: Awaited<ReturnType<typeof createEnterpriseReviewFixture>>,
) {
  const cost = costFixture(),
    meta = { ...f.scope, createdBy: USER_ID, createdAt: f.time }
  const boundaryInput = {
    ...cost.boundary,
    ...meta,
    period: f.period,
    target: {
      type: 'service' as const,
      serviceId: f.service.service.id,
      serviceRevisionId: f.service.revision.id,
    },
  }
  const boundary = { ...boundaryInput, payloadHash: computeTcaRevisionHash(boundaryInput) }
  const ref = {
    ...f.scope,
    scope: 'organization' as const,
    dataType: f.source.sourceKind,
    revisionId: f.evidence.id,
    applicabilityRevisionId: f.applicability.id,
  }
  const lines = cost.ledger.lines.map((line, index) => {
    const input = {
      ...line,
      ...meta,
      servicePeriod: f.period,
      boundaryRevisionId: boundary.id,
      originalAmount:
        index === 0 ? calculatedCost(money(REVIEW_PRIVATE_AMOUNT)) : line.originalAmount,
      evidence: [ref],
      provenance: { sourceKind: f.source.sourceKind, syntheticDependency: true },
    }
    return { ...input, payloadHash: computeTcaRevisionHash(input) }
  })
  const ledgerInput = { ...cost.ledger, ...meta, lines }
  const ledger = { ...ledgerInput, payloadHash: computeTcaRevisionHash(ledgerInput) }
  await f.writeUnitOfWork.writeSnapshot(async (tx) => {
    await tx.costLedgers.insertLedger({
      ...meta,
      id: ledger.entityId,
      currentRevisionId: null,
      generation: 0,
      updatedAt: f.time,
    })
    await tx.costLedgers.insertBoundaryRevision(boundary)
    for (const line of lines) await tx.costLedgers.insertCostLineRevision(line)
    if (
      !(await tx.costLedgers.saveLedgerRevision(f.scope, {
        revision: ledger,
        expectedRevisionId: null,
        expectedGeneration: 0,
      }))
    )
      throw new Error('합성 원장 seed 충돌')
  })
  const scenario = parseTcaScenarioInput({
    ...syntheticScenario(),
    schemaVersion: 7,
    tca: {
      ...f.scope,
      boundaryRevisionId: boundary.id,
      boundaryHash: boundary.payloadHash,
      ledgerRevisionId: ledger.id,
      ledgerHash: ledger.payloadHash,
      policyVersion: 'tca-recognition/1',
      outcomeDefinitionRevisionId: null,
      outcome: { status: 'unknown', reasonCode: 'SYNTHETIC_REVIEW_FIXTURE' },
    },
  })
  const bindings = await f.writeUnitOfWork.readSnapshot(async (tx) => {
    const result = await readTcaEvidenceBindings(tx.evidence, boundary, lines)
    return Promise.all(
      result.map(async (binding) => ({
        ...binding,
        processingRights: await tx.evidence.requireCurrentRights(
          binding.binding.source.context,
          binding.binding.source.id,
          ['read', 'process', 'internal_report'],
          f.time,
        ),
      })),
    )
  })
  const tca = {
    ...meta,
    id: randomUUID(),
    document: await evaluateTca(
      { input: scenario, boundary, ledger, evidenceBindings: bindings },
      f.dependencies.hasher,
    ),
  }
  await f.writeUnitOfWork.writeSnapshot((tx) => tx.tcaEvaluations.insert(tca))

  const unitOfWork = new DrizzleEnterpriseObservationUnitOfWork(f.database.db)
  const dependencies = {
    unitOfWork,
    hasher: f.dependencies.hasher,
    ids: { next: randomUUID },
    capabilities: enterpriseCapabilities({ measurements: true, values: true, revenue: true }),
    measurementParser: new EnterpriseMeasurementParser(),
    revenueParser: new EnterpriseRevenueParser(),
    recordObservationAudit: recordEnterpriseObservationAudit,
  }
  const definitionInput = {
    ...measurementDefinition,
    ...meta,
    id: randomUUID(),
    entityId: randomUUID(),
    serviceId: f.service.service.id,
    period: f.period,
    reworkDeadline: f.period.end,
  }
  const definition = {
    ...definitionInput,
    payloadHash: enterpriseMeasurementRevisionHash(definitionInput),
  }
  await unitOfWork.run((tx) => tx.measurements.insertOutcomeDefinition(definition))
  const observations = new Observations(dependencies),
    mappingRevisionId = randomUUID()
  const measured = await observations.previewMeasurement(f.context, {
    scope: f.scope,
    fields: {
      serviceId: definition.serviceId,
      definitionRevisionId: definition.id,
      measurementKind: 'outcome',
      sourceRevisionId: f.source.id,
      mappingRevisionId,
      parserVersion: 'enterprise-measurement-json/1',
      period: f.period,
      populationId: definition.populationId!,
      unit: definition.unit,
      cohort: {
        ...measurementDataset([]).cohort,
        observedUntil: f.period.end,
        expectedPopulationCount: '1',
      },
      datumBasis: 'assumed',
      provenance: { sourceKind: f.source.sourceKind, syntheticDependency: true },
      completeness: { kind: 'complete' },
    },
    sourceText: JSON.stringify([
      outcomeRow({
        serviceId: definition.serviceId,
        definitionRevisionId: definition.id,
        period: f.period,
        occurredAt: f.time,
      }),
    ]),
    sourceLocation: 'upload:reviews-synthetic-outcome',
  })
  const validation = await observations.validateMeasurement(f.context, {
    scope: f.scope,
    importId: measured.import.id,
    expectedGeneration: 0,
    mappingRevisionId,
  })
  const dataset = await observations.confirmMeasurement(f.context, {
    scope: f.scope,
    importId: measured.import.id,
    expectedImportGeneration: 1,
    validationHash: validation.validationHash,
    expectedRevisionId: null,
    expectedGeneration: 0,
  })
  const claim = await observations.revise(f.context, {
    scope: f.scope,
    expectedRevisionId: null,
    expectedGeneration: 0,
    fields: {
      recordKind: 'value_claim',
      serviceId: definition.serviceId,
      period: f.period,
      currency: 'KRW',
      recognitionBasis: 'period_cost',
      scopeKey: 'tca',
      kind: 'cash_saving',
      amount: '60000000',
      effectKey: 'reviews-synthetic-effect',
      duplicateResolution: 'representative',
      state: 'draft',
      evidenceRevisionIds: [f.evidence.id],
      adjustments: [],
      syntheticDependency: true,
    },
  })
  const economic = await new EvaluateEconomicValue(dependencies).execute(f.context, {
    scope: f.scope,
    serviceId: definition.serviceId,
    costLedgerRevisionId: ledger.id,
    outcomeDatasetRevisionId: dataset.revision.id,
    valueRevisionIds: [claim.revision.id],
    investmentAssumption: '10000000',
  })
  return { boundary, ledger, tca, definition, dataset, economic, observations }
}
