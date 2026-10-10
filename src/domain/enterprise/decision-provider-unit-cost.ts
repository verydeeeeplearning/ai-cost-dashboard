import { InvalidInputError } from '@/domain/errors/domain-error'
import { PlatformDomainError } from '@/domain/platform/platform-error'
import {
  pricePerQuantity,
  type PriceDimension,
  type PriceRevision,
} from '@/domain/platform/catalog/price-revision'
import {
  priceSelectionOf,
  resolvePriceRevision,
  type PriceQuery,
  type PriceSelection,
} from '@/domain/platform/catalog/resolve-price'
import { calculateApiCost, hasUnsupportedApiConditions } from '@/domain/services/api-cost'
import {
  calculatedCost,
  sumCosts,
  unknownCost,
  type CostValue,
} from '@/domain/value-objects/cost-value'
import { Decimal } from '@/domain/value-objects/decimal'
import { createEvidence, evidenceInput, type Evidence } from '@/domain/value-objects/evidence'
import { isCurrencyCode, Money } from '@/domain/value-objects/money'
import { tokenVolume } from '@/domain/value-objects/token-volume'
import { priceMarketOf, sameMarket } from '@/domain/value-objects/vendor-price-key'
import { assertEnterprisePeriod, parseEnterpriseDecimal, type EnterprisePeriod } from './context'
import { assertEnterpriseText } from './business-service'

const TOKEN_DIMENSIONS = ['input_token', 'output_token', 'cache_read', 'cache_write'] as const
type TokenDimension = (typeof TOKEN_DIMENSIONS)[number]
export interface DecisionProviderCostInput {
  readonly period: EnterprisePeriod
  readonly currency: string
  readonly temporalPolicy: 'effective_period' | 'snapshot_reference'
  readonly selection: PriceSelection
  readonly scope: {
    readonly supportPlan: string | null
    readonly includedResourceIds: readonly string[] | null
    readonly power: 'included' | 'excluded' | 'unknown'
    readonly taxes: 'included' | 'excluded' | 'unknown'
  }
  readonly usage:
    | {
        readonly kind: 'gpu'
        readonly units: string
        readonly gpusPerUnit: number
        readonly billingPeriod: 'hour' | 'month'
        readonly months: string
        readonly hoursPerMonth: string | null
        readonly pricingCondition: 'on_demand' | 'spot' | 'reserved_1_year' | 'reserved_3_year'
      }
    | {
        readonly kind: 'api'
        readonly tokens: Readonly<Record<TokenDimension, string | null>>
        readonly requests: string | null
        readonly batch: boolean
        readonly contextTokens: number | null
        readonly cacheTtlSeconds: number | null
      }
}
export interface DecisionProviderCostLine {
  readonly dimension: PriceDimension
  readonly quantity: string | null
  readonly unit: string
  readonly normalizedRate: string | null
  readonly normalizedUnitQuantity: string
  readonly price: { readonly id: string; readonly contentHash: string } | null
  readonly original: {
    readonly rate: string
    readonly currency: string
    readonly unitQuantity: string
    readonly gpusPerUnit: number | null
  } | null
  readonly commitmentMonths: number | null
  readonly upfrontPerUnit: string | null
  readonly cost: CostValue
  readonly evidence: Evidence
}
export interface DecisionProviderCostResult {
  readonly version: 'decision-provider-unit-cost/1'
  readonly input: DecisionProviderCostInput
  readonly lines: readonly DecisionProviderCostLine[]
  /** 공급 사용료만 합산합니다. 선납·계약 의무·전력·세금·지원비를 자동 가산하지 않습니다. */
  readonly subtotal: CostValue
  readonly warnings: readonly string[]
  readonly claims: {
    readonly fullTca: false
    readonly cashSavings: false
    readonly customerQuality: false
    readonly contractConfirmed: false
  }
}
function invalid(field: string): never {
  throw new InvalidInputError(field, '과금 단위·수량·기간·적용 조건을 확인해야 합니다.')
}
function amount(value: string, field: string, integer = false): Decimal {
  const parsed = parseEnterpriseDecimal(value, field)
  if (parsed.isNegative() || (integer && !parsed.isInteger())) invalid(field)
  return parsed
}
function localDate(at: number, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(at)
  const part = (name: string) => parts.find((v) => v.type === name)!.value
  return `${part('year')}-${part('month')}-${part('day')}`
}
function coversPeriod(price: PriceRevision, period: EnterprisePeriod): boolean {
  return (
    price.effectiveFrom !== null &&
    price.effectiveFrom <= localDate(Date.parse(period.start), period.timeZone) &&
    (price.effectiveUntil === null ||
      localDate(Date.parse(period.end) - 1, period.timeZone) < price.effectiveUntil)
  )
}
function validate(input: DecisionProviderCostInput): void {
  assertEnterprisePeriod(input.period)
  if (
    !isCurrencyCode(input.currency) ||
    !['effective_period', 'snapshot_reference'].includes(input.temporalPolicy)
  )
    invalid('context')
  const scope = input.scope
  if (scope.supportPlan !== null) assertEnterpriseText(scope.supportPlan, 'supportPlan', 200)
  if (scope.includedResourceIds !== null) {
    if (
      !Array.isArray(scope.includedResourceIds) ||
      scope.includedResourceIds.length > 64 ||
      new Set(scope.includedResourceIds).size !== scope.includedResourceIds.length
    )
      invalid('includedResourceIds')
    scope.includedResourceIds.forEach((id) => assertEnterpriseText(id, 'includedResourceId', 200))
  }
  if (![scope.power, scope.taxes].every((v) => ['included', 'excluded', 'unknown'].includes(v)))
    invalid('scope')
  const u = input.usage
  if (u.kind === 'gpu') {
    amount(u.units, 'units', true)
    const months = amount(u.months, 'months')
    if (
      !months.isPositive() ||
      !Number.isSafeInteger(u.gpusPerUnit) ||
      u.gpusPerUnit <= 0 ||
      !['hour', 'month'].includes(u.billingPeriod) ||
      !['on_demand', 'spot', 'reserved_1_year', 'reserved_3_year'].includes(u.pricingCondition)
    )
      invalid('gpuUsage')
    if (u.hoursPerMonth !== null) {
      const hours = amount(u.hoursPerMonth, 'hoursPerMonth').times(months)
      const available = Decimal.fromInteger(
        Date.parse(input.period.end) - Date.parse(input.period.start),
      ).dividedBy(Decimal.fromInteger(3600000))
      if (u.billingPeriod === 'hour' && hours.compare(available) > 0)
        invalid('billedHoursOutsidePeriod')
    }
  } else if (u.kind === 'api') {
    if (
      typeof u.batch !== 'boolean' ||
      !u.tokens ||
      Object.keys(u.tokens).length !== TOKEN_DIMENSIONS.length ||
      Object.keys(u.tokens).some((key) => !TOKEN_DIMENSIONS.includes(key as TokenDimension))
    )
      invalid('apiUsage')
    for (const key of TOKEN_DIMENSIONS) if (u.tokens[key] !== null) amount(u.tokens[key], key, true)
    if (u.requests !== null) amount(u.requests, 'requests', true)
    if (u.contextTokens !== null && (!Number.isSafeInteger(u.contextTokens) || u.contextTokens < 0))
      invalid('contextTokens')
    if (
      u.cacheTtlSeconds !== null &&
      (!Number.isSafeInteger(u.cacheTtlSeconds) || u.cacheTtlSeconds <= 0)
    )
      invalid('cacheTtlSeconds')
  } else invalid('usage')
}
function line(
  input: DecisionProviderCostInput,
  dimension: PriceDimension,
  quantity: Decimal | null,
  query: PriceQuery,
  missingQuantity: string,
): DecisionProviderCostLine {
  const selected = resolvePriceRevision(query, input.selection.revisions)
  const price = selected.status === 'selected' ? selected.price : null
  const gpu = input.usage.kind === 'gpu' ? input.usage : null
  const gpuUnit = price?.conditions.gpusPerUnit !== undefined ? 'instance' : 'gpu'
  const unit = gpu
    ? `${gpuUnit}_${gpu.billingPeriod}`
    : dimension === 'request'
      ? 'request'
      : 'token'
  const billed =
    gpu && price?.conditions.gpusPerUnit === undefined
      ? (quantity?.times(Decimal.fromInteger(gpu.gpusPerUnit)) ?? null)
      : quantity
  const normalizedUnitQuantity = TOKEN_DIMENSIONS.includes(dimension as TokenDimension)
    ? '1000000'
    : '1'
  let normalized: Decimal | null = null
  let reason: string | null = selected.status === 'incomplete' ? selected.code : null
  if (price) {
    const requiredTerm =
      gpu?.pricingCondition === 'reserved_1_year'
        ? 12
        : gpu?.pricingCondition === 'reserved_3_year'
          ? 36
          : null
    if (
      gpu
        ? price.conditions.minimumSeats !== undefined ||
          (requiredTerm !== null && price.conditions.commitmentMonths !== requiredTerm) ||
          (requiredTerm === null && price.conditions.commitmentMonths !== undefined)
        : hasUnsupportedApiConditions(price)
    )
      reason = 'PRICE_CONDITION_UNSUPPORTED'
    if (input.temporalPolicy === 'effective_period' && !coversPeriod(price, input.period))
      reason = 'PRICE_PERIOD_NOT_COVERED'
    try {
      normalized = pricePerQuantity(price, normalizedUnitQuantity)
    } catch (error) {
      if (error instanceof PlatformDomainError && error.code === 'VALIDATION_FAILED')
        reason = 'PRICE_CONDITION_UNSUPPORTED'
      else throw error
    }
  }
  let cost: CostValue
  if (billed === null) cost = unknownCost('PROVIDER_USAGE_UNKNOWN', [missingQuantity])
  else if (billed.isZero()) cost = calculatedCost(Money.zero(input.currency))
  else if (reason || normalized === null || price === null)
    cost = unknownCost(reason ?? 'PRICE_MISSING', [`${dimension}.price`])
  else
    cost =
      normalizedUnitQuantity === '1000000'
        ? calculateApiCost(
            tokenVolume(billed, Decimal.ZERO),
            { inputPerMillion: normalized, sourceRef: price.id },
            price.currency,
          ).cost
        : calculatedCost(Money.of(billed.times(normalized), price.currency))
  if (
    billed?.isPositive() &&
    normalized?.isPositive() &&
    cost.status === 'calculated' &&
    cost.value.amount.isZero()
  )
    cost = unknownCost('PRICE_PRECISION_UNSUPPORTED', [`${dimension}.cost`])
  return {
    dimension,
    quantity: billed?.toString() ?? null,
    unit,
    normalizedRate: normalized?.toString() ?? null,
    normalizedUnitQuantity,
    price: price ? { id: price.id, contentHash: price.contentHash } : null,
    original: price
      ? {
          rate: price.rate,
          currency: price.currency,
          unitQuantity: price.unitQuantity,
          gpusPerUnit: price.conditions.gpusPerUnit ?? null,
        }
      : null,
    commitmentMonths: price?.conditions.commitmentMonths ?? null,
    upfrontPerUnit: price?.conditions.upfrontAmount ?? null,
    cost,
    evidence: createEvidence(
      'enterprise.provider_unit_cost',
      [
        evidenceInput('priceRevisionId', price?.id ?? null, undefined, price?.id),
        evidenceInput('priceContentHash', price?.contentHash ?? null),
        evidenceInput('nativeRate', price?.rate ?? null, price?.currency, price?.id),
        evidenceInput('nativeUnitQuantity', price?.unitQuantity ?? null, unit),
        evidenceInput('normalizedRate', normalized, price?.currency),
        evidenceInput('normalizedUnitQuantity', normalizedUnitQuantity, unit),
        evidenceInput('billedQuantity', billed, unit),
        ...(gpu
          ? [
              evidenceInput('instances', gpu.units, 'instances'),
              evidenceInput('gpusPerInstance', String(gpu.gpusPerUnit), 'GPUs'),
              evidenceInput('months', gpu.months, 'months'),
              evidenceInput('hoursPerMonth', gpu.hoursPerMonth, 'hours/month'),
            ]
          : []),
      ],
      [
        { code: 'COST_SCOPE', value: 'provider_usage_only' },
        { code: 'TEMPORAL_POLICY', value: input.temporalPolicy },
      ],
    ),
  }
}
/** 권한·출처의 적용 확인을 마친 고정 입력을 계산합니다. 순수 계산 자체가 자료 이용을 허가하지 않습니다. */
export function calculateDecisionProviderCost(
  input: DecisionProviderCostInput,
): DecisionProviderCostResult {
  validate(input)
  const fixed: DecisionProviderCostInput = {
    ...input,
    period: { ...input.period },
    selection: priceSelectionOf(input.selection),
    scope: {
      ...input.scope,
      includedResourceIds: input.scope.includedResourceIds?.toSorted() ?? null,
    },
    usage:
      input.usage.kind === 'api'
        ? { ...input.usage, tokens: { ...input.usage.tokens } }
        : { ...input.usage },
  }
  const u = fixed.usage,
    query = fixed.selection.query
  const lines: DecisionProviderCostLine[] = []
  if (u.kind === 'gpu') {
    const count = amount(u.units, 'units', true),
      months = amount(u.months, 'months')
    const time =
      u.billingPeriod === 'month'
        ? months
        : u.hoursPerMonth === null
          ? null
          : amount(u.hoursPerMonth, 'hoursPerMonth').times(months)
    if (
      time?.isZero() &&
      u.hoursPerMonth !== null &&
      amount(u.hoursPerMonth, 'hoursPerMonth').isPositive()
    )
      invalid('billableQuantityPrecision')
    const quantity = count.isZero() ? Decimal.ZERO : (time?.times(count) ?? null)
    const dimension = u.billingPeriod === 'hour' ? 'gpu_hour' : 'gpu_month'
    lines.push(
      line(
        fixed,
        dimension,
        quantity,
        { ...query, dimension, billingPeriod: u.billingPeriod, gpusPerUnit: u.gpusPerUnit },
        'hoursPerMonth',
      ),
    )
  } else {
    const conditions = {
      ...query,
      batch: u.batch,
      ...(u.contextTokens === null ? {} : { contextTokens: u.contextTokens }),
      ...(u.cacheTtlSeconds === null ? {} : { cacheTtlSeconds: u.cacheTtlSeconds }),
    }
    for (const dimension of TOKEN_DIMENSIONS)
      lines.push(
        line(
          fixed,
          dimension,
          u.tokens[dimension] === null ? null : amount(u.tokens[dimension], dimension, true),
          { ...conditions, dimension },
          `${dimension}.quantity`,
        ),
      )
    // 요청 요금의 존재는 같은 시장·기간의 후보만으로 판단합니다. 다른 공급자의 요금을 끌어오지 않습니다.
    const requestExists = fixed.selection.revisions.some(
      (p) =>
        p.dimension === 'request' &&
        p.modelId === query.modelId &&
        p.optionId === query.optionId &&
        p.provider === query.provider &&
        p.channel === query.channel &&
        p.region === query.region &&
        sameMarket(p.market, query.market) &&
        (p.scope.kind === 'public'
          ? query.scope.kind === 'public' || query.contractPolicy === 'contract_then_public'
          : query.scope.kind === 'organization' &&
            p.scope.organizationId === query.scope.organizationId) &&
        (p.effectiveFrom === null || p.effectiveFrom <= query.valuationDate) &&
        (p.effectiveUntil === null || query.valuationDate < p.effectiveUntil),
    )
    if (requestExists)
      lines.push(
        line(
          fixed,
          'request',
          u.requests === null ? null : amount(u.requests, 'requests', true),
          { ...conditions, dimension: 'request' },
          'requests.quantity',
        ),
      )
  }
  const subtotal = sumCosts(
    lines.map(({ cost }) =>
      cost.status === 'calculated' && cost.value.currency !== fixed.currency
        ? unknownCost('FX_REQUIRED', [`fx.${cost.value.currency}.${fixed.currency}`])
        : cost,
    ),
  )
  const warnings = ['PROVIDER_USAGE_SUBTOTAL_ONLY', 'CUSTOMER_DISCOUNT_UNCONFIRMED']
  if (fixed.temporalPolicy === 'snapshot_reference') warnings.push('SNAPSHOT_ASSUMPTION_REQUIRED')
  if (lines.some((v) => v.commitmentMonths !== null))
    warnings.push('COMMITMENT_OBLIGATION_SEPARATE')
  if (fixed.scope.power === 'included') warnings.push('POWER_ALREADY_INCLUDED')
  return {
    version: 'decision-provider-unit-cost/1',
    input: fixed,
    lines,
    subtotal,
    warnings,
    claims: {
      fullTca: false,
      cashSavings: false,
      customerQuality: false,
      contractConfirmed: false,
    },
  }
}
export function compareDecisionProviderCostScopes(
  left: DecisionProviderCostResult,
  right: DecisionProviderCostResult,
) {
  const a = left.input,
    b = right.input,
    differences: string[] = []
  const same = (x: unknown, y: unknown) => JSON.stringify(x) === JSON.stringify(y)
  if (
    Date.parse(a.period.start) !== Date.parse(b.period.start) ||
    Date.parse(a.period.end) !== Date.parse(b.period.end) ||
    a.period.timeZone !== b.period.timeZone
  )
    differences.push('PERIOD_DIFFERENT')
  if (a.currency !== b.currency) differences.push('CURRENCY_DIFFERENT')
  const number = (v: string | null) => (v === null ? null : Decimal.parse(v).toString())
  const usage = (u: DecisionProviderCostInput['usage']) =>
    u.kind === 'gpu'
      ? [
          u.kind,
          number(u.units),
          u.gpusPerUnit,
          u.billingPeriod,
          number(u.months),
          number(u.hoursPerMonth),
          u.pricingCondition,
        ]
      : [
          u.kind,
          ...TOKEN_DIMENSIONS.map((key) => number(u.tokens[key])),
          number(u.requests),
          u.batch,
          u.contextTokens,
          u.cacheTtlSeconds,
        ]
  if (!same(usage(a.usage), usage(b.usage))) differences.push('USAGE_CONDITIONS_DIFFERENT')
  if (a.selection.query.modelId !== b.selection.query.modelId) differences.push('MODEL_DIFFERENT')
  if (
    a.usage.kind === 'gpu' &&
    b.usage.kind === 'gpu' &&
    a.selection.query.optionId !== b.selection.query.optionId
  )
    differences.push('GPU_CONFIGURATION_DIFFERENT')
  if (a.selection.query.channel !== b.selection.query.channel) differences.push('CHANNEL_DIFFERENT')
  if (
    a.temporalPolicy !== b.temporalPolicy ||
    a.selection.query.valuationDate !== b.selection.query.valuationDate
  )
    differences.push('PRICE_DATE_POLICY_DIFFERENT')
  if (a.selection.query.region !== b.selection.query.region) differences.push('REGION_DIFFERENT')
  if (!same(priceMarketOf(a.selection.query.market), priceMarketOf(b.selection.query.market)))
    differences.push('MARKET_DIFFERENT')
  if (a.selection.query.commitmentMonths !== b.selection.query.commitmentMonths)
    differences.push('COMMITMENT_DIFFERENT')
  const supportKnown = (v: string | null) =>
    v !== null && !/^(unknown|unconfirmed|unspecified|미확인|미정|\?)$/i.test(v.trim())
  if (
    supportKnown(a.scope.supportPlan) &&
    supportKnown(b.scope.supportPlan) &&
    a.scope.supportPlan !== b.scope.supportPlan
  )
    differences.push('SUPPORT_PLAN_DIFFERENT')
  if (
    a.scope.includedResourceIds !== null &&
    b.scope.includedResourceIds !== null &&
    !same(a.scope.includedResourceIds, b.scope.includedResourceIds)
  )
    differences.push('INCLUDED_RESOURCES_DIFFERENT')
  for (const key of ['power', 'taxes'] as const)
    if (a.scope[key] !== 'unknown' && b.scope[key] !== 'unknown' && a.scope[key] !== b.scope[key])
      differences.push(`${key.toUpperCase()}_SCOPE_DIFFERENT`)
  const unknown =
    [a, b].some(
      (v) =>
        !supportKnown(v.scope.supportPlan) ||
        v.scope.includedResourceIds === null ||
        v.scope.power === 'unknown' ||
        v.scope.taxes === 'unknown',
    ) ||
    left.subtotal.status !== 'calculated' ||
    right.subtotal.status !== 'calculated'
  return {
    status: differences.length
      ? ('different' as const)
      : unknown
        ? ('unknown' as const)
        : ('same' as const),
    differences,
  }
}
