import { describe, expect, it } from 'vitest'
import {
  MAX_BENCHMARK_CURVE_POINTS,
  selectBenchmarkCurve,
} from '@/domain/platform/benchmarks/throughput-selection'
import { d } from '../../../../support/values'

const point = (interactivity: string, throughput: string, tag = `${interactivity}`) => ({
  interactivity: d(interactivity),
  throughput: d(throughput),
  tag,
})

const pairs = (points: readonly { interactivity: object; throughput: object }[]) =>
  points.map(({ interactivity, throughput }) => [String(interactivity), String(throughput)])

describe('selectBenchmarkCurve', () => {
  it('응답 속도가 같은 측정점은 처리량이 높은 점을 사용한다', () => {
    // Act
    const selected = selectBenchmarkCurve([point('10', '900', 'low'), point('10', '1000', 'high')])

    // Assert
    expect(selected.points.map(({ tag }) => tag)).toEqual(['high'])
    expect(selected.dominatedCount).toBe(1)
  })

  it('응답 속도와 처리량이 모두 낮은 지배점을 제거하고, 곡선은 응답 속도 순서로 처리량이 줄어든다', () => {
    // Arrange: (15, 800)은 (20, 900)보다 느리고, 처리량도 낮다.
    const points = [point('20', '900'), point('10', '1000'), point('15', '800'), point('40', '300')]

    // Act
    const selected = selectBenchmarkCurve(points)

    // Assert
    expect(pairs(selected.curve.points)).toEqual([
      ['10', '1000'],
      ['20', '900'],
      ['40', '300'],
    ])
    expect(selected.dominatedCount).toBe(1)
    expect(selected.reducedCount).toBe(0)
  })

  it('측정점이 64개를 넘으면, 가장 느린 점과 가장 빠른 점을 포함해 균등 간격으로 64개를 남긴다', () => {
    // Arrange: 응답 속도 1~100, 처리량 1,000~901의 단조 감소 곡선이다.
    const points = Array.from({ length: 100 }, (_, index) =>
      point(String(index + 1), String(1000 - index)),
    )

    // Act
    const selected = selectBenchmarkCurve(points)

    // Assert
    expect(selected.curve.points).toHaveLength(MAX_BENCHMARK_CURVE_POINTS)
    expect(String(selected.curve.points[0]?.interactivity)).toBe('1')
    expect(String(selected.curve.points.at(-1)?.interactivity)).toBe('100')
    expect(selected.reducedCount).toBe(36)
    expect(selected.points).toHaveLength(MAX_BENCHMARK_CURVE_POINTS)
  })
})
