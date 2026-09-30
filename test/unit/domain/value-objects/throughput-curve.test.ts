import { describe, expect, it } from 'vitest'
import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  createThroughputCurve,
  maxInteractivityOf,
  throughputAt,
  throughputWithinRange,
  validateThroughputCurve,
  type ThroughputPoint,
} from '@/domain/value-objects/throughput-curve'
import { captureError } from '../../../support/capture-error'
import { d } from '../../../support/values'

const point = (interactivity: string, throughput: string): ThroughputPoint => ({
  interactivity: d(interactivity),
  throughput: d(throughput),
})

/** 응답 속도 10, 50, 100에서 처리량 3,000, 1,800, 600인 곡선이다. 입력 순서를 섞어 둔다. */
const curve = () =>
  createThroughputCurve([point('100', '600'), point('10', '3000'), point('50', '1800')])

describe('createThroughputCurve', () => {
  it('측정점을 응답 속도가 낮은 순서로 정렬하고, 만든 곡선은 변경할 수 없다', () => {
    // Act
    const result = curve()

    // Assert
    expect(result.points.map(({ interactivity }) => interactivity.toString())).toEqual([
      '10',
      '50',
      '100',
    ])
    expect(Object.isFrozen(result)).toBe(true)
    expect(Object.isFrozen(result.points)).toBe(true)
  })

  it('응답 속도가 같은 측정점이 두 번 있으면 거부한다', () => {
    // Act
    const error = captureError(() =>
      createThroughputCurve([point('50', '1800'), point('50', '1700')]),
    )

    // Assert
    expect(error).toBeInstanceOf(InvalidInputError)
    expect((error as InvalidInputError).field).toBe('throughputCurve')
  })

  it('응답 속도가 높은 측정점의 처리량이 더 높으면 거부한다', () => {
    // Act
    const error = captureError(() =>
      createThroughputCurve([point('10', '1000'), point('50', '1200')]),
    )

    // Assert
    expect(error).toBeInstanceOf(InvalidInputError)
    expect((error as InvalidInputError).field).toBe('throughputCurve')
  })

  it('응답 속도가 달라도 처리량이 같은 측정점은 허용한다', () => {
    // Act
    const result = createThroughputCurve([point('10', '1000'), point('50', '1000')])

    // Assert
    expect(result.points).toHaveLength(2)
  })

  it.each<[string, ThroughputPoint[]]>([
    ['측정점이 없음', []],
    ['응답 속도 0', [point('0', '1000')]],
    ['처리량 0', [point('10', '0')]],
    ['음수 처리량', [point('10', '-1')]],
  ])('측정점 값이 규칙에 맞지 않으면 거부한다: %s', (_, points) => {
    // Act
    const error = captureError(() => createThroughputCurve(points))

    // Assert
    expect(error).toBeInstanceOf(InvalidInputError)
    expect((error as InvalidInputError).field).toBe('throughputCurve')
  })
})

describe('throughputAt', () => {
  it('측정점의 응답 속도에서는 측정한 처리량을 반환한다', () => {
    expect(throughputAt(curve(), d('50'))?.toString()).toBe('1800')
    expect(throughputAt(curve(), d('100'))?.toString()).toBe('600')
  })

  it('측정점 사이의 처리량은 선형 보간한다', () => {
    // Assert: 30은 10과 50의 중간이므로 3,000과 1,800의 중간인 2,400이다.
    expect(throughputAt(curve(), d('30'))?.toString()).toBe('2400')
    // Assert: 75는 50과 100의 중간이므로 1,800과 600의 중간인 1,200이다.
    expect(throughputAt(curve(), d('75'))?.toString()).toBe('1200')
  })

  it('가장 빠른 측정점보다 빠른 응답 속도의 처리량은 산정하지 않는다', () => {
    expect(throughputAt(curve(), d('100.5'))).toBeUndefined()
  })

  it('가장 느린 측정점보다 느린 응답 속도는 가장 느린 측정점의 처리량을 보수적으로 사용한다', () => {
    expect(throughputAt(curve(), d('5'))?.toString()).toBe('3000')
  })

  it('측정점이 1개이면 그 응답 속도 이하에서 측정한 처리량을 사용한다', () => {
    // Arrange
    const single = createThroughputCurve([point('40', '900')])

    // Assert
    expect(throughputAt(single, d('40'))?.toString()).toBe('900')
    expect(throughputAt(single, d('20'))?.toString()).toBe('900')
    expect(throughputAt(single, d('41'))).toBeUndefined()
  })
})

describe('throughputWithinRange', () => {
  it('측정 범위 안의 응답 속도는 측정한 처리량을 반환하고, 측정점 사이는 선형 보간한다', () => {
    expect(throughputWithinRange(curve(), d('10'))?.toString()).toBe('3000')
    expect(throughputWithinRange(curve(), d('100'))?.toString()).toBe('600')
    // Assert: 30은 10과 50의 중간이므로, 3,000과 1,800의 중간인 2,400이다.
    expect(throughputWithinRange(curve(), d('30'))?.toString()).toBe('2400')
  })

  it.each([
    ['가장 느린 측정점보다 느린 응답 속도', '9.5'],
    ['가장 빠른 측정점보다 빠른 응답 속도', '100.5'],
  ])('%s는 측정 범위 밖이므로, 처리량을 산정하지 않는다', (_, interactivity) => {
    expect(throughputWithinRange(curve(), d(interactivity))).toBeUndefined()
  })
})

describe('validateThroughputCurve', () => {
  it('정렬하지 않고 만든 곡선의 측정점이 응답 속도가 낮은 순서가 아니면 거부한다', () => {
    // Act
    const error = captureError(() =>
      validateThroughputCurve({ points: [point('50', '1000'), point('10', '2000')] }),
    )

    // Assert
    expect(error).toBeInstanceOf(InvalidInputError)
    expect((error as InvalidInputError).field).toBe('throughputCurve')
  })
})

describe('maxInteractivityOf', () => {
  it('최대 응답 속도는 가장 빠른 측정점의 응답 속도다', () => {
    expect(maxInteractivityOf(curve()).toString()).toBe('100')
  })

  it('측정점이 없는 곡선은 거부한다', () => {
    // Act
    const error = captureError(() => maxInteractivityOf({ points: [] }))

    // Assert
    expect(error).toBeInstanceOf(InvalidInputError)
  })
})
