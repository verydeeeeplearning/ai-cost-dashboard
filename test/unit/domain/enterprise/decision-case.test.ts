import { describe, expect, it } from 'vitest'
import { InvalidInputError } from '@/domain/errors/domain-error'
import { assertDecisionCaseRevision, assertDecisionTarget } from '@/domain/enterprise/decision-case'
import { caseRevision, decisionScope, uid } from './decision-fixtures'

describe('의사결정 안건과 고정 대상', () => {
  it('같은 조직의 서비스·자원·계약·포트폴리오 고정 참조를 허용한다', () => {
    expect(() => assertDecisionCaseRevision(caseRevision)).not.toThrow()
    for (const target of [
      caseRevision.targets[0]!,
      {
        ...decisionScope,
        type: 'resource' as const,
        resourceId: uid(40),
        resourceRevisionId: uid(41),
      },
      {
        ...decisionScope,
        type: 'contract' as const,
        contractId: uid(42),
        contractRevisionId: uid(43),
      },
      {
        ...decisionScope,
        type: 'portfolio' as const,
        portfolioId: uid(44),
        portfolioRevisionId: uid(45),
      },
    ])
      expect(() => assertDecisionTarget(target, decisionScope)).not.toThrow()
  })
  it('다른 조직·자료 모드와 기준안 누락·중복 대안을 거부한다', () => {
    expect(() =>
      assertDecisionTarget({ ...caseRevision.targets[0]!, organizationId: uid(99) }, decisionScope),
    ).toThrow(InvalidInputError)
    expect(() =>
      assertDecisionCaseRevision({ ...caseRevision, baselineAlternativeRevisionId: uid(99) }),
    ).toThrow(InvalidInputError)
    expect(() =>
      assertDecisionCaseRevision({ ...caseRevision, alternativeRevisionIds: [uid(6), uid(6)] }),
    ).toThrow(InvalidInputError)
    expect(() => assertDecisionCaseRevision({ ...caseRevision, currency: '' })).toThrow(
      InvalidInputError,
    )
  })
})
