import { Decimal } from '@/domain/value-objects/decimal'

/** 교차 검증에 사용하는 집계기다(E5). */
export const AGGREGATORS = ['openrouter', 'models-dev', 'litellm', 'shadeform'] as const
export type AggregatorId = (typeof AGGREGATORS)[number]

/** 교차 검증하는 과금 항목이다. 토큰 단가는 USD 기준 100만 토큰당, GPU 단가는 USD 기준 GPU 1개 시간당 가격이다. */
export type CrossCheckDimension = 'input_token' | 'output_token' | 'gpu_hour'

/** 1차 출처(공급업체 공식 경로)의 가격 1개다. model은 모델 ID 또는 하드웨어 ID다. */
export interface CrossCheckPrice {
  readonly provider: string
  readonly model: string
  readonly dimension: CrossCheckDimension
  readonly rate: string
}

/** 집계기가 기록한 공급업체 가격 1개다. */
export interface AggregatorObservation extends CrossCheckPrice {
  readonly aggregator: AggregatorId
}

interface KeyedItem {
  readonly key: string
  readonly provider: string
  readonly model: string
  readonly dimension: CrossCheckDimension
}

/** 1차 값과 집계기 값의 차이가 허용 범위를 넘은 경우다. differenceRate는 (집계기 값 − 1차 값) ÷ 1차 값이다. */
export interface AggregatorWarning extends KeyedItem {
  readonly aggregator: AggregatorId
  readonly primaryRate: string
  readonly aggregatorRate: string
  readonly differenceRate: string
}

/** 1차 출처가 없는 공급업체에서 집계기 2곳 이상이 같은 값을 기록한 '집계기 기준 가격'이다. */
export interface AggregatorReferencePrice extends KeyedItem {
  readonly rate: string
  readonly aggregators: readonly AggregatorId[]
  readonly priceKind: 'aggregator'
}

/** 1차 출처가 없고, 집계기 2곳 이상의 값이 서로 달라 수동 확인이 필요한 항목이다. */
export interface AggregatorDisagreement extends KeyedItem {
  readonly rates: readonly { readonly aggregator: AggregatorId; readonly rate: string }[]
}

/**
 * 교차 검증 결과다. 경고, 집계기 기준 가격, 수동 확인 대상만 담고, 발행 후보는 만들지 않는다(L8). 집계기 값에는
 * 계약가, 시간대 기본값, 오류값이 섞일 수 있기 때문이다.
 */
export interface CrossCheckReport {
  readonly warnings: readonly AggregatorWarning[]
  readonly references: readonly AggregatorReferencePrice[]
  readonly unresolved: readonly AggregatorDisagreement[]
  readonly counts: {
    readonly compared: number
    readonly warnings: number
    readonly references: number
    readonly unresolved: number
  }
}

/** 1차 값과의 차이를 경고하는 기준(20%)이다. */
export const CROSS_CHECK_TOLERANCE = Decimal.parse('0.2')

/**
 * 집계기마다 다른 공급업체 식별자를 같은 이름으로 모은다. 키는 영문 소문자와 숫자만 남긴 이름이다. 예를 들어
 * LiteLLM의 'bedrock', models.dev의 'amazon-bedrock', 1차 출처의 'AWS'는 모두 'aws'다.
 */
const PROVIDER_ALIASES: Readonly<Record<string, string>> = {
  amazon: 'aws',
  amazonbedrock: 'aws',
  bedrock: 'aws',
  bedrockconverse: 'aws',
  awsbedrock: 'aws',
  microsoftazure: 'azure',
  azureai: 'azure',
  azureaifoundry: 'azure',
  googlecloud: 'google',
  gemini: 'google',
  googleaistudio: 'google',
  vertexai: 'google',
  oracle: 'oci',
  oracleoci: 'oci',
  oraclecloud: 'oci',
  fireworksai: 'fireworks',
  togetherai: 'together',
  lambdalabs: 'lambda',
  workersai: 'cloudflare',
  cloudflareworkersai: 'cloudflare',
  xaiapi: 'xai',
}

function providerSlugOf(provider: string): string {
  const slug = provider.toLowerCase().replace(/[^a-z0-9]/g, '')
  return PROVIDER_ALIASES[slug] ?? slug
}

/**
 * 모델 이름의 비교 표기다. 경로의 마지막 부분만 사용하고('openai/gpt-oss-120b'는 'gpt-oss-120b'), Bedrock의 추론
 * 범위와 제작사 접두어('global.anthropic.')를 지운 뒤, 영문 소문자와 숫자 외의 글자를 '-'로 바꾼다. 따라서 'claude-opus-5.5'와
 * 'claude-opus-5-5'는 같은 모델이다.
 */
function modelSlugOf(model: string): string {
  const last = model.slice(model.lastIndexOf('/') + 1).toLowerCase()
  return last
    .replace(/^(?:[a-z][a-z0-9-]*\.(?=[a-z]))+/, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/** 공급업체, 모델, 과금 항목의 비교 키다. */
export function crossCheckKeyOf(
  provider: string,
  model: string,
  dimension: CrossCheckDimension,
): string {
  return `${providerSlugOf(provider)}|${modelSlugOf(model)}|${dimension}`
}

/** 해석할 수 있는 양의 단가다. 지수 표기나 소수점 12자리를 넘는 값처럼 해석할 수 없으면 null이다. */
function rateOf(text: string): Decimal | null {
  try {
    const rate = Decimal.parse(text)
    return rate.isPositive() ? rate : null
  } catch {
    return null
  }
}

const modelPartOf = (key: string) => key.slice(key.indexOf('|') + 1)

const byKey = <T extends { readonly key: string }>(left: T, right: T) =>
  left.key < right.key ? -1 : left.key > right.key ? 1 : 0

/**
 * 1차 출처 가격과 집계기 가격을 비교한다(2D 7-4). 먼저 1차 값이 있는 항목은 집계기 값마다 가장 가까운 1차 값(지역이
 * 여러 개인 경우)과 비교해, 차이가 허용 범위(20%)를 넘으면 경고한다. 다음으로 1차 값이 없는 항목은 서로 다른 집계기
 * 2곳 이상이 같은 값을 기록했을 때만 집계기 기준 가격으로 기록하고, 같은 값이 없으면 수동 확인 대상으로 기록한다.
 * 이때 1차 가격이 있는 모델(다른 공급업체의 1차 가격 포함)만 기록하므로, 대시보드가 다루지 않는 모델은 제외한다.
 * 또한 집계기 1곳만 기록한 항목은 비교 근거가 부족하므로 기록하지 않는다.
 */
export function crossCheckAggregatorPrices(
  primary: readonly CrossCheckPrice[],
  observations: readonly AggregatorObservation[],
  tolerance: Decimal = CROSS_CHECK_TOLERANCE,
): CrossCheckReport {
  const primaryByKey = new Map<string, { price: CrossCheckPrice; rate: Decimal }[]>()
  for (const price of primary) {
    const key = crossCheckKeyOf(price.provider, price.model, price.dimension)
    const rate = rateOf(price.rate)
    if (rate === null) continue
    primaryByKey.set(key, [...(primaryByKey.get(key) ?? []), { price, rate }])
  }
  // 모델·과금 항목(비교 키의 공급업체 뒤 부분)이다. 1차 가격이 있는 모델만 다른 공급업체의 집계기 값을 기록한다.
  const pricedModels = new Set([...primaryByKey.keys()].map(modelPartOf))
  const warnings: AggregatorWarning[] = []
  const withoutPrimary = new Map<string, AggregatorObservation[]>()
  let compared = 0
  for (const observation of observations) {
    const key = crossCheckKeyOf(observation.provider, observation.model, observation.dimension)
    const rate = rateOf(observation.rate)
    if (rate === null) continue
    const candidates = primaryByKey.get(key)
    if (candidates === undefined) {
      if (!pricedModels.has(modelPartOf(key))) continue
      withoutPrimary.set(key, [...(withoutPrimary.get(key) ?? []), observation])
      continue
    }
    compared += 1
    const nearest = candidates
      .map((candidate) => ({ ...candidate, difference: rate.minus(candidate.rate) }))
      .toSorted((left, right) => absolute(left.difference).compare(absolute(right.difference)))[0]!
    const differenceRate = nearest.difference.dividedBy(nearest.rate)
    if (absolute(differenceRate).compare(tolerance) > 0)
      warnings.push({
        key,
        provider: nearest.price.provider,
        model: nearest.price.model,
        dimension: nearest.price.dimension,
        aggregator: observation.aggregator,
        primaryRate: nearest.rate.toString(),
        aggregatorRate: rate.toString(),
        differenceRate: differenceRate.toFixed(6),
      })
  }
  const references: AggregatorReferencePrice[] = []
  const unresolved: AggregatorDisagreement[] = []
  for (const [key, items] of withoutPrimary) {
    const aggregatorsByRate = new Map<string, Set<AggregatorId>>()
    for (const item of items) {
      const rate = Decimal.parse(item.rate).toString()
      aggregatorsByRate.set(rate, (aggregatorsByRate.get(rate) ?? new Set()).add(item.aggregator))
    }
    const aggregators = new Set(items.map(({ aggregator }) => aggregator))
    if (aggregators.size < 2) continue
    const [agreed] = [...aggregatorsByRate.entries()]
      .filter(([, set]) => set.size >= 2)
      .toSorted(
        ([leftRate, left], [rightRate, right]) =>
          right.size - left.size || Decimal.parse(leftRate).compare(Decimal.parse(rightRate)),
      )
    const first =
      agreed === undefined
        ? items[0]!
        : items.find((item) => Decimal.parse(item.rate).toString() === agreed[0])!
    const common = { key, provider: first.provider, model: first.model, dimension: first.dimension }
    if (agreed !== undefined) {
      references.push({
        ...common,
        rate: agreed[0],
        aggregators: [...agreed[1]].sort(),
        priceKind: 'aggregator',
      })
      continue
    }
    const rates = new Map<string, { aggregator: AggregatorId; rate: string }>()
    for (const item of items) {
      const rate = Decimal.parse(item.rate).toString()
      rates.set(`${item.aggregator}|${rate}`, { aggregator: item.aggregator, rate })
    }
    unresolved.push({
      ...common,
      rates: [...rates.values()].sort((left, right) =>
        left.aggregator === right.aggregator
          ? Decimal.parse(left.rate).compare(Decimal.parse(right.rate))
          : left.aggregator < right.aggregator
            ? -1
            : 1,
      ),
    })
  }
  return {
    warnings: warnings.sort(byKey),
    references: references.sort(byKey),
    unresolved: unresolved.sort(byKey),
    counts: {
      compared,
      warnings: warnings.length,
      references: references.length,
      unresolved: unresolved.length,
    },
  }
}

function absolute(value: Decimal): Decimal {
  return value.isNegative() ? Decimal.ZERO.minus(value) : value
}
