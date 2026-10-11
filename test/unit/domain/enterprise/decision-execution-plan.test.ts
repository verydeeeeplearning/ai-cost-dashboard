import { describe, expect, it } from 'vitest'
import {
  assertDecisionExecutionTransition,
  type DecisionExecutionObservation,
} from '@/domain/enterprise/decision-execution-plan'
const evidence = (
  id: string,
  outcome: DecisionExecutionObservation['outcome'],
  correctsObservationRevisionId: string | null = null,
) => ({ id, outcome, correctsObservationRevisionId }) as DecisionExecutionObservation
describe('실행 상태와 적용 관측', () => {
  it('승인·기한 경과나 일부 적용만으로 적용·완료를 만들지 않습니다', () => {
    expect(() => assertDecisionExecutionTransition('planned', 'applied', [])).toThrow()
    expect(() => assertDecisionExecutionTransition('in_progress', 'applied', [])).toThrow()
    expect(() =>
      assertDecisionExecutionTransition('in_progress', 'applied', [evidence('1', 'partial')]),
    ).toThrow()
    expect(() =>
      assertDecisionExecutionTransition('observing', 'completed', [evidence('1', 'applied')]),
    ).toThrow()
  })
  it('실패·롤백·관측 종료는 별도 최신 증거가 필요합니다', () => {
    expect(() =>
      assertDecisionExecutionTransition('in_progress', 'failed', [evidence('1', 'failed')]),
    ).not.toThrow()
    expect(() =>
      assertDecisionExecutionTransition('applied', 'rolled_back', [evidence('1', 'rolled_back')]),
    ).not.toThrow()
    expect(() =>
      assertDecisionExecutionTransition('observing', 'completed', [evidence('1', 'observed')]),
    ).not.toThrow()
    expect(() =>
      assertDecisionExecutionTransition('in_progress', 'applied', [
        evidence('1', 'applied'),
        evidence('2', 'failed', '1'),
      ]),
    ).toThrow()
  })
})
