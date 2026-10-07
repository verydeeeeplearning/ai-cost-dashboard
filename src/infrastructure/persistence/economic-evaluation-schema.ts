import { parseEnterpriseDecimal } from '@/domain/enterprise/context'
import 'server-only'
import { createHash } from 'node:crypto'
import { z } from 'zod'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EconomicEvaluationResult1 } from '@/application/enterprise/dtos/economic-evaluation'
import {
  enterpriseDecimalSchema as dec,
  enterprisePeriodSchema as period,
  enterpriseUuidSchema as uuid,
} from './enterprise-context-schema'
const hash = z.string().regex(/^[a-f0-9]{64}$/),
  reason = z
    .string()
    .regex(/^[A-Z][A-Z0-9_]*$/)
    .nullable(),
  status = z.enum(['calculated', 'unknown', 'not_applicable'])
export const economicEvaluationResult1Schema = z.strictObject({
  format: z.literal('ai-cost-dashboard/economic-evaluation'),
  version: z.literal(1),
  engineVersion: z.literal('enterprise-economic-1.0.0'),
  policyVersion: z.literal('scope-value-1'),
  organizationId: uuid,
  dataMode: z.enum(['demo', 'customer']),
  serviceId: uuid,
  period,
  currency: z.string().regex(/^[A-Z]{3}$/),
  syntheticDependency: z.boolean(),
  inputHash: hash,
  resultHash: hash,
  manifest: z.strictObject({
    costLedgerRevisionId: uuid,
    costLedgerHash: hash,
    boundaryRevisionId: uuid,
    boundaryHash: hash,
    outcomeDatasetRevisionId: uuid,
    outcomeDatasetHash: hash,
    definitionRevisionId: uuid,
    definitionHash: hash,
    valueRevisions: z.array(z.strictObject({ id: uuid, payloadHash: hash })).max(100),
    investmentAssumption: dec.nullable(),
  }),
  cost: z.strictObject({
    status,
    amount: dec.nullable(),
    knownPartial: dec.nullable(),
    reasonCode: reason,
    missingFields: z.array(z.string()).max(10000),
  }),
  outcome: z.strictObject({
    status: z.enum(['calculated', 'unknown']),
    value: dec.nullable(),
    reasonCode: reason,
  }),
  value: z.strictObject({
    status: z.enum(['calculated', 'unknown']),
    netBenefit: dec.nullable(),
    reasonCode: reason,
    basis: z.enum(['assumed', 'finance_confirmed']).nullable(),
  }),
  roi: z.strictObject({
    status,
    ratio: dec.nullable(),
    reasonCode: reason,
    basis: z.literal('investment_assumption').nullable(),
  }),
  restrictionCodes: z.array(z.string().regex(/^[A-Z][A-Z0-9_]*$/)).max(100),
})
export function parseEconomicEvaluationResult1(raw: unknown): EconomicEvaluationResult1 {
  const parsed = economicEvaluationResult1Schema.safeParse(raw)
  if (!parsed.success) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
  const d = parsed.data
  const { resultHash, ...body } = d
  const hashOf = (v: unknown) => createHash('sha256').update(canonicalJson(v)).digest('hex')
  if (
    hashOf(d.manifest) !== d.inputHash ||
    hashOf(body) !== resultHash ||
    (d.dataMode === 'demo' && !d.syntheticDependency)
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  for (const [state, value] of [
    [d.cost.status, d.cost.amount],
    [d.outcome.status, d.outcome.value],
    [d.value.status, d.value.netBenefit],
    [d.roi.status, d.roi.ratio],
  ] as const)
    if ((state === 'calculated') !== (value !== null))
      throw new PlatformError('INTEGRITY_VIOLATION')
  if (new Set(d.manifest.valueRevisions.map((v) => v.id)).size !== d.manifest.valueRevisions.length)
    throw new PlatformError('INTEGRITY_VIOLATION')
  if (d.syntheticDependency && d.value.basis === 'finance_confirmed')
    throw new PlatformError('INTEGRITY_VIOLATION')
  if ((d.roi.status === 'calculated') !== (d.roi.basis === 'investment_assumption'))
    throw new PlatformError('INTEGRITY_VIOLATION')
  if (d.roi.status === 'calculated') {
    if (
      d.value.status !== 'calculated' ||
      d.outcome.status !== 'calculated' ||
      d.manifest.investmentAssumption === null ||
      !parseEnterpriseDecimal(d.manifest.investmentAssumption).isPositive() ||
      !parseEnterpriseDecimal(d.value.netBenefit!)
        .dividedBy(parseEnterpriseDecimal(d.manifest.investmentAssumption))
        .equals(parseEnterpriseDecimal(d.roi.ratio!))
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
  }
  return d
}
