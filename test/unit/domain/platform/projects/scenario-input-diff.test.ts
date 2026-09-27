import { describe, expect, it } from 'vitest'
import { diffScenarioInputs } from '@/domain/platform/projects/scenario-input-diff'
import { syntheticScenario } from '../../../../support/application'

describe('diffScenarioInputs', () => {
  it('같은 입력은 변경 항목이 없다', () => {
    const input = syntheticScenario()
    expect(diffScenarioInputs(input, structuredClone(input))).toEqual([])
  })

  it('직원 수, 참여율, 선택 조합, 예산, 표시 통화와 실험 설정의 차이를 반환한다', () => {
    const before = syntheticScenario({
      budget: { mode: 'total', currency: 'USD', total: '100' },
      experiments: { contextReduction: { enabled: true, workloadIds: ['chat'], reduction: '0.1' } },
    })
    const after = syntheticScenario({
      periods: [{ periodId: 'Y1', employees: '2000' }, before.periods[1]!],
      workloads: [
        { ...before.workloads[0]!, participationRates: { Y1: '0.6', Y2: '0.5' } },
        ...before.workloads.slice(1),
      ],
      selection: { ...before.selection, chat: 'gpu-rental' },
      budget: { mode: 'total', currency: 'USD', total: '120' },
      displayCurrency: 'KRW',
      experiments: { contextReduction: { enabled: true, workloadIds: ['chat'], reduction: '0.2' } },
    })
    const changes = diffScenarioInputs(before, after)
    expect(changes).toEqual(
      expect.arrayContaining([
        { path: 'periods.0.employees', before: '1000', after: '2000' },
        { path: 'workloads.0.participationRates.Y1', before: '0.5', after: '0.6' },
        { path: 'selection.chat', before: 'api-basic', after: 'gpu-rental' },
        { path: 'budget.total', before: '100', after: '120' },
        { path: 'displayCurrency', before: null, after: 'KRW' },
        { path: 'experiments.contextReduction.reduction', before: '0.1', after: '0.2' },
      ]),
    )
  })

  it('의미 있는 배열의 순서를 바꾸면 변경으로 반환한다', () => {
    const before = syntheticScenario({
      experiments: {
        contextReduction: { enabled: true, workloadIds: ['chat', 'analysis'], reduction: '0.1' },
      },
    })
    const after = syntheticScenario({
      experiments: {
        contextReduction: { enabled: true, workloadIds: ['analysis', 'chat'], reduction: '0.1' },
      },
    })
    expect(diffScenarioInputs(before, after)).toEqual(
      expect.arrayContaining([
        { path: 'experiments.contextReduction.workloadIds.0', before: 'chat', after: 'analysis' },
      ]),
    )
  })
})
