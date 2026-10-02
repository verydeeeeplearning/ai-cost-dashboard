import { describe, expect, it, vi } from 'vitest'
import { SetDecisionBaseline } from '@/application/use-cases/set-decision-baseline'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import { createDecisionDraft, type DecisionDraft } from '@/application/scenario/decision-draft'
import {
  FakeHasher,
  FakeReferenceDataRepository,
  syntheticRelease,
  syntheticScenario,
} from '../../../support/application'

const release = syntheticRelease()
function draft(): DecisionDraft {
  const {
    schemaVersion: _schemaVersion,
    baselineSelection: _baseline,
    ...input
  } = syntheticScenario()
  void _schemaVersion
  void _baseline
  return {
    ...input,
    baselineSelection: null,
    workloads: input.workloads.map((row) => ({
      ...row,
      demand: Object.fromEntries(
        Object.entries(
          release.workloads.find((template) => template.id === row.workloadId)!.demandProfile,
        ).map(([key, value]) => [key, value.value.toString()]),
      ),
    })),
  }
}
describe('최초 기준 조합의 명시적인 설정', () => {
  it('전체 수요·선택·조건을 확인한 뒤 현재 선택을 독립 복사하고 업무 변경은 기준과 다른 업무를 유지한다', async () => {
    const input = draft(),
      before = JSON.stringify(input)
    const service = new SetDecisionBaseline({
      referenceData: new FakeReferenceDataRepository(release),
      hasher: new FakeHasher(),
    })
    const result = await service.execute(input)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(JSON.stringify(input)).toBe(before)
    expect(result.value.baselineSelection).toEqual(input.selection)
    expect(result.value.baselineSelection).not.toBe(result.value.selection)
    const changed: ScenarioInput = {
      ...result.value,
      selection: { ...result.value.selection, chat: 'api-balanced' },
    }
    expect(changed.selection.analysis).toBe(result.value.selection.analysis)
    expect(changed.baselineSelection).toEqual(input.selection)
    expect(result.value).not.toHaveProperty('runId')
  })
  it('업무 일부 선택·부분 수요·단가 미선택·부적격 선택·이미 설정한 기준은 거부하고 예시나 0원 기준을 만들지 않는다', async () => {
    const hasher = { sha256Hex: vi.fn(async () => 'a'.repeat(64)) }
    const service = new SetDecisionBaseline({
      referenceData: new FakeReferenceDataRepository(release),
      hasher,
    })
    for (const input of [
      createDecisionDraft(release.releaseId),
      { ...draft(), selection: { chat: 'api-balanced' } },
      { ...draft(), periods: [] },
      { ...draft(), pricingCondition: null },
      { ...draft(), selection: { ...draft().selection, analysis: 'api-basic' } },
      { ...draft(), baselineSelection: draft().selection },
    ]) {
      const result = await service.execute(input)
      expect(result).toMatchObject({ ok: false, error: { code: 'INVALID_SCENARIO' } })
    }
    expect(hasher.sha256Hex).not.toHaveBeenCalled()
  })
})
