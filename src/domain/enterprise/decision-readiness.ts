import { InvalidInputError } from '@/domain/errors/domain-error'
import { assertOptionalEnterpriseUuid, assertUniqueEnterpriseUuids } from './business-service'
import type { DecisionCaseRevision } from './decision-case'

/** 기준안 선택의 준비도만 검사하며 전체 평가·권한의 준비 상태를 뜻하지 않는다. */
export type DecisionBaselineReadinessInput = Pick<
  DecisionCaseRevision,
  'baselineAlternativeRevisionId' | 'alternativeRevisionIds'
>
interface DecisionReadinessBase {
  readonly scope: 'baseline_selection'
  readonly draftDisposition: 'preserve'
}
export type DecisionReadiness = DecisionReadinessBase &
  (
    | {
        readonly status: 'undetermined'
        readonly reasonCode: 'BASELINE_MISSING'
        readonly baselineAlternativeRevisionId: null
        readonly nextInput: {
          readonly field: 'baselineAlternativeRevisionId'
          readonly action: 'add_baseline_alternative' | 'select_baseline_alternative'
          readonly candidateAlternativeRevisionIds: readonly string[]
        }
        readonly fixedEvaluation: {
          readonly status: 'blocked'
          readonly reasonCode: 'BASELINE_MISSING'
        }
      }
    | {
        readonly status: 'ready'
        readonly reasonCode: null
        readonly baselineAlternativeRevisionId: string
        readonly nextInput: null
        readonly fixedEvaluation: { readonly status: 'baseline_ready'; readonly reasonCode: null }
      }
  )

/** 기준안 누락은 초안 안내로 반환하고 잘못된 고정 참조는 별도로 거부한다. */
export function assessDecisionReadiness(input: DecisionBaselineReadinessInput): DecisionReadiness {
  if (input === null || typeof input !== 'object' || Array.isArray(input))
    throw new InvalidInputError('input', '기준안과 대안 목록의 명시 입력이 필요하다.')
  assertOptionalEnterpriseUuid(input.baselineAlternativeRevisionId, 'baselineAlternativeRevisionId')
  if (!Array.isArray(input.alternativeRevisionIds))
    throw new InvalidInputError('alternativeRevisionIds', '명시적인 대안 개정 배열이 필요하다.')
  assertUniqueEnterpriseUuids(input.alternativeRevisionIds, 'alternativeRevisionIds')
  if (input.baselineAlternativeRevisionId === null)
    return {
      scope: 'baseline_selection',
      draftDisposition: 'preserve',
      status: 'undetermined',
      reasonCode: 'BASELINE_MISSING',
      baselineAlternativeRevisionId: null,
      nextInput: {
        field: 'baselineAlternativeRevisionId',
        action:
          input.alternativeRevisionIds.length === 0
            ? 'add_baseline_alternative'
            : 'select_baseline_alternative',
        candidateAlternativeRevisionIds: [...input.alternativeRevisionIds],
      },
      fixedEvaluation: { status: 'blocked', reasonCode: 'BASELINE_MISSING' },
    }
  const baseline = input.baselineAlternativeRevisionId
  if (!input.alternativeRevisionIds.some((id) => id.toLowerCase() === baseline.toLowerCase()))
    throw new InvalidInputError(
      'baselineAlternativeRevisionId',
      '기준안은 같은 안건의 대안 목록에 있어야 한다.',
    )
  return {
    scope: 'baseline_selection',
    draftDisposition: 'preserve',
    status: 'ready',
    reasonCode: null,
    baselineAlternativeRevisionId: baseline,
    nextInput: null,
    fixedEvaluation: { status: 'baseline_ready', reasonCode: null },
  }
}
