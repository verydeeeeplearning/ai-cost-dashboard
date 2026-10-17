import { z } from 'zod'
import {
  enterprisePeriodSchema as period,
  enterpriseUuidSchema as uuid,
} from './enterprise-context-schema'
import { PlatformError } from '@/application/platform/platform-errors'
import type { SyntheticElectricityProfile } from '@/application/enterprise/dtos/public-electricity-profile'

const text = z.string().min(1).max(2000),
  hash = z.string().regex(/^[a-f0-9]{64}$/)
const decimal = z.string().regex(/^(?:0|[1-9]\d*)(?:\.\d+)?$/)
const reference = z.strictObject({ id: text, contentHash: hash })
const profile = z.strictObject({
  country: z.literal('KR'),
  region: text,
  contractType: text,
  voltage: text,
  option: text,
  applicability: z.enum(['confirmed', 'assumed', 'unknown']),
})
const reading = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('average_kw'),
    value: decimal.nullable(),
    basis: z.enum(['measured_average', 'load_curve_estimate']),
  }),
  z.strictObject({
    kind: z.literal('kwh'),
    value: decimal.nullable(),
    basis: z.enum(['metered', 'estimated']),
  }),
])
const schema = z.strictObject({
  organizationId: uuid,
  dataMode: z.literal('demo'),
  format: z.literal('ai-cost-dashboard/synthetic-electricity-profile'),
  version: z.literal(1),
  caseId: uuid,
  caseRevisionId: uuid,
  evaluationRunId: uuid,
  evaluationFingerprint: hash,
  alternativeRevisionId: uuid,
  serviceId: uuid,
  serviceRevisionId: uuid,
  period,
  policyVersion: z.literal('synthetic-company-electricity/1'),
  syntheticDependency: z.literal(true),
  billingCycle: z.strictObject({ kind: z.literal('synthetic_utc_calendar_month'), period }),
  tariffReference: z.strictObject({ revisionId: text, itemId: text, normalizedHash: hash }),
  adoption: z.strictObject({
    temporalPolicy: z.literal('historical_snapshot_reference'),
    reason: text,
  }),
  input: z.strictObject({
    period,
    powerInSupplierPrice: z.enum(['included', 'excluded', 'unknown']),
    supply: z.literal('kepco_reference'),
    syntheticDependency: z.literal(true),
    profile: profile.nullable(),
    calendar: z
      .strictObject({ ...reference.shape, period, holidays: z.array(z.string()).max(400) })
      .nullable(),
    energy: z
      .array(
        z.strictObject({
          id: text,
          period,
          sourceRef: text,
          boundary: z.enum(['it', 'facility']),
          pue: decimal.nullable(),
          reading,
          distribution: z.enum(['uniform_assumption', 'unknown']),
        }),
      )
      .min(1)
      .max(10000),
    basicCharges: z
      .array(
        z.strictObject({
          id: text,
          period,
          tariffId: text,
          billingDemandKw: decimal.nullable(),
          contractPowerKw: decimal.nullable(),
          billedMonths: decimal,
          allocationShare: decimal.nullable(),
          sourceRef: text,
        }),
      )
      .min(1)
      .max(1200),
    // 현재 기후·연료 조정 및 세금·청구 반올림은 확인되지 않았습니다.
    invoicePolicy: z.null(),
  }),
  dataReferences: z
    .array(
      z.union([
        z.strictObject({ kind: z.literal('public') }),
        z.strictObject({
          kind: z.literal('organization'),
          organizationId: uuid,
          dataKind: z.enum(['organization_reference', 'measurement', 'commercial_contract']),
        }),
      ]),
    )
    .min(1)
    .max(1000),
})
export const publicElectricityProfileCodec = {
  parse(raw: unknown): SyntheticElectricityProfile {
    const result = schema.safeParse(raw)
    if (
      !result.success ||
      result.data.dataReferences.some(
        (r) => r.kind === 'organization' && r.organizationId !== result.data.organizationId,
      )
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    return result.data
  },
}
