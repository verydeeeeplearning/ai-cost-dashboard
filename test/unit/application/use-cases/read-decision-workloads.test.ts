import { describe, expect, it } from 'vitest'
import { ReadDecisionWorkloads } from '@/application/use-cases/read-decision-workloads'
import { createDecisionDraft, draftForWorkloadSet } from '@/application/scenario/decision-draft'
import {
  FakeReferenceDataRepository,
  syntheticRelease,
  taskSetRelease,
} from '../../../support/application'

describe('업무 입력의 참고값과 준비 상태 조회', () => {
  it('방식 미선택과 빈 전사/업무 입력에서 월 수요를 생성하지 않고 현재 기간·참고값을 구분한다', async () => {
    for (const release of [syntheticRelease(), taskSetRelease()]) {
      const reader = new ReadDecisionWorkloads({
          referenceData: new FakeReferenceDataRepository(release),
        }),
        empty = createDecisionDraft(release.releaseId)
      expect(await reader.execute(empty)).toMatchObject({
        ok: true,
        value: { workloadSetId: null, periods: [], workloads: [] },
      })
      const result = await reader.execute(draftForWorkloadSet(empty, release))
      expect(result.ok).toBe(true)
      if (!result.ok) continue
      expect(result.value.periods.map((row) => row.periodId)).toEqual(
        release.periods.map((row) => row.periodId),
      )
      expect(result.value.periods.every((row) => row.employees === '')).toBe(true)
      expect(
        result.value.workloads.every(
          (row) =>
            row.demand.length === 0 &&
            Object.values(row.demandProfile).every(
              (value) => value.value === '' && !value.userInput,
            ),
        ),
      ).toBe(true)
    }
  })
  it('잘못된 기준자료·견적 방식을 정상 목록으로 대체하지 않는다', async () => {
    const reader = new ReadDecisionWorkloads({
      referenceData: new FakeReferenceDataRepository(syntheticRelease()),
    })
    expect(
      await reader.execute({
        ...createDecisionDraft('synthetic-release'),
        workloadSetId: 'outside',
      }),
    ).toMatchObject({ ok: false, error: { code: 'INVALID_SCENARIO' } })
    expect(await reader.execute(createDecisionDraft('outside'))).toMatchObject({
      ok: false,
      error: { code: 'RELEASE_NOT_FOUND' },
    })
  })
})
