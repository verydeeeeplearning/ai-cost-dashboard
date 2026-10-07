import { InvalidInputError } from '@/domain/errors/domain-error'
import { Decimal } from '@/domain/value-objects/decimal'
import { nonNegative, text } from './validation'

export interface PhysicalChips {
  readonly mode: 'integrated' | 'disaggregated'
  readonly prefillIds: readonly string[]
  readonly decodeIds: readonly string[]
}
export type EnergyBoundary = 'gpu' | 'it' | 'facility'
export type EnergyValidation = 'validated' | 'unconfirmed'
export type EnergyReference =
  | { readonly status: 'unknown'; readonly reasonCode: string }
  | {
      readonly status: 'calculated'
      readonly kwh: Decimal
      readonly boundary: EnergyBoundary
      readonly validation: EnergyValidation
      readonly interpretation: 'measured_reference' | 'unverified_reference' | 'rated_scenario'
    }

/** 통합 실행의 prefill/decode는 같은 물리 칩을 한 번만 셉니다. 분리 실행은 겹친 식별자를 거부합니다. */
export function physicalChipCount(input: PhysicalChips): number {
  if (!['integrated', 'disaggregated'].includes(input.mode))
    throw new InvalidInputError('mode', '물리 칩의 공유·분리 구성을 명시해야 합니다.')
  if (input.prefillIds.length + input.decodeIds.length > 100000)
    throw new InvalidInputError('chips', '물리 칩의 지원 범위를 벗어났습니다.')
  for (const ids of [input.prefillIds, input.decodeIds]) {
    ids.forEach((id) => text(id, 'chipId'))
    if (new Set(ids).size !== ids.length)
      throw new InvalidInputError('chipId', '역할 안에서 물리 칩이 중복됐습니다.')
  }
  if (input.mode === 'disaggregated' && input.prefillIds.some((id) => input.decodeIds.includes(id)))
    throw new InvalidInputError('chips', '분리 실행의 물리 칩 식별자가 겹칩니다.')
  return new Set([...input.prefillIds, ...input.decodeIds]).size
}
function validate(value: EnergyValidation, boundary: EnergyBoundary) {
  if (
    !['validated', 'unconfirmed'].includes(value) ||
    !['gpu', 'it', 'facility'].includes(boundary)
  )
    throw new InvalidInputError('measurement', '검증 상태와 에너지 경계를 명시해야 합니다.')
}
export function energyFromPower(input: {
  readonly chips: PhysicalChips
  readonly wattsPerChip: string | null
  readonly hours: string
  readonly basis: 'measured' | 'rated_estimate'
  readonly validation: EnergyValidation
}): EnergyReference {
  validate(input.validation, 'gpu')
  if (!['measured', 'rated_estimate'].includes(input.basis))
    throw new InvalidInputError('basis', '평균 전력 측정과 정격 추정을 구분해야 합니다.')
  const chips = physicalChipCount(input.chips),
    hours = nonNegative(input.hours, 'hours')
  if (input.wattsPerChip === null) return { status: 'unknown', reasonCode: 'POWER_UNCONFIRMED' }
  const kwh = nonNegative(input.wattsPerChip, 'wattsPerChip')
    .times(Decimal.fromInteger(chips))
    .times(hours)
    .dividedBy(Decimal.fromInteger(1000))
  return {
    status: 'calculated',
    kwh,
    boundary: 'gpu',
    validation: input.validation,
    interpretation:
      input.basis === 'rated_estimate'
        ? 'rated_scenario'
        : input.validation === 'validated'
          ? 'measured_reference'
          : 'unverified_reference',
  }
}

export function energyFromTokens(input: {
  readonly joulesPerToken: string | null
  readonly metricTokenBasis: 'input' | 'output' | 'total'
  readonly usageTokenBasis: 'input' | 'output' | 'total'
  readonly tokens: string
  readonly boundary: EnergyBoundary
  readonly validation: EnergyValidation
}): EnergyReference {
  validate(input.validation, input.boundary)
  if (
    !['input', 'output', 'total'].includes(input.metricTokenBasis) ||
    input.metricTokenBasis !== input.usageTokenBasis
  )
    throw new InvalidInputError('tokenBasis', '에너지 지표와 사용량의 토큰 분모가 같아야 합니다.')
  const tokens = nonNegative(input.tokens, 'tokens')
  if (!tokens.isInteger()) throw new InvalidInputError('tokens', '토큰 수는 정수여야 합니다.')
  if (input.joulesPerToken === null)
    return { status: 'unknown', reasonCode: 'ENERGY_METRIC_UNCONFIRMED' }
  const kwh = nonNegative(input.joulesPerToken, 'joulesPerToken')
    .times(tokens)
    .dividedBy(Decimal.fromInteger(3600000))
  return {
    status: 'calculated',
    kwh,
    boundary: input.boundary,
    validation: input.validation,
    interpretation:
      input.validation === 'validated' ? 'measured_reference' : 'unverified_reference',
  }
}

/** GPU 에너지는 IT 총에너지가 아닙니다. 확인한 IT 경계에만 PUE를 적용합니다. */
export function facilityEnergy(energy: EnergyReference, pue: string | null): EnergyReference {
  if (energy.status === 'unknown') return energy
  validate(energy.validation, energy.boundary)
  if (energy.boundary === 'facility') {
    if (pue !== null)
      throw new InvalidInputError('pue', '시설 에너지에 PUE를 다시 적용할 수 없습니다.')
    return energy
  }
  const factor = pue === null ? null : nonNegative(pue, 'pue')
  if (factor !== null && factor.compare(Decimal.ONE) < 0)
    throw new InvalidInputError('pue', 'PUE는 1 이상이어야 합니다.')
  if (energy.boundary === 'gpu') return { status: 'unknown', reasonCode: 'IT_ENERGY_UNCONFIRMED' }
  if (factor === null) return { status: 'unknown', reasonCode: 'PUE_UNCONFIRMED' }
  return { ...energy, kwh: energy.kwh.times(factor), boundary: 'facility' }
}
