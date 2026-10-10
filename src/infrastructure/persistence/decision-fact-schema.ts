import 'server-only'
import { createHash } from 'node:crypto'
import { z } from 'zod'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { DecisionFact } from '@/domain/enterprise/decision-fact'
import { decimalRational } from '@/domain/enterprise/discount-factor'
import {
  assertEnterprisePeriod,
  assertEnterpriseTimestamp,
  parseEnterpriseDecimal,
  ENTERPRISE_RECOGNITION_BASES,
} from '@/domain/enterprise/context'

const key = z
  .string()
  .min(1)
  .max(512)
  .refine((value) => value.trim().length > 0 && !value.includes('\0') && value.isWellFormed())
const sourceId = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/)
const revision = key.refine((v) => !/^(latest|current|head)$/i.test(v.trim()))
const timestamp = z
  .string()
  .superRefine((value, ctx) => {
    try {
      assertEnterpriseTimestamp(value, 'timestamp')
    } catch {
      ctx.addIssue({ code: 'custom', message: '유효한 ISO 시각이 필요합니다.' })
    }
  })
  .transform((value) => new Date(value).toISOString())
const decimal = z
  .string()
  .max(40)
  .refine((value) => {
    try {
      parseEnterpriseDecimal(value)
      return true
    } catch {
      return false
    }
  }, '정밀한10진수 문자열이 필요합니다.')
  .transform((value) => parseEnterpriseDecimal(value).toString())
const nonnegative = decimal.refine((v) => !parseEnterpriseDecimal(v).isNegative())
const count = nonnegative.refine((v) => parseEnterpriseDecimal(v).isInteger())
const currency = z.string().regex(/^[A-Z]{3}$/)
const sourceRef = z.strictObject({ sourceId, sourceRecordKey: key, sourceRevision: revision })
const base = {
  organizationId: z.uuid().transform((v) => v.toLowerCase()),
  dataMode: z.enum(['demo', 'customer']),
  schemaVersion: z.literal(1),
  sourceId,
  sourceRecordKey: key,
  sourceRevision: revision,
  serviceKey: key,
  eventTime: timestamp,
  observedAt: timestamp,
  effectivePeriod: z.strictObject({ start: timestamp, end: timestamp, timeZone: key }),
  operation: z.enum(['upsert', 'correct', 'cancel']),
  supersedes: z.strictObject({ sourceRecordKey: key, sourceRevision: revision }).nullable(),
  sourceKind: z.enum([
    'organization_invoice',
    'telemetry',
    'labor_record',
    'commercial_contract',
    'user_assumption',
    'synthetic_fixture',
  ]),
  syntheticDependency: z.boolean(),
  completeness: z.enum(['complete', 'partial']),
  missingFields: z.array(key).max(64),
  provenanceRefs: z.array(sourceRef).max(128),
  payloadHash: z.string().regex(/^[a-f0-9]{64}$/),
}
export const decisionFactSchema: z.ZodType<DecisionFact> = z
  .discriminatedUnion('kind', [
    z.strictObject({
      ...base,
      kind: z.literal('usage'),
      data: z.strictObject({
        providerKey: key.nullable(),
        modelKey: key.nullable(),
        quantity: nonnegative,
        unit: z.enum(['request', 'token', 'gpu_hour']),
        inputTokens: count.nullable(),
        outputTokens: count.nullable(),
        cachedTokens: count.nullable(),
      }),
    }),
    z.strictObject({
      ...base,
      kind: z.literal('billing'),
      data: z.strictObject({
        economicEventKey: key,
        usageRecordKey: key.nullable(),
        amount: decimal,
        currency,
        recognitionBasis: z.enum(ENTERPRISE_RECOGNITION_BASES),
        chargeType: z.enum(['usage', 'fixed', 'credit', 'refund']),
        estimated: z.boolean(),
        paidAt: timestamp.nullable(),
        coverage: z
          .strictObject({
            policy: z.literal('uniform_quantity/1'),
            populationKey: key,
            unit: z.enum(['request', 'token', 'gpu_hour']),
            start: nonnegative,
            end: nonnegative,
            moneyMinorUnit: nonnegative.refine((v) => parseEnterpriseDecimal(v).isPositive()),
            usage: sourceRef.extend({ payloadHash: z.string().regex(/^[a-f0-9]{64}$/) }),
          })
          .optional(),
      }),
    }),
    z.strictObject({
      ...base,
      kind: z.literal('outcome'),
      data: z.strictObject({
        definitionKey: key,
        populationId: key,
        completedCount: count,
        populationCount: count,
        eligibleCount: count,
        missingCount: count,
        qualityPassedCount: count.nullable(),
        sloPassedCount: count.nullable(),
        jointPassedCount: count.nullable(),
        latencyP95Ms: nonnegative.nullable(),
        jointBasis: z.enum(['direct_joint', 'marginal_only', 'assumed_joint']),
        sampleMethod: z.enum(['full_population', 'sampled', 'synthetic_sample']),
      }),
    }),
    z.strictObject({
      ...base,
      kind: z.literal('labor'),
      data: z.strictObject({
        roleKey: key,
        minutes: nonnegative.nullable(),
        basis: z.enum(['recorded', 'assumed']),
      }),
    }),
    z.strictObject({
      ...base,
      kind: z.literal('resource'),
      data: z.strictObject({
        resourceKey: key,
        capacity: nonnegative.nullable(),
        used: nonnegative.nullable(),
        reserved: nonnegative.nullable(),
        unit: z.enum(['gpu_hour', 'request', 'person_hour']),
        economicEventKeys: z.array(key).max(128),
      }),
    }),
    z.strictObject({
      ...base,
      kind: z.literal('contract'),
      data: z.strictObject({
        contractKey: key,
        providerKey: key,
        status: z.enum(['hypothesis', 'executed']),
        currency,
        minimumCommitmentAmount: nonnegative.nullable(),
        renewalNoticeAt: timestamp.nullable(),
        terminationAt: timestamp.nullable(),
        includesElectricity: z.boolean().nullable(),
        payments: z
          .array(z.strictObject({ dueAt: timestamp, amount: decimal }))
          .max(120)
          .nullable(),
      }),
    }),
    z.strictObject({
      ...base,
      kind: z.literal('budget'),
      data: z.strictObject({
        budgetKey: key,
        currency,
        recognitionBasis: z.enum(ENTERPRISE_RECOGNITION_BASES),
        limit: nonnegative,
        allocated: nonnegative,
        policyKey: key,
      }),
    }),
    z.strictObject({
      ...base,
      kind: z.literal('execution'),
      data: z.strictObject({
        executionKey: key,
        decisionExternalKey: key,
        configurationKey: key,
        state: z.enum(['started', 'applied', 'failed', 'rolled_back']),
        appliedAt: timestamp.nullable(),
        coverage: nonnegative,
      }),
    }),
    z.strictObject({
      ...base,
      kind: z.literal('revenue'),
      data: z.strictObject({
        transactionKey: key,
        productKey: key,
        segmentKey: key,
        grossAmount: nonnegative,
        discountAmount: nonnegative,
        refundAmount: nonnegative,
        currency,
        units: count,
      }),
    }),
  ])
  .superRefine((record, ctx) => {
    const fail = (message: string) => ctx.addIssue({ code: 'custom', message })
    try {
      assertEnterprisePeriod(record.effectivePeriod)
      if (Date.parse(record.observedAt) < Date.parse(record.eventTime))
        fail('관측 시각은 사건 시각보다 앞설 수 없습니다.')
      if (
        (record.dataMode === 'demo' || record.sourceKind === 'synthetic_fixture') &&
        !record.syntheticDependency
      )
        fail('합성 의존을 유지해야 합니다.')
      if ((record.operation === 'upsert') !== (record.supersedes === null))
        fail('정정·취소에는 대체하는 고정 원천 개정이 필요합니다.')
      if (
        record.supersedes?.sourceRecordKey === record.sourceRecordKey &&
        record.supersedes.sourceRevision === record.sourceRevision
      )
        fail('자기 자신을 대체할 수 없습니다.')
      if ((record.completeness === 'complete') !== (record.missingFields.length === 0))
        fail('자료 완전성과 누락 필드가 일치해야 합니다.')
      const amount = (v: string) => parseEnterpriseDecimal(v)
      if (record.kind === 'billing' && record.data.coverage) {
        const c = record.data.coverage
        const total = decimalRational(amount(record.data.amount)),
          minor = decimalRational(amount(c.moneyMinorUnit))
        if ((total.numerator * minor.denominator) % (total.denominator * minor.numerator) !== 0n)
          fail('원천 금액은 명시한 최소 금액 단위에 맞아야 합니다.')
        if (c.unit !== 'gpu_hour' && (!amount(c.start).isInteger() || !amount(c.end).isInteger()))
          fail('request와 token 수량 좌표는 정수여야 합니다.')
        if (
          amount(c.end).compare(amount(c.start)) <= 0 ||
          record.data.usageRecordKey !== c.usage.sourceRecordKey ||
          !record.provenanceRefs.some(
            (r) =>
              r.sourceId === c.usage.sourceId &&
              r.sourceRecordKey === c.usage.sourceRecordKey &&
              r.sourceRevision === c.usage.sourceRevision,
          )
        )
          fail('수량 범위와 고정 usage 원천 근거가 일치해야 합니다.')
        if (['credit', 'refund'].includes(record.data.chargeType))
          fail('credit과 환불은 사용량 범위를 덮을 수 없습니다.')
      }
      if (
        record.kind === 'usage' &&
        record.data.cachedTokens !== null &&
        record.data.inputTokens !== null &&
        amount(record.data.cachedTokens).compare(amount(record.data.inputTokens)) > 0
      )
        fail('캐시 입력은 전체 입력 토큰을 넘을 수 없습니다.')
      if (
        record.kind === 'billing' &&
        (['credit', 'refund'].includes(record.data.chargeType)
          ? amount(record.data.amount).isPositive()
          : amount(record.data.amount).isNegative())
      )
        fail('명시한 청구·credit·환불 구분과 금액 부호를 확인해야 합니다.')
      if (record.kind === 'outcome') {
        const v = record.data,
          eligible = amount(v.eligibleCount),
          missing = amount(v.missingCount),
          available = eligible.minus(missing)
        if (
          eligible.compare(amount(v.populationCount)) > 0 ||
          missing.compare(eligible) > 0 ||
          amount(v.completedCount).compare(amount(v.populationCount)) > 0
        )
          fail('결과·평가·누락 건수는 모집단 범위 안이어야 합니다.')
        for (const value of [v.qualityPassedCount, v.sloPassedCount, v.jointPassedCount])
          if (value !== null && amount(value).compare(available) > 0)
            fail('통과 건수는 확인 가능한 평가 건수를 넘을 수 없습니다.')
        if (v.jointBasis === 'marginal_only' && v.jointPassedCount !== null)
          fail('주변 비율만으로 공동 통과를 확정할 수 없습니다.')
        if (
          v.jointPassedCount !== null &&
          v.qualityPassedCount !== null &&
          v.sloPassedCount !== null
        ) {
          const joint = amount(v.jointPassedCount),
            quality = amount(v.qualityPassedCount),
            slo = amount(v.sloPassedCount)
          if (
            joint.compare(quality) > 0 ||
            joint.compare(slo) > 0 ||
            joint.compare(quality.plus(slo).minus(available)) < 0
          )
            fail('같은 모집단의 공동·주변 통과 건수가 모순됩니다.')
        }
        if (
          (v.qualityPassedCount === null ||
            v.jointPassedCount === null ||
            v.missingCount !== '0') &&
          record.completeness !== 'partial'
        )
          fail('미확인 품질과 누락 표본을 표시해야 합니다.')
      }
      if (
        record.kind === 'labor' &&
        record.data.minutes === null &&
        record.completeness !== 'partial'
      )
        fail('미확인 공수를 표시해야 합니다.')
      if (
        record.kind === 'contract' &&
        record.data.payments === null &&
        record.completeness !== 'partial'
      )
        fail('미확인 지급 일정을 표시해야 합니다.')
      if (record.kind === 'execution') {
        if (amount(record.data.coverage).compare(amount('1')) > 0)
          fail('적용 비율은1을 넘을 수 없습니다.')
        if (
          ['applied', 'rolled_back'].includes(record.data.state) &&
          record.data.appliedAt === null
        )
          fail('실제 적용 시각이 필요합니다.')
      }
    } catch {
      fail('정규화한 단위·기간·수치가 유효하지 않습니다.')
    }
  })

export function decisionFactHash(value: DecisionFact): string {
  const { payloadHash: omitted, ...payload } = decisionFactSchema.parse(value)
  void omitted
  return createHash('sha256').update(canonicalJson(payload)).digest('hex')
}

export function parseDecisionFact(value: unknown): DecisionFact {
  const parsed = decisionFactSchema.parse(value)
  if (decisionFactHash(parsed) !== parsed.payloadHash)
    throw new Error('DECISION_FACT_HASH_MISMATCH')
  return parsed
}
