import { expect, it } from 'vitest'
import { syntheticQualityPopulationComplete } from '@/domain/enterprise/decision-synthetic-measurement-eligibility'

it('숫자가 모두 있어도 원천이 부분 관측이면 완료 모집단으로 승격하지 않습니다', () => {
  const data = {
    sampleMethod: 'full_population',
    populationCount: '1000',
    eligibleCount: '1000',
    missingCount: '0',
    jointPassedCount: '930',
  } as const
  expect(syntheticQualityPopulationComplete('complete', data, '1000')).toBe(true)
  expect(syntheticQualityPopulationComplete('partial', data, '1000')).toBe(false)
  expect(syntheticQualityPopulationComplete('complete', data, '100')).toBe(false)
  expect(
    syntheticQualityPopulationComplete('complete', { ...data, jointPassedCount: null }, '1000'),
  ).toBe(false)
})
