import { requireNonNegative, requirePositive } from '@/domain/shared/input-guards'
import { Decimal } from '@/domain/value-objects/decimal'
import { TOKENS_PER_MILLION } from '@/domain/value-objects/units'

/**
 * 업무의 요청 1건 형태다. multiplier는 업무 수요 가정의 반복 배수(요청당 토큰에 포함되지 않은 반복 작업과 재시도)이며,
 * 요청 수에 곱하므로 입력 토큰과 출력 토큰에 같은 비율로 적용된다.
 */
export interface RequestShape {
  readonly inputTokens: Decimal
  readonly outputTokens: Decimal
  readonly multiplier: Decimal
}

/** 100만 토큰당 입력 단가와 출력 단가다. */
export interface TokenRates {
  readonly inputPerMillion: Decimal
  readonly outputPerMillion: Decimal
}

/** 응답 속도다. firstTokenSeconds는 첫 토큰 지연(초), outputTokensPerSecond는 요청 1건의 출력 속도다. */
export interface ResponseSpeed {
  readonly firstTokenSeconds: Decimal
  readonly outputTokensPerSecond: Decimal
}

/**
 * 업무 기준 혼합 단가(100만 토큰당)다. 업무의 요청당 입력 토큰과 출력 토큰 비율로 입력 단가와 출력 단가를 가중
 * 평균한다. 반복 배수는 입력 토큰과 출력 토큰에 같은 비율로 적용되므로 결과에 영향을 주지 않는다. 요청당 토큰이
 * 0이면 비율을 정할 수 없으므로 undefined다.
 */
export function blendedPricePerMillion(
  shape: RequestShape,
  rates: TokenRates,
): Decimal | undefined {
  validate(shape, rates)
  const tokens = shape.inputTokens.plus(shape.outputTokens)
  if (tokens.isZero()) {
    return undefined
  }
  return tokenCost(shape, rates).dividedBy(tokens)
}

/** 요청 1건 비용이다. 반복 배수 × (입력 토큰 × 입력 단가 + 출력 토큰 × 출력 단가) ÷ 1,000,000이다. */
export function requestCost(shape: RequestShape, rates: TokenRates): Decimal {
  validate(shape, rates)
  return shape.multiplier.times(tokenCost(shape, rates)).dividedBy(TOKENS_PER_MILLION)
}

/** 품질 대비 비용이다. 지수 ÷ 혼합 단가이며, 혼합 단가가 0이거나 미산정이면 undefined다. */
export function qualityPerCost(
  score: Decimal,
  blendedPrice: Decimal | undefined,
): Decimal | undefined {
  requireNonNegative(score, 'score')
  if (blendedPrice === undefined || blendedPrice.isZero()) {
    return undefined
  }
  requireNonNegative(blendedPrice, 'blendedPrice')
  return score.dividedBy(blendedPrice)
}

/**
 * 응답 완료 시간(초)이다. 첫 토큰 지연 + 출력 토큰 ÷ 출력 속도다. 반복 배수는 별도 요청의 반복이므로 요청 1건의
 * 완료 시간에 적용하지 않는다. 속도 값이 없거나 출력 속도가 0이면 undefined다.
 */
export function responseCompletionSeconds(
  shape: RequestShape,
  speed: ResponseSpeed | undefined,
): Decimal | undefined {
  if (speed === undefined || speed.outputTokensPerSecond.isZero()) {
    return undefined
  }
  requireNonNegative(speed.firstTokenSeconds, 'firstTokenSeconds')
  requirePositive(speed.outputTokensPerSecond, 'outputTokensPerSecond')
  requireNonNegative(shape.outputTokens, 'outputTokens')
  return speed.firstTokenSeconds.plus(shape.outputTokens.dividedBy(speed.outputTokensPerSecond))
}

/** 파레토 선을 계산할 점이다. price는 낮을수록, score는 높을수록 좋다. */
export interface FrontierPoint {
  readonly price: Decimal
  readonly score: Decimal
}

/**
 * 파레토 선의 점을 단가가 낮은 순서(단가가 같으면 지수가 높은 순서)로 반환한다. 다른 점이 단가가 같거나 낮고 지수가
 * 같거나 높으면서, 둘 중 하나가 더 좋으면 그 점에 지배된다. 단가와 지수가 모두 같은 점은 서로 지배하지 않으므로
 * 함께 포함한다.
 */
export function paretoFrontier<T extends FrontierPoint>(points: readonly T[]): T[] {
  const dominated = (point: T) =>
    points.some(
      (other) =>
        other.price.compare(point.price) <= 0 &&
        other.score.compare(point.score) >= 0 &&
        (other.price.compare(point.price) < 0 || other.score.compare(point.score) > 0),
    )
  return points
    .filter((point) => !dominated(point))
    .toSorted((left, right) => left.price.compare(right.price) || right.score.compare(left.score))
}

function tokenCost(shape: RequestShape, rates: TokenRates): Decimal {
  return shape.inputTokens
    .times(rates.inputPerMillion)
    .plus(shape.outputTokens.times(rates.outputPerMillion))
}

function validate(shape: RequestShape, rates: TokenRates): void {
  requireNonNegative(shape.inputTokens, 'inputTokens')
  requireNonNegative(shape.outputTokens, 'outputTokens')
  requirePositive(shape.multiplier, 'multiplier')
  requireNonNegative(rates.inputPerMillion, 'inputPerMillion')
  requireNonNegative(rates.outputPerMillion, 'outputPerMillion')
}
