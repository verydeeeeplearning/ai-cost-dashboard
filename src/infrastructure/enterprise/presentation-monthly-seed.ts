import 'server-only'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { EnterpriseMeasurement } from '@/domain/enterprise/measurement-record'
import type { PresentationSeedReceipt } from '@/application/enterprise/dtos/presentation-cases'
import type { EnterpriseServiceApiDependencies } from '@/infrastructure/http/routes/enterprise-services-api'
import type { EnterpriseObservationApiDependencies } from '@/infrastructure/http/routes/enterprise-observations-api'
import type { EnterpriseEvidenceApiDependencies } from '@/infrastructure/http/routes/enterprise-evidence-api'
import { createEnterpriseTcaLedgerRoutes } from '@/infrastructure/http/routes/enterprise-tca-ledgers-api'
import { TCA_CATEGORIES } from '@/domain/tca/cost-boundary-revision'
import { PlatformError } from '@/application/platform/platform-errors'
import { readPresentationDataset } from './presentation-case-catalog'
import { createPresentationSeedCommands } from './presentation-seed-commands'
import { seedPresentationMonthlyOutcomes } from './presentation-monthly-outcomes'
import { seedPresentationAssumptionEvidence } from './presentation-assumption-evidence'
import {
  seedPresentationMeasurement,
  presentationMeasurementMappingId,
  type PresentationMeasurementView,
} from './presentation-measurement-seed'
import { createPresentationMonthlyInputs } from './presentation-monthly-inputs'
import {
  presentationTcaLedgerViewSchema,
  seedPresentationTcaEvaluation,
  type PresentationTcaSeedDependencies,
} from './presentation-tca-seed'
import type { TcaLedgerView } from '@/application/tca/ledger-commands'

/** 12개 업무의 독립된 월별 모집단에 일반 관측·원장 명령을 사용합니다. */
export async function seedPresentationMonthlyObservations(
  serviceDeps: EnterpriseServiceApiDependencies,
  observationDeps: EnterpriseObservationApiDependencies,
  evidenceDeps: EnterpriseEvidenceApiDependencies,
  tcaDeps: PresentationTcaSeedDependencies,
  input: EnterpriseScope & {
    readonly sessionId: string
    readonly datasetVersion: string
    readonly origin: string
    readonly services: PresentationSeedReceipt['services']
    readonly selections?: readonly { readonly serviceKey: string; readonly month: string }[]
  },
) {
  const dataset = readPresentationDataset()
  if (dataset.version !== input.datasetVersion) throw new PlatformError('NOT_FOUND')
  if (input.selections?.some((row) => !dataset.observationMonths.includes(row.month)))
    throw new PlatformError('MALFORMED_REQUEST')
  const commands = createPresentationSeedCommands(serviceDeps.hasher, input)
  const outcomes = await seedPresentationMonthlyOutcomes(serviceDeps, {
    ...input,
    selections:
      input.selections ??
      dataset.services.flatMap((service) =>
        dataset.observationMonths.map((month) => ({ serviceKey: service.key, month })),
      ),
  })
  const result = []
  for (const outcome of outcomes) {
    const raw = createPresentationMonthlyInputs(
      dataset.services.find((row) => row.key === outcome.serviceKey)!,
      outcome.month,
    )
    const key = `${outcome.serviceKey}:${outcome.month}`
    const mapping = {
      plannedQuality: await presentationMeasurementMappingId(
        serviceDeps.hasher,
        input,
        `${key}:planned-quality`,
      ),
      actualQuality: await presentationMeasurementMappingId(
        serviceDeps.hasher,
        input,
        `${key}:actual-quality`,
      ),
      baselineLabor: await presentationMeasurementMappingId(
        serviceDeps.hasher,
        input,
        `${key}:baseline-labor`,
      ),
      actualLabor: await presentationMeasurementMappingId(
        serviceDeps.hasher,
        input,
        `${key}:actual-labor`,
      ),
    }
    const source = await seedPresentationAssumptionEvidence(evidenceDeps, {
      ...input,
      key: `monthly:${key}`,
      title: `${dataset.services.find((row) => row.key === outcome.serviceKey)!.name} · ${outcome.month} 업무 기록`,
      unit: outcome.definition.unit,
      population: outcome.populationId,
      boundary: JSON.stringify({
        period: outcome.period,
        inputs: raw,
        mapping: { parserVersion: 'enterprise-measurement-json/1', revisions: mapping },
        missingReason: raw.actual === null ? '기간 자료 미입수' : null,
        timestamps: {
          sourcePlanAsOf: raw.planOrigin.asOf,
          sourcePlanBasis: raw.planOrigin.basis,
          platformFrozenBeforePeriodConfirmed: false,
        },
      }),
      target: {
        type: 'business_service',
        entityId: outcome.service.entityId,
        revisionId: outcome.service.revisionId,
      },
    })
    const occurredAt = new Date(Date.parse(outcome.period.end) - 1).toISOString()
    const rowContext = {
      serviceId: outcome.service.entityId,
      definitionRevisionId: outcome.definition.id,
      populationId: outcome.populationId,
      period: outcome.period,
      occurredAt,
    }
    const cohort = {
      cohortId: outcome.populationId,
      basis: 'cohort_complete' as const,
      closed: true,
      observedUntil: outcome.period.end,
      expectedPopulationCount: raw.demand,
    }
    const quality = (values: typeof raw.planned): readonly EnterpriseMeasurement[] => [
      {
        ...rowContext,
        sourceRecordKey: `${key}:quality`,
        kind: 'quality',
        evaluationStage: 'joint_quality_slo',
        populationCount: raw.demand,
        eligibleCount: raw.demand,
        missingCount: '0',
        qualityPassedCount: values.qualityPassed,
        sloPassedCount: values.sloPassed,
        jointPassedCount: values.jointPassed,
        jointBasis: 'direct_joint',
        sampleMethod: 'full_population',
      },
    ]
    const labor = (
      values: typeof raw.planned,
      phase: 'baseline' | 'alternative',
    ): readonly EnterpriseMeasurement[] =>
      Object.entries(values.labor).map(([roleId, quantity]) => ({
        ...rowContext,
        sourceRecordKey: `${key}:${phase}:${roleId}`,
        kind: 'labor',
        roleId,
        economicEventId: `${input.sessionId}:${key}:${phase}:${roleId}`,
        phase,
        value: { status: 'known', quantity, unit: 'person_minute' },
      }))
    const measurement = (
      name: keyof typeof mapping,
      kind: 'quality' | 'labor',
      records: readonly EnterpriseMeasurement[],
      previous?: PresentationMeasurementView,
    ) =>
      seedPresentationMeasurement(observationDeps, {
        ...input,
        key: `${key}:${name}`,
        definition: outcome.definition,
        source,
        mappingRevisionId: mapping[name],
        kind,
        unit: kind === 'labor' ? 'person_minute' : outcome.definition.unit,
        records,
        cohort,
        ...(previous ? { previous } : {}),
      })
    const plannedQuality = await measurement('plannedQuality', 'quality', quality(raw.planned))
    const baselineLabor = await measurement(
      'baselineLabor',
      'labor',
      labor(raw.planned, 'baseline'),
    )
    const actualQuality =
      raw.actual === null
        ? null
        : await measurement('actualQuality', 'quality', quality(raw.actual), plannedQuality)
    const actualLabor =
      raw.actual === null
        ? null
        : await measurement('actualLabor', 'labor', labor(raw.actual, 'alternative'), baselineLabor)
    const tcaRoutes = createEnterpriseTcaLedgerRoutes(tcaDeps)
    const cost = async (phase: string, amount: string, previous?: TcaLedgerView) => {
      const boundary = {
        target: {
          type: 'service',
          serviceId: outcome.service.entityId,
          serviceRevisionId: outcome.service.revisionId,
        },
        period: outcome.period,
        reportingCurrency: 'KRW',
        recognitionBasis: 'period_cost',
        taxonomyVersion: 'tca-taxonomy/1',
        taxPolicy: 'exclude',
        fxPolicyRevisionId: null,
        allocationPolicyRevisionId: null,
        categoryScope: TCA_CATEGORIES.map((categoryId) => ({
          categoryId,
          status: categoryId === 'model_api' ? 'included' : 'excluded',
          reason:
            categoryId === 'model_api'
              ? null
              : '월별 공급 비용 집계의 범위 밖이며 전체 운영비가 없다는 뜻이 아닙니다.',
          ownerRole: '업무운영',
        })),
        expectedInputs: [{ key: 'monthly-supply-cost', categoryId: 'model_api', required: true }],
      }
      const line = {
        sourceLineKey: 'monthly-supply-cost',
        categoryId: 'model_api',
        legacyComponent: 'compute',
        tags: [`presentation-monthly/${key}`, `basis/${raw.costScope}`],
        chargeType: 'charge',
        originalAmount: { status: 'calculated', value: { amount, currency: 'KRW' } },
        fx: null,
        quantity: null,
        rate: null,
        rateUnitQuantity: null,
        servicePeriod: outcome.period,
        cashDate: null,
        recognitionPolicy: 'as_reported',
        recurrence: 'recurring',
        inclusion: 'separate',
        includedInLineKey: null,
        scope: { kind: 'unallocated' },
        ownerRole: '업무운영',
        taxRecoverable: null,
        evidence: [source.ref],
        assumptions: [
          '기간·업무에 한정한 공급 비용 집계 입력입니다. 실제 청구·원인 분해·전체 TCA·지급·실현 절감을 확인한 값이 아닙니다.',
        ],
      }
      const params = {
        organizationId: input.organizationId.toLowerCase(),
        ...(previous ? { ledgerId: previous.ledgerId } : {}),
      }
      const path = `/api/organizations/${params.organizationId}/enterprise/tca-ledgers${previous ? `/${previous.ledgerId}/revisions` : ''}`
      const ledger = presentationTcaLedgerViewSchema.parse(
        await commands.send(
          previous ? tcaRoutes.tcaLedgerRevise : tcaRoutes.tcaLedgerCreate,
          path,
          params,
          {
            dataMode: 'demo',
            boundary,
            lines: [line],
            ...(previous
              ? {
                  expectedRevisionId: previous.revision.id,
                  expectedGeneration: previous.generation,
                }
              : {}),
          },
          'monthly-cost-ledger',
          `${key}:${phase}`,
        ),
      )
      const evaluation = await seedPresentationTcaEvaluation(tcaDeps, {
        ...input,
        key: `monthly:${key}:${phase}`,
        ledger,
      })
      return { ledger, evaluation }
    }
    const planned = await cost('planned', raw.planned.reportedPeriodCost)
    const actual = raw.actual === null ? null : await cost('actual', raw.actual.reportedPeriodCost)
    const corrected =
      raw.correctedCost === null || !actual
        ? null
        : await cost('corrected', raw.correctedCost, actual.ledger)
    result.push({
      serviceKey: outcome.serviceKey,
      month: outcome.month,
      inputs: raw,
      outcome,
      source,
      plannedQuality,
      actualQuality,
      baselineLabor,
      actualLabor,
      costs: { planned, actual, corrected },
    })
  }
  return result
}
