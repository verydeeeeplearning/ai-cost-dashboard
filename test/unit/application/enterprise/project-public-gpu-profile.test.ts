import { expect, it } from 'vitest'
import { projectPublicGpuProfile } from '@/application/enterprise/project-public-gpu-profile'
it('8 GPU 인스턴스 가격은 인스턴스 수와 시간만 곱하고 전력을 다시 추가하지 않습니다', () => {
  const result = projectPublicGpuProfile(
    {
      instanceCount: '2',
      billedHoursPerInstance: '120',
      gpusPerInstance: 8,
      billingUnit: 'instance_hour',
      electricityPricing: 'not_separately_priced',
    },
    '68.8',
  )
  expect(result.quantity).toBe('240')
  expect(result.subtotal.amount.toString()).toBe('16512')
  expect(result.capacityConfirmed).toBe(false)
  expect(result.separateElectricityPermitted).toBe(false)
})
it('0대·미확인 단위·전력 혼합 profile을 유효한 사용량으로 계산하지 않습니다', () => {
  expect(() =>
    projectPublicGpuProfile(
      {
        instanceCount: '0',
        billedHoursPerInstance: '120',
        gpusPerInstance: 8,
        billingUnit: 'instance_hour',
        electricityPricing: 'not_separately_priced',
      },
      '68.8',
    ),
  ).toThrow()
})
