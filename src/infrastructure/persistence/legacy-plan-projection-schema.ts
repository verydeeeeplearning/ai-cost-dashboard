import 'server-only'
import { createHash } from 'node:crypto'
import { z } from 'zod'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  assertLegacyPlanProjection,
  type LegacyPlanProjectionRecord,
} from '@/domain/tca/legacy-plan-projection'
import { Money, isCurrencyCode } from '@/domain/value-objects/money'
import { Decimal } from '@/domain/value-objects/decimal'
import { calculatedCost, unknownCost, notApplicableCost } from '@/domain/value-objects/cost-value'
import { TCA_CATEGORIES } from '@/domain/tca/cost-boundary-revision'
import {
  enterpriseScopeSchema,
  enterprisePeriodSchema,
  enterpriseCostValueSchema,
  enterpriseUuidSchema,
  enterpriseDecimalSchema,
} from './enterprise-context-schema'
const hash = z.string().regex(/^[a-f0-9]{64}$/)
const text = z.string().min(1).max(2000)
const component = z.enum(['compute', 'software', 'personnel', 'facility', 'maintenance'])
const money = (v: { amount: string; currency: string }) =>
  Money.of(Decimal.parse(v.amount), v.currency)
const cost = enterpriseCostValueSchema.transform((c) =>
  c.status === 'calculated'
    ? calculatedCost(money(c.value))
    : c.status === 'unknown'
      ? unknownCost(
          c.reasonCode,
          c.missingFields,
          c.knownPartial === undefined ? undefined : money(c.knownPartial),
        )
      : notApplicableCost(c.reasonCode),
)
const source = z.strictObject({
  selection: z.enum(['selected', 'baseline']),
  periodId: text,
  optionId: text,
  part: z.enum(['direct', 'shared']),
  workloadKey: text.nullable(),
  component,
})
const calculation = z.strictObject({
  cost,
  evidence: z.strictObject({
    formulaId: text,
    inputs: z
      .array(
        z.strictObject({
          name: text,
          value: z.string().nullable(),
          unit: z.string().optional(),
          sourceRef: z.string().optional(),
        }),
      )
      .max(10000),
    assumptions: z.array(z.strictObject({ code: text, value: z.string() })).max(10000),
  }),
})
export const legacyPlanProjectionSchema = z.strictObject({
  ...enterpriseScopeSchema.shape,
  id: enterpriseUuidSchema,
  createdAt: z.string(),
  createdBy: enterpriseUuidSchema,
  payloadHash: hash,
  format: z.literal('ai-cost-dashboard/legacy-plan-projection'),
  version: z.literal(1),
  projectId: enterpriseUuidSchema,
  scenarioId: enterpriseUuidSchema,
  scenarioRevisionId: enterpriseUuidSchema,
  sourceRunId: enterpriseUuidSchema,
  revisionInputHash: hash,
  nativeInputHash: hash,
  sourceResultHash: hash,
  sourceDocumentHash: hash,
  sourceManifestHash: hash,
  sourceEngineVersion: z.enum(['1.3.0', '2.0.0']),
  sourceEngineArtifactTag: text,
  projectionArtifactHash: hash,
  referenceSnapshot: z.strictObject({ releaseId: text, contentHash: hash }),
  calculationCurrency: z.string().refine(isCurrencyCode),
  selection: z.enum(['selected', 'baseline']),
  classificationRevisions: z
    .array(
      z.strictObject({
        id: enterpriseUuidSchema,
        hash,
        projectWorkloadId: enterpriseUuidSchema,
        templateWorkloadId: text,
      }),
    )
    .min(1)
    .max(10000),
  periods: z
    .array(
      z.strictObject({
        periodId: text,
        nativeMonths: enterpriseDecimalSchema,
        servicePeriod: enterprisePeriodSchema,
        cashDate: z.string().nullable(),
        mappingPolicy: z.enum(['calendar_months', 'explicit_assumption']),
        mappingReason: text,
      }),
    )
    .min(1)
    .max(10000),
  rows: z
    .array(
      z.strictObject({
        source,
        optionKind: z.enum(['api', 'gpu', 'seat']),
        categoryId: z.enum(TCA_CATEGORIES),
        recurrence: z.enum(['one_time', 'recurring', 'metered']),
        legacyComponent: component,
        sourceWorkloadKeys: z.array(text).min(1).max(10000),
        calculation,
        legacySeatCompute: z.boolean(),
        rowKey: hash,
        economicEventId: enterpriseUuidSchema,
        classificationRevisionIds: z.array(enterpriseUuidSchema).min(1).max(10000),
        projectWorkloadIds: z.array(enterpriseUuidSchema).min(1).max(10000),
        servicePeriod: enterprisePeriodSchema,
        cashDate: z.string().nullable(),
      }),
    )
    .max(10000),
  declaredScopes: z
    .array(
      z.strictObject({
        periodId: text,
        optionId: text,
        component,
        status: z.enum(['calculated', 'bundled', 'excluded']),
        hasNativeCalculation: z.boolean(),
      }),
    )
    .max(10000),
  quantityBasis: z.literal('declared_assumption'),
  syntheticDependency: z.literal(true),
})
export function projectionPayloadHash(value: LegacyPlanProjectionRecord): string {
  const wire = JSON.parse(JSON.stringify(value)) as Record<string, unknown>
  delete wire.payloadHash
  return createHash('sha256').update(canonicalJson(wire)).digest('hex')
}
/** 미등록 필드와 자체 hash가 일치하는 구조 손상도 거부한다. 실제 source 대사는 저장소가 수행한다. */
export function parseLegacyPlanProjection(raw: unknown): LegacyPlanProjectionRecord {
  const parsed = legacyPlanProjectionSchema.safeParse(raw)
  if (!parsed.success)
    throw new PlatformError(
      'INTEGRITY_VIOLATION',
      '원장 계산 출처의 저장 형식이 유효하지 않습니다.',
    )
  const value = parsed.data as LegacyPlanProjectionRecord
  try {
    assertLegacyPlanProjection(value)
  } catch {
    throw new PlatformError('INTEGRITY_VIOLATION')
  }
  if (projectionPayloadHash(value) !== value.payloadHash)
    throw new PlatformError('INTEGRITY_VIOLATION')
  return value
}
