import 'server-only'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { EnterpriseMeasurement } from '@/domain/enterprise/measurement-record'
import type { ObservationRevision } from '@/domain/enterprise/observation-record'
import type { PresentationSeedReceipt } from '@/application/enterprise/dtos/presentation-cases'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseServiceApiDependencies } from '@/infrastructure/http/routes/enterprise-services-api'
import {
  createEnterpriseObservationRoutes,
  type EnterpriseObservationApiDependencies,
} from '@/infrastructure/http/routes/enterprise-observations-api'
import type { EnterpriseEvidenceApiDependencies } from '@/infrastructure/http/routes/enterprise-evidence-api'
import { observationRevisionSchema } from '@/infrastructure/persistence/enterprise-observation-schema'
import { seedPresentationMonthlyOutcomes } from './presentation-monthly-outcomes'
import { createPresentationSeedCommands } from './presentation-seed-commands'
import { readPresentationDataset } from './presentation-case-catalog'
import { seedPresentationAssumptionEvidence } from './presentation-assumption-evidence'
import {
  seedPresentationMeasurement,
  presentationMeasurementMappingId,
  type PresentationMeasurementView,
} from './presentation-measurement-seed'
import type { seedPresentationMonthlyObservations } from './presentation-monthly-seed'

type Outcome = Awaited<ReturnType<typeof seedPresentationMonthlyOutcomes>>[number]
type Economic = Extract<ObservationRevision, { recordKind: 'economic_evaluation' }>
interface PreparedQuality {
  readonly catalogKey: string
  readonly outcomes: readonly Outcome[]
  readonly datasets: readonly PresentationMeasurementView[]
  readonly economic?: { readonly revision: Economic }
}

/** 업무 전체 월간 집계와 별도 평가 모집단을 구분하는 원시 자료를 준비합니다. */
export async function seedPresentationQualityCases(
  serviceDeps: EnterpriseServiceApiDependencies,
  deps: EnterpriseObservationApiDependencies,
  evidenceDeps: EnterpriseEvidenceApiDependencies,
  input: EnterpriseScope & {
    readonly sessionId: string
    readonly datasetVersion: string
    readonly origin: string
    readonly services: PresentationSeedReceipt['services']
    readonly monthly: Awaited<ReturnType<typeof seedPresentationMonthlyObservations>>
  },
): Promise<readonly PreparedQuality[]> {
  const dataset = readPresentationDataset()
  if (dataset.version !== input.datasetVersion) throw new PlatformError('NOT_FOUND')
  const monthly = input.monthly.find((row) => row.serviceKey === 'U12' && row.month === '2026-09')
  if (
    !monthly ||
    monthly.costs.planned.ledger.organizationId !== input.organizationId.toLowerCase() ||
    monthly.costs.planned.ledger.dataMode !== 'demo'
  )
    throw new PlatformError('NOT_FOUND')
  const definitions = dataset.cases.filter((row) => row.family === 'H')
  const outcomes = await seedPresentationMonthlyOutcomes(serviceDeps, {
    ...input,
    selections: definitions.flatMap((row) =>
      (row.key === 'CS-H05' ? ['h05-a', 'h05-b'] : [row.key.toLowerCase().slice(3)]).map(
        (cohortKey) => ({
          serviceKey: row.serviceKey,
          month: '2026-09',
          cohortKey,
          passRates: { quality: row.key === 'CS-H04' ? '0.98' : '0.95', slo: '0.95' },
        }),
      ),
    ),
  })
  const commands = createPresentationSeedCommands(deps.hasher, input)
  const prepared: PreparedQuality[] = []
  for (const row of definitions) {
    const selected = outcomes.filter(
      (outcome) =>
        outcome.serviceKey === row.serviceKey &&
        (row.key === 'CS-H05'
          ? outcome.cohortKey?.startsWith('h05-')
          : outcome.cohortKey === row.key.toLowerCase().slice(3)),
    )
    const primary = selected[0]!
    if (!primary) throw new PlatformError('INTEGRITY_VIOLATION')
    const mappingNames =
      row.key === 'CS-H05'
        ? ['sample-a', 'full-b']
        : ['CS-H04', 'CS-H06'].includes(row.key)
          ? ['quality', 'baseline-labor', 'actual-labor']
          : [row.key === 'CS-H03' ? 'outcomes' : 'quality']
    const mappings = Object.fromEntries(
      await Promise.all(
        mappingNames.map(
          async (name) =>
            [
              name,
              await presentationMeasurementMappingId(deps.hasher, input, `${row.key}:${name}`),
            ] as const,
        ),
      ),
    )
    const source = await seedPresentationAssumptionEvidence(evidenceDeps, {
      ...input,
      key: `${row.key}:measurement`,
      title: row.title,
      unit: primary.definition.unit,
      population: selected.map((value) => value.populationId).join(', '),
      boundary: JSON.stringify({
        period: primary.period,
        definitionRevisions: selected.map((value) => value.definition.id),
        condition: row.conditionSummary,
        parserVersion: 'enterprise-measurement-json/1',
        mappingRevisions: mappings,
        parameters:
          row.key === 'CS-H03'
            ? {
                uniqueRequests: 1000,
                retryFirstRequests: 250,
                failedLastRequests: 50,
                attemptLimit: 2,
              }
            : row.key === 'CS-H04'
              ? {
                  automaticDrafts: 1000,
                  humanReprocessed: 200,
                  operatorMinutes: '2000',
                  reviewMinutes: '1500',
                  reworkMinutes: '2400',
                }
              : row.key === 'CS-H06'
                ? {
                    baselineMinutes: '10000',
                    alternativeMinutes: '6400',
                    cashEvidence: null,
                    investmentEvidence: null,
                    realizedValue: null,
                  }
                : row.key === 'CS-H05'
                  ? {
                      groups: ['구매 계약 검토400건 표본', '구매 일반 검토600건 전체 집계'],
                      comparisonScope: 'different_population_and_definition',
                    }
                  : {
                      population: '1000',
                      qualityPassed: row.key === 'CS-H01' ? '900' : '980',
                      sloPassed: row.key === 'CS-H01' ? '1000' : '850',
                      jointPassed: row.key === 'CS-H01' ? '900' : '840',
                    },
      }),
      target: {
        type: 'business_service',
        entityId: primary.service.entityId,
        revisionId: primary.service.revisionId,
      },
    })
    const datasets: PresentationMeasurementView[] = []
    const qualityRows = (
      outcome: Outcome,
      population: string,
      qualityPassed: string,
      sloPassed: string,
      jointPassed: string,
      sample: 'full_population' | 'sampled' = 'full_population',
      eligible = population,
    ): readonly EnterpriseMeasurement[] => [
      {
        sourceRecordKey: `${row.key}:${outcome.cohortKey}:quality`,
        serviceId: outcome.service.entityId,
        definitionRevisionId: outcome.definition.id,
        populationId: outcome.populationId,
        period: outcome.period,
        occurredAt: '2026-09-30T17:00:00+09:00',
        kind: 'quality',
        evaluationStage: 'joint_quality_slo',
        populationCount: population,
        eligibleCount: eligible,
        missingCount: '0',
        qualityPassedCount: qualityPassed,
        sloPassedCount: sloPassed,
        jointPassedCount: jointPassed,
        jointBasis: 'direct_joint',
        sampleMethod: sample,
      },
    ]
    const capture = async (
      outcome: Outcome,
      kind: 'quality' | 'outcome' | 'labor',
      records: readonly EnterpriseMeasurement[],
      name: string,
      expected = '1000',
      previous?: PresentationMeasurementView,
    ) =>
      seedPresentationMeasurement(deps, {
        ...input,
        key: `${row.key}:${name}`,
        definition: outcome.definition,
        source,
        mappingRevisionId: mappings[name]!,
        kind,
        unit: kind === 'labor' ? 'person_minute' : outcome.definition.unit,
        records,
        cohort: {
          cohortId: outcome.populationId,
          basis: 'cohort_complete',
          closed: true,
          observedUntil: outcome.period.end,
          expectedPopulationCount: expected,
        },
        ...(previous ? { previous } : {}),
      })
    const laborRows = (
      phase: 'baseline' | 'alternative',
      amounts: Readonly<Record<string, string>>,
    ): readonly EnterpriseMeasurement[] =>
      Object.entries(amounts).map(([roleId, quantity]) => ({
        sourceRecordKey: `${row.key}:${phase}:${roleId}`,
        serviceId: primary.service.entityId,
        definitionRevisionId: primary.definition.id,
        populationId: primary.populationId,
        period: primary.period,
        occurredAt: '2026-09-30T17:00:00+09:00',
        kind: 'labor',
        phase,
        roleId,
        economicEventId: `${input.sessionId}:${row.key}:${phase}:${roleId}`,
        value: { status: 'known', quantity, unit: 'person_minute' },
      }))
    if (row.key === 'CS-H01')
      datasets.push(
        await capture(
          primary,
          'quality',
          qualityRows(primary, '1000', '900', '1000', '900'),
          'quality',
        ),
      )
    if (row.key === 'CS-H02')
      datasets.push(
        await capture(
          primary,
          'quality',
          qualityRows(primary, '1000', '980', '850', '840'),
          'quality',
        ),
      )
    if (row.key === 'CS-H03') {
      const rows: EnterpriseMeasurement[] = []
      for (let i = 0; i < 1000; i++) {
        const accepted = i >= 250 && i < 950
        const base = {
          serviceId: primary.service.entityId,
          definitionRevisionId: primary.definition.id,
          populationId: primary.populationId,
          period: primary.period,
          kind: 'outcome' as const,
          evaluationStage: 'joint_quality_slo' as const,
          outcomeId: `${row.key}:${i}`,
          sloPassed: true,
          jointBasis: 'direct_joint' as const,
          acceptedDraft: null,
        }
        rows.push({
          ...base,
          sourceRecordKey: `${row.key}:${i}:1`,
          occurredAt: '2026-09-20T10:00:00+09:00',
          attemptNo: 1,
          status: accepted ? 'accepted' : 'rejected',
          qualityPassed: accepted,
        })
        if (i < 250)
          rows.push({
            ...base,
            sourceRecordKey: `${row.key}:${i}:2`,
            occurredAt: '2026-09-20T10:01:00+09:00',
            attemptNo: 2,
            status: 'accepted',
            qualityPassed: true,
          })
      }
      datasets.push(await capture(primary, 'outcome', rows, 'outcomes'))
    }
    if (row.key === 'CS-H04') {
      datasets.push(
        await capture(
          primary,
          'quality',
          qualityRows(primary, '1000', '990', '1000', '990'),
          'quality',
        ),
      )
      const baseline = await capture(
        primary,
        'labor',
        laborRows('baseline', { operator: '6500', review: '1500', rework: '0' }),
        'baseline-labor',
      )
      const actual = await capture(
        primary,
        'labor',
        laborRows('alternative', { operator: '2000', review: '1500', rework: '2400' }),
        'actual-labor',
        '1000',
        baseline,
      )
      datasets.push(actual, baseline)
    }
    if (row.key === 'CS-H05') {
      datasets.push(
        await capture(
          primary,
          'quality',
          qualityRows(primary, '1000', '380', '400', '380', 'sampled', '400'),
          'sample-a',
        ),
      )
      datasets.push(
        await capture(
          selected[1]!,
          'quality',
          qualityRows(selected[1]!, '600', '570', '600', '570'),
          'full-b',
          '600',
        ),
      )
    }
    let economic: PreparedQuality['economic']
    if (row.key === 'CS-H06') {
      const quality = await capture(
        primary,
        'quality',
        qualityRows(primary, '1000', '960', '1000', '960'),
        'quality',
      )
      const baseline = await capture(
        primary,
        'labor',
        laborRows('baseline', { operator: '8000', review: '2000' }),
        'baseline-labor',
      )
      const actual = await capture(
        primary,
        'labor',
        laborRows('alternative', { operator: '4400', review: '2000' }),
        'actual-labor',
        '1000',
        baseline,
      )
      datasets.push(quality, actual, baseline)
      const revision = observationRevisionSchema.parse(
        await commands.send(
          createEnterpriseObservationRoutes(deps).economicEvaluate,
          `/api/organizations/${input.organizationId.toLowerCase()}/enterprise/economic-evaluations`,
          { organizationId: input.organizationId.toLowerCase() },
          {
            dataMode: 'demo',
            serviceId: primary.service.entityId,
            costLedgerRevisionId: monthly.costs.planned.ledger.revision.id,
            outcomeDatasetRevisionId: quality.revision.id,
            valueRevisionIds: [],
            investmentAssumption: null,
          },
          'quality-economic',
          row.key,
        ),
      )
      if (revision.recordKind !== 'economic_evaluation')
        throw new PlatformError('INTEGRITY_VIOLATION')
      economic = { revision }
    }
    prepared.push({
      catalogKey: row.key,
      outcomes: selected,
      datasets,
      ...(economic ? { economic } : {}),
    })
  }
  return prepared
}
