import { describe, expect, it } from 'vitest'
import {
  createDecisionDraft,
  prepareDecisionDraft,
  draftForWorkloadSet,
  type DecisionDraft,
} from '@/application/scenario/decision-draft'
import { syntheticRelease, syntheticScenario } from '../../../support/application'

const release = syntheticRelease()
function demandDraft(): DecisionDraft {
  const input = syntheticScenario()
  const draft = {
    ...createDecisionDraft(input.releaseId),
    workloadSetId: input.workloadSetId,
    pricingCondition: input.pricingCondition,
    periods: input.periods,
    workloads: input.workloads,
  }
  return {
    ...draft,
    selection: {},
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
describe('빈 의사결정 초안과 계산 준비', () => {
  it('견적 방식 선택은 현재 ID만 준비하고 참고 숫자를 입력하지 않으며, 완료한 업무만 후보 입력으로 변환한다', () => {
    const empty = draftForWorkloadSet(createDecisionDraft(release.releaseId), release)
    expect(empty.periods.every((row) => row.employees === '')).toBe(true)
    expect(
      empty.workloads.every((row) =>
        Object.values(row.demand ?? {}).every((value) => value === ''),
      ),
    ).toBe(true)
    const draft = demandDraft(),
      first = draft.workloads[0]!
    const partial = { ...draft, workloads: [first, ...empty.workloads.slice(1)] }
    expect(prepareDecisionDraft(partial, release).status).toBe('partial')
    const candidate = prepareDecisionDraft(partial, release, first.workloadId)
    expect(candidate.status).toBe('demand-ready')
    if (candidate.status === 'demand-ready')
      expect(candidate.candidateInput.workloads).toEqual([first])
    expect(prepareDecisionDraft(partial, release, 'outside').status).toBe('partial')
  })
  it('빈 초안에는 예시 숫자·선택·기준 조합을 넣지 않고 계산 입력을 만들지 않는다', () => {
    const draft = createDecisionDraft(release.releaseId)
    expect(draft).toMatchObject({
      workloadSetId: null,
      pricingCondition: null,
      periods: [],
      workloads: [],
      selection: {},
      baselineSelection: null,
    })
    expect(prepareDecisionDraft(draft, release)).toMatchObject({ status: 'empty' })
    expect(prepareDecisionDraft(draft, release)).not.toHaveProperty('input')
  })
  it('부분 입력과 수요 준비를 구분하고 선택·기준 없는 수요를 좁은 후보 입력으로 만든다', () => {
    const draft = demandDraft()
    const partial = {
      ...draft,
      periods: draft.periods.map((row, index) => ({
        ...row,
        employees: index === 0 ? '' : row.employees,
      })),
    }
    expect(prepareDecisionDraft(partial, release)).toMatchObject({
      status: 'partial',
      issues: expect.arrayContaining([expect.objectContaining({ path: 'periods.Y1.employees' })]),
    })
    const ready = prepareDecisionDraft(draft, release)
    expect(ready.status).toBe('demand-ready')
    expect(ready).not.toHaveProperty('input')
    if (ready.status === 'demand-ready') {
      expect(ready.candidateInput).not.toHaveProperty('selection')
      expect(ready.candidateInput).not.toHaveProperty('baselineSelection')
      expect(ready.candidateInput.workloads).toEqual(draft.workloads)
    }
  })
  it('수요 가정이 누락되면 기준정보 숫자를 자동 채우지 않고 삭제한 값을 입력 오류로 남긴다', () => {
    const draft = demandDraft(),
      [first, ...rest] = draft.workloads
    const result = prepareDecisionDraft(
      {
        ...draft,
        workloads: [
          { ...first!, demand: { ...first!.demand, inputTokensPerRequest: '' } },
          ...rest,
        ],
      },
      release,
    )
    expect(result.status).toBe('partial')
    expect(result).not.toHaveProperty('candidateInput')
    expect(result.issues.some((row) => row.path.endsWith('demand.inputTokensPerRequest'))).toBe(
      true,
    )
    expect(
      prepareDecisionDraft(
        { ...draft, workloads: draft.workloads.map((row) => ({ ...row, demand: undefined })) },
        release,
      ).status,
    ).toBe('partial')
  })
  it('명시적인 0은 유지하고 응답 목표 한쪽 누락과 잘못된 수요 조건은 거부한다', () => {
    const draft = demandDraft(),
      [first, ...rest] = draft.workloads
    const zero = {
      ...draft,
      workloads: [{ ...first!, demand: { ...first!.demand, requestsPerUserPerDay: '0' } }, ...rest],
    }
    expect(prepareDecisionDraft(zero, release).status).toBe('demand-ready')
    expect(
      prepareDecisionDraft(
        {
          ...zero,
          workloads: [
            {
              ...zero.workloads[0]!,
              responseTarget: { outputTokens: '500', completionSeconds: '' },
            },
            ...rest,
          ],
        },
        release,
      ).status,
    ).toBe('partial')
  })
  it('선택과 기준 조합을 명시하고 전체 검증을 통과한 뒤에만 계산 입력을 만든다', () => {
    const draft = demandDraft(),
      input = syntheticScenario()
    expect(prepareDecisionDraft({ ...draft, selection: input.selection }, release).status).toBe(
      'demand-ready',
    )
    const result = prepareDecisionDraft(
      { ...draft, selection: input.selection, baselineSelection: input.baselineSelection },
      release,
    )
    expect(result.status).toBe('ready')
    if (result.status === 'ready')
      expect(result.input).toMatchObject({
        schemaVersion: 3,
        selection: input.selection,
        baselineSelection: input.baselineSelection,
      })
    const invalid = prepareDecisionDraft(
      {
        ...draft,
        selection: { ...input.selection, chat: 'outside' },
        baselineSelection: input.baselineSelection,
      },
      release,
    )
    expect(invalid).not.toHaveProperty('input')
  })
})
