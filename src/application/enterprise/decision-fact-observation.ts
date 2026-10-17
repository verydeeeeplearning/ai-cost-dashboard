import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  createDecisionFactObservation,
  MAX_DECISION_FACT_OBSERVATIONS,
  type DecisionFactObservationInput,
} from '@/domain/enterprise/decision-fact-observation'
import type { DecisionFactCodec } from './ports/decision-fact-feed'

export function prepareDecisionFactObservation(
  input: Omit<DecisionFactObservationInput, 'records'> & { readonly records: readonly unknown[] },
  codec: DecisionFactCodec,
) {
  if (!Array.isArray(input.records) || input.records.length > MAX_DECISION_FACT_OBSERVATIONS)
    throw new InvalidInputError('records', '최대 500개 고정 원천 행만 검증합니다.')
  return createDecisionFactObservation({
    ...input,
    records: input.records.map((value) => codec.parse(value)),
  })
}
