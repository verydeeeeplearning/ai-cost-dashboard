import { requireBetween, requireNonNegative } from '@/domain/shared/input-guards'
import { Decimal } from './decimal'

/** 입력 토큰과 출력 토큰 수량이다. */
export interface TokenVolume {
  readonly input: Decimal
  readonly output: Decimal
}

export function tokenVolume(input: Decimal, output: Decimal): TokenVolume {
  requireNonNegative(input, 'inputTokens')
  requireNonNegative(output, 'outputTokens')
  const volume: TokenVolume = { input, output }
  return Object.freeze(volume)
}

export function totalTokens(volume: TokenVolume): Decimal {
  return volume.input.plus(volume.output)
}

export function sumTokenVolumes(volumes: readonly TokenVolume[]): TokenVolume {
  return volumes.reduce(
    (total, volume) =>
      tokenVolume(total.input.plus(volume.input), total.output.plus(volume.output)),
    tokenVolume(Decimal.ZERO, Decimal.ZERO),
  )
}

/** 전체 토큰을 입력 토큰 비중으로 나눈다. 출력 토큰은 전체 토큰에서 입력 토큰을 뺀 값이다. */
export function splitTokenVolume(total: Decimal, inputShare: Decimal): TokenVolume {
  requireBetween(inputShare, Decimal.ZERO, Decimal.ONE, 'inputShare')
  const input = total.times(inputShare)
  return tokenVolume(input, total.minus(input))
}

export function scaleTokenVolume(volume: TokenVolume, factor: Decimal): TokenVolume {
  requireNonNegative(factor, 'factor')
  return tokenVolume(volume.input.times(factor), volume.output.times(factor))
}
