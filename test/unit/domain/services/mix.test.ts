import { describe, expect, it } from 'vitest'
import {
  createApiOption,
  createGpuOption,
  createSeatOption,
  type DeploymentOption,
} from '@/domain/entities/deployment-option'
import { createWorkload } from '@/domain/entities/workload'
import { InvalidInputError, InvalidSelectionError } from '@/domain/errors/domain-error'
import {
  buildDeploymentMix,
  type MixInput,
  type MixPeriod,
  type WorkloadMonthlyDemand,
} from '@/domain/services/mix'
import { calculatedCost, sumCosts } from '@/domain/value-objects/cost-value'
import { tokenVolume } from '@/domain/value-objects/token-volume'
import {
  apiOptionProps,
  gpuOptionProps,
  hardwareOptionProps,
  seatOptionProps,
  workloadProps,
} from '../../../support/builders'
import { captureError } from '../../../support/capture-error'
import { d, usd } from '../../../support/values'

const workloads = [
  createWorkload(workloadProps({ id: 'productivity', requiredTier: 'basic' })),
  createWorkload(
    workloadProps({ id: 'research', name: 'Research & Decision', requiredTier: 'balanced' }),
  ),
]

// 월 수요: productivity 입력 0.4B·출력 0.1B·사용자 1,000명, research 입력 0.2B·출력 0.2B·사용자 500명
const monthlyDemand = (periodId: string): WorkloadMonthlyDemand[] => [
  {
    workloadId: 'productivity',
    periodId,
    monthly: tokenVolume(d('400000000'), d('100000000')),
    users: d('1000'),
  },
  {
    workloadId: 'research',
    periodId,
    monthly: tokenVolume(d('200000000'), d('200000000')),
    users: d('500'),
  },
]

/** 직원 20,000명의 기간이다. */
const period = (periodId: string, months = '12', employees = '20000'): MixPeriod => ({
  periodId,
  months: d(months),
  employees: d(employees),
})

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
    periods: [period('Y1')],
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
            periods: [period('Y1'), period('Y2')],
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
            periods: [period('Y1'), period('Y2')],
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

  describe('API 과금 구성', () => {
    // 백만 토큰당 입력 $1, 출력 $5, 캐시 읽기 $0.1, 캐시 쓰기 $1.25이고 배치 할인율이 50%인 API 대안
    const cacheable = createApiOption(
      apiOptionProps({
        id: 'closed-api-cacheable',
        channel: 'closed',
        pricing: {
          inputPerMillion: d('1'),
          outputPerMillion: d('5'),
          cache: { readPerMillion: d('0.1'), writePerMillion: d('1.25') },
          batch: { discountRate: d('0.5') },
        },
      }),
    )

    it('과금 구성을 지정한 업무의 토큰 비용에만 캐시와 배치 조건을 적용한다', () => {
      // Act: productivity는 입력 48억·출력 12억 토큰이고, 입력의 50%를 캐시에서 읽고 요청의 50%를 배치로 처리한다.
      const result = buildDeploymentMix(
        mixInput(
          { productivity: 'closed-api-cacheable', research: 'closed-api-cacheable' },
          {
            options: [cacheable],
            apiBilling: {
              productivity: {
                cacheReadShare: d('0.5'),
                cacheWriteShare: d('0'),
                batchShare: d('0.5'),
              },
            },
          },
        ),
      )

      // Assert: ($2,400 + $240 + $6,000) × 0.75 = $6,480, research는 $2,400 + $12,000 = $14,400
      const [period] = result.periods
      expect(period?.workloads.map(({ workloadId, cost }) => [workloadId, cost])).toEqual([
        ['productivity', calculatedCost(usd('6480'))],
        ['research', calculatedCost(usd('14400'))],
      ])
      expect(period?.options[0]?.directCosts[0]?.calculation.evidence.formulaId).toBe(
        'api.token_cost_discounted',
      )
      expect(period?.total).toEqual(calculatedCost(usd('20880')))
    })

    it('과금 구성에 정의되지 않은 업무가 있으면 거부한다', () => {
      // Act
      const error = captureError(() =>
        buildDeploymentMix(
          mixInput(
            { productivity: 'closed-api-cacheable', research: 'closed-api-cacheable' },
            {
              options: [cacheable],
              apiBilling: {
                unknown: { cacheReadShare: d('0.5'), cacheWriteShare: d('0'), batchShare: d('0') },
              },
            },
          ),
        ),
      )

      // Assert
      expect(error).toBeInstanceOf(InvalidInputError)
      expect((error as InvalidInputError).field).toBe('apiBilling')
    })
  })

  describe('좌석형 구독', () => {
    // 좌석당 월 $25, 최소 5석
    const seat = createSeatOption(seatOptionProps())

    it('좌석 비용은 대안을 선택한 업무의 사용자 수 합계로 한 번 계산하고, 사용자 수 비중으로 배분한다', () => {
      // Act
      const result = buildDeploymentMix(
        mixInput(
          { productivity: 'claude-team-standard', research: 'claude-team-standard' },
          { options: [seat] },
        ),
      )

      // Assert: 1,000명 + 500명 = 1,500석 × $25 × 12개월
      const [mixPeriod] = result.periods
      const [option] = mixPeriod?.options ?? []
      expect(option?.seatSubscription?.seats).toEqual(d('1500'))
      expect(option?.sharedComponents.compute?.evidence.formulaId).toBe('seat.subscription_cost')
      expect(option?.directCosts).toEqual([])
      expect(option?.cost).toEqual(calculatedCost(usd('450000')))
      expect(option?.allocation.evidence.formulaId).toBe('shared.user_share_allocation')
      expect(mixPeriod?.workloads.map(({ workloadId, cost }) => [workloadId, cost])).toEqual([
        ['productivity', calculatedCost(usd('300000'))],
        ['research', calculatedCost(usd('150000'))],
      ])
    })

    it('같은 직원이 여러 업무를 사용할 수 있으므로 좌석 수는 기간 직원 수를 넘지 않는다', () => {
      // Arrange
      const demands = monthlyDemand('Y1').map((demand) => ({ ...demand, users: d('15000') }))

      // Act
      const result = buildDeploymentMix(
        mixInput(
          { productivity: 'claude-team-standard', research: 'claude-team-standard' },
          { options: [seat], demands },
        ),
      )

      // Assert
      expect(result.periods[0]?.options[0]?.seatSubscription?.seats).toEqual(d('20000'))
      expect(result.periods[0]?.total).toEqual(calculatedCost(usd('6000000')))
    })

    it('좌석형 대안과 토큰 단가 대안을 함께 선택하면 합계는 두 대안의 비용을 더한다', () => {
      // Act
      const result = buildDeploymentMix(
        mixInput(
          { productivity: 'claude-team-standard', research: 'open-api-balanced' },
          { options: [openBalanced, seat] },
        ),
      )

      // Assert: 좌석 1,000석 × $25 × 12개월 + research 토큰 비용 $2,520
      expect(result.periods[0]?.total).toEqual(calculatedCost(usd('302520')))
    })

    it('자동 실행 업무에 좌석형 대안을 선택하면 차단 사유와 함께 거부한다', () => {
      // Arrange
      const batch = createWorkload(workloadProps({ id: 'batch', usageMode: 'automated' }))

      // Act
      const error = captureError(() =>
        buildDeploymentMix(
          mixInput(
            { batch: 'claude-team-standard' },
            {
              workloads: [batch],
              options: [seat],
              demands: [
                {
                  workloadId: 'batch',
                  periodId: 'Y1',
                  monthly: tokenVolume(d('1'), d('1')),
                  users: d('10'),
                },
              ],
            },
          ),
        ),
      )

      // Assert
      expect(error).toBeInstanceOf(InvalidSelectionError)
      expect((error as InvalidSelectionError).reason).toBe('INELIGIBLE_OPTION')
      expect((error as InvalidSelectionError).violations).toEqual([
        { code: 'USAGE_MODE_UNSUPPORTED', required: 'automated', offered: 'interactive' },
      ])
    })
  })

  describe('배분 기준 값이 0인 업무가 있는 공유 비용', () => {
    it('대안을 선택한 업무가 하나이고 수요가 0이면 공유 비용 전체를 그 업무 금액으로 배분해, 업무 금액의 합이 기간 합계와 같다', () => {
      // Arrange: research만 neocloud-a100을 선택하고 수요가 0이다. neocloud-a100에는 월 $1,000의 인력비가 있다.
      const zeroResearch = monthlyDemand('Y1').map((demand) =>
        demand.workloadId === 'research'
          ? { ...demand, monthly: tokenVolume(d('0'), d('0')) }
          : demand,
      )

      // Act
      const result = buildDeploymentMix(
        mixInput(
          { productivity: 'open-api-basic', research: 'neocloud-a100' },
          { demands: zeroResearch },
        ),
      )

      // Assert
      const [period] = result.periods
      const research = period?.workloads.find(({ workloadId }) => workloadId === 'research')
      const gpu = period?.options.find(({ optionId }) => optionId === 'neocloud-a100')
      expect(research?.cost).toEqual(calculatedCost(usd('12000')))
      expect(gpu?.allocation.evidence.formulaId).toBe('shared.sole_workload_allocation')
      expect(sumCosts(period?.workloads.map(({ cost }) => cost) ?? [])).toEqual(period?.total)
    })

    it('대안을 선택한 업무가 여럿이고 수요가 모두 0이면 공유 비용을 업무 수로 똑같이 나눠, 업무 금액의 합이 기간 합계와 같다', () => {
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

      // Assert: 토큰 비용은 $0이고, 월 $100 × 12개월 = $1,200의 고정비를 두 업무가 $600씩 부담한다.
      const [period] = result.periods
      const api = period?.options.find(({ optionId }) => optionId === 'open-api-balanced')
      expect(period?.total).toEqual(calculatedCost(usd('1200')))
      expect(period?.workloads.map((workload) => workload.cost)).toEqual([
        calculatedCost(usd('600')),
        calculatedCost(usd('600')),
      ])
      expect(api?.allocation.evidence.formulaId).toBe('shared.equal_workload_allocation')
      expect(sumCosts(period?.workloads.map(({ cost }) => cost) ?? [])).toEqual(period?.total)
    })

    it('대안을 선택한 업무 중 일부만 수요가 0이면, 수요가 0인 업무 금액은 토큰 비중 배분으로 $0이고, 업무 금액의 합은 기간 합계와 같다', () => {
      // Arrange: productivity와 research가 월 $100의 소프트웨어 비용이 있는 open-api-balanced를 선택하고,
      // productivity만 수요가 0이다.
      const withFee = createApiOption(
        apiOptionProps({
          recurringCosts: [{ component: 'software', basis: 'per_month', amount: d('100') }],
        }),
      )
      const zeroProductivity = monthlyDemand('Y1').map((demand) =>
        demand.workloadId === 'productivity'
          ? { ...demand, monthly: tokenVolume(d('0'), d('0')) }
          : demand,
      )

      // Act
      const result = buildDeploymentMix(
        mixInput(
          { productivity: 'open-api-balanced', research: 'open-api-balanced' },
          { options: [withFee], demands: zeroProductivity },
        ),
      )

      // Assert: 고정비 $1,200은 모두 research가 부담한다.
      const [period] = result.periods
      const costOf = (workloadId: string) =>
        period?.workloads.find((workload) => workload.workloadId === workloadId)?.cost
      const api = period?.options.find(({ optionId }) => optionId === 'open-api-balanced')
      expect(costOf('productivity')).toEqual(calculatedCost(usd('0')))
      expect(costOf('research')).toEqual(period?.total)
      expect(api?.allocation.evidence.formulaId).toBe('shared.token_share_allocation')
      expect(api?.allocation.allocations.map(({ key, cost }) => [key, cost])).toEqual([
        ['productivity', calculatedCost(usd('0'))],
        ['research', calculatedCost(usd('1200'))],
      ])
      expect(sumCosts(period?.workloads.map(({ cost }) => cost) ?? [])).toEqual(period?.total)
    })

    it('GPU 대안을 선택한 업무 중 일부만 수요가 0이면, 수요가 0인 업무도 산정한 금액 $0으로 업무 금액에 포함한다', () => {
      // Arrange: productivity와 research가 neocloud-a100을 선택하고, research만 수요가 0이다.
      const zeroResearch = monthlyDemand('Y1').map((demand) =>
        demand.workloadId === 'research'
          ? { ...demand, monthly: tokenVolume(d('0'), d('0')) }
          : demand,
      )

      // Act
      const result = buildDeploymentMix(
        mixInput(
          { productivity: 'neocloud-a100', research: 'neocloud-a100' },
          { demands: zeroResearch },
        ),
      )

      // Assert: GPU 대안의 비용 전체를 productivity가 부담한다.
      const [period] = result.periods
      const gpu = period?.options.find(({ optionId }) => optionId === 'neocloud-a100')
      expect(gpu?.allocation.evidence.formulaId).toBe('shared.token_share_allocation')
      expect(period?.workloads.map(({ workloadId, cost }) => [workloadId, cost])).toEqual([
        ['productivity', gpu?.cost],
        ['research', calculatedCost(usd('0'))],
      ])
      expect(sumCosts(period?.workloads.map(({ cost }) => cost) ?? [])).toEqual(period?.total)
    })

    it('좌석형 대안을 선택한 업무 중 일부만 사용자가 0명이면, 사용자가 없는 업무도 산정한 금액 $0으로 업무 금액에 포함한다', () => {
      // Arrange: productivity와 research가 좌석형 대안(좌석당 월 $25, 최소 5석)을 선택하고, research만 사용자가
      // 0명이다.
      const seat = createSeatOption(seatOptionProps())
      const noResearchUsers = monthlyDemand('Y1').map((demand) =>
        demand.workloadId === 'research' ? { ...demand, users: d('0') } : demand,
      )

      // Act
      const result = buildDeploymentMix(
        mixInput(
          { productivity: 'claude-team-standard', research: 'claude-team-standard' },
          { options: [seat], demands: noResearchUsers },
        ),
      )

      // Assert: 1,000석 × $25 × 12개월 = $300,000을 productivity가 부담한다.
      const [period] = result.periods
      const [option] = period?.options ?? []
      expect(option?.allocation.evidence.formulaId).toBe('shared.user_share_allocation')
      expect(period?.workloads.map(({ workloadId, cost }) => [workloadId, cost])).toEqual([
        ['productivity', calculatedCost(usd('300000'))],
        ['research', calculatedCost(usd('0'))],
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
                {
                  workloadId: 'constructor',
                  periodId: 'Y1',
                  monthly: tokenVolume(d('1'), d('1')),
                  users: d('1'),
                },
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
          periods: [period('Y1'), period('Y1')],
        },
      ],
      ['months', { periods: [period('Y1', '0')] }],
      ['employees', { periods: [period('Y1', '12', '-1')] }],
      ['demands', { demands: [...monthlyDemand('Y1'), ...monthlyDemand('Y1')] }],
      ['demands', { demands: [...monthlyDemand('Y1'), ...monthlyDemand('Y9')] }],
      ['users', { demands: monthlyDemand('Y1').map((demand) => ({ ...demand, users: d('-1') })) }],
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

describe('buildDeploymentMix 하드웨어 대안', () => {
  it('하드웨어 대안은 선택한 업무마다 업무별 곡선의 처리량으로 GPU 수를 산정한다', () => {
    // Arrange: 운영점 40의 초당 800토큰은 가동률 1에서 GPU당 월 2,102,400,000토큰이다.
    const hardware = createGpuOption(hardwareOptionProps(['productivity', 'research']))

    // Act
    const result = buildDeploymentMix(
      mixInput(
        { productivity: hardware.id, research: hardware.id },
        { options: [openBalanced, hardware] },
      ),
    )

    // Assert: 0.5B와 0.4B를 합쳐도 GPU 1개이며, 12개월 비용은 1 × $4 × 730시간 × 12 = $35,040이다.
    const option = result.periods[0]?.options[0]
    expect(option?.selfHostPeriod?.sizing.evidence.formulaId).toBe(
      'capacity.gpu_count_by_workload_curve',
    )
    expect(
      option?.selfHostPeriod?.sizing.evidence.inputs
        .filter(({ name }) => name.startsWith('monthlyTokens:'))
        .map(({ name, value }) => [name, value]),
    ).toEqual([
      ['monthlyTokens:productivity', '500000000'],
      ['monthlyTokens:research', '400000000'],
    ])
    expect(option?.cost).toEqual(calculatedCost(usd('35040')))
  })
})
