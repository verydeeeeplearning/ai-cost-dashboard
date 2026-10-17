import { describe, expect, it } from 'vitest'
import {
  pipelineFreshness,
  retryDisposition,
  assessPipelineRun,
  pipelineCollectionDue,
} from '@/domain/reference-data/pipeline-policy'

describe('공개 자료 파이프라인 정책', () => {
  it('전날 완료 시각보다 1분 이른 예약도 새 날짜에 확인하고 공표 시각 전에는 기다린다', () => {
    const schedule = { lastCheckedAt: '2026-10-15T03:01:00Z', intervalDays: 1, nextReleaseAt: null }
    expect(pipelineCollectionDue(schedule, '2026-10-16T03:00:00Z')).toBe(true)
    expect(pipelineCollectionDue(schedule, '2026-10-15T23:59:59Z')).toBe(false)
    expect(pipelineCollectionDue({ ...schedule, intervalDays: 7 }, '2026-10-22T03:00:00Z')).toBe(
      true,
    )
    expect(
      pipelineCollectionDue(
        { ...schedule, nextReleaseAt: '2027-02-26T05:00:00Z' },
        '2027-02-26T04:59:59Z',
      ),
    ).toBe(false)
  })
  it('연간 관측값의 날짜를 바꾸지 않고 다음 확인 일정을 판단한다', () => {
    expect(
      pipelineFreshness(
        {
          lastCheckedAt: '2026-10-15T00:00:00Z',
          intervalDays: 7,
          nextReleaseAt: '2027-02-26T00:00:00Z',
        },
        '2026-10-16T00:00:00Z',
      ).status,
    ).toBe('current')
    expect(
      pipelineFreshness(
        { lastCheckedAt: null, intervalDays: 1, nextReleaseAt: null },
        '2026-10-16T00:00:00Z',
      ).status,
    ).toBe('never_checked')
  })
  it('통신 오류는 3회까지 기록하고 구조·권리 오류는 자동 재시도하지 않는다', () => {
    expect(retryDisposition('SOURCE_RATE_LIMITED', 2)).toBe('next_schedule')
    expect(retryDisposition('SOURCE_HTTP_ERROR', 3)).toBe('held')
    expect(retryDisposition('SOURCE_LIST_INCOMPLETE', 1)).toBe('held')
    expect(retryDisposition('RIGHTS_UNCONFIRMED', 1)).toBe('held')
    expect(retryDisposition('TIME_BUDGET_EXCEEDED', 9)).toBe('resume')
  })
  it('실행 전체의 행 감소와 대량 자동 변경을 나누기 전에 차단한다', () => {
    expect(
      assessPipelineRun({
        complete: true,
        previousCount: 10,
        currentCount: 5,
        automaticCount: 1,
        rightsAllowed: true,
      }),
    ).toEqual(['ROW_DROP'])
    expect(
      assessPipelineRun({
        complete: true,
        previousCount: 10,
        currentCount: 10,
        automaticCount: 3,
        rightsAllowed: true,
      }),
    ).toEqual(['BULK_CHANGE'])
    expect(
      assessPipelineRun({
        complete: true,
        previousCount: 10,
        currentCount: 10,
        automaticCount: 2,
        rightsAllowed: true,
      }),
    ).toEqual([])
  })
  it('미완료·미확인 권리와 빈 실행을 자동 발행하지 않는다', () => {
    expect(
      assessPipelineRun({
        complete: false,
        previousCount: 0,
        currentCount: 0,
        automaticCount: 0,
        rightsAllowed: false,
      }),
    ).toEqual(['COLLECTION_INCOMPLETE', 'RIGHTS_UNCONFIRMED', 'EMPTY_RESPONSE'])
  })
})
