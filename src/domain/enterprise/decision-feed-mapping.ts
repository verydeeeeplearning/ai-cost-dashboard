import { InvalidInputError } from '@/domain/errors/domain-error'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
import {
  assertEnterprisePeriod,
  assertEnterpriseScope,
  assertSameEnterpriseScope,
  parseEnterpriseDecimal,
  type EnterprisePeriod,
  type EnterpriseScope,
  type EnterpriseRecognitionBasis,
} from './context'
import {
  assertEnterpriseRevision,
  assertEnterpriseRevisionRef,
  type EnterpriseRevision,
} from './revision'
import { assertEnterpriseText } from './business-service'
import { allocateResourceCost } from './resource-allocation'
import { decimalRational } from './discount-factor'
import type { DecisionFact } from './decision-fact'
import { assertDecisionFactIdentity } from './decision-fact-lineage'

export interface DecisionFeedMappingSegment {
  readonly period: EnterprisePeriod
  readonly moneyMinorUnit: string
  readonly quantityMinorUnit: string
  readonly recipients: readonly {
    readonly serviceId: string
    readonly serviceRevisionId: string
    readonly share: string
  }[]
}
export interface DecisionFeedMappingFields {
  readonly segments: readonly DecisionFeedMappingSegment[]
  readonly reason: string
  readonly syntheticDependency: boolean
}
export interface DecisionFeedMappingRevision
  extends EnterpriseScope, EnterpriseRevision, DecisionFeedMappingFields {
  readonly sourceId: string
  readonly serviceKey: string
}
export function assertDecisionFeedMapping(value: DecisionFeedMappingRevision): void {
  assertEnterpriseScope(value)
  assertEnterpriseRevision(value)
  assertEnterpriseText(value.reason, 'reason', 2000)
  assertDecisionFactIdentity({ sourceRecordKey: value.serviceKey, sourceRevision: '1' })
  if (
    !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/.test(value.sourceId) ||
    value.schemaVersion !== 1 ||
    typeof value.syntheticDependency !== 'boolean' ||
    (value.dataMode === 'demo' && !value.syntheticDependency) ||
    value.segments.length > 32
  )
    throw new InvalidInputError(
      'mapping',
      '등록 원천과 명시적 합성 여부·최대32개 기간이 필요합니다.',
    )
  assertDecisionFeedMappingFields(value)
}
export function assertDecisionFeedMappingFields(value: DecisionFeedMappingFields): void {
  assertEnterpriseText(value.reason, 'reason', 2000)
  if (typeof value.syntheticDependency !== 'boolean' || value.segments.length > 32)
    throw new InvalidInputError('mapping', '합성 여부와 최대32개 기간이 필요합니다.')
  const segments = [...value.segments].sort(
    (a, b) => Date.parse(a.period.start) - Date.parse(b.period.start),
  )
  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i]!
    assertEnterprisePeriod(segment.period)
    if (i > 0 && Date.parse(segments[i - 1]!.period.end) > Date.parse(segment.period.start))
      throw new InvalidInputError('period', '매핑 적용 기간은 겹칠 수 없습니다.')
    if (
      !parseEnterpriseDecimal(segment.moneyMinorUnit).isPositive() ||
      !parseEnterpriseDecimal(segment.quantityMinorUnit).isPositive() ||
      segment.recipients.length > 64
    )
      throw new InvalidInputError('allocation', '양의 최소 단위와 최대64개 배부 대상이 필요합니다.')
    let sum = Decimal.ZERO
    const ids = new Set<string>()
    for (const recipient of segment.recipients) {
      assertEnterpriseRevisionRef({
        entityId: recipient.serviceId,
        revisionId: recipient.serviceRevisionId,
      })
      const key = recipient.serviceId.toLowerCase(),
        share = parseEnterpriseDecimal(recipient.share)
      if (ids.has(key) || share.isNegative())
        throw new InvalidInputError('recipients', '서비스 중복과 음수 비율을 허용하지 않습니다.')
      ids.add(key)
      sum = sum.plus(share)
    }
    if (sum.compare(Decimal.ONE) > 0)
      throw new InvalidInputError('share', '배부 비율 합은1을 넘을 수 없습니다.')
  }
}
export interface DecisionFeedAllocation extends EnterpriseScope {
  readonly source: {
    readonly sourceId: string
    readonly sourceRecordKey: string
    readonly sourceRevision: string
    readonly payloadHash: string
  }
  readonly sourceCompleteness: 'complete' | 'partial'
  readonly sourceKind: DecisionFact['sourceKind']
  readonly sourceEstimated: boolean | null
  readonly mappingRevisionId: string | null
  readonly mappingHash: string | null
  readonly syntheticDependency: boolean
  readonly status:
    | 'mapped'
    | 'partially_mapped'
    | 'unmapped'
    | 'period_mismatch'
    | 'rounding_mismatch'
    | 'unsupported_split'
  readonly valueKind: 'money' | 'quantity' | 'reference'
  readonly sourceValue: string | null
  readonly currency: string | null
  readonly recognitionBasis: EnterpriseRecognitionBasis | null
  readonly unit: string | null
  readonly economicEventKey: string | null
  readonly allocations: readonly {
    readonly serviceId: string
    readonly serviceRevisionId: string
    readonly share: string
    readonly value: string | null
  }[]
  readonly unallocatedShare: string
  readonly unallocatedValue: string | null
}
/** 기존 고정 TCA 비용 엔진은 보존하고 수량에도 같은 최대 잔여 배부 규칙을 적용합니다. */
function allocateFeedQuantity(
  total: Decimal,
  weights: readonly { id: string; weight: string }[],
  minorUnit: string,
) {
  const amount = decimalRational(total),
    unit = decimalRational(parseEnterpriseDecimal(minorUnit))
  const numerator = amount.numerator * unit.denominator,
    denominator = amount.denominator * unit.numerator
  if (total.isNegative() || numerator % denominator !== 0n)
    throw new InvalidInputError('total', '수량은 음수가 아니며 최소 단위에 맞아야 합니다.')
  const units = numerator / denominator,
    remainder = Decimal.ONE.minus(
      weights.reduce((sum, r) => sum.plus(parseEnterpriseDecimal(r.weight)), Decimal.ZERO),
    )
  const rows = [...weights, { id: '~unallocated', weight: remainder.toString() }].map((r) => {
    const share = decimalRational(parseEnterpriseDecimal(r.weight)),
      exact = units * share.numerator
    return {
      id: r.id.toLowerCase(),
      units: exact / share.denominator,
      numerator: exact % share.denominator,
      denominator: share.denominator,
    }
  })
  let left = units - rows.reduce((sum, r) => sum + r.units, 0n)
  for (const row of [...rows].sort((a, b) => {
    const delta = a.numerator * b.denominator - b.numerator * a.denominator
    return delta > 0n ? -1 : delta < 0n ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0
  })) {
    if (left === 0n) break
    row.units++
    left--
  }
  const value = (units: bigint) =>
    Decimal.fromInteger(units).times(parseEnterpriseDecimal(minorUnit))
  return {
    allocations: rows
      .filter((r) => r.id !== '~unallocated')
      .map((r) => ({ id: r.id, value: value(r.units) })),
    unallocated: value(rows.find((r) => r.id === '~unallocated')!.units),
  }
}
export function evaluateDecisionFeedMapping(
  fact: DecisionFact,
  mapping: DecisionFeedMappingRevision | null,
): DecisionFeedAllocation {
  assertEnterpriseScope(fact)
  if (fact.operation === 'cancel')
    throw new InvalidInputError('fact', '취소한 원천을 비용이나 수량0으로 배부할 수 없습니다.')
  const base: DecisionFeedAllocation = {
    organizationId: fact.organizationId,
    dataMode: fact.dataMode,
    source: {
      sourceId: fact.sourceId,
      sourceRecordKey: fact.sourceRecordKey,
      sourceRevision: fact.sourceRevision,
      payloadHash: fact.payloadHash,
    },
    sourceCompleteness: fact.completeness,
    sourceKind: fact.sourceKind,
    sourceEstimated: fact.kind === 'billing' ? fact.data.estimated : null,
    mappingRevisionId: mapping?.id ?? null,
    mappingHash: mapping?.payloadHash ?? null,
    syntheticDependency: fact.syntheticDependency || (mapping?.syntheticDependency ?? false),
    status: 'unmapped',
    valueKind: fact.kind === 'billing' ? 'money' : fact.kind === 'usage' ? 'quantity' : 'reference',
    sourceValue:
      fact.kind === 'billing'
        ? fact.data.amount
        : fact.kind === 'usage'
          ? fact.data.quantity
          : null,
    currency: fact.kind === 'billing' ? fact.data.currency : null,
    recognitionBasis: fact.kind === 'billing' ? fact.data.recognitionBasis : null,
    economicEventKey: fact.kind === 'billing' ? fact.data.economicEventKey : null,
    unit: fact.kind === 'usage' ? fact.data.unit : null,
    allocations: [],
    unallocatedShare: '1',
    unallocatedValue:
      fact.kind === 'billing'
        ? fact.data.amount
        : fact.kind === 'usage'
          ? fact.data.quantity
          : null,
  }
  if (!mapping) return base
  assertDecisionFeedMapping(mapping)
  assertSameEnterpriseScope(mapping, fact)
  if (mapping.sourceId !== fact.sourceId || mapping.serviceKey !== fact.serviceKey)
    throw new InvalidInputError('mapping', '같은 원천과 정확한 외부 업무 키의 매핑이 필요합니다.')
  const segment = mapping.segments.find(
    (s) =>
      s.period.timeZone === fact.effectivePeriod.timeZone &&
      Date.parse(s.period.start) <= Date.parse(fact.effectivePeriod.start) &&
      Date.parse(s.period.end) >= Date.parse(fact.effectivePeriod.end),
  )
  if (!segment) return { ...base, status: 'period_mismatch' }
  const recipients = [...segment.recipients].sort((a, b) =>
    a.serviceId.toLowerCase() < b.serviceId.toLowerCase() ? -1 : 1,
  )
  const totalShare = recipients.reduce(
      (sum, r) => sum.plus(parseEnterpriseDecimal(r.share)),
      Decimal.ZERO,
    ),
    unallocatedShare = Decimal.ONE.minus(totalShare).toString()
  if (base.valueKind === 'reference') {
    if (recipients.length !== 1 || !totalShare.equals(Decimal.ONE))
      return { ...base, status: 'unsupported_split' }
    return {
      ...base,
      status: 'mapped',
      allocations: recipients.map((r) => ({
        ...r,
        share: parseEnterpriseDecimal(r.share).toString(),
        value: null,
      })),
      unallocatedShare: '0',
    }
  }
  const weights = recipients.map((r) => ({ id: r.serviceId, weight: r.share })),
    total = parseEnterpriseDecimal(base.sourceValue!)
  const minorUnit = base.valueKind === 'money' ? segment.moneyMinorUnit : segment.quantityMinorUnit
  let values: { allocations: readonly { id: string; value: Decimal }[]; unallocated: Decimal }
  try {
    if (base.valueKind === 'money') {
      const result = allocateResourceCost(Money.of(total, base.currency!), weights, {
        kind: 'fixed_ratio',
        minorUnit,
      })
      values = {
        allocations: result.allocations.map((r) => ({ id: r.id, value: r.amount.amount })),
        unallocated: result.unallocated.amount,
      }
    } else values = allocateFeedQuantity(total, weights, minorUnit)
  } catch (error) {
    if (error instanceof InvalidInputError && error.field === 'total')
      return { ...base, status: 'rounding_mismatch' }
    throw error
  }
  return {
    ...base,
    status: totalShare.equals(Decimal.ONE) ? 'mapped' : 'partially_mapped',
    unallocatedShare,
    unallocatedValue: values.unallocated.toString(),
    allocations: recipients.map((r) => ({
      ...r,
      share: parseEnterpriseDecimal(r.share).toString(),
      value: values.allocations.find((a) => a.id === r.serviceId.toLowerCase())!.value.toString(),
    })),
  }
}

/** 알려진 원천 비용 또는 명시적으로 배부한 부분의 합입니다. 전체 TCA나 지급·회피 비용으로 승격하지 않습니다. */
export function sumDecisionFeedCosts(
  values: readonly DecisionFeedAllocation[],
  selection:
    | { readonly kind: 'organization' }
    | { readonly kind: 'services'; readonly serviceIds: readonly string[] },
) {
  if (!values.length) throw new InvalidInputError('sources', '합산할 고정 원천이 없습니다.')
  const first = values[0]!,
    events = new Map<string, string>(),
    selected =
      selection.kind === 'services'
        ? new Set(selection.serviceIds.map((id) => id.toLowerCase()))
        : null
  let amount = Decimal.ZERO
  for (const value of values) {
    assertSameEnterpriseScope(first, value)
    if (
      value.valueKind !== 'money' ||
      value.sourceValue === null ||
      value.currency === null ||
      value.recognitionBasis === null ||
      value.currency !== first.currency ||
      value.recognitionBasis !== first.recognitionBasis ||
      value.economicEventKey === null
    )
      throw new InvalidInputError(
        'sources',
        '같은 통화·원가 기준의 확인된 비용 원천만 합산할 수 있습니다.',
      )
    const key = JSON.stringify([value.source.sourceId, value.economicEventKey]),
      signature = JSON.stringify(value)
    if (events.has(key)) {
      if (events.get(key) !== signature)
        throw new InvalidInputError('sources', '같은 경제 사건의 개정·매핑·값이 서로 다릅니다.')
      continue
    }
    events.set(key, signature)
    if (!selected) amount = amount.plus(parseEnterpriseDecimal(value.sourceValue))
    else {
      if (!['mapped', 'partially_mapped'].includes(value.status))
        throw new InvalidInputError(
          'sources',
          '매핑되지 않은 비용을 서비스 비용0으로 처리할 수 없습니다.',
        )
      for (const row of value.allocations)
        if (selected.has(row.serviceId.toLowerCase()))
          amount = amount.plus(parseEnterpriseDecimal(row.value!))
    }
  }
  return {
    amount: amount.toString(),
    currency: first.currency!,
    recognitionBasis: first.recognitionBasis!,
  }
}
