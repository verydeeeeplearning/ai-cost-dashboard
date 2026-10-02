import { describe, expect, it } from 'vitest'
import {
  decodeModelsState,
  encodeModelsState,
} from '@/presentation/view-models/models-screen-state'

describe('모델 성능 화면 상태', () => {
  it('후보 목록을 보기 상태로만 복원하고 중복·잘못된 ID·개수 초과를 제거한다', () => {
    const text = encodeModelsState({
      settings: {},
      view: 'chart',
      sort: 'score',
      candidateIds: ['alpha', 'beta'],
    })
    expect(decodeModelsState(text)).toEqual({ candidateIds: ['alpha', 'beta'] })
    expect(
      decodeModelsState(
        JSON.stringify({
          candidateIds: [
            'alpha',
            'alpha',
            '../bad',
            '',
            ...Array.from({ length: 30 }, (_, index) => `candidate-${index}`),
          ],
        }),
      ).candidateIds,
    ).toHaveLength(20)
  })
  it('탐색 자료 ID와 외부 모델 검색어를 복원하며 계산 입력과 분리한다', () => {
    const state = {
      settings: { explorationReleaseId: 'pub-new-models' },
      view: 'table' as const,
      sort: 'score' as const,
      search: 'provider/new-model',
    }
    expect(decodeModelsState(encodeModelsState(state))).toEqual({
      settings: state.settings,
      view: 'table',
      search: state.search,
    })
    expect(
      decodeModelsState(
        JSON.stringify({
          settings: { explorationReleaseId: '../invalid' },
          search: 'x'.repeat(201),
        }),
      ),
    ).toEqual({})
  })
  it('선택한 고정 성능 ID와 AA 지표를 주소에서 보존한다', () => {
    const state = {
      settings: {
        snapshotId: 'mperf-artificial-analysis-' + 'a'.repeat(64),
        metric: 'artificial_analysis_intelligence_index',
      },
      view: 'chart',
      sort: 'score',
    } as const
    expect(decodeModelsState(encodeModelsState(state))).toEqual({ settings: state.settings })
    expect(decodeModelsState(JSON.stringify({ settings: { snapshotId: 'other' } }))).toEqual({})
  })
  it('기본 상태는 빈 문자열이고, 바꾼 값만 기록한 뒤 같은 상태로 읽는다', () => {
    // Arrange
    const state = {
      settings: { workloadId: 'analysis', metric: 'gpqa_diamond', weights: 'open' },
      view: 'table',
      sort: 'blended',
    } as const

    // Act
    const text = encodeModelsState(state)

    // Assert
    expect(encodeModelsState({ settings: {}, view: 'chart', sort: 'score' })).toBe('')
    expect(decodeModelsState(text)).toEqual(state)
  })

  it('형식이 다르거나 허용하지 않는 값은 제거한다', () => {
    expect(decodeModelsState('not json')).toEqual({})
    expect(
      decodeModelsState(
        JSON.stringify({
          settings: { workloadId: 'a'.repeat(300), metric: 'mmlu', weights: 'semi', extra: 1 },
          view: 'grid',
          sort: 'name',
        }),
      ),
    ).toEqual({})
    expect(decodeModelsState('x'.repeat(5000))).toEqual({})
  })
})
