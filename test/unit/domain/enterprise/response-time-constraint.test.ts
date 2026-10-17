import { describe, expect, it } from 'vitest'
import { evaluateDecisionCase } from '@/domain/enterprise/decision-evaluation'
import type { DecisionConstraint } from '@/domain/enterprise/decision-case'
import type { AlternativeRevision } from '@/domain/enterprise/alternative'
import { caseRevision, makeAlternative, uid } from './decision-fixtures'

describe('품질과 전체 응답시간의 독립 제약', () => {
  const constraints = [
    { id: uid(901), kind: 'quality', operator: 'gte', threshold: '0.95', required: true },
    {
      id: uid(902),
      kind: 'response_time_ms',
      statistic: 'p95',
      operator: 'lte',
      threshold: '3000',
      required: true,
    },
  ] as readonly DecisionConstraint[]
  const response = (valueMs = '2500', statistic = 'p95', coverage = 'complete_lifecycle') => ({
    valueMs,
    statistic,
    coverage,
  })
  const candidate = (fields: object) =>
    ({ ...makeAlternative(8, '1000000'), qualityRatio: '0.98', ...fields }) as AlternativeRevision
  const evaluate = (fields: object) =>
    evaluateDecisionCase({ ...caseRevision, constraints }, [
      { ...makeAlternative(6), qualityRatio: '0.98' },
      candidate(fields),
    ]).alternativeResults[1]!
  it('저렴해도 품질과 p95 응답시간을 모두 위반하면 각각 미충족이다', () => {
    expect(
      evaluate({ qualityRatio: '0.9', responseTime: response('4000') }).constraintResults.map(
        (row) => row.status,
      ),
    ).toEqual(['violated', 'violated'])
    expect(
      evaluate({ responseTime: response() }).constraintResults.map((row) => row.status),
    ).toEqual(['satisfied', 'satisfied'])
  })
  it('p95 목표를 평균·다른 백분위나 다음 시도 시간으로 대체하지 않는다', () => {
    for (const observation of [
      undefined,
      response('2000', 'mean'),
      response('2000', 'p99'),
      response('2000', 'p95', 'next_attempt_only'),
      response('2000', 'p95', 'unknown'),
    ]) {
      expect(
        evaluate({ ...(observation ? { responseTime: observation } : {}) }).constraintResults[1]!
          .status,
      ).toBe('undetermined')
    }
  })
  it('명시한 0ms와 자료 없음은 다르며 단위는 ms로 고정한다', () => {
    expect(evaluate({ responseTime: response('0') }).constraintResults[1]!.status).toBe('satisfied')
    expect(evaluate({}).constraintResults[1]!.status).toBe('undetermined')
  })
  it('음수·미지원 통계·0인 목표를 거부한다', () => {
    expect(() => evaluate({ responseTime: response('-1') })).toThrow()
    expect(() => evaluate({ responseTime: response('1', 'average') })).toThrow()
    expect(() =>
      evaluateDecisionCase(
        { ...caseRevision, constraints: [{ ...constraints[1]!, threshold: '0' }] },
        [makeAlternative(6), candidate({})],
      ),
    ).toThrow()
  })
})
