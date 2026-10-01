import { describe, expect, it } from 'vitest'
import { modelPerformanceScoreIssues } from '@/domain/platform/benchmarks/model-performance-score'

const metrics = new Map<'eci' | 'accuracy', 'index' | 'accuracy'>([
  ['eci', 'index'],
  ['accuracy', 'accuracy'],
])
describe('모델 성능 점수의 지표별 범위와 신뢰 구간', () => {
  it('유효한 지수·정답률·신뢰 구간을 허용한다', () => {
    expect(
      modelPerformanceScoreIssues(
        [
          { metric: 'eci', value: '150', low: '140', high: '160' },
          { metric: 'accuracy', value: '0.8', low: '0.7', high: '0.9' },
        ],
        metrics,
      ),
    ).toEqual([])
  })
  it.each([
    { metric: 'accuracy', value: '1.1' },
    { metric: 'eci', value: '-1' },
    { metric: 'accuracy', value: '0.8', low: '0.9', high: '1' },
    { metric: 'accuracy', value: '0.8', low: '0.7', high: '1.1' },
    { metric: 'eci', value: '10', low: '9' },
    { metric: 'eci', value: 'bad' },
    { metric: 'other', value: '1' },
  ])('잘못된 점수·신뢰 구간은 문제를 반환한다(%j)', (score) => {
    expect(modelPerformanceScoreIssues([score], metrics).length).toBeGreaterThan(0)
  })
  it('같은 지표의 중복을 허용하지 않는다', () => {
    expect(
      modelPerformanceScoreIssues(
        [
          { metric: 'eci', value: '10' },
          { metric: 'eci', value: '11' },
        ],
        metrics,
      ).length,
    ).toBeGreaterThan(0)
  })
})
