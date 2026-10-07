import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { evaluateDecision } from '@/application/enterprise/use-cases/evaluate-decision'
import { unknownCost } from '@/domain/value-objects/cost-value'
import { caseRevision, makeAlternative, won } from '../../domain/enterprise/decision-fixtures'

const hasher = {
  sha256Hex: async (text: string) => createHash('sha256').update(text).digest('hex'),
}

describe('고정 의사결정 평가 문서', () => {
  it('같은 고정 개정의 재계산·입력 순서 차이에 같은 fingerprint를 반환한다', async () => {
    const alternatives = [makeAlternative(6), makeAlternative(8)]
    const first = await evaluateDecision({ caseRevision, alternatives }, hasher)
    const repeat = await evaluateDecision(
      { caseRevision, alternatives: alternatives.toReversed() },
      hasher,
    )
    expect(first).toEqual(repeat)
    expect(first.fingerprint).toMatch(/^[a-f0-9]{64}$/)
    expect(first.result.alternativeResults[0]!.unitCost).toEqual({
      status: 'calculated',
      value: { amount: '1000', currency: 'KRW' },
    })
    expect(JSON.parse(JSON.stringify(first))).toEqual(first)
    expect('decisionRecord' in first).toBe(false)
  })

  it('새 고정 평가와 미확인 부분합을 서로 다른 결과로 보존한다', async () => {
    const alternative = makeAlternative(8)
    const component = alternative.components[0]!
    const first = await evaluateDecision(
      { caseRevision, alternatives: [makeAlternative(6), alternative] },
      hasher,
    )
    const changed = await evaluateDecision(
      {
        caseRevision,
        alternatives: [
          makeAlternative(6),
          {
            ...alternative,
            components: [
              {
                ...component,
                costLines: [
                  {
                    ...component.costLines[0]!,
                    cost: unknownCost('MISSING_PRICE', ['price'], won('5')),
                  },
                ],
              },
            ],
          },
        ],
      },
      hasher,
    )
    expect(changed.fingerprint).not.toBe(first.fingerprint)
    expect(changed.result.alternativeResults[1]!.totalCost).toEqual({
      status: 'unknown',
      reasonCode: 'MISSING_PRICE',
      missingFields: ['price'],
      knownPartial: { amount: '5', currency: 'KRW' },
    })
  })

  it('근거 대상 필드의 입력 키 순서로 fingerprint가 달라지지 않는다', async () => {
    const original = makeAlternative(8)
    const target = {
      serviceRevisionId:
        caseRevision.targets[0]!.type === 'service'
          ? caseRevision.targets[0]!.serviceRevisionId
          : '',
      serviceId:
        original.components[0]!.target?.type === 'service'
          ? original.components[0]!.target.serviceId
          : '',
      dataMode: original.dataMode,
      organizationId: original.organizationId,
      type: 'service' as const,
    }
    const changed = { ...original, components: [{ ...original.components[0]!, target }] }
    expect(
      (
        await evaluateDecision(
          { caseRevision, alternatives: [makeAlternative(6), original] },
          hasher,
        )
      ).fingerprint,
    ).toBe(
      (
        await evaluateDecision(
          { caseRevision, alternatives: [makeAlternative(6), changed] },
          hasher,
        )
      ).fingerprint,
    )
  })
})
