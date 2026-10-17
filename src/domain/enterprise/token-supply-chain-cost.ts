import { InvalidInputError } from '@/domain/errors/domain-error'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
import type { CostValue } from '@/domain/value-objects/cost-value'
import {
  assertEnterpriseEvidenceRef,
  ENTERPRISE_RECOGNITION_BASES,
  parseEnterpriseDecimal,
  type EnterpriseEvidenceRef,
  type EnterprisePeriod,
  type EnterpriseRecognitionBasis,
} from './context'
import { assertEnterpriseText } from './business-service'
import { sameEnterprisePeriod } from './alternative'
import {
  reconcileDecisionCosts,
  type DecisionCostReconciliationRow,
} from './decision-cost-reconciliation'
import type { DecisionFact } from './decision-fact'
import {
  createDecisionFactObservation,
  type DecisionFactObservationPacket,
  type DecisionFactObservationRef,
} from './decision-fact-observation'

export interface SupplyChainAdditionalCost {
  readonly id: string
  readonly period: EnterprisePeriod
  readonly costBasis: EnterpriseRecognitionBasis
  /** included는 같은 청구액에 이미 포함된 부가비용입니다. */
  readonly inclusion: 'included' | 'additional' | 'unknown'
  readonly cost: CostValue
  readonly evidenceRefs: readonly EnterpriseEvidenceRef[]
}
export interface SupplyChainEventRelation {
  readonly refs: readonly DecisionFactObservationRef[]
  readonly relation: 'same_event' | 'different_event' | 'unresolved'
}
export interface SupplyChainObservationCostInput {
  readonly observation: DecisionFactObservationPacket
  readonly currency: string
  readonly costBasis: EnterpriseRecognitionBasis
  readonly adjustmentPolicy: 'separate_events' | 'included_in_billed' | 'unknown'
  readonly eventRelations: readonly SupplyChainEventRelation[]
  readonly additionalComponents: readonly SupplyChainAdditionalCost[]
  readonly missingComponents: readonly string[]
}
type BillingFact = Extract<DecisionFact, { kind: 'billing' }>
const refKey = (v: DecisionFactObservationRef) =>
  JSON.stringify([v.sourceId, v.sourceRecordKey, v.sourceRevision, v.payloadHash])
const naturalKey = (v: BillingFact) =>
  JSON.stringify([v.sourceId, v.data.economicEventKey, v.data.currency, v.data.recognitionBasis])
const eventKey = (v: BillingFact) =>
  JSON.stringify([v.data.economicEventKey, v.data.currency, v.data.recognitionBasis])
const sum = (values: readonly string[]) =>
  values.reduce((total, value) => total.plus(parseEnterpriseDecimal(value)), Decimal.ZERO)
const sameAmounts = (facts: readonly BillingFact[]) =>
  facts.every((v) =>
    parseEnterpriseDecimal(v.data.amount).equals(parseEnterpriseDecimal(facts[0]!.data.amount)),
  )

/** 고정된 제공 비용 범위의 계산입니다. 전체 TCA·현재 권리·결과 binding은 소비자가 따로 확인합니다. */
export function evaluateSupplyChainObservationCosts(input: SupplyChainObservationCostInput) {
  Money.zero(input.currency)
  if (
    !ENTERPRISE_RECOGNITION_BASES.includes(input.costBasis) ||
    !['separate_events', 'included_in_billed', 'unknown'].includes(input.adjustmentPolicy) ||
    input.observation.format !== 'ai-cost-dashboard/decision-fact-observation' ||
    input.observation.version !== 1 ||
    input.observation.requiresCurrentAccessCheck !== true ||
    input.eventRelations.length > 128 ||
    input.additionalComponents.length > 64 ||
    input.missingComponents.length > 64
  )
    throw new InvalidInputError('costs', '명시한 비용 기준과 고정 관측 형식이 필요합니다.')
  const observation = createDecisionFactObservation(input.observation)
  const bills = observation.records.filter(
    (v): v is BillingFact => v.kind === 'billing' && v.data.recognitionBasis === input.costBasis,
  )
  const byRef = new Map(bills.map((v) => [refKey(v), v]))
  const assigned = new Map<string, string>()
  const aliases = new Map<string, Set<string>>()
  const unresolved = new Set<string>()
  for (const [i, relation] of input.eventRelations.entries()) {
    if (
      !['same_event', 'different_event', 'unresolved'].includes(relation.relation) ||
      relation.refs.length < 2 ||
      relation.refs.length > 256 ||
      new Set(relation.refs.map(refKey)).size !== relation.refs.length
    )
      throw new InvalidInputError(
        'eventRelations',
        '같은 범위의 두 개 이상 고정 사건을 대사해야 합니다.',
      )
    const selected = relation.refs.map((ref) => {
      const row = byRef.get(refKey(ref))
      if (!row || assigned.has(refKey(ref)))
        throw new InvalidInputError(
          'eventRelations',
          '고정 사건 참조가 없거나 중복 대사되었습니다.',
        )
      return row
    })
    if (
      relation.relation === 'same_event' &&
      selected.some((v) => v.data.currency !== selected[0]!.data.currency)
    )
      throw new InvalidInputError(
        'eventRelations',
        '서로 다른 원통화 금액을 같은 청구로 합칠 수 없습니다.',
      )
    selected.forEach((row, j) => {
      const key =
        relation.relation + '/' + i + (relation.relation === 'different_event' ? '/' + j : '')
      assigned.set(refKey(row), key)
      const targets = aliases.get(naturalKey(row)) ?? new Set<string>()
      targets.add(key)
      aliases.set(naturalKey(row), targets)
      if (relation.relation === 'unresolved') unresolved.add(key)
    })
  }
  const groups = new Map<string, BillingFact[]>()
  const reasons = new Set(
    input.missingComponents.map((id) => {
      assertEnterpriseText(id, 'missingComponents', 200)
      return 'MISSING_COMPONENT:' + id
    }),
  )
  for (const row of bills) {
    const targets = aliases.get(naturalKey(row))
    const key =
      assigned.get(refKey(row)) ?? (targets?.size === 1 ? [...targets][0]! : naturalKey(row))
    if (targets && targets.size > 1 && !assigned.has(refKey(row))) unresolved.add(key)
    groups.set(key, [...(groups.get(key) ?? []), row])
  }
  const eventGroups = new Map<string, Set<string>>()
  for (const [key, rows] of groups)
    for (const row of rows) {
      const ids = eventGroups.get(eventKey(row)) ?? new Set<string>()
      ids.add(key)
      eventGroups.set(eventKey(row), ids)
    }
  for (const ids of eventGroups.values())
    if (ids.size > 1 && ![...ids].every((id) => id.startsWith('different_event/')))
      for (const id of ids) unresolved.add(id)

  const uniquelyConfirmed = new Set<string>()
  for (const ids of eventGroups.values()) {
    const confirmed = [...ids].flatMap((id) =>
      (groups.get(id) ?? []).filter(
        (row) => !row.data.estimated && !['credit', 'refund'].includes(row.data.chargeType),
      ),
    )
    if (confirmed.length === 1)
      for (const id of ids) if (groups.get(id)?.includes(confirmed[0]!)) uniquelyConfirmed.add(id)
  }

  const amounts = new Map<string, Decimal>()
  const deltas: string[] = []
  const add = (money: Money) => {
    amounts.set(money.currency, (amounts.get(money.currency) ?? Decimal.ZERO).plus(money.amount))
  }
  for (const [index, [key, rows]] of [...groups].sort(([a], [b]) => a.localeCompare(b)).entries()) {
    const adjustments = rows.filter((v) => ['credit', 'refund'].includes(v.data.chargeType))
    const charges = rows.filter((v) => !['credit', 'refund'].includes(v.data.chargeType))
    if (unresolved.has(key)) {
      reasons.add('ECONOMIC_EVENT_RELATION_UNRESOLVED')
      const confirmed = charges.filter((row) => !row.data.estimated)
      if (uniquelyConfirmed.has(key) && confirmed.length === 1) {
        const adjustment =
          input.adjustmentPolicy === 'separate_events' &&
          new Set(adjustments.map((row) => row.sourceId)).size <= 1
            ? sum(adjustments.filter((row) => !row.data.estimated).map((row) => row.data.amount))
            : Decimal.ZERO
        add(
          Money.of(
            parseEnterpriseDecimal(confirmed[0]!.data.amount).plus(adjustment),
            confirmed[0]!.data.currency,
          ),
        )
      }
      continue
    }
    if (!charges.length) {
      if (input.adjustmentPolicy !== 'included_in_billed')
        reasons.add('ADJUSTMENT_TARGET_UNCONFIRMED')
      continue
    }
    if (adjustments.length && input.adjustmentPolicy === 'unknown') {
      reasons.add('ADJUSTMENT_INCLUSION_UNKNOWN')
      continue
    }
    if (rows.some((v) => v.completeness !== 'complete')) reasons.add('BILLING_COVERAGE_PARTIAL')
    const unresolvedAdjustments =
      adjustments.some((v) => v.data.estimated) ||
      new Set(adjustments.map((v) => v.sourceId)).size > 1
    if (unresolvedAdjustments && input.adjustmentPolicy !== 'included_in_billed')
      reasons.add('ADJUSTMENT_EVENT_RECONCILIATION_REQUIRED')
    const chosenAdjustments =
      input.adjustmentPolicy === 'included_in_billed' || unresolvedAdjustments ? [] : adjustments
    let amount: Decimal | null = null
    let delta: Decimal | null = null
    const confirmed = charges.filter((v) => !v.data.estimated)
    const estimated = charges.filter((v) => v.data.estimated)
    if (charges.every((v) => v.data.coverage !== undefined)) {
      // 같은 사건으로 확인한 범위만 기존 대사에 넘기고 원 참조는 packet에 보존합니다.
      const reconciledRows: DecisionCostReconciliationRow[] = [
        ...charges,
        ...chosenAdjustments,
      ].map((v, i) => ({
        ...observation.context,
        id: 'supply-cost-' + index + '-' + i,
        sourceId: charges[0]!.sourceId,
        serviceKey: v.serviceKey,
        economicEventKey: 'declared-event-' + index,
        sourceRevision: v.sourceRevision,
        sourceHash: v.payloadHash,
        period: v.effectivePeriod,
        amount: v.data.amount,
        currency: v.data.currency,
        recognitionBasis: v.data.recognitionBasis,
        chargeType: v.data.chargeType,
        estimated: v.data.estimated,
        coverage: v.data.coverage ?? null,
      }))
      const result = reconcileDecisionCosts(reconciledRows).groups[0]!
      if (!result.ambiguous && result.knownAmount !== null)
        amount = parseEnterpriseDecimal(result.knownAmount)
      else reasons.add('BILLING_RANGE_UNRESOLVED')
    } else if (
      (confirmed.length <= 1 &&
        estimated.length <= 1 &&
        (charges.length === 1 || key.startsWith('same_event/'))) ||
      (key.startsWith('same_event/') &&
        sameAmounts(confirmed.length ? confirmed : estimated) &&
        (estimated.length <= 1 || sameAmounts(estimated)))
    ) {
      const selected = confirmed[0] ?? estimated[0]!
      amount = parseEnterpriseDecimal(selected.data.amount).plus(
        sum(chosenAdjustments.map((v) => v.data.amount)),
      )
      if (confirmed.length && estimated.length)
        delta = parseEnterpriseDecimal(confirmed[0]!.data.amount).minus(
          parseEnterpriseDecimal(estimated[0]!.data.amount),
        )
    } else reasons.add('BILLING_EVENT_COVERAGE_UNRESOLVED')
    if (amount !== null) add(Money.of(amount, charges[0]!.data.currency))
    if (delta !== null && charges[0]!.data.currency === input.currency)
      deltas.push(delta.toString())
  }
  const componentIds = new Set<string>()
  for (const component of input.additionalComponents) {
    assertEnterpriseText(component.id, 'component.id', 200)
    if (
      componentIds.has(component.id) ||
      component.costBasis !== input.costBasis ||
      !sameEnterprisePeriod(component.period, observation.context.period) ||
      !['included', 'additional', 'unknown'].includes(component.inclusion) ||
      component.evidenceRefs.length > 64
    )
      throw new InvalidInputError(
        'components',
        '부가 비용의 고유 ID·기간·비용 기준을 확인해야 합니다.',
      )
    componentIds.add(component.id)
    for (const ref of component.evidenceRefs) {
      assertEnterpriseEvidenceRef(ref, observation.context)
    }
    if (component.inclusion === 'included' || component.cost.status === 'not_applicable') continue
    if (component.inclusion === 'unknown') {
      reasons.add('COMPONENT_INCLUSION_UNKNOWN:' + component.id)
      continue
    }
    if (component.cost.status === 'calculated') add(component.cost.value)
    else {
      reasons.add(component.cost.reasonCode + ':' + component.id)
      if (component.cost.knownPartial) add(component.cost.knownPartial)
    }
  }
  if (!bills.length && !input.additionalComponents.length) reasons.add('COST_NOT_PROVIDED')
  if (!amounts.size && !reasons.size) reasons.add('NO_APPLICABLE_COST')
  const nativeSubtotals = [...amounts]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, amount]) => ({ currency, amount: amount.toString() }))
  if (nativeSubtotals.some((v) => v.currency !== input.currency)) reasons.add('FIXED_FX_REQUIRED')
  const knownSubtotal = amounts.get(input.currency)?.toString() ?? null
  const totalCost = reasons.size === 0 ? knownSubtotal : null
  const outcomes = observation.records.filter((v) => v.kind === 'outcome')
  const result = outcomes.length === 1 ? outcomes[0]! : null
  let denominatorReason: string | null = null
  let jointAccepted: string | null = null
  if (!result || result.kind !== 'outcome') denominatorReason = 'OUTCOME_SCOPE_UNCONFIRMED'
  else if (result.data.jointBasis !== 'direct_joint' || result.data.jointPassedCount === null)
    denominatorReason = 'DIRECT_JOINT_REQUIRED'
  else {
    jointAccepted = result.data.jointPassedCount
    if (parseEnterpriseDecimal(jointAccepted).isZero())
      denominatorReason = 'ZERO_ACCEPTED_DENOMINATOR'
    else if (
      result.completeness !== 'complete' ||
      parseEnterpriseDecimal(result.data.missingCount).isPositive()
    )
      denominatorReason = 'OUTCOME_COVERAGE_PARTIAL'
    else if (
      result.data.sampleMethod !== 'full_population' ||
      !parseEnterpriseDecimal(result.data.eligibleCount).equals(
        parseEnterpriseDecimal(result.data.populationCount),
      )
    )
      denominatorReason = 'OUTCOME_POPULATION_COVERAGE_UNCONFIRMED'
  }
  const syntheticDependency =
    observation.records.some((v) => v.syntheticDependency) ||
    input.additionalComponents.some((v) =>
      v.evidenceRefs.some((ref) => ref.dataType === 'synthetic_fixture'),
    )
  return {
    context: observation.context,
    costScope: 'provided_records_and_declared_components' as const,
    currency: input.currency,
    costBasis: input.costBasis,
    valueStatus:
      totalCost !== null
        ? ('calculated' as const)
        : knownSubtotal !== null
          ? ('partial' as const)
          : ('unknown' as const),
    knownSubtotal,
    totalCost,
    nativeSubtotals,
    jointAccepted,
    unitCost:
      totalCost !== null && denominatorReason === null && jointAccepted !== null
        ? parseEnterpriseDecimal(totalCost)
            .dividedBy(parseEnterpriseDecimal(jointAccepted))
            .toString()
        : null,
    denominatorReason,
    reasons: [...reasons].sort(),
    reconciliationDelta: deltas.length ? sum(deltas).toString() : null,
    attribution: observation.detailCoverage.attribution,
    evidenceKind: syntheticDependency
      ? ('synthetic' as const)
      : bills.some((v) => v.data.estimated) ||
          input.additionalComponents.some((v) => v.inclusion !== 'included')
        ? ('assumed' as const)
        : ('observed' as const),
    syntheticDependency,
    sourceRefs: observation.sourceRefs,
    requiresCurrentAccessCheck: true as const,
  }
}

export interface SupplyChainTokens {
  readonly inputTotal: string
  readonly outputTotal: string
  readonly cacheRead: string
  readonly cacheWrite: string
  readonly reasoning: string
  readonly cacheIncludedInInput: boolean | null
  readonly cacheWriteIncludedInInput?: boolean | null
  readonly reasoningIncludedInOutput: boolean | null
}
export interface SupplyChainTokenPrice {
  readonly currency: string
  readonly unit: 'per_1000_tokens' | 'per_million_tokens'
  readonly input: string | null
  readonly output: string | null
  readonly cacheRead: string | null
  readonly cacheWrite: string | null
  readonly reasoning: string | null
}
export function priceSupplyChainTokens(tokens: SupplyChainTokens, price: SupplyChainTokenPrice) {
  Money.zero(price.currency)
  if (!['per_1000_tokens', 'per_million_tokens'].includes(price.unit))
    throw new InvalidInputError('price.unit', '토큰 단가의 분모를 명시해야 합니다.')
  const counts = {
    input: parseEnterpriseDecimal(tokens.inputTotal),
    output: parseEnterpriseDecimal(tokens.outputTotal),
    read: parseEnterpriseDecimal(tokens.cacheRead),
    write: parseEnterpriseDecimal(tokens.cacheWrite),
    reasoning: parseEnterpriseDecimal(tokens.reasoning),
  }
  if (Object.values(counts).some((v) => v.isNegative() || !v.isInteger()))
    throw new InvalidInputError('tokens', '토큰 수량은 0 이상 정수여야 합니다.')
  for (const rate of [
    price.input,
    price.output,
    price.cacheRead,
    price.cacheWrite,
    price.reasoning,
  ])
    if (rate !== null && parseEnterpriseDecimal(rate).isNegative())
      throw new InvalidInputError('price', '토큰 단가는 음수일 수 없습니다.')
  for (const flag of [
    tokens.cacheIncludedInInput,
    tokens.cacheWriteIncludedInInput ?? null,
    tokens.reasoningIncludedInOutput,
  ])
    if (flag !== null && typeof flag !== 'boolean')
      throw new InvalidInputError('tokens', '과금 포함 관계는 true·false·미확인입니다.')
  const includedCache = (tokens.cacheIncludedInInput === true ? counts.read : Decimal.ZERO).plus(
    tokens.cacheWriteIncludedInInput === true ? counts.write : Decimal.ZERO,
  )
  if (
    includedCache.compare(counts.input) > 0 ||
    (tokens.reasoningIncludedInOutput === true && counts.reasoning.compare(counts.output) > 0)
  )
    throw new InvalidInputError('tokens', '부분집합 토큰 수가 전체 토큰 수를 초과했습니다.')
  const unknownRelation =
    (counts.read.isPositive() && tokens.cacheIncludedInInput === null) ||
    (counts.write.isPositive() && tokens.cacheWriteIncludedInInput == null) ||
    (counts.reasoning.isPositive() && tokens.reasoningIncludedInOutput === null)
  if (unknownRelation)
    return {
      valueStatus: 'unknown' as const,
      amount: null,
      currency: price.currency,
      reason: 'TOKEN_INCLUSION_UNKNOWN',
      knownSubtotal: null,
    }
  const meters = [
    [counts.input.minus(includedCache), price.input],
    [counts.read, price.cacheRead],
    [counts.write, price.cacheWrite],
    [counts.output, price.output],
    [tokens.reasoningIncludedInOutput === true ? Decimal.ZERO : counts.reasoning, price.reasoning],
  ] as const
  let known = Decimal.ZERO
  let missing = false
  let hasPricedQuantity = false
  const divisor = Decimal.parse(price.unit === 'per_1000_tokens' ? '1000' : '1000000')
  for (const [quantity, rate] of meters) {
    if (quantity.isZero()) continue
    if (rate === null) missing = true
    else {
      hasPricedQuantity = true
      known = known.plus(quantity.times(parseEnterpriseDecimal(rate)).dividedBy(divisor))
    }
  }
  return {
    valueStatus: missing
      ? hasPricedQuantity
        ? ('partial' as const)
        : ('unknown' as const)
      : ('calculated' as const),
    amount: missing ? null : known.toString(),
    currency: price.currency,
    knownSubtotal: missing && !hasPricedQuantity ? null : known.toString(),
    reason: missing ? 'TOKEN_PRICE_MISSING' : null,
  }
}
