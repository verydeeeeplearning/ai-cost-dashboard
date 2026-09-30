import { describe, expect, it } from 'vitest'
import { chooseCurveAt, commonOperatingPoint } from '@/domain/platform/benchmarks/curve-choice'
import { Decimal } from '@/domain/value-objects/decimal'
import { createThroughputCurve } from '@/domain/value-objects/throughput-curve'

const d = Decimal.parse

/** 곡선 선택지다. points는 [응답 속도, GPU당 초당 토큰]이다. */
const option = (id: string, date: string, points: readonly (readonly [string, string])[]) => ({
  id,
  date,
  curve: createThroughputCurve(
    points.map(([interactivity, throughput]) => ({
      interactivity: d(interactivity),
      throughput: d(throughput),
    })),
  ),
})

// 추측 디코딩 없음(20~60)과 MTP(25~90) 구성이다. 운영점 30에서 MTP는 1,360, 없음은 1,000토큰/초다.
const plain = option('b200-none', '2026-09-20', [
  ['20', '1200'],
  ['30', '1000'],
  ['60', '500'],
])
const mtp = option('b200-mtp', '2026-09-18', [
  ['25', '1500'],
  ['50', '800'],
  ['90', '300'],
])

describe('chooseCurveAt', () => {
  it('운영점을 측정 범위에 포함하는 곡선 중 운영점의 처리량이 가장 높은 곡선을 선택한다', () => {
    // Act
    const chosen = chooseCurveAt([plain, mtp], d('30'))

    // Assert
    expect(chosen?.id).toBe('b200-mtp')
  })

  it('운영점을 포함하는 곡선이 1개뿐이면, 처리량과 관계없이 해당 곡선을 선택한다', () => {
    // Act
    const chosen = chooseCurveAt([plain, mtp], d('22'))

    // Assert
    expect(chosen?.id).toBe('b200-none')
  })

  it('처리량이 같으면, 측정일이 늦은 곡선을, 측정일도 같으면, 목록 순서가 앞선 곡선을 선택한다', () => {
    // Arrange
    const older = option('older', '2026-08-01', [
      ['20', '1000'],
      ['40', '500'],
    ])
    const newer = option('newer', '2026-09-01', [
      ['20', '1000'],
      ['40', '500'],
    ])
    const twin = option('twin', '2026-09-01', [
      ['20', '1000'],
      ['40', '500'],
    ])

    // Act
    const byDate = chooseCurveAt([older, newer], d('30'))
    const byOrder = chooseCurveAt([newer, twin], d('30'))

    // Assert
    expect(byDate?.id).toBe('newer')
    expect(byOrder?.id).toBe('newer')
  })

  it('운영점을 포함하는 곡선이 없으면, 측정 범위가 운영점에 가장 가까운 곡선을 선택한다', () => {
    // Act
    const faster = chooseCurveAt([plain, mtp], d('100'))
    const slower = chooseCurveAt([mtp, plain], d('10'))

    // Assert
    expect(faster?.id).toBe('b200-mtp')
    expect(slower?.id).toBe('b200-none')
  })

  it('측정 범위의 끝점은 범위 안으로 본다', () => {
    // Act
    const chosen = chooseCurveAt([plain, mtp], d('90'))

    // Assert
    expect(chosen?.id).toBe('b200-mtp')
  })

  it('선택지가 없으면, 결과가 없다', () => {
    // Act
    const chosen = chooseCurveAt([], d('30'))

    // Assert
    expect(chosen).toBeUndefined()
  })
})

describe('commonOperatingPoint', () => {
  const range = (min: string, max: string) => ({ min: d(min), max: d(max) })

  it('모든 하드웨어의 측정 범위에 포함되는 가장 낮은 정수 응답 속도를 반환한다', () => {
    // Act: 공통 범위는 36.998515~71.60378이다.
    const point = commonOperatingPoint([
      range('9.713108', '167.681273'),
      range('36.998515', '72.438867'),
      range('33.916643', '71.60378'),
    ])

    // Assert
    expect(point?.toString()).toBe('37')
  })

  it('측정 범위의 최저값이 정수이면, 최저값을 반환한다', () => {
    // Act
    const point = commonOperatingPoint([range('20', '60'), range('25', '90')])

    // Assert
    expect(point?.toString()).toBe('25')
  })

  it('공통 범위가 없거나, 공통 범위 안에 정수가 없거나, 범위가 없으면, 결과가 없다', () => {
    // Act
    const disjoint = commonOperatingPoint([range('10', '20'), range('30', '40')])
    const noInteger = commonOperatingPoint([range('20.2', '20.8'), range('20.1', '20.9')])
    const empty = commonOperatingPoint([])

    // Assert
    expect(disjoint).toBeUndefined()
    expect(noInteger).toBeUndefined()
    expect(empty).toBeUndefined()
  })
})
