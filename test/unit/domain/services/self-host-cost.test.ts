import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import { createGpuOption, readinessOf, type GpuRental } from '@/domain/entities/deployment-option'
import { InvalidInputError } from '@/domain/errors/domain-error'
import { calculateSelfHostCost } from '@/domain/services/self-host-cost'
import { calculatedCost, unknownCost } from '@/domain/value-objects/cost-value'
import { createResponseTarget } from '@/domain/value-objects/response-target'
import { createThroughputCurve } from '@/domain/value-objects/throughput-curve'
import { capacityPeriod, gpuOptionProps, hardwareOptionProps } from '../../../support/builders'
import { d, usd } from '../../../support/values'

const ONE_BILLION = '1000000000'

describe('실제 약정 조건의 GPU 현금 지출', () => {
  it('기간별 수요와 약정의 현금 지출은 독립적인 월별 계산과 일치한다', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 5 }),
        fc.array(
          fc.record({
            months: fc.integer({ min: 1, max: 8 }),
            units: fc.integer({ min: 0, max: 4 }),
          }),
          { minLength: 1, maxLength: 6 },
        ),
        (term, samples) => {
          let month = 0
          let expiries: number[] = []
          const expected = samples.map((sample) => {
            let cash = 0
            for (let i = 0; i < sample.months; i++, month++) {
              expiries = expiries.filter((expiry) => expiry > month)
              while (expiries.length < sample.units) {
                expiries.push(month + term)
                cash += 10
              }
              cash += expiries.length * 2
            }
            return calculatedCost(usd(String(cash)))
          })
          const actual = calculateSelfHostCost(
            createGpuOption(
              gpuOptionProps({
                acquisition: {
                  kind: 'rental',
                  pricingCondition: 'reserved_1_year',
                  billingUnit: 'gpu_month',
                  pricePerUnit: d('2'),
                  commitmentMonths: d(String(term)),
                  upfrontPerUnit: d('10'),
                },
              }),
            ),
            samples.map((sample, i) =>
              capacityPeriod(`P${i}`, String(sample.months), String(sample.units * 1000000000)),
            ),
          )
          expect(actual.periods.map(({ total }) => total)).toEqual(expected)
        },
      ),
      { seed: 20260929, numRuns: 100 },
    )
  })

  const option = (overrides: Partial<GpuRental> = {}) =>
    createGpuOption(
      gpuOptionProps({
        capacity: {
          headroomFactor: d('1'),
          gpusPerUnit: d('8'),
          throughput: { tokensPerGpuPerMonth: d(ONE_BILLION), source: 'estimated' },
        },
        acquisition: {
          kind: 'rental',
          pricingCondition: 'reserved_3_year',
          billingUnit: 'gpu_hour',
          pricePerUnit: d('0.1'),
          commitmentMonths: d('36'),
          upfrontPerUnit: d('1200'),
          billedHoursPerMonth: d('720'),
          sourceRef: 'gpu-reservation-price',
          ...overrides,
        },
      }),
    )

  it('8-GPU 구성 1개의 선납액을 최초 약정에 1번 계상하고, 실제 시간 비용을 별도로 합산한다', () => {
    const periods = [
      capacityPeriod('Y1', '12', '8000000000'),
      capacityPeriod('Y2', '12', '8000000000'),
      capacityPeriod('Y3', '12', '8000000000'),
    ]
    const result = calculateSelfHostCost(option(), periods)
    expect(result.periods.map(({ total }) => total)).toEqual([
      calculatedCost(usd('2064')),
      calculatedCost(usd('864')),
      calculatedCost(usd('864')),
    ])
    const evidence = result.periods[0]!.components.compute!.evidence
    expect(evidence.formulaId).toBe('self_host.gpu_rent_commitment')
    expect(evidence.inputs).toContainEqual({
      name: 'upfrontPerUnit',
      value: '1200',
      unit: 'USD/unit',
      sourceRef: 'gpu-reservation-price',
    })
    expect(evidence.inputs).toContainEqual({ name: 'newRentalUnits', value: '1', unit: 'units' })
    expect(evidence.inputs).toContainEqual({
      name: 'billedUnitHours',
      value: '8640',
      unit: 'unit-hours',
    })
    expect(evidence.inputs).toContainEqual({
      name: 'commitmentMonths',
      value: '36',
      unit: 'months',
      sourceRef: 'gpu-reservation-price',
    })
    expect(evidence.assumptions.some(({ code }) => code === 'HOURS_PER_MONTH')).toBe(false)
  })

  it('실제 약정이 6개월이면 24개월의 갱신 4회를 계상하고, 종료 경계에서 5번째 선납액을 추가하지 않는다', () => {
    const custom = option({
      billingUnit: 'gpu_month',
      pricePerUnit: d('10'),
      commitmentMonths: d('6'),
      upfrontPerUnit: d('120'),
    })
    const combined = calculateSelfHostCost(custom, [capacityPeriod('all', '24', '8000000000')])
    const separated = calculateSelfHostCost(
      custom,
      Array.from({ length: 4 }, (_, i) => capacityPeriod(`P${i}`, '6', '8000000000')),
    )
    expect(combined.periods[0]!.total).toEqual(calculatedCost(usd('720')))
    expect(separated.periods.map(({ total }) => total)).toEqual(
      Array.from({ length: 4 }, () => calculatedCost(usd('180'))),
    )
    expect(readinessOf(custom).commitmentMonths).toMatchObject({ status: 'known', value: d('6') })
    const renewed = calculateSelfHostCost(custom, [
      capacityPeriod('first', '24', '8000000000'),
      capacityPeriod('next', '1', '8000000000'),
    ])
    expect(renewed.periods[1]!.total).toEqual(calculatedCost(usd('130')))
  })

  it('약정 중 수요가 감소해도 과금 구성을 유지하고, 약정 종료 뒤 필요한 구성만 갱신한다', () => {
    const result = calculateSelfHostCost(
      option({ billingUnit: 'gpu_month', pricePerUnit: d('10') }),
      [
        capacityPeriod('Y1', '12', '8000000000'),
        capacityPeriod('Y2', '12', '16000000000'),
        capacityPeriod('Y3', '12', '8000000000'),
        capacityPeriod('Y4', '12', '8000000000'),
        capacityPeriod('Y5', '12', '8000000000'),
      ],
    )
    expect(result.periods.map(({ total }) => total)).toEqual(
      ['1320', '1440', '240', '120', '1320'].map((amount) => calculatedCost(usd(amount))),
    )
    expect(result.periods.map(({ activeGpus }) => activeGpus?.toString())).toEqual([
      '8',
      '16',
      '16',
      '8',
      '8',
    ])
  })

  it('수요가 0이어도 약정이 남은 구성의 시간 비용을 계상하며, 선납액을 반환하지 않는다', () => {
    const result = calculateSelfHostCost(option(), [
      capacityPeriod('used', '12', '8000000000'),
      capacityPeriod('idle', '12', '0'),
    ])
    expect(result.periods[1]!.total).toEqual(calculatedCost(usd('864')))
    expect(result.periods[1]!.activeGpus?.toString()).toBe('8')
  })

  it('구성 수가 미확인인 구간에도 이미 시작한 약정의 확인된 비용 부분합을 보존한다', () => {
    const base = option({
      billingUnit: 'gpu_month',
      pricePerUnit: d('10'),
      commitmentMonths: d('24'),
      upfrontPerUnit: d('120'),
    })
    const configured = createGpuOption({
      ...base,
      capacity: {
        ...base.capacity,
        throughput: {
          ...base.capacity.throughput!,
          curve: createThroughputCurve([
            { interactivity: d('1'), throughput: d(ONE_BILLION) },
            { interactivity: d('10'), throughput: d('500000000') },
          ]),
        },
      },
      recurringCosts: [{ component: 'maintenance', basis: 'per_gpu_month', amount: d('1') }],
    })
    const unresolved = {
      periodId: 'unknown',
      months: d('6'),
      loads: [
        {
          key: 'usage',
          monthlyTokens: d('8000000000'),
          responseTarget: createResponseTarget({
            outputTokens: d('500'),
            completionSeconds: d('10'),
          }),
        },
      ],
    }
    const result = calculateSelfHostCost(configured, [
      capacityPeriod('first', '6', '8000000000'),
      unresolved,
      capacityPeriod('later', '6', '8000000000'),
    ])
    for (const period of result.periods.slice(1)) {
      expect(period.total.status).toBe('unknown')
      if (period.total.status === 'unknown')
        expect(period.total.knownPartial?.toString()).toBe('108 USD')
      const maintenance = period.components.maintenance!.cost
      expect(maintenance.status).toBe('unknown')
      if (maintenance.status === 'unknown')
        expect(maintenance.knownPartial?.toString()).toBe('48 USD')
      expect(period.components.compute!.evidence.inputs).toContainEqual({
        name: 'confirmedRentalUnitMonths',
        value: '6',
        unit: 'unit-months',
      })
    }
  })

  it('GPU 1개 시간 단가의 근거는 실제 과금 GPU·시간을 기록한다', () => {
    const result = calculateSelfHostCost(
      option({
        pricePerUnit: undefined,
        pricePerGpu: d('0.1'),
      }),
      [capacityPeriod('first', '1', '8000000000')],
    )
    expect(result.periods[0]!.total).toEqual(calculatedCost(usd('1776')))
    const inputs = result.periods[0]!.components.compute!.evidence.inputs
    expect(inputs).toContainEqual({ name: 'billedGpuHours', value: '5760', unit: 'GPU-hours' })
    expect(inputs).toContainEqual({ name: 'gpusPerUnit', value: '8', unit: 'GPUs/unit' })
    expect(inputs).toContainEqual({
      name: 'billedHoursPerMonth',
      value: '720',
      unit: 'hours/month',
      sourceRef: 'gpu-reservation-price',
    })
    expect(inputs.some(({ name }) => name === 'billedUnitHours')).toBe(false)
  })

  it('선납액이 확인되지 않으면 0으로 가정하지 않고, 확인한 시간 비용만 부분합으로 보존한다', () => {
    const result = calculateSelfHostCost(option({ upfrontPerUnit: undefined }), [
      capacityPeriod('Y1', '12', '8000000000'),
    ])
    expect(result.periods[0]!.total).toEqual(
      unknownCost('MISSING_PRICE', ['upfrontPerUnit'], usd('864')),
    )
  })

  it('과금 시간이 없으면 730시간을 가정하지 않고, 확인한 선납액만 부분합으로 보존한다', () => {
    const result = calculateSelfHostCost(option({ billedHoursPerMonth: undefined }), [
      capacityPeriod('Y1', '12', '8000000000'),
    ])
    expect(result.periods[0]!.total).toEqual(
      unknownCost('MISSING_PRICE', ['billedHoursPerMonth'], usd('1200')),
    )
  })

  it('반복 시간 단가가 확인된 0이면 시간 가정 없이 전액 선납 비용을 계산한다', () => {
    const result = calculateSelfHostCost(
      option({ pricePerUnit: d('0'), billedHoursPerMonth: undefined }),
      [capacityPeriod('Y1', '12', '8000000000')],
    )
    expect(result.periods[0]!.total).toEqual(calculatedCost(usd('1200')))
  })

  it('약정 없는 시간 임대도 명시한 과금 시간을 사용하고, 730시간으로 덮어쓰지 않는다', () => {
    const result = calculateSelfHostCost(
      option({
        pricingCondition: 'on_demand',
        commitmentMonths: undefined,
        upfrontPerUnit: undefined,
        billedHoursPerMonth: d('720'),
      }),
      [capacityPeriod('Y1', '12', '8000000000')],
    )
    expect(result.periods[0]!.total).toEqual(calculatedCost(usd('864')))
    const evidence = result.periods[0]!.components.compute!.evidence
    expect(evidence.inputs).toContainEqual({
      name: 'billedHoursPerMonth',
      value: '720',
      unit: 'hours/month',
      sourceRef: 'gpu-reservation-price',
    })
    expect(evidence.assumptions.some(({ code }) => code === 'HOURS_PER_MONTH')).toBe(false)
  })

  it('한 기간 안의 약정 종료는 정확한 GPU·개월로 반복 비용을 계산한다', () => {
    const custom = option({
      billingUnit: 'gpu_month',
      pricePerUnit: d('0'),
      commitmentMonths: d('6'),
      upfrontPerUnit: d('600'),
    })
    const withMaintenance = createGpuOption({
      ...custom,
      capacity: { ...custom.capacity, gpusPerUnit: d('1') },
      recurringCosts: [{ component: 'maintenance', basis: 'per_gpu_month', amount: d('1') }],
    })
    const result = calculateSelfHostCost(withMaintenance, [
      capacityPeriod('used', '3', ONE_BILLION),
      capacityPeriod('idle', '9', '0'),
    ])
    expect(result.periods[1]!.components.maintenance!.cost).toEqual(calculatedCost(usd('3')))
    expect(result.periods[1]!.total).toEqual(calculatedCost(usd('3')))
  })

  it('아주 짧은 양의 사용 기간도 약정 1회이며, 매우 긴 기간의 갱신은 반복 실행 없이 계산한다', () => {
    const custom = option({ pricePerUnit: d('0'), commitmentMonths: d('36') })
    expect(
      calculateSelfHostCost(custom, [capacityPeriod('tiny', '0.000000000001', '8000000000')])
        .periods[0]!.total,
    ).toEqual(calculatedCost(usd('1200')))
    const long = option({
      billingUnit: 'gpu_month',
      pricePerUnit: d('0'),
      commitmentMonths: d('1'),
    })
    expect(
      calculateSelfHostCost(long, [capacityPeriod('long', '1000000000', '8000000000')]).periods[0]!
        .total,
    ).toEqual(calculatedCost(usd('1200000000000')))
  })

  it('앞 기간의 구성 수가 미확인이면 뒤 기간의 선납 이력을 임의 초기화하지 않는다', () => {
    const first = capacityPeriod('unknown', '12', '8000000000')
    const base = option()
    const withCurve = createGpuOption({
      ...base,
      capacity: {
        ...base.capacity,
        throughput: {
          ...base.capacity.throughput!,
          curve: createThroughputCurve([
            { interactivity: d('1'), throughput: d(ONE_BILLION) },
            { interactivity: d('10'), throughput: d('500000000') },
          ]),
        },
      },
    })
    const result = calculateSelfHostCost(withCurve, [
      {
        ...first,
        loads: [
          {
            ...first.loads[0]!,
            responseTarget: createResponseTarget({
              outputTokens: d('500'),
              completionSeconds: d('10'),
            }),
          },
        ],
      },
      capacityPeriod('known', '12', '8000000000'),
    ])
    expect(result.periods[0]!.total.status).toBe('unknown')
    expect(result.periods[1]!.total.status).toBe('unknown')
    if (result.periods[1]!.total.status === 'unknown')
      expect(result.periods[1]!.total.missingFields).toContain('rentalCommitmentHistory')
  })

  it.each([
    { commitmentMonths: d('0') },
    { commitmentMonths: d('0.5') },
    { commitmentMonths: undefined },
    { upfrontPerUnit: d('-1') },
    { billedHoursPerMonth: d('-1') },
    { billedHoursPerMonth: d('0') },
    { billedHoursPerMonth: d('745') },
  ])('유효하지 않은 약정·선납·과금 시간 %j 값을 거부한다', (overrides) => {
    expect(() => option(overrides)).toThrow(InvalidInputError)
  })
})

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

    it('하드웨어 대안의 임대 비용 근거에 가격 출처를 기록하고, 가격 출처가 없는 대안은 기록하지 않는다', () => {
      // Arrange: 운영점 40의 초당 800토큰은 가동률 1에서 GPU당 월 2,102,400,000토큰이다.
      const hardware = createGpuOption(hardwareOptionProps(['usage']))
      const period = capacityPeriod('Y1', '1', '2102400000')

      // Act
      const [measured] = calculateSelfHostCost(hardware, [period]).periods
      const [flat] = calculateSelfHostCost(createGpuOption(gpuOptionProps()), [period]).periods

      // Assert: GPU 1개 × $4 × 730시간 = $2,920이다.
      expect(measured?.components.compute?.cost).toEqual(calculatedCost(usd('2920')))
      expect(measured?.components.compute?.evidence.assumptions).toContainEqual({
        code: 'PRICE_SOURCE',
        value: 'public_list',
      })
      expect(flat?.components.compute?.evidence.assumptions.map(({ code }) => code)).not.toContain(
        'PRICE_SOURCE',
      )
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
