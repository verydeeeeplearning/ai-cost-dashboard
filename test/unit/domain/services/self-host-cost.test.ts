import { describe, expect, it } from 'vitest'
import { createGpuOption } from '@/domain/entities/deployment-option'
import { calculateSelfHostCost } from '@/domain/services/self-host-cost'
import { calculatedCost, unknownCost } from '@/domain/value-objects/cost-value'
import { capacityPeriod, gpuOptionProps } from '../../../support/builders'
import { d, usd } from '../../../support/values'

const ONE_BILLION = '1000000000'

describe('calculateSelfHostCost', () => {
  describe('GPU 임대', () => {
    it('월 GPU 비용 10 × 2개 × 12개월은 240이며, 시간 환산을 추가하지 않는다', () => {
      // Arrange
      const option = createGpuOption(gpuOptionProps())

      // Act
      const result = calculateSelfHostCost(option, [capacityPeriod('Y1', '12', '2000000000')])

      // Assert
      const compute = result.periods[0]?.components.compute
      expect(compute?.cost).toEqual(calculatedCost(usd('240')))
      expect(compute?.evidence.formulaId).toBe('self_host.gpu_rent')
      expect(compute?.evidence.assumptions.map((item) => item.code)).not.toContain(
        'HOURS_PER_MONTH',
      )
    })

    it('시간 단가는 월 730시간 고정값으로 환산하고, 환산 기준과 단가 조건을 근거에 기록한다', () => {
      // Arrange
      const option = createGpuOption(
        gpuOptionProps({
          acquisition: {
            kind: 'rental',
            pricingCondition: 'reserved_1_year',
            pricePerGpu: d('1.28'),
            billingUnit: 'gpu_hour',
          },
        }),
      )

      // Act
      const result = calculateSelfHostCost(option, [capacityPeriod('Y1', '1', ONE_BILLION)])

      // Assert
      const compute = result.periods[0]?.components.compute
      expect(compute?.cost).toEqual(calculatedCost(usd('934.4')))
      expect(compute?.evidence.assumptions).toContainEqual({
        code: 'HOURS_PER_MONTH',
        value: '730',
      })
      expect(compute?.evidence.assumptions).toContainEqual({
        code: 'PRICING_CONDITION',
        value: 'reserved_1_year',
      })
    })
  })

  describe('임대 단가 누락', () => {
    it('선택한 단가 조건의 GPU 단가가 없으면 GPU 비용은 미산정이고 GPU 수와 고정비는 산정한다', () => {
      // Arrange
      const option = createGpuOption(
        gpuOptionProps({
          acquisition: {
            kind: 'rental',
            pricingCondition: 'reserved_1_year',
            billingUnit: 'gpu_hour',
          },
          recurringCosts: [{ component: 'personnel', basis: 'per_month', amount: d('100') }],
        }),
      )

      // Act
      const [period] = calculateSelfHostCost(option, [
        capacityPeriod('Y1', '12', ONE_BILLION),
      ]).periods

      // Assert
      expect(period?.activeGpus?.toString()).toBe('1')
      expect(period?.components.compute?.cost).toEqual(
        unknownCost('MISSING_PRICE', ['pricePerGpu']),
      )
      expect(period?.components.compute?.evidence.inputs).toContainEqual({
        name: 'pricePerGpu',
        value: null,
        unit: 'USD/GPU-hour',
      })
      expect(period?.total).toEqual(unknownCost('MISSING_PRICE', ['pricePerGpu'], usd('1200')))
    })

    it('임대 GPU가 0개이면 단가가 없어도 GPU 비용은 $0이다', () => {
      // Arrange
      const option = createGpuOption(
        gpuOptionProps({
          acquisition: { kind: 'rental', pricingCondition: 'on_demand', billingUnit: 'gpu_hour' },
        }),
      )

      // Act
      const [period] = calculateSelfHostCost(option, [capacityPeriod('Y1', '12', '0')]).periods

      // Assert
      expect(period?.components.compute?.cost).toEqual(calculatedCost(usd('0')))
    })

    it('처리량과 단가가 모두 없으면 누락 필드를 모두 기록한다', () => {
      // Arrange
      const option = createGpuOption(
        gpuOptionProps({
          capacity: { headroomFactor: d('1'), gpusPerUnit: d('1') },
          acquisition: { kind: 'rental', pricingCondition: 'on_demand', billingUnit: 'gpu_hour' },
        }),
      )

      // Act
      const [period] = calculateSelfHostCost(option, [
        capacityPeriod('Y1', '12', ONE_BILLION),
      ]).periods

      // Assert
      expect(period?.components.compute?.cost).toEqual(
        unknownCost('INCOMPLETE_COMPONENTS', ['throughputPerGpu', 'pricePerGpu']),
      )
    })
  })

  describe('비용 요소', () => {
    it('compute, personnel, software, facility를 요소별로 산정하고 합산한다', () => {
      // Arrange
      const option = createGpuOption(
        gpuOptionProps({
          recurringCosts: [
            { component: 'personnel', basis: 'per_year', amount: d('240000') },
            { component: 'software', basis: 'per_year', amount: d('30000') },
            { component: 'facility', basis: 'per_gpu_month', amount: d('100') },
          ],
        }),
      )

      // Act
      const result = calculateSelfHostCost(option, [capacityPeriod('Y1', '12', '2000000000')])

      // Assert
      const [period] = result.periods
      expect(period?.components.compute?.cost).toEqual(calculatedCost(usd('240')))
      expect(period?.components.personnel?.cost).toEqual(calculatedCost(usd('240000')))
      expect(period?.components.software?.cost).toEqual(calculatedCost(usd('30000')))
      expect(period?.components.facility?.cost).toEqual(calculatedCost(usd('2400')))
      expect(period?.components.maintenance).toBeUndefined()
      expect(period?.total).toEqual(calculatedCost(usd('272640')))
      expect(result.boundary).toEqual({
        compute: 'calculated',
        personnel: 'calculated',
        software: 'calculated',
        facility: 'calculated',
        maintenance: 'excluded',
      })
    })

    it('연 단위 비용은 기간 개월 수에 비례해 산정한다', () => {
      // Arrange
      const option = createGpuOption(
        gpuOptionProps({
          recurringCosts: [{ component: 'personnel', basis: 'per_year', amount: d('240000') }],
        }),
      )

      // Act
      const result = calculateSelfHostCost(option, [capacityPeriod('M1', '1', '0')])

      // Assert
      expect(result.periods[0]?.components.personnel?.cost).toEqual(calculatedCost(usd('20000')))
    })

    it('월 단위 비용은 기간 개월 수를 곱한다', () => {
      // Arrange
      const option = createGpuOption(
        gpuOptionProps({
          recurringCosts: [{ component: 'software', basis: 'per_month', amount: d('2500') }],
        }),
      )

      // Act
      const result = calculateSelfHostCost(option, [capacityPeriod('Y1', '12', '0')])

      // Assert
      expect(result.periods[0]?.components.software?.cost).toEqual(calculatedCost(usd('30000')))
    })

    it('인력비를 입력하지 않은 대안은 포함 범위에서 personnel을 제외하고, 가격 포함 요소를 구분한다', () => {
      // Arrange
      const option = createGpuOption(
        gpuOptionProps({ bundledComponents: ['facility', 'maintenance'] }),
      )

      // Act
      const result = calculateSelfHostCost(option, [capacityPeriod('Y1', '12', ONE_BILLION)])

      // Assert
      expect(result.boundary.personnel).toBe('excluded')
      expect(result.boundary.facility).toBe('bundled')
      expect(result.periods[0]?.components.personnel).toBeUndefined()
      expect(result.periods[0]?.components.facility).toBeUndefined()
    })
  })

  describe('임대 단위 단가', () => {
    it('인스턴스 단가는 GPU 수가 아니라 임대 단위 수에 곱하고, 근거에 단위 수를 기록한다', () => {
      // Arrange: 8-GPU 인스턴스 시간당 $40.97, 필요 GPU 9개는 인스턴스 2개다
      const option = createGpuOption(
        gpuOptionProps({
          capacity: {
            headroomFactor: d('1'),
            gpusPerUnit: d('8'),
            throughput: { tokensPerGpuPerMonth: d(ONE_BILLION), source: 'estimated' },
          },
          acquisition: {
            kind: 'rental',
            pricingCondition: 'on_demand',
            pricePerUnit: d('40.97'),
            billingUnit: 'gpu_hour',
            sourceRef: 'Infra TCO!Y36',
          },
        }),
      )

      // Act
      const [period] = calculateSelfHostCost(option, [
        capacityPeriod('M1', '1', '9000000000'),
      ]).periods

      // Assert
      const compute = period?.components.compute
      expect(compute?.cost).toEqual(calculatedCost(usd('59816.2')))
      expect(compute?.evidence.inputs).toContainEqual({
        name: 'rentalUnits',
        value: '2',
        unit: 'units',
      })
      expect(compute?.evidence.inputs).toContainEqual({
        name: 'pricePerUnit',
        value: '40.97',
        unit: 'USD/unit-hour',
        sourceRef: 'Infra TCO!Y36',
      })
    })
  })

  describe('GPU 구매', () => {
    it('구매 단위 단가는 새로 구매한 단위 수에 곱한다', () => {
      // Arrange: 16-GPU 클러스터 1개 $232,000
      const option = createGpuOption(
        gpuOptionProps({
          hosting: 'on_premise',
          capacity: {
            headroomFactor: d('1'),
            gpusPerUnit: d('16'),
            throughput: { tokensPerGpuPerMonth: d(ONE_BILLION), source: 'estimated' },
          },
          acquisition: { kind: 'purchase', pricePerUnit: d('232000') },
        }),
      )

      // Act
      const result = calculateSelfHostCost(option, [
        capacityPeriod('Y1', '12', '10000000000'),
        capacityPeriod('Y2', '12', '30000000000'),
        capacityPeriod('Y3', '12', '90000000000'),
      ])

      // Assert
      expect(result.periods.map((period) => period.components.compute?.cost)).toEqual([
        calculatedCost(usd('232000')),
        calculatedCost(usd('232000')),
        calculatedCost(usd('928000')),
      ])
      expect(result.periods[2]?.components.compute?.evidence.inputs).toContainEqual({
        name: 'purchasedUnits',
        value: '4',
        unit: 'units',
      })
    })

    it('구매 단가가 없으면 구매 비용은 미산정이다', () => {
      // Arrange
      const option = createGpuOption(
        gpuOptionProps({ hosting: 'on_premise', acquisition: { kind: 'purchase' } }),
      )

      // Act
      const [first, second] = calculateSelfHostCost(option, [
        capacityPeriod('Y1', '12', ONE_BILLION),
        capacityPeriod('Y2', '12', ONE_BILLION),
      ]).periods

      // Assert
      expect(first?.purchasedGpus?.toString()).toBe('1')
      expect(first?.components.compute?.cost).toEqual(unknownCost('MISSING_PRICE', ['pricePerGpu']))
      expect(second?.purchasedGpus?.toString()).toBe('0')
      expect(second?.components.compute?.cost).toEqual(calculatedCost(usd('0')))
    })

    const purchaseOption = () =>
      createGpuOption(
        gpuOptionProps({
          id: 'on-premise-a100',
          hosting: 'on_premise',
          capacity: {
            headroomFactor: d('1'),
            gpusPerUnit: d('16'),
            throughput: { tokensPerGpuPerMonth: d(ONE_BILLION), source: 'estimated' },
          },
          acquisition: { kind: 'purchase', pricePerGpu: d('14500') },
          recurringCosts: [{ component: 'facility', basis: 'per_gpu_month', amount: d('10') }],
        }),
      )

    it('필요 GPU가 16개, 32개, 96개로 늘면 신규 GPU 16개, 16개, 64개만 구매한다', () => {
      // Act
      const result = calculateSelfHostCost(purchaseOption(), [
        capacityPeriod('Y1', '12', '10000000000'),
        capacityPeriod('Y2', '12', '30000000000'),
        capacityPeriod('Y3', '12', '90000000000'),
      ])

      // Assert
      expect(result.periods.map((period) => period.purchasedGpus?.toString())).toEqual([
        '16',
        '16',
        '64',
      ])
      expect(result.periods.map((period) => period.components.compute?.cost)).toEqual([
        calculatedCost(usd('232000')),
        calculatedCost(usd('232000')),
        calculatedCost(usd('928000')),
      ])
      expect(result.periods[2]?.components.compute?.evidence.formulaId).toBe(
        'self_host.gpu_purchase',
      )
    })

    it('필요 GPU가 줄어도 보유 GPU를 다시 구매하지 않고, GPU 기준 비용은 보유 GPU에 적용한다', () => {
      // Act
      const result = calculateSelfHostCost(purchaseOption(), [
        capacityPeriod('Y1', '12', '30000000000'),
        capacityPeriod('Y2', '12', '10000000000'),
      ])

      // Assert
      expect(result.periods.map((period) => period.purchasedGpus?.toString())).toEqual(['32', '0'])
      expect(result.periods.map((period) => period.activeGpus?.toString())).toEqual(['32', '32'])
      expect(result.periods[1]?.components.facility?.cost).toEqual(calculatedCost(usd('3840')))
    })
  })

  describe('수요 0', () => {
    it('사용량이 0이면 GPU 비용은 0이고, 고정비는 그대로 유지한다', () => {
      // Arrange
      const option = createGpuOption(
        gpuOptionProps({
          recurringCosts: [{ component: 'personnel', basis: 'per_year', amount: d('240000') }],
        }),
      )

      // Act
      const result = calculateSelfHostCost(option, [capacityPeriod('Y1', '12', '0')])

      // Assert
      expect(result.periods[0]?.components.compute?.cost).toEqual(calculatedCost(usd('0')))
      expect(result.periods[0]?.total).toEqual(calculatedCost(usd('240000')))
    })

    it('사용량이 0이면 처리량 근거가 없어도 GPU 비용은 0이고, 합계는 고정비로 산정한다', () => {
      // Arrange
      const option = createGpuOption(
        gpuOptionProps({
          capacity: { headroomFactor: d('1.2'), gpusPerUnit: d('1') },
          recurringCosts: [
            { component: 'personnel', basis: 'per_year', amount: d('240000') },
            { component: 'facility', basis: 'per_gpu_month', amount: d('100') },
          ],
        }),
      )

      // Act
      const result = calculateSelfHostCost(option, [capacityPeriod('Y1', '12', '0')])

      // Assert
      expect(result.periods[0]?.components.compute?.cost).toEqual(calculatedCost(usd('0')))
      expect(result.periods[0]?.components.facility?.cost).toEqual(calculatedCost(usd('0')))
      expect(result.periods[0]?.total).toEqual(calculatedCost(usd('240000')))
    })
  })

  describe('처리량 누락', () => {
    it('GPU 비용과 GPU 기준 비용은 미산정이고, 고정비는 확인된 부분합으로 보존한다', () => {
      // Arrange
      const option = createGpuOption(
        gpuOptionProps({
          capacity: { headroomFactor: d('1.2'), gpusPerUnit: d('1') },
          recurringCosts: [
            { component: 'personnel', basis: 'per_year', amount: d('240000') },
            { component: 'facility', basis: 'per_gpu_month', amount: d('100') },
          ],
        }),
      )

      // Act
      const result = calculateSelfHostCost(option, [capacityPeriod('Y1', '12', ONE_BILLION)])

      // Assert
      const [period] = result.periods
      expect(period?.sizing.status).toBe('unknown')
      expect(period?.activeGpus).toBeUndefined()
      expect(period?.components.compute?.cost).toMatchObject({
        status: 'unknown',
        reasonCode: 'MISSING_THROUGHPUT',
        missingFields: ['throughputPerGpu'],
      })
      expect(period?.components.facility?.cost.status).toBe('unknown')
      expect(period?.components.personnel?.cost).toEqual(calculatedCost(usd('240000')))
      expect(period?.total.status).toBe('unknown')
      if (period?.total.status !== 'unknown') return
      expect(period.total.missingFields).toEqual(['throughputPerGpu'])
      expect(period.total.knownPartial?.toString()).toBe('240000 USD')
    })

    it('구매 대안에서 처리량이 없으면 구매 수량을 확정하지 않는다', () => {
      // Arrange
      const option = createGpuOption(
        gpuOptionProps({
          hosting: 'on_premise',
          capacity: { headroomFactor: d('1'), gpusPerUnit: d('16') },
          acquisition: { kind: 'purchase', pricePerGpu: d('14500') },
        }),
      )

      // Act
      const result = calculateSelfHostCost(option, [
        capacityPeriod('Y1', '12', ONE_BILLION),
        capacityPeriod('Y2', '12', ONE_BILLION),
      ])

      // Assert
      expect(result.periods.map((period) => period.purchasedGpus)).toEqual([undefined, undefined])
      expect(result.periods.map((period) => period.total.status)).toEqual(['unknown', 'unknown'])
    })
  })
})
