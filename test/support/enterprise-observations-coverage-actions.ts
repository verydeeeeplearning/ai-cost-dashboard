import { randomUUID } from 'node:crypto'
import { expect } from 'vitest'
import {
  Observations,
  type MeasurementPreviewFields,
  type RevenuePreviewFields,
} from '@/application/enterprise/use-cases/observations'
import type {
  ObservationFields,
  ObservationViewDto,
} from '@/application/enterprise/dtos/observations'
import type { EnterpriseMeasurement } from '@/domain/enterprise/measurement-record'
import type { OutcomeDefinitionRevision } from '@/domain/enterprise/outcome-definition'
import type { RevenueRow } from '@/domain/enterprise/revenue-dataset'
import type { CommercialPlanFields } from '@/domain/enterprise/service-commercial-plan'
import { computeBusinessServiceRevisionHash } from '@/infrastructure/persistence/business-service-schema'
import { enterpriseMeasurementRevisionHash } from '@/infrastructure/persistence/enterprise-measurement-schema'
import { createObservationCoverageFixture } from './enterprise-observations-coverage'
import { callRoute, type RouteHandler, type RouteResponse } from './http'

export type CoverageFixture = Awaited<ReturnType<typeof createObservationCoverageFixture>>
export const observations = (f: CoverageFixture) => new Observations(f.dependencies)

/** 업무 head·불변 개정·원문·감사·멱등 저장을 함께 비교한다. 테스트가 바꾸는 membership은 제외한다. */
export async function observationStoredState(f: CoverageFixture) {
  const tables = [
    'observation_entities',
    'observation_revisions',
    'observation_revenue_imports',
    'observation_economic_value_revisions',
    'measurement_imports',
    'measurement_datasets',
    'measurement_dataset_revisions',
    'audit_events',
    'idempotency_keys',
  ]
  const state: Record<string, unknown> = {}
  for (const table of tables) {
    const rows = await f.database.client.query<{ row: unknown }>(
      'select to_jsonb(t) as row from ' + table + ' t order by to_jsonb(t)::text',
    )
    state[table] = rows.rows.map((row) => row.row)
  }
  return state
}

export async function coverageHttp(
  f: CoverageFixture,
  handler: RouteHandler,
  body?: unknown,
  params: Record<string, string> = {},
  key = randomUUID(),
  extraQuery = '',
) {
  const request = new Request(
    'https://example.test/api/organizations/' +
      f.scope.organizationId +
      '/enterprise/coverage?dataMode=' +
      f.scope.dataMode +
      extraQuery,
    {
      method: body === undefined ? 'GET' : 'POST',
      headers:
        body === undefined
          ? {}
          : {
              Origin: 'https://example.test',
              Authorization: 'Bearer synthetic-coverage-local',
              'Content-Type': 'application/json',
              'Idempotency-Key': key,
            },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    },
  )
  return callRoute(handler, request, { organizationId: f.scope.organizationId, ...params })
}
export function coveragePassed<T>(r: RouteResponse, status = 201): T {
  expect(r.status, JSON.stringify(r.body)).toBe(status)
  return r.body as T
}
export async function coverageRevise(
  f: CoverageFixture,
  fields: ObservationFields,
  prior?: ObservationViewDto,
) {
  return observations(f).revise(f.context, {
    scope: f.scope,
    fields,
    expectedRevisionId: prior?.revision.id ?? null,
    expectedGeneration: prior?.generation ?? 0,
    ...(prior ? { entityId: prior.revision.entityId } : {}),
  })
}
export async function coverageMeasurement(
  f: CoverageFixture,
  fields: Partial<MeasurementPreviewFields> = {},
  records?: readonly EnterpriseMeasurement[],
) {
  const u = observations(f)
  const preview = await u.previewMeasurement(f.context, {
    scope: f.scope,
    fields: { ...f.measurementFields(), ...fields },
    sourceText: records ? JSON.stringify(records) : f.measurementText(),
    sourceLocation: 'upload:coverage-synthetic-measurements',
  })
  const validated = await u.validateMeasurement(f.context, {
    scope: f.scope,
    importId: preview.import.id,
    expectedGeneration: 0,
    mappingRevisionId: preview.import.mappingRevisionId,
  })
  const dataset = await u.confirmMeasurement(f.context, {
    scope: f.scope,
    importId: preview.import.id,
    expectedImportGeneration: 1,
    validationHash: validated.validationHash,
    expectedRevisionId: null,
    expectedGeneration: 0,
  })
  return { preview, validated, dataset }
}
export async function coverageDefinition(
  f: CoverageFixture,
  fields: Partial<OutcomeDefinitionRevision> = {},
) {
  const input = { ...f.definition, ...fields, id: randomUUID(), entityId: randomUUID() }
  const definition = { ...input, payloadHash: enterpriseMeasurementRevisionHash(input) }
  await f.unitOfWork.writeSnapshot((tx) => tx.measurements.insertOutcomeDefinition(definition))
  return definition
}
export async function coverageService(f: CoverageFixture) {
  const input = { ...f.service, id: randomUUID(), entityId: randomUUID() }
  const revision = { ...input, payloadHash: computeBusinessServiceRevisionHash(input) }
  await f.unitOfWork.writeSnapshot(async (tx) => {
    await tx.services.insert({
      ...f.scope,
      id: revision.entityId,
      currentRevisionId: null,
      generation: 0,
      createdAt: revision.createdAt,
      updatedAt: revision.createdAt,
      createdBy: revision.createdBy,
      archivedAt: null,
    })
    expect(
      await tx.services.saveRevision(f.scope, {
        serviceId: revision.entityId,
        revision,
        expectedRevisionId: null,
        expectedGeneration: 0,
      }),
    ).toBe(true)
  })
  return revision
}
export async function coverageSegment(f: CoverageFixture, serviceId = f.service.entityId) {
  return coverageRevise(f, {
    recordKind: 'customer_segment',
    serviceId,
    name: '합성 시험 고객군',
    description: '실고객 연동 없는 계약 시험',
    syntheticDependency: true,
  })
}
export const coveragePlanFields = (
  f: CoverageFixture,
  changes: Partial<CommercialPlanFields> = {},
): CommercialPlanFields => ({
  period: f.definition.period,
  unit: 'effective_completion',
  currency: 'KRW',
  demand: '100',
  price: '600',
  priceBasis: 'user_assumption',
  qualityRate: '1',
  includedUnits: '0',
  overagePolicy: 'charge',
  unitLimit: null,
  baseFee: '0',
  discount: '0',
  refund: '0',
  supportCost: null,
  cost: { amount: '30000', complete: true, supportIncluded: true },
  incrementalCost: null,
  ...changes,
})
export const coverageRevenueRow = (
  f: CoverageFixture,
  changes: Partial<RevenueRow> = {},
): RevenueRow => ({
  transactionKey: 'coverage-sale-1',
  transactionAt: '2026-10-20T00:00:00.000Z',
  servicePeriod: f.definition.period,
  currency: 'KRW',
  gross: '60000',
  discount: '5000',
  refund: '10000',
  recognized: '45000',
  recognitionPolicy: 'service_period',
  unit: 'effective_completion',
  quantity: '100',
  ...changes,
})
export async function coverageRevenuePreview(
  f: CoverageFixture,
  segment: ObservationViewDto,
  fields: Partial<RevenuePreviewFields> = {},
  records: readonly RevenueRow[] = [coverageRevenueRow(f)],
) {
  const value = await observations(f).previewRevenue(f.context, {
    scope: f.scope,
    fields: {
      serviceId: f.service.entityId,
      definitionRevisionId: f.definition.id,
      segmentRevisionId: segment.revision.id,
      mappingRevisionId: randomUUID(),
      sourceRevisionId: f.source.id,
      parserVersion: 'enterprise-revenue-json/1',
      period: f.definition.period,
      completeness: 'complete',
      missingScope: null,
      datumBasis: 'assumed',
      syntheticDependency: true,
      ...fields,
    },
    sourceText: JSON.stringify(records),
  })
  if (!value) throw new Error('매출 preview 저장 결과 누락')
  return value
}
export async function coverageRevenue(
  f: CoverageFixture,
  segment: ObservationViewDto,
  fields: Partial<RevenuePreviewFields> = {},
  records?: readonly RevenueRow[],
) {
  const source = await coverageRevenuePreview(f, segment, fields, records)
  const u = observations(f)
  const validated = await u.validateRevenue(f.context, f.scope, source.id, 0)
  if (!validated) throw new Error('매출 검증 저장 결과 누락')
  const view = await u.confirmRevenue(f.context, {
    scope: f.scope,
    importId: source.id,
    expectedImportGeneration: 1,
    validationHash: validated.validationHash!,
    expectedRevisionId: null,
    expectedGeneration: 0,
  })
  return { source, validated, view }
}
