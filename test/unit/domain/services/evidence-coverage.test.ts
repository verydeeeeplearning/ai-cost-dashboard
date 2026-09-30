import { describe, expect, it } from 'vitest'
import {
  createApiOption,
  createGpuOption,
  createSeatOption,
} from '@/domain/entities/deployment-option'
import { calculateApiCost, calculateApiOptionCost } from '@/domain/services/api-cost'
import { compareWithBudget } from '@/domain/services/budget-comparison'
import { currencyConversionOf } from '@/domain/services/currency-conversion'
import { calculateDemand } from '@/domain/services/demand'
import { FORMULA_IDS } from '@/domain/services/formula-ids'
import { sizeGpus } from '@/domain/services/gpu-sizing'
import { compareHardware } from '@/domain/services/hardware-comparison'
import { calculateSeatCost } from '@/domain/services/seat-cost'
import { calculateSelfHostCost } from '@/domain/services/self-host-cost'
import { allocateSharedCost } from '@/domain/services/shared-infrastructure'
import { monthlyThroughputOf } from '@/domain/services/throughput'
import { accumulateTco } from '@/domain/services/tco'
import {
  calculateCostPerRequest,
  calculateCostPerUser,
  calculateMonthlyCostPerUser,
} from '@/domain/services/unit-cost'
import { calculatedCost } from '@/domain/value-objects/cost-value'
import type { Evidence } from '@/domain/value-objects/evidence'
import { ExchangeRate } from '@/domain/value-objects/exchange-rate'
import { createResponseTarget } from '@/domain/value-objects/response-target'
import { createThroughputCurve } from '@/domain/value-objects/throughput-curve'
import { tokenVolume } from '@/domain/value-objects/token-volume'
import {
  apiOptionProps,
  capacityPeriod,
  gpuOptionProps,
  seatOptionProps,
} from '../../../support/builders'
import { priceRevisionInput } from '../../../support/price-revision'
import { d, usd } from '../../../support/values'

// 각 계산 서비스를 같은 입력으로 두 번 실행해 결정성을 확인하고, 모든 근거를 수집한다.
function runAllCalculations() {
  const demand = calculateDemand({
    employees: d('6000'),
    participationRate: d('0.8'),
    requestsPerUserPerDay: d('10'),
    inputTokensPerRequest: d('800'),
    outputTokensPerRequest: d('1200'),
    multiplier: d('1.1'),
    workingDaysPerMonth: d('22'),
    months: d('12'),
  })
  const demandByUsers = calculateDemand({
    users: d('20000'),
    requestsPerUserPerDay: d('5'),
    inputTokensPerRequest: d('500'),
    outputTokensPerRequest: d('1000'),
    multiplier: d('1'),
    workingDaysPerMonth: d('22'),
    months: d('12'),
  })
  const apiCost = calculateApiCost(
    tokenVolume(d('2000000'), d('500000')),
    { inputPerMillion: d('1'), outputPerMillion: d('4') },
    'USD',
  )
  const revisionApiCost = calculateApiOptionCost(
    createApiOption(
      apiOptionProps({
        id: 'api-gpt-4-1',
        priceSelection: {
          query: {
            scope: { kind: 'public' },
            modelId: 'gpt-4-1',
            optionId: 'api-gpt-4-1',
            provider: 'OpenAI',
            channel: 'native_api',
            region: null,
            valuationDate: '2026-09-28',
          },
          revisions: [
            priceRevisionInput(),
            priceRevisionInput({ id: 'price-output', dimension: 'output_token' }),
          ],
        },
      }),
    ),
    [{ key: 'usage', volume: tokenVolume(d('2000000'), d('500000')) }],
    d('1'),
  )
  const discountedApiCost = calculateApiCost(
    tokenVolume(d('2000000'), d('500000')),
    {
      inputPerMillion: d('1'),
      outputPerMillion: d('4'),
      cache: { readPerMillion: d('0.1'), writePerMillion: d('1.25') },
      batch: { discountRate: d('0.5') },
    },
    'USD',
    { cacheReadShare: d('0.5'), cacheWriteShare: d('0.1'), batchShare: d('0.4') },
  )
  const batchApiCost = calculateApiCost(
    tokenVolume(d('2000000'), d('500000')),
    {
      inputPerMillion: d('1'),
      outputPerMillion: d('4'),
      batch: { kind: 'prices', inputPerMillion: d('0.25'), outputPerMillion: d('2') },
    },
    'USD',
    { cacheReadShare: d('0'), cacheWriteShare: d('0'), batchShare: d('0.5') },
  )
  const option = createGpuOption(
    gpuOptionProps({
      recurringCosts: [{ component: 'personnel', basis: 'per_year', amount: d('240000') }],
    }),
  )
  const sizing = sizeGpus({
    loads: [{ key: 'usage', monthlyTokens: d('2000000000') }],
    capacity: option.capacity,
  })
  const selfHost = calculateSelfHostCost(option, [
    capacityPeriod('Y1', '12', '2000000000'),
    capacityPeriod('Y2', '12', '4000000000'),
  ])
  const committedRental = calculateSelfHostCost(
    createGpuOption(
      gpuOptionProps({
        acquisition: {
          kind: 'rental',
          pricingCondition: 'reserved_1_year',
          billingUnit: 'gpu_month',
          pricePerUnit: d('10'),
          commitmentMonths: d('12'),
          upfrontPerUnit: d('120'),
        },
      }),
    ),
    [capacityPeriod('Y1', '12', '2000000000'), capacityPeriod('Y2', '12', '1000000000')],
  )
  const purchase = calculateSelfHostCost(
    createGpuOption(
      gpuOptionProps({
        hosting: 'on_premise',
        acquisition: { kind: 'purchase', pricePerGpu: d('14500') },
      }),
    ),
    [capacityPeriod('Y1', '12', '2000000000')],
  )
  const tco = accumulateTco(
    selfHost.periods.map((period) => ({ periodId: period.periodId, cost: period.total })),
  )
  const allocation = allocateSharedCost(calculatedCost(usd('1000')), [
    { key: 'a', weight: d('1') },
    { key: 'b', weight: d('3') },
  ])
  const userAllocation = allocateSharedCost(
    calculatedCost(usd('900')),
    [
      { key: 'a', weight: d('1000') },
      { key: 'b', weight: d('500') },
    ],
    'user_share',
  )
  // 대안을 선택한 업무가 하나이고 배분 기준 값이 0이면 대안 비용 전체를 그 업무에 배분한다.
  const soleAllocation = allocateSharedCost(calculatedCost(usd('1000')), [
    { key: 'a', weight: d('0') },
  ])
  const soleUserAllocation = allocateSharedCost(
    calculatedCost(usd('1200')),
    [{ key: 'a', weight: d('0') }],
    'user_share',
  )
  // 대안을 선택한 업무가 여럿이고 배분 기준 값의 합계가 0이면 대안 비용을 업무 수로 똑같이 나눈다.
  const equalAllocation = allocateSharedCost(calculatedCost(usd('1000')), [
    { key: 'a', weight: d('0') },
    { key: 'b', weight: d('0') },
  ])
  const equalUserAllocation = allocateSharedCost(
    calculatedCost(usd('1200')),
    [
      { key: 'a', weight: d('0') },
      { key: 'b', weight: d('0') },
    ],
    'user_share',
  )
  const seatCost = calculateSeatCost(
    createSeatOption(seatOptionProps()),
    [{ key: 'a', users: d('1500') }],
    d('20000'),
    d('12'),
  )
  const perUser = calculateCostPerUser(calculatedCost(usd('1000')), d('4'))
  const monthlyPerUser = calculateMonthlyCostPerUser(calculatedCost(usd('1200')), [
    { users: d('10'), months: d('12') },
  ])
  const perRequest = calculateCostPerRequest(calculatedCost(usd('1000')), d('20000'))
  const budget = compareWithBudget(calculatedCost(usd('1200')), usd('1000'))
  const throughput = monthlyThroughputOf({
    tokensPerSecondPerGpu: d('1000'),
    utilization: d('0.75'),
  })
  const sizingByResponseSpeed = sizeGpus({
    loads: [
      {
        key: 'chat',
        monthlyTokens: d('2000000000'),
        responseTarget: createResponseTarget({
          outputTokens: d('500'),
          completionSeconds: d('10'),
        }),
      },
      { key: 'batch', monthlyTokens: d('1000000000') },
    ],
    capacity: {
      headroomFactor: d('1.2'),
      gpusPerUnit: d('1'),
      throughput: {
        tokensPerGpuPerMonth: d('2000000000'),
        source: 'measured',
        curve: createThroughputCurve([
          { interactivity: d('10'), throughput: d('2000000000') },
          { interactivity: d('60'), throughput: d('800000000') },
        ]),
      },
    },
  })
  const sizingByWorkloadCurve = sizeGpus({
    loads: [
      { key: 'chat', monthlyTokens: d('2000000000') },
      { key: 'batch', monthlyTokens: d('1000000000') },
    ],
    capacity: {
      headroomFactor: d('1.2'),
      gpusPerUnit: d('1'),
      measured: {
        workloads: {
          chat: {
            curve: createThroughputCurve([
              { interactivity: d('20'), throughput: d('1200') },
              { interactivity: d('60'), throughput: d('400') },
            ]),
            operatingPoint: d('30'),
            approximated: true,
            sourceRef: 'InferenceX · b200',
          },
          batch: {
            curve: createThroughputCurve([{ interactivity: d('20'), throughput: d('1000') }]),
            operatingPoint: d('20'),
            approximated: false,
          },
        },
        utilization: d('0.75'),
      },
    },
  })

  const hardware = compareHardware({
    hardware: [
      {
        hardwareId: 'b200',
        gpusPerUnit: d('8'),
        price: { hourlyPerGpu: d('3.7'), source: 'reference_estimate' },
        measurement: {
          kind: 'curve',
          curve: createThroughputCurve([
            { interactivity: d('20'), throughput: d('1200') },
            { interactivity: d('40'), throughput: d('800') },
          ]),
          approximated: true,
        },
      },
    ],
    operatingPoint: d('30'),
    monthlyTokens: d('143000000000'),
    headroomFactor: d('1.2'),
    utilization: d('0.75'),
    operatingCostPerMonth: d('22500'),
    currency: 'USD',
  })

  const conversion = currencyConversionOf({
    rate: ExchangeRate.of('USD', 'KRW', d('1355.05')),
    asOf: '2026-09-25',
    sourceRef: 'api.frankfurter.dev',
  })

  const evidences: Evidence[] = [
    demand.evidence,
    demandByUsers.evidence,
    apiCost.evidence,
    discountedApiCost.evidence,
    batchApiCost.evidence,
    ...revisionApiCost.usageCosts.map(({ calculation }) => calculation.evidence),
    sizing.evidence,
    ...[...selfHost.periods, ...purchase.periods, ...committedRental.periods].flatMap((period) => [
      period.sizing.evidence,
      ...Object.values(period.components).flatMap((component) =>
        component === undefined ? [] : [component.evidence],
      ),
    ]),
    ...tco.map((period) => period.evidence),
    allocation.evidence,
    userAllocation.evidence,
    soleAllocation.evidence,
    soleUserAllocation.evidence,
    equalAllocation.evidence,
    equalUserAllocation.evidence,
    seatCost.calculation.evidence,
    perUser.evidence,
    monthlyPerUser.evidence,
    perRequest.evidence,
    budget.evidence,
    throughput.evidence,
    sizingByResponseSpeed.evidence,
    sizingByWorkloadCurve.evidence,
    ...hardware.hardware.flatMap(({ series, operating }) => [
      ...(series === undefined ? [] : [series.evidence]),
      ...(operating.status === 'out_of_range' ? [] : operating.evidence),
    ]),
    conversion.evidence,
  ]
  return {
    results: {
      demand,
      demandByUsers,
      apiCost,
      discountedApiCost,
      batchApiCost,
      revisionApiCost,
      sizing,
      selfHost,
      committedRental,
      purchase,
      tco,
      allocation,
      userAllocation,
      soleAllocation,
      soleUserAllocation,
      equalAllocation,
      equalUserAllocation,
      seatCost,
      perUser,
      monthlyPerUser,
      perRequest,
      budget,
      throughput,
      sizingByResponseSpeed,
      sizingByWorkloadCurve,
      hardware,
      conversion,
    },
    evidences,
  }
}

describe('근거와 결정성', () => {
  it('모든 산정 값의 근거에 등록된 산식 ID와 입력값 목록이 있다', () => {
    // Act
    const { evidences } = runAllCalculations()

    // Assert
    const knownFormulaIds: readonly string[] = Object.values(FORMULA_IDS)
    for (const evidence of evidences) {
      expect(knownFormulaIds).toContain(evidence.formulaId)
      expect(evidence.inputs.length).toBeGreaterThan(0)
    }
    expect(new Set(evidences.map((evidence) => evidence.formulaId)).size).toBe(
      knownFormulaIds.length,
    )
  })

  it('같은 입력은 같은 결과와 같은 근거를 반환한다', () => {
    expect(runAllCalculations()).toEqual(runAllCalculations())
  })
})
