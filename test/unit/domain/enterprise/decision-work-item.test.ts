import { describe, it, expect } from 'vitest'
import {
  validateWorkItemTransition,
  workItemPriority,
  advanceWorkItemManagement,
} from '@/domain/enterprise/decision-work-item'
describe('검토 작업 상태와 서버 우선순위', () => {
  it('waiting에는 명시 보류 기한이 필요하고 종료 상태는 명시 재개만 허용합니다', () => {
    expect(() =>
      validateWorkItemTransition(
        'open',
        { kind: 'state', state: 'waiting' } as never,
        '2026-10-11T00:00:00Z',
      ),
    ).toThrow()
    expect(() =>
      validateWorkItemTransition(
        'resolved',
        { kind: 'defer', deferUntil: '2026-10-12T00:00:00Z' },
        '2026-10-11T00:00:00Z',
      ),
    ).toThrow()
    expect(() =>
      validateWorkItemTransition(
        'dismissed',
        { kind: 'state', state: 'open' },
        '2026-10-11T00:00:00Z',
      ),
    ).not.toThrow()
  })
  it('기한 경과가 금액 없는 정책 위험보다 먼저이고 미확인 금액을0으로 만들지 않습니다', () => {
    const now = '2026-10-11T00:00:00Z'
    const a = workItemPriority({
      id: 'a',
      state: 'open',
      dueAt: '2026-10-10T00:00:00Z',
      policyRisk: null,
      now,
    })
    const b = workItemPriority({ id: 'b', state: 'open', dueAt: null, policyRisk: true, now })
    expect(a.tier).toBeLessThan(b.tier)
    expect(b.impact).toBeNull()
  })
  it('사람의 종료는 같은 발생에서 유지하고 새 발생 및 자동 보류 재개에서만 해제합니다', () => {
    const prior = {
      stateOverride: 'dismissed' as const,
      occurrence: 1,
      commandId: 'id',
      commandHash: 'hash',
    }
    expect(advanceWorkItemManagement(prior, 1, false).stateOverride).toBe('dismissed')
    expect(advanceWorkItemManagement(prior, 2, false).stateOverride).toBeNull()
    expect(
      advanceWorkItemManagement({ ...prior, stateOverride: 'waiting' }, 1, true).stateOverride,
    ).toBeNull()
  })
})
