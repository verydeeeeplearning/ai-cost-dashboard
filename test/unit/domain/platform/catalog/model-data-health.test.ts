import { describe, expect, it } from 'vitest'
import {
  listingFreshness,
  providerPathState,
  modelDataCoverage,
} from '@/domain/platform/catalog/model-data-health'

describe('모델 목록의 신선도·공급 경로·자료 연결률', () => {
  it('검토한 공식 제공 종료일은 해당 경로의 종료 예정·종료를 표시하고 단순 누락과 구분한다', () => {
    const retirement = {
      effectiveDate: '2026-10-04',
      sourceRef: 'https://api.deepinfra.com/models/list#model',
    }
    expect(providerPathState(path, [], { ...retirement, today: '2026-10-03' })).toMatchObject({
      status: 'retirement_announced',
      retirementAt: '2026-10-04',
    })
    expect(providerPathState(path, [], { ...retirement, today: '2026-10-04' })).toMatchObject({
      status: 'retired',
      retirementAt: '2026-10-04',
    })
    expect(providerPathState(path, [])).toMatchObject({ status: 'unconfirmed' })
  })
  it('일일 목록은 마지막 완전 성공 이후 48시간을 기준으로 지연을 표시한다', () => {
    const now = new Date('2026-10-03T00:00:00Z')
    expect(listingFreshness(null, now)).toBe('unconfirmed')
    expect(listingFreshness(new Date('2026-10-01T00:00:00Z'), now)).toBe('current')
    expect(listingFreshness(new Date('2026-09-30T23:59:59Z'), now)).toBe('delayed')
  })
  const path = {
    sourceId: 'source',
    providerModelId: 'model',
    channel: 'native_api',
    region: 'seoul',
  }
  const run = (status: 'completed' | 'partial' | 'failed', present: boolean) => ({
    status,
    cursor: null,
    lastErrorCode: status === 'failed' ? 'SOURCE_RATE_LIMITED' : null,
    paths: present ? [path] : [],
  })
  it('3회 완전 성공에서 연속 누락하면 종료 검토로 표시하고 실패와 부분 수집은 횟수에서 제외한다', () => {
    expect(
      providerPathState(path, [
        run('completed', false),
        run('failed', false),
        run('completed', false),
        run('partial', false),
        run('completed', false),
      ]),
    ).toEqual({ status: 'retirement_review', missingCompleteRuns: 3 })
    expect(
      providerPathState(path, [
        run('completed', false),
        run('failed', false),
        run('completed', false),
      ]),
    ).toEqual({ status: 'unconfirmed', missingCompleteRuns: 2 })
  })
  it('다시 관측하면 누락 횟수를 종료하고 한 지역의 누락을 다른 경로의 종료로 확대하지 않는다', () => {
    expect(
      providerPathState(path, [
        run('completed', true),
        run('completed', false),
        run('completed', false),
      ]),
    ).toEqual({ status: 'observed', missingCompleteRuns: 0 })
    expect(providerPathState({ ...path, region: 'tokyo' }, [run('completed', true)])).toEqual({
      status: 'unconfirmed',
      missingCompleteRuns: 1,
    })
  })
  it('완료라고 기록해도 다음 페이지나 오류가 남으면 누락 횟수에 포함하지 않는다', () => {
    expect(
      providerPathState(path, [
        { ...run('completed', false), cursor: 'next' },
        { ...run('completed', false), lastErrorCode: 'SOURCE_STRUCTURE_CHANGED' },
      ]),
    ).toEqual({ status: 'unconfirmed', missingCompleteRuns: 0 })
  })
  it('등록 모델만 분모로 사용하고 가격/지표별 연결을 중복 없이 집계한다', () => {
    expect(
      modelDataCoverage(
        ['a', 'b', 'c'],
        ['a', 'a', 'outside'],
        [
          { modelId: 'a', metricId: 'eci' },
          { modelId: 'b', metricId: 'eci' },
          { modelId: 'a', metricId: 'gpqa' },
          { modelId: 'outside', metricId: 'eci' },
        ],
        ['eci', 'gpqa'],
      ),
    ).toEqual({
      registeredModels: 3,
      priceModels: 1,
      metrics: [
        { metricId: 'eci', models: 2 },
        { metricId: 'gpqa', models: 1 },
      ],
    })
    expect(modelDataCoverage([], [], [], ['eci'])).toEqual({
      registeredModels: 0,
      priceModels: 0,
      metrics: [{ metricId: 'eci', models: 0 }],
    })
  })
})
