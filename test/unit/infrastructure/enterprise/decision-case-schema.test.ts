import { describe, expect, it } from 'vitest'
import {
  alternativeRevisionSchema,
  decisionCaseRevisionSchema,
  computeAlternativeRevisionHash,
  serializeAlternativeRevision,
} from '@/infrastructure/persistence/decision-case-schema'
import { caseRevision, makeAlternative } from '../../domain/enterprise/decision-fixtures'

describe('안건·대안의 엄격한 저장 계약', () => {
  it('고정 안건과 문자열 금액 대안을 왕복 읽는다', () => {
    expect(decisionCaseRevisionSchema.parse(caseRevision)).toEqual(caseRevision)
    const alternative = makeAlternative(6)
    expect(alternativeRevisionSchema.parse(serializeAlternativeRevision(alternative))).toEqual(
      alternative,
    )
    expect(computeAlternativeRevisionHash(alternative)).toBe(
      computeAlternativeRevisionHash(
        alternativeRevisionSchema.parse(JSON.parse(JSON.stringify(alternative))),
      ),
    )
  })
  it('추가 필드와 잘못된 format·schema·금액 구조를 거부한다', () => {
    expect(decisionCaseRevisionSchema.safeParse({ ...caseRevision, arbitrary: true }).success).toBe(
      false,
    )
    expect(
      decisionCaseRevisionSchema.safeParse({ ...caseRevision, schemaVersion: 2 }).success,
    ).toBe(false)
    const alternative = serializeAlternativeRevision(makeAlternative(6))
    expect(
      alternativeRevisionSchema.safeParse({ ...alternative, unknown: undefined }).success,
    ).toBe(false)
    expect(
      alternativeRevisionSchema.safeParse({
        ...alternative,
        components: [
          {
            ...alternative.components[0]!,
            costLines: [
              {
                ...alternative.components[0]!.costLines[0]!,
                cost: { status: 'calculated', value: { amount: 1, currency: 'KRW' } },
              },
            ],
          },
        ],
      }).success,
    ).toBe(false)
  })
})
