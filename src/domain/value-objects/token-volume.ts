import { requireNonNegative } from '@/domain/shared/input-guards'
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

export function scaleTokenVolume(volume: TokenVolume, factor: Decimal): TokenVolume {
  requireNonNegative(factor, 'factor')
  return tokenVolume(volume.input.times(factor), volume.output.times(factor))
}
