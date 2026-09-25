import { describe, expect, it } from 'vitest'
import {
  createApiOption,
  createGpuOption,
  type DeploymentOption,
} from '@/domain/entities/deployment-option'
import { createWorkload } from '@/domain/entities/workload'
import { InvalidInputError, InvalidSelectionError } from '@/domain/errors/domain-error'
import {
  buildDeploymentMix,
  type MixInput,
  type WorkloadMonthlyDemand,
} from '@/domain/services/mix'
import { calculatedCost, notApplicableCost, sumCosts } from '@/domain/value-objects/cost-value'
import { tokenVolume } from '@/domain/value-objects/token-volume'
import { apiOptionProps, gpuOptionProps, workloadProps } from '../../../support/builders'
import { captureError } from '../../../support/capture-error'
import { d, usd } from '../../../support/values'

const workloads = [
  createWorkload(workloadProps({ id: 'productivity', requiredTier: 'basic' })),
  createWorkload(
    workloadProps({ id: 'research', name: 'Research & Decision', requiredTier: 'balanced' }),
  ),
]

// 월 수요: productivity 입력 0.4B·출력 0.1B, research 입력 0.2B·출력 0.2B
const monthlyDemand = (periodId: string): WorkloadMonthlyDemand[] => [
  { workloadId: 'productivity', periodId, monthly: tokenVolume(d('400000000'), d('100000000')) },
  { workloadId: 'research', periodId, monthly: tokenVolume(d('200000000'), d('200000000')) },
]

const openBasic = createApiOption(
  apiOptionProps({
    id: 'open-api-basic',
    qualityTier: 'basic',
    pricing: { inputPerMillion: d('0.1'), outputPerMillion: d('0.2') },
  }),
)
const openBalanced = createApiOption(apiOptionProps({ id: 'open-api-balanced' }))
const closedBalanced = createApiOption(
  apiOptionProps({
    id: 'closed-api-balanced',
    channel: 'closed',
    pricing: { inputPerMillion: d('3'), outputPerMillion: d('15') },
  }),
)
const neocloud = createGpuOption(
  gpuOptionProps({
    recurringCosts: [{ component: 'personnel', basis: 'per_month', amount: d('1000') }],
  }),
)

function mixInput(
  selection: Record<string, string>,
  overrides: Partial<Omit<MixInput, 'selection'>> = {},
): MixInput {
  const options: DeploymentOption[] = [closedBalanced, openBalanced, openBasic, neocloud]
  return {
    workloads,
    options,
    periods: [{ periodId: 'Y1', months: d('12') }],
    demands: monthlyDemand('Y1'),
    selection,
    ...overrides,
  }
}

describe('buildDeploymentMix', () => {
  describe('합계', () => {
    it('합계는 선택한 조합만 더하고, 선택하지 않은 대안은 포함하지 않는다', () => {
      // Act
      const result = buildDeploymentMix(
        mixInput({ productivity: 'open-api-basic', research: 'open-api-balanced' }),
      )

      // Assert
      const [period] = result.periods
      expect(period?.total).toEqual(calculatedCost(usd('3240')))
      expect(period?.options.map((option) => [option.optionId, option.workloadIds])).toEqual([
        ['open-api-balanced', ['research']],
        ['open-api-basic', ['productivity']],
      ])
      expect(period?.workloads).toEqual([
        {
          workloadId: 'productivity',
          optionId: 'open-api-basic',
          cost: calculatedCost(usd('720')),
        },
        {
          workloadId: 'research',
          optionId: 'open-api-balanced',
          cost: calculatedCost(usd('2520')),
        },
      ])
    })

    it('여러 기간의 합계를 누적 TCO로 반환한다', () => {
      // Act
      const result = buildDeploymentMix(
        mixInput(
          { productivity: 'open-api-basic', research: 'open-api-balanced' },
          {
            periods: [
              { periodId: 'Y1', months: d('12') },
              { periodId: 'Y2', months: d('12') },
            ],
            demands: [...monthlyDemand('Y1'), ...monthlyDemand('Y2')],
          },
        ),
      )

      // Assert
      expect(result.tco.map((period) => period.cumulative)).toEqual([
        calculatedCost(usd('3240')),
        calculatedCost(usd('6480')),
      ])
    })

    it('미산정 셀을 선택하면 합계는 미산정이고, 확인된 부분합을 보존한다', () => {
      // Arrange
      const unpriced = createApiOption(
        apiOptionProps({ id: 'open-api-unpriced', pricing: { inputPerMillion: d('0.3') } }),
      )

      // Act
      const result = buildDeploymentMix(
        mixInput(
          { productivity: 'open-api-basic', research: 'open-api-unpriced' },
          { options: [openBasic, unpriced] },
        ),
      )

      // Assert
      const total = result.periods[0]?.total
      expect(total?.status).toBe('unknown')
      if (total?.status !== 'unknown') return
      expect(total.missingFields).toEqual(['outputPrice'])
      expect(total.knownPartial?.toString()).toBe('1440 USD')
    })
  })

  describe('자체 운영', () => {
    it('선택한 업무의 월 토큰 합으로 GPU 수를 다시 계산한다', () => {
      // Act
      const result = buildDeploymentMix(
        mixInput({ productivity: 'neocloud-a100', research: 'neocloud-a100' }),
      )

      // Assert
      const [option] = result.periods[0]?.options ?? []
      expect(option?.selfHostPeriod?.sizing).toMatchObject({ status: 'calculated' })
      expect(option?.selfHostPeriod?.activeGpus?.toString()).toBe('1')
      expect(option?.sharedComponents.compute?.cost).toEqual(calculatedCost(usd('120')))
      expect(option?.cost).toEqual(calculatedCost(usd('12120')))
      expect(result.periods[0]?.total).toEqual(calculatedCost(usd('12120')))
    })

    it('업무 1개만 선택해도 최소 GPU와 고정비를 포함한다', () => {
      // Act
      const result = buildDeploymentMix(
        mixInput({ productivity: 'neocloud-a100', research: 'open-api-balanced' }),
      )

      // Assert
      expect(result.periods[0]?.total).toEqual(calculatedCost(usd('14640')))
    })

    it('공유 비용은 토큰 비중으로 배분하고, 업무별 배분액 합계는 대안 비용과 같다', () => {
      // Act
      const result = buildDeploymentMix(
        mixInput({ productivity: 'neocloud-a100', research: 'neocloud-a100' }),
      )

      // Assert
      const [period] = result.periods
      expect(
        period?.options[0]?.allocation.allocations.map((item) => item.share?.toString()),
      ).toEqual(['0.555555555556', '0.444444444444'])
      expect(sumCosts(period?.workloads.map((workload) => workload.cost) ?? [])).toEqual(
        calculatedCost(usd('12120')),
      )
    })

    it('구매 대안은 기간을 이어서 계산하고, 보유 GPU를 다시 구매하지 않는다', () => {
      // Arrange
      const onPremise = createGpuOption(
        gpuOptionProps({
          id: 'on-premise-a100',
          hosting: 'on_premise',
          capacity: {
            headroomFactor: d('1'),
            gpusPerUnit: d('16'),
            throughput: { tokensPerGpuPerMonth: d('1000000000'), source: 'estimated' },
          },
          acquisition: { kind: 'purchase', pricePerGpu: d('1000') },
        }),
      )

      // Act
      const result = buildDeploymentMix(
        mixInput(
          { productivity: 'on-premise-a100', research: 'on-premise-a100' },
          {
            options: [onPremise],
            periods: [
              { periodId: 'Y1', months: d('12') },
              { periodId: 'Y2', months: d('12') },
            ],
            demands: [...monthlyDemand('Y1'), ...monthlyDemand('Y2')],
          },
        ),
      )

      // Assert
      expect(result.periods.map((period) => period.total)).toEqual([
        calculatedCost(usd('16000')),
        calculatedCost(usd('0')),
      ])
    })
  })

  describe('API 고정비', () => {
    it('API 대안의 고정비는 대안 단위로 한 번 계산하고, 업무별로 토큰 비중에 따라 배분한다', () => {
      // Arrange
      const withFee = createApiOption(
        apiOptionProps({
          recurringCosts: [{ component: 'software', basis: 'per_month', amount: d('100') }],
        }),
      )

      // Act
      const result = buildDeploymentMix(
        mixInput(
          { productivity: 'open-api-balanced', research: 'open-api-balanced' },
          { options: [withFee] },
        ),
      )

      // Assert
      const [period] = result.periods
      expect(period?.options[0]?.sharedCost).toEqual(calculatedCost(usd('1200')))
      expect(period?.total).toEqual(calculatedCost(usd('6060')))
      expect(period?.workloads.map((workload) => workload.cost)).toEqual([
        calculatedCost(usd('3006.666666666667')),
        calculatedCost(usd('3053.333333333333')),
      ])
    })

    it('API 대안의 업무별 토큰 비용에는 근거를 기록한다', () => {
      // Act
      const result = buildDeploymentMix(
        mixInput({ productivity: 'open-api-basic', research: 'open-api-balanced' }),
      )

      // Assert
      const option = result.periods[0]?.options[1]
      expect(option?.directCosts[0]?.workloadId).toBe('productivity')
      expect(option?.directCosts[0]?.calculation.evidence.formulaId).toBe('api.token_cost')
      expect(option?.sharedCost.status).toBe('not_applicable')
    })
  })

  describe('배분할 수 없는 공유 비용', () => {
    it('대안을 선택한 업무의 수요가 모두 0이면 업무별 금액은 $0이 아니라 적용 불가다', () => {
      // Arrange
      const withFee = createApiOption(
        apiOptionProps({
          recurringCosts: [{ component: 'software', basis: 'per_month', amount: d('100') }],
        }),
      )
      const zeroDemand = monthlyDemand('Y1').map((demand) => ({
        ...demand,
        monthly: tokenVolume(d('0'), d('0')),
      }))

      // Act
      const result = buildDeploymentMix(
        mixInput(
          { productivity: 'open-api-balanced', research: 'open-api-balanced' },
          { options: [withFee], demands: zeroDemand },
        ),
      )

      // Assert
      const [period] = result.periods
      expect(period?.total).toEqual(calculatedCost(usd('1200')))
      expect(period?.workloads.map((workload) => workload.cost)).toEqual([
        notApplicableCost('ZERO_ALLOCATION_WEIGHT'),
        notApplicableCost('ZERO_ALLOCATION_WEIGHT'),
      ])
    })
  })

  describe('선택 검증', () => {
    it.each<[string, Record<string, string>, string]>([
      ['MISSING_SELECTION', { productivity: 'open-api-basic' }, 'research'],
      [
        'UNKNOWN_OPTION',
        { productivity: 'missing-option', research: 'open-api-balanced' },
        'productivity',
      ],
      [
        'UNKNOWN_WORKLOAD',
        { productivity: 'open-api-basic', research: 'open-api-balanced', ghost: 'open-api-basic' },
        'ghost',
      ],
      [
        'INELIGIBLE_OPTION',
        { productivity: 'open-api-basic', research: 'open-api-basic' },
        'research',
      ],
    ])('%s 선택을 거부한다', (reason, selection, workloadId) => {
      // Act
      const error = captureError(() => buildDeploymentMix(mixInput(selection)))

      // Assert
      expect(error).toBeInstanceOf(InvalidSelectionError)
      expect((error as InvalidSelectionError).reason).toBe(reason)
      expect((error as InvalidSelectionError).workloadId).toBe(workloadId)
    })

    it('차단된 대안을 선택하면 차단 사유를 오류에 포함한다', () => {
      // Act
      const error = captureError(() =>
        buildDeploymentMix(
          mixInput({ productivity: 'open-api-basic', research: 'open-api-basic' }),
        ),
      )

      // Assert
      expect((error as InvalidSelectionError).violations).toEqual([
        { code: 'TIER_INSUFFICIENT', required: 'balanced', offered: 'basic' },
      ])
    })

    it('업무 ID가 프로토타입 속성 이름이어도 선택하지 않았으면 MISSING_SELECTION이다', () => {
      // Arrange
      const constructorWorkload = createWorkload(workloadProps({ id: 'constructor' }))

      // Act
      const error = captureError(() =>
        buildDeploymentMix(
          mixInput(
            {},
            {
              workloads: [constructorWorkload],
              demands: [
                { workloadId: 'constructor', periodId: 'Y1', monthly: tokenVolume(d('1'), d('1')) },
              ],
            },
          ),
        ),
      )

      // Assert
      expect((error as InvalidSelectionError).reason).toBe('MISSING_SELECTION')
      expect((error as InvalidSelectionError).workloadId).toBe('constructor')
    })

    it.each<[string, Partial<Omit<MixInput, 'selection'>>]>([
      ['workloads', { workloads: [...workloads, createWorkload(workloadProps())] }],
      ['options', { options: [openBasic, openBalanced, openBasic] }],
      [
        'periods',
        {
          periods: [
            { periodId: 'Y1', months: d('12') },
            { periodId: 'Y1', months: d('12') },
          ],
        },
      ],
      ['months', { periods: [{ periodId: 'Y1', months: d('0') }] }],
      ['demands', { demands: [...monthlyDemand('Y1'), ...monthlyDemand('Y1')] }],
      ['demands', { demands: [...monthlyDemand('Y1'), ...monthlyDemand('Y9')] }],
    ])('%s 입력이 규칙에 맞지 않으면 거부한다', (field, overrides) => {
      // Act
      const error = captureError(() =>
        buildDeploymentMix(
          mixInput({ productivity: 'open-api-basic', research: 'open-api-balanced' }, overrides),
        ),
      )

      // Assert
      expect(error).toBeInstanceOf(InvalidInputError)
      expect((error as InvalidInputError).field).toBe(field)
    })

    it('업무와 기간의 수요가 없으면 거부한다', () => {
      // Act
      const error = captureError(() =>
        buildDeploymentMix(
          mixInput(
            { productivity: 'open-api-basic', research: 'open-api-balanced' },
            { demands: monthlyDemand('Y1').slice(0, 1) },
          ),
        ),
      )

      // Assert
      expect(error).toBeInstanceOf(InvalidInputError)
      expect((error as InvalidInputError).field).toBe('demands')
    })
  })
})
