import { describe, expect, it } from 'vitest'
import {
  normalizeBaselineReason,
  supersedeBaseline,
  withdrawBaseline,
} from '@/domain/platform/budgets/budget-baseline'
import { assertApprovableRun } from '@/domain/platform/budgets/approval'
import { createBaselineSnapshot } from '@/domain/platform/budgets/baseline-snapshot'
import { budgetBaseline, snapshotInput } from '../../../../support/budget-domain'

describe('승인 예산 상태와 승인 조건', () => {
  it('승인 상태에서 대체와 철회로만 바뀌며, 원본을 바꾸지 않는다', () => {
    const original = budgetBaseline(createBaselineSnapshot(snapshotInput)),
      at = new Date()
    expect(supersedeBaseline(original, 'baseline-two', at)).toMatchObject({
      status: 'superseded',
      supersededBy: 'baseline-two',
      supersededAt: at,
    })
    expect(withdrawBaseline(original, 'user-two', at, ' 수요 변경 ')).toMatchObject({
      status: 'withdrawn',
      withdrawalReason: '수요 변경',
      withdrawnBy: 'user-two',
    })
    expect(original.status).toBe('approved')
  })
  it.each(['superseded', 'withdrawn'] as const)(
    '%s 상태는 다시 대체하거나 철회할 수 없다',
    (status) => {
      const baseline = { ...budgetBaseline(createBaselineSnapshot(snapshotInput)), status }
      expect(() => supersedeBaseline(baseline, 'next', new Date())).toThrow(
        expect.objectContaining({ code: 'INVALID_BASELINE_TRANSITION' }),
      )
      expect(() => withdrawBaseline(baseline, 'user', new Date(), '사유')).toThrow(
        expect.objectContaining({ code: 'INVALID_BASELINE_TRANSITION' }),
      )
    },
  )
  it.each(['', '   ', '가'.repeat(501)])('승인·철회 사유는 공백을 제외한 1~500자다', (reason) => {
    expect(() => normalizeBaselineReason(reason)).toThrow(
      expect.objectContaining({ code: 'VALIDATION_FAILED' }),
    )
  })
  it.each(['queued', 'running', 'failed'] as const)('%s 실행은 승인할 수 없다', (status) => {
    expect(() => assertApprovableRun({ status, completeness: 'complete' })).toThrow(
      expect.objectContaining({ code: 'RUN_FAILED' }),
    )
  })
  it('완료한 미산정 실행은 승인할 수 없다', () => {
    expect(() => assertApprovableRun({ status: 'completed', completeness: 'incomplete' })).toThrow(
      expect.objectContaining({ code: 'RUN_INCOMPLETE' }),
    )
    expect(() =>
      assertApprovableRun({ status: 'completed', completeness: 'complete' }),
    ).not.toThrow()
  })
})
