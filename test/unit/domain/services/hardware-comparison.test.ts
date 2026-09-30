import { describe, expect, it } from 'vitest'
import { createGpuOption } from '@/domain/entities/deployment-option'
import { selectBenchmarkCurve } from '@/domain/platform/benchmarks/throughput-selection'
import { selfHostMonthlyCostAt } from '@/domain/services/crossover'
import { ASSUMPTION_CODES, FORMULA_IDS } from '@/domain/services/formula-ids'
import {
  compareHardware,
  type HardwareCandidate,
  type HardwareComparisonInput,
} from '@/domain/services/hardware-comparison'
import { createThroughputCurve } from '@/domain/value-objects/throughput-curve'
import { gpuOptionProps } from '../../../support/builders'
import qwen from '../../../support/inferencex-qwen35-8k1k-fp8.json'
import { d } from '../../../support/values'

/** 운영점 30토큰/초에서 GPU당 처리량이 value인 곡선이다. 양쪽 측정점은 운영점 값이 보간되지 않게 둔다. */
const curveAt30 = (value: string) =>
  createThroughputCurve([
    { interactivity: d('20'), throughput: d(value).times(d('1.2')) },
    { interactivity: d('30'), throughput: d(value) },
    { interactivity: d('60'), throughput: d(value).times(d('0.5')) },
  ])

const measured = (
  hardwareId: string,
  value: string,
  hourly: string,
  gpusPerUnit = '1',
): HardwareCandidate => ({
  hardwareId,
  gpusPerUnit: d(gpusPerUnit),
  price: { hourlyPerGpu: d(hourly), source: 'reference_estimate' },
  measurement: { kind: 'curve', curve: curveAt30(value), approximated: false },
})

/** 가격을 제외한 후보다. */
const unpriced = ({
  hardwareId,
  gpusPerUnit,
  measurement,
}: HardwareCandidate): HardwareCandidate => ({
  hardwareId,
  gpusPerUnit,
  measurement,
})

/** 검토 문서의 예시 계산 조건이다. 월 143B 토큰, 여유율 1.2, 가동률 75%, 운영 고정비 월 $22,500이다. */
const baseInput = (hardware: readonly HardwareCandidate[]): HardwareComparisonInput => ({
  hardware,
  operatingPoint: d('30'),
  monthlyTokens: d('143000000000'),
  headroomFactor: d('1.2'),
  utilization: d('0.75'),
  operatingCostPerMonth: d('22500'),
  currency: 'USD',
})

/** InferenceX 계산기의 운영점 30토큰/초 값(SGLang, 추측 디코딩 없음, 소수 12자리까지)과 SemiAnalysis 참고 추정가다. */
const CALCULATOR_AT_30: readonly [string, string, string][] = [
  ['b200', '8736.25961486782', '3.70'],
  ['mi355x', '5151.516057033159', '2.90'],
  ['b300', '6682.380392972503', '4.25'],
  ['h100', '2464.904671079922', '2.00'],
  ['mi325x', '1491.397051460028', '1.60'],
  ['mi300x', '1207.831917172682', '1.30'],
  ['h200', '1928.413089312730', '2.90'],
]

const A100: HardwareCandidate = {
  hardwareId: 'a100',
  gpusPerUnit: d('1'),
  price: { hourlyPerGpu: d('1.28'), source: 'public_list', sourceRef: 'Infra TCO!AD49' },
  measurement: { kind: 'estimate', tokensPerGpuPerMonth: d('2000000000') },
}

const operatingOf = (result: ReturnType<typeof compareHardware>, hardwareId: string) =>
  result.hardware.find((item) => item.hardwareId === hardwareId)?.operating

describe('compareHardware 운영점 값', () => {
  it('검토 문서의 운영점 30토큰/초 값 8개와 같은 GPU 수와 월 비용을 계산한다', () => {
    // Act
    const result = compareHardware(
      baseInput([
        ...CALCULATOR_AT_30.map(([id, value, hourly]) => measured(id, value, hourly)),
        A100,
      ]),
    )

    // Assert
    expect(
      result.hardware.map(({ hardwareId, operating }) => [
        hardwareId,
        operating.status === 'calculated' ? operating.provisionedGpus.toString() : operating.status,
        operating.status === 'calculated' ? operating.monthlyTotal.toString() : '',
      ]),
    ).toEqual([
      ['b200', '10', '49510'],
      ['mi355x', '17', '58489'],
      ['b300', '14', '65935'],
      ['h100', '36', '75060'],
      ['mi325x', '59', '91412'],
      ['mi300x', '73', '91777'],
      ['h200', '46', '119882'],
      ['a100', '86', '102858.4'],
    ])
  })

  it('8개 단위로 임대하면, GPU 수를 8의 배수로 올려 월 비용을 계산한다', () => {
    // Act
    const result = compareHardware(
      baseInput(CALCULATOR_AT_30.map(([id, value, hourly]) => measured(id, value, hourly, '8'))),
    )

    // Assert
    expect(
      result.hardware.map(({ hardwareId, operating }) => [
        hardwareId,
        operating.status === 'calculated' ? operating.provisionedGpus.toString() : operating.status,
        operating.status === 'calculated' ? operating.monthlyTotal.toString() : '',
      ]),
    ).toEqual([
      ['b200', '16', '65716'],
      ['mi355x', '24', '73308'],
      ['b300', '16', '72140'],
      ['h100', '40', '80900'],
      ['mi325x', '64', '97252'],
      ['mi300x', '80', '98420'],
      ['h200', '48', '124116'],
    ])
  })

  it('운영점이 측정점 사이이면, 선형 보간하고, 보간 여부를 기록한다', () => {
    // Arrange: 20토큰/초에 1,200, 30토큰/초에 1,000이면, 25토큰/초는 1,100이다.
    const input = { ...baseInput([measured('b200', '1000', '3.70')]), operatingPoint: d('25') }

    // Act
    const operating = operatingOf(compareHardware(input), 'b200')

    // Assert
    expect(operating).toMatchObject({ status: 'calculated', interpolated: true })
    expect(operating?.status === 'calculated' && operating.throughputPerGpu?.toString()).toBe(
      '1100',
    )
  })

  it('운영점이 측정 범위 밖이면, 값을 계산하지 않고 측정 범위를 반환한다', () => {
    // Act
    const [slow, fast] = [d('10'), d('61')].map((operatingPoint) =>
      operatingOf(
        compareHardware({ ...baseInput([measured('b200', '1000', '3.70')]), operatingPoint }),
        'b200',
      ),
    )

    // Assert
    for (const operating of [slow, fast]) {
      expect(operating?.status).toBe('out_of_range')
      expect(operating?.status === 'out_of_range' && operating.range.min.toString()).toBe('20')
      expect(operating?.status === 'out_of_range' && operating.range.max.toString()).toBe('60')
    }
  })

  it('가격이 없으면, GPU 수만 계산하고, 비용은 가격 입력 필요로 표시한다', () => {
    // Arrange
    const [b200] = CALCULATOR_AT_30
    if (b200 === undefined) throw new Error('자료가 없다')
    const withoutPrice = unpriced(measured(b200[0], b200[1], b200[2]))

    // Act
    const operating = operatingOf(compareHardware(baseInput([withoutPrice])), 'b200')

    // Assert
    expect(operating).toMatchObject({ status: 'price_required' })
    expect(operating?.status === 'price_required' && operating.provisionedGpus.toString()).toBe(
      '10',
    )
  })
})

describe('compareHardware 곡선 지표', () => {
  it('측정점마다 GPU당 처리량, 1M 토큰당 비용, $1당 토큰을 가동률 100% 기준으로 계산하고, 측정 범위를 반환한다', () => {
    // Arrange: GPU당 초당 1,000토큰, 시간당 $3.60이면, 시간당 3.6M 토큰이므로, 1M 토큰당 $1, $1당 1M 토큰이다.
    const input = baseInput([
      {
        hardwareId: 'b200',
        gpusPerUnit: d('1'),
        price: { hourlyPerGpu: d('3.6'), source: 'reference_estimate' },
        measurement: {
          kind: 'curve',
          curve: createThroughputCurve([
            { interactivity: d('10'), throughput: d('2000') },
            { interactivity: d('40'), throughput: d('1000') },
          ]),
          approximated: true,
        },
      },
    ])

    // Act
    const [b200] = compareHardware(input).hardware

    // Assert
    expect(
      b200?.series?.points.map((point) => [
        point.interactivity.toString(),
        point.throughputPerGpu.toString(),
        point.costPerMillion?.toString(),
        point.tokensPerDollar?.toString(),
      ]),
    ).toEqual([
      ['10', '2000', '0.5', '2000000'],
      ['40', '1000', '1', '1000000'],
    ])
    expect(b200?.series?.range.min.toString()).toBe('10')
    expect(b200?.series?.range.max.toString()).toBe('40')
    expect(b200).toMatchObject({ approximated: true, priceSource: 'reference_estimate' })
  })

  it('가격이 없는 곡선은 처리량만 계산하고, 추정 처리량 대안은 곡선이 없다', () => {
    // Act
    const result = compareHardware(
      baseInput([
        {
          hardwareId: 'h100',
          gpusPerUnit: d('1'),
          measurement: { kind: 'curve', curve: curveAt30('2000'), approximated: false },
        },
        A100,
      ]),
    )

    // Assert
    expect(result.hardware[0]?.series?.points[0]?.costPerMillion).toBeUndefined()
    expect(result.hardware[0]?.priceSource).toBeUndefined()
    expect(result.hardware[1]?.series).toBeUndefined()
  })
})

describe('compareHardware 구간별 최저 비용', () => {
  it('곡선 2개가 교차하면, 교차점에서 최저 비용 하드웨어가 바뀐다', () => {
    // Arrange: A는 10토큰/초 4,000에서 50토큰/초 1,000, B는 10토큰/초 2,000에서 50토큰/초 1,800이다. 가격이 같으면,
    // A(x) = 4,750 - 75x, B(x) = 2,050 - 5x이므로, x = 270/7 ≈ 38.57에서 교차한다.
    const line = (id: string, low: string, high: string): HardwareCandidate => ({
      hardwareId: id,
      gpusPerUnit: d('1'),
      price: { hourlyPerGpu: d('2'), source: 'public_list' },
      measurement: {
        kind: 'curve',
        curve: createThroughputCurve([
          { interactivity: d('10'), throughput: d(low) },
          { interactivity: d('50'), throughput: d(high) },
        ]),
        approximated: false,
      },
    })

    // Act
    const { envelope, crossings } = compareHardware(
      baseInput([line('a', '4000', '1000'), line('b', '2000', '1800')]),
    )

    // Assert
    expect(envelope.map(({ hardwareId }) => hardwareId)).toEqual(['a', 'b'])
    expect(Number(envelope[0]?.from.toString())).toBe(10)
    expect(Number(envelope[0]?.to.toString())).toBeCloseTo(38.5714, 3)
    expect(Number(envelope[1]?.to.toString())).toBe(50)
    expect(crossings).toHaveLength(1)
    expect(crossings[0]).toMatchObject({ from: 'a', to: 'b' })
    expect(Number(crossings[0]?.interactivity.toString())).toBeCloseTo(38.5714, 3)
  })

  it('Qwen-3.5 자료에 참고 추정가를 적용하면, 약 23~47토큰/초 B200, 47~136토큰/초 GB200 NVL72, 136~362토큰/초 B200이 가장 저렴하다', () => {
    // Arrange
    const hardware: HardwareCandidate[] = qwen.series.map((series) => ({
      hardwareId: series.hardwareId,
      gpusPerUnit: d('1'),
      price: { hourlyPerGpu: d(series.rent), source: 'reference_estimate' },
      measurement: {
        kind: 'curve',
        curve: selectBenchmarkCurve(
          series.points.map(([x, y]) => ({ interactivity: d(x ?? '0'), throughput: d(y ?? '0') })),
        ).curve,
        approximated: false,
      },
    }))

    // Act
    const { envelope } = compareHardware(baseInput(hardware))

    // Assert
    const segments = envelope.map(({ hardwareId, from, to }) => [
      hardwareId,
      Math.round(Number(from.toString())),
      Math.round(Number(to.toString())),
    ])
    expect(segments.slice(1, 4)).toEqual([
      ['b200', 23, 47],
      ['gb200', 47, 136],
      ['b200', 136, 362],
    ])
    expect(segments[0]?.[0]).toBe('mi355x')
  })
})

describe('compareHardware 근거', () => {
  it('운영점이 측정점 사이이면, 근거에 운영점 양쪽의 측정점, 선형 보간, 근사 여부, 가격 출처를 기록한다', () => {
    // Arrange: 25토큰/초는 20토큰/초(1,200)와 30토큰/초(1,000) 사이다.
    const candidate: HardwareCandidate = {
      ...measured('b200', '1000', '3.70'),
      measurement: { kind: 'curve', curve: curveAt30('1000'), approximated: true },
    }

    // Act
    const operating = operatingOf(
      compareHardware({ ...baseInput([candidate]), operatingPoint: d('25') }),
      'b200',
    )

    // Assert
    const evidence = operating?.status === 'calculated' ? operating.evidence : []
    expect(evidence.map(({ formulaId }) => formulaId)).toEqual([
      FORMULA_IDS.hardwareOperatingThroughput,
      FORMULA_IDS.monthlyThroughput,
      FORMULA_IDS.gpuSizing,
      FORMULA_IDS.gpuRent,
    ])
    const [atPoint, , , rent] = evidence
    expect(atPoint?.inputs.map(({ name, value }) => [name, value])).toEqual([
      ['responseSpeed', '25'],
      ['lowerInteractivity', '20'],
      ['lowerTokensPerSecondPerGpu', '1200'],
      ['upperInteractivity', '30'],
      ['upperTokensPerSecondPerGpu', '1000'],
      ['tokensPerSecondPerGpu', '1100'],
    ])
    expect(atPoint?.assumptions).toEqual([
      { code: ASSUMPTION_CODES.throughputSource, value: 'measured' },
      { code: ASSUMPTION_CODES.interpolation, value: 'linear' },
      { code: ASSUMPTION_CODES.lengthMatch, value: 'nearest_scenario' },
    ])
    expect(rent?.inputs.map(({ name, value }) => [name, value])).toEqual([
      [
        'provisionedGpus',
        operating?.status === 'calculated' ? operating.provisionedGpus.toString() : '',
      ],
      ['pricePerGpu', '3.7'],
      ['months', '1'],
    ])
    expect(rent?.assumptions).toEqual([
      { code: ASSUMPTION_CODES.hoursPerMonth, value: '730' },
      { code: ASSUMPTION_CODES.priceSource, value: 'reference_estimate' },
    ])
  })

  it('운영점이 측정점과 같으면, 측정점 1개만 기록하고, 추정 처리량 대안은 GPU 수와 임대 비용 근거만 기록한다', () => {
    // Act
    const result = compareHardware(baseInput([measured('b200', '1000', '3.70'), A100]))

    // Assert
    const b200 = operatingOf(result, 'b200')
    const [atPoint] = b200?.status === 'calculated' ? b200.evidence : []
    expect(atPoint?.inputs.map(({ name, value }) => [name, value])).toEqual([
      ['responseSpeed', '30'],
      ['tokensPerSecondPerGpu', '1000'],
    ])
    expect(atPoint?.assumptions).toEqual([
      { code: ASSUMPTION_CODES.throughputSource, value: 'measured' },
      { code: ASSUMPTION_CODES.interpolation, value: 'measured_point' },
      { code: ASSUMPTION_CODES.lengthMatch, value: 'exact' },
    ])
    const a100 = operatingOf(result, 'a100')
    const a100Evidence = a100?.status === 'calculated' ? a100.evidence : []
    expect(a100Evidence.map(({ formulaId }) => formulaId)).toEqual([
      FORMULA_IDS.gpuSizing,
      FORMULA_IDS.gpuRent,
    ])
    expect(a100Evidence[1]?.inputs.find(({ name }) => name === 'pricePerGpu')?.sourceRef).toBe(
      'Infra TCO!AD49',
    )
    expect(a100Evidence[1]?.assumptions).toContainEqual({
      code: ASSUMPTION_CODES.priceSource,
      value: 'public_list',
    })
  })

  it('곡선 지표의 근거에 측정점 수, GPU 단가, 가격 출처, 근사 여부를 기록하고, 가격이 없으면, 단가를 비워 둔다', () => {
    // Arrange
    const withoutPrice = unpriced(measured('h100', '2000', '2.00'))

    // Act
    const [priced, unpricedResult] = compareHardware(
      baseInput([measured('b200', '1000', '3.70'), withoutPrice]),
    ).hardware

    // Assert
    expect(priced?.series?.evidence.formulaId).toBe(FORMULA_IDS.hardwareCurveMetrics)
    expect(priced?.series?.evidence.inputs.map(({ name, value }) => [name, value])).toEqual([
      ['measuredPoints', '3'],
      ['pricePerGpu', '3.7'],
    ])
    expect(priced?.series?.evidence.assumptions).toEqual([
      { code: ASSUMPTION_CODES.secondsPerHour, value: '3600' },
      { code: ASSUMPTION_CODES.lengthMatch, value: 'exact' },
      { code: ASSUMPTION_CODES.priceSource, value: 'reference_estimate' },
    ])
    expect(
      unpricedResult?.series?.evidence.inputs.find(({ name }) => name === 'pricePerGpu')?.value,
    ).toBeNull()
    expect(unpricedResult?.series?.evidence.assumptions.map(({ code }) => code)).not.toContain(
      ASSUMPTION_CODES.priceSource,
    )
  })

  it('A100 추정값의 월 비용은 전환 지점 화면이 사용하는 자체 운영 월 비용 계산과 같다', () => {
    // Arrange: 전환 지점 화면의 NeoCloud A100 1년 예약 대안이다. 인력비 연 $240,000과 소프트웨어 연 $30,000은 월 $22,500이다.
    const neocloud = createGpuOption(
      gpuOptionProps({
        capacity: {
          headroomFactor: d('1.2'),
          gpusPerUnit: d('1'),
          throughput: { tokensPerGpuPerMonth: d('2000000000'), source: 'estimated' },
        },
        acquisition: {
          kind: 'rental',
          pricingCondition: 'reserved_1_year',
          pricePerGpu: d('1.28'),
          billingUnit: 'gpu_hour',
        },
        recurringCosts: [
          { component: 'personnel', basis: 'per_year', amount: d('240000') },
          { component: 'software', basis: 'per_year', amount: d('30000') },
        ],
      }),
    )

    // Act
    const crossover = selfHostMonthlyCostAt(neocloud, d('143000000000'))
    const operating = operatingOf(compareHardware(baseInput([A100])), 'a100')

    // Assert
    expect(crossover.status === 'calculated' && crossover.value.amount.toString()).toBe('102858.4')
    expect(operating?.status === 'calculated' && operating.monthlyTotal.toString()).toBe('102858.4')
  })
})
