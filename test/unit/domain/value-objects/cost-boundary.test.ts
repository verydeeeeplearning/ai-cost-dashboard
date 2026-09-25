import { describe, expect, it } from 'vitest'
import { InvalidArgumentError } from '@/domain/errors/domain-error'
import {
  COST_COMPONENTS,
  buildCostBoundary,
  isCostComponent,
} from '@/domain/value-objects/cost-boundary'

describe('CostBoundary', () => {
  it('비용 요소를 compute, personnel, software, facility, maintenance로 정의한다', () => {
    expect(COST_COMPONENTS).toEqual(['compute', 'personnel', 'software', 'facility', 'maintenance'])
    expect(isCostComponent('personnel')).toBe(true)
    expect(isCostComponent('power')).toBe(false)
  })

  it('산정 요소와 가격 포함 요소를 표시하고, 나머지 요소는 포함 범위 밖으로 표시한다', () => {
    // Act
    const boundary = buildCostBoundary(['compute', 'personnel'], ['facility', 'maintenance'])

    // Assert
    expect(boundary).toEqual({
      compute: 'calculated',
      personnel: 'calculated',
      software: 'excluded',
      facility: 'bundled',
      maintenance: 'bundled',
    })
    expect(Object.isFrozen(boundary)).toBe(true)
  })

  it('같은 요소를 산정 요소와 가격 포함 요소로 동시에 지정하면 거부한다', () => {
    expect(() => buildCostBoundary(['facility'], ['facility'])).toThrow(InvalidArgumentError)
  })
})
