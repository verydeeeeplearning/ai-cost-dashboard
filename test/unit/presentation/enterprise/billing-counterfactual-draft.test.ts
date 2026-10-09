import { describe, expect, it } from 'vitest'
import { BILLING_VARIANCE_ORDER } from '@/domain/enterprise/billing-scope-comparison'
import {
  emptyBillingCounterfactualDraft,
  billingCounterfactualDraftIssue,
} from '@/application/enterprise/dtos/demo-billing-counterfactual'
const run = '00000000-0000-4000-8000-000000000711'
const line = '00000000-0000-4000-8000-000000000712'
const draft = () => ({ ...emptyBillingCounterfactualDraft(), enabled: true, reproducedRunId: run })
describe('고정 반사실 선택 입력의 경계', () => {
  it('기존 v1은 연결하지 않은 상태이며 7단계 순서와 빈 선택을 유지한다', () => {
    const value = emptyBillingCounterfactualDraft()
    expect(value.enabled).toBe(false)
    expect(value.steps.map((step) => step.factor)).toEqual(BILLING_VARIANCE_ORDER)
    expect(value.steps.every((step) => step.runId === '' && step.lineIds === '')).toBe(true)
    expect(billingCounterfactualDraftIssue(value)).toBeNull()
  })
  it('재현 실행은 고정 UUID가 필요하고 금액은 실행 ID가 아니다', () => {
    expect(billingCounterfactualDraftIssue({ ...draft(), reproducedRunId: '25 USD' })).toMatch(
      /재현/,
    )
    expect(billingCounterfactualDraftIssue({ ...draft(), reproducedRunId: '' })).toMatch(/재현/)
    expect(billingCounterfactualDraftIssue(draft())).toBeNull()
  })
  it('연속된 앞 단계만 선택할 수 있고 미선택 뒤에 임의 원인을 만들지 않는다', () => {
    const value = draft()
    const prefix = {
      ...value,
      steps: value.steps.map((step, i) => ({ ...step, runId: i < 2 ? run : '' })),
    }
    expect(billingCounterfactualDraftIssue(prefix)).toBeNull()
    const gap = {
      ...value,
      steps: value.steps.map((step, i) => ({ ...step, runId: i === 1 ? run : '' })),
    }
    expect(billingCounterfactualDraftIssue(gap)).toMatch(/미선택/)
    expect(
      billingCounterfactualDraftIssue({ ...value, steps: [...value.steps].reverse() }),
    ).toMatch(/순서/)
  })
  it('선택 비용행의 중복과 실행 없는 비용행을 거부하며 입력을 지우지 않는다', () => {
    const value = draft()
    const withLines = (runId: string, lineIds: string) => ({
      ...value,
      steps: value.steps.map((step, i) => (i ? step : { ...step, runId, lineIds })),
    })
    expect(billingCounterfactualDraftIssue(withLines(run, line))).toBeNull()
    expect(billingCounterfactualDraftIssue(withLines('', line))).toMatch(/실행/)
    expect(
      billingCounterfactualDraftIssue(withLines(run, line + ',' + line.toUpperCase())),
    ).toMatch(/중복/)
    expect(billingCounterfactualDraftIssue(withLines(run, '10'))).toMatch(/비용행/)
    expect(value.steps[0]?.lineIds).toBe('')
  })
})
